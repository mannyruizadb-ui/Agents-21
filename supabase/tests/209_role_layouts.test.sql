-- Owner 2026-12-25 (B): the owner sets the Home tiles and bottom-nav tabs per role. role_layouts is
-- written only through set_role_layout (owner); get_my_layout returns the caller's role's layout or no
-- row (app defaults). Shapes are validated server side; no names in results.
-- Matrix arrays: [owner, manager, lead, viewer, display, display-without-device, owner of B, anon].
begin;
\ir _fixtures.psql
select plan(26);

create function pg_temp.tiles() returns jsonb language sql immutable as $$
  select '[{"id":"washers","size":"wide"},{"id":"tasks","size":"small"},{"id":"finishedGoods","size":"small"}]'::jsonb;
$$;
grant execute on function pg_temp.tiles() to authenticated, anon;

select has_table('public', 'role_layouts', 'role_layouts exists');
select is((select relrowsecurity from pg_class where oid = 'public.role_layouts'::regclass), true, 'RLS is enabled');

-- ══ set_role_layout: owner only ═════════════════════════════════════════
select is(pg_temp.writes($$select public.set_role_layout(pg_temp.id('plantA'), 'manager', pg_temp.tiles(), '["washers","estimates","loadOut"]')$$),
  '{1,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,42501}',
  'set_role_layout: owner only; another tenant''s owner NOT_AUTHORIZED; anon has no EXECUTE');
