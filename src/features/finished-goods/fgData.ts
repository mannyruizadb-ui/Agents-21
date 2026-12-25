import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { unwrap } from '../washroom/rpcError';
import type { I18nJson } from '../washroom/washroomData';
import type { EntryRow, ListItem } from './fgMath';
import type { ShiftDef } from './fixFlow';
import { fgKeys } from './fgOutbox';

// Reads for the finished-goods screen. Never selects who entered a row (those columns are not
// granted to clients anyway, 20261104201022). Managers can read only the CURRENT shift instance of
// the row's area (RLS 20261106022557); the owner reads everything.

export interface FgItemRow extends ListItem {
  name_i18n: I18nJson;
  wash_group_id: string | null;
}

export interface FgEntry extends EntryRow {
  void_reason: string | null;
  note: string | null;
  shift_instance_id: string | null;
}

export interface CurrentShift {
  id: string;
  starts_at: string;
  ends_at: string;
  name: string | null;
}

export function useFgItems(plantId: string | undefined) {
  return useQuery({
    queryKey: ['fg-items', plantId ?? ''],
    enabled: !!plantId,
    queryFn: async (): Promise<FgItemRow[]> =>
      (unwrap(
        await supabase
          .from('item_types')
          .select(
            'id, name, name_i18n, category, count_mode, pack_size, sort_order, washed, active, wash_group_id',
          )
          .eq('plant_id', plantId ?? '')
          .eq('active', true)
          // Soil bags (washed = false) are not finished goods: record_finished_goods refuses them.
          .eq('washed', true)
          .order('sort_order')
          .order('name'),
      ) ?? []) as FgItemRow[],
    staleTime: 5 * 60_000,
  });
}

/** The shift instance running now in the finishing area (null between shifts). */
export function useCurrentFinishingShift(areaId: string | undefined) {
  return useQuery({
    queryKey: ['fg-current-shift', areaId ?? ''],
    enabled: !!areaId,
    queryFn: async (): Promise<CurrentShift | null> => {
      const now = new Date().toISOString();
      const rows =
        unwrap(
          await supabase
            .from('shift_instances')
            // Two FKs lead to shifts (area and plant scoped): name one, or PostgREST refuses (PGRST201).
            .select('id, starts_at, ends_at, shifts!shift_instances_shift_id_area_id_fkey(name)')
            .eq('area_id', areaId ?? '')
            .lte('starts_at', now)
            .gt('ends_at', now)
            .is('skipped_at', null)
            .order('starts_at', { ascending: false })
            .limit(1),
        ) ?? [];
      const r = rows[0];
      if (!r) return null;
      const shift = (r as { shifts?: { name?: string } | null }).shifts;
      return { id: r.id, starts_at: r.starts_at, ends_at: r.ends_at, name: shift?.name ?? null };
    },
    refetchInterval: 60_000,
  });
}

/** Every entry of one shift instance, newest first, voided ones included (the review list). */
export function useShiftEntries(shiftInstanceId: string | undefined) {
  return useQuery({
    queryKey: fgKeys.shift(shiftInstanceId ?? ''),
    enabled: !!shiftInstanceId,
    queryFn: async (): Promise<FgEntry[]> =>
      (unwrap(
        await supabase
          .from('finished_goods_entries')
          .select(
            'id, item_type_id, packs, pack_size_used, loose_pieces, pieces, occurred_at, voided_at, void_reason, note, shift_instance_id',
          )
          .eq('shift_instance_id', shiftInstanceId ?? '')
          .order('occurred_at', { ascending: false })
          .limit(1000),
      ) ?? []) as FgEntry[],
    refetchInterval: 60_000,
  });
}

/** One of the caller's own entries of the last 5 hours (get_my_recent_finished_goods). */
export interface MyRecentEntry extends FgEntry {
  /** After this a manager can no longer fix it outside the running shift. */
  fix_until: string;
}

/**
 * The signed-in account's own entries of the last 5 hours, whatever their shift (owner 2026-12-25):
 * late "My shift", "Next shift" and off-shift entries the current-shift list can't show a manager.
 * The RPC returns no who-entered columns.
 */
export function useMyRecentEntries(plantId: string | undefined) {
  return useQuery({
    queryKey: fgKeys.recent(plantId ?? ''),
    enabled: !!plantId,
    queryFn: async (): Promise<MyRecentEntry[]> =>
      (
        unwrap(await supabase.rpc('get_my_recent_finished_goods', { p_plant_id: plantId ?? '' })) ??
        []
      ).map((r) => ({
        id: r.id,
        item_type_id: r.item_type_id,
        packs: r.packs,
        pack_size_used: r.pack_size_used,
        loose_pieces: r.loose_pieces,
        pieces: r.pieces,
        occurred_at: r.occurred_at,
        voided_at: r.voided_at,
        void_reason: r.void_reason,
        note: r.note,
        shift_instance_id: r.shift_instance_id,
        fix_until: r.fix_until,
      })),
    refetchInterval: 60_000,
  });
}

/** The plant's active shifts (for naming "My shift" / "Next shift"). */
export function useShiftDefs(plantId: string | undefined) {
  return useQuery({
    queryKey: ['fg-shift-defs', plantId ?? ''],
    enabled: !!plantId,
    queryFn: async (): Promise<ShiftDef[]> =>
      unwrap(
        await supabase
          .from('shifts')
          .select('id, name, area_id, start_local, end_local')
          .eq('plant_id', plantId ?? '')
          .eq('active', true),
      ) ?? [],
    staleTime: 5 * 60_000,
  });
}

/** Home shift of each entry person (to name "My shift"); no secrets, no attribution. */
export function useStaffHomeShifts(plantId: string | undefined) {
  return useQuery({
    queryKey: ['fg-staff-home', plantId ?? ''],
    enabled: !!plantId,
    queryFn: async (): Promise<Map<string, string | null>> =>
      new Map(
        (
          unwrap(
            await supabase
              .from('entry_staff_public')
              .select('id, home_shift_id')
              .eq('plant_id', plantId ?? '')
              .eq('active', true),
          ) ?? []
        ).map((r) => [r.id ?? '', r.home_shift_id ?? null]),
      ),
    staleTime: 5 * 60_000,
  });
}
