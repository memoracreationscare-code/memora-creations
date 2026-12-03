'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');

const lock = require('../backend/utils/loginLock');

test('account locks after too many failures, from any IP, then expires', () => {
  lock.reset();
  const t0 = 1_000_000;

  for (let i = 0; i < 4; i++) lock.recordFailure('admin', 'Owner@x.in', t0);
  assert.strictEqual(lock.lockedMinutes('admin', 'owner@x.in', 5, t0), 0);
  lock.recordFailure('admin', 'owner@x.in', t0);
  assert.ok(lock.lockedMinutes('admin', 'OWNER@x.in', 5, t0 + 1000) >= 1);
  assert.strictEqual(lock.lockedMinutes('user', 'owner@x.in', 5, t0), 0); // separate namespaces
  assert.strictEqual(lock.lockedMinutes('admin', 'owner@x.in', 5, t0 + lock.WINDOW_MS + 1), 0);
});

test('a good login clears the count', () => {
  lock.reset();
  for (let i = 0; i < 7; i++) lock.recordFailure('user', '9876543210');
  lock.clear('user', '9876543210');
  assert.strictEqual(lock.lockedMinutes('user', '9876543210', 8), 0);
});

test('login handlers use the lock (customer 8, admin 5) and answer 429', () => {
  const c = fs.readFileSync('backend/controllers/authController.js', 'utf8');
  const a = fs.readFileSync('backend/controllers/adminController.js', 'utf8');

  assert.match(c, /lockedMinutes\('user', mobile, 8\)/);
  assert.match(c, /recordFailure\('user', mobile\)/);
  assert.match(a, /lockedMinutes\('admin', email, 5\)/);
  assert.match(a, /ADMIN_OTP_FAILED[\s\S]{0,80}recordFailure\('admin', email\)/);
  assert.match(a, /error\(\s*429/);
});

test('order spam guards: COD rate limit and unpaid online order cap', () => {
  const s = fs.readFileSync('backend/server.js', 'utf8');
  const c = fs.readFileSync('backend/controllers/cashfreeController.js', 'utf8');

  assert.match(s, /app\.use\('\/api\/orders\/cod', rateLimit\(/);
  assert.match(c, /paymentStatus: 'PENDING'[\s\S]{0,80}orderStatus: \{ \$ne: 'Cancelled' \}/);
  assert.match(c, /openUnpaid >= 5/);
});
