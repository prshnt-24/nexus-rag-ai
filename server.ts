import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import app, { ensureServerDependencies } from "./server/app.ts";
import { closeDatabase } from "./server/config/db.ts";
import { preloadVectorsFromSupabase } from "./server/services/ragService.ts";
import { startAutomationScheduler } from "./server/services/automationScheduler.ts";
import { ENV } from "./server/config/env.ts";
import { log } from "./server/utils/logger.ts";

async function startServer() {
  const PORT = ENV.PORT || 3000;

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
      await ensureServerDependencies();
      if (!schedulerStarted) {
        startAutomationScheduler();
        schedulerStarted = true;
      }
      if (!vectorsPreloaded) {
        const loadedVectors = await preloadVectorsFromSupabase();
        log("info", "rag.vectors.preloaded", { count: loadedVectors });
        vectorsPreloaded = true;
      }
    } catch (error) {
      log("error", "startup.dependencies_unavailable", { error });
    } finally {
      dependencyCheckRunning = false;
    }
  };

  void initializeDependencies();
  const dependencyRetry = setInterval(() => void initializeDependencies(), 30000);
  dependencyRetry.unref();

  process.on("unhandledRejection", reason => {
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

startServer().catch(error => {
  log("error", "server.start_failed", { error });
  process.exit(1);
});
