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

test("guest workspaces are isolated, bounded, and removable", () => {
  const guestSchema = fs.readFileSync(path.join(process.cwd(), "supabase", "migrations", "0004_guest_workspaces.sql"), "utf8");
  const edgeApi = fs.readFileSync(path.join(process.cwd(), "supabase", "functions", "api", "index.ts"), "utf8");
  const browserApi = fs.readFileSync(path.join(process.cwd(), "src", "services", "api.ts"), "utf8");
  assert.match(guestSchema, /is_guest boolean NOT NULL DEFAULT false/);
  assert.match(guestSchema, /guest_expires_at timestamptz/);
  assert.match(guestSchema, /ENABLE ROW LEVEL SECURITY/);
  assert.match(guestSchema, /GRANT EXECUTE ON FUNCTION public\.consume_guest_api_request.*TO service_role/s);
  assert.match(edgeApi, /auth\.signInAnonymously/);
  assert.match(edgeApi, /GUEST_STORAGE_LIMIT_BYTES = 100 \* 1024 \* 1024/);
  assert.match(edgeApi, /path === "auth\/end-guest"/);
  assert.match(edgeApi, /admin\.storage\.from\(bucket\)\.remove/);
  assert.match(browserApi, /sessionStorage/);
  assert.match(browserApi, /auth\/end-guest/);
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

test("Vercel serves only the static frontend and Supabase Functions own the API runtime", () => {
  const vercelConfig = JSON.parse(fs.readFileSync(path.join(process.cwd(), "vercel.json"), "utf8"));
  const supabaseConfig = fs.readFileSync(path.join(process.cwd(), "supabase", "config.toml"), "utf8");
  const edgeApi = fs.readFileSync(path.join(process.cwd(), "supabase", "functions", "api", "index.ts"), "utf8");
  const edgeSecurity = fs.readFileSync(path.join(process.cwd(), "supabase", "migrations", "0002_edge_api_security.sql"), "utf8");
  assert.equal(vercelConfig.buildCommand, "npm run build:frontend");
  assert.equal(vercelConfig.outputDirectory, "dist");
  assert.equal(vercelConfig.functions, undefined);
  assert.match(vercelConfig.rewrites[0].destination, /^\/index\.html$/);
  assert.match(supabaseConfig, /\[functions\.api\]\s*verify_jwt = false/);
  assert.match(edgeApi, /Deno\.serve\(handleApi\)/);
  assert.match(edgeApi, /match_document_chunks/);
  assert.match(edgeApi, /rpc\("reserve_document_upload"/);
  assert.match(edgeApi, /rpc\("claim_document_upload"/);
  assert.match(edgeApi, /rpc\("finalize_document_upload"/);
  assert.match(edgeApi, /rpc\("claim_expired_document_uploads"/);
  assert.match(edgeApi, /cleanupExpiredUploadReservations\(admin/);
  assert.match(edgeSecurity, /ENABLE ROW LEVEL SECURITY/);
  assert.match(edgeSecurity, /increment_user_storage/);
  assert.match(edgeSecurity, /FOR UPDATE/);
  assert.match(edgeSecurity, /pending_document_uploads_status_check/);
  assert.match(edgeSecurity, /finalize_document_upload/);
});

test("pgvector serialization enforces the configured embedding dimension", () => {
  const validVector = Array(768).fill(0.125);
  assert.equal(formatVectorForPostgres(validVector).split(",").length, 768);
  assert.throws(() => formatVectorForPostgres([0.125]), /768 finite numbers/);
  assert.throws(() => formatVectorForPostgres([...validVector.slice(0, -1), Number.NaN]), /768 finite numbers/);
});
