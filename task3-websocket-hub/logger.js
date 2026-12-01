const fs = require('fs');
const path = require('path');

const LOG_DIR = process.env.LOG_DIR || path.join(__dirname, 'logs');
fs.mkdirSync(LOG_DIR, { recursive: true });

// Append-only stream => persistent, non-blocking file store (JSON Lines)
const stream = fs.createWriteStream(path.join(LOG_DIR, 'transactions.log'), { flags: 'a' });

function logTx(event, data = {}) {
  stream.write(JSON.stringify({ ts: new Date().toISOString(), event, ...data }) + '\n');
}
module.exports = { logTx, close: () => stream.end() };