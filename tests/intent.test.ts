import test from "node:test";
import assert from "node:assert/strict";
import { detectIntent, getSecondNumberedPoint, mostRecentAssistantReply, rewriteStandaloneQuery } from "../server/services/intentService.ts";
import { detectAnswerFormat, validateAnswerFormat } from "../server/services/answerValidation.ts";

test("greetings do not trigger retrieval", () => {
  const result = detectIntent("Hello!", undefined, []);
  assert.equal(result.intent, "greeting");
  assert.equal(result.shouldRetrieve, false);
});

test("small talk does not trigger retrieval", () => {
  const result = detectIntent("Thank you", undefined, []);
  assert.equal(result.intent, "smalltalk");
  assert.equal(result.shouldRetrieve, false);
});

test("explicit document selection requires RAG", () => {
  const result = detectIntent("Explain clustering", "doc-123", []);
  assert.equal(result.intent, "document_question");
  assert.equal(result.shouldRetrieve, true);
});

test("follow-up resolves against prior assistant topic", () => {
  const history = ["User: Explain Agglomerative clustering", "Assistant: It starts with individual points and merges clusters."];
  const result = detectIntent("Compare that with the second method", undefined, history);
  assert.equal(result.intent, "document_question");
  assert.match(result.standaloneQuery, /Agglomerative clustering/i);
  assert.match(result.standaloneQuery, /Compare that/i);
});

test("general knowledge does not require document retrieval", () => {
  const result = detectIntent("What is machine learning?", undefined, []);
  assert.equal(result.intent, "general_knowledge");
  assert.equal(result.shouldRetrieve, false);
});

test("standalone query fallback preserves the question", () => {
  assert.equal(rewriteStandaloneQuery("What is DBSCAN?", []), "What is DBSCAN?");
});

test("typo clustring is corrected", () => {
  const result = detectIntent("clustring");
  assert.equal(result.intent, "general_knowledge");
  assert.match(result.standaloneQuery, /clustering/i);
});

test("tell me about this PDF selects document summary", () => {
  const result = detectIntent("Tell me about this PDF", "doc-123", []);
  assert.equal(result.intent, "document_summary");
  assert.equal(result.shouldRetrieve, true);
});

test("more points follow-up keeps prior topic", () => {
  const history = ["User: Explain divisive clustering", "Assistant: It starts from all points and recursively splits clusters."];
  const result = detectIntent("more points", undefined, history);
  assert.equal(result.intent, "document_question");
  assert.match(result.standaloneQuery, /divisive/i);
  assert.match(result.standaloneQuery, /more points/i);
});

test("simple words follow-up keeps prior topic", () => {
  const history = ["User: Explain hierarchical clustering", "Assistant: A hierarchy of clusters is formed."];
  const result = detectIntent("explain in simple words", undefined, history);
  assert.match(result.standaloneQuery, /hierarchical/i);
  assert.match(result.standaloneQuery, /simple words/i);
});

test("give differences follow-up keeps prior topic", () => {
  const history = ["User: workflow for hierarchical divisive clustering", "Assistant: Divisive clustering uses a top-down approach."];
  const result = detectIntent("give 5 differences", undefined, history);
  assert.equal(result.intent, "document_question");
  assert.match(result.standaloneQuery, /divisive/i);
  assert.match(result.standaloneQuery, /5 differences/i);
});

test("second type follow-up resolves divisive after types context", () => {
  const history = [
    "User: Give the types of hierarchical clustering",
    "Assistant: 1. Agglomerative 2. Divisive"
  ];
  const result = detectIntent("Explain the second type", undefined, history);
  assert.equal(result.intent, "document_question");
  assert.match(result.standaloneQuery, /divisive/i);
});

test("short workflow follow-up retains the prior clustering subject", () => {
  const history = [
    "User: Explain Agglomerative Clustering and Divisive Clustering",
    "Assistant: Agglomerative is bottom-up and Divisive is top-down.",
    "User: Explain both workflows"
  ];
  const result = detectIntent("Explain both workflows", "doc-123", history);
  assert.equal(result.intent, "document_question");
  assert.equal(result.shouldRetrieve, true);
  assert.match(result.standaloneQuery, /agglomerative|divisive/i);
});

