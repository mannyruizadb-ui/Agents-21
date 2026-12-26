// Owner Home warning (owner 2026-12-25): shifts in the next 24 h with no manager set. Tasks sent to
// "the manager on duty" during them go to the owners. Pure part, for tests.

export interface UnstaffedRow {
  shift_id: string;
  shift_name: string;
  area_id: string;
  area_name: string;
  starts_at: string;
  running_now: boolean;
}

export interface UnstaffedLine {
  key: string;
  shiftName: string;
  areaName: string;
  runningNow: boolean;
  /** The next start (ISO) when not running now. */
  startsAt: string;
}

/**
 * One line per shift + area (a daily shift can appear twice in 24 h): running ones first, then by
 * the next start.
 */
export function unstaffedLines(rows: readonly UnstaffedRow[]): UnstaffedLine[] {
  const byKey = new Map<string, UnstaffedLine>();
  for (const r of rows) {
    const key = `${r.area_id}|${r.shift_id}`;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, {
        key,
        shiftName: r.shift_name,
        areaName: r.area_name,
        runningNow: r.running_now,
        startsAt: r.starts_at,
      });
    } else {
      prev.runningNow ||= r.running_now;
      if (!r.running_now && Date.parse(r.starts_at) < Date.parse(prev.startsAt)) {
        prev.startsAt = r.starts_at;
      }
    }
  }
  return [...byKey.values()].sort(
    (a, b) =>
      Number(b.runningNow) - Number(a.runningNow) ||
      Date.parse(a.startsAt) - Date.parse(b.startsAt) ||
      a.shiftName.localeCompare(b.shiftName),
  );
}
