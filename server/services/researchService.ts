import { dbQuery } from "../config/db.ts";
import { generateText, resolveTextModel } from "./geminiService.ts";
import {
  buildExtractiveContradictions,
  ExtractiveContradiction,
} from "./extractiveContradictions.ts";

export interface ContradictionScanResult {
  contradictions: ExtractiveContradiction[];
  mode: "ai" | "extractive";
  notice?: string;
}

function isContradictionFinding(value: unknown): value is ExtractiveContradiction {
  if (!value || typeof value !== "object") return false;
  const finding = value as Record<string, unknown>;
  return ["pointOfConflict", "claimA", "sourceA", "claimB", "sourceB", "synthesis"]
    .every(field => typeof finding[field] === "string");
}

export async function detectUserContradictions(userId: string): Promise<ContradictionScanResult> {
  const passages = await dbQuery<{ title: string; file_name: string; page_number: number; content: string }>(
    `SELECT d.title, d.file_name, c.page_number, c.content
     FROM document_chunks c
     JOIN documents d ON d.id = c.document_id
     WHERE d.user_id = ? AND d.status = 'Ready'
     ORDER BY d.created_at DESC, c.chunk_index ASC
     LIMIT 80`,
    [userId]
  );
  if (passages.length < 2) {
    return {
      contradictions: [],
      mode: "extractive",
      notice: "At least two indexed passages are required for a contradiction scan.",
    };
  }

  const evidence = passages.map(p =>
    `[${p.file_name}, page ${p.page_number}] ${p.content.slice(0, 1200)}`
  ).join("\n\n");
  try {
    const raw = await generateText(
      `Independently compare these passages. Identify only genuine factual or methodological conflicts between named sources.
Return a pure JSON array:
[{"pointOfConflict":"topic","claimA":"position","sourceA":"file","claimB":"position","sourceB":"file","synthesis":"balanced resolution"}]
If no genuine conflict exists, return [].

Passages:
${evidence}`,
      "You are a careful academic contradiction detector. Do not infer conflicts that are not supported by the passages.",
      resolveTextModel()
    );
    const cleaned = raw.replace(/```json/g, "").replace(/```/g, "").trim();
    const contradictions: unknown = JSON.parse(cleaned);
    if (!Array.isArray(contradictions) || !contradictions.every(isContradictionFinding)) {
      throw new Error("Gemini returned an invalid contradiction response.");
    }
    return { contradictions, mode: "ai" };
  } catch (error) {
    console.warn(
      "[Research] AI contradiction scan unavailable; using conservative extractive scan:",
      error instanceof Error ? error.message : error
    );
    return {
      contradictions: buildExtractiveContradictions(passages),
      mode: "extractive",
      notice: "AI analysis is unavailable. This conservative scan flags only explicit opposing language and may miss implicit conflicts.",
    };
  }
}
