import mysql, { type Pool, type RowDataPacket, type ResultSetHeader } from "mysql2/promise";
import fs from "fs";
import path from "path";
import { execSync, spawn } from "child_process";
import { ENV } from "./env.ts";

let pool: Pool | null = null;

/**
 * Ensures the MySQL / MariaDB daemon is running in container / local environment
 */
async function ensureMySqlServer(): Promise<void> {
  // Check if server is already responding on port 3306 or unix socket
  try {
    const testConn = await mysql.createConnection({
      host: ENV.MYSQL.HOST,
      port: ENV.MYSQL.PORT,
      user: ENV.MYSQL.USER,
      password: ENV.MYSQL.PASSWORD,
      connectTimeout: 1000
    });
    await testConn.end();
    return;
  } catch (err: any) {
    // If connection failed because mysqld is not running, attempt local start
    if (err.code === "ECONNREFUSED" || err.code === "ENOTFOUND" || err.code === "ENOENT") {
      try {
        if (!fs.existsSync("/run/mysqld")) {
          fs.mkdirSync("/run/mysqld", { recursive: true });
        }
        try {
          execSync("chown -R mysql:mysql /run/mysqld", { stdio: "ignore" });
        } catch {
          // ignore if user is not root
        }

        console.log("[DB] Starting local MariaDB/MySQL daemon on port 3306...");
        const proc = spawn("mariadbd", ["--user=root"], {
          detached: true,
          stdio: "ignore"
        });
        proc.unref();

        // Wait up to 5 seconds for daemon to initialize
        for (let i = 0; i < 10; i++) {
          await new Promise(r => setTimeout(r, 500));
          try {
            const check = await mysql.createConnection({
              host: ENV.MYSQL.HOST,
              port: ENV.MYSQL.PORT,
              user: ENV.MYSQL.USER,
              password: ENV.MYSQL.PASSWORD,
              connectTimeout: 1000
            });
            await check.end();
            console.log("[DB] Local MariaDB/MySQL daemon started successfully.");
            return;
          } catch {
            // keep waiting
          }
        }
      } catch (startErr) {
        console.warn("[DB] Could not auto-start local MySQL daemon:", startErr);
      }
    }
  }
}

/**
 * Applies schema and seed definitions directly to MySQL
 */
