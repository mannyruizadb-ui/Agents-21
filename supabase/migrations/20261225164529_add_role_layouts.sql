-- Owner decision 2026-12-25 (B): the owner sets the Home layout and the bottom-nav tabs per role
-- ("like how you can move and resize widgets"), in the app.
--
-- * public.role_layouts: one row per plant × role: home_tiles (ordered array of {id, size}) and
--   nav_tabs (exactly 3 tab ids; Home and More are fixed and never in the array). No row → the app's
--   built-in defaults. Written only through set_role_layout (owner). Read: the owner reads every role's
--   row; anyone else reads only their own role's row (RLS + get_my_layout). updated_by is kept for the
--   audit but never selectable (no names).
-- * The allowed tile and tab ids live in ONE place: app.layout_tile_ids() / app.layout_tab_ids().
--   Extend them there (CREATE OR REPLACE) when the app gains a tile or tab.
-- * Layout is presentation only: the server still decides what each screen returns per role.

create function app.layout_tile_ids()
returns text[] language sql immutable set search_path = '' as $$
  -- src/features/home/homePrefs.ts TILE_IDS (2026-12-25) + estimates and loadOut.
  select array['washers', 'machinesDown', 'nextTruck', 'tasks', 'dirtyWork', 'finishedGoods', 'queue', 'alerts',
               'estimates', 'loadOut'];
$$;
comment on function app.layout_tile_ids() is
  'Owner 2026-12-25: the Home tile ids role_layouts.home_tiles may use (the one allow-list; extend here).';
revoke all on function app.layout_tile_ids() from public, anon, authenticated;
grant execute on function app.layout_tile_ids() to service_role;

create function app.layout_tab_ids()
returns text[] language sql immutable set search_path = '' as $$
  -- The middle bottom-nav tabs (Home and More are fixed and never listed).
  select array['washers', 'queue', 'estimates', 'loadOut', 'finishedGoods', 'tasks'];
$$;
comment on function app.layout_tab_ids() is
  'Owner 2026-12-25: the bottom-nav tab ids role_layouts.nav_tabs may use (Home and More are fixed; extend here).';
revoke all on function app.layout_tab_ids() from public, anon, authenticated;
grant execute on function app.layout_tab_ids() to service_role;

create function app.layout_roles()
returns app.member_role[] language sql immutable set search_path = '' as $$
  select '{owner,manager,lead,viewer}'::app.member_role[];
$$;
comment on function app.layout_roles() is
  'Owner 2026-12-25: the roles a layout can be set for (display devices use the TV layouts, not these).';
revoke all on function app.layout_roles() from public, anon, authenticated;

