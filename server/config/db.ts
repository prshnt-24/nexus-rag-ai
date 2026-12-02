import fs from "node:fs";
import path from "node:path";
import pg, { type Pool, type QueryResultRow } from "pg";
import { log } from "../utils/logger.ts";
import { ENV } from "./env.ts";

const { Pool: PostgresPool } = pg;
pg.types.setTypeParser(pg.types.builtins.INT8, value => Number(value));
pg.types.setTypeParser(pg.types.builtins.NUMERIC, value => Number(value));
let pool: Pool | null = null;
let databaseInitialized = false;

export function toPostgresPlaceholders(sql: string): string {
  let result = "";
  let parameterIndex = 0;
  let quote: "'" | '"' | null = null;

  for (let index = 0; index < sql.length; index += 1) {
    const character = sql[index];
    if (quote) {
      result += character;
      if (character === quote) {
        if (sql[index + 1] === quote) {
          result += sql[index + 1];
          index += 1;
        } else {
          quote = null;
        }
      }
      continue;
    }

    if (character === "'" || character === '"') {
      quote = character;
      result += character;
      continue;
    }
    if (character === "?") {
      parameterIndex += 1;
      result += `$${parameterIndex}`;
      continue;
    }
    result += character;
  }

  return result.replace(
    /DATE_ADD\s*\(\s*NOW\(\)\s*,\s*INTERVAL\s+(\d+)\s+DAY\s*\)/gi,
    "NOW() + INTERVAL '$1 days'"
  );
}

function assertSupabaseConfiguration(): void {
  if (!ENV.SUPABASE.DB_URL) {
    throw new Error("SUPABASE_DB_URL must be configured with the Supabase PostgreSQL connection string.");
  }
  if (!ENV.SUPABASE.URL || !ENV.SUPABASE.ANON_KEY || !ENV.SUPABASE.SERVICE_ROLE_KEY) {
    throw new Error("SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY must be configured.");
  }
  if (!Number.isInteger(ENV.SUPABASE.DB_POOL_SIZE) || ENV.SUPABASE.DB_POOL_SIZE < 1) {
    throw new Error("SUPABASE_DB_POOL_SIZE must be a positive integer.");
  }
  if (!Number.isInteger(ENV.SUPABASE.DB_CONNECT_TIMEOUT_MS) || ENV.SUPABASE.DB_CONNECT_TIMEOUT_MS < 1000) {
    throw new Error("SUPABASE_DB_CONNECT_TIMEOUT_MS must be at least 1000.");
  }
}

async function setupDatabaseSchema(p: Pool): Promise<void> {
  const migrationPath = path.join(process.cwd(), "supabase", "migrations", "0001_initial_schema.sql");
  if (!fs.existsSync(migrationPath)) {
    throw new Error(`Supabase schema migration is missing: ${migrationPath}`);
  }
  await p.query(fs.readFileSync(migrationPath, "utf8"));
}

export async function initDatabase(): Promise<boolean> {
  if (pool) await closeDatabase();
  databaseInitialized = false;
  assertSupabaseConfiguration();

  const nextPool = new PostgresPool({
    connectionString: ENV.SUPABASE.DB_URL,
    max: ENV.SUPABASE.DB_POOL_SIZE,
    connectionTimeoutMillis: ENV.SUPABASE.DB_CONNECT_TIMEOUT_MS,
    ssl: ENV.SUPABASE.DB_SSL ? { rejectUnauthorized: ENV.SUPABASE.DB_SSL_REJECT_UNAUTHORIZED } : undefined,
    idleTimeoutMillis: 30000,
  });
  pool = nextPool;

  try {
    await nextPool.query("SELECT 1");
    await setupDatabaseSchema(nextPool);
    databaseInitialized = true;
    await syncMemoryBridgeFromSupabase();
    log("info", "supabase.postgres.initialized");
    return true;
  } catch (error) {
    log("error", "supabase.postgres.initialization_failed", { error });
    await nextPool.end().catch(() => undefined);
    if (pool === nextPool) {
      pool = null;
      databaseInitialized = false;
    }
    throw error;
  }
}

