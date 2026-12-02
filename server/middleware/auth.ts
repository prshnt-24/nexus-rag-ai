import { Request, Response, NextFunction } from "express";
import { dbQueryOne } from "../config/db.ts";
import { createSupabaseAuthClient } from "../config/supabase.ts";

export interface AuthUser {
  id: string;
  authUserId: string;
  email: string;
  role: string;
  name: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

/**
 * Verify the bearer token with Supabase Auth and load its application profile.
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.startsWith("Bearer ") ? authHeader.split(" ")[1] : null;

  if (!token) {
    return res.status(401).json({ error: "Access token required. Please login." });
  }

  try {
    const auth = createSupabaseAuthClient();
    const { data, error } = await auth.auth.getUser(token);
    if (error || !data.user) {
      const status = error?.status === 401 ? 401 : 503;
      return res.status(status).json({
        error: status === 401 ? "Invalid or expired access token." : "Supabase Auth is temporarily unavailable.",
      });
    }

    const user = await dbQueryOne<{ id: string; email: string; role: string; name: string }>(
      "SELECT id, email, role, name FROM users WHERE auth_user_id = ?",
      [data.user.id]
    );

    if (!user) {
      return res.status(401).json({ error: "User session expired or user account not found." });
    }

    req.user = {
      id: user.id,
      authUserId: data.user.id,
      email: user.email,
      role: user.role,
      name: user.name
    };
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Authentication is optional only when the caller provides no bearer token.
 */
export async function optionalAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.startsWith("Bearer ") ? authHeader.split(" ")[1] : null;

  if (token) {
    try {
      const auth = createSupabaseAuthClient();
      const { data, error } = await auth.auth.getUser(token);
      if (error || !data.user) {
        return res.status(401).json({ error: "Invalid or expired access token." });
      }
      const user = await dbQueryOne<{ id: string; email: string; role: string; name: string }>(
        "SELECT id, email, role, name FROM users WHERE auth_user_id = ?",
        [data.user.id]
      );
      if (user) {
        req.user = {
          id: user.id,
          authUserId: data.user.id,
          email: user.email,
          role: user.role,
          name: user.name
        };
        return next();
      }
      return res.status(401).json({ error: "User account not found." });
    } catch (error) {
      return next(error);
    }
  }

  return next();
}

/**
 * Role-Based Access Control (RBAC) middleware
 */
export function requireRole(...allowedRoles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: "Authentication required." });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Forbidden: Requires one of [${allowedRoles.join(", ")}] role. Current role: ${req.user.role}`
      });
    }

    next();
  };
}
