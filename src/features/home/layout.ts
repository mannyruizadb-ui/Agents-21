// Screen layout per role (owner 2026-12-25): the owner sets, in Setup, which Home tiles each role
// sees (order + size) and the 3 middle bottom-bar tabs (Home first and More last are fixed).
// Stored on the server (public.role_layouts, set_role_layout / get_my_layout); no row = the defaults
// below. Pure: everything here is plain data in, plain data out, so it is unit-tested.
//
// The server's allow-lists (app.layout_tile_ids / app.layout_tab_ids) are LAYOUT_TILE_IDS and
// TAB_IDS. Two server tile ids have no tile of their own: "estimates" is the Dirty work tile and
// "loadOut" is the Next truck tile (both open those screens). They are never offered here and are
// dropped when read, so nothing is drawn twice or drawn blank.

/** Every tile id the server accepts (app.layout_tile_ids, 2026-12-25). */
export const LAYOUT_TILE_IDS = [
  'washers',
  'machinesDown',
  'nextTruck',
  'tasks',
  'dirtyWork',
  'finishedGoods',
  'queue',
  'alerts',
  'estimates',
  'loadOut',
] as const;

/** The tiles the app can draw (a subset of LAYOUT_TILE_IDS). */
export const TILE_IDS = [
  'washers',
  'machinesDown',
  'nextTruck',
  'tasks',
  'dirtyWork',
  'finishedGoods',
  'queue',
  'alerts',
] as const;
export type TileId = (typeof TILE_IDS)[number];

/** The middle bottom-bar tabs the server accepts (app.layout_tab_ids). */
export const TAB_IDS = [
  'washers',
  'queue',
  'estimates',
  'loadOut',
  'finishedGoods',
  'tasks',
] as const;
export type TabId = (typeof TAB_IDS)[number];

export const LAYOUT_ROLES = ['owner', 'manager', 'lead', 'viewer'] as const;
export type LayoutRole = (typeof LAYOUT_ROLES)[number];

export type TileSize = 'small' | 'wide';
export interface TileSpec {
  id: TileId;
  size: TileSize;
}
export type NavTabs = readonly [TabId, TabId, TabId];
export interface RoleLayout {
  tiles: TileSpec[];
  tabs: NavTabs;
}

const STAFF_ROLES: readonly LayoutRole[] = ['owner', 'manager'];

/**
 * The tiles a role can open. Leads and viewers can't open estimates, finished goods, tasks or
 * alerts (the server refuses them), so those would be dead ends on their Home.
 */
export function allowedTiles(role: LayoutRole): TileId[] {
  if (STAFF_ROLES.includes(role)) return [...TILE_IDS];
  return ['washers', 'machinesDown', 'queue', 'nextTruck'];
}

/** The tabs a role can open (leads and viewers: exactly 3, so there is nothing to choose wrong). */
export function allowedTabs(role: LayoutRole): TabId[] {
  if (STAFF_ROLES.includes(role)) return [...TAB_IDS];
  return ['washers', 'queue', 'loadOut'];
}

const small = (id: TileId): TileSpec => ({ id, size: 'small' });
const wide = (id: TileId): TileSpec => ({ id, size: 'wide' });

/** The built-in layout of each role, used until the owner saves one. */
export function defaultLayout(role: LayoutRole): RoleLayout {
  switch (role) {
    case 'owner':
      return {
        tiles: [
          small('washers'),
          small('queue'),
          wide('machinesDown'),
          small('dirtyWork'),
          small('finishedGoods'),
          small('nextTruck'),
          small('tasks'),
          small('alerts'),
        ],
        tabs: ['washers', 'queue', 'loadOut'],
      };
    case 'manager':
      // Owner 2026-12-25: Finished goods · Estimates · Load-out in the bar; washers stay on Home.
      return {
        tiles: [
          small('washers'),
          small('tasks'),
          wide('machinesDown'),
          small('nextTruck'),
          small('dirtyWork'),
          small('finishedGoods'),
          small('queue'),
          small('alerts'),
        ],
        tabs: ['finishedGoods', 'estimates', 'loadOut'],
      };
    case 'lead':
    case 'viewer':
      return {
        tiles: [small('washers'), small('queue'), wide('machinesDown'), small('nextTruck')],
        tabs: ['washers', 'queue', 'loadOut'],
      };
  }
}

const isTile = (x: unknown): x is TileId =>
  typeof x === 'string' && (TILE_IDS as readonly string[]).includes(x);
const isTab = (x: unknown): x is TabId =>
  typeof x === 'string' && (TAB_IDS as readonly string[]).includes(x);

/** Exactly 3 different tabs the role can open: the given ones first, topped up from the defaults. */
export function fixTabs(raw: readonly unknown[], role: LayoutRole): NavTabs {
  const allowed = allowedTabs(role);
  const out: TabId[] = [];
  const add = (x: unknown) => {
    if (out.length < 3 && isTab(x) && allowed.includes(x) && !out.includes(x)) out.push(x);
  };
  (Array.isArray(raw) ? raw : []).forEach(add);
  defaultLayout(role).tabs.forEach(add);
  allowed.forEach(add);
  return [out[0] ?? 'washers', out[1] ?? 'queue', out[2] ?? 'loadOut'];
}