select is(array[pg_temp.run_as('ownerB', $$select public.set_role_layout(gen_random_uuid(), 'manager', '[]', '["washers","queue","tasks"]')$$),
                pg_temp.run_as('owner', $$select public.set_role_layout(null, 'manager', '[]', '["washers","queue","tasks"]')$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED}', 'a missing or null plant: the same NOT_AUTHORIZED');
select is(pg_temp.val_as('owner', $$select (r).nav_tabs::text from public.set_role_layout(pg_temp.id('plantA'), 'manager', pg_temp.tiles(), '["queue","tasks","washers"]') r$$),
  '["queue", "tasks", "washers"]', 'setting again replaces the layout (one row per plant and role)');
select is((select count(*)::int from public.role_layouts where plant_id = pg_temp.id('plantA') and role = 'manager'), 1, 'still one row');
select is((select updated_by from public.role_layouts where plant_id = pg_temp.id('plantA') and role = 'manager'), pg_temp.id('owner'),
  'updated_by is kept for the audit');
select ok(exists (select 1 from public.audit_log where entity = 'role_layouts' and action = 'role_layouts.update'
                     and not (after ? 'updated_by')), 'audited, without updated_by in the image');

-- ══ Validation ══════════════════════════════════════════════════════════
select is(array[
  pg_temp.run_as('owner', $$select public.set_role_layout(pg_temp.id('plantA'), 'display', '[]', '["washers","queue","tasks"]')$$),
  pg_temp.run_as('owner', $$select public.set_role_layout(pg_temp.id('plantA'), null, '[]', '["washers","queue","tasks"]')$$)],
  '{VALIDATION_FAILED,VALIDATION_FAILED}', 'role: display and null are refused');
select is(array[
  pg_temp.run_as('owner', $$select public.set_role_layout(pg_temp.id('plantA'), 'lead', null, '["washers","queue","tasks"]')$$),
  pg_temp.run_as('owner', $$select public.set_role_layout(pg_temp.id('plantA'), 'lead', '{}', '["washers","queue","tasks"]')$$),
  pg_temp.run_as('owner', $$select public.set_role_layout(pg_temp.id('plantA'), 'lead', '[{"id":"nope","size":"small"}]', '["washers","queue","tasks"]')$$),
  pg_temp.run_as('owner', $$select public.set_role_layout(pg_temp.id('plantA'), 'lead', '[{"id":"washers","size":"huge"}]', '["washers","queue","tasks"]')$$),
  pg_temp.run_as('owner', $$select public.set_role_layout(pg_temp.id('plantA'), 'lead', '[{"id":"washers"}]', '["washers","queue","tasks"]')$$),
  pg_temp.run_as('owner', $$select public.set_role_layout(pg_temp.id('plantA'), 'lead', '[{"id":"washers","size":"small","x":1}]', '["washers","queue","tasks"]')$$),
  pg_temp.run_as('owner', $$select public.set_role_layout(pg_temp.id('plantA'), 'lead', '[{}]', '["washers","queue","tasks"]')$$),
  pg_temp.run_as('owner', $$select public.set_role_layout(pg_temp.id('plantA'), 'lead', '["washers"]', '["washers","queue","tasks"]')$$),
  pg_temp.run_as('owner', $$select public.set_role_layout(pg_temp.id('plantA'), 'lead', '[{"id":1,"size":"small"}]', '["washers","queue","tasks"]')$$),
  pg_temp.run_as('owner', $$select public.set_role_layout(pg_temp.id('plantA'), 'lead', '[{"id":"washers","size":"small"},{"id":"washers","size":"wide"}]', '["washers","queue","tasks"]')$$)],
  '{VALIDATION_FAILED,VALIDATION_FAILED,VALIDATION_FAILED,VALIDATION_FAILED,VALIDATION_FAILED,VALIDATION_FAILED,VALIDATION_FAILED,VALIDATION_FAILED,VALIDATION_FAILED,VALIDATION_FAILED}',
  'home_tiles: null, not an array, unknown id, bad size, missing or extra keys, empty object, bare string, non-string id, duplicate id');
select is(pg_temp.run_as('owner', format($$select public.set_role_layout(pg_temp.id('plantA'), 'lead', %L, '["washers","queue","tasks"]')$$,
            (select jsonb_agg(jsonb_build_object('id', 'washers' || g, 'size', 'small')) from generate_series(1, 21) g))),
  'VALIDATION_FAILED', 'home_tiles: more than 20 refused');
select is(array[
  pg_temp.run_as('owner', $$select public.set_role_layout(pg_temp.id('plantA'), 'lead', '[]', '["washers","queue"]')$$),
  pg_temp.run_as('owner', $$select public.set_role_layout(pg_temp.id('plantA'), 'lead', '[]', '["washers","queue","tasks","loadOut"]')$$),
  pg_temp.run_as('owner', $$select public.set_role_layout(pg_temp.id('plantA'), 'lead', '[]', '["washers","queue","queue"]')$$),
  pg_temp.run_as('owner', $$select public.set_role_layout(pg_temp.id('plantA'), 'lead', '[]', '["home","queue","tasks"]')$$),
  pg_temp.run_as('owner', $$select public.set_role_layout(pg_temp.id('plantA'), 'lead', '[]', '["more","queue","tasks"]')$$),
  pg_temp.run_as('owner', $$select public.set_role_layout(pg_temp.id('plantA'), 'lead', '[]', '[1,"queue","tasks"]')$$),
  pg_temp.run_as('owner', $$select public.set_role_layout(pg_temp.id('plantA'), 'lead', '[]', null)$$),
  pg_temp.run_as('owner', $$select public.set_role_layout(pg_temp.id('plantA'), 'lead', '[]', '{"a":1}')$$)],
  '{VALIDATION_FAILED,VALIDATION_FAILED,VALIDATION_FAILED,VALIDATION_FAILED,VALIDATION_FAILED,VALIDATION_FAILED,VALIDATION_FAILED,VALIDATION_FAILED}',
  'nav_tabs: not 3, duplicate, Home / More (fixed), non-string, null, not an array');
select is(pg_temp.as_service($$insert into public.role_layouts (org_id, plant_id, role, home_tiles, nav_tabs)
                               values (pg_temp.id('orgA'), pg_temp.id('plantA'), 'viewer', '[{"id":"x","size":"small"}]', '["washers","queue","tasks"]')$$),
  '23514', 'the CHECK constraints validate even service-role writes');
select is(pg_temp.as_service($$insert into public.role_layouts (org_id, plant_id, role, home_tiles, nav_tabs)
                               values (pg_temp.id('orgB'), pg_temp.id('plantA'), 'viewer', '[]', '["washers","queue","tasks"]')$$),
  '23503', 'composite tenant FK: plant and org must match');
select is(pg_temp.val_as('owner', $$select (r).home_tiles::text from public.set_role_layout(pg_temp.id('plantA'), 'lead', '[]', '["washers","queue","tasks"]') r$$),
  '[]', 'an empty Home is allowed');

-- ══ Direct writes are closed ════════════════════════════════════════════
select is(pg_temp.writes($$insert into public.role_layouts (org_id, plant_id, role, home_tiles, nav_tabs)
                           values (pg_temp.id('orgA'), pg_temp.id('plantA'), 'viewer', '[]', '["washers","queue","tasks"]')$$),
  '{42501,42501,42501,42501,42501,42501,42501,42501}', 'no client inserts');
select is(pg_temp.writes($$update public.role_layouts set nav_tabs = '["washers","queue","tasks"]'$$),
  '{42501,42501,42501,42501,42501,42501,42501,42501}', 'no client updates');
select is(pg_temp.as_service($$delete from public.role_layouts$$), 'VALIDATION_FAILED', 'never deleted (set it again to change it)');

-- ══ Reads ═══════════════════════════════════════════════════════════════
select is(pg_temp.reads($$select 1 from public.role_layouts$$),
  '{2,1,1,0,0,0,0,42501}', 'RLS: the owner reads every role; a manager / lead only their own role''s row; others nothing');
select is(pg_temp.run_as('owner', $$select updated_by from public.role_layouts$$), '42501', 'updated_by is never selectable');
select is(pg_temp.reads($$select * from public.get_my_layout(pg_temp.id('plantA'))$$),
  '{0,1,1,0,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,42501}',
  'get_my_layout: own role''s row (none set for owner / viewer → no row = defaults); display and another tenant NOT_AUTHORIZED');
select is(pg_temp.val_as('manager', $$select row(role, home_tiles, nav_tabs)::text from public.get_my_layout(pg_temp.id('plantA'))$$),
  (select row('manager'::app.member_role, pg_temp.tiles(), '["queue","tasks","washers"]'::jsonb)::text), 'the manager gets the manager layout');
select is(pg_temp.run_as('manager', $$select * from public.get_my_layout(gen_random_uuid())$$), 'NOT_AUTHORIZED', 'a missing plant: NOT_AUTHORIZED');
select is(pg_temp.val_as('owner', $$select (r).role::text from public.set_role_layout(pg_temp.id('plantA'), 'owner', '[]', '["washers","queue","tasks"]') r$$),
  'owner', 'the owner can set their own role''s layout too');
select is(pg_temp.val_as('owner', $$select role::text from public.get_my_layout(pg_temp.id('plantA'))$$), 'owner',
  'an owner (also holding no other role) gets the owner layout');

-- ══ Allow-list lives in one place ═══════════════════════════════════════
select is(app.layout_tab_ids(), array['washers', 'queue', 'estimates', 'loadOut', 'finishedGoods', 'tasks'], 'tab allow-list');

select * from finish();
rollback;
