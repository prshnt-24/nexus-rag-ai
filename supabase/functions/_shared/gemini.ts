const API_ROOT = "https://generativelanguage.googleapis.com/v1beta/models";
const EMBEDDING_DIMENSIONS = 768;

function getApiKey(): string {
  const key = Deno.env.get("GEMINI_API_KEY")?.trim() || "";
  if (!key || /^(your_|placeholder|example|my_.*key)/i.test(key)) {
    throw Object.assign(new Error("GEMINI_API_KEY is not configured in Supabase Function secrets."), { status: 503 });
  }
  return key;
}

export function getTextModel(): string {
  return Deno.env.get("GEMINI_MODEL")?.trim() || "gemini-flash-latest";
}

export function getEmbeddingModel(): string {
  return Deno.env.get("GEMINI_EMBEDDING_MODEL")?.trim() || "gemini-embedding-2-preview";
}

async function postGemini<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(35_000),
  });
  if (!response.ok) {
    throw Object.assign(new Error(`Gemini request failed with HTTP ${response.status}.`), {
      status: response.status === 429 || response.status >= 500 ? 503 : 502,
    });
  }
  return await response.json() as T;
}

export async function generateText(
  prompt: string,
  systemInstruction?: string,
  preferredModel = getTextModel(),
): Promise<string> {
  const apiKey = getApiKey();
  const fallbackModels = (Deno.env.get("GEMINI_FALLBACK_MODELS") || "gemini-3.7-flash,gemini-3.5-flash")
    .split(",").map(model => model.trim()).filter(Boolean);
  const models = Array.from(new Set([preferredModel, ...fallbackModels])).slice(0, 4);
  let lastStatus = 502;

  for (const model of models) {
    try {
      const body: Record<string, unknown> = {
        contents: [{ parts: [{ text: prompt }] }],
      };
      if (systemInstruction) body.systemInstruction = { parts: [{ text: systemInstruction }] };
      const response = await postGemini<{
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      }>(`${API_ROOT}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`, body);
      const text = response.candidates?.[0]?.content?.parts
        ?.map(part => part.text || "").join("").trim();
      if (text) return text;
      lastStatus = 502;
    } catch (error) {
      const status = Number((error as { status?: unknown })?.status);
      lastStatus = status >= 400 && status < 600 ? status : 502;
      if (status !== 404 && status !== 400) throw error;
    }
  }
  throw Object.assign(new Error("Gemini returned no usable text for the request."), { status: lastStatus });
}

export async function getEmbeddings(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const apiKey = getApiKey();
  const model = getEmbeddingModel();
  const vectors: number[][] = [];

  for (let offset = 0; offset < texts.length; offset += 32) {
    const batch = texts.slice(offset, offset + 32);
    const response = await postGemini<{
      embeddings?: Array<{ values?: number[] }>;
    }>(`${API_ROOT}/${encodeURIComponent(model)}:batchEmbedContents?key=${encodeURIComponent(apiKey)}`, {
      requests: batch.map(text => ({
        model: `models/${model}`,
        content: { parts: [{ text: text.slice(0, 8000) }] },
        outputDimensionality: EMBEDDING_DIMENSIONS,
      })),
    });
    if (!Array.isArray(response.embeddings) || response.embeddings.length !== batch.length) {
      throw Object.assign(new Error("Gemini returned an incomplete embedding batch."), { status: 502 });
    }
    for (const item of response.embeddings) {
      if (!Array.isArray(item.values) || item.values.length !== EMBEDDING_DIMENSIONS ||
        !item.values.every(Number.isFinite)) {
        throw Object.assign(new Error("Gemini returned an embedding with an invalid dimension."), { status: 502 });
      }
      vectors.push(item.values);
    }
  }
  return vectors;
}

export async function getEmbedding(text: string): Promise<number[]> {
  const [embedding] = await getEmbeddings([text]);
  return embedding;
}
