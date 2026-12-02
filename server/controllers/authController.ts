import type { Request, Response } from "express";
import bcrypt from "bcryptjs";
import { createSupabaseAuthClient, requireSupabaseAuth } from "../config/supabase.ts";
import { dbExecute, dbQuery, dbQueryOne } from "../config/db.ts";
import { ENV } from "../config/env.ts";
import { deleteVectorsByDocumentId } from "../config/vectorStore.ts";
import { makeId } from "../utils/id.ts";
import { deleteStoredDocument } from "../services/documentStorage.ts";

type UserProfileRow = {
  id: string;
  auth_user_id: string | null;
  name: string;
  email: string;
  role: string;
  avatar_url: string | null;
  storage_limit_bytes: number;
  storage_used_bytes: number;
  created_at: string;
};

function publicUser(user: UserProfileRow) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    avatarUrl: user.avatar_url,
    storageUsedGB: Number(((user.storage_used_bytes || 0) / (1024 ** 3)).toFixed(1)),
    storageLimitGB: Number(((user.storage_limit_bytes || 53687091200) / (1024 ** 3)).toFixed(0)),
    createdAt: user.created_at,
  };
}

async function findProfileByAuthId(authUserId: string): Promise<UserProfileRow | null> {
  return dbQueryOne<UserProfileRow>(
    `SELECT id, auth_user_id, name, email, role, avatar_url, storage_limit_bytes, storage_used_bytes, created_at
     FROM users WHERE auth_user_id = ?`,
    [authUserId]
  );
}

