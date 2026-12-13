import assert from 'node:assert/strict';
import { createCentreCache } from '../lib/centre-cache.mjs';
import { watchPublicRefresh } from '../lib/public-refresh.mjs';

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
// Concurrent refreshes coalesce, including forced refreshes during a request.
const requests = [];
const cache = createCentreCache(() => { const task = deferred(); requests.push(task); return task.promise; }, 60000, 2);
const first = cache.read('match');
assert.equal(cache.read('match'), first);
const forced = cache.read('match', { force: true });
assert.equal(cache.read('match', { force: true }), forced);
await Promise.resolve();
assert.equal(requests.length, 1);
requests[0].resolve({ score: 1 });
assert.deepEqual(await first, { score: 1 });
await new Promise(resolve => setImmediate(resolve));
assert.equal(requests.length, 2);
requests[1].resolve({ score: 2 });
assert.deepEqual(await forced, { score: 2 });
assert.deepEqual(cache.peek('match'), { score: 2 });
// An old in-flight response cannot overwrite the cache after a lineup save.
const old = cache.read('match', { force: true });
await Promise.resolve();
cache.invalidate('match');
const fresh = cache.read('match');
await Promise.resolve();
requests[3].resolve({ score: 4 });
await fresh;
requests[2].resolve({ score: 3 });
await old;
assert.deepEqual(cache.peek('match'), { score: 4 });
const recovered = createCentreCache(async (id) => id);
await recovered.read('one');
assert.equal(recovered.peek('one'), 'one');
const small = createCentreCache(async (id) => ({ id }), 60000, 2);
for (const id of ['a','b','c']) await small.read(id);
assert.equal(small.peek('a', { allowStale: true }), null);
assert.equal(small.peek('c').id, 'c');
let attempts = 0;
const failing = createCentreCache(async () => { if (++attempts === 1) throw new Error('offline'); return { ok: true }; });
await assert.rejects(failing.read('retry'));
assert.deepEqual(await failing.read('retry'), { ok: true });

// Simulate foreground/background, network reconnect and cleanup.
const doc = new EventTarget(); doc.visibilityState = 'visible';
const win = new EventTarget(); win.navigator = { onLine: true };
let tick, cleared, calls = 0;
win.setInterval = (callback, delay) => { assert.equal(delay, 30000); tick = callback; return 17; };
win.clearInterval = (id) => { cleared = id; };
const stop = watchPublicRefresh(() => calls++, { interval: 30000, win, doc });
assert.equal(calls, 0);
tick(); assert.equal(calls, 1);
doc.visibilityState = 'hidden'; tick(); win.dispatchEvent(new Event('online')); assert.equal(calls, 1);
doc.visibilityState = 'visible'; doc.dispatchEvent(new Event('visibilitychange')); assert.equal(calls, 2);
win.navigator.onLine = false; tick(); assert.equal(calls, 2);
win.navigator.onLine = true; win.dispatchEvent(new Event('online')); assert.equal(calls, 3);
win.dispatchEvent(new Event('pageshow')); assert.equal(calls, 4);
stop(); assert.equal(cleared, 17);
win.dispatchEvent(new Event('online')); doc.dispatchEvent(new Event('visibilitychange')); assert.equal(calls, 4);
console.log('Final QA: refresh recovery, concurrent requests, invalidation and cache bounds passed.');

// Notification click handling stays on the application origin.
const { readFileSync } = await import('node:fs');
const { runInNewContext } = await import('node:vm');
const listeners = {};
const opened = [];
const self = { location: { origin: 'https://touchline.example' }, addEventListener: (name, fn) => listeners[name] = fn,
  clients: { matchAll: async () => [], openWindow: async (url) => opened.push(url) } };
runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), { self, URL });
for (const url of ['/match/abc', 'https://example.net/unsafe', 'javascript:alert(1)', 'http://[']) {
  let result;
  listeners.notificationclick({ notification: { close() {}, data: { url } }, waitUntil: (promise) => { result = promise; } });
  await result;
}
assert.deepEqual(opened, ['https://touchline.example/match/abc', ...Array(3).fill('https://touchline.example/')]);
console.log('Notification destinations: same-origin and malformed-link checks passed.');
