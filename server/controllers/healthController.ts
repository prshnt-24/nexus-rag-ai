import type { Request, Response } from "express";
import { checkDatabaseConnection } from "../config/db.ts";
import { checkQdrantConnection } from "../config/qdrant.ts";
import { isGeminiConfigured } from "../services/geminiService.ts";

export interface HealthDependencies {
  database: boolean;
  qdrant: boolean;
  geminiConfigured: boolean;
}

export function buildHealthPayload(services: HealthDependencies) {
  const ready = services.database && services.geminiConfigured;
  return {
    success: ready,
    ready,
    status: ready && services.qdrant ? "healthy" : "degraded",
    server: "NEXUS RAG AI",
    timestamp: new Date().toISOString(),
    services: {
      server: true,
      database: services.database,
      qdrant: services.qdrant,
      geminiConfigured: services.geminiConfigured,
    },
  };
}

export async function healthHandler(_req: Request, res: Response): Promise<void> {
  const [database, qdrant] = await Promise.all([
    checkDatabaseConnection(),
    checkQdrantConnection(),
  ]);
  const payload = buildHealthPayload({ database, qdrant, geminiConfigured: isGeminiConfigured() });
  res.status(payload.ready ? 200 : 503).json(payload);
}
