import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import type { Database } from '../../types/database';
import { unwrap } from './rpcError';
import { CORRECTION_HOURS, type ShiftSpan } from './washerFix';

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
 * Washroom shift instances running now or ended in the last 5 h: where a manager may add a load.
 * The server re-checks (app.manager_fix_until).
 */
export function useFixShifts(areaId: string | undefined) {
  return useQuery({
    queryKey: fixKeys.shifts(areaId ?? ''),
    enabled: !!areaId,
    queryFn: async (): Promise<ShiftSpan[]> => {
      const now = Date.now();
      const rows: ShiftSpan[] =
        unwrap(
          await supabase
            .from('shift_instances')
            .select('id, starts_at, ends_at')
            .eq('area_id', areaId ?? '')
            .is('skipped_at', null)
            .lte('starts_at', new Date(now).toISOString())
            .gt('ends_at', new Date(now - CORRECTION_HOURS * 3_600_000).toISOString())
            .order('starts_at', { ascending: false }),
        ) ?? [];
      return rows;
    },
    refetchInterval: 60_000,
  });
}