async function setupDatabaseTables(p: Pool): Promise<void> {
  const schemaPath = path.join(process.cwd(), "database", "schema.sql");
  const seedPath = path.join(process.cwd(), "database", "seed.sql");

  if (fs.existsSync(schemaPath)) {
    const schemaSql = fs.readFileSync(schemaPath, "utf-8");
    const statements = schemaSql
      .split(";")
      .map(s => s.trim())
      .filter(s => s.length > 0 && !s.startsWith("--") && !s.startsWith("/*"));

    for (const stmt of statements) {
      try {
        await p.query(stmt);
      } catch (err: any) {
        // ignore benign warnings (e.g. database exists)
      }
    }
    console.log("[DB] MySQL schema verified & applied.");
  }

  // Message IDs are random, so timestamps with one-second precision cannot
  // reliably order rapid follow-up turns. A monotonic key preserves chat order.
  const [messageSequenceColumn] = await p.query<RowDataPacket[]>(
    "SHOW COLUMNS FROM messages LIKE 'sequence_id'"
  );
  if (messageSequenceColumn.length === 0) {
    await p.query(
      "ALTER TABLE messages ADD COLUMN sequence_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT UNIQUE AFTER id"
    );
    console.log("[DB] Added monotonic messages.sequence_id for stable chat history.");
  }

  // Safe additive migration: legacy databases may predate model-aware embeddings.
  const [embeddingModelColumn] = await p.query<RowDataPacket[]>(
    "SHOW COLUMNS FROM document_chunks LIKE 'embedding_model'"
  );
  if (embeddingModelColumn.length === 0) {
    await p.query("ALTER TABLE document_chunks ADD COLUMN embedding_model VARCHAR(128) DEFAULT NULL AFTER embedding_json");
    console.log("[DB] Added document_chunks.embedding_model for safe embedding refreshes.");
  }
  const [tagsColumn] = await p.query<RowDataPacket[]>("SHOW COLUMNS FROM documents LIKE 'tags_json'");
  if (tagsColumn.length === 0) {
    await p.query("ALTER TABLE documents ADD COLUMN tags_json JSON DEFAULT NULL AFTER summary");
  }
  const [topKColumn] = await p.query<RowDataPacket[]>("SHOW COLUMNS FROM user_settings LIKE 'top_k'");
  if (topKColumn.length === 0) {
    await p.query("ALTER TABLE user_settings ADD COLUMN top_k INT UNSIGNED DEFAULT 6 AFTER long_context_128k");
  }
  const [temperatureColumn] = await p.query<RowDataPacket[]>("SHOW COLUMNS FROM user_settings LIKE 'temperature'");
  if (temperatureColumn.length === 0) {
    await p.query("ALTER TABLE user_settings ADD COLUMN temperature DECIMAL(3,2) DEFAULT 0.20 AFTER top_k");
  }
  for (const [name, defaultValue] of [
    ["notification_system", "TRUE"],
    ["notification_study", "TRUE"],
    ["notification_upload", "TRUE"]
  ] as const) {
    const [column] = await p.query<RowDataPacket[]>(`SHOW COLUMNS FROM user_settings LIKE '${name}'`);
    if (column.length === 0) {
      await p.query(`ALTER TABLE user_settings ADD COLUMN ${name} BOOLEAN DEFAULT ${defaultValue}`);
    }
  }

  // Check if users exist; if not, seed initial data
  try {
    const [rows] = await p.query<RowDataPacket[]>("SELECT COUNT(*) as count FROM users");
    if (rows[0]?.count === 0 && fs.existsSync(seedPath) && ENV.NODE_ENV !== "production") {
      console.log("[DB] Seeding initial production data into MySQL...");
      const seedSql = fs.readFileSync(seedPath, "utf-8");
      const seedStatements = seedSql
        .split(";")
        .map(s => s.trim())
        .filter(s => s.length > 0 && !s.startsWith("--") && !s.startsWith("/*"));

      for (const stmt of seedStatements) {
        try {
          await p.query(stmt);
        } catch (e) {
          // ignore duplicate entry on rerun
        }
      }
      console.log("[DB] Seed data populated in MySQL.");
    }
  } catch (err) {
    console.warn("[DB] Note on checking seed state:", err);
  }

  // Additive migration: ensure knowledge graph tables exist
  await p.query(`CREATE TABLE IF NOT EXISTS knowledge_entities (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL,
    name VARCHAR(150) NOT NULL,
    entity_type VARCHAR(50) NOT NULL DEFAULT 'Concept',
    mention_count INT UNSIGNED DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE KEY uq_entity_user_name_type (user_id, name, entity_type),
    INDEX idx_entities_user_type (user_id, entity_type)
  ) ENGINE=InnoDB`);

  await p.query(`CREATE TABLE IF NOT EXISTS chunk_entities (
    chunk_id VARCHAR(36) NOT NULL,
    entity_id VARCHAR(36) NOT NULL,
    confidence DECIMAL(5,2) DEFAULT 80.00,
    PRIMARY KEY (chunk_id, entity_id),
    FOREIGN KEY (chunk_id) REFERENCES document_chunks(id) ON DELETE CASCADE,
    FOREIGN KEY (entity_id) REFERENCES knowledge_entities(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`);

  await p.query(`CREATE TABLE IF NOT EXISTS knowledge_edges (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL,
    source_entity_id VARCHAR(36) NOT NULL,
    target_entity_id VARCHAR(36) NOT NULL,
    relation VARCHAR(100) NOT NULL DEFAULT 'related_to',
    weight DECIMAL(5,2) DEFAULT 1.00,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (source_entity_id) REFERENCES knowledge_entities(id) ON DELETE CASCADE,
    FOREIGN KEY (target_entity_id) REFERENCES knowledge_entities(id) ON DELETE CASCADE,
    INDEX idx_edges_user (user_id)
  ) ENGINE=InnoDB`);

  await p.query(`CREATE TABLE IF NOT EXISTS knowledge_bases (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL,
    name VARCHAR(150) NOT NULL,
    description TEXT DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`);
  await p.query(`CREATE TABLE IF NOT EXISTS knowledge_base_documents (
    knowledge_base_id VARCHAR(36) NOT NULL,
    document_id VARCHAR(36) NOT NULL,
    added_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (knowledge_base_id, document_id),
    FOREIGN KEY (knowledge_base_id) REFERENCES knowledge_bases(id) ON DELETE CASCADE,
    FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`);
  await p.query(`CREATE TABLE IF NOT EXISTS refresh_tokens (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL,
    token_hash CHAR(64) NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    revoked_at TIMESTAMP NULL DEFAULT NULL,
    replaced_by VARCHAR(36) DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE KEY uq_refresh_token_hash (token_hash),
    INDEX idx_refresh_user (user_id),
    INDEX idx_refresh_expiry (expires_at)
  ) ENGINE=InnoDB`);

  await p.query(`CREATE TABLE IF NOT EXISTS workspace_invitations (
    id VARCHAR(36) PRIMARY KEY,
    workspace_id VARCHAR(36) NOT NULL,
    invited_by VARCHAR(36) NOT NULL,
    email VARCHAR(150) NOT NULL,
    role ENUM('Admin','Editor','Viewer') DEFAULT 'Viewer',
    token_hash CHAR(64) NOT NULL,
    status ENUM('Pending','Accepted','Revoked','Expired') DEFAULT 'Pending',
    expires_at TIMESTAMP NOT NULL,
    accepted_at TIMESTAMP NULL DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (workspace_id) REFERENCES team_workspaces(id) ON DELETE CASCADE,
    FOREIGN KEY (invited_by) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE KEY uq_invitation_token (token_hash),
    INDEX idx_invitation_email_status (email,status)
  ) ENGINE=InnoDB`);

  await p.query(`CREATE TABLE IF NOT EXISTS integration_connections (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL,
    provider VARCHAR(50) NOT NULL,
    status ENUM('Disconnected','Configured','Connected','Error') DEFAULT 'Disconnected',
    config_json JSON DEFAULT NULL,
    secret_reference VARCHAR(255) DEFAULT NULL,
    last_sync TIMESTAMP NULL DEFAULT NULL,
    last_error TEXT DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE KEY uq_integration_user_provider (user_id,provider)
  ) ENGINE=InnoDB`);

  await p.query(`CREATE TABLE IF NOT EXISTS study_attempts (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL,
    module_id VARCHAR(36) DEFAULT NULL,
    attempt_type ENUM('mcq','flashcard','plan') NOT NULL,
    score DECIMAL(5,2) DEFAULT NULL,
    total_items INT UNSIGNED DEFAULT 0,
    correct_items INT UNSIGNED DEFAULT 0,
    content_json JSON DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_study_attempt_user (user_id,created_at)
  ) ENGINE=InnoDB`);

  await p.query(`CREATE TABLE IF NOT EXISTS automation_executions (
    id VARCHAR(36) PRIMARY KEY,
    automation_id VARCHAR(36) NOT NULL,
    user_id VARCHAR(36) NOT NULL,
    status ENUM('Running','Completed','Failed') DEFAULT 'Running',
    error_message TEXT DEFAULT NULL,
    started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMP NULL DEFAULT NULL,
    FOREIGN KEY (automation_id) REFERENCES automations(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_auto_exec_status (status),
    INDEX idx_auto_exec_started (started_at)
  ) ENGINE=InnoDB`);
}

