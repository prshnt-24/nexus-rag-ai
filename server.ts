import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";

import { ENV } from "./server/config/env.ts";
import { initDatabase } from "./server/config/db.ts";
import { initQdrant } from "./server/config/qdrant.ts";
import { preloadVectorsFromMySql } from "./server/services/ragService.ts";

import {
  helmetMiddleware,
  corsMiddleware,
  apiLimiter,
} from "./server/middleware/security.ts";

import apiRoutes from "./server/routes/api.ts";
import { isGeminiConfigured } from "./server/services/geminiService.ts";
import { startAutomationScheduler } from "./server/services/automationScheduler.ts";

async function startServer() {
  const app = express();
  const PORT = ENV.PORT || 3000;
  let databaseReady = false;
  let qdrantReady = false;

  app.set("trust proxy", 1);
  app.use(helmetMiddleware);
  app.use(corsMiddleware);
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ extended: true, limit: "50mb" }));

  app.use((req, _res, next) => {
    const sensitiveKeys = ["password", "currentPassword", "newPassword", "token", "refreshToken", "secret", "apiKey", "authorization"];
    const originalUrl = req.originalUrl.replace(/([?&](?:token|refreshToken|secret|apiKey)=)[^&]*/gi, "$1[REDACTED]");
    if (req.method !== "GET") {
      const hasSensitiveBody = req.body && Object.keys(req.body).some(key => sensitiveKeys.includes(key));
      if (hasSensitiveBody) console.log(`[SECURITY] ${req.method} ${originalUrl} body=[REDACTED]`);
    }
    next();
  });

  const uploadsPath = path.join(process.cwd(), "uploads");
  app.use("/uploads", express.static(uploadsPath));

  app.get("/health", (_req, res) => {
    const ready = databaseReady && qdrantReady;
    res.status(ready ? 200 : 503).json({
      success: true,
      ready,
      status: ready ? "OK" : "DEGRADED",
      server: "NEXUS RAG AI",
      time: new Date().toISOString(),
      services: {
        server: true,
        database: databaseReady,
        qdrant: qdrantReady,
        geminiConfigured: isGeminiConfigured(),
      },
    });
  });

  app.get("/api/health", (_req, res) => {
    const ready = databaseReady && qdrantReady;
    res.status(ready ? 200 : 503).json({
      success: true,
      ready,
      status: ready ? "OK" : "DEGRADED",
      server: "NEXUS RAG AI API",
      time: new Date().toISOString(),
      services: {
        server: true,
        database: databaseReady,
        qdrant: qdrantReady,
        geminiConfigured: isGeminiConfigured(),
      },
    });
  });

  app.use("/api", apiLimiter, apiRoutes);

  console.log("");
  console.log("=================================================");
  console.log("NEXUS RAG AI BACKEND STARTING");
  console.log("=================================================");

  console.log("[SYSTEM] Initializing MySQL...");
  try {
    databaseReady = await initDatabase();
    console.log("[DB] MySQL initialization completed.");
    if (databaseReady) startAutomationScheduler();
  } catch (error: any) {
    console.error("[DB] MySQL initialization failed:", error?.message || error);
    databaseReady = false;
  }

  console.log("[SYSTEM] Initializing Qdrant...");
  try {
    qdrantReady = await initQdrant();
    console.log("[QDRANT] Qdrant initialization completed.");
  } catch (error: any) {
    console.error("[QDRANT] Qdrant initialization failed:", error?.message || error);
    qdrantReady = false;
  }

  void preloadVectorsFromMySql()
    .then((loadedVectors) => console.log("[RAG] Loaded " + loadedVectors + " vector embeddings."))
    .catch((error) => console.warn("[RAG] Vector preload failed:", error?.message || error));

  if (ENV.NODE_ENV !== "production") {
    console.log("[FRONTEND] Starting Vite development middleware...");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    console.log("[FRONTEND] Serving production build...");
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error("[SERVER ERROR]", err);
    if (res.headersSent) return;
    res.status(err?.status || 500).json({
      success: false,
      message: err?.message || "Internal server error",
    });
  });

  app.listen(PORT, "0.0.0.0", () => {
    console.log("");
    console.log("=================================================");
    console.log("NEXUS RAG AI BACKEND READY");
    console.log("=================================================");
    console.log("Application: http://localhost:" + PORT);
    console.log("Health:      http://localhost:" + PORT + "/health");
    console.log("API Health:  http://localhost:" + PORT + "/api/health");
    console.log("API Base:    http://localhost:" + PORT + "/api");
    console.log("MySQL:       " + ENV.MYSQL.HOST + ":" + ENV.MYSQL.PORT + "/" + ENV.MYSQL.DATABASE);
    console.log("Qdrant:      " + new URL(ENV.QDRANT.URL).origin);
    console.log("=================================================");
    console.log("");
  });
}

// --------------------------------------------------
// START APPLICATION
// --------------------------------------------------

startServer().catch((error) => {
  console.error("");
  console.error("=================================================");
  console.error("NEXUS RAG AI FAILED TO START");
  console.error("=================================================");
  console.error(
    error?.message || error
  );
  console.error("=================================================");
  console.error("");
  process.exit(1);
});
