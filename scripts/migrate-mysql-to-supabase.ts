import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import mysql, { type RowDataPacket } from "mysql2/promise";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";

const { Pool } = pg;

const tableOrder = [
  "users",
  "user_settings",
  "documents",
  "document_chunks",
  "collections",
  "collection_documents",
  "conversations",
  "messages",
  "citations",
  "search_history",
  "activities",
  "notifications",
  "study_modules",
  "research_sessions",
  "team_workspaces",
  "workspace_members",
  "automations",
  "workspace_invitations",
  "integration_connections",
  "study_attempts",
  "automation_executions",
  "knowledge_entities",
  "chunk_entities",
  "knowledge_edges",
  "knowledge_bases",
  "knowledge_base_documents",
  "refresh_tokens",
] as const;

const booleanColumns: Record<string, Set<string>> = {
  user_settings: new Set([
    "hybrid_search", "reranking", "citations_enabled", "long_context_128k",
    "notification_system", "notification_study", "notification_upload",
  ]),
  notifications: new Set(["is_read"]),
  automations: new Set(["is_active"]),
};

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable ${name}.`);
  return value;
}

function mysqlIdentifier(value: string): string {
  if (!/^[a-z_][a-z0-9_]*$/i.test(value)) throw new Error(`Unexpected SQL identifier: ${value}`);
  return `\`${value}\``;
}

function postgresIdentifier(value: string): string {
  if (!/^[a-z_][a-z0-9_]*$/i.test(value)) throw new Error(`Unexpected SQL identifier: ${value}`);
  return `"${value}"`;
}

