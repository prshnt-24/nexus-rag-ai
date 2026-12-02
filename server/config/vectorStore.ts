import { dbExecute, dbQuery, dbQueryOne } from "./db.ts";
import { ENV } from "./env.ts";
import { log } from "../utils/logger.ts";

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

let vectorStoreReady = false;

export function formatVectorForPostgres(vector: number[]): string {
  if (vector.length !== ENV.GEMINI_EMBEDDING_DIMENSIONS || !vector.every(Number.isFinite)) {
    throw new Error(`Vector must contain ${ENV.GEMINI_EMBEDDING_DIMENSIONS} finite numbers.`);
  }
  return `[${vector.join(",")}]`;
}

export async function initVectorStore(): Promise<boolean> {
  if (ENV.GEMINI_EMBEDDING_DIMENSIONS !== 768) {
    throw new Error("Supabase pgvector schema currently requires GEMINI_EMBEDDING_DIMENSIONS=768.");
  }
  try {
    await dbQueryOne<{ count: string }>("SELECT COUNT(*)::text AS count FROM document_chunks");
    vectorStoreReady = true;
    log("info", "supabase.pgvector.ready", { dimensions: ENV.GEMINI_EMBEDDING_DIMENSIONS });
    return true;
  } catch (error) {
    vectorStoreReady = false;
    log("error", "supabase.pgvector.initialization_failed", { error });
    return false;
  }
}

export async function checkVectorStoreConnection(): Promise<boolean> {
  if (!vectorStoreReady) return false;
  try {
    await dbQueryOne<{ count: string }>("SELECT COUNT(*)::text AS count FROM document_chunks");
    return true;
  } catch {
    vectorStoreReady = false;
    return false;
  }
}

export async function upsertVectors(points: VectorPoint[]): Promise<void> {
  if (points.length === 0) return;
  if (!vectorStoreReady && !(await initVectorStore())) {
    throw new Error("Supabase pgvector is unavailable.");
  }
  for (let offset = 0; offset < points.length; offset += 25) {
    const batch = points.slice(offset, offset + 25);
    await Promise.all(batch.map(point => dbExecute(
      `UPDATE document_chunks
       SET embedding = ?::extensions.vector,
           embedding_json = ?::jsonb,
           embedding_model = ?
       WHERE id = ?`,
      [
        formatVectorForPostgres(point.vector),
        JSON.stringify(point.vector),
        point.payload.embeddingModel || ENV.GEMINI_EMBEDDING_MODEL,
        point.id,
      ]
    )));
  }
}

export async function searchVectors(
  queryVector: number[],
  topK = 5,
  filterDocId?: string,
  allowedDocumentIds?: string[]
): Promise<SearchResult[]> {
  if (allowedDocumentIds && allowedDocumentIds.length === 0) return [];
  if (!vectorStoreReady && !(await initVectorStore())) return [];

  const query = formatVectorForPostgres(queryVector);
  const params: unknown[] = [query, ENV.GEMINI_EMBEDDING_MODEL];
  const filters = ["c.embedding IS NOT NULL", "c.embedding_model = $2"];
  if (filterDocId) {
    params.push(filterDocId);
    filters.push(`c.document_id = $${params.length}`);
  } else if (allowedDocumentIds) {
    params.push(allowedDocumentIds);
    filters.push(`c.document_id = ANY($${params.length}::text[])`);
  }
  params.push(Math.max(1, Math.min(100, Math.trunc(topK) || 5)));

  const sql = `
    SELECT c.id, c.document_id, d.title, d.file_name, d.category, c.chunk_index, c.page_number, c.content,
           1 - (c.embedding OPERATOR(extensions.<=>) $1::extensions.vector) AS score
    FROM document_chunks c
    JOIN documents d ON d.id = c.document_id
    WHERE ${filters.join(" AND ")}
    ORDER BY c.embedding OPERATOR(extensions.<=>) $1::extensions.vector
    LIMIT $${params.length}`;

  const rows = await dbQuery<{
    id: string;
    document_id: string;
    title: string;
    file_name: string;
    category: string | null;
    chunk_index: number;
    page_number: number;
    content: string;
    score: number;
  }>(sql, params);

  return rows.map(row => ({
    id: row.id,
    score: Number(row.score) || 0,
    payload: {
      documentId: row.document_id,
      documentTitle: row.title || row.file_name,
      fileName: row.file_name,
      chunkIndex: Number(row.chunk_index),
      pageNumber: Number(row.page_number),
      text: row.content,
      category: row.category || "General",
      embeddingModel: ENV.GEMINI_EMBEDDING_MODEL,
    },
  }));
}

export async function deleteVectorsByDocumentId(documentId: string): Promise<void> {
  await dbExecute(
    "UPDATE document_chunks SET embedding = NULL, embedding_json = NULL, embedding_model = NULL WHERE document_id = ?",
    [documentId]
  );
}

export async function getVectorStoreStatus(): Promise<{
  isReady: boolean;
  collection: string;
  pointsCount: number;
  vectorsCount: number;
  status: string;
}> {
  try {
    const count = await dbQueryOne<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM document_chunks WHERE embedding IS NOT NULL"
    );
    const vectorCount = Number(count?.count || 0);
    return {
      isReady: vectorStoreReady,
      collection: "supabase_pgvector",
      pointsCount: vectorCount,
      vectorsCount: vectorCount,
      status: vectorStoreReady ? "ready" : "offline",
    };
  } catch (error) {
    log("error", "supabase.pgvector.status_failed", { error });
    return {
      isReady: false,
      collection: "supabase_pgvector",
      pointsCount: 0,
      vectorsCount: 0,
      status: "offline",
    };
  }
}
