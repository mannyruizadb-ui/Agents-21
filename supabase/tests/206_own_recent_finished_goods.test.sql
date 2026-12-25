-- Owner 2026-12-25: managers see and fix THEIR OWN finished-goods entries of the last 5 hours (server
-- insert time), whatever the entry's shift: get_my_recent_finished_goods and the manager rule in
-- void_finished_goods (own + 5 h, or the area's running shift). No oracle, no who-entered columns.
-- Matrix arrays: [owner, manager, lead, viewer, display, display-without-device, owner of B, anon].
begin;
\ir _fixtures.psql
select plan(27);

-- A second manager of plant A (someone else's entries), with its own run helper.
insert into auth.users (id, email) values ('aaaaaaaa-0000-0000-0000-0000000000d2', 'manager2@a.test');
insert into public.memberships (user_id, org_id, plant_id, role) values
  ('aaaaaaaa-0000-0000-0000-0000000000d2', pg_temp.id('orgA'), pg_temp.id('plantA'), 'manager');
create function pg_temp.as_m2(p_sql text, p_count boolean default true) returns text language plpgsql as $$
declare
  n bigint;
begin
  perform pg_temp.login('aaaaaaaa-0000-0000-0000-0000000000d2');
  if p_count then
    execute 'select count(*) from (' || p_sql || ') x' into n;
  else
    execute p_sql;
    get diagnostics n = row_count;
  end if;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return n::text;
exception when others then
  perform set_config('request.jwt.claims', '', true);
  return case when sqlstate = 'P0001' then sqlerrm else sqlstate end;
end;
$$;
-- Like run_as for the fixture manager, with app_metadata.must_change_password = true in the claims.
create function pg_temp.as_flagged(p_sql text) returns text language plpgsql as $$
declare
  n bigint;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.id('manager'), 'role', 'authenticated',
    'app_metadata', json_build_object('must_change_password', true))::text, true);
  perform set_config('role', 'authenticated', true);
  execute 'select count(*) from (' || p_sql || ') x' into n;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return n::text;
exception when others then
  perform set_config('request.jwt.claims', '', true);
  return case when sqlstate = 'P0001' then sqlerrm else sqlstate end;
end;
$$;

-- Spare area: a shift running now (d1) and one that ended an hour ago (d2).
insert into public.shifts (id, org_id, plant_id, area_id, name, start_local, end_local, days_of_week, active) values
  ('90000000-0000-0000-0000-0000000000d1', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('spare'), 'Now', '00:00', '01:00', '{0}', false),
  ('90000000-0000-0000-0000-0000000000d2', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('spare'), 'Past', '00:00', '01:00', '{0}', false);
insert into public.shift_instances (id, org_id, plant_id, area_id, shift_id, business_date, starts_at, ends_at) values
  ('91000000-0000-0000-0000-0000000000d1', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('spare'), '90000000-0000-0000-0000-0000000000d1', '2000-01-01', now() - interval '1 hour', now() + interval '1 hour'),
  ('91000000-0000-0000-0000-0000000000d2', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('spare'), '90000000-0000-0000-0000-0000000000d2', '2000-01-01', now() - interval '3 hours', now() - interval '1 hour');

