'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');

const { returnKind, refreshOne, syncReturnPickups } = require('../backend/services/returnPickupTracker');

test('return parcel groups', () => {
  assert.strictEqual(returnKind({}), 'ready');
  assert.strictEqual(returnKind({ status: 'Pickup Scheduled' }), 'ready');
  assert.strictEqual(returnKind({ status: 'In Transit' }), 'transit');
  assert.strictEqual(returnKind({ status: 'x', pickedUpAt: new Date() }), 'transit');
  assert.strictEqual(returnKind({ status: 'Out For Delivery' }), 'out');
  assert.strictEqual(returnKind({ status: 'Delivered' }), 'delivered');
  assert.strictEqual(returnKind({ arrivedAt: new Date() }), 'delivered');
  assert.strictEqual(returnKind({ status: 'Lost' }), 'problem');
});

test('refreshOne stores status, place, ETA, pickup and arrival', async () => {
  const updates = [];
  // The tracking controller needs mongoose/models, which this sandbox test replaces with stubs.
  const Module = require('node:module');
  const orig = Module._load;

  Module._load = function (request, ...rest) {
    if (request === 'mongoose') return { isValidObjectId: () => true };
    if (request === '../models') return { Order: {}, ShipmentTracking: {} };
    if (request === '../services/shiprocketService') return { configured: () => true, shiprocketRequest: async () => ({}) };
    return orig.call(this, request, ...rest);
  };

  let tracker;

  try {
    tracker = require('../backend/controllers/shipmentTrackingController');
  } finally {
    Module._load = orig;
  }

  const data = { tracking_data: { etd: '2026-12-03 18:00:00', shipment_track: [{ current_status: 'In Transit', edd: '' }],
    shipment_track_activities: [
      { date: '2026-11-30 12:00:00', activity: 'In Transit', location: 'Lucknow Hub' },
      { date: '2026-11-30 09:00:00', 'sr-status': 42, activity: 'PICKED UP', location: 'Kushinagar' }
    ] } };
  const order = { _id: 'o1', returnRequest: { pickup: { awb: 'AWB1234' } } };
  const set = await refreshOne(order, {
    sr: { shiprocketRequest: async url => { assert.match(url, /awb\/AWB1234$/); return data; } },
    tracker,
    models: { Order: { updateOne: async (f, u) => updates.push(u.$set) } }
  });

  assert.strictEqual(set['returnRequest.pickup.status'], 'In Transit');
  assert.strictEqual(set['returnRequest.pickup.lastLocation'], 'Lucknow Hub');
  assert.ok(set['returnRequest.pickup.eta'] instanceof Date);
  assert.ok(set['returnRequest.pickup.pickedUpAt'] instanceof Date);
  assert.strictEqual(set['returnRequest.pickup.arrivedAt'], undefined);
  assert.strictEqual(updates.length, 1);
});

test('refreshOne ignores a bad AWB; sync skips when Shiprocket is not set up', async () => {
  assert.strictEqual(await refreshOne({ returnRequest: { pickup: { awb: '../x' } } }, { sr: { shiprocketRequest: async () => { throw new Error('no'); } }, tracker: {}, models: { Order: {} } }), null);
  assert.deepStrictEqual(await syncReturnPickups({ deps: { sr: { configured: () => false }, models: { Order: {} } } }), { checked: 0, updated: 0, skipped: 'not configured' });
});

test('wiring: routes, 30 min sync, admin toggle', () => {
  assert.match(fs.readFileSync('backend/routes/adminRoutes.js', 'utf8'), /'\/return-pickups'/);
  assert.match(fs.readFileSync('backend/services/shipmentSync.js', 'utf8'), /returnPickupTracker/);
  assert.match(fs.readFileSync('admin/js/parcels.js', 'utf8'), /return-pickups/);
});
