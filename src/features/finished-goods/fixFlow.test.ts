import { describe, expect, it } from 'vitest';
import {
  fixActions,
  prefillFrom,
  previewPieces,
  settleReplacements,
  shiftChoiceNames,
  type ShiftDef,
} from './fixFlow';

const pack = { count_mode: 'pack' as const, pack_size: 100 };
const unit = { count_mode: 'unit' as const, pack_size: null };

describe('fixActions (the reason picks the buttons)', () => {
  it('only removes an entry entered twice (Enter must not recreate the duplicate)', () => {
    expect(fixActions('twice')).toEqual(['remove']);
  });
  it('sends a wrong item back to the item list with the counts kept', () => {
    expect(fixActions('wrongItem')).toEqual(['pickItem']);
  });
  it('reopens a wrong count', () => {
    expect(fixActions('wrongCount')).toEqual(['reenter']);
  });
  it('offers both for something else, re-enter first', () => {
    expect(fixActions('other')).toEqual(['reenter', 'remove']);
  });
  it('offers nothing until a reason is chosen', () => {
    expect(fixActions('')).toEqual([]);
  });
});

describe('prefillFrom', () => {
  const c = { packs: 7, loose: 34, packSizeUsed: 50, note: 'torn' };
  it('keeps the counts and a pack-size override on the same item', () => {
    expect(prefillFrom(c, pack)).toEqual({ packs: '7', loose: '34', packSize: '50', note: 'torn' });
    expect(prefillFrom({ ...c, packSizeUsed: 100 }, pack).packSize).toBe('');
  });
  it('uses the new item pack size for a wrong item', () => {
    expect(prefillFrom(c, pack, { sameItem: false })).toEqual({
      packs: '7',
      loose: '34',
      packSize: '',
      note: 'torn',
    });
  });
  it('puts the old total into the one count of a unit item', () => {
    expect(prefillFrom(c, unit, { sameItem: false, oldPieces: 384 }).loose).toBe('384');
    expect(prefillFrom({ ...c, packs: 0, loose: 12 }, unit).loose).toBe('12');
  });
});

describe('previewPieces', () => {
  it('works out packs × size + loose, or unit counts', () => {
    expect(previewPieces({ packs: 7, loose: 34, packSizeUsed: null, note: null }, pack)).toBe(734);
    expect(previewPieces({ packs: 0, loose: 9, packSizeUsed: null, note: null }, unit)).toBe(9);
    expect(previewPieces({ packs: 1, loose: 0, packSizeUsed: null, note: null }, undefined)).toBe(
      null,
    );
  });
});

describe('shiftChoiceNames', () => {
  const s = (id: string, name: string, start: string, end: string, area = 'fin'): ShiftDef => ({
    id,
    name,
    area_id: area,
    start_local: start,
    end_local: end,
  });
  const shifts = [
    s('d', 'Day', '06:00', '14:00'),
    s('e', 'Evening', '14:00', '22:00'),
    s('n', 'Night', '22:00', '06:00'),
    s('w', 'Night', '20:00', '04:00', 'wash'),
  ];
  it('uses the home shift and the one that starts when it ends', () => {
    expect(shiftChoiceNames('fin', 'n', shifts, 'Day')).toEqual({ own: 'Night', next: 'Day' });
  });
  it('falls back to the running shift when the home shift is in another area', () => {
    expect(shiftChoiceNames('fin', 'w', shifts, 'Evening')).toEqual({
      own: 'Evening',
      next: 'Night',
    });
  });
  it('says nothing it does not know', () => {
    expect(shiftChoiceNames('fin', null, shifts, null)).toEqual({ own: null, next: null });
    expect(shiftChoiceNames('fin', 'd', [s('d', 'Day', '06:00', '18:00')], null)).toEqual({
      own: 'Day',
      next: null,
    });
  });
});

describe('settleReplacements (void the old entry only after the new one saved)', () => {
  const r = (clientId: string, failed?: boolean) => ({
    clientId,
    voidId: `old-${clientId}`,
    reason: 'Wrong count',
    ...(failed ? { failed } : {}),
  });
  it('waits while the new entry is still on the phone', async () => {
    const voided: string[] = [];
    const keep = await settleReplacements([r('a')], new Set(['a']), new Set(), async (x) => {
      voided.push(x.voidId);
      return 'ok';
    });
    expect(voided).toEqual([]);
    expect(keep).toEqual([r('a')]);
  });
  it('voids the old entry once the new one is saved', async () => {
    const voided: string[] = [];
    const keep = await settleReplacements([r('a')], new Set(), new Set(), async (x) => {
      voided.push(x.voidId);
      return 'ok';
    });
    expect(voided).toEqual(['old-a']);
    expect(keep).toEqual([]);
  });
  it('keeps the old entry when the new one was refused', async () => {
    let called = false;
    const keep = await settleReplacements([r('a')], new Set(), new Set(['a']), async () => {
      called = true;
      return 'ok';
    });
    expect(called).toBe(false);
    expect(keep).toEqual([]);
  });
  it('retries later without signal and flags a refused void', async () => {
    expect(await settleReplacements([r('a')], new Set(), new Set(), async () => 'retry')).toEqual([
      r('a'),
    ]);
    expect(await settleReplacements([r('a')], new Set(), new Set(), async () => 'refused')).toEqual(
      [r('a', true)],
    );
  });
});
