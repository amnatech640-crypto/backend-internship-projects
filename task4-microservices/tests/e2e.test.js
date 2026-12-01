// Requires the stack: docker compose up -d --build
const AUTH = process.env.AUTH_URL || 'http://localhost:3001';
const ORDERS = process.env.ORDERS_URL || 'http://localhost:3002';
const ADMIN = { email: process.env.ADMIN_EMAIL || 'admin@example.com',
                password: process.env.ADMIN_PASSWORD || 'Admin#12345' };
jest.setTimeout(40000);

const call = async (base, method, path, body, token) => {
  const res = await fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }) },
    body: body ? JSON.stringify(body) : undefined });
  let json = null; try { json = await res.json(); } catch {}
  return { status: res.status, body: json };
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const email = `u${Date.now()}@example.com`;
const password = 'Passw0rd123';
let userToken, adminToken, orderId;

test('register: weak password rejected (400)', async () =>
  expect((await call(AUTH, 'POST', '/auth/register', { email, password: 'abc' })).status).toBe(400));

test('register: creates user with role "user" even if role is sent', async () => {
  const r = await call(AUTH, 'POST', '/auth/register', { email, password, role: 'admin' });
  expect(r.status).toBe(201);
  expect(r.body.role).toBe('user');
});

test('register: duplicate email -> 409', async () =>
  expect((await call(AUTH, 'POST', '/auth/register', { email, password })).status).toBe(409));

test('login: wrong password -> 401; correct -> token', async () => {
  expect((await call(AUTH, 'POST', '/auth/login', { email, password: 'wrong' })).status).toBe(401);
  const r = await call(AUTH, 'POST', '/auth/login', { email, password });
  expect(r.status).toBe(200);
  userToken = r.body.token;
  adminToken = (await call(AUTH, 'POST', '/auth/login', ADMIN)).body.token;
  expect(adminToken).toBeTruthy();
});

test('orders: no token -> 401, garbage token -> 401', async () => {
  expect((await call(ORDERS, 'POST', '/orders', { item: 'a', quantity: 1 })).status).toBe(401);
  expect((await call(ORDERS, 'POST', '/orders', { item: 'a', quantity: 1 }, 'bad.token.x')).status).toBe(401);
});

test('orders: invalid payload -> 400', async () =>
  expect((await call(ORDERS, 'POST', '/orders', { item: '', quantity: -5 }, userToken)).status).toBe(400));

test('orders: valid order is accepted (202) and queued', async () => {
  const r = await call(ORDERS, 'POST', '/orders', { item: 'Laptop', quantity: 2 }, userToken);
  expect(r.status).toBe(202);
  orderId = r.body.orderId;
});

test('worker processes queued order into Postgres (async)', async () => {
  let r;
  for (let i = 0; i < 20; i++) {
    r = await call(ORDERS, 'GET', `/orders/${orderId}`, null, userToken);
    if (r.status === 200) break;
    await sleep(500);
  }
  expect(r.status).toBe(200);
  expect(r.body).toMatchObject({ item: 'Laptop', quantity: 2, status: 'processed' });
});

test('RBAC: user cannot list all orders (403); admin can (200)', async () => {
  expect((await call(ORDERS, 'GET', '/orders', null, userToken)).status).toBe(403);
  expect((await call(ORDERS, 'GET', '/orders', null, adminToken)).status).toBe(200);
});

test('RBAC: user cannot delete (403); admin can (204)', async () => {
  expect((await call(ORDERS, 'DELETE', `/orders/${orderId}`, null, userToken)).status).toBe(403);
  expect((await call(ORDERS, 'DELETE', `/orders/${orderId}`, null, adminToken)).status).toBe(204);
});

test('RBAC: only admin can change roles', async () => {
  const me = await call(AUTH, 'GET', '/auth/me', null, userToken);
  expect((await call(AUTH, 'PATCH', `/auth/users/${me.body.id}/role`, { role: 'admin' }, userToken)).status).toBe(403);
  expect((await call(AUTH, 'PATCH', `/auth/users/${me.body.id}/role`, { role: 'manager' }, adminToken)).status).toBe(200);
});

test('burst: 50 concurrent orders all accepted, none lost', async () => {
  const login = await call(AUTH, 'POST', '/auth/login', { email, password });   // fresh token w/ new role
  const rs = await Promise.all(Array.from({ length: 50 }, (_, i) =>
    call(ORDERS, 'POST', '/orders', { item: `bulk-${i}`, quantity: 1 }, login.body.token)));
  expect(rs.every((r) => r.status === 202)).toBe(true);
  await sleep(6000);
  const all = await call(ORDERS, 'GET', '/orders/mine', null, login.body.token);
  expect(all.body.filter((o) => o.item.startsWith('bulk-')).length).toBe(50);
});