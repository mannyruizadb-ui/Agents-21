import { describe, expect, it } from 'vitest';
import {
  addableTiles,
  addTile,
  allowedTabs,
  defaultLayout,
  fixTabs,
  LAYOUT_TILE_IDS,
  layoutProblem,
  layoutRoleOf,
  moveTile,
  moveTileTo,
  normalizeLayout,
  removeTile,
  setTab,
  setTileSize,
  TAB_IDS,
  TILE_IDS,
  toServer,
} from './layout';

describe('defaults', () => {
  it('manager bar is Finished goods · Estimates · Load-out, washers stays a tile', () => {
    const m = defaultLayout('manager');
    expect(m.tabs).toEqual(['finishedGoods', 'estimates', 'loadOut']);
    expect(m.tiles.map((t) => t.id)).toContain('washers');
  });
  it('owner bar is unchanged (Washers · Queue · Load-out)', () => {
    expect(defaultLayout('owner').tabs).toEqual(['washers', 'queue', 'loadOut']);
  });
  it('lead and viewer Home includes Machines down', () => {
    for (const role of ['lead', 'viewer'] as const) {
      expect(defaultLayout(role).tiles.map((t) => t.id)).toContain('machinesDown');
    }
  });
  it('every default only uses tiles and tabs the role can open', () => {
    for (const role of ['owner', 'manager', 'lead', 'viewer'] as const) {
      const d = defaultLayout(role);
      expect(new Set(d.tabs).size).toBe(3);
      for (const tab of d.tabs) expect(allowedTabs(role)).toContain(tab);
      expect(
        normalizeLayout({ home_tiles: toServer(d).p_home_tiles, nav_tabs: d.tabs }, role),
      ).toEqual(d);
    }
  });
  it('drawable tiles and tabs are inside the server allow-lists', () => {
    for (const id of TILE_IDS) expect(LAYOUT_TILE_IDS).toContain(id);
    expect(TAB_IDS).toHaveLength(6);
  });
});

describe('normalizeLayout', () => {
  it('no row gives the default', () => {
    expect(normalizeLayout(null, 'manager')).toEqual(defaultLayout('manager'));
  });
  it('drops unknown, duplicate and not-drawable tiles; bad sizes read as small', () => {
    const l = normalizeLayout(
      {
        home_tiles: [
          { id: 'queue', size: 'wide' },
          { id: 'queue', size: 'small' },
          { id: 'estimates', size: 'small' }, // server id with no tile of its own
          { id: 'loadOut', size: 'wide' },
          { id: 'nope', size: 'small' },
          { id: 'tasks', size: 'huge' },
          'washers',
        ],
        nav_tabs: ['queue', 'tasks', 'washers'],
      },
      'owner',
    );
    expect(l.tiles).toEqual([
      { id: 'queue', size: 'wide' },
      { id: 'tasks', size: 'small' },
    ]);
    expect(l.tabs).toEqual(['queue', 'tasks', 'washers']);
  });
  it('a lead never gets staff-only tiles or tabs, whatever is stored', () => {
    const l = normalizeLayout(
      {
        home_tiles: [
          { id: 'finishedGoods', size: 'small' },
          { id: 'washers', size: 'small' },
        ],
        nav_tabs: ['finishedGoods', 'estimates', 'tasks'],
      },
      'lead',
    );
    expect(l.tiles).toEqual([{ id: 'washers', size: 'small' }]);
    expect(l.tabs).toEqual(['washers', 'queue', 'loadOut']);
  });
  it('a row with no usable tile falls back to the default tiles', () => {
    expect(normalizeLayout({ home_tiles: [], nav_tabs: [] }, 'viewer').tiles).toEqual(
      defaultLayout('viewer').tiles,
    );
  });
});

describe('fixTabs', () => {
  it('always returns 3 different allowed tabs', () => {
    expect(fixTabs(['tasks', 'tasks'], 'manager')).toEqual(['tasks', 'finishedGoods', 'estimates']);
    expect(fixTabs('x' as unknown as unknown[], 'owner')).toHaveLength(3);
    expect(fixTabs([], 'owner')).toEqual(['washers', 'queue', 'loadOut']);
  });
});

describe('edits', () => {
  const base = defaultLayout('owner');
  it('moves by one place and stays put at the ends', () => {
    expect(moveTile(base, 'queue', -1).tiles[0]?.id).toBe('queue');
    expect(moveTile(base, 'washers', -1)).toBe(base);
    const last = base.tiles[base.tiles.length - 1]?.id ?? 'alerts';
    expect(moveTile(base, last, 1)).toBe(base);
  });
  it('drag moves a tile to any place', () => {
    const l = moveTileTo(base, 0, 3);
    expect(l.tiles[3]?.id).toBe('washers');
    expect(l.tiles).toHaveLength(base.tiles.length);
    expect(moveTileTo(base, 0, 99)).toBe(base);
  });
  it('add / remove / size', () => {
    const fewer = removeTile(base, 'alerts');
    expect(addableTiles(fewer, 'owner')).toEqual(['alerts']);
    const back = addTile(fewer, 'owner', 'alerts');
    expect(back.tiles.at(-1)).toEqual({ id: 'alerts', size: 'small' });
    expect(addTile(back, 'owner', 'alerts')).toBe(back);
    expect(addTile(defaultLayout('lead'), 'lead', 'tasks').tiles.map((t) => t.id)).not.toContain(
      'tasks',
    );
    expect(setTileSize(base, 'washers', 'wide').tiles[0]).toEqual({ id: 'washers', size: 'wide' });
  });
  it('empty Home is refused', () => {
    expect(layoutProblem({ ...base, tiles: [] })).toBe('noTiles');
    expect(layoutProblem(base)).toBeNull();
  });
  it('choosing a tab already in the bar swaps, so there are always 3 different', () => {
    const l = setTab(base, 'owner', 0, 'loadOut');
    expect(l.tabs).toEqual(['loadOut', 'queue', 'washers']);
    expect(setTab(base, 'owner', 1, 'tasks').tabs).toEqual(['washers', 'tasks', 'loadOut']);
    expect(setTab(defaultLayout('lead'), 'lead', 0, 'tasks')).toEqual(defaultLayout('lead'));
  });
  it('toServer gives the set_role_layout shape', () => {
    expect(toServer(defaultLayout('lead'))).toEqual({
      p_home_tiles: [
        { id: 'washers', size: 'small' },
        { id: 'queue', size: 'small' },
        { id: 'machinesDown', size: 'wide' },
        { id: 'nextTruck', size: 'small' },
      ],
      p_nav_tabs: ['washers', 'queue', 'loadOut'],
    });
  });
});

describe('layoutRoleOf', () => {
  it('picks the highest role, like get_my_layout', () => {
    expect(layoutRoleOf(new Set(['manager', 'owner']), false)).toBe('owner');
    expect(layoutRoleOf(new Set(['manager', 'lead']), false)).toBe('manager');
    expect(layoutRoleOf(new Set(['lead']), false)).toBe('lead');
    expect(layoutRoleOf(new Set(), false)).toBe('viewer');
    expect(layoutRoleOf(new Set(), true)).toBe('owner');
  });
});
