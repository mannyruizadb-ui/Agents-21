// Outbox for finished-goods entries (PRD E3). Same rules as the estimates outbox (one name + PIN per
// batch, stored until sent, PIN wiped after 6 h, entries older than 6 h refused); see
// src/lib/entryOutbox.ts. Each save is one batch of one entry; the staff session is reused for 10
// minutes, so the PIN is asked once per batch of work, not per entry.

import { createEntryOutbox, type EntryBatch, type RejectedEntry } from '../../lib/entryOutbox';

export interface FgOutboxEntry {
  clientId: string;
  itemTypeId: string;
  packs: number;
  loose: number;
  /** Per-entry pack size override; null = the item's pack size. */
  packSizeUsed: number | null;
  note: string | null;
  /** 'own' = the person's home shift (A8 "My shift"); 'next' = the next shift. */
  shiftChoice: 'own' | 'next';
  /** When it was counted (server-clock corrected), sent as p_occurred_at. */
  enteredAt?: string;
}

export type FgBatch = EntryBatch<FgOutboxEntry>;
export type RejectedFg = RejectedEntry<FgOutboxEntry>;

/** TanStack Query keys for finished-goods reads. */
export const fgKeys = {
  all: ['finished-goods'] as const,
  shift: (shiftInstanceId: string) => ['finished-goods', 'shift', shiftInstanceId] as const,
  recent: (plantId: string) => ['finished-goods', 'mine-recent', plantId] as const,
};

export const FG_OUTBOX_KEY = 'finishedGoods.outbox.v1';
export const FG_REJECTED_KEY = 'finishedGoods.rejected.v1';

const isInt = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 0;

export function isFgEntry(v: unknown): v is FgOutboxEntry {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.clientId === 'string' &&
    typeof o.itemTypeId === 'string' &&
    isInt(o.packs) &&
    isInt(o.loose) &&
    (o.packSizeUsed === null || isInt(o.packSizeUsed)) &&
    (o.note === null || typeof o.note === 'string') &&
    (o.shiftChoice === 'own' || o.shiftChoice === 'next') &&
    (o.enteredAt === undefined || typeof o.enteredAt === 'string')
  );
}

export const fgOutbox = createEntryOutbox<FgOutboxEntry>({
  outboxKey: FG_OUTBOX_KEY,
  rejectedKey: FG_REJECTED_KEY,
  isEntry: isFgEntry,
});

const LATE_AFTER_MS = 2 * 60_000;

/** True when an entry counted at `enteredAt` is being sent more than 2 minutes later. */
export function sentLate(enteredAt: string | undefined, nowMs: number = Date.now()): boolean {
  const t = enteredAt ? Date.parse(enteredAt) : NaN;
  return !Number.isNaN(t) && nowMs - t > LATE_AFTER_MS;
}
