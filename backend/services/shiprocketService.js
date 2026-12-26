const { cashOnDelivery } = require('../utils/codAdvance');

const SHIPROCKET_BASE =
  'https://apiv2.shiprocket.in/v1/external';

let cachedToken = null;

/* Forget the saved login token (used after the owner changes the Shiprocket login). */
function resetShiprocketToken() { cachedToken = null; tokenExpiresAt = 0; }
let tokenExpiresAt = 0;


/* =========================
   CONFIG
========================= */

function configured() {
  return Boolean(
    process.env.SHIPROCKET_EMAIL &&
    process.env.SHIPROCKET_PASSWORD
  );
}


/* =========================
   AUTH TOKEN
========================= */

async function getShiprocketToken() {

  if (!configured()) {
    throw new Error(
      'Shiprocket credentials are not configured.'
    );
  }

  if (
    cachedToken &&
    Date.now() < tokenExpiresAt
  ) {
    return cachedToken;
  }

  const response = await fetch(
    `${SHIPROCKET_BASE}/auth/login`,
    {
      method: 'POST',
      signal: AbortSignal.timeout(20000),
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        email: process.env.SHIPROCKET_EMAIL,
        password: process.env.SHIPROCKET_PASSWORD
      })
    }
  );

  const data = await response.json();

  if (!response.ok || !data.token) {

    console.error(
      'Shiprocket auth error:',
      data
    );

    throw new Error(
      data?.message ||
      'Shiprocket authentication failed.'
    );
  }

  cachedToken = data.token;

  tokenExpiresAt =
    Date.now() +
    (8 * 60 * 60 * 1000);

  return cachedToken;
}


/* =========================
   COMMON REQUEST
========================= */

async function shiprocketRequest(
  path,
  options = {}
) {

  const token =
    await getShiprocketToken();

  const response = await fetch(
    `${SHIPROCKET_BASE}${path}`,
    {
      ...options,
      signal: options.signal || AbortSignal.timeout(25000),

      headers: {
        'Content-Type':
          'application/json',

        Authorization:
          `Bearer ${token}`,

        ...(options.headers || {})
      }
    }
  );

  let data = {};

  try {
    data = await response.json();
  } catch {}

  if (!response.ok) {

    console.error(
      'Shiprocket API error:',
      response.status,
      data
    );

    throw new Error(
      data?.message ||
      'Shiprocket API request failed.'
    );
  }

  return data;
}


/* =========================
   PICKUP LOCATIONS
========================= */

async function getPickupLocations() {

  return shiprocketRequest(
    '/settings/company/pickup'
  );
}


async function getPickupLocation(
  pickupLocation = 'Home'
) {

  const data =
    await getPickupLocations();

  const locations =
    data?.data?.shipping_address ||
    [];

  if (!locations.length) {

    throw new Error(
      'No Shiprocket pickup location found.'
    );
  }

  const requested =
    String(pickupLocation)
      .trim()
      .toLowerCase();

  let location =
    locations.find(item =>
      String(
        item.pickup_location || ''
      )
        .trim()
        .toLowerCase() === requested
    );

  if (!location) {

    location =
      locations.find(
        item =>
          Number(
            item.is_primary_location
          ) === 1
      );

  }

  if (!location) {
    location = locations[0];
  }

  if (!location.pin_code) {

    throw new Error(
      'Pickup location PIN code not found.'
    );
  }

  return location;
}


/* =========================
   COURIER SERVICEABILITY
========================= */

async function checkCourierServiceability({
  pickupLocation = 'Home',
  deliveryPincode,
  weight,
  length,
  width,
  height,
  cod = false,
  declaredValue = 0
}) {

  const pickup =
    await getPickupLocation(
      pickupLocation
    );

  const pickupPincode =
    String(
      pickup.pin_code || ''
    ).trim();

  const destination =
    String(
      deliveryPincode || ''
    ).trim();

  if (!/^\d{6}$/.test(destination)) {

    throw new Error(
      'Valid customer delivery PIN code is required.'
    );

  }

  const packageWeight =
    Number(weight);

  if (
    !Number.isFinite(packageWeight) ||
    packageWeight <= 0
  ) {

    throw new Error(
      'Valid package weight is required.'
    );

  }

  const params =
    new URLSearchParams();

  params.set(
    'pickup_postcode',
    pickupPincode
  );

  params.set(
    'delivery_postcode',
    destination
  );

  params.set(
    'weight',
    String(packageWeight)
  );

  params.set(
    'cod',
    cod ? '1' : '0'
  );

  if (Number(length) > 0) {

    params.set(
      'length',
      String(Number(length))
    );

  }

  if (Number(width) > 0) {

    params.set(
      'breadth',
      String(Number(width))
    );

  }

  if (Number(height) > 0) {

    params.set(
      'height',
      String(Number(height))
    );

  }

  if (Number(declaredValue) > 0) {

    params.set(
      'declared_value',
      String(
        Number(declaredValue)
      )
    );

  }

  const data =
    await shiprocketRequest(
      '/courier/serviceability/?' +
      params.toString()
    );

  return {
    pickupLocation:
      pickup.pickup_location,

    pickupPincode,

    deliveryPincode:
      destination,

    couriers:
      data?.data
        ?.available_courier_companies ||
      [],

    raw:
      data
  };
}


