const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { Pool } = require('pg');
const { signToken, authenticate, authorize } = require('../../shared/auth');

const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
const app = express();
app.use(express.json({ limit: '10kb' }));

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const strong = (p) => typeof p === 'string' && p.length >= 8 && /\d/.test(p) && /[A-Za-z]/.test(p);
const loginLimiter = rateLimit({ windowMs: 60_000, max: 10 });   // brute-force guard

app.get('/health', (_q, r) => r.json({ status: 'ok' }));

app.post('/auth/register', async (req, res) => {
  const { email, password } = req.body || {};
  if (!EMAIL.test(email || '') || !strong(password))
    return res.status(400).json({ error: 'Valid email and password (8+ chars, letters+digits) required' });
  try {
    const hash = await bcrypt.hash(password, 12);
    const { rows } = await db.query(
      "INSERT INTO users (email, password_hash, role) VALUES ($1,$2,'user') RETURNING id,email,role",
      [email.toLowerCase(), hash]);            // role is NEVER taken from the request
    res.status(201).json(rows[0]);
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'Email already registered' });
    console.error(e); res.status(500).json({ error: 'Internal error' });
  }
});

app.post('/auth/login', loginLimiter, async (req, res) => {
  const { email, password } = req.body || {};
  const { rows } = await db.query('SELECT * FROM users WHERE email=$1', [String(email || '').toLowerCase()]);
  const u = rows[0];
  // Same response for unknown user / wrong password (no user enumeration)
  if (!u || !(await bcrypt.compare(String(password || ''), u.password_hash)))
    return res.status(401).json({ error: 'Invalid credentials' });
  res.json({ token: signToken(u), role: u.role });
});

app.get('/auth/me', authenticate, async (req, res) => {
  const { rows } = await db.query('SELECT id,email,role FROM users WHERE id=$1', [req.user.sub]);
  rows[0] ? res.json(rows[0]) : res.status(404).json({ error: 'User not found' });
});

// Admin-only: promote / demote users
app.patch('/auth/users/:id/role', authenticate, authorize('admin'), async (req, res) => {
  const { role } = req.body || {};
  if (!['user', 'manager', 'admin'].includes(role)) return res.status(400).json({ error: 'Invalid role' });
  const { rows } = await db.query(
    'UPDATE users SET role=$1 WHERE id=$2 RETURNING id,email,role', [role, parseInt(req.params.id, 10)]);
  rows[0] ? res.json(rows[0]) : res.status(404).json({ error: 'User not found' });
});

async function seedAdmin() {
  const { ADMIN_EMAIL: e, ADMIN_PASSWORD: p } = process.env;
  if (!e || !p) return;
  await db.query(
    "INSERT INTO users (email,password_hash,role) VALUES ($1,$2,'admin') ON CONFLICT (email) DO NOTHING",
    [e.toLowerCase(), await bcrypt.hash(p, 12)]);
}

seedAdmin().then(() => app.listen(3001, () => console.log('auth-service :3001')));