function parseEmbedding(value: unknown): number[] | null {
  try {
    const parsed = typeof value === "string" ? JSON.parse(value) : value;
    if (!Array.isArray(parsed) || parsed.length !== 768 || !parsed.every(Number.isFinite)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function fileContentType(fileName: string): string {
  switch (path.extname(fileName).toLowerCase()) {
    case ".pdf": return "application/pdf";
    case ".docx": return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    case ".md": return "text/markdown";
    case ".csv": return "text/csv";
    default: return "text/plain";
  }
}

async function main(): Promise<void> {
  const mysqlPool = mysql.createPool({
    host: requiredEnv("MYSQL_HOST"),
    port: Number(process.env.MYSQL_PORT || 3306),
    user: requiredEnv("MYSQL_USER"),
    password: process.env.MYSQL_PASSWORD || "",
    database: requiredEnv("MYSQL_DATABASE"),
    waitForConnections: true,
    connectionLimit: 3,
    connectTimeout: 10000,
  });
  const postgresPool = new Pool({
    connectionString: requiredEnv("SUPABASE_DB_URL"),
    ssl: process.env.SUPABASE_DB_SSL === "false" ? undefined : {
      rejectUnauthorized: process.env.SUPABASE_DB_SSL_REJECT_UNAUTHORIZED !== "false",
    },
  });
  const supabase = createClient(
    requiredEnv("SUPABASE_URL"),
    requiredEnv("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
  const bucketName = process.env.SUPABASE_STORAGE_BUCKET || "documents";
  const uploadedObjects: string[] = [];

  try {
    const schema = await fs.readFile(
      path.join(process.cwd(), "supabase", "migrations", "0001_initial_schema.sql"),
      "utf8"
    );
    await postgresPool.query(schema);

    const { rows: targetCounts } = await postgresPool.query<{ count: string }>(
      `SELECT (SELECT COUNT(*) FROM public.users)::text AS count`
    );
    if (Number(targetCounts[0]?.count || 0) > 0) {
      throw new Error("Supabase already contains user data. Run this importer only against an empty project.");
    }

    const [availableTablesRaw] = await mysqlPool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE()"
    );
    const availableTables = availableTablesRaw as RowDataPacket[];
    const available = new Set(availableTables.map(row => row.table_name));
    const [userCount] = await mysqlPool.query("SELECT COUNT(*) AS count FROM users");
    const userCountRows = userCount as RowDataPacket[];
    console.info(`Starting one-time import of ${userCountRows[0]?.count || 0} MySQL user(s).`);

    await postgresPool.query("BEGIN");
    for (const table of tableOrder) {
      if (!available.has(table)) {
        console.info(`Skipping absent legacy table: ${table}`);
        continue;
      }

      const [legacyRows] = await mysqlPool.query(`SELECT * FROM ${mysqlIdentifier(table)}`);
      const rows = legacyRows as Record<string, unknown>[];
      if (rows.length === 0) continue;

      const transformedRows: Record<string, unknown>[] = [];
      for (const sourceRow of rows) {
        const row = { ...sourceRow };
        if (table === "users") row.auth_user_id = null;
        if (table === "user_settings") row.vector_database = "Supabase pgvector";
        if (table === "document_chunks") {
          const embedding = parseEmbedding(row.embedding_json);
          row.embedding = embedding ? `[${embedding.join(",")}]` : null;
        }
        if (table === "documents") {
          const sourcePath = typeof row.file_path === "string" ? row.file_path : "";
          const resolvedPath = path.resolve(sourcePath);
          if (!sourcePath || !(await fs.stat(resolvedPath).then(() => true, () => false))) {
            throw new Error(`Cannot preserve document file "${String(row.file_name)}"; source file is missing at ${resolvedPath}.`);
          }
          const safeName = path.basename(String(row.file_name)).replace(/[^a-zA-Z0-9._-]/g, "_");
          const objectPath = `${String(row.user_id)}/${String(row.id)}/${safeName}`;
          const contents = await fs.readFile(resolvedPath);
          const { error } = await supabase.storage.from(bucketName).upload(objectPath, contents, {
            contentType: fileContentType(String(row.file_name)),
            upsert: false,
          });
          if (error) throw new Error(`Could not migrate document "${String(row.file_name)}": ${error.message}`);
          uploadedObjects.push(objectPath);
          row.file_path = objectPath;
        }
        for (const column of booleanColumns[table] || []) {
          if (row[column] !== undefined && row[column] !== null) row[column] = Boolean(row[column]);
        }
        transformedRows.push(row);
      }

      const columns = [...new Set(transformedRows.flatMap(row => Object.keys(row)))];
      for (let offset = 0; offset < transformedRows.length; offset += 50) {
        const batch = transformedRows.slice(offset, offset + 50);
        const values: unknown[] = [];
        const tuples = batch.map(row => {
          const tuple = columns.map(column => {
            values.push(row[column] ?? null);
            return `$${values.length}`;
          });
          return `(${tuple.join(", ")})`;
        });
        const sql = `INSERT INTO public.${postgresIdentifier(table)} (${columns.map(postgresIdentifier).join(", ")}) VALUES ${tuples.join(", ")}`;
        await postgresPool.query(sql, values);
      }
      console.info(`Imported ${rows.length} row(s) from ${table}.`);
    }

    await postgresPool.query(`
      SELECT setval(
        pg_get_serial_sequence('public.messages', 'sequence_id'),
        COALESCE(MAX(sequence_id), 1),
        MAX(sequence_id) IS NOT NULL
      ) FROM public.messages
    `);
    await postgresPool.query("COMMIT");
    console.info("MySQL data import completed. Existing bcrypt hashes are retained for first-login Supabase Auth migration.");
  } catch (error) {
    await postgresPool.query("ROLLBACK").catch(() => undefined);
    if (uploadedObjects.length > 0) {
      const { error: cleanupError } = await supabase.storage.from(bucketName).remove(uploadedObjects);
      if (cleanupError) console.error("Could not remove partially imported storage objects:", cleanupError.message);
    }
    throw error;
  } finally {
    await Promise.all([mysqlPool.end(), postgresPool.end()]);
  }
}

main().catch(error => {
  console.error("MySQL to Supabase import failed:", error);
  process.exitCode = 1;
});