async function saveNewProfile(
  authUserId: string,
  name: string,
  email: string,
  role: string
): Promise<UserProfileRow> {
  const id = makeId("usr");
  const avatarUrl = "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80";
  await dbExecute(
    `INSERT INTO users (id, auth_user_id, name, email, role, avatar_url, storage_limit_bytes, storage_used_bytes)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
    [id, authUserId, name, email, role, avatarUrl, 53687091200]
  );
  await dbExecute(
    `INSERT INTO user_settings
       (id, user_id, llm_model, embedding_model, vector_database, hybrid_search, reranking, citations_enabled, long_context_128k, theme)
     VALUES (?, ?, ?, ?, 'Supabase pgvector', TRUE, TRUE, TRUE, FALSE, 'dark')`,
    [makeId("set"), id, ENV.GEMINI_MODEL, ENV.GEMINI_EMBEDDING_MODEL]
  );
  await dbExecute(
    `INSERT INTO activities (id, user_id, title, description, activity_type)
     VALUES (?, ?, 'New Account Registered', 'User registered new account', 'auth')`,
    [makeId("act"), id]
  );
  const profile = await dbQueryOne<UserProfileRow>(
    `SELECT id, auth_user_id, name, email, role, avatar_url, storage_limit_bytes, storage_used_bytes, created_at
     FROM users WHERE id = ?`,
    [id]
  );
  if (!profile) throw new Error("Supabase account profile was not persisted.");
  return profile;
}

export async function register(req: Request, res: Response) {
  try {
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = req.body?.password;

    if (!name) return res.status(400).json({ error: "Valid name is required." });
    if (!email || !email.includes("@")) return res.status(400).json({ error: "Valid email address is required." });
    if (typeof password !== "string" || password.length < 6) {
      return res.status(400).json({ error: "Password must be at least 6 characters long." });
    }

    const existingProfile = await dbQueryOne<{ id: string }>(
      "SELECT id FROM users WHERE LOWER(email) = ?",
      [email]
    );
    if (existingProfile) return res.status(409).json({ error: "A user with this email already exists." });

    const auth = createSupabaseAuthClient();
    const { data, error } = await auth.auth.signUp({
      email,
      password,
      options: { data: { name, role: "Student" } },
    });
    if (error || !data.user) {
      return res.status(400).json({ error: error?.message || "Supabase could not create the account." });
    }
    if (!data.user.identities?.length) {
      return res.status(409).json({ error: "A user with this email already exists." });
    }

    let profile: UserProfileRow;
    try {
      profile = await saveNewProfile(data.user.id, name, email, "Student");
    } catch (error) {
      const { admin } = requireSupabaseAuth();
      await admin.auth.admin.deleteUser(data.user.id);
      throw error;
    }

    res.status(201).json({
      message: data.session ? "User registered successfully." : "Check your email to confirm your account.",
      confirmationRequired: !data.session,
      ...(data.session ? { token: data.session.access_token, refreshToken: data.session.refresh_token } : {}),
      user: publicUser(profile),
    });
  } catch (error) {
    console.error("[Auth] Supabase registration failed:", error);
    res.status(500).json({ error: "Could not register your account." });
  }
}

async function attachLegacyAccount(authUserId: string, email: string, password: string): Promise<boolean> {
  const legacyUser = await dbQueryOne<{
    id: string;
    name: string;
    role: string;
    password_hash: string | null;
  }>(
    "SELECT id, name, role, password_hash FROM users WHERE LOWER(email) = ? AND auth_user_id IS NULL",
    [email]
  );
  if (!legacyUser?.password_hash || !(await bcrypt.compare(password, legacyUser.password_hash))) return false;

  await dbExecute(
    "UPDATE users SET auth_user_id = ?, password_hash = NULL WHERE id = ? AND auth_user_id IS NULL",
    [authUserId, legacyUser.id]
  );
  return true;
}

export async function login(req: Request, res: Response) {
  try {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = req.body?.password;
    if (!email || typeof password !== "string") {
      return res.status(400).json({ error: "Email and password are required." });
    }

    const auth = createSupabaseAuthClient();
    let { data, error } = await auth.auth.signInWithPassword({ email, password });

    if (error || !data.user || !data.session) {
      const legacyUser = await dbQueryOne<{
        id: string;
        name: string;
        role: string;
        password_hash: string | null;
        auth_user_id: string | null;
      }>(
        "SELECT id, name, role, password_hash, auth_user_id FROM users WHERE LOWER(email) = ?",
        [email]
      );
      if (!legacyUser?.password_hash || legacyUser.auth_user_id
        || !(await bcrypt.compare(password, legacyUser.password_hash))) {
        return res.status(401).json({ error: "Invalid email or password." });
      }

      const { admin } = requireSupabaseAuth();
      const imported = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { name: legacyUser.name, role: legacyUser.role },
      });
      if (imported.error || !imported.data.user) {
        console.error("[Auth] Existing bcrypt account could not be linked to Supabase Auth:", imported.error);
        return res.status(503).json({ error: "Could not migrate this account to Supabase Auth. Please try again later." });
      }

      const attached = await attachLegacyAccount(imported.data.user.id, email, password);
      if (!attached) {
        await admin.auth.admin.deleteUser(imported.data.user.id);
        return res.status(401).json({ error: "Invalid email or password." });
      }

      const signedIn = await auth.auth.signInWithPassword({ email, password });
      data = signedIn.data;
      error = signedIn.error;
    }

    if (error || !data.user || !data.session) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    let profile = await findProfileByAuthId(data.user.id);
    if (!profile) {
      const legacyProfile = await dbQueryOne<{ id: string; auth_user_id: string | null }>(
        "SELECT id, auth_user_id FROM users WHERE LOWER(email) = ?",
        [email]
      );
      if (legacyProfile && !legacyProfile.auth_user_id) {
        await dbExecute("UPDATE users SET auth_user_id = ?, password_hash = NULL WHERE id = ?", [data.user.id, legacyProfile.id]);
        profile = await findProfileByAuthId(data.user.id);
      }
    }
    if (!profile) return res.status(403).json({ error: "Account profile is not linked. Contact support." });

    await dbExecute(
      `INSERT INTO activities (id, user_id, title, description, activity_type)
       VALUES (?, ?, 'Account Login', 'User logged in successfully', 'auth')`,
      [makeId("act"), profile.id]
    );

    res.json({
      message: "Login successful.",
      token: data.session.access_token,
      refreshToken: data.session.refresh_token,
      user: publicUser(profile),
    });
  } catch (error) {
    console.error("[Auth] Supabase login failed:", error);
    res.status(500).json({ error: "Could not sign in." });
  }
}

export async function refreshSession(req: Request, res: Response) {
  const refreshToken = req.body?.refreshToken;
  if (typeof refreshToken !== "string" || !refreshToken) {
    return res.status(400).json({ error: "Refresh token is required." });
  }
  try {
    const auth = createSupabaseAuthClient();
    const { data, error } = await auth.auth.refreshSession({ refresh_token: refreshToken });
    if (error || !data.session) return res.status(401).json({ error: "Refresh token is invalid or expired." });
    res.json({ token: data.session.access_token, refreshToken: data.session.refresh_token });
  } catch (error) {
    console.error("[Auth] Supabase session refresh failed:", error);
    res.status(500).json({ error: "Failed to refresh session." });
  }
}

export async function logout(req: Request, res: Response) {
  try {
    const accessToken = req.headers.authorization?.replace(/^Bearer\s+/i, "");
    const refreshToken = req.body?.refreshToken;
    if (accessToken && typeof refreshToken === "string" && refreshToken) {
      const auth = createSupabaseAuthClient();
      await auth.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
      const { error } = await auth.auth.signOut();
      if (error) throw error;
    }
    res.json({ message: "Logged out successfully." });
  } catch (error) {
    console.error("[Auth] Supabase logout failed:", error);
    res.status(500).json({ error: "Failed to logout." });
  }
}

export async function getMe(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const user = await dbQueryOne<UserProfileRow>(
      `SELECT id, auth_user_id, name, email, role, avatar_url, storage_limit_bytes, storage_used_bytes, created_at
       FROM users WHERE id = ?`,
      [userId]
    );
    if (!user) return res.status(404).json({ error: "User not found." });
    res.json(publicUser(user));
  } catch (error) {
    console.error("[Auth] Profile lookup failed:", error);
    res.status(500).json({ error: "Error fetching user profile." });
  }
}

export async function updateProfile(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : undefined;
    const avatarUrl = typeof req.body?.avatarUrl === "string" ? req.body.avatarUrl.trim() : undefined;
    if (name !== undefined && !name) return res.status(400).json({ error: "Name cannot be empty." });
    await dbExecute(
      `UPDATE users SET
         name = COALESCE(?, name),
         avatar_url = COALESCE(?, avatar_url)
       WHERE id = ?`,
      [name ?? null, avatarUrl ?? null, userId]
    );
    if (req.user?.authUserId && name) {
      const { admin } = requireSupabaseAuth();
      const { error } = await admin.auth.admin.updateUserById(req.user.authUserId, { user_metadata: { name } });
      if (error) throw error;
    }
    const updated = await dbQueryOne<UserProfileRow>(
      `SELECT id, auth_user_id, name, email, role, avatar_url, storage_limit_bytes, storage_used_bytes, created_at
       FROM users WHERE id = ?`,
      [userId]
    );
    if (!updated) return res.status(404).json({ error: "User not found." });
    res.json({ message: "Profile updated successfully.", user: publicUser(updated) });
  } catch (error) {
    console.error("[Auth] Supabase profile update failed:", error);
    res.status(500).json({ error: "Failed to update profile." });
  }
}

export async function changePassword(req: Request, res: Response) {
  const currentPassword = req.body?.currentPassword;
  const newPassword = req.body?.newPassword;
  if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
    return res.status(400).json({ error: "Both current and new password are required." });
  }
  if (newPassword.length < 6) return res.status(400).json({ error: "New password must be at least 6 characters long." });

  try {
    const auth = createSupabaseAuthClient();
    const signedIn = await auth.auth.signInWithPassword({ email: req.user!.email, password: currentPassword });
    if (signedIn.error || !signedIn.data.session) {
      return res.status(400).json({ error: "Current password does not match." });
    }
    const { error } = await auth.auth.updateUser({ password: newPassword });
    if (error) return res.status(400).json({ error: error.message });
    res.json({ message: "Password updated successfully." });
  } catch (error) {
    console.error("[Auth] Supabase password change failed:", error);
    res.status(500).json({ error: "Failed to update password." });
  }
}

export async function deleteAccount(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    const authUserId = req.user?.authUserId;
    if (!userId || !authUserId) return res.status(401).json({ error: "Authentication required." });
    const documents = await dbQuery<{ id: string; file_path: string | null }>(
      "SELECT id, file_path FROM documents WHERE user_id = ?",
      [userId]
    );
    for (const document of documents) {
      if (document.file_path) await deleteStoredDocument(document.file_path);
      await deleteVectorsByDocumentId(document.id);
    }
    const { admin } = requireSupabaseAuth();
    const { error } = await admin.auth.admin.deleteUser(authUserId);
    if (error) throw error;
    await dbExecute("DELETE FROM users WHERE id = ?", [userId]);
    res.json({ message: "Account and owned data deleted successfully." });
  } catch (error) {
    console.error("[Auth] Supabase account deletion failed:", error);
    res.status(500).json({ error: "Failed to delete account." });
  }
}
