import { Request, Response } from "express";
import crypto from "crypto";
import { ENV } from "../config/env.ts";
import { dbQuery, dbQueryOne, dbExecute } from "../config/db.ts";
import { makeId } from "../utils/id.ts";

const providers = [
  { id: "gdrive", name: "Google Drive", description: "Index shared folders and PDF documents.", configured: false },
  { id: "github", name: "GitHub Repositories", description: "Index repositories, READMEs and Markdown.", configured: false },
  { id: "notion", name: "Notion Workspace", description: "Import study notes and databases.", configured: false },
  { id: "onedrive", name: "Microsoft OneDrive", description: "Synchronize Word and PowerPoint files.", configured: false }
];

const githubOAuthStates = new Map<string, { userId: string; expiresAt: number }>();

function encryptGitHubToken(token: string): string {
  const key = crypto.createHash("sha256").update(ENV.APP_ENCRYPTION_KEY).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return JSON.stringify({
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    value: encrypted.toString("base64")
  });
}

function decryptGitHubToken(payload: string): string {
  const parsed = JSON.parse(payload);
  const key = crypto.createHash("sha256").update(ENV.APP_ENCRYPTION_KEY).digest();
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(parsed.iv, "base64"));
  decipher.setAuthTag(Buffer.from(parsed.tag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(parsed.value, "base64")),
    decipher.final()
  ]).toString("utf8");
}

export async function listIntegrations(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const connections = await dbQuery<any>(
      "SELECT provider, status, last_sync, last_error FROM integration_connections WHERE user_id = ?",
      [userId]
    );
    const byProvider = new Map(connections.map(row => [row.provider, row]));
    res.json(providers.map(provider => {
      const connection = byProvider.get(provider.id);
      return {
        ...provider,
        connected: connection?.status === "Connected",
        status: connection?.status || "Disconnected",
        lastSync: connection?.last_sync ? new Date(connection.last_sync).toLocaleString() : "Never",
        error: connection?.last_error || null
      };
    }));
  } catch (err: any) {
    res.status(500).json({ error: "Failed to list integrations." });
  }
}

export async function testIntegration(req: Request, res: Response) {
  const provider = String(req.params.provider || "");
  if (!providers.some(item => item.id === provider)) {
    return res.status(404).json({ error: "Unknown integration provider." });
  }
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: "Authentication required." });
  if (provider === "github") {
    const connection = await dbQueryOne<{ config_json: unknown }>(
      "SELECT config_json FROM integration_connections WHERE user_id = ? AND provider = 'github' AND status = 'Connected'",
      [userId]
    );
    if (!connection) return res.status(503).json({ error: "GitHub is not connected.", provider, status: "Disconnected" });
    try {
      const config = typeof connection.config_json === "string"
        ? JSON.parse(connection.config_json)
        : connection.config_json;
      const token = decryptGitHubToken(String(config?.encryptedToken || ""));
      const response = await fetch("https://api.github.com/user", {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "Nexus-RAG-AI" }
      });
      if (!response.ok) throw new Error(`GitHub API returned ${response.status}`);
      const user: any = await response.json();
      await dbExecute(
        "UPDATE integration_connections SET last_sync = NOW(), last_error = NULL WHERE user_id = ? AND provider = 'github'",
        [userId]
      );
      return res.json({ provider, status: "Connected", account: user.login || null });
    } catch (error: any) {
      await dbExecute(
        "UPDATE integration_connections SET status = 'Error', last_error = ? WHERE user_id = ? AND provider = 'github'",
        [error.message, userId]
      );
      return res.status(502).json({ error: "GitHub connection test failed.", provider, status: "Error" });
    }
  }
  res.status(503).json({
    error: "OAuth credentials or provider access are not configured.",
    provider,
    status: "Disconnected"
  });
}

