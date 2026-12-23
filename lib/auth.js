const crypto = require("crypto");

const SESSION_COOKIE = "kantin_sid";
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 jam
const MAX_LOGIN_ATTEMPTS = 5;
const LOCK_DURATION_MS = 1000 * 60 * 5; // 5 menit

function parseCookies(req) {
  const header = req.headers.cookie || "";
  const out = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = v;
  }
  return out;
}

function logActivity(db, user, aksi, objek, detail = "") {
  const now = new Date().toISOString();
  db.prepare(
    "INSERT INTO activity_logs (user_id, username, aksi, objek, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(user ? user.id : null, user ? user.username : "sistem", aksi, objek, String(detail), now);
}

function checkLoginLimit(db, key) {
  const row = db.prepare("SELECT attempts, locked_until FROM login_attempts WHERE key = ?").get(key);
  if (!row || !row.locked_until) return { blocked: false };
  const lockedUntil = new Date(row.locked_until).getTime();
  if (Date.now() < lockedUntil) {
    const waitSec = Math.ceil((lockedUntil - Date.now()) / 1000);
    return { blocked: true, waitSec };
  }
  db.prepare("DELETE FROM login_attempts WHERE key = ?").run(key);
  return { blocked: false };
}

function recordFailedLogin(db, key) {
  const now = new Date().toISOString();
  const row = db.prepare("SELECT attempts FROM login_attempts WHERE key = ?").get(key);
  const nextAttempts = (row ? row.attempts : 0) + 1;
  const lockedUntil =
    nextAttempts >= MAX_LOGIN_ATTEMPTS ? new Date(Date.now() + LOCK_DURATION_MS).toISOString() : null;
  db.prepare(
    `INSERT INTO login_attempts (key, attempts, locked_until, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET attempts = excluded.attempts, locked_until = excluded.locked_until, updated_at = excluded.updated_at`
  ).run(key, nextAttempts, lockedUntil, now);
  return { attempts: nextAttempts, lockedUntil };
}

function clearLoginAttempts(db, key) {
  db.prepare("DELETE FROM login_attempts WHERE key = ?").run(key);
}

function createSession(db, userId) {
  const token = crypto.randomBytes(32).toString("hex");
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  db.prepare("INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").run(
    token,
    userId,
    expiresAt,
    now
  );
  return { token, expiresAt };
}

function getSessionUser(db, token) {
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT s.token, s.expires_at, u.id, u.username, u.nama, u.email, u.aktif, r.name AS role
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN roles r ON r.id = u.role_id
       WHERE s.token = ?`
    )
    .get(token);

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now() || !row.aktif) {
    db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
    return null;
  }
  return {
    id: row.id,
    username: row.username,
    nama: row.nama,
    email: row.email,
    role: row.role,
    aktif: Boolean(row.aktif),
  };
}

function deleteSession(db, token) {
  if (token) db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
}

function setSessionCookie(res, token) {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (process.env.NODE_ENV === "production" || res.req.secure) parts.push("Secure");
  res.setHeader("Set-Cookie", parts.join("; "));
}

function clearSessionCookie(res) {
  res.setHeader("Set-Cookie", `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

function attachUser(db) {
  return (req, _res, next) => {
    const cookies = parseCookies(req);
    const token = cookies[SESSION_COOKIE];
    req.sessionToken = token || null;
    req.user = token ? getSessionUser(db, token) : null;
    next();
  };
}

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: "Silakan login terlebih dahulu." });
  }
  next();
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: "Silakan login terlebih dahulu." });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: "Anda tidak memiliki izin untuk mengakses fitur ini." });
    }
    next();
  };
}

module.exports = {
  SESSION_COOKIE,
  logActivity,
  checkLoginLimit,
  recordFailedLogin,
  clearLoginAttempts,
  createSession,
  getSessionUser,
  deleteSession,
  setSessionCookie,
  clearSessionCookie,
  attachUser,
  requireAuth,
  requireRole,
};