-- Entries (pieces = loose_pieces = the entry number; ids e…0N):
--   1 manager, ended shift, recorded 1 h ago          5 manager 2, ended shift, recorded 1 h ago
--   2 manager, off-shift, recorded 4 h 59 min ago     6 manager 2, RUNNING shift, recorded 10 min ago
--   3 owner, ended shift, recorded 1 h ago            7 manager, ended shift, recorded 1 min ago but occurred
--   4 manager, ended shift, recorded 5 h 1 min ago      5 h 30 min ago (late sync from the offline outbox)
insert into public.finished_goods_entries (id, org_id, plant_id, area_id, item_type_id, loose_pieces, occurred_at, created_at, entered_by, client_id, shift_instance_id, note) values
  ('e6000000-0000-0000-0000-000000000001', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('spare'), pg_temp.id('mat'), 1, now() - interval '90 minutes', now() - interval '1 hour', pg_temp.id('manager'), gen_random_uuid(), '91000000-0000-0000-0000-0000000000d2', 'late one'),
  ('e6000000-0000-0000-0000-000000000002', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('spare'), pg_temp.id('mat'), 2, now() - interval '5 hours', now() - interval '4 hours 59 minutes', pg_temp.id('manager'), gen_random_uuid(), null, null),
  ('e6000000-0000-0000-0000-000000000003', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('spare'), pg_temp.id('mat'), 3, now() - interval '90 minutes', now() - interval '1 hour', pg_temp.id('owner'), gen_random_uuid(), '91000000-0000-0000-0000-0000000000d2', null),
  ('e6000000-0000-0000-0000-000000000004', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('spare'), pg_temp.id('mat'), 4, now() - interval '90 minutes', now() - interval '5 hours 1 minute', pg_temp.id('manager'), gen_random_uuid(), '91000000-0000-0000-0000-0000000000d2', null),
  ('e6000000-0000-0000-0000-000000000005', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('spare'), pg_temp.id('mat'), 5, now() - interval '90 minutes', now() - interval '1 hour', 'aaaaaaaa-0000-0000-0000-0000000000d2', gen_random_uuid(), '91000000-0000-0000-0000-0000000000d2', null),
  ('e6000000-0000-0000-0000-000000000006', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('spare'), pg_temp.id('mat'), 6, now() - interval '20 minutes', now() - interval '10 minutes', 'aaaaaaaa-0000-0000-0000-0000000000d2', gen_random_uuid(), '91000000-0000-0000-0000-0000000000d1', null),
  ('e6000000-0000-0000-0000-000000000007', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('spare'), pg_temp.id('mat'), 7, now() - interval '5 hours 30 minutes', now() - interval '1 minute', pg_temp.id('manager'), gen_random_uuid(), '91000000-0000-0000-0000-0000000000d2', null);
select is((select shift_instance_id from public.finished_goods_entries where id = 'e6000000-0000-0000-0000-000000000002'), null,
  'fixture: entry 2 is off-shift');

-- Entry 8: a real record_finished_goods call by the manager (name + PIN), off-shift in finishing.
insert into public.entry_staff (id, org_id, plant_id, display_name, pin_hash) values
  ('b0000000-0000-0000-0000-0000000000a2', pg_temp.id('orgA'), pg_temp.id('plantA'), 'Ben', extensions.crypt('1470', extensions.gen_salt('bf')));
select is(pg_temp.val_as('manager', $$select (public.record_finished_goods(pg_temp.id('mat'), 0, 8, 'c6000000-0000-0000-0000-000000000008',
            (public.start_staff_session('b0000000-0000-0000-0000-0000000000a2', '1470')).staff_session_id)).shift_instance_id::text$$),
  null, 'fixture: entry 8 is recorded through the RPC, off-shift (no running finishing shift)');

-- ══ get_my_recent_finished_goods ══════════════════════════════════════════
select has_function('public', 'get_my_recent_finished_goods', array['uuid'], 'get_my_recent_finished_goods(uuid) exists');
select is(pg_temp.reads($$select * from public.get_my_recent_finished_goods(pg_temp.id('plantA'))$$),
  '{1,4,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,42501}',
  'matrix: owner and manager get their own rows; lead, viewer, display, other tenant NOT_AUTHORIZED; anon has no EXECUTE');
select is(pg_temp.val_as('manager', $$select string_agg(pieces::text, ',' order by recorded_at desc) from public.get_my_recent_finished_goods(pg_temp.id('plantA'))$$),
  '8,7,1,2', 'manager: own entries of the last 5 h (ended shift, off-shift, late outbox sync, RPC entry), newest first; not the 5 h 1 min one, not others''');
