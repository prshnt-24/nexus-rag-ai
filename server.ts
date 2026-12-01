import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";

import { ENV } from "./server/config/env.ts";
import { checkDatabaseConnection, closeDatabase, initDatabase } from "./server/config/db.ts";
import { checkQdrantConnection, initQdrant } from "./server/config/qdrant.ts";
import { preloadVectorsFromMySql } from "./server/services/ragService.ts";

import {
  helmetMiddleware,
  corsMiddleware,
  apiLimiter,
} from "./server/middleware/security.ts";

import apiRoutes from "./server/routes/api.ts";
import { isGeminiConfigured } from "./server/services/geminiService.ts";
import { startAutomationScheduler } from "./server/services/automationScheduler.ts";
import { healthHandler } from "./server/controllers/healthController.ts";
import { log } from "./server/utils/logger.ts";

async function startServer() {
  const app = express();
  const PORT = ENV.PORT || 3000;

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

  app.get("/health", healthHandler);

  app.use("/api", apiLimiter, apiRoutes);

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
    log("error", "http.unhandled_error", { status: err?.status || 500, error: err });
    if (res.headersSent) return;
    const status = Number.isInteger(err?.status) && err.status >= 400 && err.status < 500 ? err.status : 500;
    res.status(status).json({
      success: false,
      message: status < 500 && typeof err?.message === "string" ? err.message : "Internal server error",
    });
  });

  const server = app.listen(PORT, "0.0.0.0", () => {
    log("info", "server.listening", { port: PORT, host: "0.0.0.0", environment: ENV.NODE_ENV });
  });

  let dependencyCheckRunning = false;
  let schedulerStarted = false;
  let vectorsPreloaded = false;
  const initializeDependencies = async () => {
    if (dependencyCheckRunning) return;
    dependencyCheckRunning = true;
    try {
      let databaseReady = await checkDatabaseConnection();
      if (!databaseReady) {
        try {
          databaseReady = await initDatabase();
        } catch (error) {
          log("error", "startup.mysql_unavailable", { error });
        }
      }
      if (databaseReady && !schedulerStarted) {
        try {
          startAutomationScheduler();
          schedulerStarted = true;
        } catch (error) {
          log("error", "startup.scheduler_failed", { error });
        }
      }

      let qdrantReady = await checkQdrantConnection();
      if (!qdrantReady) {
        try {
          qdrantReady = await initQdrant();
        } catch (error) {
          log("error", "startup.qdrant_unavailable", { error });
        }
      }

      if (databaseReady && qdrantReady && isGeminiConfigured() && !vectorsPreloaded) {
        try {
          const loadedVectors = await preloadVectorsFromMySql();
          log("info", "rag.vectors.preloaded", { count: loadedVectors });
          vectorsPreloaded = true;
        } catch (error) {
          log("warn", "rag.vectors.preload_failed", { error });
        }
      }
    } finally {
      dependencyCheckRunning = false;
    }
  };

  void initializeDependencies();
  const dependencyRetry = setInterval(() => void initializeDependencies(), 30000);
  dependencyRetry.unref();

  process.on("unhandledRejection", (reason) => {
    log("error", "process.unhandled_rejection", { error: reason });
    server.close(() => process.exit(1));
    setTimeout(() => process.exit(1), 5000).unref();
  });
  process.on("uncaughtExceptionMonitor", error => log("error", "process.uncaught_exception", { error }));
  process.on("SIGTERM", () => {
    clearInterval(dependencyRetry);
    server.close(() => void closeDatabase().finally(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10000).unref();
  });
  process.on("SIGINT", () => {
    clearInterval(dependencyRetry);
    server.close(() => void closeDatabase().finally(() => process.exit(0)));
  });
}

// --------------------------------------------------
// START APPLICATION
// --------------------------------------------------

startServer().catch((error) => {
  log("error", "server.start_failed", { error });
  process.exit(1);
});
