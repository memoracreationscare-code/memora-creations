'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const rd = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

test('request log records latency and computes p95', () => {
  const { requestLog, stats, reset, percentile } = require('../backend/middleware/requestLog');
  reset();
  assert.strictEqual(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95), 10);
  assert.strictEqual(percentile([], 95), 0);

  const handlers = {};
  const res = { statusCode: 200, set() {}, on: (e, f) => { handlers[e] = f; } };
  const req = { headers: {}, originalUrl: '/api/products?x=1', method: 'GET', baseUrl: '/api/products', route: { path: '/' } };
  let called = false;
  requestLog(req, res, () => { called = true; });
  assert.ok(called && req.id);
  handlers.finish();
  const s = stats();
  assert.strictEqual(s.overall.count, 1);
  assert.strictEqual(s.routes[0].route, '/api/products/');
});

test('health pings are not counted and request id from client is sanitised', () => {
  const { requestLog, stats, reset } = require('../backend/middleware/requestLog');
  reset();
  const handlers = {};
  const hdrs = {};
  const res = { statusCode: 200, set: (k, v) => { hdrs[k] = v; }, on: (e, f) => { handlers[e] = f; } };
  const req = { headers: { 'x-request-id': 'ab<script>12' }, originalUrl: '/api/health?visit=1', method: 'GET' };
  requestLog(req, res, () => {});
  handlers.finish();
  assert.strictEqual(stats().overall.count, 0);
  assert.strictEqual(hdrs['X-Request-Id'], 'abscript12');
});

test('wiring: logging, timeouts, owner-only performance API, brotli dependency', () => {
  const server = rd('backend/server.js');
  assert.match(server, /requestLog/);
  assert.match(server, /server\.requestTimeout/);
  assert.match(rd('backend/services/shiprocketService.js'), /AbortSignal\.timeout/);
  assert.match(rd('backend/routes/adminRoutes.js'), /'\/performance'/);
  assert.match(rd('package.json'), /"compression": "\^1\.8/);
});

test('search is debounced and stale answers are dropped', () => {
  const js = rd('frontend/js/products.js');
  assert.match(js, /setTimeout\([\s\S]{0,400}350\)/);
  assert.match(js, /mySeq !== loadSeq/);
});

test('page transitions respect reduced motion', () => {
  const css = rd('frontend/css/style.css');
  assert.match(css, /@view-transition \{ navigation: auto; \}/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{\s*@view-transition \{ navigation: none; \}/);
});

test('admin Performance page is in the menu', () => {
  assert.match(rd('admin/js/nav.js'), /performance\.html/);
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'admin/performance.html')));
});
