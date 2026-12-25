import { describe, expect, it } from 'vitest';
import { memoryStore } from '../../lib/scopedStore';
import { ENTRY_MAX_AGE_MS, PIN_MAX_AGE_MS } from '../../lib/entryOutbox';
import {
  FG_OUTBOX_KEY,
  fgOutbox,
  isFgEntry,
  sentLate,
  type FgBatch,
  type FgOutboxEntry,
} from './fgOutbox';

const entry = (over: Partial<FgOutboxEntry> = {}): FgOutboxEntry => ({
  clientId: 'c1',
  itemTypeId: 'napkins',
  packs: 7,
  loose: 34,
  packSizeUsed: null,
  note: null,
  shiftChoice: 'own',
  enteredAt: new Date().toISOString(),
  ...over,
});

const batch = (over: Partial<FgBatch> = {}): FgBatch => ({
  batchId: 'b1',
  staffId: 's1',
  pin: '1234',
  sessionId: null,
  entries: [entry()],
  createdAt: new Date().toISOString(),
  lastError: null,
  ...over,
});

describe('isFgEntry', () => {
  it('accepts a valid entry and refuses bad shapes', () => {
    expect(isFgEntry(entry())).toBe(true);
    expect(isFgEntry(entry({ packSizeUsed: 80, note: 'short pack', shiftChoice: 'next' }))).toBe(
      true,
    );
    expect(isFgEntry({ ...entry(), packs: 1.5 })).toBe(false);
    expect(isFgEntry({ ...entry(), loose: -1 })).toBe(false);
    expect(isFgEntry({ ...entry(), shiftChoice: 'previous' })).toBe(false);
    expect(isFgEntry(null)).toBe(false);
  });
});

describe('finished-goods outbox', () => {
  it('stores before sending, and survives a reload (re-read from storage)', () => {
    const store = memoryStore();
    expect(fgOutbox.addBatch(store, batch())).toBe(true);
    expect(store.getItem(FG_OUTBOX_KEY)).toContain('napkins');
    expect(fgOutbox.readOutbox(store)[0]?.entries[0]?.packs).toBe(7);
  });

  it('offline: keeps the entry; online: opens a session with the stored PIN and sends', async () => {
    const store = memoryStore();
    fgOutbox.addBatch(store, batch());
    const offline = await fgOutbox.flushOutbox(store, {
      startSession: async () => ({ kind: 'retry', error: 'NETWORK' }),
      record: async () => ({ kind: 'saved' }),
    });
    expect(offline.remaining).toHaveLength(1);

    const sent: string[] = [];
    const online = await fgOutbox.flushOutbox(store, {
      startSession: async (_s, pin) => ({ kind: 'ok', sessionId: `sess-${pin}` }),
      record: async (e, sid) => {
        sent.push(`${e.clientId}@${sid}`);
        return { kind: 'saved' };
      },
    });
    expect(sent).toEqual(['c1@sess-1234']);
    expect(online.remaining).toHaveLength(0);
    // The PIN is gone with the batch.
    expect(store.getItem(FG_OUTBOX_KEY)).not.toContain('1234');
  });

  it('a refused entry moves to the refused list with its code', async () => {
    const store = memoryStore();
    fgOutbox.addBatch(store, batch({ sessionId: 'open' }));
    await fgOutbox.flushOutbox(store, {
      startSession: async () => ({ kind: 'ok', sessionId: 'x' }),
      record: async () => ({ kind: 'rejected', errorCode: 'VALIDATION_FAILED' }),
    });
    expect(fgOutbox.readRejected(store)).toMatchObject([
      { clientId: 'c1', errorCode: 'VALIDATION_FAILED' },
    ]);
    fgOutbox.dismissRejected(store, 'c1');
    expect(fgOutbox.readRejected(store)).toEqual([]);
  });

  it('a wrong PIN is dropped and the batch waits for it (never retried)', async () => {
    const store = memoryStore();
    fgOutbox.addBatch(store, batch());
    let tries = 0;
    const api = {
      startSession: async () => {
        tries += 1;
        return { kind: 'pin' as const, error: 'PIN_INVALID' };
      },
      record: async () => ({ kind: 'saved' as const }),
    };
    const r = await fgOutbox.flushOutbox(store, api);
    expect(r.needsPin).toEqual({ staffId: 's1', error: 'PIN_INVALID' });
    await fgOutbox.flushOutbox(store, api);
    expect(tries).toBe(1);
  });

  it('6-hour limits: old entries are refused, old PINs wiped', () => {
    const now = Date.now();
    const store = memoryStore();
    const old = new Date(now - ENTRY_MAX_AGE_MS - 1000).toISOString();
    fgOutbox.addBatch(store, batch({ entries: [entry({ enteredAt: old })] }));
    const pinOld = new Date(now - PIN_MAX_AGE_MS - 1000).toISOString();
    fgOutbox.addBatch(
      store,
      batch({
        batchId: 'b2',
        pinStoredAt: pinOld,
        entries: [entry({ clientId: 'c2', enteredAt: new Date(now).toISOString() })],
      }),
    );
    const r = fgOutbox.sweepOutbox(store, now);
    expect(r).toEqual({ tooOld: 1, pinsWiped: 1 });
    expect(fgOutbox.readRejected(store)[0]?.errorCode).toBe('OUT_OF_RANGE_TIMESTAMP');
    expect(fgOutbox.readOutbox(store)[0]?.pin).toBe('');
  });
});

describe('sentLate', () => {
  it('only entries sent more than 2 minutes after counting carry their own time', () => {
    const now = Date.parse('2026-12-25T12:00:00Z');
    expect(sentLate('2026-12-25T11:59:00Z', now)).toBe(false);
    expect(sentLate('2026-12-25T11:57:00Z', now)).toBe(true);
    expect(sentLate(undefined, now)).toBe(false);
  });
});
