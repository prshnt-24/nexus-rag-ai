import test from "node:test";
import assert from "node:assert/strict";
import {
  buildExtractiveFlashcards,
  buildExtractiveMCQs,
  buildExtractiveStudyPlan,
  selectStudyPassages
} from "../server/services/studyFallback.ts";

const passages = [
  {
    title: "Clustering notes",
    file_name: "clustering.txt",
    page_number: 3,
    content: "DBSCAN is a density-based clustering algorithm that groups closely packed points. It marks low-density points as noise."
  },
  {
    title: "Database notes",
    file_name: "database.txt",
    page_number: 2,
    content: "Normalization is a database design process that organizes tables to reduce redundant data."
  }
];

test("study fallback selects passages matching the requested module", () => {
  assert.deepEqual(selectStudyPassages("DBSCAN", passages).map(item => item.file_name), ["clustering.txt"]);
});

test("study fallback creates source-cited MCQs and flashcards from indexed definitions", () => {
  const mcqs = buildExtractiveMCQs("DBSCAN", [passages[0]], 2);
  const flashcards = buildExtractiveFlashcards("DBSCAN", [passages[0]]);
  assert.equal(mcqs.length, 1);
  assert.match(mcqs[0].question, /density-based clustering algorithm/);
  assert.equal(mcqs[0].options[mcqs[0].correctIndex], "DBSCAN");
  assert.equal(mcqs[0].sourceDocument, "clustering.txt, p. 3");
  assert.match(flashcards[0].back, /clustering\.txt, p\. 3/);
});

test("study fallback schedules indexed concepts across the requested days", () => {
  const plan = buildExtractiveStudyPlan("DBSCAN", 3, passages);
  assert.equal(plan.length, 3);
  assert.ok(plan.some(day => day.topics.some(topic => topic.includes("DBSCAN"))));
  assert.ok(plan.every(day => day.sourceGrounded));
});
