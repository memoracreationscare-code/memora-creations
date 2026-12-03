'use strict';

/*
  Per-ACCOUNT login lock.

  The server already limits each IP address (30 tries / 15 min). That does not stop someone who
  spreads guesses for ONE account across many IPs. This adds a lock on the account itself:
  after too many wrong passwords / 2-step codes the account is paused for 15 minutes, whoever
  is asking. A correct login clears the count. Customers can still use "Forgot password".

  Kept in memory (one Render instance); a restart simply forgets the counts.
*/

const WINDOW_MS = 15 * 60 * 1000;
const MAX_KEYS = 5000;
const store = new Map(); // key -> { fails, first }

function keyOf(kind, id) {
  return kind + ':' + String(id || '').trim().toLowerCase().slice(0, 150);
}

function current(key, now) {
  const e = store.get(key);

  if (!e) return null;
  if (now - e.first >= WINDOW_MS) { store.delete(key); return null; }

  return e;
}

/* Returns the minutes left if the account is locked, else 0. */
function lockedMinutes(kind, id, max, now = Date.now()) {
  const e = current(keyOf(kind, id), now);

  return e && e.fails >= max ? Math.max(1, Math.ceil((WINDOW_MS - (now - e.first)) / 60000)) : 0;
}

function recordFailure(kind, id, now = Date.now()) {
  const key = keyOf(kind, id);
  const e = current(key, now);

  if (e) { e.fails += 1; return e.fails; }

  if (store.size >= MAX_KEYS) {
    for (const [k, v] of store) if (now - v.first >= WINDOW_MS) store.delete(k);
    if (store.size >= MAX_KEYS) store.clear();
  }

  store.set(key, { fails: 1, first: now });

  return 1;
}

function clear(kind, id) {
  store.delete(keyOf(kind, id));
}

function reset() { store.clear(); }

module.exports = { lockedMinutes, recordFailure, clear, reset, WINDOW_MS };
