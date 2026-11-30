'use strict';

/*
  Admin -> Parcels: every parcel the shop has sent, with its courier status.
    GET  /api/admin/parcels          list (newest first, last 300)
    POST /api/admin/parcels/refresh  ask Shiprocket for fresh status (up to 30 parcels)
  Read-only apart from the refresh, which only updates tracking info and moves
  orders forward exactly like the 30-minute automatic sync.
*/

const { Order, ShipmentTracking } = require('../models');
const { asyncHandler, error, ok } = require('../utils/http');
const { parcelKind, LABEL } = require('../utils/parcelStatus');

const listParcels = asyncHandler(async (_req, res) => {
  const rows = await ShipmentTracking.find({ awbCode: { $nin: ['', null] } })
    .sort({ updatedAt: -1 })
    .limit(300)
    .populate({ path: 'order', select: 'orderId orderStatus paymentMethod grandTotal shippingAddress createdAt', model: Order })
    .lean();

  const parcels = rows.filter(r => r.order).map(r => {
    const kind = parcelKind(r);
    const a = r.order.shippingAddress || {};

    return {
      id: String(r._id),
      orderId: r.order.orderId || '',
      orderStatus: r.order.orderStatus || '',
      fullName: a.fullName || '',
      mobile: a.mobile || '',
      city: [a.city, a.pinCode].filter(Boolean).join(' - '),
      amount: Number(r.order.grandTotal || 0),
      paymentMethod: r.order.paymentMethod || '',
      courier: r.courierName || '',
      awb: r.awbCode || '',
      trackingUrl: /^https:\/\//.test(r.trackingUrl || '') ? r.trackingUrl : '',
      status: r.shipmentStatus || '',
      kind,
      kindLabel: LABEL[kind],
      pickedUpAt: r.pickedUpAt || null,
      deliveredAt: r.deliveredAt || null,
      eta: r.estimatedDeliveryDate || null,
      lastTrackedAt: r.lastTrackedAt || null
    };
  });

  const counts = { all: parcels.length, ready: 0, transit: 0, out: 0, delivered: 0, problem: 0 };

  parcels.forEach(p => { counts[p.kind] += 1; });

  return ok(res, { parcels, counts });
});

const refreshParcels = asyncHandler(async (_req, res) => {
  const { configured } = require('../services/shiprocketService');

  if (!configured()) throw error(422, 'Shiprocket abhi connect nahi hai. Admin -> Keys & Connections me check karein.');

  try {
    const { syncShipments } = require('../services/shipmentSync');
    const { refreshShipmentTracking } = require('./shipmentTrackingController');
    const result = await syncShipments({ refresh: refreshShipmentTracking, limit: 30 });

    return ok(res, { checked: result.checked || 0, updated: result.updated || 0 });
  } catch (err) {
    throw error(422, 'Status abhi refresh nahi ho paya: ' + String(err.message || 'Shiprocket error').slice(0, 140));
  }
});

/* Parcels coming BACK from customers (booked from Admin -> Return requests). */
const listReturnPickups = asyncHandler(async (_req, res) => {
  const { returnKind, RETURN_KIND_LABEL } = require('../services/returnPickupTracker');
  const orders = await Order.find({ 'returnRequest.pickup.bookedAt': { $exists: true } })
    .sort({ 'returnRequest.pickup.bookedAt': -1 })
    .limit(300)
    .lean();

  const parcels = orders.map(o => {
    const r = o.returnRequest || {};
    const pk = r.pickup || {};
    const a = o.shippingAddress || {};
    const kind = r.status === 'COMPLETED' && returnKind(pk) === 'ready' ? 'delivered' : returnKind(pk);

    return {
      id: String(o._id),
      orderId: o.orderId || '',
      requestType: r.type || '',
      requestStatus: r.status || '',
      reason: r.reason || '',
      fullName: a.fullName || '',
      mobile: a.mobile || '',
      city: [a.city, a.pinCode].filter(Boolean).join(' - '),
      amount: Number(o.grandTotal || 0),
      paymentMethod: o.paymentMethod || '',
      courier: pk.courier || '',
      awb: pk.awb || '',
      status: pk.status || (pk.awb ? 'Status abhi nahi aaya' : 'Courier abhi assign nahi hua'),
      note: pk.note || '',
      kind,
      kindLabel: RETURN_KIND_LABEL[kind],
      lastLocation: pk.lastLocation || '',
      lastActivityAt: pk.lastActivityAt || null,
      eta: pk.eta || null,
      pickedUpAt: pk.pickedUpAt || null,
      arrivedAt: pk.arrivedAt || null,
      bookedAt: pk.bookedAt || null,
      trackedAt: pk.trackedAt || null
    };
  });

  const counts = { all: parcels.length, ready: 0, transit: 0, out: 0, delivered: 0, problem: 0 };

  parcels.forEach(p => { counts[p.kind] += 1; });

  return ok(res, { parcels, counts });
});

const refreshReturnPickups = asyncHandler(async (_req, res) => {
  const { configured } = require('../services/shiprocketService');

  if (!configured()) throw error(422, 'Shiprocket abhi connect nahi hai. Admin -> Keys & Connections me check karein.');

  try {
    const r = await require('../services/returnPickupTracker').syncReturnPickups({ limit: 30 });

    return ok(res, { checked: r.checked || 0, updated: r.updated || 0 });
  } catch (err) {
    throw error(422, 'Status abhi refresh nahi ho paya: ' + String(err.message || 'Shiprocket error').slice(0, 140));
  }
});

module.exports = { listParcels, refreshParcels, listReturnPickups, refreshReturnPickups };
