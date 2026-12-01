import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { detectIntent } from "../server/services/intentService.ts";

const cases = JSON.parse(fs.readFileSync(new URL("./ragEvaluationCases.json", import.meta.url), "utf-8"));

for (const item of cases) {
  test(`RAG evaluation case ${item.id}: ${item.question}`, () => {
    const result = detectIntent(item.question, item.intent === "document_question" ? "doc-eval" : undefined, []);
    assert.equal(result.shouldRetrieve, item.retrieve, `retrieval mismatch for: ${item.question}`);
    if (item.intent !== "document_question") {
      assert.equal(result.intent, item.intent, `intent mismatch for: ${item.question}`);
    }
  });
}
