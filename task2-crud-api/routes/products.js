
const router = require('express').Router();
const db = require('../db');
const { createSchema, patchSchema, validateBody, validateId } =
 require('../middleware/validate');
// Prepared statements: parameterised => immune to SQL injection
const q = {
 list: db.prepare('SELECT * FROM products ORDER BY id LIMIT ? OFFSET ?'),
 count: db.prepare('SELECT COUNT(*) AS total FROM products'),
 get: db.prepare('SELECT * FROM products WHERE id = ?'),
 insert: db.prepare('INSERT INTO products (name, price, stock) VALUES (?, ?, ?)'),
 del: db.prepare('DELETE FROM products WHERE id = ?'),
};
// CREATE
router.post('/', validateBody(createSchema), (req, res) => {
 const { name, price, stock } = req.body;
 const info = q.insert.run(name, price, stock);
 res.status(201).json(q.get.get(info.lastInsertRowid));
});


router.get('/', (req, res) => {
 const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 100);
 const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
 const rows = q.list.all(limit, (page - 1) * limit);
 res.json({ page, limit, total: q.count.get().total, data: rows });
});
// READ (single)
router.get('/:id', validateId, (req, res) => {
 const row = q.get.get(req.id);
 if (!row) return res.status(404).json({ error: 'Not found' });
 res.json(row);
});
// UPDATE (partial) - dynamic SET built only from whitelisted keys
router.patch('/:id', validateId, validateBody(patchSchema), (req, res) => {
 if (!q.get.get(req.id)) return res.status(404).json({ error: 'Not found' });
 const fields = Object.keys(req.body); // already whitelisted by Joi
 const setSql = fields.map((f) => `${f} = ?`).join(', ');
 db.prepare(`UPDATE products SET ${setSql}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`)
 .run(...fields.map((f) => req.body[f]), req.id);
 res.json(q.get.get(req.id));
});
// DELETE
router.delete('/:id', validateId, (req, res) => {
 const info = q.del.run(req.id);
 if (!info.changes) return res.status(404).json({ error: 'Not found' });
 res.status(204).end();
});
module.exports = router;
