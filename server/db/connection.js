import fs from 'node:fs';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import { DatabaseSync } from 'node:sqlite';
import { createClient } from '@libsql/client';
import { env } from '../config/env.js';

let db = null;
let readyPromise = null;
const txStorage = new AsyncLocalStorage();

function normalize(value) {
  if (value === undefined) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  return value;
}

function normalizeParams(params) {
  if (
    params.length === 1 &&
    params[0] &&
    typeof params[0] === 'object' &&
    !Array.isArray(params[0]) &&
    !ArrayBuffer.isView(params[0])
  ) {
    const out = {};
    for (const [key, value] of Object.entries(params[0])) out[key] = normalize(value);
    return out;
  }
  return params.map((param) => {
    if (param && typeof param === 'object' && !ArrayBuffer.isView(param)) {
      const out = {};
      for (const [key, value] of Object.entries(param)) out[key] = normalize(value);
      return out;
    }
    return normalize(param);
  });
}

function normalizeRow(row) {
  if (!row) return undefined;
  const out = {};
  for (const [key, value] of Object.entries(row)) {
    out[key] = typeof value === 'bigint' ? Number(value) : value;
  }
  return out;
}

// ---------- Local SQLite backend (node:sqlite) ----------

class LocalStatement {
  #stmt;

  constructor(stmt) {
    this.#stmt = stmt;
  }

  async get(...params) {
    return normalizeRow(this.#stmt.get(...normalizeParams(params)));
  }

  async all(...params) {
    return this.#stmt.all(...normalizeParams(params)).map(normalizeRow);
  }

  async run(...params) {
    const info = this.#stmt.run(...normalizeParams(params));
    return {
      changes: Number(info.changes ?? 0),
      lastInsertRowid: info.lastInsertRowid !== undefined ? Number(info.lastInsertRowid) : 0,
    };
  }
}

class LocalDatabase {
  #database;
  #depth = 0;

  constructor(filename) {
    this.#database = new DatabaseSync(filename);
  }

  async init() {
    this.#database.exec('PRAGMA foreign_keys = ON');
    this.#database.exec('PRAGMA journal_mode = WAL');
    this.#database.exec('PRAGMA busy_timeout = 5000');
  }

  async exec(sql) {
    return this.#database.exec(sql);
  }

  prepare(sql) {
    return new LocalStatement(this.#database.prepare(sql));
  }

  async close() {
    return this.#database.close();
  }

  /** Runs `fn` inside a transaction; nested calls use savepoints. */
  transaction(fn) {
    return async (...args) => {
      const outer = this.#depth === 0;
      const savepoint = `wateen_sp_${this.#depth}`;
      this.#database.exec(outer ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${savepoint}`);
      this.#depth += 1;
      try {
        const result = await fn(...args);
        this.#depth -= 1;
        this.#database.exec(outer ? 'COMMIT' : `RELEASE ${savepoint}`);
        return result;
      } catch (err) {
        this.#depth -= 1;
        try {
          if (outer) {
            this.#database.exec('ROLLBACK');
          } else {
            this.#database.exec(`ROLLBACK TO ${savepoint}`);
            this.#database.exec(`RELEASE ${savepoint}`);
          }
        } catch {
          /* keep the original error */
        }
        throw err;
      }
    };
  }
}

// ---------- Remote libSQL backend (@libsql/client / Enzonic Databases) ----------

class LibsqlStatement {
  #client;
  #sql;

  constructor(client, sql) {
    this.#client = client;
    this.#sql = sql;
  }

  #executor() {
    return txStorage.getStore() || this.#client;
  }

  async get(...params) {
    const args = normalizeParams(params);
    const rs = await this.#executor().execute({ sql: this.#sql, args });
    return normalizeRow(rs.rows[0]);
  }

  async all(...params) {
    const args = normalizeParams(params);
    const rs = await this.#executor().execute({ sql: this.#sql, args });
    return rs.rows.map(normalizeRow);
  }

  async run(...params) {
    const args = normalizeParams(params);
    const rs = await this.#executor().execute({ sql: this.#sql, args });
    return {
      changes: Number(rs.rowsAffected ?? 0),
      lastInsertRowid: rs.lastInsertRowid !== undefined ? Number(rs.lastInsertRowid) : 0,
    };
  }
}

class LibsqlDatabase {
  #client;

  constructor(url, authToken) {
    this.#client = createClient(authToken ? { url, authToken } : { url });
  }

  async init() {
    await this.#client.execute('PRAGMA foreign_keys = ON');
  }

  async exec(sql) {
    const executor = txStorage.getStore();
    if (executor) {
      return executor.executeMultiple(sql);
    }
    return this.#client.executeMultiple(sql);
  }

