'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');

const read = f => fs.readFileSync(f, 'utf8');

test('shop and home product photos load only when scrolled near', () => {
  assert.match(read('frontend/js/products.js'), /class="premium-product-img"[^>]*loading="lazy"/);
  assert.match(read('frontend/index.html'), /class="home-product-image"[\s\S]{0,300}loading="lazy"/);
});

test('cart photos are lazy; banner slides stay eager on purpose (hidden slides must be ready)', () => {
  assert.match(read('frontend/js/cart.js'), /loading="lazy"/);
  assert.ok(!/loading="lazy"/.test(read('frontend/js/banners.js')));
});
