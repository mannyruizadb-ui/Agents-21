import { describe, expect, it } from 'vitest';
import { canVoidShownShift } from './finishedLines';

const shift = {
  id: 'si-1',
  name: 'Day',
  starts_at: '2026-12-31T12:00:00Z',
  ends_at: '2026-12-31T20:00:00Z',
  production_date: '2026-12-31',
};

describe('canVoidShownShift (managers fix only their own running shift)', () => {
  it('always lets the owner', () => {
    expect(canVoidShownShift(true, null, undefined)).toBe(true);
  });

  it('lets a manager only when the shown running shift is one of theirs', () => {
    const data = { is_current: true, shift };
    expect(canVoidShownShift(false, data, [{ id: 'si-1' }])).toBe(true);
    expect(canVoidShownShift(false, data, [{ id: 'si-2' }])).toBe(false);
    expect(canVoidShownShift(false, data, [])).toBe(false);
    expect(canVoidShownShift(false, data, undefined)).toBe(false);
  });

  it('locks a shift that is not running, or no shift', () => {
    expect(canVoidShownShift(false, { is_current: false, shift }, [{ id: 'si-1' }])).toBe(false);
    expect(canVoidShownShift(false, { is_current: true, shift: null }, [{ id: 'si-1' }])).toBe(
      false,
    );
  });
});
