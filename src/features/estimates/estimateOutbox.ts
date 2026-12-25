// Outbox for soil estimates (owner 2026-11-04: one PIN for the batch; offline entries send later
// without asking for the PIN again). The algorithm, and the reasons for each rule, live in
// src/lib/entryOutbox.ts (shared with finished goods); this module binds it to the estimate entry
// shape and the estimates storage keys, and keeps the names the estimates screen already uses.

import {
  createEntryOutbox,
  ENTRY_MAX_AGE_MS,
  PIN_MAX_AGE_MS,
  type EntryBatch,
  type EntryFlushReport,
  type EntryOutboxApi,
  type RecordOutcome,
  type RejectedEntry,
  type SessionOutcome,
  type SweepReport,
} from '../../lib/entryOutbox';
import type { EstimateUnit } from './estimateMath';

export { ENTRY_MAX_AGE_MS, PIN_MAX_AGE_MS };
export type { RecordOutcome, SessionOutcome, SweepReport };

export interface OutboxEntry {
  clientId: string;
  washGroupId: string;
  qty: number;
  unit: EstimateUnit;
  /** When the estimate was made (server-clock corrected), sent as p_entered_at. */
  enteredAt?: string;
}

export type OutboxBatch = EntryBatch<OutboxEntry>;
export type RejectedEstimate = RejectedEntry<OutboxEntry>;
export type OutboxApi = EntryOutboxApi<OutboxEntry>;
export type FlushReport = EntryFlushReport<OutboxEntry>;

// Key names inside the signed-in user's scoped store (plantboard.<userId>.<name>, security H1).
export const OUTBOX_KEY = 'estimates.outbox.v1';
export const REJECTED_ESTIMATES_KEY = 'estimates.rejected.v1';

function isEntry(v: unknown): v is OutboxEntry {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.clientId === 'string' &&
    typeof o.washGroupId === 'string' &&
    typeof o.qty === 'number' &&
    (o.unit === 'load' || o.unit === 'basket' || o.unit === 'bin') &&
    (o.enteredAt === undefined || typeof o.enteredAt === 'string')
  );
}

const box = createEntryOutbox<OutboxEntry>({
  outboxKey: OUTBOX_KEY,
  rejectedKey: REJECTED_ESTIMATES_KEY,
  isEntry,
});

export const readOutbox = box.readOutbox;
export const readRejectedEstimates = box.readRejected;
export const dismissRejectedEstimate = box.dismissRejected;
export const addBatch = box.addBatch;
export const updatePin = box.updatePin;
export const sweepOutbox = box.sweepOutbox;
export const flushOutbox = box.flushOutbox;
