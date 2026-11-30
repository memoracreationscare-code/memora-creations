'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');

const { buildReturnPayload } = require('../backend/services/shiprocketService');
const read = f => fs.readFileSync(f, 'utf8');

test('reverse pickup payload: customer is pickup, shop is destination, prepaid', () => {
  const order = {
    orderId: 'MC100',
    shippingAddress: { fullName: 'Asha', addressLine: '12 Main Rd', city: 'Kushinagar', state: 'UP', pinCode: '274305', mobile: '9876543210' },
    customer: { fullName: 'Asha', email: 'a@x.in' },
    items: [{ name: 'Lamp', productId: 'p1', quantity: 2, unitPrice: 500 }]
  };
  const shop = { name: 'Memora', address: 'Shop Rd', city: 'Kotwa', state: 'UP', pin_code: '274305', phone: '8874050204', email: 'care@x.in' };
  const p = buildReturnPayload(order, shop, { weight: 1 }, new Date('2026-11-30T10:00:00'));

  assert.strictEqual(p.order_id, 'RET-MC100');
  assert.strictEqual(p.pickup_customer_name, 'Asha');
  assert.strictEqual(p.pickup_pincode, '274305');
  assert.strictEqual(p.shipping_customer_name, 'Memora');
  assert.strictEqual(p.payment_method, 'Prepaid');
  assert.strictEqual(p.sub_total, 1000);
  assert.strictEqual(p.weight, 1);
  assert.strictEqual(p.length, 15);
});

test('pickup booking: owner-only route, approved only, once only, user-visible errors are 422', () => {
  const c = read('backend/controllers/returnRequestController.js');
  assert.match(c, /'returnRequest\.status': 'APPROVED'/);
  assert.match(c, /'returnRequest\.pickup\.bookedAt': \{ \$exists: false \}/);
  assert.match(c, /error\(422, 'Pickup book nahi hua/);
  assert.match(read('backend/routes/adminRoutes.js'), /'\/return-requests\/:id\/pickup'/);
  // staff may not book pickups (it costs money)
  assert.ok(!/return-requests\\\/\[a-f0-9\]\{24\}\\\/pickup/.test(read('backend/middleware/staffGuard.js')));
});

test('admin page has the pickup button and refund warning', () => {
  const a = read('admin/js/return-requests.js');
  assert.match(a, /data-pickup/);
  assert.match(a, /Refund tabhi karein jab saman wapas aa jaye/);
});
