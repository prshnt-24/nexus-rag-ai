import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildHealthPayload } from "../server/controllers/healthController.ts";
import { splitSchemaStatements } from "../server/config/db.ts";
import { ENV } from "../server/config/env.ts";
import { getQdrantStatus, initQdrant, searchVectors } from "../server/config/qdrant.ts";

test("schema parser preserves table DDL after SQL comment lines", () => {
  const schema = fs.readFileSync(path.join(process.cwd(), "database", "schema.sql"), "utf8");
  const statements = splitSchemaStatements(schema);
  const tableStatements = statements.filter(statement => /^CREATE TABLE IF NOT EXISTS/i.test(statement));

  assert.ok(tableStatements.length >= 15, `Expected the existing schema tables, received ${tableStatements.length}.`);
  assert.ok(tableStatements.some(statement => /CREATE TABLE IF NOT EXISTS users\b/i.test(statement)));
  assert.ok(!statements.some(statement => /^USE\s+/i.test(statement)));
  assert.ok(!statements.some(statement => /^CREATE DATABASE\b/i.test(statement)));
});

test("health readiness requires MySQL and Gemini but not Qdrant", () => {
  const keywordOnly = buildHealthPayload({ database: true, qdrant: false, geminiConfigured: true });
  assert.equal(keywordOnly.ready, true);
  assert.equal(keywordOnly.status, "degraded");
  assert.equal(keywordOnly.services.qdrant, false);

  const ready = buildHealthPayload({ database: true, qdrant: true, geminiConfigured: true });
  assert.equal(ready.ready, true);
  assert.equal(ready.status, "healthy");

  const databaseUnavailable = buildHealthPayload({ database: false, qdrant: true, geminiConfigured: true });
  assert.equal(databaseUnavailable.ready, false);

  const geminiUnavailable = buildHealthPayload({ database: true, qdrant: false, geminiConfigured: false });
  assert.equal(geminiUnavailable.ready, false);
});

test("Render keyword-only deployment does not require Qdrant credentials", () => {
  const renderConfig = fs.readFileSync(path.join(process.cwd(), "render.yaml"), "utf8");
  assert.match(renderConfig, /key: QDRANT_ENABLED\s*\n\s*value: "false"/);
  assert.doesNotMatch(renderConfig, /- key: QDRANT_(?:URL|API_KEY)\s*\n\s*sync: false/);
});

test("disabled Qdrant skips vector operations", async () => {
  const wasEnabled = ENV.QDRANT.ENABLED;
  ENV.QDRANT.ENABLED = false;
  try {
    assert.equal(await initQdrant(), false);
    assert.deepEqual(await searchVectors([0], 5), []);
    assert.equal((await getQdrantStatus()).status, "disabled");
  } finally {
    ENV.QDRANT.ENABLED = wasEnabled;
  }
});