/**
 * A layout from the server (get_my_layout or role_layouts) made safe for this role: unknown,
 * duplicate or not-allowed tiles dropped, bad sizes read as small, tabs fixed to 3. No row, or a
 * row with no usable tile, gives the role's default (an empty Home helps nobody).
 */
export function normalizeLayout(
  row: { home_tiles?: unknown; nav_tabs?: unknown } | null | undefined,
  role: LayoutRole,
): RoleLayout {
  const fallback = defaultLayout(role);
  if (!row) return fallback;
  const allowed = allowedTiles(role);
  const tiles: TileSpec[] = [];
  for (const e of Array.isArray(row.home_tiles) ? row.home_tiles : []) {
    if (!e || typeof e !== 'object') continue;
    const { id, size } = e as { id?: unknown; size?: unknown };
    if (!isTile(id) || !allowed.includes(id) || tiles.some((t) => t.id === id)) continue;
    tiles.push({ id, size: size === 'wide' ? 'wide' : 'small' });
  }
  const tabs = fixTabs(Array.isArray(row.nav_tabs) ? row.nav_tabs : [], role);
  return { tiles: tiles.length > 0 ? tiles : fallback.tiles, tabs };
}

/** The set_role_layout arguments for a layout. */
export function toServer(layout: RoleLayout): {
  p_home_tiles: { id: TileId; size: TileSize }[];
  p_nav_tabs: TabId[];
} {
  return {
    p_home_tiles: layout.tiles.map((t) => ({ id: t.id, size: t.size })),
    p_nav_tabs: [...layout.tabs],
  };
}

export function sameLayout(a: RoleLayout, b: RoleLayout): boolean {
  return JSON.stringify(toServer(a)) === JSON.stringify(toServer(b));
}

/** Why a layout can't be saved, or null. (The editor never builds one with more or fewer tabs.) */
export function layoutProblem(layout: RoleLayout): 'noTiles' | null {
  return layout.tiles.length === 0 ? 'noTiles' : null;
}

// ── Edits (each returns a new layout; out-of-range or impossible edits return it unchanged) ──

/** Tiles the role may add (allowed and not on Home yet), in the default order. */
export function addableTiles(layout: RoleLayout, role: LayoutRole): TileId[] {
  return allowedTiles(role).filter((id) => !layout.tiles.some((t) => t.id === id));
}

export function addTile(layout: RoleLayout, role: LayoutRole, id: TileId): RoleLayout {
  if (!addableTiles(layout, role).includes(id)) return layout;
  return { ...layout, tiles: [...layout.tiles, small(id)] };
}

export function removeTile(layout: RoleLayout, id: TileId): RoleLayout {
  return { ...layout, tiles: layout.tiles.filter((t) => t.id !== id) };
}

export function setTileSize(layout: RoleLayout, id: TileId, size: TileSize): RoleLayout {
  return { ...layout, tiles: layout.tiles.map((t) => (t.id === id ? { ...t, size } : t)) };
}

/** Moves the tile at `from` to index `to` (drag and drop). */
export function moveTileTo(layout: RoleLayout, from: number, to: number): RoleLayout {
  const n = layout.tiles.length;
  if (from === to || from < 0 || to < 0 || from >= n || to >= n) return layout;
  const tiles = [...layout.tiles];
  const [moved] = tiles.splice(from, 1);
  if (!moved) return layout;
  tiles.splice(to, 0, moved);
  return { ...layout, tiles };
}

/** One place up (-1) or down (+1): the keyboard and button alternative to dragging. */
export function moveTile(layout: RoleLayout, id: TileId, delta: -1 | 1): RoleLayout {
  const i = layout.tiles.findIndex((t) => t.id === id);
  return i < 0 ? layout : moveTileTo(layout, i, i + delta);
}

/**
 * Puts `tab` in bar slot `slot` (0–2). A tab already in another slot swaps places with the one
 * it replaces, so the bar always has 3 different tabs.
 */
export function setTab(
  layout: RoleLayout,
  role: LayoutRole,
  slot: 0 | 1 | 2,
  tab: TabId,
): RoleLayout {
  if (!allowedTabs(role).includes(tab)) return layout;
  const tabs: TabId[] = [...layout.tabs];
  const old = tabs[slot] as TabId;
  const other = tabs.indexOf(tab);
  tabs[slot] = tab;
  if (other >= 0 && other !== slot) tabs[other] = old;
  return { ...layout, tabs: [tabs[0] as TabId, tabs[1] as TabId, tabs[2] as TabId] };
}

/** The layout role of a person: their highest role on the plant (as get_my_layout picks it). */
export function layoutRoleOf(roles: ReadonlySet<string>, isOwner: boolean): LayoutRole {
  if (isOwner || roles.has('owner')) return 'owner';
  if (roles.has('manager')) return 'manager';
  if (roles.has('lead')) return 'lead';
  return 'viewer';
}
