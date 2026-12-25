import { describe, expect, it } from 'vitest';
import { uncoveredShifts } from './noManager';

const shifts = [
  { id: 'night', name: 'Night', area_name: 'Washroom' },
  { id: 'night-thu', name: 'Night', area_name: 'Washroom' },
  { id: 'day', name: 'Day', area_name: 'Finishing' },
];
const inst = (shift_id: string, starts_at: string) => ({ shift_id, starts_at });

describe('uncoveredShifts', () => {
  it('lists shifts in the window that nobody covers, once per name', () => {
    const r = uncoveredShifts(
      [
        inst('night-thu', '2026-12-26T01:00:00Z'),
        inst('night', '2026-12-25T01:00:00Z'),
        inst('day', '2026-12-25T11:00:00Z'),
      ],
      [{ membership_id: 'm1', shift_id: 'day', active: true }],
      new Set(['m1']),
      shifts,
    );
    expect(r).toEqual([
      { name: 'Night', area_name: 'Washroom', starts_at: '2026-12-25T01:00:00Z' },
    ]);
  });

  it('does not count inactive assignments or revoked managers', () => {
    const r = uncoveredShifts(
      [inst('day', '2026-12-25T11:00:00Z')],
      [
        { membership_id: 'm1', shift_id: 'day', active: false },
        { membership_id: 'gone', shift_id: 'day', active: true },
      ],
      new Set(['m1']),
      shifts,
    );
    expect(r.map((x) => x.name)).toEqual(['Day']);
  });

  it('is empty when every shift has a manager', () => {
    expect(
      uncoveredShifts(
        [inst('day', '2026-12-25T11:00:00Z')],
        [{ membership_id: 'm1', shift_id: 'day', active: true }],
        new Set(['m1']),
        shifts,
      ),
    ).toEqual([]);
  });
});
