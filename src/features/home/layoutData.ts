import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRequiredSession } from '../../app/auth/sessionContext';
import { supabase } from '../../lib/supabase';
import { useOwnerPlants } from '../admin/useOwnerPlants';
import { unwrap } from '../washroom/rpcError';
import { useMyRoles } from '../washroom/useMyRoles';
import { pickArea, useAreas } from '../washroom/washroomData';
import {
  LAYOUT_ROLES,
  layoutRoleOf,
  normalizeLayout,
  toServer,
  type LayoutRole,
  type RoleLayout,
} from './layout';

// Server side of the screen layouts (owner 2026-12-25): get_my_layout for Home and the bottom bar,
// role_layouts + set_role_layout for the owner's editor. Server state lives only in TanStack Query.

export const layoutKeys = {
  mine: (plantId: string) => ['my-layout', plantId] as const,
  all: (plantId: string) => ['role-layouts', plantId] as const,
};

/** The signed-in person's plant and layout role (highest role there). */
export function useLayoutRole() {
  const session = useRequiredSession();
  const userId = session.user.id;
  const areas = useAreas();
  const washroom = pickArea(areas.data, 'washroom');
  const plantId = washroom?.plant_id ?? areas.data?.[0]?.plant_id;
  const ownerPlants = useOwnerPlants(userId);
  const myRoles = useMyRoles(userId);
  const roles = myRoles.rolesFor(plantId);
  const isOwner = (ownerPlants.data?.length ?? 0) > 0 || roles.has('owner');
  const role: LayoutRole = layoutRoleOf(roles, isOwner);
  return {
    userId,
    plantId,
    washroomId: washroom?.id,
    role,
    isOwner,
    isManager: role === 'manager',
    areasPending: areas.isPending,
    /** Roles read (so the tabs never show one set, then swap). */
    known: myRoles.isSuccess && !ownerPlants.isPending && !!plantId,
  };
}

/**
 * The layout for the signed-in person. `ready` turns true once the server answered or failed
 * (a failure, e.g. offline, uses the role's default layout: the app always has a Home and a bar).
 */
export function useMyLayout(plantId: string | undefined, role: LayoutRole, known: boolean) {
  const query = useQuery({
    queryKey: layoutKeys.mine(plantId ?? ''),
    enabled: !!plantId && known,
    queryFn: async () =>
      (unwrap(await supabase.rpc('get_my_layout', { p_plant_id: plantId ?? '' })) ?? [])[0] ?? null,
    staleTime: 5 * 60_000,
    retry: 1,
  });
  const layout: RoleLayout = normalizeLayout(query.data, role);
  return { layout, ready: known && (query.isSuccess || query.isError) };
}

/** Every role's saved layout (owner's editor). Roles with no row get their default. */
export function useRoleLayouts(plantId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: layoutKeys.all(plantId ?? ''),
    enabled: !!plantId && enabled,
    queryFn: async (): Promise<Record<LayoutRole, RoleLayout>> => {
      const rows =
        unwrap(
          await supabase
            .from('role_layouts')
            .select('role, home_tiles, nav_tabs')
            .eq('plant_id', plantId ?? ''),
        ) ?? [];
      const out = {} as Record<LayoutRole, RoleLayout>;
      for (const role of LAYOUT_ROLES) {
        out[role] = normalizeLayout(
          rows.find((r) => r.role === role),
          role,
        );
      }
      return out;
    },
  });
}

export function useSaveRoleLayout(plantId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ role, layout }: { role: LayoutRole; layout: RoleLayout }) =>
      unwrap(
        await supabase.rpc('set_role_layout', {
          p_plant_id: plantId ?? '',
          p_role: role,
          ...toServer(layout),
        }),
      ),
    onSettled: async () => {
      await qc.invalidateQueries({ queryKey: layoutKeys.all(plantId ?? '') });
      await qc.invalidateQueries({ queryKey: layoutKeys.mine(plantId ?? '') });
    },
  });
}
