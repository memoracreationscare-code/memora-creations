'use strict';

/*
  Live tracking of RETURN pickups (parcels coming back from customers).

  For every approved return with a booked pickup that has not been marked
  completed, ask Shiprocket where the parcel is and keep: status, last place,
  expected arrival, picked-up time and arrival time.
  It only stores tracking info; it never changes the request status, refunds
  or stock. The owner still presses "Mark completed" after checking the parcel.
*/

const RETURN_KIND_LABEL = {
  ready: 'Pickup pending',
  transit: 'Raaste me (aa raha hai)',
  out: 'Aapke paas pahunchne wala hai',
  delivered: 'Aapke paas aa gaya',
  problem: 'Dikkat / wapas ja raha hai'
};

function returnKind(p) {
  const text = String((p && p.status) || '').trim();

  if (/rto|undeliver|cancel|lost|damag|destroy|reject/i.test(text)) return 'problem';
  if ((p && p.arrivedAt) || /^delivered$/i.test(text)) return 'delivered';
  if (/out for delivery/i.test(text)) return 'out';
  if ((p && p.pickedUpAt) || /picked up|pickup done|in transit|shipped|dispatched|reached/i.test(text)) return 'transit';

  return 'ready';
}

function pickLatest(activities) {
  const list = Array.isArray(activities) ? activities : [];

  return list.find(a => a && typeof a === 'object') || null; // Shiprocket lists newest first
}

async function refreshOne(order, deps = {}) {
  const { shiprocketRequest } = deps.sr || require('./shiprocketService');
  const { readTrackingStatus, parseTrackingDate } = deps.tracker || require('../controllers/shipmentTrackingController');
  const { Order } = deps.models || require('../models');
  const awb = String(order.returnRequest?.pickup?.awb || '');

  if (!/^[A-Za-z0-9_-]{4,100}$/.test(awb)) return null;

  const data = await shiprocketRequest('/courier/track/awb/' + encodeURIComponent(awb));
  const t = readTrackingStatus(data);

  if (!t) return null;

  const pk = order.returnRequest.pickup;
  const set = { 'returnRequest.pickup.trackedAt': new Date() };
  const latest = pickLatest(t.activities);
  const track0 = Array.isArray(data?.tracking_data?.shipment_track) ? data.tracking_data.shipment_track[0] : null;
  const etaRaw = data?.tracking_data?.etd || track0?.edd || '';
  const eta = parseTrackingDate(String(etaRaw)) || (etaRaw && !Number.isNaN(new Date(etaRaw).getTime()) ? new Date(etaRaw) : null);

  if (t.status) set['returnRequest.pickup.status'] = t.status;
  if (latest && latest.location) set['returnRequest.pickup.lastLocation'] = String(latest.location).slice(0, 150);

  const lastAt = latest && parseTrackingDate(String(latest.date || ''));

  if (lastAt) set['returnRequest.pickup.lastActivityAt'] = lastAt;
  if (eta) set['returnRequest.pickup.eta'] = eta;

  for (const a of t.activities) {
    const when = a && parseTrackingDate(String(a.date || ''));
    const code = Number(a && (a['sr-status'] ?? a.sr_status ?? a.status_code));
    const name = String((a && a.activity) || '').toUpperCase();

    if (!when) continue;
    if (!pk.pickedUpAt && !set['returnRequest.pickup.pickedUpAt'] && (code === 42 || name === 'PICKED UP' || name === 'PICKED_UP')) {
      set['returnRequest.pickup.pickedUpAt'] = when;
    }
    if (!pk.arrivedAt && !set['returnRequest.pickup.arrivedAt'] && (code === 7 || name === 'DELIVERED')) {
      set['returnRequest.pickup.arrivedAt'] = when;
    }
  }

  await Order.updateOne({ _id: order._id }, { $set: set });

  return set;
}

async function syncReturnPickups({ limit = 30, deps = {} } = {}) {
  const { Order } = deps.models || require('../models');
  const { configured } = deps.sr || require('./shiprocketService');

  if (!configured()) return { checked: 0, updated: 0, skipped: 'not configured' };

  const orders = await Order.find({
    'returnRequest.status': 'APPROVED',
    'returnRequest.pickup.bookedAt': { $exists: true },
    'returnRequest.pickup.awb': { $nin: ['', null] },
    'returnRequest.pickup.arrivedAt': { $exists: false }
  })
    .sort({ 'returnRequest.pickup.trackedAt': 1 })
    .limit(limit)
    .select('orderId returnRequest');

  let updated = 0;

  for (const order of orders) {
    try {
      if (await refreshOne(order, deps)) updated += 1;
    } catch (err) {
      console.warn('[Return pickup tracking]', err.message);
    }
  }

  return { checked: orders.length, updated };
}

module.exports = { syncReturnPickups, refreshOne, returnKind, RETURN_KIND_LABEL };
