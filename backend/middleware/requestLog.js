'use strict';

/*
  Request id + latency monitor.
  - Every API request gets an id (X-Request-Id) so one customer problem can be
    found in the Render logs.
  - Only SLOW (> SLOW_MS) or FAILED (5xx) requests are written to the log, as one
    JSON line each, so the free log stays small and searchable.
  - The last N request times are kept in memory so the owner can see the
    average and the p95 ("19 out of 20 requests are faster than this") in
    Admin -> Performance. Nothing is stored in the database and no customer
    data is kept: only path (without query), status and milliseconds.
*/

const crypto = require('crypto');

const SLOW_MS = Number(process.env.SLOW_REQUEST_MS) || 1500;
const KEEP = 1000;

const samples = []; // { t, ms, status, route }
const startedAt = Date.now();

function routeOf(req) {
  const p = String(req.baseUrl || '') + String(req.route?.path || '');
  if (p) return p.slice(0, 80);
  return String(req.originalUrl || req.url || '')
    .split('?')[0]
    .replace(/[0-9a-f]{24}/gi, ':id')
    .slice(0, 80);
}

function record(sample) {
  samples.push(sample);
  if (samples.length > KEEP) samples.shift();
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const i = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, i)];
}

function summarize(list) {
  const times = list.map(s => s.ms).sort((a, b) => a - b);
  const sum = times.reduce((a, b) => a + b, 0);
  return {
    count: times.length,
    avg: times.length ? Math.round(sum / times.length) : 0,
    p50: Math.round(percentile(times, 50)),
    p95: Math.round(percentile(times, 95)),
    max: Math.round(times[times.length - 1] || 0)
  };
}

function stats() {
  const byRoute = new Map();
  for (const s of samples) {
    if (!byRoute.has(s.route)) byRoute.set(s.route, []);
    byRoute.get(s.route).push(s);
  }

  const routes = [...byRoute.entries()]
    .map(([route, list]) => ({ route, ...summarize(list), errors: list.filter(x => x.status >= 500).length }))
    .sort((a, b) => b.p95 - a.p95)
    .slice(0, 15);

  return {
    since: new Date(startedAt).toISOString(),
    slowMs: SLOW_MS,
    overall: summarize(samples),
    slow: samples.filter(s => s.ms > SLOW_MS).length,
    errors: samples.filter(s => s.status >= 500).length,
    routes
  };
}

function requestLog(req, res, next) {
  const id = String(req.headers['x-request-id'] || '').replace(/[^\w-]/g, '').slice(0, 40) ||
    crypto.randomBytes(6).toString('hex');
  req.id = id;
  res.set('X-Request-Id', id);

  const start = process.hrtime.bigint();

  res.on('finish', () => {
    try {
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      const route = routeOf(req);
      // The health ping from the keep-awake job would hide real numbers.
      if (/^\/api\/health/.test(req.originalUrl || '')) return;

      record({ t: Date.now(), ms, status: res.statusCode, route });

      if (ms > SLOW_MS || res.statusCode >= 500) {
        console.log(JSON.stringify({
          level: res.statusCode >= 500 ? 'error' : 'warn',
          msg: res.statusCode >= 500 ? 'request failed' : 'slow request',
          id,
          method: req.method,
          route,
          status: res.statusCode,
          ms: Math.round(ms)
        }));
      }
    } catch (_) {
      /* logging must never break a request */
    }
  });

  next();
}

function reset() {
  samples.length = 0;
}

module.exports = { requestLog, stats, reset, percentile };
