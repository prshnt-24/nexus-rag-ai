import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { ENV } from "../config/env.ts";
import { dbQueryOne } from "../config/db.ts";

export interface AuthUser {
  id: string;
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
 * Strict authentication middleware: Requires a valid signed JWT
 * and verifies that the user exists in MySQL.
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.startsWith("Bearer ") ? authHeader.split(" ")[1] : null;

  if (!token) {
    return res.status(401).json({ error: "Access token required. Please login." });
  }

  try {
    const decoded = jwt.verify(token, ENV.JWT_SECRET) as AuthUser;
    const user = await dbQueryOne<{ id: string; email: string; role: string; name: string }>(
      "SELECT id, email, role, name FROM users WHERE id = ?",
      [decoded.id]
    );

    if (!user) {
      return res.status(401).json({ error: "User session expired or user account not found." });
    }

    req.user = {
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name
    };
    next();
  } catch (err: any) {
    return res.status(403).json({ error: "Invalid or expired access token." });
  }
}

/**
 * Optional authentication: Authenticates token if provided,
 * otherwise falls back to the active user in MySQL for seamless sandbox usage.
 */
export async function optionalAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.startsWith("Bearer ") ? authHeader.split(" ")[1] : null;

  if (token) {
    try {
      const decoded = jwt.verify(token, ENV.JWT_SECRET) as AuthUser;
      const user = await dbQueryOne<{ id: string; email: string; role: string; name: string }>(
        "SELECT id, email, role, name FROM users WHERE id = ?",
        [decoded.id]
      );
      if (user) {
        req.user = {
          id: user.id,
          email: user.email,
          role: user.role,
          name: user.name
        };
        return next();
      }
    } catch {
      // ignore invalid token in optional mode and continue to default user
    }
  }

  return res.status(401).json({ error: "Access token required." });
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
