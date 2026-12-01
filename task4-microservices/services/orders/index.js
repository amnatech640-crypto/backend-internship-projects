const crypto = require('crypto');
const express = require('express');
const { Pool } = require('pg');
const { authenticate, authorize } = require('../../shared/auth');
const { connect, QUEUE } = require('../../shared/rabbit');

const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
const app = express();
app.use(express.json({ limit: '10kb' }));

let channel;                                        // shared RabbitMQ channel
const UUID = /^[0-9a-f-]{36}$/i;

app.get('/health', (_q, r) => r.json({ status: channel ? 'ok' : 'starting' }));

// WRITE PATH: validate -> publish to broker -> 202 Accepted.
// The API never writes to the DB under load; workers drain the queue at their own pace.
app.post('/orders', authenticate, authorize('user'), (req, res) => {
  const { item, quantity } = req.body || {};
  if (typeof item !== 'string' || !item.trim() || item.length > 100 ||
      !Number.isInteger(quantity) || quantity < 1 || quantity > 1000)
    return res.status(400).json({ error: 'item (string) and quantity (1-1000 integer) required' });
  if (!channel) return res.status(503).json({ error: 'Broker unavailable, retry shortly' });

  const order = { id: crypto.randomUUID(), userId: req.user.sub, item: item.trim(),
                  quantity, createdAt: new Date().toISOString() };
  channel.sendToQueue(QUEUE, Buffer.from(JSON.stringify(order)),
    { persistent: true, messageId: order.id, contentType: 'application/json' });
  res.status(202).json({ orderId: order.id, status: 'queued' });
});

// READ PATH: served directly from Postgres
app.get('/orders/mine', authenticate, async (req, res) => {
  const { rows } = await db.query(
    'SELECT * FROM orders WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100', [req.user.sub]);
  res.json(rows);
});

app.get('/orders', authenticate, authorize('manager'), async (_req, res) => {
  const { rows } = await db.query('SELECT * FROM orders ORDER BY created_at DESC LIMIT 500');
  res.json(rows);
});

app.get('/orders/:id', authenticate, async (req, res) => {
  if (!UUID.test(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
  const { rows } = await db.query('SELECT * FROM orders WHERE id=$1', [req.params.id]);
  const o = rows[0];
  // Owners see their own orders; managers/admins see all. 404 hides existence from others.
  if (!o || (o.user_id !== req.user.sub && req.user.role === 'user'))
    return res.status(404).json({ error: 'Not found' });
  res.json(o);
});

app.delete('/orders/:id', authenticate, authorize('admin'), async (req, res) => {
  if (!UUID.test(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
  const r = await db.query('DELETE FROM orders WHERE id=$1', [req.params.id]);
  r.rowCount ? res.status(204).end() : res.status(404).json({ error: 'Not found' });
});

connect().then(({ ch }) => { channel = ch; })
  .then(() => app.listen(3002, () => console.log('order-service :3002')))
  .catch((e) => { console.error(e); process.exit(1); });