export async function checkDatabaseConnection(): Promise<boolean> {
  if (!pool || !databaseInitialized) return false;
  try {
    await pool.query("SELECT 1");
    return true;
  } catch {
    return false;
  }
}

export async function closeDatabase(): Promise<void> {
  if (!pool) return;
  const activePool = pool;
  pool = null;
  databaseInitialized = false;
  await activePool.end();
}

export function getPool(): Pool {
  if (!pool || !databaseInitialized) {
    throw new Error("[DB] Supabase Postgres pool has not been initialized. Call initDatabase() first.");
  }
  return pool;
}

export async function dbQuery<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: unknown[] = []
): Promise<T[]> {
  try {
    const result = await getPool().query<T>(toPostgresPlaceholders(sql), params);
    return result.rows;
  } catch (error) {
    log("error", "supabase.postgres.query_failed", { error });
    throw error;
  }
}

export async function dbQueryOne<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: unknown[] = []
): Promise<T | null> {
  const rows = await dbQuery<T>(sql, params);
  return rows[0] ?? null;
}

export interface DmlResult {
  affectedRows: number;
  rowCount: number;
}

export async function dbExecute(sql: string, params: unknown[] = []): Promise<DmlResult> {
  try {
    const result = await getPool().query(toPostgresPlaceholders(sql), params);
    return { affectedRows: result.rowCount ?? 0, rowCount: result.rowCount ?? 0 };
  } catch (error) {
    log("error", "supabase.postgres.statement_failed", { error });
    throw error;
  }
}

export interface DatabaseState {
  users: Record<string, unknown>[];
  user_settings: Record<string, unknown>[];
  documents: Record<string, unknown>[];
  document_chunks: Record<string, unknown>[];
  collections: Record<string, unknown>[];
  collection_documents: Record<string, unknown>[];
  conversations: Record<string, unknown>[];
  messages: Record<string, unknown>[];
  message_citations: Record<string, unknown>[];
  activity_logs: Record<string, unknown>[];
  notifications: Record<string, unknown>[];
  team_members: Record<string, unknown>[];
  automation_tasks: Record<string, unknown>[];
}

const activeDbState: DatabaseState = {
  users: [],
  user_settings: [],
  documents: [],
  document_chunks: [],
  collections: [],
  collection_documents: [],
  conversations: [],
  messages: [],
  message_citations: [],
  activity_logs: [],
  notifications: [],
  team_members: [],
  automation_tasks: [],
};

export async function syncMemoryBridgeFromSupabase(): Promise<void> {
  if (!pool || !databaseInitialized) return;
  try {
    activeDbState.users = await dbQuery("SELECT * FROM users");
    activeDbState.user_settings = await dbQuery("SELECT * FROM user_settings");
    activeDbState.documents = await dbQuery("SELECT * FROM documents ORDER BY created_at DESC");
    activeDbState.document_chunks = await dbQuery("SELECT * FROM document_chunks");
    activeDbState.collections = await dbQuery("SELECT * FROM collections ORDER BY created_at DESC");
    activeDbState.collection_documents = await dbQuery("SELECT * FROM collection_documents");
    activeDbState.conversations = await dbQuery("SELECT * FROM conversations ORDER BY updated_at DESC");
    activeDbState.messages = await dbQuery("SELECT * FROM messages ORDER BY sequence_id ASC");
    activeDbState.message_citations = await dbQuery("SELECT * FROM citations");
    activeDbState.activity_logs = await dbQuery("SELECT * FROM activities ORDER BY created_at DESC");
    activeDbState.notifications = await dbQuery("SELECT * FROM notifications ORDER BY created_at DESC");
    activeDbState.team_members = await dbQuery(
      "SELECT wm.*, u.name, u.email, u.avatar_url FROM workspace_members wm JOIN users u ON wm.user_id = u.id"
    );
    activeDbState.automation_tasks = await dbQuery("SELECT * FROM automations ORDER BY created_at DESC");
  } catch (error) {
    log("warn", "supabase.postgres.memory_bridge_sync_failed", { error });
  }
}

export function getDbState(): DatabaseState {
  return activeDbState;
}

export function saveFallbackDb(): void {
  // Persistent application data is stored in Supabase Postgres.
}
