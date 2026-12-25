import { describe, expect, it } from 'vitest';
import {
  addWindowStart,
  canRemove,
  defaultChoice,
  fixErrorKey,
  pickedQueueItem,
  queueMatches,
  presetOf,
  reasonToSend,
  timeChoices,
} from './washerFix';

const H = 3_600_000;
const M = 60_000;
const now = Date.parse('2026-12-25T08:00:00Z');
const iso = (ms: number) => new Date(ms).toISOString();

describe('addWindowStart', () => {
  it('owner: 30 days back', () => {
    expect(addWindowStart(now, true, [])).toBe(now - 30 * 24 * H + M);
  });
  it('manager: the running shift start', () => {
    const running = { starts_at: iso(now - 2 * H), ends_at: iso(now + 6 * H) };
    expect(addWindowStart(now, false, [running])).toBe(now - 2 * H + M);
  });
  it('manager: a shift that ended less than 5 h ago widens the window', () => {
    const ended = { starts_at: iso(now - 12 * H), ends_at: iso(now - 4 * H) };
    const running = { starts_at: iso(now - 4 * H), ends_at: iso(now + 8 * H) };
    expect(addWindowStart(now, false, [running, ended])).toBe(now - 12 * H + M);
  });
  it('manager: a shift that ended 5 h ago or more, or has not started, does not count', () => {
    const old = { starts_at: iso(now - 13 * H), ends_at: iso(now - 5 * H) };
    const later = { starts_at: iso(now + H), ends_at: iso(now + 9 * H) };
    expect(addWindowStart(now, false, [old, later])).toBeNull();
    expect(addWindowStart(now, false, [])).toBeNull();
  });
});

describe('timeChoices / defaultChoice', () => {
  it('now first, then every 5 minutes back to the start, never before it', () => {
    const n = Date.parse('2026-12-25T08:03:30Z');
    const c = timeChoices(n - 21 * M, n);
    expect(c.map((x) => new Date(x).toISOString().slice(11, 16))).toEqual([
      '08:03',
      '08:00',
      '07:55',
      '07:50',
      '07:45',
    ]);
    expect(timeChoices(n + M, n)).toEqual([]);
  });
  it('defaults to about 10 minutes ago', () => {
    const c = timeChoices(now - H, now);
    expect(defaultChoice(c, now)).toBe(now - 10 * M);
    expect(defaultChoice([now], now)).toBe(now);
    expect(defaultChoice([], now)).toBeNull();
  });
});

describe('canRemove', () => {
  it('only open loads before fixable_until', () => {
    expect(canRemove({ voided_at: null, fixable_until: iso(now + M) }, now)).toBe(true);
    expect(canRemove({ voided_at: null, fixable_until: iso(now) }, now)).toBe(false);
    expect(canRemove({ voided_at: iso(now - M), fixable_until: iso(now + H) }, now)).toBe(false);
    expect(canRemove({ voided_at: null, fixable_until: null }, now)).toBe(false);
  });
});

describe('reasons', () => {
  it('presets are sent in English; free text is cleaned and required', () => {
    expect(reasonToSend('mistake', '')).toBe('Tapped by mistake');
    expect(reasonToSend('other', '  wrong   one\n')).toBe('wrong one');
    expect(reasonToSend('other', '   ')).toBeNull();
    expect(reasonToSend('other', 'x'.repeat(201))).toBeNull();
    expect(reasonToSend(null, 'x')).toBeNull();
  });
  it('maps stored presets back', () => {
    expect(presetOf('Wrong washer')).toBe('wrongWasher');
    expect(presetOf('undo')).toBeNull();
  });
});

describe('fixErrorKey', () => {
  it('plain messages for the refusals', () => {
    expect(fixErrorKey('OUT_OF_RANGE_TIMESTAMP')).toBe('washerFix.errors.outOfRange');
    expect(fixErrorKey('NOT_AUTHORIZED')).toBe('washerFix.errors.notAuthorized');
    expect(fixErrorKey(null)).toBe('');
  });
  it('says when the queue item is already finished', () => {
    expect(
      fixErrorKey(
        'VALIDATION_FAILED',
        "queue_item_id: not an open queue item of this washer's area",
      ),
    ).toBe('washerFix.errors.queueItemDone');
    expect(fixErrorKey('VALIDATION_FAILED', 'wash_group_id: does not match the queue item')).toBe(
      'washerFix.errors.queueItemGroup',
    );
    expect(fixErrorKey('VALIDATION_FAILED', 'p_machine_id: inactive')).toBe(
      'washerFix.errors.validation',
    );
  });
});

describe('queue item picker', () => {
  const q = [
    { id: 'a', status: 'queued', wash_group_id: 'g1' },
    { id: 'b', status: 'done', wash_group_id: 'g1' },
    { id: 'c', status: 'in_progress', wash_group_id: 'g2' },
    { id: 'd', status: 'cancelled', wash_group_id: 'g2' },
    { id: 'e', status: 'queued', wash_group_id: 'g2' },
  ];
  it('lists only open items of the group', () => {
    expect(queueMatches(q, 'g1').map((x) => x.id)).toEqual(['a']);
    expect(queueMatches(q, 'g2').map((x) => x.id)).toEqual(['c', 'e']);
    expect(queueMatches(q, '')).toEqual([]);
  });
  it('preselects a single match, otherwise none', () => {
    expect(pickedQueueItem(queueMatches(q, 'g1'), undefined)).toBe('a');
    expect(pickedQueueItem(queueMatches(q, 'g2'), undefined)).toBe('');
  });
  it('keeps a valid choice, including choosing none', () => {
    expect(pickedQueueItem(queueMatches(q, 'g2'), 'e')).toBe('e');
    expect(pickedQueueItem(queueMatches(q, 'g1'), '')).toBe('');
    expect(pickedQueueItem(queueMatches(q, 'g1'), 'gone')).toBe('');
  });
});
