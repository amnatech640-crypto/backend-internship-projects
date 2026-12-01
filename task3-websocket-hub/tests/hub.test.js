const { io: Client } = require('socket.io-client');
const { server, io, redis, pub, sub } = require('../server');
let port;
const connect = () => new Promise((res) => {
  const c = Client(`http://localhost:${port}`, { transports: ['websocket'] });
  c.on('connect', () => res(c));
});
const emitAck = (c, ev, payload) => new Promise((r) => c.emit(ev, payload, r));

beforeAll((done) => {
  server.listen(0, () => { port = server.address().port; done(); });
});
afterAll(async () => {
  io.close();
  await new Promise((r) => setTimeout(r, 500));   // let disconnect handlers finish
  await Promise.all([redis.quit(), pub.quit(), sub.quit()]);
});
test('user can join a room and receives history ack', async () => {
  const a = await connect();
  const r = await emitAck(a, 'join', { username: 'alice', room: 'r1' });
  expect(r.ok).toBe(true);
  a.close();
});

test('message is broadcast to all members of the same room only', async () => {
  const [a, b, c] = [await connect(), await connect(), await connect()];
  await emitAck(a, 'join', { username: 'alice', room: 'r2' });
  await emitAck(b, 'join', { username: 'bob', room: 'r2' });
  await emitAck(c, 'join', { username: 'carol', room: 'other' });

  const got = new Promise((res) => b.on('message', res));
  let leaked = false; c.on('message', () => (leaked = true));
  await emitAck(a, 'message', { room: 'r2', text: 'hi' });

  expect((await got).text).toBe('hi');
  await new Promise((r) => setTimeout(r, 100));
  expect(leaked).toBe(false);
  [a, b, c].forEach((s) => s.close());
});

test('invalid room / empty message rejected', async () => {
  const a = await connect();
  expect((await emitAck(a, 'join', { username: 'x', room: '../bad' })).ok).toBe(false);
  await emitAck(a, 'join', { username: 'x', room: 'r3' });
  expect((await emitAck(a, 'message', { room: 'r3', text: '   ' })).ok).toBe(false);
  a.close();
});

test('presence set in Redis tracks users and clears on leave', async () => {
  const a = await connect();
  await emitAck(a, 'join', { username: 'dave', room: 'r4' });
  expect(await redis.sismember('room:r4:users', 'dave')).toBe(1);
  a.emit('leave', { room: 'r4' });
  await new Promise((r) => setTimeout(r, 150));
  expect(await redis.sismember('room:r4:users', 'dave')).toBe(0);
  a.close();
});

test('history is persisted in Redis and replayed to late joiners', async () => {
  const a = await connect();
  await emitAck(a, 'join', { username: 'eve', room: 'r5' });
  await emitAck(a, 'message', { room: 'r5', text: 'first' });
  const b = await connect();
  const r = await emitAck(b, 'join', { username: 'frank', room: 'r5' });
  expect(r.history.map((m) => m.text)).toContain('first');
  [a, b].forEach((s) => s.close());
});