import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { isSignedInAs } from '../../lib/authUser';
import type { EntryOutboxApi, RecordOutcome } from '../../lib/entryOutbox';
import { scopedKey, userStore } from '../../lib/scopedStore';
import { supabase } from '../../lib/supabase';
import type { Database } from '../../types/database';
import { appErrorCode, isRetryable } from '../washroom/rpcError';
import {
  forgetSession,
  readSession,
  rememberSession,
  sessionEnd,
  validSession,
} from '../estimates/sessionCache';
import { startSessionDetailed, type OpenedSession } from '../estimates/useEstimateOutbox';
import {
  FG_OUTBOX_KEY,
  FG_REJECTED_KEY,
  fgOutbox,
  sentLate,
  type FgBatch,
  type FgOutboxEntry,
  type RejectedFg,
} from './fgOutbox';

// Sends finished-goods entries through the device outbox and shares the staff-session reuse cache
// with the estimates screen (one name + PIN covers both for the plant's reuse window, 10 minutes).
// Security H1: everything lives in the signed-in account's own storage, a flush reads only that
// account's batches and runs only while that account is signed in. One flusher per account per tab.

const RETRY_EVERY_MS = 15_000;

export type FgResult = Database['public']['CompositeTypes']['finished_goods_result'];

export const fgKeys = {
  all: ['finished-goods'] as const,
  shift: (shiftInstanceId: string) => ['finished-goods', 'shift', shiftInstanceId] as const,
};

/** Server results of entries saved in this tab (client_id → row), for the confirmation and Undo. */
const results = new Map<string, FgResult>();

function apiFor(
  userId: string,
  onSession: (staffId: string, s: OpenedSession) => void,
): EntryOutboxApi<FgOutboxEntry> {
  return {
    shouldContinue: () => isSignedInAs(userId),
    async startSession(staffId, pin) {
      const s = await startSessionDetailed(staffId, pin);
      if (s.kind === 'ok')
        onSession(staffId, { sessionId: s.sessionId, expiresAt: s.expiresAt ?? null });
      return s;
    },
    async record(entry, sessionId): Promise<RecordOutcome> {
      try {
        const res = await supabase.rpc('record_finished_goods', {
          p_item_type_id: entry.itemTypeId,
          p_packs: entry.packs,
          p_loose_pieces: entry.loose,
          p_client_id: entry.clientId,
          p_staff_session_id: sessionId,
          p_shift_choice: entry.shiftChoice,
          ...(entry.packSizeUsed !== null ? { p_pack_size_used: entry.packSizeUsed } : {}),
          ...(entry.note ? { p_note: entry.note } : {}),
          // The real counting time, so an entry sent after an outage lands on the right shift. Sent
          // only when late: on time, the server's own clock is used (a phone clock running ahead
          // would hit the 5-minute OUT_OF_RANGE_TIMESTAMP limit).
          ...(sentLate(entry.enteredAt) ? { p_occurred_at: entry.enteredAt } : {}),
        });
        if (!res.error) {
          if (res.data) results.set(entry.clientId, res.data);
          return { kind: 'saved' };
        }
        const code = appErrorCode(res.error);
        if (code === 'STAFF_SESSION_REQUIRED') return { kind: 'session' };
        return isRetryable(res.error)
          ? { kind: 'retry', error: code ?? 'NETWORK' }
          : { kind: 'rejected', errorCode: code ?? 'UNKNOWN' };
      } catch {
        return { kind: 'retry', error: 'NETWORK' };
      }
    },
  };
}

export interface FgSnapshot {
  pending: FgBatch[];
  rejected: RejectedFg[];
  needsPin: { staffId: string; error: string } | null;
}

interface UserState {
  snapshot: FgSnapshot;
  needsPin: FgSnapshot['needsPin'];
  flushing: Promise<number> | null;
}

const users = new Map<string, UserState>();
const listeners = new Set<() => void>();

function read(userId: string, needsPin: FgSnapshot['needsPin']): FgSnapshot {
  const store = userStore(userId);
  const pending = fgOutbox.readOutbox(store);
  const stuck = pending.find((b) => !b.pin && !b.sessionId);
  return {
    pending,
    rejected: fgOutbox.readRejected(store),
    needsPin:
      needsPin ??
      (stuck ? { staffId: stuck.staffId, error: stuck.lastError ?? 'PIN_NEEDED' } : null),
  };
}

function state(userId: string): UserState {
  let s = users.get(userId);
  if (!s) {
    s = { needsPin: null, flushing: null, snapshot: read(userId, null) };
    users.set(userId, s);
  }
  return s;
}

function refresh(userId: string) {
  const s = state(userId);
  s.snapshot = read(userId, s.needsPin);
  for (const l of listeners) l();
}

interface FlushContext {
  plantId: string;
  reuseMinutes: number;
  qc?: QueryClient;
}

