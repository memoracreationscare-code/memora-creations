'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');

const read = f => fs.readFileSync(f, 'utf8');

test('return request: photos required (when upload is set up), own uploads only', () => {
  const c = read('backend/controllers/returnRequestController.js');
  assert.match(c, /cleanPhotos\(body\.productPhotos/);
  assert.match(c, /cleanPhotos\(body\.labelPhotos/);
  assert.match(c, /uploadReady && !productPhotos\.length/);
  assert.match(c, /uploadReady && !labelPhotos\.length/);
  assert.match(read('backend/models/Order.js'), /enum: \['PRODUCT', 'LABEL'\]/);
});

test('return photos are not deleted as unused uploads', () => {
  assert.match(read('backend/services/customPhotoService.js'), /returnRequest\.photos\.publicId/);
});

test('customer form asks for both photos; admin shows them safely', () => {
  const o = read('frontend/js/orders.js');
  assert.match(o, /name="productPhotos"/);
  assert.match(o, /name="labelPhotos"/);
  const a = read('admin/js/return-requests.js');
  assert.match(a, /res\\\.cloudinary\\\.com/);
});

test('cleanPhotos rejects photos that are not the customer\'s own', () => {
  process.env.CLOUDINARY_CLOUD_NAME = 'demo';
  const { cleanPhotos } = require('../backend/services/customPhotoService');
  assert.throws(() => cleanPhotos([{ url: 'https://evil.com/a.jpg', publicId: 'x' }], 'u1'));
  const id = 'memora-creations/customer-photos/u1/abc';
  assert.deepStrictEqual(
    cleanPhotos([{ url: `https://res.cloudinary.com/demo/image/upload/v1/${id}.jpg`, publicId: id }], 'u1').map(p => p.publicId), [id]);
  assert.throws(() => cleanPhotos([{ url: `https://res.cloudinary.com/demo/image/upload/v1/${id}.jpg`, publicId: id }], 'u2'));
});
