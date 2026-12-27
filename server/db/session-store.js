import session from 'express-session';

/**
 * Minimal express-session store backed by the `sessions` table in SQLite / libSQL.
 */
export class SqliteSessionStore extends session.Store {
  constructor(db, options = {}) {
    super();
    this.db = db;
    this.ttlMs = options.ttlMs || 7 * 24 * 60 * 60 * 1000;
    this.cleanupTimer = setInterval(() => this.cleanup(), 15 * 60 * 1000);
    this.cleanupTimer.unref?.();
  }

  cleanup() {
    Promise.resolve(this.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now())).catch(() => {
      /* ignore cleanup errors */
    });
  }

  get(sid, callback) {
    Promise.resolve(
      this.db.prepare('SELECT data, expires_at FROM sessions WHERE sid = ?').get(sid),
    )
      .then(async (row) => {
        if (!row) return callback(null, null);
        if (row.expires_at <= Date.now()) {
          await this.db.prepare('DELETE FROM sessions WHERE sid = ?').run(sid);
          return callback(null, null);
        }
        return callback(null, JSON.parse(row.data));
      })
      .catch((err) => callback(err));
  }

  set(sid, sessionData, callback) {
    const expires = sessionData?.cookie?.expires
      ? new Date(sessionData.cookie.expires).getTime()
      : Date.now() + this.ttlMs;
    Promise.resolve(
      this.db
        .prepare(
          `INSERT INTO sessions (sid, data, expires_at) VALUES (?, ?, ?)
           ON CONFLICT(sid) DO UPDATE SET data = excluded.data, expires_at = excluded.expires_at`,
        )
        .run(sid, JSON.stringify(sessionData), expires),
    )
      .then(() => callback(null))
      .catch((err) => callback(err));
  }

  touch(sid, sessionData, callback) {
    const expires = sessionData?.cookie?.expires
      ? new Date(sessionData.cookie.expires).getTime()
      : Date.now() + this.ttlMs;
    Promise.resolve(this.db.prepare('UPDATE sessions SET expires_at = ? WHERE sid = ?').run(expires, sid))
      .then(() => callback(null))
      .catch((err) => callback(err));
  }

  destroy(sid, callback) {
    Promise.resolve(this.db.prepare('DELETE FROM sessions WHERE sid = ?').run(sid))
      .then(() => callback(null))
      .catch((err) => callback(err));
  }
}
