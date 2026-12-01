process.env.JWT_SECRET = 'unit-test-secret-at-least-16-chars';
const jwt = require('jsonwebtoken');
const { signToken, authenticate, authorize } = require('../shared/auth');

const mkRes = () => {
  const r = { code: null, body: null };
  r.status = (c) => { r.code = c; return r; };
  r.json = (b) => { r.body = b; return r; };
  return r;
};
const run = (mw, req) => { const res = mkRes(); let next = false; mw(req, res, () => (next = true)); return { res, next }; };

test('authenticate: missing token -> 401', () => {
  expect(run(authenticate, { headers: {} }).res.code).toBe(401);
});
test('authenticate: tampered token -> 401', () => {
  const t = signToken({ id: 1, role: 'user' }) + 'x';
  expect(run(authenticate, { headers: { authorization: `Bearer ${t}` } }).res.code).toBe(401);
});
test('authenticate: token signed with wrong secret -> 401', () => {
  const t = jwt.sign({ sub: 1, role: 'admin' }, 'some-other-secret-value');
  expect(run(authenticate, { headers: { authorization: `Bearer ${t}` } }).res.code).toBe(401);
});
test('authenticate: expired token -> 401', () => {
  const t = jwt.sign({ sub: 1, role: 'user' }, process.env.JWT_SECRET, { expiresIn: -10 });
  expect(run(authenticate, { headers: { authorization: `Bearer ${t}` } }).res.code).toBe(401);
});
test('authenticate: valid token populates req.user', () => {
  const req = { headers: { authorization: `Bearer ${signToken({ id: 7, role: 'manager' })}` } };
  expect(run(authenticate, req).next).toBe(true);
  expect(req.user).toMatchObject({ sub: 7, role: 'manager' });
});
test('authorize: user blocked from manager tier (403)', () => {
  expect(run(authorize('manager'), { user: { role: 'user' } }).res.code).toBe(403);
});
test('authorize: manager allowed at manager tier, blocked at admin tier', () => {
  expect(run(authorize('manager'), { user: { role: 'manager' } }).next).toBe(true);
  expect(run(authorize('admin'), { user: { role: 'manager' } }).res.code).toBe(403);
});
test('authorize: admin allowed everywhere', () => {
  ['user', 'manager', 'admin'].forEach((r) =>
    expect(run(authorize(r), { user: { role: 'admin' } }).next).toBe(true));
});
test('authorize: unknown role denied', () => {
  expect(run(authorize('user'), { user: { role: 'hacker' } }).res.code).toBe(403);
});