-- Shape checks (used by the CHECK constraints, so even a service-role write is validated).
create function app.valid_home_tiles(p jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select p is not null
     and pg_catalog.jsonb_typeof(p) = 'array'
     and pg_catalog.jsonb_array_length(p) between 0 and 20
     and not exists (
           select 1 from pg_catalog.jsonb_array_elements(p) e
            where pg_catalog.jsonb_typeof(e) is distinct from 'object'
               or (select pg_catalog.array_agg(k order by k) from pg_catalog.jsonb_object_keys(e) k)
                  is distinct from array['id', 'size']
               or pg_catalog.jsonb_typeof(e -> 'id') is distinct from 'string'
               or pg_catalog.jsonb_typeof(e -> 'size') is distinct from 'string'
               or not coalesce((e ->> 'id') = any (app.layout_tile_ids()), false)
               or not coalesce((e ->> 'size') in ('small', 'wide'), false))
     and (select count(*) from pg_catalog.jsonb_array_elements(p) e)
         = (select count(distinct e ->> 'id') from pg_catalog.jsonb_array_elements(p) e);
$$;
comment on function app.valid_home_tiles(jsonb) is
  'Owner 2026-12-25: true when p is a JSON array of 0–20 objects with exactly the keys id (one of app.layout_tile_ids(), unique) and size (''small'' | ''wide'').';
revoke all on function app.valid_home_tiles(jsonb) from public, anon, authenticated;

create function app.valid_nav_tabs(p jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select p is not null
     and pg_catalog.jsonb_typeof(p) = 'array'
     and pg_catalog.jsonb_array_length(p) = 3
     and not exists (
           select 1 from pg_catalog.jsonb_array_elements(p) e
            where pg_catalog.jsonb_typeof(e) is distinct from 'string'
               or not coalesce((e #>> '{}') = any (app.layout_tab_ids()), false))
     and (select count(distinct e #>> '{}') from pg_catalog.jsonb_array_elements(p) e) = 3;
$$;
comment on function app.valid_nav_tabs(jsonb) is
  'Owner 2026-12-25: true when p is a JSON array of exactly 3 distinct tab ids from app.layout_tab_ids() (Home and More are fixed, never listed).';
revoke all on function app.valid_nav_tabs(jsonb) from public, anon, authenticated;

create table public.role_layouts (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null,
  plant_id    uuid not null,
  role        app.member_role not null,
  home_tiles  jsonb not null,
  nav_tabs    jsonb not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id),
  foreign key (plant_id, org_id) references public.plants(id, org_id),
  unique (plant_id, role),
  constraint role_layouts_role_allowed check (role = any (app.layout_roles())),
  constraint role_layouts_home_tiles_shape check (app.valid_home_tiles(home_tiles)),
  constraint role_layouts_nav_tabs_shape check (app.valid_nav_tabs(nav_tabs))
);
alter table public.role_layouts enable row level security;
create index role_layouts_plant_org_idx on public.role_layouts (plant_id, org_id);
create index role_layouts_updated_by_idx on public.role_layouts (updated_by);
comment on table public.role_layouts is
  'Owner 2026-12-25: the Home tiles (order + size) and the 3 middle bottom-nav tabs per plant and role, set by the owner in the app. No row = app defaults. Written only by set_role_layout; never deleted (set again to change). updated_by is audit-only, never selectable.';

create trigger role_layouts_touch_updated_at before update on public.role_layouts
  for each row execute function app.touch_updated_at();
create trigger role_layouts_prevent_delete before delete on public.role_layouts
  for each row execute function app.prevent_delete();
create trigger role_layouts_audit after insert or update on public.role_layouts
  for each row execute function app.audit();

-- Read: the owner reads every role's layout; anyone else only the row of a role they hold on the plant.
create policy role_layouts_select on public.role_layouts for select to authenticated
  using ((select app.has_role(plant_id, '{owner}')) or app.has_role(plant_id, array[role]));
revoke all on public.role_layouts from anon, authenticated;
grant select (id, org_id, plant_id, role, home_tiles, nav_tabs, created_at, updated_at) on public.role_layouts to authenticated;

-- ── set_role_layout (owner) ──────────────────────────────────────────────
create function public.set_role_layout(p_plant_id uuid, p_role app.member_role, p_home_tiles jsonb, p_nav_tabs jsonb)
returns table (
  plant_id   uuid,
  role       app.member_role,
  home_tiles jsonb,
  nav_tabs   jsonb,
  updated_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_org uuid;
  v_r   public.role_layouts;
begin
  -- Role check FIRST: a missing plant and another tenant's plant give the same answer.
  select p.org_id into v_org from public.plants p where p.id = p_plant_id;
  if v_org is null or not app.has_role(p_plant_id, '{owner}') then
    raise exception 'NOT_AUTHORIZED' using detail = 'set_role_layout requires owner on the plant';
  end if;
  if p_role is null or not (p_role = any (app.layout_roles())) then
    raise exception 'VALIDATION_FAILED' using detail = 'p_role: owner, manager, lead or viewer';
  end if;
  if not app.valid_home_tiles(p_home_tiles) then
    raise exception 'VALIDATION_FAILED'
      using detail = 'home_tiles: array of up to 20 {id, size} objects, unique ids from the allowed tiles, size small or wide';
  end if;
  if not app.valid_nav_tabs(p_nav_tabs) then
    raise exception 'VALIDATION_FAILED' using detail = 'nav_tabs: exactly 3 different allowed tab ids (Home and More are fixed)';
  end if;
  insert into public.role_layouts as l (org_id, plant_id, role, home_tiles, nav_tabs, updated_by)
  values (v_org, p_plant_id, p_role, p_home_tiles, p_nav_tabs, (select auth.uid()))
  on conflict (plant_id, role) do update
     set home_tiles = excluded.home_tiles, nav_tabs = excluded.nav_tabs, updated_by = excluded.updated_by
  returning l.* into v_r;
  return query select v_r.plant_id, v_r.role, v_r.home_tiles, v_r.nav_tabs, v_r.updated_at;
end;
$$;
comment on function public.set_role_layout(uuid, app.member_role, jsonb, jsonb) is
  'Owner 2026-12-25 (owner only): sets the Home tiles and bottom-nav tabs for one role (owner, manager, lead, viewer) of the plant; replaces any earlier layout for that role (audited, no names returned). p_home_tiles: JSON array (0–20) of {"id": <app.layout_tile_ids()>, "size": "small"|"wide"}, unique ids, in display order. p_nav_tabs: JSON array of exactly 3 different ids from app.layout_tab_ids() (Home first and More last are fixed). Returns plant_id, role, home_tiles, nav_tabs, updated_at. Errors: NOT_AUTHORIZED (missing plant, other tenant, not owner; one code), VALIDATION_FAILED.';
revoke all on function public.set_role_layout(uuid, app.member_role, jsonb, jsonb) from public, anon;
grant execute on function public.set_role_layout(uuid, app.member_role, jsonb, jsonb) to authenticated, service_role;

-- ── get_my_layout ────────────────────────────────────────────────────────
create function public.get_my_layout(p_plant_id uuid)
returns table (
  role       app.member_role,
  home_tiles jsonb,
  nav_tabs   jsonb,
  updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_role app.member_role;
begin
  -- The caller's highest role on the plant (owner > manager > lead > viewer). Display accounts and
  -- callers with no role get NOT_AUTHORIZED, the same as a missing or foreign plant.
  select r into v_role
    from pg_catalog.unnest(app.layout_roles()) with ordinality as x(r, o)
   where app.has_role(p_plant_id, array[r])
   order by o
   limit 1;
  if p_plant_id is null or v_role is null then
    raise exception 'NOT_AUTHORIZED' using detail = 'get_my_layout requires owner, manager, lead or viewer on the plant';
  end if;
  -- Zero rows = no layout set for the role: the app uses its defaults.
  return query
    select l.role, l.home_tiles, l.nav_tabs, l.updated_at
      from public.role_layouts l
     where l.plant_id = p_plant_id and l.role = v_role;
end;
$$;
comment on function public.get_my_layout(uuid) is
  'Owner 2026-12-25 (owner, manager, lead, viewer): the layout the owner set for the caller''s role on the plant (highest role: owner > manager > lead > viewer). One row (role, home_tiles, nav_tabs, updated_at), or NO row when none is set (use the app defaults). Errors: NOT_AUTHORIZED (missing plant, other tenant, no role, display account, must_change_password; one code).';
revoke all on function public.get_my_layout(uuid) from public, anon;
grant execute on function public.get_my_layout(uuid) to authenticated, service_role;