test("short advantages follow-up resolves a dendrogram discussion to hierarchical clustering", () => {
  const history = [
    "User: What is a dendrogram?",
    "Assistant: A dendrogram is a tree diagram used in hierarchical clustering.",
    "User: Give advantages and limitations."
  ];
  const result = detectIntent("Give advantages and limitations.", "doc-123", history);
  assert.equal(result.intent, "document_question");
  assert.equal(result.shouldRetrieve, true);
  assert.match(result.standaloneQuery, /dendrogram hierarchical clustering/i);
});

test("short summary of a selected document uses document summary intent", () => {
  const history = ["User: What is a dendrogram?", "Assistant: It is a tree diagram.", "User: Give a short summary."];
  const result = detectIntent("Give a short summary.", "doc-123", history);
  assert.equal(result.intent, "document_summary");
  assert.equal(result.shouldRetrieve, true);
});

test("follow-up topic uses the most recent explicit user topic", () => {
  const history = [
    "User: Explain Agglomerative and Divisive clustering workflows",
    "Assistant: Both workflows are different.",
    "User: What is a dendrogram?",
    "Assistant: A dendrogram shows hierarchical merges.",
    "User: Give advantages and limitations."
  ];
  const result = detectIntent("Give advantages and limitations.", "doc-123", history);
  assert.match(result.standaloneQuery, /hierarchical clustering/i);
  assert.doesNotMatch(result.standaloneQuery, /agglomerative divisive/);
});

test("comparison follow-up combines both methods from the two prior user turns", () => {
  const history = ["User: Explain Agglomerative clustering", "Assistant: Bottom-up.", "User: Explain Divisive clustering", "Assistant: Top-down.", "User: Give exactly 6 differences between both."];
  const result = detectIntent("Give exactly 6 differences between both.", "doc-123", history);
  assert.match(result.standaloneQuery, /agglomerative.*divisive/i);
});

test("both-workflows follow-up preserves both explicit methods", () => {
  const history = ["User: Explain Agglomerative clustering", "Assistant: Bottom-up.", "User: Explain Divisive clustering", "Assistant: Top-down.", "User: Explain both workflows."];
  const result = detectIntent("Explain both workflows.", "doc-123", history);
  assert.match(result.standaloneQuery, /agglomerative divisive hierarchical clustering/i);
});

test("only the most recent assistant turn is used for answer follow-ups", () => {
  const history = [
    "Assistant: Workflow steps:\\n1. First step.\\n2. Second step.",
    "Assistant: I could not find a passage that answers this question."
  ];
  assert.equal(mostRecentAssistantReply(history), "I could not find a passage that answers this question.");
});

test("second point extraction ignores headings and returns the second numbered list item", () => {
  const answer = ["### Agglomerative workflow", "1. Start with each item. [S1]", "2. Merge the closest groups. [S1]"].join("\n");
  assert.equal(getSecondNumberedPoint(answer), "Merge the closest groups.");
  assert.equal(getSecondNumberedPoint("There was no numbered list."), null);
  assert.equal(getSecondNumberedPoint("- First evidence point.\n- Second evidence point."), "Second evidence point.");
});

test("detects exact point count", () => {
  const format = detectAnswerFormat("Give 6 differences between A and B");
  assert.equal(format.requestedCount, 6);
  assert.equal(format.format, "differences");
  assert.equal(validateAnswerFormat("| A | B |\n|---|---|\n| 1 | a |\n| 2 | b |", format).valid, false);
});

test("detects six requested comparison rows", () => {
  const format = detectAnswerFormat("Difference between Agglomerative clustering and Divisive clustering 6 points table");
  assert.equal(format.requestedCount, 6);
  assert.equal(format.format, "differences");
});
