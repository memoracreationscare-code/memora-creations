
const mongoose = require('mongoose');

/*
=========================================
 MEMORA CREATIONS
 ORDER MODEL

 COD + CASHFREE + LEGACY RAZORPAY
 COUPON SUPPORT
 WHATSAPP CONSENT
 GIFT WRAPPING SUPPORT
=========================================
*/

const orderItemSchema = new mongoose.Schema({
  product: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product',
    required: true
  },

  productId: {
    type: String,
    required: true
  },

  variantId: {
    type: mongoose.Schema.Types.ObjectId,
    default: undefined
  },

  name: {
    type: String,
    required: true,
    trim: true
  },

  imageUrl: {
    type: String,
    trim: true
  },

  quantity: {
    type: Number,
    required: true,
    min: 1
  },

  unitPrice: {
    type: Number,
    required: true,
    min: 0
  },

  lineTotal: {
    type: Number,
    required: true,
    min: 0
  },

  // personalised products: customer's photos (kept in Cloudinary) + note
  customPhotos: {
    type: [{ _id: false, url: String, publicId: String }],
    default: undefined
  },

  customNote: {
    type: String,
    maxlength: 300,
    default: undefined
  }
}, {
  _id: false
});


/* SHIPPING ADDRESS */

const shippingAddressSchema = new mongoose.Schema({
  fullName: {
    type: String,
    required: true,
    trim: true
  },

  mobile: {
    type: String,
    required: true,
    match: /^[6-9]\d{9}$/
  },

  addressLine: {
    type: String,
    required: true,
    trim: true
  },

  pinCode: {
    type: String,
    required: true,
    match: /^\d{6}$/
  },

  city: {
    type: String,
    trim: true
  },

  state: {
    type: String,
    trim: true
  }
}, {
  _id: false
});


/* GIFT WRAPPING OPTIONS */

const giftWrappingSchema = new mongoose.Schema({
  selected: {
    type: Boolean,
    default: false
  },

  type: {
    type: String,
    enum: ['NONE', 'STANDARD', 'PREMIUM'],
    default: 'NONE'
  },

  fee: {
    type: Number,
    min: 0,
    default: 0
  },

  message: {
    type: String,
    trim: true,
    maxlength: 180,
    default: ''
  }
}, {
  _id: false
});


/* MAIN ORDER SCHEMA */

