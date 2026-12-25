import { describe, expect, it } from 'vitest';
import {
  canRemove,
  defaultChoice,
  fixableShifts,
  fixErrorKey,
  managerTimeChoices,
  ownerTimeOk,
  pickedQueueItem,
  queueMatches,
  reasonToSend,
  reasonView,
  type ShiftSpan,
} from './washerFix';

const H = 3_600_000;
const M = 60_000;
const NOW = Date.parse('2026-12-25T12:02:30Z');
const iso = (ms: number) => new Date(ms).toISOString();
const shift = (id: string, startMs: number, endMs: number): ShiftSpan => ({
  id,
  starts_at: iso(startMs),
  ends_at: iso(endMs),
});

describe('manager time window', () => {
  const running = shift('run', NOW - 2 * H, NOW + 6 * H);
  const endedRecently = shift('prev', NOW - 10 * H, NOW - 2 * H);
  const endedLongAgo = shift('old', NOW - 20 * H, NOW - 6 * H);
  const future = shift('next', NOW + 6 * H, NOW + 14 * H);

  it('keeps the running shift and shifts that ended in the last 5 hours, newest first', () => {
    const ids = fixableShifts([endedLongAgo, endedRecently, future, running], NOW).map((s) => s.id);
    expect(ids).toEqual(['run', 'prev']);
  });

  it('drops a shift whose 5 hours are nearly up (a minute of margin)', () => {
    const edge = shift('edge', NOW - 13 * H, NOW - 5 * H + 30_000);
    expect(fixableShifts([edge], NOW)).toEqual([]);
  });

  it('offers nothing when no shift qualifies', () => {
    expect(managerTimeChoices([endedLongAgo, future], NOW)).toEqual([]);
  });

  it('starts the running shift at now and steps back every 5 minutes inside the shift', () => {
    const times = managerTimeChoices([running], NOW)[0]?.times ?? [];
    expect(times.slice(0, 3)).toEqual([
      Date.parse('2026-12-25T12:02:00Z'),
      Date.parse('2026-12-25T12:00:00Z'),
      Date.parse('2026-12-25T11:55:00Z'),
    ]);
    expect(Math.min(...times)).toBeGreaterThan(Date.parse(running.starts_at));
    expect(times.every((t) => t <= NOW)).toBe(true);
  });

  it('keeps an ended shift strictly inside its start and end (no gap, no end minute)', () => {
    const choices = managerTimeChoices([running, endedRecently], NOW);
    const prev = choices.find((c) => c.shift.id === 'prev')?.times ?? [];
    expect(prev.length).toBeGreaterThan(0);
    const start = Date.parse(endedRecently.starts_at);
    const end = Date.parse(endedRecently.ends_at);
    expect(prev.every((t) => t > start && t < end)).toBe(true);
  });

  it('defaults to about 10 minutes ago, or to the missed tap', () => {
    const times = managerTimeChoices([running], NOW).flatMap((c) => c.times);
    // 10 min ago = 11:52:30, halfway between 11:50 and 11:55: the newer one wins.
    expect(defaultChoice(times, NOW)).toBe(Date.parse('2026-12-25T11:55:00Z'));
    const tap = Date.parse('2026-12-25T11:21:00Z');
    expect(defaultChoice(times, NOW, tap)).toBe(Date.parse('2026-12-25T11:20:00Z'));
    expect(defaultChoice([], NOW)).toBeNull();
  });
});

describe('owner time window', () => {
  it('accepts the last 30 days, not the future', () => {
    expect(ownerTimeOk(NOW - 29 * 24 * H, NOW)).toBe(true);
    expect(ownerTimeOk(NOW - 31 * 24 * H, NOW)).toBe(false);
    expect(ownerTimeOk(NOW + 2 * M, NOW)).toBe(false);
    expect(ownerTimeOk(NaN, NOW)).toBe(false);
  });
});