select is(pg_temp.run_as('manager', $$select 1 from public.finished_goods_entries where id in ('e6000000-0000-0000-0000-000000000001', 'e6000000-0000-0000-0000-000000000002', 'e6000000-0000-0000-0000-000000000007')$$, true),
  '0', 'why the RPC exists: RLS still hides these from the manager''s direct reads (not the running shift)');
select is(pg_temp.val_as('manager', $$select row(r.id, r.note, r.shift_instance_id, r.recorded_at = now() - interval '1 hour', r.fix_until = now() + interval '4 hours', r.occurred_at = now() - interval '90 minutes')::text
                                       from public.get_my_recent_finished_goods(pg_temp.id('plantA')) r where r.pieces = 1$$),
  '(e6000000-0000-0000-0000-000000000001,"late one",91000000-0000-0000-0000-0000000000d2,t,t,t)',
  'row: id, note, shift, recorded_at = insert time, fix_until = recorded_at + 5 h, occurred_at kept');
select is(pg_temp.as_m2($$select * from public.get_my_recent_finished_goods(pg_temp.id('plantA'))$$),
  '2', 'the other manager sees only their own two');
select is(pg_temp.val_as('owner', $$select string_agg(pieces::text, ',') from public.get_my_recent_finished_goods(pg_temp.id('plantA'))$$),
  '3', 'the owner may call it too: their own entries only');
select is(array[pg_temp.run_as('manager', $$select * from public.get_my_recent_finished_goods(pg_temp.id('plantB'))$$, true),
                pg_temp.run_as('manager', $$select * from public.get_my_recent_finished_goods(pg_temp.id('plantA2'))$$, true),
                pg_temp.run_as('manager', $$select * from public.get_my_recent_finished_goods(gen_random_uuid())$$, true),
                pg_temp.run_as('manager', $$select * from public.get_my_recent_finished_goods(null)$$, true),
                pg_temp.run_as('ownerB', $$select * from public.get_my_recent_finished_goods(pg_temp.id('plantA'))$$, true),
                pg_temp.run_as('nobody', $$select * from public.get_my_recent_finished_goods(pg_temp.id('plantA'))$$, true)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED}',
  'no oracle: other tenant''s plant, another plant of the org, a missing plant, null, other tenant''s owner, no membership → the same NOT_AUTHORIZED');
select is(pg_temp.as_flagged($$select * from public.get_my_recent_finished_goods(pg_temp.id('plantA'))$$),
  'NOT_AUTHORIZED', 'must_change_password: refused');
select is((select array_agg(n order by n) from pg_proc p, unnest(p.proargnames, p.proargmodes::text[]) as a(n, m)
            where p.oid = 'public.get_my_recent_finished_goods(uuid)'::regprocedure and m = 't'),
  '{area_id,client_id,fix_until,id,item_type_id,loose_pieces,note,occurred_at,pack_size_used,packs,pieces,production_date,recorded_at,shift_instance_id,void_reason,voided_at,wash_group_id}'::text[],
  'result columns: no entered_by, staff_id, voided_by or names');
select ok((select p.prosecdef and 'search_path=""' = any(p.proconfig) from pg_proc p where p.oid = 'public.get_my_recent_finished_goods(uuid)'::regprocedure),
  'security definer with an empty search_path');
select ok(not has_function_privilege('authenticated', 'app.finished_goods_fix_window()', 'execute')
          and not has_function_privilege('anon', 'public.get_my_recent_finished_goods(uuid)', 'execute'),
  'app.finished_goods_fix_window is internal; anon cannot call the RPC');
select is((select app.finished_goods_fix_window()), interval '5 hours', 'the window is 5 hours, in one place');

-- ══ void_finished_goods, manager rule ═════════════════════════════════════
select is(pg_temp.val_as('manager', $$select row(r.pieces, r.duplicate)::text from public.void_finished_goods('e6000000-0000-0000-0000-000000000001', 'counted twice') r$$),
  '(1,f)', 'manager voids their own entry of an ENDED shift, recorded 1 h ago');
