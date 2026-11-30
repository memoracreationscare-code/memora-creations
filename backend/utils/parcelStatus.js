'use strict';

/* Turns a Shiprocket status text into one simple group for the admin "Parcels" page. */
const LABEL = {
  delivered: 'Delivered',
  out: 'Out for delivery',
  transit: 'On the way',
  ready: 'Pickup pending',
  problem: 'Problem / returning'
};

function parcelKind(t) {
  const text = String((t && t.shipmentStatus) || '').trim();

  if (/rto|return|undeliver|cancel|lost|damag|destroy|reject/i.test(text)) return 'problem';
  if (t && t.deliveredAt || /^delivered$/i.test(text)) return 'delivered';
  if (/out for delivery/i.test(text)) return 'out';
  if (t && t.pickedUpAt || /picked up|pickup done|in transit|shipped|dispatched|reached/i.test(text)) return 'transit';

  return 'ready';
}

module.exports = { parcelKind, LABEL };
