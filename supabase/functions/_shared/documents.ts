import { type SupabaseClient } from "@supabase/supabase-js";
import { getEmbeddings, getEmbeddingModel } from "./gemini.ts";
import { makeId } from "./http.ts";

export interface ParsedPage {
  pageNumber: number;
  text: string;
}

export interface IndexedChunk {
  id: string;
  document_id: string;
  chunk_index: number;
  page_number: number;
  content: string;
  token_count: number;
  embedding_json: number[] | null;
  embedding: number[] | null;
  embedding_model: string | null;
}

function extractKnowledgeEntities(text: string): Array<{ name: string; type: string }> {
  const entities = new Map<string, string>();
  const acronyms = text.match(/\b[A-Z]{2,10}\b/g) || [];
  for (const name of acronyms) entities.set(name, "Acronym");

  const titleCase = text.match(/\b(?:[A-Z][a-z0-9]{2,}\s*){1,3}\b/g) || [];
  for (const raw of titleCase) {
    const name = raw.trim();
    if (name.length >= 4 && name.length <= 60) entities.set(name, "Concept");
  }

  const technicalTerms = text.match(/\b(?:AI|ML|RAG|API|NLP|SQL|Supabase|Postgres|pgvector|Gemini|Docker|OCR|RBAC|JWT|vector|embedding|retrieval|reranking|knowledge graph)\b/gi) || [];
  for (const raw of technicalTerms) {
    const name = raw[0].toUpperCase() + raw.slice(1).toLowerCase();
    entities.set(name.length > 20 ? name.slice(0, 20) : name, "Technology");
  }
  return Array.from(entities.entries()).slice(0, 12).map(([name, type]) => ({ name, type }));
}

export function splitPages(pages: ParsedPage[]): Omit<IndexedChunk, "id" | "document_id" | "embedding_json" | "embedding" | "embedding_model">[] {
  let chunkIndex = 0;
  const result: ReturnType<typeof splitPages> = [];
  for (const page of pages) {
    const words = page.text.split(/\s+/).filter(Boolean);
    for (let start = 0; start < words.length;) {
      const chunkWords = words.slice(start, start + 160);
      const content = chunkWords.join(" ").trim();
      if (content) {
        result.push({
          chunk_index: chunkIndex++,
          page_number: page.pageNumber,
          content,
          token_count: Math.round(chunkWords.length * 1.3),
        });
      }
      if (start + 160 >= words.length) break;
      start += 130;
    }
  }
  return result;
}

export async function indexDocumentChunks(
  admin: SupabaseClient,
  documentId: string,
  pages: ParsedPage[],
  userId: string,
): Promise<{ totalChunks: number; embeddingsReady: boolean }> {
  const chunks = splitPages(pages);
  if (chunks.length === 0) throw Object.assign(new Error("No searchable text was extracted from this file."), { status: 422 });

  let embeddings: number[][] = [];
  let embeddingsReady = false;
  try {
    embeddings = await getEmbeddings(chunks.map(chunk => chunk.content));
    embeddingsReady = true;
  } catch (error) {
    console.error("[edge-api] Embeddings unavailable; retaining searchable text chunks.", {
      status: (error as { status?: unknown })?.status,
    });
  }

  for (let offset = 0; offset < chunks.length; offset += 50) {
    const rows: IndexedChunk[] = chunks.slice(offset, offset + 50).map((chunk, index) => {
      const embedding = embeddingsReady ? embeddings[offset + index] : null;
      return {
        id: `chk-${documentId}-${chunk.chunk_index}`,
        document_id: documentId,
        ...chunk,
        embedding_json: embedding,
        embedding,
        embedding_model: embedding ? getEmbeddingModel() : null,
      };
    });
    const { error } = await admin.from("document_chunks").insert(rows);
    if (error) throw error;
  }

  const entityCounts = new Map<string, { name: string; entityType: string; count: number }>();
  const chunkMentions = new Set<string>();
  for (const chunk of chunks) {
    const chunkId = `chk-${documentId}-${chunk.chunk_index}`;
    for (const entity of extractKnowledgeEntities(chunk.content)) {
      const key = `${entity.type.toLowerCase()}\u0000${entity.name.toLowerCase()}`;
      const current = entityCounts.get(key);
      if (current) current.count += 1;
      else entityCounts.set(key, { name: entity.name, entityType: entity.type, count: 1 });
      chunkMentions.add(`${chunkId}\u0000${key}`);
    }
  }
  if (entityCounts.size) {
    const entityRows = Array.from(entityCounts.entries()).map(([, entity]) => ({
      id: makeId("ent"),
      name: entity.name,
      entity_type: entity.entityType,
      mention_count: entity.count,
    }));
    const { data: savedEntities, error: entitiesError } = await admin.rpc("upsert_knowledge_entities", {
      target_user_id: userId,
      entity_items: entityRows,
    });
    if (entitiesError) throw entitiesError;
    const idsByEntity = new Map<string, string>(
      (savedEntities || []).map((entity: { id: string; name: string; entity_type: string }) => [
        `${entity.entity_type.toLowerCase()}\u0000${entity.name.toLowerCase()}`,
        entity.id,
      ]),
    );
    const mappings = Array.from(chunkMentions).map(mention => {
      const separator = mention.indexOf("\u0000");
      const chunkId = mention.slice(0, separator);
      const entityKey = mention.slice(separator + 1);
      const entityId = idsByEntity.get(entityKey);
      if (!entityId) throw new Error("Could not resolve a persisted knowledge-graph entity.");
      return { chunk_id: chunkId, entity_id: entityId, confidence: 85 };
    });
    for (let offset = 0; offset < mappings.length; offset += 200) {
      const { error } = await admin.from("chunk_entities")
        .upsert(mappings.slice(offset, offset + 200), { onConflict: "chunk_id,entity_id", ignoreDuplicates: true });
      if (error) throw error;
    }
  }
  return { totalChunks: chunks.length, embeddingsReady };
}

export async function makeDocumentId(): Promise<string> {
  return makeId("doc");
}
