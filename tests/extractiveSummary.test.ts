import test from "node:test";
import assert from "node:assert/strict";
import { buildExtractiveChapterSummary } from "../server/services/extractiveSummary.ts";

test("extractive chapter summary cites topic-relevant indexed sentences and signals model fallback", () => {
  const summary = buildExtractiveChapterSummary("vector search", [
    {
      title: "RAG Notes",
      file_name: "rag-notes.txt",
      page_number: 2,
      content: "The campus library opens at eight in the morning. Vector search compares query embeddings with indexed passage embeddings."
    },
    {
      title: "Embedding Notes",
      file_name: "embedding-notes.txt",
      page_number: 4,
      content: "The embedding model maps text into numerical vectors that preserve semantic relationships."
    }
  ]);

  assert.match(summary, /Gemini generation is unavailable/);
  assert.match(summary, /Vector search compares query embeddings with indexed passage embeddings\./);
  assert.match(summary, /\[rag-notes\.txt, p\. 2\]/);
  assert.doesNotMatch(summary, /campus library/);
  assert.match(summary, /Exam review prompts/);
});
