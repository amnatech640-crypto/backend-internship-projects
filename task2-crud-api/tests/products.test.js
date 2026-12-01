process.env.DB_FILE = ':memory:';
const request = require('supertest');
const app = require('../server');
describe('Products CRUD API', () => {
 let id;
 test('POST creates a product (201)', async () => {
 const res = await request(app).post('/api/products')
 .send({ name: 'Keyboard', price: 49.99, stock: 5 });
 expect(res.status).toBe(201);
 expect(res.body).toMatchObject({ name: 'Keyboard', price: 49.99, stock: 5 });
 id = res.body.id;
 });
 test('POST rejects invalid body (400)', async () => {
 const res = await request(app).post('/api/products')
 .send({ name: 'x', price: -1 });
 expect(res.status).toBe(400);
 expect(res.body.details.length).toBeGreaterThan(0);
 });
 test('GET list is paginated (200)', async () => {
 const res = await request(app).get('/api/products?limit=5');

 expect(res.status).toBe(200);
 expect(res.body.total).toBeGreaterThanOrEqual(1);
 });
 test('GET by id (200) and missing id (404)', async () => {
 expect((await request(app).get(`/api/products/${id}`)).status).toBe(200);
 expect((await request(app).get('/api/products/9999')).status).toBe(404);
 });
 test('GET with non-numeric id is rejected (400)', async () => {
 expect((await request(app).get('/api/products/abc')).status).toBe(400);
 });
 test('SQL injection attempt in id is rejected', async () => {
 const res = await request(app).get('/api/products/1%20OR%201=1');
 expect(res.status).toBe(400);
 });
 test('PATCH updates only supplied fields (200)', async () => {
 const res = await request(app).patch(`/api/products/${id}`).send({ stock: 9 });
 expect(res.status).toBe(200);
 expect(res.body).toMatchObject({ name: 'Keyboard', stock: 9 });
 });
 test('PATCH with empty body is rejected (400)', async () => {
 expect((await request(app).patch(`/api/products/${id}`).send({})).status).toBe(400);
 });
 test('DELETE removes product (204) then 404', async () => {
 expect((await request(app).delete(`/api/products/${id}`)).status).toBe(204);
 expect((await request(app).delete(`/api/products/${id}`)).status).toBe(404);
 });
});
