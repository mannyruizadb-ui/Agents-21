import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { isSignedInAs } from '../../lib/authUser';
import type { EntryOutboxApi, RecordOutcome } from '../../lib/entryOutbox';
import { scopedKey, userStore, type KeyValueStore } from '../../lib/scopedStore';
import { createSingleFlight } from '../../lib/singleFlight';
import { settleReplacements, type Replacement } from './fixFlow';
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
  fgKeys,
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

export { fgKeys };

export type FgResult = Database['public']['CompositeTypes']['finished_goods_result'];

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
  /** Replacements whose new entry saved but whose old entry could not be removed. */
  replaceFailed: number;
}

// "Remove and enter again" (review 2026-12-25, #6): the old entry is voided only AFTER its
// replacement is saved, so Cancel, no signal or a refused entry never lose the count. The pair is
// kept on the phone until settled: new entry saved → void the old one; new entry refused → keep the
// old one; void refused (e.g. no longer allowed) → flagged for the screen to say "tell the owner".
const REPLACE_KEY = 'finishedGoods.replace.v1';

function isReplacement(v: unknown): v is Replacement {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.clientId === 'string' &&
    typeof o.voidId === 'string' &&
    typeof o.reason === 'string' &&
    (o.failed === undefined || typeof o.failed === 'boolean')
  );
}

function readReplacements(store: KeyValueStore): Replacement[] {
  try {
    const v: unknown = JSON.parse(store.getItem(REPLACE_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter(isReplacement) : [];
  } catch {
    return [];
  }
}

function writeReplacements(store: KeyValueStore, list: Replacement[]) {
  try {
    store.setItem(REPLACE_KEY, JSON.stringify(list));
  } catch {
    // kept in memory only; at worst the old entry stays and is fixed by hand
  }
}

async function voidOnServer(r: Replacement): Promise<'ok' | 'retry' | 'refused'> {
  try {
    const res = await supabase.rpc('void_finished_goods', { p_id: r.voidId, p_reason: r.reason });
    if (!res.error) return 'ok';
    return isRetryable(res.error) ? 'retry' : 'refused';
  } catch {
    return 'retry';
  }
}

interface UserState {
  snapshot: FgSnapshot;
  needsPin: FgSnapshot['needsPin'];
}

const users = new Map<string, UserState>();
/** One flush per account at a time, shared by the app-wide flusher and the screen. */
const flight = createSingleFlight<string, number>();
const listeners = new Set<() => void>();

function read(userId: string, needsPin: FgSnapshot['needsPin']): FgSnapshot {
  const store = userStore(userId);
  const pending = fgOutbox.readOutbox(store);
  const stuck = pending.find((b) => !b.pin && !b.sessionId);
  return {
    pending,
    rejected: fgOutbox.readRejected(store),
    replaceFailed: readReplacements(store).filter((r) => r.failed).length,
    needsPin:
      needsPin ??
      (stuck ? { staffId: stuck.staffId, error: stuck.lastError ?? 'PIN_NEEDED' } : null),
  };
}

function state(userId: string): UserState {
  let s = users.get(userId);
  if (!s) {
    s = { needsPin: null, snapshot: read(userId, null) };
    users.set(userId, s);
  }
  return s;
}

function refresh(userId: string) {
  const s = state(userId);
  s.snapshot = read(userId, s.needsPin);
  for (const l of listeners) l();
}

export interface FlushContext {
  plantId: string;
  reuseMinutes: number;
  qc?: QueryClient;
}

/** Sends this account's waiting finished-goods entries (only while it is the signed-in account). */
export function flushFinishedGoods(userId: string, ctx?: FlushContext): Promise<number> {
  return flight(userId, async () => {
    const s = state(userId);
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
      const replacements = readReplacements(store);
      if (replacements.length > 0 && (await isSignedInAs(userId))) {
        const waiting = new Set(
          fgOutbox.readOutbox(store).flatMap((b) => b.entries.map((e) => e.clientId)),
        );
        const refused = new Set(fgOutbox.readRejected(store).map((x) => x.clientId));
        writeReplacements(
          store,
          await settleReplacements(replacements, waiting, refused, voidOnServer),
        );
      }
      s.needsPin = r.needsPin;
      if (r.needsPin) forgetSession(store);
      if (ctx?.qc && (r.saved.length > 0 || r.rejected.length > 0 || replacements.length > 0)) {
        void ctx.qc.invalidateQueries({ queryKey: fgKeys.all });
      }
      return r.saved.length;
    } finally {
      refresh(userId);
    }
  });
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

/** This account's waiting / refused entries and PIN state, live across screens and tabs. */
export function useFgSnapshot(userId: string): FgSnapshot {
  const subscribe = useMemo(
    () => (l: () => void) => {
      listeners.add(l);
      const onStorage = (e: StorageEvent) => {
        if (
          e.key === scopedKey(userId, FG_OUTBOX_KEY) ||
          e.key === scopedKey(userId, FG_REJECTED_KEY) ||
          e.key === scopedKey(userId, REPLACE_KEY)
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
  return snap;
}

export function useFgOutbox(userId: string, plantId: string, reuseMinutes: number) {
  const qc = useQueryClient();
  const snap = useFgSnapshot(userId);
  const ctx = useMemo(() => ({ plantId, reuseMinutes, qc }), [plantId, reuseMinutes, qc]);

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
    async (
      batch: FgBatch,
      replaces?: { voidId: string; reason: string },
    ): Promise<SubmitResult> => {
      const store = userStore(userId);
      const stored = fgOutbox.addBatch(store, batch);
      const clientIdOf = batch.entries[0]?.clientId;
      if (stored && replaces && clientIdOf) {
        writeReplacements(store, [
          ...readReplacements(store),
          { clientId: clientIdOf, voidId: replaces.voidId, reason: replaces.reason },
        ]);
      }
      try {
        store.setItem(LAST_STAFF_KEY, batch.staffId);
      } catch {
        // not remembered; asked again next time
      }
      refresh(userId);
      // A flush already running read the outbox before this batch was added: run once more.
      const joined = flight.running(userId);
      await flushFinishedGoods(userId, ctx);
      if (joined) await flushFinishedGoods(userId, ctx);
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

  const clearReplaceFailed = useCallback(() => {
    const store = userStore(userId);
    writeReplacements(
      store,
      readReplacements(store).filter((r) => !r.failed),
    );
    refresh(userId);
  }, [userId]);

  return {
    ...snap,
    cachedSession,
    submit,
    rememberNewSession,
    retryWithPin,
    dismiss,
    clearReplaceFailed,
  };
}
