const jwt = require('jsonwebtoken');

const SECRET = process.env.JWT_SECRET;
if (!SECRET || SECRET.length < 16) throw new Error('JWT_SECRET missing or too short');

const RANK = { user: 1, manager: 2, admin: 3 };

const signToken = (user) =>
  jwt.sign({ sub: user.id, role: user.role }, SECRET, { expiresIn: '1h', algorithm: 'HS256' });

// Authentication: who are you?
function authenticate(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Missing token' });
  try {
    req.user = jwt.verify(token, SECRET, { algorithms: ['HS256'] });
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

// Authorization (RBAC): are you allowed? Tiers are hierarchical.
const authorize = (minRole) => (req, res, next) =>
  (RANK[req.user?.role] || 0) >= RANK[minRole]
    ? next()
    : res.status(403).json({ error: 'Forbidden: insufficient role' });

module.exports = { signToken, authenticate, authorize, RANK };