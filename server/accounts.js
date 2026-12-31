// ═══════════════════════════════════════════════════════
// ACCOUNTS - sign in with an email address and a password, and
// keep a save on the server.
//
// Accounts live in their own file, never in scores.db: that one
// gets copied around, and password hashes must not go with it.
// This server cannot send mail, so addresses are not verified and
// a recovery code, shown once, is the way back in without the
// password. The address is never shown to other players or logged.
// ═══════════════════════════════════════════════════════

const crypto = require('crypto');
const fs = require('fs');
const net = require('net');
const path = require('path');
const express = require('express');
const Database = require('better-sqlite3');

const FILE = path.join(process.env.DB_DIR || '/app/data', 'accounts.db');
const db = new Database(FILE);
fs.chmodSync(FILE, 0o600); // the -wal and -shm files next to it copy this
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    email_key TEXT NOT NULL UNIQUE,        -- lower case, so Ann@ and ann@ are the same person
    password TEXT NOT NULL,
    recovery TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,                -- hash of the cookie, useless to whoever reads the file
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
  CREATE TABLE IF NOT EXISTS saves (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    rev INTEGER NOT NULL,
    data TEXT NOT NULL,
    writes TEXT NOT NULL,                  -- last write of each device, so a repeated one is not counted twice
    updated_at INTEGER NOT NULL
  );
`);

const q = {
  userByEmail: db.prepare('SELECT * FROM users WHERE email_key = ?'),
  userById: db.prepare('SELECT * FROM users WHERE id = ?'),
  addUser: db.prepare('INSERT INTO users (id, email, email_key, password, recovery, created_at) VALUES (?, ?, ?, ?, ?, ?)'),
  setSecrets: db.prepare('UPDATE users SET password = ?, recovery = ? WHERE id = ?'),
  setRecovery: db.prepare('UPDATE users SET recovery = ? WHERE id = ?'),
  dropUser: db.prepare('DELETE FROM users WHERE id = ?'),
  session: db.prepare('SELECT s.token, s.expires, u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires > ?'),
  addSession: db.prepare('INSERT INTO sessions (token, user_id, expires) VALUES (?, ?, ?)'),
  extend: db.prepare('UPDATE sessions SET expires = ? WHERE token = ?'),
  dropSession: db.prepare('DELETE FROM sessions WHERE token = ?'),
  dropSessions: db.prepare('DELETE FROM sessions WHERE user_id = ?'),
  trimSessions: db.prepare('DELETE FROM sessions WHERE user_id = ? AND token NOT IN (SELECT token FROM sessions WHERE user_id = ? ORDER BY expires DESC LIMIT 20)'),
  expire: db.prepare('DELETE FROM sessions WHERE expires <= ?'),
  save: db.prepare('SELECT rev, data, writes FROM saves WHERE user_id = ?'),
  putSave: db.prepare(`INSERT INTO saves (user_id, rev, data, writes, updated_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET rev = excluded.rev, data = excluded.data, writes = excluded.writes, updated_at = excluded.updated_at`),
};

// ── Passwords ──
// scrypt with 32 MB per hash. One at a time: the container has little memory, and a flood of logins must not take it down.
const COST = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
let line = Promise.resolve(), waiting = 0;
function scrypt(password, salt) {
  if (waiting >= 12) return Promise.reject(Object.assign(new Error('busy'), { status: 503 }));
  waiting++;
  const job = line.then(() => new Promise((resolve, reject) => {
    crypto.scrypt(password.normalize('NFKC'), salt, 32, COST, (err, key) => (err ? reject(err) : resolve(key)));
  })).finally(() => { waiting--; });
  line = job.catch(() => {});
  return job;
}
async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString('base64')}:${(await scrypt(password, salt)).toString('base64')}`;
}
async function matches(password, stored) {
  const [salt, key] = stored.split(':').map(s => Buffer.from(s, 'base64'));
  return crypto.timingSafeEqual(await scrypt(password, salt), key);
}
// Checked when there is no such account, so the answer takes just as long
const NOBODY = `${crypto.randomBytes(16).toString('base64')}:${crypto.randomBytes(32).toString('base64')}`;

