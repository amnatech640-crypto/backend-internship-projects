const amqp = require('amqplib');

const QUEUE = 'orders';
const DLQ = 'orders.dead';

// Retry loop: broker may still be booting when the container starts
async function connect(url = process.env.RABBITMQ_URL, tries = 20) {
  for (let i = 1; i <= tries; i++) {
    try {
      const conn = await amqp.connect(url);
      const ch = await conn.createChannel();
      await ch.assertQueue(DLQ, { durable: true });
      await ch.assertQueue(QUEUE, {
        durable: true,
        arguments: { 'x-dead-letter-exchange': '', 'x-dead-letter-routing-key': DLQ },
      });
      return { conn, ch };
    } catch {
      console.log(`RabbitMQ not ready (${i}/${tries})`);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
  throw new Error('RabbitMQ unreachable');
}
module.exports = { connect, QUEUE, DLQ };