export async function disconnectIntegration(req: Request, res: Response) {
  try {
    const provider = String(req.params.provider || "");
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    if (!providers.some(item => item.id === provider)) {
      return res.status(404).json({ error: "Unknown integration provider." });
    }
    const existing = await dbQueryOne<{ id: string }>(
      "SELECT id FROM integration_connections WHERE user_id = ? AND provider = ?",
      [userId, provider]
    );
    if (existing) {
      await dbExecute(
        "UPDATE integration_connections SET status = 'Disconnected', secret_reference = NULL, last_error = NULL WHERE id = ?",
        [existing.id]
      );
    } else {
      await dbExecute(
        "INSERT INTO integration_connections (id, user_id, provider, status) VALUES (?, ?, ?, 'Disconnected')",
        [makeId("int"), userId, provider]
      );
    }
    res.json({ message: "Integration disconnected.", provider, status: "Disconnected" });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to disconnect integration." });
  }
}

export async function configureIntegration(req: Request, res: Response) {
  try {
    const provider = String(req.params.provider || "");
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    if (!providers.some(item => item.id === provider)) {
      return res.status(404).json({ error: "Unknown integration provider." });
    }
    const credential = typeof req.body?.credential === "string" ? req.body.credential.trim() : "";
    if (!credential) return res.status(400).json({ error: "An OAuth configuration or credential is required." });
    const secretReference = `env:${provider.toUpperCase()}_OAUTH_HASH_${crypto.createHash("sha256").update(credential).digest("hex").slice(0,12)}`;
    await dbExecute(
      `INSERT INTO integration_connections (id, user_id, provider, status, secret_reference, last_error)
       VALUES (?, ?, ?, 'Configured', ?, 'Provider OAuth handshake not configured')
       ON CONFLICT (user_id, provider) DO UPDATE SET
         status = EXCLUDED.status,
         secret_reference = EXCLUDED.secret_reference,
         last_error = EXCLUDED.last_error`,
      [makeId("int"), userId, provider, secretReference]
    );
    res.status(202).json({
      provider,
      status: "Configured",
      message: "Credential reference stored. Live OAuth connection is still required."
    });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to configure integration." });
  }
}

export async function getGitHubAuthorizationUrl(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    if (!ENV.GITHUB.CLIENT_ID || !ENV.GITHUB.CLIENT_SECRET) {
      return res.status(503).json({
        error: "GitHub OAuth is not configured. Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in .env."
      });
    }
    const state = crypto.randomBytes(24).toString("base64url");
    githubOAuthStates.set(state, { userId, expiresAt: Date.now() + 10 * 60 * 1000 });
    const params = new URLSearchParams({
      client_id: ENV.GITHUB.CLIENT_ID,
      redirect_uri: ENV.GITHUB.REDIRECT_URI,
      scope: "read:user repo",
      state
    });
    res.json({ url: `https://github.com/login/oauth/authorize?${params.toString()}` });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to start GitHub OAuth." });
  }
}

export async function githubOAuthCallback(req: Request, res: Response) {
  try {
    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";
    const oauthState = githubOAuthStates.get(state);
    githubOAuthStates.delete(state);
    if (!code || !oauthState || oauthState.expiresAt < Date.now()) {
      return res.redirect("/?integration=github&status=error");
    }
    if (!ENV.GITHUB.CLIENT_ID || !ENV.GITHUB.CLIENT_SECRET) {
      return res.redirect("/?integration=github&status=not-configured");
    }
    const tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        client_id: ENV.GITHUB.CLIENT_ID,
        client_secret: ENV.GITHUB.CLIENT_SECRET,
        code,
        redirect_uri: ENV.GITHUB.REDIRECT_URI
      })
    });
    const tokenData: any = await tokenResponse.json();
    if (!tokenResponse.ok || !tokenData.access_token) {
      return res.redirect("/?integration=github&status=error");
    }
    const encryptedToken = encryptGitHubToken(tokenData.access_token);
    await dbExecute(
      `INSERT INTO integration_connections
       (id, user_id, provider, status, config_json, secret_reference, last_sync)
       VALUES (?, ?, 'github', 'Connected', ?, 'github-oauth', NOW())
       ON CONFLICT (user_id, provider) DO UPDATE SET
         status = EXCLUDED.status,
         config_json = EXCLUDED.config_json,
         secret_reference = EXCLUDED.secret_reference,
         last_sync = NOW(),
         last_error = NULL`,
      [makeId("int"), oauthState.userId, JSON.stringify({ encryptedToken })]
    );
    res.redirect("/?integration=github&status=connected");
  } catch (error: any) {
    res.redirect("/?integration=github&status=error");
  }
}
