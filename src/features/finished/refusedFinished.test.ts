import { describe, expect, it } from 'vitest';
import { dropRefusedAfter, reentryAmount, reentryFields } from './refusedFinished';

describe('refused finished-goods line: enter it again', () => {
  it('prefills packs + leftover, or one pieces box', () => {
    expect(reentryFields({ packs: 3, loose: 7 })).toEqual({ packs: '3', loose: '7' });
    expect(reentryFields({ packs: 0, loose: 40 })).toEqual({ packs: null, loose: '40' });
    expect(reentryFields({ packs: 2, loose: 0 })).toEqual({ packs: '2', loose: '' });
  });

  it('builds the amount with the pack size it was entered with, else the item size', () => {
    expect(
      reentryAmount({ packSizeUsed: 50 }, { pack_size: 100 }, { packs: '2', loose: '5' }),
    ).toEqual({ packs: 2, loose: 5, packSize: 50 });
    expect(
      reentryAmount({ packSizeUsed: null }, { pack_size: 10 }, { packs: '1', loose: '' }),
    ).toEqual({ packs: 1, loose: 0, packSize: 10 });
    expect(
      reentryAmount({ packSizeUsed: null }, { pack_size: null }, { packs: null, loose: '12' }),
    ).toEqual({ packs: 0, loose: 12, packSize: null });
  });

  it('refuses bad or empty boxes, and packs with no pack size', () => {
    expect(reentryAmount({ packSizeUsed: 10 }, undefined, { packs: 'x', loose: '' })).toBeNull();
    expect(reentryAmount({ packSizeUsed: 10 }, undefined, { packs: '', loose: '' })).toBeNull();
    expect(
      reentryAmount({ packSizeUsed: null }, { pack_size: null }, { packs: '2', loose: '' }),
    ).toBeNull();
    expect(
      reentryAmount({ packSizeUsed: null }, { pack_size: null }, { packs: '0', loose: '9' }),
    ).toEqual({ packs: 0, loose: 9, packSize: null });
  });

  it('keeps the old line only when the new one could not be stored', () => {
    expect(dropRefusedAfter('saved')).toBe(true);
    expect(dropRefusedAfter('waiting')).toBe(true);
    expect(dropRefusedAfter('rejected')).toBe(true);
    expect(dropRefusedAfter('notStored')).toBe(false);
  });
});
