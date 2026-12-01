export function publicErrorMessage(error: unknown, fallback: string): string {
  const candidate = error as { code?: unknown; status?: unknown } | null;
  if (candidate?.code === "GEMINI_UNAVAILABLE" && candidate.status === 503) {
    return "The AI provider is temporarily unavailable. Please try again later.";
  }
  return fallback;
}