/**
 * Initializes MySQL pool as the ONLY persistent database
 */
export async function initDatabase(): Promise<boolean> {
  await ensureMySqlServer();

  try {
    // 1. First ensure database exists
    const rootConn = await mysql.createConnection({
      host: ENV.MYSQL.HOST,
      port: ENV.MYSQL.PORT,
      user: ENV.MYSQL.USER,
      password: ENV.MYSQL.PASSWORD
    });
    await rootConn.query(`CREATE DATABASE IF NOT EXISTS \`${ENV.MYSQL.DATABASE}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`);
    await rootConn.end();

    // 2. Initialize connection pool targeting the database
    pool = mysql.createPool({
      host: ENV.MYSQL.HOST,
      port: ENV.MYSQL.PORT,
      user: ENV.MYSQL.USER,
      password: ENV.MYSQL.PASSWORD,
      database: ENV.MYSQL.DATABASE,
      waitForConnections: true,
      connectionLimit: ENV.MYSQL.CONNECTION_LIMIT || 10,
      queueLimit: 0,
      multipleStatements: true,
      charset: "utf8mb4"
    });

    const conn = await pool.getConnection();
    console.log(`[DB] MySQL connected successfully: ${ENV.MYSQL.HOST}:${ENV.MYSQL.PORT}/${ENV.MYSQL.DATABASE}`);
    conn.release();

    // 3. Apply schema and seed
    await setupDatabaseTables(pool);
    await syncMemoryBridgeFromMySql();
    return true;
  } catch (err: any) {
    console.error(`[DB] FATAL: Failed to connect to MySQL database at ${ENV.MYSQL.HOST}:${ENV.MYSQL.PORT}:`, err.message);
    throw err;
  }
}