select is(pg_temp.val_as('manager', $$select row(r.pieces, r.duplicate)::text from public.void_finished_goods('e6000000-0000-0000-0000-000000000002', 'wrong item') r$$),
  '(2,f)', 'manager voids their own OFF-SHIFT entry, recorded 4 h 59 min ago');
select is(pg_temp.val_as('manager', $$select row(r.pieces, r.duplicate)::text from public.void_finished_goods('e6000000-0000-0000-0000-000000000007', 'typo') r$$),
  '(7,f)', 'manager voids their own late-synced entry (occurred 5 h 30 min ago, recorded 1 min ago)');
select is(pg_temp.val_as('manager', $$select string_agg(pieces::text || ':' || coalesce(void_reason, '-'), ',' order by pieces) from public.get_my_recent_finished_goods(pg_temp.id('plantA'))$$),
  '1:counted twice,2:wrong item,7:typo,8:-', 'voided entries stay in the list, with their reason');
select is(pg_temp.run_as('manager', $$select public.void_finished_goods('e6000000-0000-0000-0000-000000000004', 'typo')$$),
  'NOT_AUTHORIZED', 'own entry recorded 5 h 1 min ago, outside the running shift: refused');
select is(array[pg_temp.run_as('manager', $$select public.void_finished_goods('e6000000-0000-0000-0000-000000000005', 'typo')$$),
                pg_temp.run_as('manager', $$select public.void_finished_goods('e6000000-0000-0000-0000-000000000003', 'typo')$$),
                pg_temp.run_as('manager', $$select public.void_finished_goods(gen_random_uuid(), 'typo')$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED}',
  'another manager''s or the owner''s late entry → the same NOT_AUTHORIZED as a missing id');
select is(pg_temp.val_as('manager', $$select row(r.pieces, r.duplicate)::text from public.void_finished_goods('e6000000-0000-0000-0000-000000000006', 'double count') r$$),
  '(6,f)', 'the current-shift rule stays: a manager voids another manager''s entry of the RUNNING shift');
-- Already voided by its owner: still out of scope for this manager (no duplicate=true, no row back).
select is(pg_temp.as_m2($$select public.void_finished_goods('e6000000-0000-0000-0000-000000000005', 'mine')$$, false), '1',
  'manager 2 voids their own late entry');
select is(pg_temp.run_as('manager', $$select public.void_finished_goods('e6000000-0000-0000-0000-000000000005', 'again')$$),
  'NOT_AUTHORIZED', 'an out-of-scope entry that is already voided is still NOT_AUTHORIZED (checked before the duplicate shortcut)');
select is(array[pg_temp.run_as('lead', $$select public.void_finished_goods('e6000000-0000-0000-0000-000000000006', 'x')$$),
                pg_temp.run_as('viewer', $$select public.void_finished_goods('e6000000-0000-0000-0000-000000000006', 'x')$$),
                pg_temp.run_as('ownerB', $$select public.void_finished_goods('e6000000-0000-0000-0000-000000000004', 'x')$$),
                pg_temp.as_flagged($$select public.void_finished_goods('e6000000-0000-0000-0000-000000000006', 'x')$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED}',
  'lead, viewer, other tenant''s owner, and a manager under must_change_password: refused');
select is(pg_temp.val_as('owner', $$select (public.void_finished_goods('e6000000-0000-0000-0000-000000000004', 'old typo')).duplicate::text$$),
  'false', 'the owner still voids any entry of the plant');
select is((select array_agg(voided_by::text order by loose_pieces) from public.finished_goods_entries where id in
            ('e6000000-0000-0000-0000-000000000001', 'e6000000-0000-0000-0000-000000000004', 'e6000000-0000-0000-0000-000000000006')),
  array[pg_temp.id('manager')::text, pg_temp.id('owner')::text, pg_temp.id('manager')::text], 'voided_by is the caller (audit), never returned to clients');

select * from finish();
rollback;
