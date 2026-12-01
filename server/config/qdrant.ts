import { QdrantClient } from "@qdrant/js-client-rest";
import { ENV } from "./env.ts";
import { log } from "../utils/logger.ts";
import crypto from "crypto";
import path from "path";
import fs from "fs";
import { spawn } from "child_process";

export interface VectorPoint {
  id: string;
  vector: number[];
  payload: {
    documentId: string;
    documentTitle: string;
    fileName: string;
    chunkIndex: number;
    pageNumber: number;
    text: string;
    category?: string;
    embeddingModel?: string;
  };
}

export interface SearchResult {
  id: string;
  score: number;
  payload: VectorPoint["payload"];
}

let qdrantClient: QdrantClient | null = null;
let isQdrantReady = false;

export function isQdrantEnabled(): boolean {
  return ENV.QDRANT.ENABLED;
}

function qdrantAddressForLogs(): string {
  try {
    return new URL(ENV.QDRANT.URL).origin;
  } catch {
    return "[invalid Qdrant URL]";
  }
}

/**
 * Convert arbitrary chunk ID strings into standard RFC-4122 compliant UUIDs required by Qdrant
 */
export function toQdrantUuid(id: string): string {
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return id;
  }
  const hash = crypto.createHash("md5").update(id).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20, 32)}`;
}

/**
 * Get or initialize the singleton QdrantClient instance
 */
export function getQdrantClient(): QdrantClient {
  if (!qdrantClient) {
    qdrantClient = new QdrantClient({
      url: ENV.QDRANT.URL,
      apiKey: ENV.QDRANT.API_KEY || undefined,
      timeout: ENV.QDRANT.REQUEST_TIMEOUT_MS,
      checkCompatibility: false
    });
  }
  return qdrantClient;
}

/**
 * Check if Qdrant daemon is reachable
 */
async function pingQdrant(): Promise<boolean> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1200);
  try {
    const res = await fetch(`${ENV.QDRANT.URL.replace(/\/+$/, "")}/collections`, {
      headers: ENV.QDRANT.API_KEY ? { "api-key": ENV.QDRANT.API_KEY } : {},
      signal: controller.signal
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

async function startLocalQdrantIfInstalled(): Promise<void> {
  let qdrantUrl: URL;
  try {
    qdrantUrl = new URL(ENV.QDRANT.URL);
  } catch {
    return;
  }

  const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);
  const port = Number(qdrantUrl.port || 6333);
  if (qdrantUrl.protocol !== "http:" || !localHosts.has(qdrantUrl.hostname) || port !== 6333) return;

  const dataDirectory = path.join(process.cwd(), "storage", "qdrant");
  const binaryName = process.platform === "win32" ? "qdrant.exe" : "qdrant";
  const binaryPath = path.join(dataDirectory, "bin", binaryName);
  if (!fs.existsSync(binaryPath)) return;

  try {
    fs.mkdirSync(dataDirectory, { recursive: true });
    const childEnv: NodeJS.ProcessEnv = {};
    for (const key of ["PATH", "SYSTEMROOT", "WINDIR", "TEMP", "TMP", "USERPROFILE", "HOME"]) {
      if (process.env[key]) childEnv[key] = process.env[key];
    }
    childEnv.QDRANT__SERVICE__HOST = "127.0.0.1";
    childEnv.QDRANT__SERVICE__HTTP_PORT = String(port);
    if (ENV.QDRANT.API_KEY) childEnv.QDRANT__SERVICE__API_KEY = ENV.QDRANT.API_KEY;

    const child = spawn(binaryPath, [], {
      cwd: dataDirectory,
      detached: true,
      stdio: "ignore",
      windowsHide: true,
      env: childEnv,
    });
    child.unref();

    for (let attempt = 0; attempt < 16; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 500));
      if (await pingQdrant()) {
        console.log("[Qdrant] Started the installed local daemon on 127.0.0.1:6333.");
        return;
      }
    }
  } catch (error: any) {
    console.warn("[Qdrant] Could not start the installed local daemon:", error?.message || error);
  }
}

function configuredVectorSizes(vectors: unknown): number[] {
  if (typeof vectors === "number") return [vectors];
  if (!vectors || typeof vectors !== "object") return [];
  const defaultVectorSize = (vectors as { size?: unknown }).size;
  if (typeof defaultVectorSize === "number") return [defaultVectorSize];
  return Object.values(vectors as Record<string, unknown>)
    .flatMap(vector => vector && typeof vector === "object" && typeof (vector as { size?: unknown }).size === "number"
      ? [(vector as { size: number }).size]
      : []);
}

/** Initialize the configured Qdrant collection without changing existing data. */
export async function initQdrant(): Promise<boolean> {
  if (!isQdrantEnabled()) {
    isQdrantReady = false;
    return false;
  }

  try {
    const address = new URL(ENV.QDRANT.URL);
    const isLocal = ["localhost", "127.0.0.1", "::1"].includes(address.hostname);
    if (ENV.NODE_ENV === "production" && (isLocal || address.protocol !== "https:")) {
      throw new Error("Production QDRANT_URL must use an external HTTPS endpoint.");
    }
    if (ENV.NODE_ENV === "production" && !ENV.QDRANT.API_KEY.trim()) {
      throw new Error("QDRANT_API_KEY must be configured in production.");
    }
    if (!Number.isInteger(ENV.QDRANT.REQUEST_TIMEOUT_MS) || ENV.QDRANT.REQUEST_TIMEOUT_MS < 1000) {
      throw new Error("QDRANT_TIMEOUT_MS must be at least 1000.");
    }

    if (!(await pingQdrant())) {
      if (ENV.NODE_ENV !== "production") await startLocalQdrantIfInstalled();
    }
    if (!(await pingQdrant())) {
      log("error", "qdrant.connection_failed", { endpoint: qdrantAddressForLogs() });
      isQdrantReady = false;
      return false;
    }

    const client = getQdrantClient();
    const collectionName = ENV.QDRANT.COLLECTION;

    const collectionsRes = await client.getCollections();
    const exists = collectionsRes.collections.some(c => c.name === collectionName);
    const vectorSize = ENV.GEMINI_EMBEDDING_DIMENSIONS;

    if (!exists) {
      log("info", "qdrant.collection.create_started", { collection: collectionName, dimensions: vectorSize });
      await client.createCollection(collectionName, {
        vectors: {
          size: vectorSize,
          distance: "Cosine",
        },
      });
      console.log(`[Qdrant] Collection '${collectionName}' created successfully.`);
    } else {
      const info = await client.getCollection(collectionName);
      const sizes = configuredVectorSizes(info.config.params.vectors);
      if (sizes.length === 0 || sizes.some(size => size !== vectorSize)) {
      log("error", "qdrant.collection.dimension_mismatch", { collection: collectionName, actualDimensions: sizes, expectedDimensions: vectorSize });
        isQdrantReady = false;
        return false;
      }
      log("info", "qdrant.collection.verified", { collection: collectionName, dimensions: vectorSize });
    }

    isQdrantReady = true;
    return true;
  } catch (err: any) {
    log("error", "qdrant.initialization_failed", { endpoint: qdrantAddressForLogs(), error: err });
    isQdrantReady = false;
    return false;
  }
}

export async function checkQdrantConnection(): Promise<boolean> {
  if (!isQdrantEnabled()) {
    isQdrantReady = false;
    return false;
  }

  if (!(await pingQdrant())) {
    isQdrantReady = false;
    return false;
  }
  try {
    const info = await getQdrantClient().getCollection(ENV.QDRANT.COLLECTION);
    const sizes = configuredVectorSizes(info.config.params.vectors);
    const ready = sizes.length > 0 && sizes.every(size => size === ENV.GEMINI_EMBEDDING_DIMENSIONS);
    isQdrantReady = ready;
    return ready;
  } catch {
    isQdrantReady = false;
    return false;
  }
}

/**
 * Upsert vector points directly into Qdrant vector database
 */
export async function upsertVectors(points: VectorPoint[]): Promise<void> {
  if (!isQdrantEnabled() || points.length === 0) return;

  const expectedSize = ENV.GEMINI_EMBEDDING_DIMENSIONS;
  const invalidPoint = points.find(point => point.vector.length !== expectedSize || !point.vector.every(Number.isFinite));
  if (invalidPoint) {
    throw new Error(`Vector '${invalidPoint.id}' does not match configured embedding size ${expectedSize}.`);
  }

  if (!isQdrantReady && !(await initQdrant())) {
    throw new Error("Qdrant is unavailable or its collection configuration does not match the embedding model.");
  }

  const client = getQdrantClient();
  const collectionName = ENV.QDRANT.COLLECTION;

  const qdrantPoints = points.map(p => ({
    id: toQdrantUuid(p.id),
    vector: p.vector,
    payload: {
      chunkId: p.id,
      documentId: p.payload.documentId,
      documentTitle: p.payload.documentTitle,
      fileName: p.payload.fileName,
      chunkIndex: p.payload.chunkIndex,
      pageNumber: p.payload.pageNumber,
      text: p.payload.text,
      category: p.payload.category || "General",
      embeddingModel: p.payload.embeddingModel || ENV.GEMINI_EMBEDDING_MODEL,
    }
  }));

  // Batch upsert in chunks of 50
  const batchSize = 50;
  for (let i = 0; i < qdrantPoints.length; i += batchSize) {
    const batch = qdrantPoints.slice(i, i + batchSize);
    await client.upsert(collectionName, {
      wait: true,
      points: batch
    });
  }

  console.log(`[Qdrant] Successfully upserted ${points.length} vector points to '${collectionName}'.`);
}

/**
 * Execute vector search with cosine distance metric in Qdrant
 */
export async function searchVectors(
  queryVector: number[],
  topK = 5,
  filterDocId?: string,
  allowedDocumentIds?: string[]
): Promise<SearchResult[]> {
  try {
    if (!isQdrantEnabled()) return [];
    if (allowedDocumentIds && allowedDocumentIds.length === 0) return [];
    if (!isQdrantReady && !(await initQdrant())) return [];
    const client = getQdrantClient();
    const collectionName = ENV.QDRANT.COLLECTION;
    if (queryVector.length !== ENV.GEMINI_EMBEDDING_DIMENSIONS) return [];
    const must: any[] = [{
      key: "embeddingModel",
      match: { value: ENV.GEMINI_EMBEDDING_MODEL },
    }];
    if (filterDocId) {
      must.push({ key: "documentId", match: { value: filterDocId } });
    } else if (allowedDocumentIds) {
      must.push({ key: "documentId", match: { any: allowedDocumentIds } });
    }

    const queryResponse = await client.query(collectionName, {
      query: queryVector,
      limit: topK,
      filter: { must },
      with_payload: true
    });

    const results: SearchResult[] = (queryResponse.points || []).map((pt: any) => ({
      id: pt.payload?.chunkId || String(pt.id),
      score: typeof pt.score === "number" ? pt.score : 0,
      payload: {
        documentId: pt.payload?.documentId || "",
        documentTitle: pt.payload?.documentTitle || "",
        fileName: pt.payload?.fileName || "",
        chunkIndex: Number(pt.payload?.chunkIndex) || 0,
        pageNumber: Number(pt.payload?.pageNumber) || 1,
        text: pt.payload?.text || "",
        category: pt.payload?.category || "General"
      }
    }));

    return results;
  } catch (err: any) {
    console.error("[Qdrant] Search error in Qdrant:", err.message);
    return [];
  }
}

/**
 * Delete vectors matching a documentId from Qdrant
 */
export async function deleteVectorsByDocumentId(documentId: string): Promise<void> {
  if (!isQdrantEnabled()) return;

  try {
    const client = getQdrantClient();
    const collectionName = ENV.QDRANT.COLLECTION;

    await client.delete(collectionName, {
      wait: true,
      filter: {
        must: [
          {
            key: "documentId",
            match: { value: documentId }
          }
        ]
      }
    });
    console.log(`[Qdrant] Deleted vectors for document '${documentId}'.`);
  } catch (err: any) {
    console.warn(`[Qdrant] Warning deleting vectors for document '${documentId}':`, err.message);
  }
}

/**
 * Get live status & vector count of Qdrant collection
 */
export async function getQdrantStatus(): Promise<{
  isReady: boolean;
  collection: string;
  pointsCount: number;
  vectorsCount: number;
  status: string;
}> {
  if (!isQdrantEnabled()) {
    return {
      isReady: false,
      collection: ENV.QDRANT.COLLECTION,
      pointsCount: 0,
      vectorsCount: 0,
      status: "disabled"
    };
  }

  try {
    const client = getQdrantClient();
    const collectionName = ENV.QDRANT.COLLECTION;
    const countRes = await client.count(collectionName);
    const info = await client.getCollection(collectionName);

    return {
      isReady: isQdrantReady,
      collection: collectionName,
      pointsCount: countRes.count,
      vectorsCount: (info as any).vectors_count || info.indexed_vectors_count || countRes.count,
      status: info.status || "green"
    };
  } catch (err: any) {
    return {
      isReady: isQdrantReady,
      collection: ENV.QDRANT.COLLECTION,
      pointsCount: 0,
      vectorsCount: 0,
      status: "offline"
    };
  }
}
