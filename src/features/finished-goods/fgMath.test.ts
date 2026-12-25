import { describe, expect, it } from 'vitest';
import {
  BIG_ENTRY_PIECES,
  checkDraft,
  emptyDraft,
  finishingItems,
  itemSections,
  LIMITS,
  matchesSearch,
  parseCount,
  parseRecent,
  pressKey,
  pushRecent,
  shiftTotals,
  undoSeconds,
  type FgDraft,
  type ListItem,
} from './fgMath';

const napkins = { id: 'n', count_mode: 'pack' as const, pack_size: 100 };
const mats = { id: 'm', count_mode: 'unit' as const, pack_size: null };
const d = (over: Partial<FgDraft>): FgDraft => ({ ...emptyDraft(), ...over });

describe('checkDraft (mirrors record_finished_goods limits)', () => {
  it('previews packs × size + loose, as in "7 packs + 34 = 734"', () => {
    const c = checkDraft(napkins, d({ packs: '7', loose: '34' }));
    expect(c.ok).toBe(true);
    expect(c.pieces).toBe(734);
    expect(c.packSize).toBe(100);
    expect(c.args).toEqual({ packs: 7, loose: 34, packSizeUsed: null, note: null });
  });

  it('uses the per-entry pack size override and sends it', () => {
    const c = checkDraft(napkins, d({ packs: '2', packSize: '80' }));
    expect(c.pieces).toBe(160);
    expect(c.args?.packSizeUsed).toBe(80);
  });

  it('unit items: one count, packs and pack size ignored', () => {
    const c = checkDraft(mats, d({ packs: '9', loose: '25', packSize: '3' }));
    expect(c.ok).toBe(true);
    expect(c.pieces).toBe(25);
    expect(c.args).toEqual({ packs: 0, loose: 25, packSizeUsed: null, note: null });
  });

  it('refuses all-zero entries', () => {
    expect(checkDraft(napkins, d({})).problems).toContain('NOTHING');
    expect(checkDraft(mats, d({ loose: '0' })).problems).toContain('NOTHING');
  });

  it('refuses values outside the DB ranges', () => {
    expect(checkDraft(napkins, d({ packs: String(LIMITS.packsMax + 1) })).problems).toContain(
      'PACKS_RANGE',
    );
    expect(checkDraft(napkins, d({ packs: String(LIMITS.packsMax) })).ok).toBe(true);
    expect(checkDraft(mats, d({ loose: String(LIMITS.looseMax + 1) })).problems).toContain(
      'LOOSE_RANGE',
    );
    expect(checkDraft(napkins, d({ packs: '1', packSize: '0' })).problems).toContain(
      'PACK_SIZE_RANGE',
    );
    expect(checkDraft(napkins, d({ packs: '1', packSize: '10001' })).problems).toContain(
      'PACK_SIZE_RANGE',
    );
  });

  it('refuses non-digits', () => {
    expect(checkDraft(napkins, d({ packs: '1.5' })).problems).toContain('NOT_A_NUMBER');
    expect(checkDraft(napkins, d({ packs: '1', packSize: 'x' })).problems).toContain(
      'NOT_A_NUMBER',
    );
    expect(checkDraft(mats, d({ loose: '-3' })).problems).toContain('NOT_A_NUMBER');
  });

  it('a pack item without a pack size needs an override for packs (CONVERSION_MISSING)', () => {
    const noSize = { id: 'x', count_mode: 'pack' as const, pack_size: null };
    expect(checkDraft(noSize, d({ packs: '2' })).problems).toContain('NO_PACK_SIZE');
    expect(checkDraft(noSize, d({ loose: '5' })).ok).toBe(true);
    expect(checkDraft(noSize, d({ packs: '2', packSize: '10' })).pieces).toBe(20);
  });

  it('note: at most 140 characters, blank → null', () => {
    expect(checkDraft(mats, d({ loose: '1', note: 'a'.repeat(140) })).ok).toBe(true);
    expect(checkDraft(mats, d({ loose: '1', note: 'a'.repeat(141) })).problems).toContain(
      'NOTE_TOO_LONG',
    );
    expect(checkDraft(mats, d({ loose: '1', note: '   ' })).args?.note).toBeNull();
  });

  it('warns (does not block) when loose ≥ pack size', () => {
    const c = checkDraft(napkins, d({ packs: '1', loose: '100' }));
    expect(c.ok).toBe(true);
    expect(c.looseWarning).toBe(true);
    expect(checkDraft(napkins, d({ loose: '99' })).looseWarning).toBe(false);
  });

  it('flags entries over 5,000 pieces for a second confirmation', () => {
    expect(checkDraft(napkins, d({ packs: '50' })).big).toBe(false); // exactly 5,000
    expect(checkDraft(napkins, d({ packs: '50', loose: '1' })).big).toBe(true);
    expect(BIG_ENTRY_PIECES).toBe(5000);
  });
});

