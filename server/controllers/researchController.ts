import { Request, Response } from "express";
import { generateText, resolveTextModel } from "../services/geminiService.ts";
import { dbQuery, dbExecute } from "../config/db.ts";
import { makeId } from "../utils/id.ts";
import { detectUserContradictions } from "../services/researchService.ts";
import { GeminiServiceError } from "../services/geminiService.ts";
import { buildExtractiveResearch } from "../services/extractiveResearch.ts";
import { publicErrorMessage } from "../utils/errors.ts";

export async function deepResearch(req: Request, res: Response) {
  try {
    const { topic = "Vector Embeddings vs Sparse Keyword Inverted Index in RAG", documentIds = [] } = req.body;
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });

    let docs: { title: string; file_name: string; content: string; page_number: number }[] = [];
    if (Array.isArray(documentIds) && documentIds.length > 0) {
      const placeholders = documentIds.map(() => "?").join(",");
      docs = await dbQuery(
        `SELECT d.title, d.file_name, c.content, c.page_number
         FROM document_chunks c JOIN documents d ON d.id = c.document_id
         WHERE d.user_id = ? AND d.id IN (${placeholders})
         ORDER BY d.created_at DESC, c.chunk_index ASC LIMIT 80`,
        [userId, ...documentIds.slice(0, 10)]
      );
    } else {
      docs = await dbQuery(
        `SELECT d.title, d.file_name, c.content, c.page_number
         FROM document_chunks c JOIN documents d ON d.id = c.document_id
         WHERE d.user_id = ? ORDER BY d.created_at DESC, c.chunk_index ASC LIMIT 80`,
        [userId]
      );
    }
    if (docs.length === 0) return res.status(422).json({ error: "No indexed document passages are available for research." });

    const sampleDocs = docs.map(d => `[${d.file_name}, page ${d.page_number}] ${d.content}`).join("\n\n");

    const prompt = `Perform an academic deep research synthesis on the topic: "${topic}".
Refer to these indexed research papers and documents:
${sampleDocs}

Output a JSON object with:
{
  "executiveSummary": "Concise high-level thesis",
  "findings": [
    {
      "claim": "Key claim",
      "evidenceSnippet": "Supporting excerpt",
      "confidenceScore": 0.95,
      "sourceDocument": "Paper Name"
    }
  ],
  "contradictions": [
    {
      "pointOfConflict": "Conflict topic",
      "claimA": "Position from doc A",
      "sourceA": "Doc A",
      "claimB": "Position from doc B",
      "sourceB": "Doc B",
      "synthesis": "Resolution analysis"
    }
  ]
}`;

    let result: any;
    try {
      const raw = await generateText(prompt, "You output pure valid JSON only.", resolveTextModel());
      const cleaned = raw.replace(/```json/g, "").replace(/```/g, "").trim();
      result = JSON.parse(cleaned);
    } catch (error) {
      if (!(error instanceof GeminiServiceError)) throw error;
      result = buildExtractiveResearch(topic, docs);
    }

    // Save the research session in Supabase Postgres.
    const sessionId = makeId("res");
    await dbExecute(
      `INSERT INTO research_sessions (id, user_id, topic, summary, findings_json, contradictions_json, sources_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        sessionId,
        userId,
        topic,
        result.executiveSummary || "Deep research synthesis",
        JSON.stringify(result.findings || []),
        JSON.stringify(result.contradictions || []),
        JSON.stringify(Array.from(new Set(docs.map(d => d.file_name))))
      ]
    );

    res.json({
      ...result,
      sourcesUsed: result.sourcesUsed || Array.from(new Set(docs.map(d => d.file_name)))
    });
  } catch (err: any) {
    console.error("[Research] Deep research error:", err);
    res.status(err?.status || 500).json({ error: publicErrorMessage(err, "Failed to perform deep research.") });
  }
}

export async function detectContradictions(req: Request, res: Response) {
  try {
    const userId = req.user?.id || "usr-rahul-001";
    res.json(await detectUserContradictions(userId));
  } catch (err: any) {
    console.error("[Research] detectContradictions error:", err);
    res.status(err?.status || 500).json({ error: publicErrorMessage(err, "Failed to detect contradictions.") });
  }
}