// The right password for this account, and still so once the slow part is over: a password
// that was replaced in the meantime opens nothing. Returns the account as it is now, or null.
async function checkPassword(user, password) {
  const right = password.length <= 128 && await matches(password, user ? user.password : NOBODY);
  const now = user && q.userById.get(user.id);
  return right && now && now.password === user.password ? now : null;
}

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const LETTERS = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'; // no look-alikes
function newCode() {
  let code = '';
  for (let i = 0; i < 16; i++) code += (i && i % 4 === 0 ? '-' : '') + LETTERS[crypto.randomInt(LETTERS.length)];
  return code;
}
const codeHash = (code) => sha(`recovery:${code.toUpperCase().replace(/[^A-Z0-9]/g, '')}`);

// ── Limits ── in memory. Counts per key in a sliding window.
const counts = new Map();
const recentHits = (key, span) => { const now = Date.now(), list = (counts.get(key) || []).filter(t => now - t < span); if (list.length) counts.set(key, list); else counts.delete(key); return list; };
function hit(key, span) { const list = recentHits(key, span); list.push(Date.now()); counts.set(key, list); }
const over = (key, max, span) => recentHits(key, span).length >= max;
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
// Who is asking. One home on IPv6 owns a whole /64, so only that half counts, however it is written.
function from(req) {
  const ip = (req.ip || '').replace(/^::ffff:(?=\d+\.)/i, '');
  if (!net.isIPv6(ip)) return ip;
  const [head, tail] = ip.split('%')[0].split('::').map(part => (part ? part.split(':') : []));
  const all = tail ? [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail] : head;
  return all.slice(0, 4).map(part => parseInt(part, 16).toString(16)).join(':');
}

setInterval(() => {
  for (const [key, list] of counts) if (Date.now() - list[list.length - 1] > HOUR) counts.delete(key);
  q.expire.run(Date.now());
}, 5 * MIN).unref();

// ── Sessions ──
const COOKIE = 'rs_session', LASTS = 180 * DAY;
const cookieOptions = (req) => ({ httpOnly: true, sameSite: 'strict', secure: req.secure, path: '/api', maxAge: LASTS });
function openSession(req, res, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  q.addSession.run(sha(token), userId, Date.now() + LASTS);
  q.trimSessions.run(userId, userId);
  res.cookie(COOKIE, token, cookieOptions(req));
}
function readCookie(req) {
  for (const part of (req.get('cookie') || '').split(';')) {
    const at = part.indexOf('=');
    if (part.slice(0, at).trim() === COOKIE) return part.slice(at + 1).trim();
  }
  return '';
}
function signedIn(req, res, next) {
  const token = readCookie(req), session = token && q.session.get(sha(token), Date.now());
  if (!session) return fail(res, 401, 'signed-out', 'Please sign in again.');
  if (session.expires - Date.now() < LASTS - DAY) { // in use: stays open
    q.extend.run(Date.now() + LASTS, session.token);
    res.cookie(COOKIE, token, cookieOptions(req));
  }
  req.user = { id: session.id, email: session.email };
  next();
}

