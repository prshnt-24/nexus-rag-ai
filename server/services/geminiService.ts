import { GoogleGenAI } from "@google/genai";
import { ENV } from "../config/env.ts";

let aiClient: GoogleGenAI | null = null;
const embeddingCache = new Map<string, number[]>();

export class GeminiServiceError extends Error {
  readonly status = 503;
  readonly code = "GEMINI_UNAVAILABLE";

  constructor(operation: "embedding" | "generation", diagnostic = "") {
    super(
      `Gemini ${operation} is unavailable. Check GEMINI_API_KEY, model access, and outbound network access.` +
      (diagnostic ? ` Provider detail: ${diagnostic}` : "")
    );
    this.name = "GeminiServiceError";
  }
}

function resolveApiKey(): string {
  return process.env.GEMINI_API_KEY || ENV.GEMINI_API_KEY || ENV.GEMINI.API_KEY;
}

export function isGeminiConfigured(): boolean {
  const apiKey = resolveApiKey().trim();
  return Boolean(apiKey) && !/^(your_|placeholder|example|my_.*key)/i.test(apiKey);
}

function getAiClient(): GoogleGenAI {
  const apiKey = resolveApiKey().trim();
  if (!isGeminiConfigured()) {
    throw new GeminiServiceError("generation");
  }
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        timeout: 10000,
        retryOptions: {
          attempts: 3,
          initialDelay: 0.25,
          maxDelay: 2,
          expBase: 2,
          jitter: 0.25,
          httpStatusCodes: [408, 429, 500, 502, 503, 504],
        },
      },
    });
  }
  return aiClient;
}

function summarizeProviderError(error: unknown, model: string): string {
  const providerError = error as {
    status?: unknown;
    code?: unknown;
    message?: unknown;
    cause?: { code?: unknown; message?: unknown };
  };
  const status = Number(providerError?.status);
  const codeValue = providerError?.code ?? providerError?.cause?.code;
  const code = typeof codeValue === "string" && /^[a-z0-9_.-]+$/i.test(codeValue)
    ? codeValue
    : "";
  const messageValue = providerError?.message ?? providerError?.cause?.message;
  let message = typeof messageValue === "string" ? messageValue : "";
  const apiKey = resolveApiKey().trim();
  if (apiKey) message = message.split(apiKey).join("[REDACTED]");
  message = message
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[REDACTED]")
    .replace(/((?:api[_-]?)?key\s*[=:]\s*)[^,\s]+/gi, "$1[REDACTED]")
    .replace(/https?:\/\/\S+/gi, "[provider URL]")
    .slice(0, 180);
  return [model, Number.isInteger(status) && status > 0 ? `HTTP ${status}` : "", code, message]
    .filter(Boolean)
    .join(": ");
}

function normalizeVector(values: number[]): number[] {
  const magnitude = Math.sqrt(values.reduce((sum, value) => sum + value * value, 0));
  if (!Number.isFinite(magnitude) || magnitude === 0) {
    throw new Error("Gemini returned an invalid embedding vector.");
  }
  return values.map(value => value / magnitude);
}

export function resolveEmbeddingModel(): string {
  return process.env.GEMINI_EMBEDDING_MODEL || ENV.GEMINI_EMBEDDING_MODEL || ENV.GEMINI.EMBEDDING_MODEL;
}

export function resolveEmbeddingDimensions(): number {
  return ENV.GEMINI_EMBEDDING_DIMENSIONS;
}

export function resolveTextModel(): string {
  return process.env.GEMINI_MODEL || ENV.GEMINI_MODEL || ENV.GEMINI.MODEL;
}

function withTimeout<T>(operation: Promise<T>, timeoutMs: number, operationName: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`${operationName} timed out after ${timeoutMs}ms`)), timeoutMs);
  });
  return Promise.race([operation, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export async function getEmbeddings(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];

  const model = resolveEmbeddingModel();
  const contents = texts.map(text => text.slice(0, 8000));
  const vectors: (number[] | undefined)[] = new Array(contents.length);
  const missing: { index: number; content: string }[] = [];

  contents.forEach((content, index) => {
    const cached = embeddingCache.get(`${model}:${content}`);
    if (cached) vectors[index] = cached;
    else missing.push({ index, content });
  });

  try {
    const batchSize = 32;
    for (let offset = 0; offset < missing.length; offset += batchSize) {
      const batch = missing.slice(offset, offset + batchSize);
      const response = await withTimeout(
        getAiClient().models.embedContent({
          model,
          contents: batch.map(item => item.content),
          config: { outputDimensionality: resolveEmbeddingDimensions() },
        }),
        35000,
        "Gemini embedding",
      );
      if (!Array.isArray(response.embeddings) || response.embeddings.length !== batch.length) {
        throw new Error("Gemini returned an unexpected number of embeddings.");
      }

      response.embeddings.forEach((embedding, batchIndex) => {
        const values = embedding.values;
        if (!Array.isArray(values) || values.length !== resolveEmbeddingDimensions() || !values.every(Number.isFinite)) {
          throw new Error("Gemini returned an embedding with an unexpected shape.");
        }

        const vector = model === "gemini-embedding-001" && values.length < 3072
          ? normalizeVector(values)
          : values;
        const item = batch[batchIndex];
        vectors[item.index] = vector;
        embeddingCache.set(`${model}:${item.content}`, vector);
      });
    }

    if (embeddingCache.size > 500) {
      const excess = embeddingCache.size - 500;
      for (let index = 0; index < excess; index++) {
        const oldest = embeddingCache.keys().next().value;
        if (oldest) embeddingCache.delete(oldest);
      }
    }

    return vectors.map(vector => {
      if (!vector) throw new Error("Gemini did not return an embedding for every input.");
      return vector;
    });
  } catch (error) {
    throw new GeminiServiceError("embedding", summarizeProviderError(error, model));
  }
}

export async function getEmbedding(text: string): Promise<number[]> {
  const [embedding] = await getEmbeddings([text]);
  return embedding;
}

export async function generateText(
  prompt: string,
  systemInstruction?: string,
  model = resolveTextModel(),
): Promise<string> {
  let lastError = "";
  const models = Array.from(new Set([model, ...ENV.GEMINI_FALLBACK_MODELS])).slice(0, 4);
  const deadline = Date.now() + 45000;

  for (const targetModel of models) {
    const remainingTime = deadline - Date.now();
    if (remainingTime <= 0) {
      lastError = lastError || "Generation exceeded the 15 second time budget.";
      break;
    }

    try {
      const response = await withTimeout(
        getAiClient().models.generateContent({
          model: targetModel,
          contents: prompt,
          config: systemInstruction ? { systemInstruction } : undefined,
        }),
        Math.min(35000, remainingTime),
        "Gemini text generation",
      );

      const text = response.text?.trim();
      if (text) return text;
      lastError = summarizeProviderError(new Error("Gemini returned an empty response."), targetModel);
    } catch (error: any) {
      lastError = summarizeProviderError(error, targetModel);
      const status = Number(error?.status ?? error?.response?.status);
      const errorCode = String(error?.code ?? error?.cause?.code ?? "");
      const isTransient = [408, 425, 429].includes(status) || status >= 500 ||
        !Number.isFinite(status) || ["ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN"].includes(errorCode);
      if (isTransient) {
        break;
      } else if (status !== 404) {
        break;
      }
    }
  }

  throw new GeminiServiceError("generation", lastError);
}
