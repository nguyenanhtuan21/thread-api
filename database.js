import sqlite3 from 'sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dbPath = path.join(__dirname, 'threads_agency.db');
const db = new sqlite3.Database(dbPath);

// Initialize DB
db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      username TEXT,
      name TEXT,
      avatar_url TEXT,
      access_token TEXT,
      last_sync TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS scheduled_posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id TEXT,
      text TEXT,
      image_url TEXT,
      scheduled_at DATETIME,
      status TEXT DEFAULT 'pending', -- 'pending', 'sent', 'failed'
      error_message TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
});

export const addScheduledPost = (post) => {
  return new Promise((resolve, reject) => {
    const { account_id, text, image_url, scheduled_at } = post;
    db.run(
      `INSERT INTO scheduled_posts (account_id, text, image_url, scheduled_at) VALUES (?, ?, ?, ?)`,
      [account_id, text, image_url, scheduled_at],
      function(err) {
        if (err) reject(err);
        else resolve(this.lastID);
      }
    );
  });
};

export const getScheduledPosts = (status = 'pending') => {
  return new Promise((resolve, reject) => {
    db.all(
      `SELECT s.*, a.username, a.avatar_url 
       FROM scheduled_posts s 
       JOIN accounts a ON s.account_id = a.id 
       WHERE s.status = ? 
       ORDER BY s.scheduled_at ASC`,
      [status],
      (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      }
    );
  });
};

export const updateScheduledPostStatus = (id, status, error = null) => {
  return new Promise((resolve, reject) => {
    db.run(
      `UPDATE scheduled_posts SET status = ?, error_message = ? WHERE id = ?`,
      [status, error, id],
      (err) => {
        if (err) reject(err);
        else resolve();
      }
    );
  });
};

export const deleteScheduledPost = (id) => {
  return new Promise((resolve, reject) => {
    db.run(`DELETE FROM scheduled_posts WHERE id = ? AND status = 'pending'`, [id], (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
};

export const getDuePosts = () => {
  return new Promise((resolve, reject) => {
    db.all(
      `SELECT s.*, a.access_token 
       FROM scheduled_posts s 
       JOIN accounts a ON s.account_id = a.id 
       WHERE s.status = 'pending' AND s.scheduled_at <= CURRENT_TIMESTAMP`,
      [],
      (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      }
    );
  });
};

export const addOrUpdateAccount = (account) => {
  return new Promise((resolve, reject) => {
    const { id, username, name, avatar_url, access_token } = account;
    db.run(
      `INSERT INTO accounts (id, username, name, avatar_url, access_token) 
       VALUES (?, ?, ?, ?, ?) 
       ON CONFLICT(id) DO UPDATE SET 
         username = excluded.username,
         name = excluded.name,
         avatar_url = excluded.avatar_url,
         access_token = excluded.access_token,
         last_sync = CURRENT_TIMESTAMP`,
      [id, username, name, avatar_url, access_token],
      (err) => {
        if (err) reject(err);
        else resolve();
      }
    );
  });
};

export const getAccounts = () => {
  return new Promise((resolve, reject) => {
    db.all(`SELECT id, username, name, avatar_url FROM accounts`, [], (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
};

export const getAccountDetail = (id) => {
  return new Promise((resolve, reject) => {
    db.get(`SELECT * FROM accounts WHERE id = ?`, [id], (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
};

export const removeAccount = (id) => {
  return new Promise((resolve, reject) => {
    db.run(`DELETE FROM accounts WHERE id = ?`, [id], (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
};

export default db;