// ── Checks ──
const fail = (res, status, error, message) => res.status(status).json({ error, message });
const EMAIL = /^[^\s@<>"(),:;\\[\]]{1,64}@[^\s@<>"(),:;\\[\]]+\.[^\s@<>"(),:;.\\[\]]{2,}$/;
const EASY = new Set(['password', 'password1', '12345678', '123456789', '1234567890', 'qwertyuiop', 'qwerty123', 'iloveyou', '11111111', '00000000', 'rescramble']);
function passwordProblem(password, email) {
  if (typeof password !== 'string' || password.length < 8) return 'Use at least 8 characters for your password.';
  if (password.length > 128) return 'That password is too long.';
  const plain = password.toLowerCase(), address = email.toLowerCase();
  if (EASY.has(plain) || plain === address || plain === address.split('@')[0]) return 'That password is too easy to guess.';
  return null;
}
const text = (v) => (typeof v === 'string' ? v : '');

// Slows down guessing, per network address and per account, without letting a stranger lock an account for its owner
// Every try counts from the moment it arrives, so sending many at once gains nothing.
const SPAN = 15 * MIN;
function tooMany(req, key) {
  const ip = from(req), mine = `an:${ip}|${key}`, all = `n:${key}`;
  // An account under attack from many places gets stricter with each of them, but never closes
  if (over(`a:${ip}`, 40, SPAN) || over(mine, over(all, 200, SPAN) ? 3 : 8, SPAN)) return true;
  for (const k of [`a:${ip}`, mine, all]) hit(k, SPAN);
  return false;
}
const forgive = (req, key) => counts.delete(`an:${from(req)}|${key}`); // that was the owner

// Checking a password is slow on purpose. Nobody gets more than two of the places in the queue.
const busy = new Map();
const oneByOne = (fn) => async (req, res) => {
  const ip = from(req), n = busy.get(ip) || 0;
  if (n >= 2) return fail(res, 429, 'slow-down', 'One at a time, please.');
  busy.set(ip, n + 1);
  try { await fn(req, res); } finally { if (busy.get(ip) > 1) busy.set(ip, busy.get(ip) - 1); else busy.delete(ip); }
};
const TAKEN = 'There is already an account with that address.';
const TOO_MANY = 'Too many tries. Wait a few minutes.';

// What a save may contain. The game runs on the player's machine, so this keeps out nonsense, not cheats.
const LIMITS = { highScore: 9_999_999, maxDifficulty: 500, totalKills: 1e9, bestTime: 1e9, salvage: 1e7, wins: 1e6, bestLandscape: 1000 };
const MAX_RUN = 30_000;
function cleanSave(data) {
  try { return checkedSave(data); } catch (e) { return null; } // nested too deep to write down
}
function checkedSave(data) {
  if (!data || typeof data !== 'object' || !data.progress || typeof data.progress !== 'object') return null;
  const p = data.progress, progress = {};
  for (const key in LIMITS) {
    if (!Number.isFinite(p[key]) || p[key] < 0) return null;
    progress[key] = Math.min(LIMITS[key], Math.floor(p[key]));
  }
  if (!Array.isArray(p.skills) || p.skills.length > 200 || !p.skills.every(s => typeof s === 'string' && /^[A-Za-z0-9]{1,32}$/.test(s))) return null;
  if (!Array.isArray(p.unlockedShips) || p.unlockedShips.length > 50 || !p.unlockedShips.every(n => Number.isInteger(n) && n >= 0 && n < 50)) return null;
  progress.skills = [...new Set(p.skills)];
  progress.unlockedShips = [...new Set(p.unlockedShips)];
  const run = data.run === undefined ? null : data.run;
  if (run !== null && (typeof run !== 'object' || Array.isArray(run) || JSON.stringify(run).length > MAX_RUN)) return null;
  return { progress, run };
}

// ── Routes ──
module.exports = function accounts(checkOrigin) {
  const api = express.Router();
  const small = express.json({ limit: '2kb' }), large = express.json({ limit: '48kb' });
  api.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  // Errors from async handlers end up in one place
  const go = (fn) => (req, res, next) => fn(req, res).catch(next);

  api.post('/auth/signup', checkOrigin, small, go(oneByOne(async (req, res) => {
    const email = text(req.body.email).trim(), password = req.body.password;
    if (email.length > 254 || !EMAIL.test(email)) return fail(res, 400, 'email', 'That does not look like an email address.');
    const problem = passwordProblem(password, email);
    if (problem) return fail(res, 400, 'password', problem);
    // Asking whether an address is known counts too, or this would be a way to try out lists of them
    if (over(`s:${from(req)}`, 15, HOUR)) return fail(res, 429, 'slow-down', TOO_MANY);
    hit(`s:${from(req)}`, HOUR);
    if (q.userByEmail.get(email.toLowerCase())) return fail(res, 409, 'taken', TAKEN);
    const id = crypto.randomBytes(9).toString('base64url'), code = newCode(), hash = await hashPassword(password);
    try { q.addUser.run(id, email, email.toLowerCase(), hash, codeHash(code), Date.now()); } catch (err) {
      if (String(err.code).startsWith('SQLITE_CONSTRAINT')) return fail(res, 409, 'taken', TAKEN);
      throw err;
    }
    openSession(req, res, id);
    res.status(201).json({ user: { id, email }, code });
  })));

  api.post('/auth/login', checkOrigin, small, go(oneByOne(async (req, res) => {
    const key = text(req.body.email).trim().toLowerCase().slice(0, 254), password = text(req.body.password);
    if (tooMany(req, key)) return fail(res, 429, 'slow-down', TOO_MANY);
    const user = await checkPassword(q.userByEmail.get(key), password);
    if (!user) return fail(res, 401, 'wrong', 'Wrong email address or password.');
    forgive(req, key);
    openSession(req, res, user.id);
    res.json({ user: { id: user.id, email: user.email } });
  })));

  // Lost password: the code buys a new one, and a new code. Every device has to sign in again.
  // The code is far too long to guess, so only the caller is limited, never the account: this has to
  // work for the owner whatever others are trying.
  api.post('/auth/recover', checkOrigin, small, go(oneByOne(async (req, res) => {
    const key = text(req.body.email).trim().toLowerCase().slice(0, 254), password = req.body.password;
    if (over(`r:${from(req)}`, 20, SPAN)) return fail(res, 429, 'slow-down', TOO_MANY);
    hit(`r:${from(req)}`, SPAN);
    const user = q.userByEmail.get(key), given = Buffer.from(codeHash(text(req.body.code).slice(0, 60)));
    const right = crypto.timingSafeEqual(given, Buffer.from(user ? user.recovery : sha('nobody')));
    if (!user || !right) return fail(res, 401, 'wrong', 'That address and code do not belong together.');
    const problem = passwordProblem(password, user.email);
    if (problem) return fail(res, 400, 'password', problem);
    const code = newCode(), hash = await hashPassword(password);
    // The code may have been used while the password was being hashed
    if (q.userById.get(user.id)?.recovery !== user.recovery) return fail(res, 401, 'wrong', 'That code has been used.');
    q.setSecrets.run(hash, codeHash(code), user.id);
    q.dropSessions.run(user.id);
    openSession(req, res, user.id);
    forgive(req, key);
    res.json({ user: { id: user.id, email: user.email }, code });
  })));

  api.post('/auth/logout', checkOrigin, (req, res) => {
    const token = readCookie(req);
    if (token) q.dropSession.run(sha(token));
    res.clearCookie(COOKIE, { path: '/api' });
    res.json({});
  });

  // Both need the password again: a phone left on a table should not be enough
  const confirmed = (fn) => go(oneByOne(async (req, res) => {
    const key = req.user.email.toLowerCase();
    if (tooMany(req, key)) return fail(res, 429, 'slow-down', TOO_MANY);
    if (!await checkPassword(q.userById.get(req.user.id), text(req.body.password))) return fail(res, 403, 'wrong', 'Wrong password.');
    forgive(req, key);
    fn(req, res);
  }));
  api.post('/auth/code', checkOrigin, signedIn, small, confirmed((req, res) => {
    const code = newCode();
    q.setRecovery.run(codeHash(code), req.user.id);
    res.json({ code });
  }));
  api.post('/auth/delete', checkOrigin, signedIn, small, confirmed((req, res) => {
    q.dropUser.run(req.user.id); // sessions and save go with it
    res.clearCookie(COOKIE, { path: '/api' });
    res.json({});
  }));

  // ── The save ──
  // rev counts writes. A client may only replace the version it has seen; otherwise it gets the
  // current one back, merges, and tries again. id names one write of one device, so sending it
  // twice is harmless, however much other devices have written in between.
  const current = (row) => (row ? { rev: row.rev, data: JSON.parse(row.data) } : { rev: 0, data: null });

  api.get('/save', signedIn, (req, res) => res.json({ user: req.user, ...current(q.save.get(req.user.id)) }));

  api.put('/save', checkOrigin, signedIn, large, (req, res) => {
    if (over(`w:${req.user.id}`, 90, MIN)) return fail(res, 429, 'slow-down', TOO_MANY);
    hit(`w:${req.user.id}`, MIN);
    const { rev, id, device } = req.body, data = cleanSave(req.body.data), isId = (v) => typeof v === 'string' && /^[a-z0-9]{8,40}$/.test(v);
    if (!data || !Number.isInteger(rev) || !isId(id) || !isId(device)) return fail(res, 400, 'bad-save', 'That save is damaged.');
    const row = q.save.get(req.user.id), writes = (row ? JSON.parse(row.writes) : []).filter(([d, last]) => d !== device || last === id);
    if (writes.some(([d]) => d === device)) return res.json({ ...current(row), repeated: true });
    if (rev !== (row ? row.rev : 0)) return res.status(409).json({ error: 'behind', ...current(row) });
    q.putSave.run(req.user.id, rev + 1, JSON.stringify(data), JSON.stringify([...writes, [device, id]].slice(-60)), Date.now());
    res.json({ rev: rev + 1 });
  });

  api.use((err, req, res, next) => {
    if (err.status && err.status < 500) return fail(res, err.status, 'bad-request', 'That did not make sense.');
    if (err.status === 503) return fail(res, 503, 'busy', 'The server is busy. Try again in a moment.');
    console.error(err);
    fail(res, 500, 'broken', 'Something went wrong on the server.');
  });
  return api;
};
