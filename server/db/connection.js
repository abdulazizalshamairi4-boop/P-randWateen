import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { env } from '../config/env.js';

let db = null;

function normalize(value) {
  if (value === undefined) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  return value;
}

function normalizeParams(params) {
  return params.map((param) => {
    if (param && typeof param === 'object' && !ArrayBuffer.isView(param)) {
      const out = {};
      for (const [key, value] of Object.entries(param)) out[key] = normalize(value);
      return out;
    }
    return normalize(param);
  });
}

/**
 * Small compatibility layer over Node's built-in `node:sqlite`.
 * It keeps the same `prepare/get/all/run` and `transaction` API the app uses,
 * so no native compilation (Python / Visual Studio) is needed on any system.
 */
class Statement {
  #stmt;

  constructor(stmt) {
    this.#stmt = stmt;
  }

  get(...params) {
    return this.#stmt.get(...normalizeParams(params));
  }

  all(...params) {
    return this.#stmt.all(...normalizeParams(params));
  }

  run(...params) {
    return this.#stmt.run(...normalizeParams(params));
  }
}

class Database {
  #database;
  #depth = 0;

  constructor(filename) {
    this.#database = new DatabaseSync(filename);
  }

  exec(sql) {
    return this.#database.exec(sql);
  }

  prepare(sql) {
    return new Statement(this.#database.prepare(sql));
  }

  close() {
    return this.#database.close();
  }

  /** Runs `fn` inside a transaction; nested calls use savepoints. */
  transaction(fn) {
    return (...args) => {
      const outer = this.#depth === 0;
      const savepoint = `wateen_sp_${this.#depth}`;
      this.#database.exec(outer ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${savepoint}`);
      this.#depth += 1;
      try {
        const result = fn(...args);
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

/**
 * Opens the SQLite database (once) and enables foreign keys on that connection.
 */
export function getDb() {
  if (db) return db;
  fs.mkdirSync(path.dirname(env.dbPath), { recursive: true });
  db = new Database(env.dbPath);
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA busy_timeout = 5000');
  return db;
}

export function schemaExists(database = getDb()) {
  const row = database
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'admins'")
    .get();
  return Boolean(row);
}

function hasColumn(database, table, column) {
  return database.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
}

/** Upgrades databases created before accounts, reviews and order ownership existed. */
function migrate(database) {
  database.exec(`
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
  if (!hasColumn(database, 'admins', 'email')) {
    database.exec('ALTER TABLE admins ADD COLUMN email TEXT');
  }
  if (!hasColumn(database, 'admins', 'auth_version')) {
    database.exec('ALTER TABLE admins ADD COLUMN auth_version INTEGER NOT NULL DEFAULT 0');
  }
  if (!hasColumn(database, 'users', 'auth_version')) {
    database.exec('ALTER TABLE users ADD COLUMN auth_version INTEGER NOT NULL DEFAULT 0');
  }
  if (!hasColumn(database, 'orders', 'user_id')) {
    database.exec('ALTER TABLE orders ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE SET NULL');
  }
  if (!hasColumn(database, 'products', 'is_story')) {
    database.exec('ALTER TABLE products ADD COLUMN is_story INTEGER NOT NULL DEFAULT 0');
  }
  database.exec(`CREATE TABLE IF NOT EXISTS revoked_tokens (
    jti TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL
  )`);
  database.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_admins_email ON admins(email);
    CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_reviews_product ON product_reviews(product_id, created_at);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_products_single_story ON products(is_story) WHERE is_story = 1;
  `);
  // Give an existing admin an email address so they can sign in with either username or email.
  database
    .prepare("UPDATE admins SET email = ? WHERE username = ? AND (email IS NULL OR email = '')")
    .run(env.adminEmail, env.adminUsername);
}

/**
 * Applies schema.sql on an empty database, or migrates an existing one.
 */
export function initSchema() {
  const database = getDb();
  if (schemaExists(database)) {
    migrate(database);
    return;
  }
  const schemaPath = path.join(env.rootDir, 'server', 'db', 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  database.exec(sql);
  migrate(database);
}

export function closeDb() {
  if (db) {
    db.close();
    db = null;
  }
}
