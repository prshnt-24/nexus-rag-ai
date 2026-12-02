import dotenv from "dotenv";
dotenv.config();

export const ENV = {
  NODE_ENV: process.env.NODE_ENV || "development",
  PORT: Number(process.env.PORT || 3000),
  APP_URL: process.env.APP_URL || process.env.FRONTEND_URL || "http://localhost:3000",
  FRONTEND_URL: process.env.FRONTEND_URL || "http://localhost:5173",

  GEMINI_API_KEY: process.env.GEMINI_API_KEY || "",
  GEMINI_MODEL: process.env.GEMINI_MODEL || "gemini-flash-latest",
  GEMINI_FALLBACK_MODELS: (process.env.GEMINI_FALLBACK_MODELS || "gemini-3.7-flash,gemini-3.5-flash")
    .split(",")
    .map(model => model.trim())
    .filter(Boolean),
  GEMINI_EMBEDDING_MODEL: process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-2-preview",
  GEMINI_EMBEDDING_DIMENSIONS: Number(process.env.GEMINI_EMBEDDING_DIMENSIONS || 768),
  PDF_OCR_LANGUAGE: process.env.PDF_OCR_LANGUAGE || "eng",
  PDF_OCR_MAX_PAGES: Number(process.env.PDF_OCR_MAX_PAGES || 100),

  APP_ENCRYPTION_KEY: process.env.APP_ENCRYPTION_KEY || process.env.JWT_SECRET || "development-secret-change-me",

  SUPABASE: {
    URL: process.env.SUPABASE_URL || "",
    ANON_KEY: process.env.SUPABASE_ANON_KEY || "",
    SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY || "",
    DB_URL: process.env.SUPABASE_DB_URL || "",
    DB_POOL_SIZE: Number(process.env.SUPABASE_DB_POOL_SIZE || (process.env.VERCEL ? 1 : 5)),
    DB_CONNECT_TIMEOUT_MS: Number(process.env.SUPABASE_DB_CONNECT_TIMEOUT_MS || 10000),
    DB_SSL: process.env.SUPABASE_DB_SSL !== "false",
    DB_SSL_REJECT_UNAUTHORIZED: process.env.SUPABASE_DB_SSL_REJECT_UNAUTHORIZED !== "false",
    STORAGE_BUCKET: process.env.SUPABASE_STORAGE_BUCKET || "documents",
    AUTO_MIGRATE: process.env.SUPABASE_AUTO_MIGRATE
      ? process.env.SUPABASE_AUTO_MIGRATE !== "false"
      : !process.env.VERCEL,
  },

  GITHUB: {
    CLIENT_ID: process.env.GITHUB_CLIENT_ID || "",
    CLIENT_SECRET: process.env.GITHUB_CLIENT_SECRET || "",
    REDIRECT_URI: process.env.GITHUB_REDIRECT_URI || "http://localhost:3000/api/integrations/github/callback",
  },

  GEMINI: {
    API_KEY: process.env.GEMINI_API_KEY || "",
    MODEL: process.env.GEMINI_MODEL || "gemini-flash-latest",
    FALLBACK_MODELS: (process.env.GEMINI_FALLBACK_MODELS || "gemini-3.7-flash,gemini-3.5-flash")
      .split(",")
      .map(model => model.trim())
      .filter(Boolean),
    EMBEDDING_MODEL: process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-2-preview",
    EMBEDDING_DIMENSIONS: Number(process.env.GEMINI_EMBEDDING_DIMENSIONS || 768),
  },
};

const configuredEncryptionKey = ENV.APP_ENCRYPTION_KEY;
const usesDefaultEncryptionKey = ["development-secret-change-me", "change-me", "secret"].includes(configuredEncryptionKey);
if (ENV.NODE_ENV === "production" && (usesDefaultEncryptionKey || configuredEncryptionKey.length < 32)) {
  throw new Error("APP_ENCRYPTION_KEY must be set to a unique value with at least 32 characters in production.");
}

if (!Number.isInteger(ENV.GEMINI_EMBEDDING_DIMENSIONS) || ENV.GEMINI_EMBEDDING_DIMENSIONS < 128 || ENV.GEMINI_EMBEDDING_DIMENSIONS > 3072) {
  throw new Error("GEMINI_EMBEDDING_DIMENSIONS must be an integer between 128 and 3072.");
}

if (!Number.isInteger(ENV.PDF_OCR_MAX_PAGES) || ENV.PDF_OCR_MAX_PAGES < 1 || ENV.PDF_OCR_MAX_PAGES > 500) {
  throw new Error("PDF_OCR_MAX_PAGES must be an integer between 1 and 500.");
}
