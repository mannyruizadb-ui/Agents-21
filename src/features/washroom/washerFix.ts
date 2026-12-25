// Washer load corrections (owner 2026-12-25): pure helpers for "Fix a washer load". The server is
// the judge (void_washer_load / add_missed_washer_load); these only keep the screen from offering
// what it would refuse. Managers: loads of the running washroom shift, or of a shift that ended in
// the last 5 hours (app.correction_window). Owner: the last 30 days.

export const CORRECTION_HOURS = 5;
export const OWNER_DAYS = 30;
const MIN = 60_000;

export interface ShiftSpan {
  starts_at: string;
  ends_at: string;
}

/**
 * The earliest start time a missed load may have, or null when a manager has no shift to fix
 * (no washroom shift running or ended in the last 5 h). A minute of margin keeps the earliest
 * choice inside the window when it is sent a little later.
 */
export function addWindowStart(
  nowMs: number,
  isOwner: boolean,
  shifts: readonly ShiftSpan[],
): number | null {
  if (isOwner) return nowMs - OWNER_DAYS * 24 * 60 * MIN + MIN;
  let earliest: number | null = null;
  for (const s of shifts) {
    const start = Date.parse(s.starts_at);
    const end = Date.parse(s.ends_at);
    if (Number.isNaN(start) || Number.isNaN(end)) continue;
    if (start > nowMs || end + CORRECTION_HOURS * 60 * MIN <= nowMs + MIN) continue;
    if (earliest === null || start < earliest) earliest = start;
  }
  return earliest === null ? null : earliest + MIN;
}

/** Start-time choices every `stepMin` minutes, newest first: now, then back to the window start. */
export function timeChoices(startMs: number, nowMs: number, stepMin = 5): number[] {
  if (startMs > nowMs) return [];
  const step = stepMin * MIN;
  const out = [Math.floor(nowMs / MIN) * MIN];
  for (let t = Math.floor(nowMs / step) * step; t >= startMs; t -= step) {
    if (t < (out[out.length - 1] ?? Infinity)) out.push(t);
  }
  return out;
}

/** The default start time: the choice closest to 10 minutes ago (a tap is usually just missed). */
export function defaultChoice(choices: readonly number[], nowMs: number): number | null {
  if (choices.length === 0) return null;
  const target = nowMs - 10 * MIN;
  let best = choices[0] as number;
  for (const c of choices) if (Math.abs(c - target) < Math.abs(best - target)) best = c;
  return best;
}

export interface LoadLike {
  voided_at: string | null;
  fixable_until: string | null;
}

/** Can this load still be removed (not voided, and inside the caller's window)? */
export function canRemove(load: LoadLike, nowMs: number): boolean {
  if (load.voided_at || !load.fixable_until) return false;
  const until = Date.parse(load.fixable_until);
  return !Number.isNaN(until) && until > nowMs;
}

/** Why a load is removed. Presets are stored in English (one history for everyone). */
export const REMOVE_REASONS = ['mistake', 'wrongWasher', 'wrongGroup', 'other'] as const;
export type RemoveReason = (typeof REMOVE_REASONS)[number];

const STORED: Record<Exclude<RemoveReason, 'other'>, string> = {
  mistake: 'Tapped by mistake',
  wrongWasher: 'Wrong washer',
  wrongGroup: 'Wrong wash group',
};

export const REASON_MAX = 200;

/** The text sent as p_reason, or null when "Something else" has no words (1–200 chars). */
export function reasonToSend(reason: RemoveReason | null, other: string): string | null {
  if (!reason) return null;
  if (reason !== 'other') return STORED[reason];
  const s = other
    // eslint-disable-next-line no-control-regex -- the server refuses control characters
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return s.length >= 1 && s.length <= REASON_MAX ? s : null;
}

/** A stored reason back to its preset (to show it translated), or null for free text. */
export function presetOf(stored: string | null | undefined): Exclude<RemoveReason, 'other'> | null {
  for (const [k, v] of Object.entries(STORED)) {
    if (v === stored) return k as Exclude<RemoveReason, 'other'>;
  }
  return null;
}

/** Message key for a refused correction (plain words; what to do next). */
export function fixErrorKey(code: string | null, detail?: string | null): string {
  // The queue item went done or cancelled (or isn't this washer's) after the screen loaded.
  if (code === 'VALIDATION_FAILED' && detail?.startsWith('queue_item_id')) {
    return 'washerFix.errors.queueItemDone';
  }
  if (code === 'VALIDATION_FAILED' && detail?.startsWith('wash_group_id: does not match')) {
    return 'washerFix.errors.queueItemGroup';
  }
  switch (code) {
    case 'OUT_OF_RANGE_TIMESTAMP':
      return 'washerFix.errors.outOfRange';
    case 'NOT_AUTHORIZED':
      return 'washerFix.errors.notAuthorized';
    case 'STAFF_SESSION_REQUIRED':
      return 'errors.pinAgain';
    case 'VALIDATION_FAILED':
      return 'washerFix.errors.validation';
    default:
      return '';
  }
}

/** A queue row as far as the "Counts for queue item" picker cares. */
export interface QueueLike {
  id: string;
  status: string;
  wash_group_id: string;
}

/** OPEN queue items of the chosen wash group, in queue order (the server re-checks on save). */
export function queueMatches<Q extends QueueLike>(queue: readonly Q[], groupId: string): Q[] {
  if (!groupId) return [];
  return queue.filter(
    (q) => q.wash_group_id === groupId && (q.status === 'queued' || q.status === 'in_progress'),
  );
}

/**
 * The picked queue item. `choice` undefined = the person hasn't touched the picker: exactly one match
 * is preselected, otherwise none. A choice that is no longer open falls back to none.
 */
export function pickedQueueItem(matches: readonly QueueLike[], choice: string | undefined): string {
  if (choice === undefined) return matches.length === 1 ? (matches[0]?.id ?? '') : '';
  return matches.some((m) => m.id === choice) ? choice : '';
}
