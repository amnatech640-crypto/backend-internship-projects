const { Pool } = require('pg');
const { connect, QUEUE } = require('../../shared/rabbit');

const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });

(async () => {
  const { conn, ch } = await connect();
  ch.prefetch(10);                                  // back-pressure: max 10 un-acked msgs
  console.log('worker consuming', QUEUE);

  await ch.consume(QUEUE, async (msg) => {
    if (!msg) return;
    try {
      const o = JSON.parse(msg.content.toString());
      // Idempotent insert: redelivered messages cannot create duplicates
      await db.query(
        `INSERT INTO orders (id,user_id,item,quantity,status,created_at)
         VALUES ($1,$2,$3,$4,'processed',$5) ON CONFLICT (id) DO NOTHING`,
        [o.id, o.userId, o.item, o.quantity, o.createdAt]);
      ch.ack(msg);                                  // ack only AFTER durable write
    } catch (e) {
      console.error('failed:', e.message);
      ch.nack(msg, false, false);                   // -> dead-letter queue "orders.dead"
    }
  });

  const stop = async () => { await ch.close(); await conn.close(); await db.end(); process.exit(0); };
  process.on('SIGTERM', stop); process.on('SIGINT', stop);   // graceful shutdown
})();