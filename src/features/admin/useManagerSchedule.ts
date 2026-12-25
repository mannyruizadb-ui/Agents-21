import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { unwrap } from '../washroom/rpcError';

// The plant's shifts and manager shift assignments (the "manager on duty" schedule; owner 2026-11-06).

export interface ShiftOption {
  id: string;
  name: string;
  start_local: string;
  end_local: string;
  days_of_week: number[];
  area_name: string;
}

export interface Assignment {
  id: string;
  membership_id: string;
  shift_id: string;
  active: boolean;
}

export function useShiftOptions(plantId: string | undefined) {
  return useQuery({
    queryKey: ['shift-options', plantId ?? ''],
    enabled: !!plantId,
    queryFn: async (): Promise<ShiftOption[]> => {
      const [shifts, areas] = await Promise.all([
        supabase
          .from('shifts')
          .select('id, name, start_local, end_local, days_of_week, area_id, active')
          .eq('plant_id', plantId ?? '')
          .eq('active', true)
          .order('start_local'),
        supabase
          .from('areas')
          .select('id, name')
          .eq('plant_id', plantId ?? ''),
      ]);
      const names = new Map((unwrap(areas) ?? []).map((a) => [a.id, a.name]));
      return (unwrap(shifts) ?? [])
        .map((s) => ({ ...s, area_name: names.get(s.area_id) ?? '' }))
        .sort(
          (a, b) =>
            a.area_name.localeCompare(b.area_name) || a.start_local.localeCompare(b.start_local),
        );
    },
    staleTime: 5 * 60_000,
  });
}

export function useAssignments(plantId: string | undefined) {
  return useQuery({
    queryKey: ['shift-assignments', plantId ?? ''],
    enabled: !!plantId,
    queryFn: async (): Promise<Assignment[]> =>
      unwrap(
        await supabase
          .from('manager_shift_assignments')
          .select('id, membership_id, shift_id, active')
          .eq('plant_id', plantId ?? ''),
      ) ?? [],
  });
}

/**
 * Owner only: shifts in the next 24 h that have no manager on duty (tasks and washer alarms for
 * them reach nobody). Existing reads only: shift instances, assignments, manager memberships.
 */
export interface UnstaffedShift {
  name: string;
  area_name: string;
}

export const unstaffedKey = (plantId: string) => ['unstaffed-shifts', plantId] as const;

/**
 * Shifts in the next 24 h with no manager ticked (server: get_unstaffed_shifts, owner only, so only
 * call it from owner screens). One line per shift and area, even when it runs twice in the window.
 */
export function useNoManagerShifts(plantId: string | undefined): UnstaffedShift[] {
  const q = useQuery({
    queryKey: unstaffedKey(plantId ?? ''),
    enabled: !!plantId,
    queryFn: async () =>
      unwrap(
        await supabase.rpc('get_unstaffed_shifts', { p_plant_id: plantId ?? '', p_hours: 24 }),
      ) ?? [],
    refetchInterval: 10 * 60_000,
  });
  const seen = new Set<string>();
  const out: UnstaffedShift[] = [];
  for (const r of q.data ?? []) {
    const k = `${r.area_id}|${r.shift_id}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ name: r.shift_name, area_name: r.area_name });
  }
  return out;
}