/* =========================
   CREATE SHIPROCKET ORDER
========================= */


/* =========================
   COD FIGURES
   Shiprocket works out the cash the courier collects as
   sub_total + shipping + gift wrap - total_discount.
   For COD orders that must equal what the customer really
   pays on delivery (the full total, or the balance after an
   advance). Prepaid orders are left exactly as before.
========================= */

function shiprocketPaymentMethod(order) {
  return order.paymentMethod === 'COD' || cashOnDelivery(order) > 0
    ? 'COD'
    : 'Prepaid';
}

function codFigures(order) {
  const plainDiscount = Number(order.discount || 0);

  if (shiprocketPaymentMethod(order) !== 'COD') {
    return { giftwrap: 0, discount: plainDiscount };
  }

  const giftwrap =
    order.giftWrapping?.selected === true
      ? Number(order.giftWrapping.fee || 0)
      : 0;

  const gross =
    Number(order.subtotal || 0) +
    Number(order.deliveryCharge || 0) +
    giftwrap;

  const discount = Math.max(
    0,
    Math.round((gross - cashOnDelivery(order)) * 100) / 100
  );

  return { giftwrap, discount };
}

async function createShiprocketOrder(
  order,
  packageData
) {

  const address =
    order.shippingAddress || {};

  const customer =
    order.customer || {};

  const date =
    new Date(
      order.createdAt ||
      Date.now()
    );

  const orderDate =
    date.getFullYear() +
    '-' +
    String(
      date.getMonth() + 1
    ).padStart(2, '0') +
    '-' +
    String(
      date.getDate()
    ).padStart(2, '0') +
    ' ' +
    String(
      date.getHours()
    ).padStart(2, '0') +
    ':' +
    String(
      date.getMinutes()
    ).padStart(2, '0');

  const orderItems =
    (order.items || [])
      .map(item => ({

        name:
          item.name,

        sku:
          item.productId,

        units:
          Number(
            item.quantity
          ),

        selling_price:
          Number(
            item.unitPrice
          ),

        discount: 0,
        tax: 0,
        hsn: ''

      }));

  const payload = {

    order_id:
      order.orderId,

    order_date:
      orderDate,

    pickup_location:
      packageData.pickupLocation ||
      'Home',

    comment:
      'Order from MEMORA CREATIONS',

    billing_customer_name:
      address.fullName ||
      customer.fullName ||
      'Customer',

    billing_last_name:
      '',

    billing_address:
      address.addressLine,

    billing_address_2:
      '',

    billing_city:
      address.city || '',

    billing_pincode:
      String(
        address.pinCode || ''
      ),

    billing_state:
      address.state || '',

    billing_country:
      'India',

    billing_email:
      customer.email || '',

    billing_phone:
      address.mobile ||
      customer.mobile,

    shipping_is_billing:
      true,

    order_items:
      orderItems,

    payment_method:
      shiprocketPaymentMethod(order),

    shipping_charges:
      Number(
        order.deliveryCharge || 0
      ),

    giftwrap_charges:
      codFigures(order).giftwrap,

    transaction_charges: 0,

    total_discount:
      codFigures(order).discount,

    sub_total:
      Number(
        order.subtotal || 0
      ),

    length:
      Number(
        packageData.length
      ),

    breadth:
      Number(
        packageData.width
      ),

    height:
      Number(
        packageData.height
      ),

    weight:
      Number(
        packageData.weight
      )
  };

  return shiprocketRequest(
    '/orders/create/adhoc',
    {
      method: 'POST',
      body:
        JSON.stringify(payload)
    }
  );
}


/* =========================
   ASSIGN COURIER / AWB
========================= */

async function assignCourierAwb({
  shipmentId,
  courierCompanyId
}) {

  const shipment =
    Number(shipmentId);

  const courier =
    Number(courierCompanyId);


  if (
    !Number.isFinite(shipment) ||
    shipment <= 0
  ) {

    throw new Error(
      'Valid Shiprocket shipment ID is required.'
    );

  }


  if (
    !Number.isFinite(courier) ||
    courier <= 0
  ) {

    throw new Error(
      'Please select a valid courier.'
    );

  }


  const data =
    await shiprocketRequest(
      '/courier/assign/awb',
      {
        method: 'POST',

        body:
          JSON.stringify({
            shipment_id:
              shipment,

            courier_id:
              courier
          })
      }
    );


  const awbData =
    data?.response?.data ||
    data?.data ||
    data;


  return {
    ...data,

    awbCode:
      awbData?.awb_code ||
      awbData?.awb ||
      '',

    courierName:
      awbData?.courier_name ||
      '',

    shipmentId:
      awbData?.shipment_id ||
      shipment
  };
}