const orderSchema = new mongoose.Schema({

  orderId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },

  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },

  customer: {
    fullName: {
      type: String,
      required: true,
      trim: true
    },

    mobile: {
      type: String,
      required: true,
      match: /^[6-9]\d{9}$/
    },

    email: {
      type: String,
      trim: true,
      lowercase: true
    }
  },

  shippingAddress: {
    type: shippingAddressSchema,
    required: true
  },

  items: {
    type: [orderItemSchema],
    required: true,
    validate: v => v.length > 0
  },

  subtotal: {
    type: Number,
    required: true,
    min: 0
  },

  deliveryCharge: {
    type: Number,
    required: true,
    min: 0
  },

  discount: {
    type: Number,
    required: true,
    min: 0,
    default: 0
  },

  /* COUPON FIELDS */

  coupon: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Coupon',
    default: null
  },

  couponCode: {
    type: String,
    trim: true,
    uppercase: true,
    default: null,
    maxlength: 30
  },

  couponUsageReserved: {
    type: Boolean,
    default: false,
    index: true
  },

  couponDiscount: {
    type: Number,
    required: true,
    min: 0,
    default: 0
  },

  /* BUNDLE OFFER (automatic, fixed rupees off per complete set) */

  bundleDiscount: {
    type: Number,
    min: 0,
    default: 0
  },

  bundleNames: {
    type: [String],
    default: []
  },

  /* GIFT WRAPPING */

  giftWrapping: {
    type: giftWrappingSchema,
    default: () => ({
      selected: false,
      type: 'NONE',
      fee: 0,
      message: ''
    })
  },

  grandTotal: {
    type: Number,
    required: true,
    min: 0
  },

  /* PAYMENT METHOD */

  paymentMethod: {
    type: String,
    enum: [
      'RAZORPAY',
      'CASHFREE',
      'COD'
    ],
    required: true,
    index: true
  },

  stockReserved: {
    type: Boolean,
    default: false,
    index: true
  },

  clearCartOnPayment: {
    type: Boolean,
    default: false
  },

  paymentStatus: {
    type: String,
    enum: [
      'PENDING',
      'SUCCESS',
      'FAILED',
      'CANCELLED',
      'COD_PENDING'
    ],
    default: 'PENDING',
    index: true
  },

  /* LEGACY RAZORPAY FIELDS */

  razorpayOrderId: {
    type: String,
    sparse: true,
    index: true
  },

  razorpayPaymentId: {
    type: String,
    sparse: true
  },

  razorpayEventId: {
    type: String,
    sparse: true,
    unique: true
  },

  /* CASHFREE FIELDS */

  /* COD WITH ADVANCE (see backend/utils/codAdvance.js) */
  codAdvance: {
    enabled: { type: Boolean, default: false, index: true },
    percent: { type: Number, min: 0, max: 100 },
    advanceAmount: { type: Number, min: 0 },
    balanceAmount: { type: Number, min: 0 },
    balanceStatus: {
      type: String,
      enum: ['PENDING', 'RECEIVED']
    },
    balanceReceivedAt: Date
  },

  cashfreeOrderId: {
    type: String,
    sparse: true,
    index: true
  },

  cashfreeCfOrderId: {
    type: String
  },

  cashfreePaymentId: {
    type: String
  },

  /* ONLINE PAYMENT DETAILS (UPI ID, UTR, method...) */
  paymentDetails: {
    cfPaymentId: String,
    method: String,
    upiId: String,
    upiChannel: String,
    bankReference: String,
    bankName: String,
    cardNetwork: String,
    cardLast4: String,
    appProvider: String,
    amount: Number,
    paidAt: Date
  },

  /* BILL NUMBER (given once, the first time the invoice is opened) */
  invoiceNo: { type: String, default: undefined, index: true, sparse: true },
  invoiceDate: { type: Date, default: undefined },

  /* emails already sent for this order (see services/notificationSweeper.js) */
  notificationsSent: { type: [String], default: undefined },

  /* phone notifications already sent for this order (services/pushSweeper.js) */
  pushSent: { type: [String], default: undefined },

  cashfreeEventId: {
    type: String,
    sparse: true
  },

  /* WHATSAPP CONSENT */

  whatsappConsent: {

    optedIn: {
      type: Boolean,
      default: false
    },

    optedInAt: {
      type: Date,
      default: null
    },

    source: {
      type: String,
      enum: [
        'CHECKOUT',
        'ACCOUNT',
        'NONE'
      ],
      default: 'NONE'
    },

    disclosureVersion: {
      type: String,
      trim: true,
      maxlength: 40,
      default: null
    }

  },

  /* ORDER STATUS */

  orderStatus: {
    type: String,
    enum: [
      'Order Placed',
      'Confirmed',
      'Packed',
      'Shipped',
      'Out for Delivery',
      'Delivered',
      'Cancelled'
    ],
    default: 'Order Placed',
    index: true
  },

  /* PRIVATE NOTE: written by the owner in the admin panel, never shown to the customer */

  adminNote: {
    text: { type: String, trim: true, maxlength: 1000 },
    updatedAt: Date
  },

  /* REFUND STATUS, read from Cashfree (done by us or by hand in Cashfree) */

  refund: {
    status: {
      type: String,
      enum: ['PROCESSING', 'REFUNDED']
    },
    amount: Number,
    updatedAt: Date
  },

  refundCheckedAt: Date,

  /* AUTOMATIC CANCELLATION RESULT (see services/orderCancellation.js) */

  autoCancel: {
    at: Date,
    shiprocket: {
      type: String,
      enum: ['NOT_NEEDED', 'CANCELLED', 'FAILED']
    },
    refundStatus: {
      type: String,
      enum: ['NOT_NEEDED', 'SUBMITTED', 'FAILED']
    },
    refundId: String,
    refundAmount: Number,
    error: { type: String, maxlength: 300 },
    resolved: { type: Boolean, default: false }
  },

  /* CUSTOMER RETURN / REPLACEMENT REQUEST (after delivery) */

  returnRequest: {
    type: {
      type: String,
      enum: ['RETURN', 'REPLACEMENT']
    },
    status: {
      type: String,
      enum: ['REQUESTED', 'APPROVED', 'REJECTED', 'COMPLETED']
    },
    reason: { type: String, trim: true, maxlength: 120 },
    details: { type: String, trim: true, maxlength: 1000 },
    /* Proof photos from the customer: the product and the parcel label (Cloudinary links). */
    photos: {
      type: [{
        _id: false,
        kind: { type: String, enum: ['PRODUCT', 'LABEL'] },
        url: { type: String, maxlength: 500 },
        publicId: { type: String, maxlength: 300 }
      }],
      default: undefined
    },
    /* Shiprocket reverse pickup, booked by the owner from Admin -> Return requests. */
    pickup: {
      startedAt: Date,
      bookedAt: Date,
      shiprocketOrderId: String,
      shipmentId: String,
      awb: String,
      courier: String,
      note: { type: String, maxlength: 300 },
      /* Live courier tracking of the parcel coming back (filled by the tracker). */
      status: { type: String, maxlength: 100 },
      lastLocation: { type: String, maxlength: 150 },
      lastActivityAt: Date,
      eta: Date,
      pickedUpAt: Date,
      arrivedAt: Date,
      trackedAt: Date
    },
    requestedAt: Date,
    adminNote: { type: String, trim: true, maxlength: 500 },
    resolvedAt: Date
  },

  // set when the customer photos were deleted from Cloudinary
  customPhotosDeletedAt: {
    type: Date,
    default: null
  },

  statusHistory: [{
    status: {
      type: String,
      enum: [
        'Order Placed',
        'Confirmed',
        'Packed',
        'Shipped',
        'Out for Delivery',
        'Delivered',
        'Cancelled'
      ]
    },

    note: {
      type: String,
      trim: true,
      maxlength: 300
    },

    changedAt: {
      type: Date,
      default: Date.now
    }
  }]

}, {
  timestamps: true
});


/* DATABASE INDEXES */

orderSchema.index({
  user: 1,
  createdAt: -1
});

orderSchema.index({
  createdAt: -1
});

orderSchema.index({
  paymentMethod: 1,
  paymentStatus: 1
});


/* EXPORT */

module.exports = mongoose.model(
  'Order',
  orderSchema
);