describe('parseCount / pressKey', () => {
  it('parses blank as 0 and refuses junk', () => {
    expect(parseCount('')).toBe(0);
    expect(parseCount(' 12 ')).toBe(12);
    expect(parseCount('1e3')).toBeNull();
  });
  it('keypad: digits append, no leading zero, back, clear, 7-digit cap', () => {
    expect(pressKey('', '7')).toBe('7');
    expect(pressKey('0', '5')).toBe('5');
    expect(pressKey('73', 'back')).toBe('7');
    expect(pressKey('73', 'clear')).toBe('');
    expect(pressKey('1234567', '8')).toBe('1234567');
    expect(pressKey('1', 'x')).toBe('1');
  });
});

const item = (id: string, name: string, category: string, sort = 0, extra = {}): ListItem => ({
  id,
  name,
  category,
  sort_order: sort,
  count_mode: 'pack',
  pack_size: 50,
  washed: true,
  active: true,
  ...extra,
});

describe('item list', () => {
  const items = [
    item('a', 'Napkins Red', 'linen', 2),
    item('b', 'Napkins Café', 'linen', 1),
    item('c', 'Black mat 3×5', 'mat', 1),
    item('d', 'Kitchen towels', 'towel', 1),
    item('s', 'Soil bags', 'other', 900, { washed: false }),
    item('z', 'Old', 'linen', 0, { active: false }),
  ];
  const name = (i: ListItem) => i.name;

  it('keeps only active, washed items (soil bags are not finished goods)', () => {
    expect(finishingItems(items).map((i) => i.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('recent first, then categories in order, sorted by sort_order', () => {
    const s = itemSections(finishingItems(items), ['c', 'gone'], '', name);
    expect(s.map((x) => x.key)).toEqual(['recent', 'linen', 'towel', 'mat']);
    expect(s[0]?.items.map((i) => i.id)).toEqual(['c']);
    expect(s[1]?.items.map((i) => i.id)).toEqual(['b', 'a']);
  });

  it('search is accent- and case-insensitive, recent matches first', () => {
    expect(matchesSearch('Napkins Café', 'cafe')).toBe(true);
    expect(matchesSearch('Napkins Café', 'nap ca')).toBe(true);
    expect(matchesSearch('Napkins Café', 'towel')).toBe(false);
    const s = itemSections(finishingItems(items), ['a'], 'napk', name);
    expect(s).toHaveLength(1);
    expect(s[0]?.items.map((i) => i.id)).toEqual(['a', 'b']);
  });

  it('recent list: newest first, unique, keeps the last pack size, capped', () => {
    let r = pushRecent([], { itemId: 'a', packSize: '' });
    r = pushRecent(r, { itemId: 'b', packSize: '80' });
    r = pushRecent(r, { itemId: 'a', packSize: '90' });
    expect(r).toEqual([
      { itemId: 'a', packSize: '90' },
      { itemId: 'b', packSize: '80' },
    ]);
    for (let i = 0; i < 20; i++) r = pushRecent(r, { itemId: `x${i}`, packSize: '' });
    expect(r).toHaveLength(12);
    expect(parseRecent(JSON.stringify(r))).toHaveLength(12);
    expect(parseRecent('not json')).toEqual([]);
    expect(parseRecent('[{"itemId":1}]')).toEqual([]);
  });
});

describe('shiftTotals', () => {
  it('sums the database pieces per item, skipping voided entries', () => {
    const row = (
      id: string,
      item: string,
      packs: number,
      loose: number,
      pieces: number,
      voided = false,
    ) => ({
      id,
      item_type_id: item,
      packs,
      pack_size_used: 100,
      loose_pieces: loose,
      pieces,
      occurred_at: '2026-12-25T10:00:00Z',
      voided_at: voided ? '2026-12-25T10:01:00Z' : null,
    });
    const t = shiftTotals([
      row('1', 'n', 7, 34, 734),
      row('2', 'n', 1, 0, 100),
      row('3', 'n', 9, 0, 900, true),
      row('4', 'm', 0, 25, 25),
    ]);
    expect(t.pieces).toBe(859);
    expect(t.items[0]).toEqual({ itemId: 'n', packs: 8, loose: 34, pieces: 834, entries: 2 });
    expect(t.items[1]?.itemId).toBe('m');
  });
});

describe('undoSeconds', () => {
  it('defaults to 10 and clamps to 10–60', () => {
    expect(undoSeconds(undefined)).toBe(10);
    expect(undoSeconds(5)).toBe(10);
    expect(undoSeconds(30)).toBe(30);
    expect(undoSeconds(600)).toBe(60);
  });
});
