import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import type { Database } from '../../types/database';
import { unwrap } from './rpcError';
import type { ShiftSpan } from './washerFix';

// Data for "Fix a washer load" (owner 2026-12-25). Server state only in TanStack Query.

export const fixKeys = {
  all: ['washer-loads'] as const,
  loads: (plantId: string, machineId: string) => ['washer-loads', plantId, machineId] as const,
  shifts: (areaId: string) => ['fix-shifts', areaId] as const,
};

type RecentLoadRow = Database['public']['Functions']['get_recent_washer_loads']['Returns'][number];

/**
 * One row of get_recent_washer_loads, derived from the generated types so a column change shows up
 * at typecheck. The generated types mark every column non-null; voided_at, void_reason,
 * fixable_until and queue_item_id are null for most rows, so they are widened here.
 * No who-entered columns exist (L7).
 */
export type RecentLoad = Omit<
  RecentLoadRow,
  'voided_at' | 'void_reason' | 'fixable_until' | 'queue_item_id'
> & {
  queue_item_id: string | null;
  voided_at: string | null;
  void_reason: string | null;
  fixable_until: string | null;
};

/** The loads the caller may correct, newest first, one washer or all. */
export function useRecentWasherLoads(plantId: string | undefined, machineId: string) {
  return useQuery({
    queryKey: fixKeys.loads(plantId ?? '', machineId),
    enabled: !!plantId,
    queryFn: async (): Promise<RecentLoad[]> => {
      const rows: RecentLoad[] =
        unwrap(
          await supabase.rpc('get_recent_washer_loads', {
            p_plant_id: plantId ?? '',
            ...(machineId ? { p_machine_id: machineId } : {}),
          }),
        ) ?? [];
      return rows;
    },
    refetchInterval: 60_000,
  });
}

/**
 * The shift instances of this area the caller may fix right now (get_my_fix_shifts, 2026-12-31):
 * for a manager, the running instance(s) whose shift they are set to in People; for the owner, every
 * running one. Empty = this manager fixes nothing here now (the owner does). Area-agnostic: the
 * washer fix screen and finished goods both use it. The server re-checks on every save.
 */
export function useFixShifts(areaId: string | undefined) {
  return useQuery({
    queryKey: fixKeys.shifts(areaId ?? ''),
    enabled: !!areaId,
    queryFn: async (): Promise<ShiftSpan[]> =>
      unwrap(await supabase.rpc('get_my_fix_shifts', { p_area_id: areaId ?? '' })) ?? [],
    refetchInterval: 60_000,
  });
}
