'use strict';

function requiredId(value, label = 'id') {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw Object.assign(new Error(`${label} must be a positive integer`), { status: 400 });
  return n;
}
function requiredAmount(value, label = 'amount') {
  // console.log("ReceivdAmount-"+value)
  const n = Number(value);
  // console.log("ReceivdAmount-"+n)
  if (!Number.isFinite(n) || n < 0) throw Object.assign(new Error(`${label} must be a non-negative number`), { status: 400 });
  return Number(n.toFixed(2));
}
function requiredText(value, label, max = 500) {
  if (typeof value !== 'string' || !value.trim()) throw Object.assign(new Error(`${label} is required`), { status: 400 });
  if (value.trim().length > max) throw Object.assign(new Error(`${label} exceeds ${max} characters`), { status: 400 });
  return value.trim();
}
function optionalText(value, max = 500) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || value.trim().length > max) throw Object.assign(new Error(`Text exceeds ${max} characters`), { status: 400 });
  return value.trim();
}
module.exports = { requiredId, requiredAmount, requiredText, optionalText };