  prepare(sql) {
    return new LibsqlStatement(this.#client, sql);
  }

  async close() {
    this.#client.close();
  }

  /** Runs `fn` inside a libSQL write transaction; nested calls reuse the outer tx. */
  transaction(fn) {
    return async (...args) => {
      if (txStorage.getStore()) {
        return fn(...args);
      }
      const tx = await this.#client.transaction('write');
      try {
        const result = await txStorage.run(tx, () => fn(...args));
        await tx.commit();
        return result;
      } catch (err) {
        try {
          await tx.rollback();
        } catch {
          /* keep the original error */
        }
        throw err;
      } finally {
        try {
          tx.close();
        } catch {
          /* ignore */
        }
      }
    };
  }
}

/**
 * Returns the singleton database wrapper (libSQL when LIBSQL_URL is set, local SQLite otherwise).
 */
export function getDb() {
  if (db) return db;
  if (env.libsqlUrl) {
    db = new LibsqlDatabase(env.libsqlUrl, env.libsqlAuthToken);
  } else {
    fs.mkdirSync(path.dirname(env.dbPath), { recursive: true });
    db = new LocalDatabase(env.dbPath);
  }
  return db;
}

export async function ensureDbReady() {
  if (!readyPromise) {
    readyPromise = (async () => {
      const database = getDb();
      await database.init();
      return database;
    })();
  }
  return readyPromise;
}

export async function schemaExists(database = getDb()) {
  const row = await database
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'admins'")
    .get();
  return Boolean(row);
}

async function hasColumn(database, table, column) {
  const cols = await database.prepare(`PRAGMA table_info(${table})`).all();
  return cols.some((c) => c.name === column);
}

/** Upgrades databases created before accounts, reviews and order ownership existed. */
async function migrate(database) {
  await database.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id            INTEGER PRIMARY KEY,
      name          TEXT NOT NULL,
      email         TEXT NOT NULL UNIQUE,
      phone         TEXT,
      password_hash TEXT NOT NULL,
      created_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS product_reviews (
      id         INTEGER PRIMARY KEY,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      rating     INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      body       TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (product_id, user_id)
    );
  `);
  if (!(await hasColumn(database, 'admins', 'email'))) {
    await database.exec('ALTER TABLE admins ADD COLUMN email TEXT');
  }
  if (!(await hasColumn(database, 'admins', 'auth_version'))) {
    await database.exec('ALTER TABLE admins ADD COLUMN auth_version INTEGER NOT NULL DEFAULT 0');
  }
  if (!(await hasColumn(database, 'admins', 'recovery_code_hash'))) {
    await database.exec('ALTER TABLE admins ADD COLUMN recovery_code_hash TEXT');
  }
  if (!(await hasColumn(database, 'users', 'auth_version'))) {
    await database.exec('ALTER TABLE users ADD COLUMN auth_version INTEGER NOT NULL DEFAULT 0');
  }
  if (!(await hasColumn(database, 'orders', 'user_id'))) {
    await database.exec('ALTER TABLE orders ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE SET NULL');
  }
  if (!(await hasColumn(database, 'products', 'is_story'))) {
    await database.exec('ALTER TABLE products ADD COLUMN is_story INTEGER NOT NULL DEFAULT 0');
  }
  const hasOfferColumn = await hasColumn(database, 'products', 'is_offer');
  if (!hasOfferColumn) {
    await database.exec('ALTER TABLE products ADD COLUMN is_offer INTEGER NOT NULL DEFAULT 0');
    await database.exec('UPDATE products SET is_offer = 1 WHERE sale_price IS NOT NULL');
  }
  if (!(await hasColumn(database, 'products', 'video_path'))) {
    await database.exec('ALTER TABLE products ADD COLUMN video_path TEXT');
  }
  if (!(await hasColumn(database, 'products', 'video_muted'))) {
    await database.exec('ALTER TABLE products ADD COLUMN video_muted INTEGER NOT NULL DEFAULT 1');
  }
  if (!(await hasColumn(database, 'products', 'card_media'))) {
    await database.exec("ALTER TABLE products ADD COLUMN card_media TEXT NOT NULL DEFAULT 'image'");
  }
  // Keep the old variant rows for historical order references; expose only numeric sizes without inventory fields.
  await database.exec(`
    INSERT OR IGNORE INTO product_variants (product_id, size, color, color_hex, stock, is_active)
    SELECT DISTINCT product_id, size, '', NULL, 0, 1
    FROM product_variants
    WHERE is_active = 1
      AND trim(size) != ''
      AND size NOT GLOB '*[^0-9/]*'
      AND size NOT GLOB '/*'
      AND size NOT GLOB '*/'
      AND size NOT GLOB '*//*'
  `);
  await database.exec(`CREATE TABLE IF NOT EXISTS revoked_tokens (
    jti TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL
  )`);
  await database.exec(`CREATE TABLE IF NOT EXISTS uploaded_files (
    name       TEXT PRIMARY KEY,
    mime       TEXT NOT NULL,
    data       BLOB NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await database.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_admins_email ON admins(email);
    CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_reviews_product ON product_reviews(product_id, created_at);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_products_single_story ON products(is_story) WHERE is_story = 1;
  `);
  // Give an existing admin an email address so they can sign in with either username or email.
  await database
    .prepare("UPDATE admins SET email = ? WHERE username = ? AND (email IS NULL OR email = '')")
    .run(env.adminEmail, env.adminUsername);
  // Orders show the exact item price only: no delivery fee is added anymore.
  await database.prepare("UPDATE settings SET value = '0' WHERE key = 'delivery_fee' AND value != '0'").run();
  await database.prepare('UPDATE orders SET total = subtotal, delivery_fee = 0 WHERE delivery_fee != 0 OR total != subtotal').run();
}

/**
 * Applies schema.sql on an empty database, or migrates an existing one.
 */
export async function initSchema() {
  const database = await ensureDbReady();
  if (await schemaExists(database)) {
    await migrate(database);
    return;
  }
  const schemaPath = path.join(env.rootDir, 'server', 'db', 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  await database.exec(sql);
  await migrate(database);
}

export async function closeDb() {
  if (db) {
    await db.close();
    db = null;
    readyPromise = null;
  }
}