describe('fixErrorKey', () => {
  it('maps a manager refusal to "tell the owner"', () => {
    expect(fixErrorKey('add', 'OUT_OF_RANGE_TIMESTAMP', 'started_at: …', false)).toBe(
      'washerFix.errors.outOfRange',
    );
    expect(fixErrorKey('remove', 'NOT_AUTHORIZED', null, false)).toBe(
      'washerFix.errors.notAuthorized',
    );
  });

  it('gives the owner wording that does not say "tell the owner"', () => {
    expect(fixErrorKey('add', 'OUT_OF_RANGE_TIMESTAMP', null, true)).toBe(
      'washerFix.errors.ownerTime',
    );
    expect(fixErrorKey('remove', 'OUT_OF_RANGE_TIMESTAMP', null, true)).toBe(
      'washerFix.errors.ownerTooOld',
    );
    expect(fixErrorKey('remove', 'NOT_AUTHORIZED', null, true)).toBe('errors.notAuthorized');
  });

  it('spots a finished queue item and a wrong-group queue item', () => {
    const done = "queue_item_id: not an open queue item of this washer's area";
    expect(fixErrorKey('add', 'VALIDATION_FAILED', done, false)).toBe(
      'washerFix.errors.queueItemDone',
    );
    const group = 'wash_group_id: does not match the queue item';
    expect(fixErrorKey('add', 'VALIDATION_FAILED', group, true)).toBe(
      'washerFix.errors.queueItemGroup',
    );
  });

  it('leaves everything else to the shared messages', () => {
    expect(fixErrorKey('add', 'VALIDATION_FAILED', 'wash_group_id: no active', false)).toBeNull();
    expect(fixErrorKey('add', null, null, false)).toBeNull();
  });
});

describe('remove', () => {
  it('is offered only before fixable_until and never for a voided load', () => {
    expect(canRemove({ voided_at: null, fixable_until: iso(NOW + M) }, NOW)).toBe(true);
    expect(canRemove({ voided_at: null, fixable_until: iso(NOW - M) }, NOW)).toBe(false);
    expect(canRemove({ voided_at: null, fixable_until: null }, NOW)).toBe(false);
    expect(canRemove({ voided_at: iso(NOW), fixable_until: iso(NOW + H) }, NOW)).toBe(false);
  });

  it('sends a preset in English and cleans typed text', () => {
    expect(reasonToSend('wrongWasher', '')).toBe('Wrong washer');
    expect(reasonToSend('other', '  wrong\n  load ')).toBe('wrong load');
    expect(reasonToSend('other', '   ')).toBeNull();
    expect(reasonToSend('other', 'x'.repeat(201))).toBeNull();
    expect(reasonToSend(null, 'x')).toBeNull();
  });

  it('shows stored reasons translated where it can', () => {
    expect(reasonView('Tapped by mistake')).toEqual({ kind: 'preset', key: 'mistake' });
    expect(reasonView('undo')).toEqual({ kind: 'undo' });
    expect(reasonView('door jammed')).toEqual({ kind: 'text', text: 'door jammed' });
    expect(reasonView(null)).toBeNull();
  });
});

describe('queue item picker', () => {
  const q = [
    { id: 'a', status: 'queued', wash_group_id: 'g1' },
    { id: 'b', status: 'done', wash_group_id: 'g1' },
    { id: 'c', status: 'in_progress', wash_group_id: 'g2' },
    { id: 'd', status: 'in_progress', wash_group_id: 'g2' },
  ];

  it('lists open items of the same wash group', () => {
    expect(queueMatches(q, 'g1').map((x) => x.id)).toEqual(['a']);
    expect(queueMatches(q, '')).toEqual([]);
  });

  it('preselects exactly one match, else none; a gone choice falls back to none', () => {
    expect(pickedQueueItem(queueMatches(q, 'g1'), undefined)).toBe('a');
    expect(pickedQueueItem(queueMatches(q, 'g2'), undefined)).toBe('');
    expect(pickedQueueItem(queueMatches(q, 'g2'), 'd')).toBe('d');
    expect(pickedQueueItem(queueMatches(q, 'g1'), 'b')).toBe('');
  });
});
