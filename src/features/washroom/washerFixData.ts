import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { unwrap } from './rpcError';
import { CORRECTION_HOURS, type ShiftSpan } from './washerFix';

// Data for "Fix a washer load" (owner 2026-12-25). Server state only in TanStack Query.

export const fixKeys = {
  all: ['washer-loads'] as const,
  loads: (plantId: string, machineId: string) => ['washer-loads', plantId, machineId] as const,
  shifts: (areaId: string) => ['fix-shifts', areaId] as const,
};

export type RecentLoad = {
  id: string;
  machine_id: string;
  machine_name: string;
  wash_group_id: string;
  wash_group_name: string;
  started_at: string;
  is_rewash: boolean;
  source: string;
  voided_at: string | null;
  void_reason: string | null;
  fixable_until: string | null;
};

/** The loads the caller may correct, newest first (get_recent_washer_loads), one washer or all. */
export function useRecentWasherLoads(plantId: string | undefined, machineId: string) {
  return useQuery({
    queryKey: fixKeys.loads(plantId ?? '', machineId),
    enabled: !!plantId,
    queryFn: async (): Promise<RecentLoad[]> =>
      (unwrap(
        await supabase.rpc('get_recent_washer_loads', {
          p_plant_id: plantId ?? '',
          ...(machineId ? { p_machine_id: machineId } : {}),
        }),
      ) ?? []) as RecentLoad[],
    refetchInterval: 60_000,
  });
}

/** Washroom shifts running now or ended in the last 5 h: the window a manager may add loads in. */
export function useFixShifts(areaId: string | undefined) {
  return useQuery({
    queryKey: fixKeys.shifts(areaId ?? ''),
    enabled: !!areaId,
    queryFn: async (): Promise<ShiftSpan[]> => {
      const now = Date.now();
      return (
        unwrap(
          await supabase
            .from('shift_instances')
            .select('starts_at, ends_at')
            .eq('area_id', areaId ?? '')
            .is('skipped_at', null)
            .lte('starts_at', new Date(now).toISOString())
            .gt('ends_at', new Date(now - CORRECTION_HOURS * 3_600_000).toISOString()),
        ) ?? []
      );
    },
    refetchInterval: 60_000,
  });
}
