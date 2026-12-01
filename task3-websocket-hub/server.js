const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const Redis = require('ioredis');
const { createAdapter } = require('@socket.io/redis-adapter');
const { logTx } = require('./logger');

const REDIS_URL = process.env.REDIS_URL || 'redis://127.0.0.1:6379';
const HISTORY_LIMIT = 50;

const redis = new Redis(REDIS_URL);          // cache for presence + history
const pub = new Redis(REDIS_URL);            // adapter pub/sub => horizontal scaling
const sub = pub.duplicate();

const app = express();
app.get('/health', (_req, res) => res.json({ status: 'ok' }));
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: process.env.CORS_ORIGIN || '*' },
  adapter: createAdapter(pub, sub),
  pingInterval: 20000, pingTimeout: 20000,
});

const roomUsersKey = (room) => `room:${room}:users`;      // Redis SET of usernames
const roomHistKey  = (room) => `room:${room}:history`;    // Redis LIST of messages
const sockKey      = (id) => `socket:${id}`;              // Redis HASH: username

const validRoom = (r) => typeof r === 'string' && /^[\w-]{1,32}$/.test(r);
const validText = (t) => typeof t === 'string' && t.trim().length > 0 && t.length <= 1000;

async function leaveRoom(socket, room) {
  const { username } = await redis.hgetall(sockKey(socket.id));
  socket.leave(room);
  if (username) await redis.srem(roomUsersKey(room), username);
  io.to(room).emit('presence', {
    room, users: await redis.smembers(roomUsersKey(room)),
  });
  logTx('leave', { socketId: socket.id, username, room });
}

io.on('connection', (socket) => {
  logTx('connect', { socketId: socket.id });

  // JOIN a channel
  socket.on('join', async ({ username, room } = {}, ack) => {
    if (!validRoom(room) || typeof username !== 'string' || !username.trim())
      return ack?.({ ok: false, error: 'Invalid username or room' });

    await redis.hset(sockKey(socket.id), { username });
    await redis.sadd(roomUsersKey(room), username);
    socket.join(room);

    const history = (await redis.lrange(roomHistKey(room), 0, HISTORY_LIMIT - 1))
      .map(JSON.parse).reverse();
    ack?.({ ok: true, history });

    io.to(room).emit('presence', { room, users: await redis.smembers(roomUsersKey(room)) });
    socket.to(room).emit('system', { room, text: `${username} joined` });
    logTx('join', { socketId: socket.id, username, room });
  });

  // MESSAGE in a channel (full duplex: server pushes to all room members)
  socket.on('message', async ({ room, text } = {}, ack) => {
    const { username } = await redis.hgetall(sockKey(socket.id));
    if (!username || !socket.rooms.has(room) || !validText(text))
      return ack?.({ ok: false, error: 'Not allowed or invalid message' });

    const msg = { room, username, text: text.trim(), ts: new Date().toISOString() };
    await redis.lpush(roomHistKey(room), JSON.stringify(msg));
    await redis.ltrim(roomHistKey(room), 0, HISTORY_LIMIT - 1);
    io.to(room).emit('message', msg);
    ack?.({ ok: true });
    logTx('message', { socketId: socket.id, username, room, length: msg.text.length });
  });

  socket.on('leave', ({ room } = {}) => validRoom(room) && leaveRoom(socket, room));

  

    socket.on('disconnecting', async () => {
    try {
      for (const room of socket.rooms) if (room !== socket.id) await leaveRoom(socket, room);
    } catch (e) { /* Redis may already be closing on shutdown */ }
  });

  socket.on('disconnect', async (reason) => {
    try { await redis.del(sockKey(socket.id)); } catch (e) { /* ignore on shutdown */ }
    logTx('disconnect', { socketId: socket.id, reason });
  });
});

if (require.main === module) {
  const port = process.env.PORT || 4000;
  server.listen(port, () => console.log(`WS hub on :${port}`));
}
module.exports = { server, io, redis, pub, sub };