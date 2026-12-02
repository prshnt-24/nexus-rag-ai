import express from "express";
import {
  apiLimiter,
  corsMiddleware,
  helmetMiddleware,
} from "./middleware/security.ts";
import apiRoutes from "./routes/api.ts";
import { log } from "./utils/logger.ts";
import { checkDatabaseConnection, initDatabase } from "./config/db.ts";
import { checkVectorStoreConnection, initVectorStore } from "./config/vectorStore.ts";
import { healthHandler } from "./controllers/healthController.ts";

let dependencyInitialization: Promise<void> | null = null;

export function ensureServerDependencies(): Promise<void> {
  if (!dependencyInitialization) {
    dependencyInitialization = (async () => {
      if (!(await checkDatabaseConnection())) await initDatabase();
      if (!(await checkVectorStoreConnection()) && !(await initVectorStore())) {
        throw new Error("Supabase pgvector initialization failed.");
      }
    })().catch(error => {
      dependencyInitialization = null;
      throw error;
    });
  }
  return dependencyInitialization;
}

export function createApiApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(helmetMiddleware);
  app.use(corsMiddleware);
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ extended: true, limit: "50mb" }));

  app.use("/api", apiLimiter, (req, res, next) => {
    void ensureServerDependencies().then(() => next(), error => {
      log("error", "request.dependencies_unavailable", { error });
      res.status(503).json({ success: false, message: "Backend dependencies are temporarily unavailable." });
    });
  });

  app.use((req, _res, next) => {
    const sensitiveKeys = ["password", "currentPassword", "newPassword", "token", "refreshToken", "secret", "apiKey", "authorization"];
    const originalUrl = req.originalUrl.replace(/([?&](?:token|refreshToken|secret|apiKey)=)[^&]*/gi, "$1[REDACTED]");
    if (req.method !== "GET") {
      const hasSensitiveBody = req.body && Object.keys(req.body).some(key => sensitiveKeys.includes(key));
      if (hasSensitiveBody) console.log(`[SECURITY] ${req.method} ${originalUrl} body=[REDACTED]`);
    }
    next();
  });

  app.get("/health", async (req, res) => {
    try {
      await ensureServerDependencies();
    } catch (error) {
      log("error", "health.dependencies_unavailable", { error });
    }
    await healthHandler(req, res);
  });
  app.use("/api", apiRoutes);

  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    log("error", "http.unhandled_error", { status: err?.status || 500, error: err });
    if (res.headersSent) return;
    const status = Number.isInteger(err?.status) && err.status >= 400 && err.status < 500 ? err.status : 500;
    res.status(status).json({
      success: false,
      message: status < 500 && typeof err?.message === "string" ? err.message : "Internal server error",
    });
  });

  return app;
}

export default createApiApp();
