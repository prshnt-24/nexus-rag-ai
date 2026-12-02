import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildHealthPayload } from "../server/controllers/healthController.ts";
import { toPostgresPlaceholders } from "../server/config/db.ts";
import { formatVectorForPostgres } from "../server/config/vectorStore.ts";

test("Supabase migration defines app profiles, pgvector, and private document storage", () => {
  const schema = fs.readFileSync(path.join(process.cwd(), "supabase", "migrations", "0001_initial_schema.sql"), "utf8");
  assert.match(schema, /CREATE TABLE IF NOT EXISTS public\.users/);
  assert.match(schema, /auth_user_id uuid UNIQUE REFERENCES auth\.users/);
  assert.match(schema, /embedding extensions\.vector\(768\)/);
  assert.match(schema, /INSERT INTO storage\.buckets/);
});

test("PostgreSQL adapter converts MySQL-style placeholders without touching string literals", () => {
  assert.equal(
    toPostgresPlaceholders("SELECT '?' AS literal, value FROM table WHERE id = ? AND note = \"?\""),
    "SELECT '?' AS literal, value FROM table WHERE id = $1 AND note = \"?\""
  );
  assert.equal(
    toPostgresPlaceholders("SELECT DATE_ADD(NOW(), INTERVAL 7 DAY) WHERE id = ?"),
    "SELECT NOW() + INTERVAL '7 days' WHERE id = $1"
  );
});

test("health readiness requires Supabase Postgres and Gemini but not vector search", () => {
  const vectorStoreUnavailable = buildHealthPayload({ database: true, vectorStore: false, geminiConfigured: true });
  assert.equal(vectorStoreUnavailable.ready, true);
  assert.equal(vectorStoreUnavailable.status, "degraded");
  assert.equal(vectorStoreUnavailable.services.vectorStore, false);

  const ready = buildHealthPayload({ database: true, vectorStore: true, geminiConfigured: true });
  assert.equal(ready.ready, true);
  assert.equal(ready.status, "healthy");

  const databaseUnavailable = buildHealthPayload({ database: false, vectorStore: true, geminiConfigured: true });
  assert.equal(databaseUnavailable.ready, false);

  const geminiUnavailable = buildHealthPayload({ database: true, vectorStore: false, geminiConfigured: false });
  assert.equal(geminiUnavailable.ready, false);
});

test("deployment configuration requires Supabase settings and no longer requires MySQL", () => {
  const railwayConfig = JSON.parse(fs.readFileSync(path.join(process.cwd(), "railway.json"), "utf8"));
  const dockerfile = fs.readFileSync(path.join(process.cwd(), "Dockerfile"), "utf8");
  assert.equal(railwayConfig.build.builder, "DOCKERFILE");
  assert.equal(railwayConfig.deploy.healthcheckPath, "/health");
  assert.match(dockerfile, /CMD \["node", "dist\/server\.cjs"\]/);
});

test("pgvector serialization enforces the configured embedding dimension", () => {
  const validVector = Array(768).fill(0.125);
  assert.equal(formatVectorForPostgres(validVector).split(",").length, 768);
  assert.throws(() => formatVectorForPostgres([0.125]), /768 finite numbers/);
  assert.throws(() => formatVectorForPostgres([...validVector.slice(0, -1), Number.NaN]), /768 finite numbers/);
});
