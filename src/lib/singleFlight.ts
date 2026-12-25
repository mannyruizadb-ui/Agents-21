// One run at a time per key (review 2026-12-25, #1). The app-wide outbox flusher and the entry
// screens both call the same flush; while one is running every other caller gets that same promise,
// so two sends of one batch never overlap on this phone. (client_id already makes a second send
// harmless on the server; this keeps the phone from doing it at all.)

export interface SingleFlight<K, T> {
  (key: K, run: () => Promise<T>): Promise<T>;
  /** True while a run for `key` is in flight (a new caller would join it). */
  running(key: K): boolean;
}

export function createSingleFlight<K, T>(): SingleFlight<K, T> {
  const inFlight = new Map<K, Promise<T>>();
  const flight = (key: K, run: () => Promise<T>): Promise<T> => {
    const running = inFlight.get(key);
    if (running) return running;
    const p = (async () => {
      try {
        return await run();
      } finally {
        inFlight.delete(key);
      }
    })();
    inFlight.set(key, p);
    return p;
  };
  return Object.assign(flight, { running: (key: K) => inFlight.has(key) });
}
