// Shifts in the next 24 h with nobody on duty (review 2026-12-25, #8). Mirrors
// app.managers_on_duty: a shift instance is covered when an ACTIVE assignment for its shift belongs
// to a manager membership that is not revoked. Pure.

export interface InstanceLike {
  shift_id: string;
  starts_at: string;
}

export interface AssignmentLike {
  membership_id: string;
  shift_id: string;
  active: boolean;
}

export interface ShiftNameLike {
  id: string;
  name: string;
  area_name: string;
}

export interface UncoveredShift {
  name: string;
  area_name: string;
  /** The first uncovered instance in the window. */
  starts_at: string;
}

export function uncoveredShifts(
  instances: readonly InstanceLike[],
  assignments: readonly AssignmentLike[],
  activeManagerMemberships: ReadonlySet<string>,
  shifts: readonly ShiftNameLike[],
): UncoveredShift[] {
  const covered = new Set(
    assignments
      .filter((a) => a.active && activeManagerMemberships.has(a.membership_id))
      .map((a) => a.shift_id),
  );
  const byId = new Map(shifts.map((s) => [s.id, s]));
  const out = new Map<string, UncoveredShift>();
  for (const i of [...instances].sort((a, b) => a.starts_at.localeCompare(b.starts_at))) {
    if (covered.has(i.shift_id)) continue;
    const s = byId.get(i.shift_id);
    if (!s) continue;
    const key = `${s.area_name}|${s.name}`;
    if (!out.has(key))
      out.set(key, { name: s.name, area_name: s.area_name, starts_at: i.starts_at });
  }
  return [...out.values()];
}
