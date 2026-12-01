import { Request, Response } from "express";
import { getEmbedding, generateText, isGeminiConfigured, resolveEmbeddingModel, resolveTextModel } from "../services/geminiService.ts";

export async function checkAiAvailability(req: Request, res: Response) {
  if (!req.user?.id) return res.status(401).json({ error: "Authentication required." });
  if (!isGeminiConfigured()) {
    return res.status(503).json({
      generation: { available: false, model: resolveTextModel(), error: "GEMINI_API_KEY is not configured." },
      embeddings: { available: false, model: resolveEmbeddingModel(), error: "GEMINI_API_KEY is not configured." }
    });
  }

  const [generationResult, embeddingResult] = await Promise.allSettled([
    generateText("Reply with the single word OK.", "Return only OK."),
    getEmbedding("Synthetic deployment availability check.")
  ]);
  const generation = generationResult.status === "fulfilled"
    ? { available: true, model: resolveTextModel() }
    : {
        available: false,
        model: resolveTextModel(),
        error: generationResult.reason instanceof Error ? generationResult.reason.message : "Text generation failed."
      };
  const embeddings = embeddingResult.status === "fulfilled"
    ? { available: true, model: resolveEmbeddingModel(), dimensions: embeddingResult.value.length }
    : {
        available: false,
        model: resolveEmbeddingModel(),
        error: embeddingResult.reason instanceof Error ? embeddingResult.reason.message : "Embedding generation failed."
      };
  const available = generation.available && embeddings.available;
  res.status(available ? 200 : 503).json({ available, generation, embeddings });
}
