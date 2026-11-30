'use strict';

/*
=========================================
 MEMORA CREATIONS
 RETURN / REPLACEMENT REQUESTS

 Customer: POST /api/orders/:id/return-request
 Admin:    GET  /api/admin/return-requests
           PATCH /api/admin/return-requests/:id

 A request does NOT refund money or change
 the order status. The owner decides, and
 refunds by hand from Cashfree (online) or
 by agreement (COD).
=========================================
*/

const mongoose = require('mongoose');
const { Order } = require('../models');
const { asyncHandler, error, ok } = require('../utils/http');
const { checkEligibility, windowDays } = require('../utils/returnRequests');

const TYPES = ['RETURN', 'REPLACEMENT'];
const ADMIN_STATUSES = ['APPROVED', 'REJECTED', 'COMPLETED'];

const requestReturn = asyncHandler(async (req, res) => {
  const userId = req.user?._id;

  if (!userId) throw error(401, 'Please login to continue.');

  if (!require('../services/settingsService').peek().returnsEnabled) {
    throw error(400, 'Returns are not being accepted right now. Please contact us on WhatsApp.');
  }

  if (!mongoose.isValidObjectId(req.params.id)) {
    throw error(400, 'Invalid order ID.');
  }

  const body = req.body || {};
  const type = String(body.type || '').toUpperCase();
  const reason = String(body.reason || '').trim().slice(0, 120);
  const details = String(body.details || '').trim().slice(0, 1000);

  if (!TYPES.includes(type)) throw error(400, 'Please choose Return or Replacement.');
  if (!reason) throw error(400, 'Please select a reason.');
  if (details.length < 5) throw error(400, 'Please describe the problem in a few words.');

  /* Proof photos: at least one of the product and one of the parcel label. They must be the
     customer's own Cloudinary uploads. If photo upload is not set up on the server, they are optional
     so a customer is never blocked from returning. */
  const photoSvc = require('../services/customPhotoService');
  const uploadReady = Boolean(photoSvc.cloudinaryClient());
  let productPhotos;
  let labelPhotos;

  try {
    productPhotos = photoSvc.cleanPhotos(body.productPhotos, String(userId)).slice(0, 3);
    labelPhotos = photoSvc.cleanPhotos(body.labelPhotos, String(userId)).slice(0, 3);
  } catch (_) {
    throw error(400, 'Photo sahi nahi hai. Dobara upload karein.');
  }

  if (uploadReady && !productPhotos.length) throw error(400, 'Product ki photo daalna zaroori hai.');
  if (uploadReady && !labelPhotos.length) throw error(400, 'Parcel ke label ki photo daalna zaroori hai.');

  const photos = [
    ...productPhotos.map(p => ({ kind: 'PRODUCT', url: p.url, publicId: p.publicId })),
    ...labelPhotos.map(p => ({ kind: 'LABEL', url: p.url, publicId: p.publicId }))
  ];

  const order = await Order.findOne({ _id: req.params.id, user: userId });

  if (!order) throw error(404, 'Order not found.');

  const check = checkEligibility(order);

  if (!check.ok) throw error(400, check.message);

  // The filter makes a double click / second tab harmless.
  const saved = await Order.findOneAndUpdate(
    {
      _id: order._id,
      user: userId,
      'returnRequest.status': { $exists: false }
    },
    {
      $set: {
        returnRequest: {
          type,
          status: 'REQUESTED',
          reason,
          details,
          ...(photos.length ? { photos } : {}),
          requestedAt: new Date()
        }
      }
    },
    { new: true }
  );

  if (!saved) throw error(400, 'A return request already exists for this order.');

  return ok(res, {
    message: 'Request sent. We will review it and contact you.',
    returnRequest: saved.returnRequest
  });
});

const listReturnRequests = asyncHandler(async (_req, res) => {
  const orders = await Order.find({ 'returnRequest.status': { $exists: true } })
    .sort({ 'returnRequest.requestedAt': -1 })
    .limit(300)
    .populate('user', 'name email mobile')
    .lean();

  const requests = orders.map(o => ({
    id: String(o._id),
    orderId: o.orderId || '',
    type: o.returnRequest.type,
    status: o.returnRequest.status,
    reason: o.returnRequest.reason || '',
    details: o.returnRequest.details || '',
    photos: (o.returnRequest.photos || []).map(p => ({ kind: p.kind, url: p.url })),
    requestedAt: o.returnRequest.requestedAt || null,
    adminNote: o.returnRequest.adminNote || '',
    pickup: o.returnRequest.pickup && o.returnRequest.pickup.bookedAt ? { awb: o.returnRequest.pickup.awb || '', courier: o.returnRequest.pickup.courier || '', note: o.returnRequest.pickup.note || '', bookedAt: o.returnRequest.pickup.bookedAt } : null,
    resolvedAt: o.returnRequest.resolvedAt || null,
    amount: Number(o.grandTotal || 0),
    paymentMethod: o.paymentMethod || '',
    paymentStatus: o.paymentStatus || '',
    fullName: o.shippingAddress?.fullName || o.user?.name || '',
    mobile: o.shippingAddress?.mobile || o.user?.mobile || '',
    email: o.user?.email || '',
    items: (o.items || []).map(i => ({
      name: i.name || i.productName || '',
      quantity: i.quantity || 1
    }))
  }));

  return ok(res, { requests, windowDays: windowDays() });
});

