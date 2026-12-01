import test from "node:test";
import assert from "node:assert/strict";
import { buildRetrievalDocumentScope, chunkText, extractKnowledgeEntities, prepareDocumentChunks, selectRepresentativePassages, selectRepresentativeSentence } from "../server/services/ragService.ts";

test("lexical retrieval is scoped to the selected collection or knowledge base", () => {
  const collectionScope = buildRetrievalDocumentScope("user-1", undefined, "collection-1");
  assert.match(collectionScope.condition, /collection_documents/);
  assert.deepEqual(collectionScope.parameters, ["collection-1", "user-1"]);

  const knowledgeBaseScope = buildRetrievalDocumentScope("user-1", undefined, undefined, "base-1");
  assert.match(knowledgeBaseScope.condition, /knowledge_base_documents/);
  assert.deepEqual(knowledgeBaseScope.parameters, ["base-1", "user-1"]);
});

test("chunkText creates overlapping searchable chunks", () => {
  const text = Array.from({ length: 220 }, (_, i) => `word${i}`).join(" ");
  const chunks = chunkText(text, 100, 20);
  assert.ok(chunks.length >= 3);
  assert.equal(chunks[0].chunkIndex, 0);
  assert.ok(chunks[1].content.includes("word100") || chunks[1].content.includes("word80"));
});

test("extractKnowledgeEntities identifies technologies and acronyms", () => {
  const entities = extractKnowledgeEntities("RAG uses Gemini embeddings and Qdrant vector retrieval with MySQL. SQL supports SQL joins.");
  const names = entities.map(entity => entity.name);
  assert.ok(names.includes("RAG"));
  assert.ok(names.includes("Gemini") || names.includes("Qdrant") || names.includes("MySQL") || names.includes("SQL"));
});

test("chunkText rejects empty input", () => {
  assert.deepEqual(chunkText("   \n "), []);
});

test("prepared document chunks retain each source page number", () => {
  const pages = prepareDocumentChunks([
    { pageNumber: 4, text: Array.from({ length: 170 }, (_, i) => `first${i}`).join(" ") },
    { pageNumber: 9, text: "second page evidence" }
  ]);

  assert.deepEqual(pages.map(chunk => chunk.pageNumber), [4, 4, 9]);
  assert.deepEqual(pages.map(chunk => chunk.chunkIndex), [0, 1, 2]);
});

test("representative summary sentence skips fragments and institutional boilerplate", () => {
  const sentence = selectRepresentativeSentence("VISION MISSION To be recognized for excellence.\nis a centroid-based algorithm, where each group is associated with a center.\nThe algorithm minimizes the distance between each data point and its assigned group.");
  assert.equal(sentence, "The algorithm minimizes the distance between each data point and its assigned group.");
  assert.equal(selectRepresentativeSentence("is a mid-sentence fragment with no complete sentence."), "");
});

test("document summary selects distinct, topic-relevant source pages", () => {
  const selected = selectRepresentativePassages([
    { page_number: 1, content: "VISION MISSION To be recognized for excellence. Our college promotes teamwork and leadership activities for students." },
    { page_number: 2, content: "Clustering is an unsupervised learning method that groups similar data points together. It divides a population into groups based on similarity." },
    { page_number: 3, content: "Clustering algorithms form groups based on similarity between observations. Noise points may remain outside the detected clusters." }
  ], "Unit 04 Clustering", 2);
  assert.equal(selected.length, 2);
  assert.ok(selected.every(item => /cluster/i.test(item.text)));
  assert.equal(new Set(selected.map(item => item.chunk.page_number)).size, 2);
});
