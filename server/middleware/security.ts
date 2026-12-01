import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { Request, Response, NextFunction } from "express";
import { ENV } from "../config/env.ts";

// Security headers with Helmet configured for iframe embedding & Vite scripts
export const helmetMiddleware = helmet({
  contentSecurityPolicy: false, // Vite inline scripts & tailwind need flexibility in dev/iframe
  crossOriginEmbedderPolicy: false
});

function toOrigin(value: string): string | null {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

const allowedOrigins = new Set(
  [
    ENV.APP_URL,
    ENV.FRONTEND_URL,
    "http://localhost:3000",
    "http://127.0.0.1:3000",
  ]
    .map(toOrigin)
    .filter((origin): origin is string => Boolean(origin))
);

// Allow same-origin requests and explicitly configured application origins.
export const corsMiddleware = cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(new Error("Origin is not allowed by CORS."));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"]
});

// Rate limiter for API routes
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 300, // limit each IP to 300 requests per window
  standardHeaders: true,
  legacyHeaders: false,
  validate: false, // Disables X-Forwarded-For & Forwarded validation errors in Cloud Run reverse proxy
  message: {
    error: "Too many requests from this IP, please try again after 15 minutes."
  }
});

// Stricter limiter for Auth routes
export const authLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 50,
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
  message: {
    error: "Too many authentication attempts, please try again later."
  }
});
