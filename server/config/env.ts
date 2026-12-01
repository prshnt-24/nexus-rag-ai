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

  JWT_SECRET: process.env.JWT_SECRET || "development-secret-change-me",
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || "7d",

  MYSQL: {
    HOST: process.env.MYSQL_HOST || "localhost",
    PORT: Number(process.env.MYSQL_PORT || 3306),
    USER: process.env.MYSQL_USER || "root",
    PASSWORD: process.env.MYSQL_PASSWORD || "",
    DATABASE: process.env.MYSQL_DATABASE || "nexus_rag_ai",
    CONNECTION_LIMIT: Number(process.env.MYSQL_CONNECTION_LIMIT || 10),
    CONNECT_TIMEOUT_MS: Number(process.env.MYSQL_CONNECT_TIMEOUT_MS || 5000),
    SSL: process.env.MYSQL_SSL === "true",
    SSL_REJECT_UNAUTHORIZED: process.env.MYSQL_SSL_REJECT_UNAUTHORIZED !== "false",
    SSL_CA: process.env.MYSQL_SSL_CA || "",
  },

  QDRANT: {
    ENABLED: process.env.QDRANT_ENABLED?.toLowerCase() === "true" ||
      (process.env.QDRANT_ENABLED?.toLowerCase() !== "false" && Boolean(process.env.QDRANT_URL)),
    URL: process.env.QDRANT_URL || "http://localhost:6333",
    API_KEY: process.env.QDRANT_API_KEY || "",
    COLLECTION: process.env.QDRANT_COLLECTION || "nexus_documents",
    REQUEST_TIMEOUT_MS: Number(process.env.QDRANT_TIMEOUT_MS || 5000),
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

const configuredJwtSecret = ENV.JWT_SECRET;
const usesDefaultJwtSecret = ["development-secret-change-me", "change-me", "secret"].includes(configuredJwtSecret);
if (ENV.NODE_ENV === "production" && (usesDefaultJwtSecret || configuredJwtSecret.length < 32)) {
  throw new Error("JWT_SECRET must be set to a unique value with at least 32 characters in production.");
}

if (!Number.isInteger(ENV.GEMINI_EMBEDDING_DIMENSIONS) || ENV.GEMINI_EMBEDDING_DIMENSIONS < 128 || ENV.GEMINI_EMBEDDING_DIMENSIONS > 3072) {
  throw new Error("GEMINI_EMBEDDING_DIMENSIONS must be an integer between 128 and 3072.");
}

if (!Number.isInteger(ENV.PDF_OCR_MAX_PAGES) || ENV.PDF_OCR_MAX_PAGES < 1 || ENV.PDF_OCR_MAX_PAGES > 500) {
  throw new Error("PDF_OCR_MAX_PAGES must be an integer between 1 and 500.");
}

try {
  const qdrantUrl = new URL(ENV.QDRANT.URL);
  if (qdrantUrl.protocol !== "http:" && qdrantUrl.protocol !== "https:") throw new Error();
} catch {
  throw new Error("QDRANT_URL must be a valid HTTP or HTTPS URL.");
}
