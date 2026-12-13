export function createCentreCache(load, maxAge = 20_000, maxEntries = 24) {
  const cache = new Map();
  const pending = new Map();
  const queuedRefreshes = new Map();
  function peek(id, { allowStale = false } = {}) {
    const entry = cache.get(id);
    return entry && (allowStale || Date.now() - entry.at < maxAge) ? entry.data : null;
  }
  function read(id, { force = false } = {}) {
    if (pending.has(id)) {
      const request = pending.get(id);
      if (!force) return request;
      if (!queuedRefreshes.has(id)) {
        const queued = request.catch(() => null).then(() => {
          // Invalidation may have detached this request and started a new one.
          if (queuedRefreshes.get(id) !== queued) return read(id);
          queuedRefreshes.delete(id);
          return read(id, { force: true });
        });
        queuedRefreshes.set(id, queued);
      }
      return queuedRefreshes.get(id);
    }
    const cached = !force && peek(id);
    if (cached) return Promise.resolve(cached);
    const request = Promise.resolve().then(() => load(id)).then((data) => {
      if (data && pending.get(id) === request) {
        cache.delete(id);
        cache.set(id, { data, at: Date.now() });
        if (cache.size > maxEntries) cache.delete(cache.keys().next().value);
      }
      return data;
    }).finally(() => { if (pending.get(id) === request) pending.delete(id); });
    pending.set(id, request);
    return request;
  }
  function invalidate(id) {
    cache.delete(id);
    pending.delete(id);
    queuedRefreshes.delete(id);
  }
  return { peek, read, invalidate };
}
