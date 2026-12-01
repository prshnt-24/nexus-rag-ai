import test from "node:test";
import assert from "node:assert/strict";
import { buildExtractiveResearch } from "../server/services/extractiveResearch.ts";

test("extractive research reports matching evidence without claiming model synthesis", () => {
  const report = buildExtractiveResearch("vector search", [
    { title: "Notes", file_name: "rag.txt", page_number: 5, content: "Vector search compares a query embedding with indexed passage embeddings." },
    { title: "Notes", file_name: "other.txt", page_number: 1, content: "The campus library opens early on weekdays." }
  ]);
  assert.match(report.executiveSummary, /does not infer a consensus or contradictions/);
  assert.equal(report.findings.length, 1);
  assert.equal(report.findings[0].evidenceSnippet, "Vector search compares a query embedding with indexed passage embeddings.");
  assert.deepEqual(report.sourcesUsed, ["rag.txt"]);
  assert.deepEqual(report.contradictions, []);
  assert.equal(report.mode, "extractive");
});