/** Sends this account's waiting finished-goods entries (only while it is the signed-in account). */
export function flushFinishedGoods(userId: string, ctx?: FlushContext): Promise<number> {
  const s = state(userId);
  if (s.flushing) return s.flushing;
  s.flushing = (async () => {
    try {
      if (!(await isSignedInAs(userId))) return 0;
      const store = userStore(userId);
      const api = apiFor(userId, (staffId, opened) => {
        if (!ctx) return;
        const end = sessionEnd(opened.expiresAt, Date.now(), ctx.reuseMinutes);
        if (end !== null) {
          rememberSession(store, {
            userId,
            plantId: ctx.plantId,
            staffId,
            sessionId: opened.sessionId,
            expiresAt: end,
          });
        }
      });
      const r = await fgOutbox.flushOutbox(store, api);
      s.needsPin = r.needsPin;
      if (r.needsPin) forgetSession(store);
      if (ctx?.qc && (r.saved.length > 0 || r.rejected.length > 0)) {
        void ctx.qc.invalidateQueries({ queryKey: fgKeys.all });
      }
      return r.saved.length;
    } finally {
      s.flushing = null;
      refresh(userId);
    }
  })();
  return s.flushing;
}

/** How many finished-goods entries this account has waiting (for the guarded sign-out). */
export function pendingFinishedGoodsCount(userId: string): number {
  return fgOutbox.readOutbox(userStore(userId)).reduce((n, b) => n + b.entries.length, 0);
}

const LAST_STAFF_KEY = 'finishedGoods.lastStaff.v1';

export function readLastFgStaff(userId: string): string {
  try {
    return userStore(userId).getItem(LAST_STAFF_KEY) ?? '';
  } catch {
    return '';
  }
}

export interface SubmitResult {
  /** false = the device refused to store it (and it was not saved either). */
  stored: boolean;
  /** The server row when it saved right away; null = waiting on the phone (or refused). */
  result: FgResult | null;
  /** Refused by the server (e.g. the item was switched off). */
  rejectedCode: string | null;
}

export function useFgOutbox(userId: string, plantId: string, reuseMinutes: number) {
  const qc = useQueryClient();
  const subscribe = useMemo(
    () => (l: () => void) => {
      listeners.add(l);
      const onStorage = (e: StorageEvent) => {
        if (
          e.key === scopedKey(userId, FG_OUTBOX_KEY) ||
          e.key === scopedKey(userId, FG_REJECTED_KEY)
        ) {
          refresh(userId);
        }
      };
      window.addEventListener('storage', onStorage);
      return () => {
        listeners.delete(l);
        window.removeEventListener('storage', onStorage);
      };
    },
    [userId],
  );
  const getSnapshot = useCallback(() => state(userId).snapshot, [userId]);
  const snap = useSyncExternalStore(subscribe, getSnapshot);
  const hasPending = snap.pending.length > 0;
  const ctx = useMemo(() => ({ plantId, reuseMinutes, qc }), [plantId, reuseMinutes, qc]);

  useEffect(() => {
    const run = () => void flushFinishedGoods(userId, ctx);
    if (fgOutbox.readOutbox(userStore(userId)).length > 0) run();
    window.addEventListener('online', run);
    const id = hasPending ? window.setInterval(run, RETRY_EVERY_MS) : undefined;
    return () => {
      window.removeEventListener('online', run);
      if (id !== undefined) window.clearInterval(id);
    };
  }, [userId, ctx, hasPending]);

  const cachedSession = useCallback(
    (staffId: string | null, nowMs: number) =>
      validSession(readSession(userStore(userId)), nowMs, { userId, plantId, staffId }),
    [userId, plantId],
  );

  const rememberNewSession = useCallback(
    (staffId: string, opened: OpenedSession) => {
      const end = sessionEnd(opened.expiresAt, Date.now(), reuseMinutes);
      if (end !== null) {
        rememberSession(userStore(userId), {
          userId,
          plantId,
          staffId,
          sessionId: opened.sessionId,
          expiresAt: end,
        });
      }
    },
    [userId, plantId, reuseMinutes],
  );

  /** Stores one entry on the phone, then sends everything waiting. */
  const submit = useCallback(
    async (batch: FgBatch): Promise<SubmitResult> => {
      const store = userStore(userId);
      const stored = fgOutbox.addBatch(store, batch);
      try {
        store.setItem(LAST_STAFF_KEY, batch.staffId);
      } catch {
        // not remembered; asked again next time
      }
      refresh(userId);
      await flushFinishedGoods(userId, ctx);
      const clientId = batch.entries[0]?.clientId ?? '';
      const result = results.get(clientId) ?? null;
      results.delete(clientId);
      const rejected = fgOutbox.readRejected(store).find((r) => r.clientId === clientId);
      return { stored, result, rejectedCode: rejected?.errorCode ?? null };
    },
    [userId, ctx],
  );

  const retryWithPin = useCallback(
    async (staffId: string, pin: string) => {
      fgOutbox.updatePin(userStore(userId), staffId, pin);
      state(userId).needsPin = null;
      refresh(userId);
      return flushFinishedGoods(userId, ctx);
    },
    [userId, ctx],
  );

  const dismiss = useCallback(
    (clientId: string) => {
      fgOutbox.dismissRejected(userStore(userId), clientId);
      refresh(userId);
    },
    [userId],
  );

  return { ...snap, cachedSession, submit, rememberNewSession, retryWithPin, dismiss };
}
