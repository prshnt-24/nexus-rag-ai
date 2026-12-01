const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

const DB_HOST = 'localhost';
const DB_PORT = 3306;
const DB_USER = 'root';
const DB_PASSWORD = 'root';
const DB_NAME = 'nexus_rag_ai';

function splitSqlStatements(sqlText) {
  const statements = [];
  let buffer = '';
  const lines = sqlText.split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('--') || trimmed.startsWith('/*')) {
      continue;
    }

    buffer += line + '\n';

    if (trimmed.endsWith(';')) {
      const stmt = buffer.trim();
      if (stmt) statements.push(stmt.replace(/;\s*$/, ';'));
      buffer = '';
    }
  }

  if (buffer.trim()) {
    const stmt = buffer.trim();
    if (stmt) statements.push(stmt);
  }

  return statements;
}

async function run() {
  const conn = await mysql.createConnection({
    host: DB_HOST,
    port: DB_PORT,
    user: DB_USER,
    password: DB_PASSWORD,
    multipleStatements: true,
  });

  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`);
  await conn.end();

  const pool = mysql.createPool({
    host: DB_HOST,
    port: DB_PORT,
    user: DB_USER,
    password: DB_PASSWORD,
    database: DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    multipleStatements: true,
    charset: 'utf8mb4',
  });

  const rootDir = path.join(__dirname, '..');
  const schemaFile = path.join(rootDir, 'database', 'schema.sql');
  const seedFile = path.join(rootDir, 'database', 'seed.sql');

  const schemaSql = fs.readFileSync(schemaFile, 'utf8');
  const seedSql = fs.existsSync(seedFile) ? fs.readFileSync(seedFile, 'utf8') : '';

  const schemaStatements = splitSqlStatements(schemaSql);
  const seedStatements = splitSqlStatements(seedSql);

  console.log(`Schema statements: ${schemaStatements.length}`);
  for (const stmt of schemaStatements) {
    try {
      await pool.query(stmt);
    } catch (err) {
      console.warn('SCHEMA SKIP:', err.code, err.message);
      console.warn('STATEMENT:', stmt.slice(0, 180));
    }
  }

  console.log(`Seed statements: ${seedStatements.length}${fs.existsSync(seedFile) ? '' : ' (optional seed file not present; skipping)'}`);
  for (const stmt of seedStatements) {
    try {
      await pool.query(stmt);
    } catch (err) {
      console.warn('SEED SKIP:', err.code, err.message);
      console.warn('STATEMENT:', stmt.slice(0, 180));
    }
  }

  const [tables] = await pool.query('SHOW TABLES');
  console.log('Tables created:', tables.map((row) => Object.values(row)[0]));
  await pool.end();
}

run().catch((err) => {
  console.error('DB init failed:', err);
  process.exit(1);
});
