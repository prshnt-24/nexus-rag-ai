import { Request, Response } from "express";
import fs from "fs";
import path from "path";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { ENV } from "../config/env.ts";
import { dbQuery, dbQueryOne, dbExecute } from "../config/db.ts";
import { deleteVectorsByDocumentId } from "../config/qdrant.ts";
import { makeId } from "../utils/id.ts";

function hashRefreshToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

async function createTokenPair(user: { id: string; name: string; email: string; role: string }) {
  const accessToken = jwt.sign(
    { id: user.id, email: user.email, role: user.role, name: user.name },
    ENV.JWT_SECRET,
    { expiresIn: "15m" }
  );
  const refreshToken = crypto.randomBytes(48).toString("base64url");
  const refreshId = makeId("rt");
  await dbExecute(
    "INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL 30 DAY))",
    [refreshId, user.id, hashRefreshToken(refreshToken)]
  );
  return { accessToken, refreshToken };
}

/**
 * Register a new user permanently in MySQL
 */
export async function register(req: Request, res: Response) {
  try {
    const { name, email, password, role = "Student" } = req.body;

    if (!name || typeof name !== "string" || name.trim().length === 0) {
      return res.status(400).json({ error: "Valid name is required." });
    }

    if (!email || typeof email !== "string" || !email.includes("@")) {
      return res.status(400).json({ error: "Valid email address is required." });
    }

    if (!password || typeof password !== "string" || password.length < 6) {
      return res.status(400).json({ error: "Password must be at least 6 characters long." });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Check if user already exists in MySQL
    const existing = await dbQueryOne<{ id: string }>(
      "SELECT id FROM users WHERE LOWER(email) = ?",
      [normalizedEmail]
    );

    if (existing) {
      return res.status(409).json({ error: "A user with this email already exists." });
    }

    // Hash password with bcrypt
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    const userId = makeId("usr");
    const avatarUrl = `https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80`;
    const storageLimitBytes = 53687091200; // 50 GB
    const storageUsedBytes = 0;

    // 1. Insert user into MySQL
    await dbExecute(
      `INSERT INTO users (id, name, email, password_hash, role, avatar_url, storage_limit_bytes, storage_used_bytes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [userId, name.trim(), normalizedEmail, passwordHash, role, avatarUrl, storageLimitBytes, storageUsedBytes]
    );

    // 2. Insert initial user settings into MySQL
    const settingId = makeId("set");
    await dbExecute(
      `INSERT INTO user_settings (id, user_id, llm_model, embedding_model, vector_database, hybrid_search, reranking, citations_enabled, long_context_128k, theme)
       VALUES (?, ?, ?, ?, 'Qdrant', TRUE, TRUE, TRUE, FALSE, 'dark')`,
      [settingId, userId, ENV.GEMINI_MODEL, ENV.GEMINI_EMBEDDING_MODEL]
    );

    // 3. Log user registration activity in MySQL
    const activityId = makeId("act");
    await dbExecute(
      `INSERT INTO activities (id, user_id, title, description, activity_type)
       VALUES (?, ?, 'New Account Registered', 'User registered new account', 'auth')`,
      [activityId, userId]
    );

    // 4. Generate access and rotating refresh tokens
    const tokens = await createTokenPair({
      id: userId,
      email: normalizedEmail,
      role,
      name: name.trim()
    });

    res.status(201).json({
      message: "User registered successfully.",
      token: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      user: {
        id: userId,
        name: name.trim(),
        email: normalizedEmail,
        role,
        avatarUrl,
        storageUsedGB: 0,
        storageLimitGB: 50
      }
    });
  } catch (err: any) {
    console.error("[Auth] Register error:", err);
    res.status(500).json({ error: "Internal server error during registration." });
  }
}

/**
 * Authenticate existing user permanently from MySQL
 */
export async function login(req: Request, res: Response) {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Query user record directly from MySQL
    const user = await dbQueryOne<{
      id: string;
      name: string;
      email: string;
      password_hash: string;
      role: string;
      avatar_url: string;
      storage_limit_bytes: number;
      storage_used_bytes: number;
    }>("SELECT * FROM users WHERE LOWER(email) = ?", [normalizedEmail]);

    if (!user) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    // Verify bcrypt hash
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    // Log login activity in MySQL
    const activityId = makeId("act");
    await dbExecute(
      `INSERT INTO activities (id, user_id, title, description, activity_type)
       VALUES (?, ?, 'Account Login', 'User logged in successfully', 'auth')`,
      [activityId, user.id]
    );

    const tokens = await createTokenPair({
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name
    });

    res.json({
      message: "Login successful.",
      token: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatarUrl: user.avatar_url,
        storageUsedGB: parseFloat(((user.storage_used_bytes || 0) / (1024 * 1024 * 1024)).toFixed(1)),
        storageLimitGB: parseFloat(((user.storage_limit_bytes || 53687091200) / (1024 * 1024 * 1024)).toFixed(0))
      }
    });
  } catch (err: any) {
    console.error("[Auth] Login error:", err);
    res.status(500).json({ error: "Internal server error during login." });
  }
}

export async function refreshSession(req: Request, res: Response) {
  try {
    const refreshToken = req.body.refreshToken;
    if (!refreshToken || typeof refreshToken !== "string") {
      return res.status(400).json({ error: "Refresh token is required." });
    }
    const tokenHash = hashRefreshToken(refreshToken);
    const row = await dbQueryOne<{ id: string; user_id: string }>(
      "SELECT id, user_id FROM refresh_tokens WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > NOW()",
      [tokenHash]
    );
    if (!row) return res.status(401).json({ error: "Refresh token is invalid or expired." });

    const user = await dbQueryOne<{ id: string; name: string; email: string; role: string }>(
      "SELECT id, name, email, role FROM users WHERE id = ?",
      [row.user_id]
    );
    if (!user) return res.status(401).json({ error: "User account no longer exists." });

    await dbExecute("UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = ?", [row.id]);
    const tokens = await createTokenPair(user);
    res.json({ token: tokens.accessToken, refreshToken: tokens.refreshToken });
  } catch (err: any) {
    console.error("[Auth] Refresh error:", err);
    res.status(500).json({ error: "Failed to refresh session." });
  }
}

export async function logout(req: Request, res: Response) {
  try {
    const refreshToken = req.body.refreshToken;
    if (refreshToken) {
      await dbExecute(
        "UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = ?",
        [hashRefreshToken(refreshToken)]
      );
    }
    res.json({ message: "Logged out successfully." });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to logout." });
  }
}

/**
 * Fetch authenticated user profile directly from MySQL
 */
export async function getMe(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });

    let user = await dbQueryOne<{
      id: string;
      name: string;
      email: string;
      role: string;
      avatar_url: string;
      storage_limit_bytes: number;
      storage_used_bytes: number;
      created_at: string;
    }>("SELECT id, name, email, role, avatar_url, storage_limit_bytes, storage_used_bytes, created_at FROM users WHERE id = ?", [userId]);

    if (!user) {
      return res.status(404).json({ error: "User not found." });
    }

    res.json({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      avatarUrl: user.avatar_url,
      storageUsedGB: parseFloat(((user.storage_used_bytes || 0) / (1024 * 1024 * 1024)).toFixed(1)),
      storageLimitGB: parseFloat(((user.storage_limit_bytes || 53687091200) / (1024 * 1024 * 1024)).toFixed(0)),
      createdAt: user.created_at
    });
  } catch (err: any) {
    console.error("[Auth] GetMe error:", err);
    res.status(500).json({ error: "Error fetching user profile." });
  }
}

/**
 * Update authenticated user profile in MySQL
 */
export async function updateProfile(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const { name, avatarUrl } = req.body;

    const user = await dbQueryOne<{ id: string }>("SELECT id FROM users WHERE id = ?", [userId]);
    if (!user) {
      return res.status(404).json({ error: "User not found." });
    }

    const updates: string[] = [];
    const params: any[] = [];

    if (name && typeof name === "string") {
      updates.push("name = ?");
      params.push(name.trim());
    }
    if (avatarUrl && typeof avatarUrl === "string") {
      updates.push("avatar_url = ?");
      params.push(avatarUrl);
    }

    if (updates.length > 0) {
      params.push(userId);
      await dbExecute(`UPDATE users SET ${updates.join(", ")} WHERE id = ?`, params);
    }

    const updated = await dbQueryOne<{
      id: string;
      name: string;
      email: string;
      role: string;
      avatar_url: string;
    }>("SELECT id, name, email, role, avatar_url FROM users WHERE id = ?", [userId]);

    res.json({
      message: "Profile updated successfully.",
      user: {
        id: updated?.id,
        name: updated?.name,
        email: updated?.email,
        role: updated?.role,
        avatarUrl: updated?.avatar_url
      }
    });
  } catch (err: any) {
    console.error("[Auth] UpdateProfile error:", err);
    res.status(500).json({ error: "Failed to update profile." });
  }
}

/**
 * Change authenticated user password with bcrypt verification in MySQL
 */
export async function changePassword(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: "Authentication required." });
    }

    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: "Both current and new password are required." });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ error: "New password must be at least 6 characters long." });
    }

    const user = await dbQueryOne<{ id: string; password_hash: string }>(
      "SELECT id, password_hash FROM users WHERE id = ?",
      [userId]
    );

    if (!user) {
      return res.status(404).json({ error: "User not found." });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password_hash);
    if (!isMatch) {
      return res.status(400).json({ error: "Current password does not match." });
    }

    const salt = await bcrypt.genSalt(10);
    const newHash = await bcrypt.hash(newPassword, salt);

    await dbExecute("UPDATE users SET password_hash = ? WHERE id = ?", [newHash, userId]);

    // Log password change
    const activityId = makeId("act");
    await dbExecute(
      `INSERT INTO activities (id, user_id, title, description, activity_type)
       VALUES (?, ?, 'Security Update', 'User updated password', 'auth')`,
      [activityId, userId]
    );

    res.json({ message: "Password updated successfully." });
  } catch (err: any) {
    console.error("[Auth] ChangePassword error:", err);
    res.status(500).json({ error: "Failed to update password." });
  }
}

export async function deleteAccount(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });

    const documents = await dbQuery<{ id: string; file_path: string | null }>(
      "SELECT id, file_path FROM documents WHERE user_id = ?",
      [userId]
    );
    await dbExecute("DELETE FROM users WHERE id = ?", [userId]);

    const uploadsRoot = path.resolve(process.cwd(), "uploads");
    for (const document of documents) {
      if (document.file_path) {
        const filePath = path.resolve(document.file_path);
        const relativePath = path.relative(uploadsRoot, filePath);
        const isInsideUploads = relativePath !== "" && relativePath !== ".."
          && !relativePath.startsWith(`..${path.sep}`) && !path.isAbsolute(relativePath);
        if (isInsideUploads && fs.existsSync(filePath)) {
          try {
            fs.unlinkSync(filePath);
          } catch (error: any) {
            console.warn(`[Auth] Could not remove an uploaded file during account deletion: ${error?.message || "unknown error"}`);
          }
        }
      }
      await deleteVectorsByDocumentId(document.id);
    }

    res.json({ message: "Account and owned data deleted successfully." });
  } catch (err: any) {
    console.error("[Auth] Delete account error:", err?.message || err);
    res.status(500).json({ error: "Failed to delete account." });
  }
}
