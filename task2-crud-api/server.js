const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const products = require('./routes/products');
const app = express();
app.use(helmet());
app.use(express.json({ limit: '10kb' }));
app.use(rateLimit({ windowMs: 60_000, max: 120 }));
app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.use('/api/products', products);
// 404 + centralised error handler
app.use((_req, res) => res.status(404).json({ error: 'Route not found' }));
app.use((err, _req, res, _next) => {
 if (err.type === 'entity.parse.failed')
 return res.status(400).json({ error: 'Malformed JSON' });
 console.error(err);
 res.status(500).json({ error: 'Internal server error' });
});
if (require.main === module) {
 const port = process.env.PORT || 3000;
 app.listen(port, () => console.log(`API listening on :${port}`));
}
module.exports = app;