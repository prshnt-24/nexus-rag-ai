import type { Request, Response } from "express";
import { checkDatabaseConnection } from "../config/db.ts";
import { checkVectorStoreConnection } from "../config/vectorStore.ts";
import { isGeminiConfigured } from "../services/geminiService.ts";

export interface HealthDependencies {
  database: boolean;
  vectorStore: boolean;
  geminiConfigured: boolean;
}

export function buildHealthPayload(services: HealthDependencies) {
  const ready = services.database && services.geminiConfigured;
  return {
    success: ready,
    ready,
    status: ready && services.vectorStore ? "healthy" : "degraded",
    server: "NEXUS RAG AI",
    timestamp: new Date().toISOString(),
    services: {
      server: true,
      database: services.database,
      vectorStore: services.vectorStore,
      geminiConfigured: services.geminiConfigured,
    },
  };
}

export async function healthHandler(_req: Request, res: Response): Promise<void> {
  const [database, vectorStore] = await Promise.all([
    checkDatabaseConnection(),
    checkVectorStoreConnection(),
  ]);
  const payload = buildHealthPayload({ database, vectorStore, geminiConfigured: isGeminiConfigured() });
  res.status(payload.ready ? 200 : 503).json(payload);
}
