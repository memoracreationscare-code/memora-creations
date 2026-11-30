'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');

const { parcelKind } = require('../backend/utils/parcelStatus');
const read = f => fs.readFileSync(f, 'utf8');

test('parcel groups', () => {
  assert.strictEqual(parcelKind({ shipmentStatus: 'AWB Assigned' }), 'ready');
  assert.strictEqual(parcelKind({ shipmentStatus: 'Pickup Scheduled' }), 'ready');
  assert.strictEqual(parcelKind({ shipmentStatus: 'In Transit' }), 'transit');
  assert.strictEqual(parcelKind({ shipmentStatus: 'X', pickedUpAt: new Date() }), 'transit');
  assert.strictEqual(parcelKind({ shipmentStatus: 'Out For Delivery' }), 'out');
  assert.strictEqual(parcelKind({ shipmentStatus: 'Delivered' }), 'delivered');
  assert.strictEqual(parcelKind({ shipmentStatus: 'RTO Initiated' }), 'problem');
  assert.strictEqual(parcelKind({ shipmentStatus: 'Undelivered' }), 'problem');
  assert.strictEqual(parcelKind({ shipmentStatus: 'Lost' }), 'problem');
  assert.strictEqual(parcelKind({}), 'ready');
});

test('admin parcels: routes, page, nav, safe rendering', () => {
  const r = read('backend/routes/adminRoutes.js');
  assert.match(r, /'\/parcels'/);
  assert.match(r, /'\/parcels\/refresh'/);
  assert.match(read('backend/controllers/adminParcelsController.js'), /error\(422/);
  assert.match(read('admin/parcels.html'), /parcels\.js\?v=1/);
  assert.match(read('admin/orders.html'), /admin\/parcels\.html">Parcels/);
  assert.match(read('admin/dashboard.html'), /admin\/parcels\.html/);
  const js = read('admin/js/parcels.js');
  assert.match(js, /esc\(p\.awb\)/);
});
