'use strict';

function requiredId(value, label = 'id') {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw Object.assign(new Error(`${label} must be a positive integer`), { status: 400 });
  return n;
} 
module.exports = { requiredId};