export function getPool(): Pool {
  if (!pool) {
    throw new Error("[DB] MySQL pool has not been initialized. Call initDatabase() first.");
  }
  return pool;
}

export function isUsingMySQL(): boolean {
  return true;
}

/**
 * Core unified query executor directly on MySQL
 */
export async function dbQuery<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  const p = getPool();
  try {
    const [rows] = await p.query<RowDataPacket[] & any>(sql, params);
    return rows as T[];
  } catch (err) {
    console.error("[DB] MySQL query execution error:", err);
    throw err;
  }
}

/**
 * Query single row from MySQL
 */
export async function dbQueryOne<T = any>(sql: string, params: any[] = []): Promise<T | null> {
  const rows = await dbQuery<T>(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

/**
 * Execute DML statement (INSERT, UPDATE, DELETE) on MySQL
 */
export async function dbExecute(sql: string, params: any[] = []): Promise<ResultSetHeader> {
  const p = getPool();
  try {
    const [result] = await p.execute<ResultSetHeader>(sql, params);
    return result;
  } catch (err) {
    console.error("[DB] MySQL statement execution error:", err);
    throw err;
  }
}

// -------------------------------------------------------------
// Transition Bridge for in-flight controllers
// (Loads directly from MySQL on boot, persists changes directly to MySQL)
// -------------------------------------------------------------

export interface DatabaseState {
  users: any[];
  user_settings: any[];
  documents: any[];
  document_chunks: any[];
  collections: any[];
  collection_documents: any[];
  conversations: any[];
  messages: any[];
  message_citations: any[];
  activity_logs: any[];
  notifications: any[];
  team_members: any[];
  automation_tasks: any[];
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
  automation_tasks: []
};

export async function syncMemoryBridgeFromMySql(): Promise<void> {
  if (!pool) return;
  try {
    activeDbState.users = await dbQuery("SELECT * FROM users");
    activeDbState.user_settings = await dbQuery("SELECT * FROM user_settings");
    activeDbState.documents = await dbQuery("SELECT * FROM documents ORDER BY created_at DESC");
    activeDbState.document_chunks = await dbQuery("SELECT * FROM document_chunks");
    activeDbState.collections = await dbQuery("SELECT * FROM collections ORDER BY created_at DESC");
    activeDbState.collection_documents = await dbQuery("SELECT * FROM collection_documents");
    activeDbState.conversations = await dbQuery("SELECT * FROM conversations ORDER BY updated_at DESC");
    activeDbState.messages = await dbQuery("SELECT * FROM messages ORDER by sequence_id ASC");
    activeDbState.message_citations = await dbQuery("SELECT * FROM citations");
    activeDbState.activity_logs = await dbQuery("SELECT * FROM activities ORDER BY created_at DESC");
    activeDbState.notifications = await dbQuery("SELECT * FROM notifications ORDER BY created_at DESC");
    activeDbState.team_members = await dbQuery("SELECT wm.*, u.name, u.email, u.avatar_url FROM workspace_members wm JOIN users u ON wm.user_id = u.id");
    activeDbState.automation_tasks = await dbQuery("SELECT * FROM automations ORDER BY created_at DESC");
    console.log(`[DB] Synchronized bridge from MySQL (${activeDbState.documents.length} docs, ${activeDbState.messages.length} messages).`);
  } catch (err) {
    console.warn("[DB] Note on syncMemoryBridgeFromMySql:", err);
  }
}

export function getDbState(): DatabaseState {
  return activeDbState;
}

export function saveFallbackDb(): void {
  // No-op: data/nexus_db.json has been permanently removed.
  // All persistence is handled directly in MySQL.
}
