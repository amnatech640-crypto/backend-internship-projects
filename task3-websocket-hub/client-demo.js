// Usage: node client-demo.js alice general
const { io } = require('socket.io-client');
const [username = 'alice', room = 'general'] = process.argv.slice(2);
const s = io('http://localhost:4000');

s.on('connect', () =>
  s.emit('join', { username, room }, (r) => {
    console.log('joined', r.ok, 'history:', r.history?.length);
    s.emit('message', { room, text: `hello from ${username}` });
  }));
s.on('message', (m) => console.log(`[${m.room}] ${m.username}: ${m.text}`));
s.on('presence', (p) => console.log('online:', p.users.join(', ')));