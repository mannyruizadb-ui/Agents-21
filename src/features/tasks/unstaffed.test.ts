import { describe, expect, it } from 'vitest';
import { unstaffedLines, type UnstaffedRow } from './unstaffed';

const row = (o: Partial<UnstaffedRow>): UnstaffedRow => ({
  shift_id: 's1',
  shift_name: 'Night',
  area_id: 'a1',
  area_name: 'Washroom',
  starts_at: '2026-12-25T03:00:00Z',
  running_now: false,
  ...o,
});

describe('unstaffedLines', () => {
  it('is empty when every shift has a manager', () => {
    expect(unstaffedLines([])).toEqual([]);
  });

  it('shows a daily shift once, running first', () => {
    const lines = unstaffedLines([
      row({ shift_id: 'day', shift_name: 'Day', starts_at: '2026-12-25T11:00:00Z' }),
      row({ starts_at: '2026-12-25T03:00:00Z', running_now: true }),
      row({ starts_at: '2026-12-26T03:00:00Z' }),
    ]);
    expect(lines.map((l) => [l.shiftName, l.runningNow])).toEqual([
      ['Night', true],
      ['Day', false],
    ]);
  });

  it('keeps the same shift name in two areas apart', () => {
    const lines = unstaffedLines([row({}), row({ area_id: 'a2', area_name: 'Finishing' })]);
    expect(lines).toHaveLength(2);
  });

  it('uses the earliest upcoming start', () => {
    const [l] = unstaffedLines([
      row({ starts_at: '2026-12-26T03:00:00Z' }),
      row({ starts_at: '2026-12-25T03:00:00Z' }),
    ]);
    expect(l?.startsAt).toBe('2026-12-25T03:00:00Z');
  });
});