/* =========================
   WALLET
========================= */

async function getWalletBalance() {

  return shiprocketRequest(
    '/account/details/wallet-balance'
  );

}


/* =========================
   EXPORTS
========================= */

/* Cancels a Shiprocket order that the courier has not picked up yet. */
async function cancelShiprocketOrder(shiprocketOrderIds) {

  const ids = (Array.isArray(shiprocketOrderIds) ? shiprocketOrderIds : [shiprocketOrderIds])
    .map(id => Number(id))
    .filter(id => Number.isFinite(id) && id > 0);

  if (!ids.length) {
    throw new Error('No Shiprocket order to cancel.');
  }

  return shiprocketRequest(
    '/orders/cancel',
    {
      method: 'POST',
      body: JSON.stringify({ ids })
    }
  );
}


/* =========================
   RETURN PICKUP (reverse shipment)
   The customer's address is the pickup point, the shop's own Shiprocket
   pickup location is where the parcel comes back to. The courier is chosen
   by Shiprocket automatically. If that last step fails (e.g. wallet is
   low) the return order still exists in Shiprocket and the error says so.
========================= */

function ymdHm(d) {
  const p = n => String(n).padStart(2, '0');

  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function buildReturnPayload(order, shop, pkg, now = new Date()) {
  const a = order.shippingAddress || {};
  const c = order.customer || {};
  const items = (order.items || []).map(i => ({
    name: String(i.name || 'Item'),
    sku: String(i.productId || i.sku || 'SKU'),
    units: Math.max(1, Number(i.quantity) || 1),
    selling_price: Number(i.unitPrice) || 0
  }));

  return {
    order_id: `RET-${order.orderId}`,
    order_date: ymdHm(now),
    channel_id: '',
    pickup_customer_name: a.fullName || c.fullName || 'Customer',
    pickup_address: a.addressLine || '',
    pickup_city: a.city || '',
    pickup_state: a.state || '',
    pickup_country: 'India',
    pickup_pincode: String(a.pinCode || ''),
    pickup_email: c.email || shop.email || 'noreply@memoracreationscare.in',
    pickup_phone: String(a.mobile || c.mobile || ''),
    shipping_customer_name: shop.name || 'Memora Creations',
    shipping_address: shop.address || '',
    shipping_city: shop.city || '',
    shipping_state: shop.state || '',
    shipping_country: 'India',
    shipping_pincode: String(shop.pin_code || ''),
    shipping_email: shop.email || 'noreply@memoracreationscare.in',
    shipping_phone: String(shop.phone || ''),
    order_items: items,
    payment_method: 'Prepaid',
    total_discount: 0,
    sub_total: items.reduce((s, i) => s + i.selling_price * i.units, 0),
    length: Number(pkg.length) || 15,
    breadth: Number(pkg.width) || 15,
    height: Number(pkg.height) || 10,
    weight: Number(pkg.weight) || 0.5
  };
}

async function createReturnPickup(order, pkg = {}, pickupLocationName = 'Home') {
  const shop = await getPickupLocation(pickupLocationName);
  const payload = buildReturnPayload(order, shop, pkg);

  if (!payload.pickup_address || !payload.pickup_pincode) {
    throw new Error('Customer ka address poora nahi hai.');
  }

  const created = await shiprocketRequest('/orders/create/return', {
    method: 'POST',
    body: JSON.stringify(payload)
  });

  const shipmentId = created?.shipment_id || created?.payload?.shipment_id;
  const srOrderId = created?.order_id || created?.payload?.order_id;

  if (!shipmentId) throw new Error('Shiprocket ne return order nahi banaya.');

  const out = { shiprocketOrderId: String(srOrderId || ''), shipmentId: String(shipmentId), awb: '', courier: '' };

  try {
    const assigned = await shiprocketRequest('/courier/assign/awb', {
      method: 'POST',
      body: JSON.stringify({ shipment_id: Number(shipmentId), is_return: 1 })
    });
    const d = assigned?.response?.data || assigned?.data || assigned || {};

    out.awb = String(d.awb_code || d.awb || '');
    out.courier = String(d.courier_name || '');
  } catch (err) {
    out.assignError = err.message;
  }

  return out;
}


module.exports = {

  buildReturnPayload,

  createReturnPickup,


  cancelShiprocketOrder,


  codFigures,

  shiprocketPaymentMethod,

  configured,

  getShiprocketToken,

  shiprocketRequest,

  getPickupLocations,

  getPickupLocation,

  checkCourierServiceability,

  createShiprocketOrder,

  assignCourierAwb,

  getWalletBalance,
  resetShiprocketToken

};
