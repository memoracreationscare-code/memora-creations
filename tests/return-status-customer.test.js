'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');

const read = f => fs.readFileSync(f, 'utf8');

test('customer order APIs hide internal pickup details', () => {
  const c = read('backend/controllers/orderController.js');
  assert.match(c, /function publicReturnPickup/);
  assert.match(c, /publicReturnPickup\(order\);\s*\}\);/);
  assert.match(c, /bookedAt: pk\.bookedAt, awb: pk\.awb \|\| '', courier: pk\.courier \|\| '', status: pk\.status/);
  assert.ok(!/shiprocketOrderId/.test(c.slice(c.indexOf('function publicReturnPickup'), c.indexOf('function publicReturnPickup') + 500)));
});

test('orders page shows a return status timeline with tracking, escaped', () => {
  const o = read('frontend/js/orders.js');
  assert.match(o, /function returnTimeline/);
  assert.match(o, /Courier pickup book hua/);
  assert.match(o, /shiprocket\.co\/tracking\/\$\{encodeURIComponent\(awb\)\}/);
  assert.ok(!/\$\{pickup\.(awb|courier)\}/.test(o));
});