const updateReturnRequest = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw error(400, 'Invalid order ID.');
  }

  const status = String(req.body?.status || '').toUpperCase();
  const adminNote = String(req.body?.adminNote || '').trim().slice(0, 500);

  if (!ADMIN_STATUSES.includes(status)) throw error(400, 'Invalid status.');

  const order = await Order.findOneAndUpdate(
    { _id: req.params.id, 'returnRequest.status': { $exists: true } },
    {
      $set: {
        'returnRequest.status': status,
        'returnRequest.adminNote': adminNote,
        'returnRequest.resolvedAt': new Date()
      }
    },
    { new: true }
  );

  if (!order) throw error(404, 'Return request not found.');

  return ok(res, { returnRequest: order.returnRequest });
});

/*
  Owner-only: book a Shiprocket reverse pickup for an APPROVED request.
  Costs a courier charge (taken from the Shiprocket wallet), so it is a
  deliberate click and can only happen once per request.
  User-visible failures are 422 (5xx messages are hidden by the error handler).
*/
const bookPickup = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw error(400, 'Invalid order ID.');

  const sr = require('../services/shiprocketService');

  if (!sr.configured()) throw error(422, 'Shiprocket abhi connect nahi hai. Admin -> Keys & Connections me check karein.');

  const staleBefore = new Date(Date.now() - 2 * 60 * 1000);
  const order = await Order.findOneAndUpdate(
    {
      _id: req.params.id,
      'returnRequest.status': 'APPROVED',
      'returnRequest.pickup.bookedAt': { $exists: false },
      $or: [
        { 'returnRequest.pickup.startedAt': { $exists: false } },
        { 'returnRequest.pickup.startedAt': { $lt: staleBefore } }
      ]
    },
    { $set: { 'returnRequest.pickup.startedAt': new Date() } },
    { new: true }
  ).populate('user', 'fullName email mobile');

  if (!order) throw error(422, 'Pickup sirf Approved request par, aur sirf ek baar book ho sakta hai.');

  const orderObj = order.toObject();

  orderObj.customer = { fullName: order.user?.fullName, email: order.user?.email, mobile: order.user?.mobile };

  let result;

  try {
    result = await sr.createReturnPickup(orderObj, req.body || {}, process.env.SHIPROCKET_PICKUP_LOCATION || 'Home');
  } catch (err) {
    await Order.updateOne({ _id: order._id }, { $unset: { 'returnRequest.pickup.startedAt': 1 } });
    throw error(422, 'Pickup book nahi hua: ' + String(err.message || 'Shiprocket error').slice(0, 160));
  }

  const note = result.assignError ? 'Courier abhi assign nahi hua: ' + String(result.assignError).slice(0, 200) : '';

  await Order.updateOne({ _id: order._id }, { $set: {
    'returnRequest.pickup.bookedAt': new Date(),
    'returnRequest.pickup.shiprocketOrderId': result.shiprocketOrderId,
    'returnRequest.pickup.shipmentId': result.shipmentId,
    'returnRequest.pickup.awb': result.awb,
    'returnRequest.pickup.courier': result.courier,
    'returnRequest.pickup.note': note
  } });

  // Tell the customer (best effort; never fails the booking).
  try {
    const mail = require('../services/mailService');

    if (order.user?.email && mail.mailConfigured()) {
      const { shell, esc } = require('../utils/emailTemplates');
      const body =
        `<p style="margin:0 0 12px">Namaste ${esc(order.user.fullName || '')},</p>` +
        `<p style="margin:0 0 12px">Aapke order <b>${esc(order.orderId)}</b> ki return request approve ho gayi hai. Courier aapke address se saman lene aayega.</p>` +
        (result.awb ? `<p style="margin:0 0 12px">Courier: <b>${esc(result.courier || '')}</b><br>Tracking (AWB): <b>${esc(result.awb)}</b></p>` : '<p style="margin:0 0 12px">Courier ki jaankari jaldi bhejenge.</p>') +
        '<p style="margin:0;font-size:13px;color:#6d5a49">Kripya saman usi packing me rakhein aur courier ko dein. Saman humare paas pahunchne ke baad aapka refund / replacement process hoga.</p>';

      await mail.sendMail({ to: order.user.email, subject: 'Memora Creations: return pickup book ho gaya', html: shell('Return pickup book ho gaya', body, null, { preheader: 'Courier aapke address se saman lene aayega.' }) });
    }
  } catch (err) {
    console.warn('[Return pickup mail]', err.message);
  }

  return ok(res, { pickup: { awb: result.awb, courier: result.courier, note } });
});

module.exports = { requestReturn, listReturnRequests, updateReturnRequest, bookPickup };
