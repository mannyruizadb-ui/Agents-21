import { describe, expect, it } from 'vitest';
import { createSingleFlight } from './singleFlight';

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('createSingleFlight', () => {
  it('runs once while a run for the same key is in flight', async () => {
    const flight = createSingleFlight<string, number>();
    const d = deferred<number>();
    let runs = 0;
    const run = () => {
      runs += 1;
      return d.promise;
    };
    const a = flight('u1', run);
    const b = flight('u1', run);
    expect(a).toBe(b);
    expect(runs).toBe(1);
    expect(flight.running('u1')).toBe(true);
    d.resolve(3);
    await expect(a).resolves.toBe(3);
    expect(flight.running('u1')).toBe(false);
  });

  it('keeps keys (accounts) apart', () => {
    const flight = createSingleFlight<string, number>();
    let runs = 0;
    const run = () => {
      runs += 1;
      return new Promise<number>(() => {});
    };
    void flight('u1', run);
    void flight('u2', run);
    expect(runs).toBe(2);
  });

  it('starts a new run after the last one ends, even when it failed', async () => {
    const flight = createSingleFlight<string, number>();
    await expect(flight('u1', () => Promise.reject(new Error('x')))).rejects.toThrow('x');
    await expect(flight('u1', () => Promise.resolve(2))).resolves.toBe(2);
  });
});
