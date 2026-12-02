import test from 'node:test';
import assert from 'node:assert/strict';
import { parametersToJsonSchema, validateValue } from '../src/kernel/schema.js';

test('schema 支持 minimum / maximum / multipleOf / minLength', () => {
  const schema = parametersToJsonSchema({
    amount: { type: 'integer', required: true, minimum: 100, multipleOf: 100 },
    price: { type: 'number', minimum: 0, maximum: 1_000_000 },
    code: { type: 'string', minLength: 6, maxLength: 9 },
  });
  assert.deepEqual(validateValue(schema, { amount: 100, price: 10, code: '600000' }, ''), []);
  assert.ok(validateValue(schema, { amount: 99, price: 10, code: '600000' }, '').length > 0);
  assert.ok(validateValue(schema, { amount: 100, price: -1, code: '600000' }, '').length > 0);
  assert.ok(validateValue(schema, { amount: 100, price: 10, code: '600' }, '').length > 0);
});
