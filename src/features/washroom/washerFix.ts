// Fix a washer load (owner 2026-12-25): pure helpers. The server is the judge (void_washer_load,
// add_missed_washer_load); these only keep the screen from offering what it would refuse.
//  - Owner: any time in the last 30 days.
//  - Manager: a start time inside the washroom's running shift, or a shift that ended in the last
//    5 hours (app.correction_window). Times are offered per shift, so a gap between shifts (which the
//    server refuses) can never be picked.
// No PIN: the signed-in account is the attribution (entry PINs were dropped 2026-11-07).

/** Must match app.correction_window() in supabase/migrations/20261225193051_add_washer_load_corrections.sql. */
export const CORRECTION_HOURS = 5;
export const OWNER_DAYS = 30;
const MIN = 60_000;
/** Keeps the edge choices inside the window when the save reaches the server a little later. */
const MARGIN = MIN;

export interface ShiftSpan {
  id: string;
  starts_at: string;
  ends_at: string;
}

export interface ShiftChoices {
  shift: ShiftSpan;
  /** Start times (epoch ms), newest first. */
  times: number[];
}

/**
 * Shifts a manager may still add a load into: started, and ending more than 5 h ago is too late.
 * Newest shift first.
 */
export function fixableShifts(shifts: readonly ShiftSpan[], nowMs: number): ShiftSpan[] {
  return shifts
    .filter((s) => {
      const start = Date.parse(s.starts_at);
      const end = Date.parse(s.ends_at);
      if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return false;
      return start <= nowMs && end + CORRECTION_HOURS * 60 * MIN > nowMs + MARGIN;
    })
    .sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at));
}

/**
 * The manager's start-time choices, per shift, every `stepMin` minutes, newest first. A running
 * shift starts at "now" (rounded down to the minute); an ended shift at its last step before the end.
 * The shift's first minute is excluded by the margin, its end is excluded (the server's shift
 * lookup is starts_at <= t < ends_at).
 */
export function managerTimeChoices(
  shifts: readonly ShiftSpan[],
  nowMs: number,
  stepMin = 5,
): ShiftChoices[] {
  const step = stepMin * MIN;
  const out: ShiftChoices[] = [];
  for (const shift of fixableShifts(shifts, nowMs)) {
    const start = Date.parse(shift.starts_at) + MARGIN;
    const end = Date.parse(shift.ends_at) - MARGIN;
    const top = Math.min(Math.floor(nowMs / MIN) * MIN, end);
    if (top < start) continue;
    const times = [top];
    for (let t = Math.floor(top / step) * step; t >= start; t -= step) {
      if (t < (times[times.length - 1] ?? Infinity)) times.push(t);
    }
    out.push({ shift, times });
  }
  return out;
}

/** The earliest time the owner may pick (30 days back, with a minute of margin). */
export function ownerWindowStart(nowMs: number): number {
  return nowMs - OWNER_DAYS * 24 * 60 * MIN + MARGIN;
}

/** Is an owner-typed time (epoch ms) acceptable: inside the last 30 days and not in the future? */
export function ownerTimeOk(ms: number, nowMs: number = Date.now()): boolean {
  return !Number.isNaN(ms) && ms >= ownerWindowStart(nowMs) && ms <= nowMs;
}

/**
 * The default start time: the choice closest to `target` (a missed tap's time, else 10 minutes
 * ago — a tap is usually just missed). Null when there is nothing to choose.
 */
export function defaultChoice(
  choices: readonly number[],
  nowMs: number,
  target: number = nowMs - 10 * MIN,
): number | null {
  let best: number | null = null;
  for (const c of choices)
    if (best === null || Math.abs(c - target) < Math.abs(best - target)) best = c;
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
type Preset = Exclude<RemoveReason, 'other'>;

const STORED: Record<Preset, string> = {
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

/** How a stored reason is shown: a translated preset, the station's Undo, or the typed text. */
export function reasonView(
  stored: string | null | undefined,
): { kind: 'preset'; key: Preset } | { kind: 'undo' } | { kind: 'text'; text: string } | null {
  if (!stored) return null;
  for (const [k, v] of Object.entries(STORED)) {
    if (v === stored) return { kind: 'preset', key: k as Preset };
  }
  if (stored === 'undo') return { kind: 'undo' };
  return { kind: 'text', text: stored };
}

export type FixAction = 'add' | 'remove';

/**
 * Message key for a refused correction: plain words and what to do next. The manager wording points
 * at the owner (the owner can fix 30 days back); the owner's own wording doesn't.
 */
export function fixErrorKey(
  action: FixAction,
  code: string | null,
  detail: string | null | undefined,
  isOwner: boolean,
): string | null {
  if (code === 'VALIDATION_FAILED' && detail?.startsWith('queue_item_id')) {
    return 'washerFix.errors.queueItemDone';
  }
  if (code === 'VALIDATION_FAILED' && detail?.startsWith('wash_group_id: does not match')) {
    return 'washerFix.errors.queueItemGroup';
  }
  switch (code) {
    case 'OUT_OF_RANGE_TIMESTAMP':
      if (isOwner)
        return action === 'add' ? 'washerFix.errors.ownerTime' : 'washerFix.errors.ownerTooOld';
      return 'washerFix.errors.outOfRange';
    case 'NOT_AUTHORIZED':
      return isOwner ? 'errors.notAuthorized' : 'washerFix.errors.notAuthorized';
    default:
      return null;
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

/** Epoch ms → the value of a datetime-local box (the device's local time, to the minute). */
export function toLocalInput(ms: number): string {
  return new Date(ms - new Date(ms).getTimezoneOffset() * MIN).toISOString().slice(0, 16);
}
