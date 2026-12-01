const Joi = require('joi');
const createSchema = Joi.object({
 name: Joi.string().trim().min(2).max(100).required(),
 price: Joi.number().min(0).precision(2).required(),
 stock: Joi.number().integer().min(0).default(0),
});
const patchSchema = Joi.object({
 name: Joi.string().trim().min(2).max(100),
 price: Joi.number().min(0).precision(2),
 stock: Joi.number().integer().min(0),
}).min(1);
const idSchema = Joi.number().integer().positive().required();
// Body validation middleware factory
const validateBody = (schema) => (req, res, next) => {
 const { error, value } = schema.validate(req.body, {
 abortEarly: false, stripUnknown: true,
 });
 if (error) {
 return res.status(400).json({
 error: 'ValidationError',
 details: error.details.map((d) => d.message),
 });
 }
 req.body = value;
 next();
};
// Route param validation middleware
const validateId = (req, res, next) => {
 const { error, value } = idSchema.validate(req.params.id);
 if (error) return res.status(400).json({ error: 'Invalid id' });
 req.id = value;
 next();
};
module.exports = { createSchema, patchSchema, validateBody, validateId };
