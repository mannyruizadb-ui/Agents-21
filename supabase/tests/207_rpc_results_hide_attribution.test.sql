-- Security review 2026-12-25 (BLOCK → fix, 20261225163416): RPC results never carry who entered a row.
-- H1  record_finished_goods / void_finished_goods (insert, replay and duplicate paths): staff_id null.
-- H1b record_soil_estimate (insert and replay paths): entered_by and staff_id null.
-- M1  the five queue write RPCs: created_by, updated_by, updated_by_staff_id null.
-- The rows themselves keep the attribution (audit). Also the reviewer's attack cases on
-- void_finished_goods (other plant / tenant, empty reason, display, anon, demoted manager, skipped
-- running shift, org-wide owner).
-- Matrix arrays: [owner, manager, lead, viewer, display, display-without-device, owner of B, anon].
begin;
\ir _fixtures.psql
select plan(27);

-- Entry staff Ana and Ben (plant A).
insert into public.entry_staff (id, org_id, plant_id, display_name, pin_hash) values
  ('b0000000-0000-0000-0000-0000000000a1', pg_temp.id('orgA'), pg_temp.id('plantA'), 'Ana', extensions.crypt('2580', extensions.gen_salt('bf'))),
  ('b0000000-0000-0000-0000-0000000000a2', pg_temp.id('orgA'), pg_temp.id('plantA'), 'Ben', extensions.crypt('1470', extensions.gen_salt('bf')));
create function pg_temp.ana() returns uuid language sql as $$
  select (public.start_staff_session('b0000000-0000-0000-0000-0000000000a1', '2580')).staff_session_id;
$$;
create function pg_temp.ben() returns uuid language sql as $$
  select (public.start_staff_session('b0000000-0000-0000-0000-0000000000a2', '1470')).staff_session_id;
$$;
create function pg_temp.cid(n int) returns uuid language sql immutable as $$
  select ('c0000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
$$;
grant execute on function pg_temp.ana(), pg_temp.ben(), pg_temp.cid(int) to authenticated, anon;

-- Extra accounts: a manager of plant A2 only (same org), a manager of plant B, and a plant A manager
-- who is demoted to lead below.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-0000000000e1', 'manager@a2.test'),
  ('aaaaaaaa-0000-0000-0000-0000000000e2', 'manager@b.test'),
  ('aaaaaaaa-0000-0000-0000-0000000000e3', 'demoted@a.test');
insert into public.memberships (user_id, org_id, plant_id, role) values
  ('aaaaaaaa-0000-0000-0000-0000000000e1', pg_temp.id('orgA'), pg_temp.id('plantA2'), 'manager'),
  ('aaaaaaaa-0000-0000-0000-0000000000e2', pg_temp.id('orgB'), pg_temp.id('plantB'), 'manager'),
  ('aaaaaaaa-0000-0000-0000-0000000000e3', pg_temp.id('orgA'), pg_temp.id('plantA'), 'manager');
-- run_as for any account id.
create function pg_temp.run_uid(p_uid uuid, p_sql text) returns text language plpgsql as $$
declare
  n bigint;
begin
  perform pg_temp.login(p_uid);
  execute p_sql;
  get diagnostics n = row_count;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return n::text;
exception when others then
  perform set_config('request.jwt.claims', '', true);
  return case when sqlstate = 'P0001' then sqlerrm else sqlstate end;
end;
$$;

-- A shift running now in the spare area since 30 minutes (d1; entries 2 and 3 predate it, so they are
-- off-shift), and one running for 8 hours but skipped in finishing (d3).
insert into public.shifts (id, org_id, plant_id, area_id, name, start_local, end_local, days_of_week, active) values
  ('90000000-0000-0000-0000-0000000000d1', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('spare'), 'Now', '00:00', '01:00', '{0}', false),
  ('90000000-0000-0000-0000-0000000000d3', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('fin'), 'Skipped', '00:00', '01:00', '{0}', false);
insert into public.shift_instances (id, org_id, plant_id, area_id, shift_id, business_date, starts_at, ends_at) values
  ('91000000-0000-0000-0000-0000000000d1', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('spare'), '90000000-0000-0000-0000-0000000000d1', '2000-01-01', now() - interval '30 minutes', now() + interval '1 hour'),
  ('91000000-0000-0000-0000-0000000000d3', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('fin'), '90000000-0000-0000-0000-0000000000d3', '2000-01-01', now() - interval '8 hours', now() + interval '1 hour');
update public.shift_instances set skipped_at = now() where id = '91000000-0000-0000-0000-0000000000d3';

-- Entries (loose_pieces = the entry number; ids e7…0N):
--   1 owner, RUNNING shift d1, recorded 10 min ago     4 owner, SKIPPED running shift d3, recorded 6 h ago
--   2 owner, off-shift, recorded 6 h ago               5 manager, SKIPPED running shift d3, recorded 1 h ago
--   3 demoted manager, off-shift, recorded 1 h ago
insert into public.finished_goods_entries (id, org_id, plant_id, area_id, item_type_id, loose_pieces, occurred_at, created_at, entered_by, client_id, shift_instance_id) values
  ('e7000000-0000-0000-0000-000000000001', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('spare'), pg_temp.id('mat'), 1, now() - interval '20 minutes', now() - interval '10 minutes', pg_temp.id('owner'), gen_random_uuid(), '91000000-0000-0000-0000-0000000000d1'),
  ('e7000000-0000-0000-0000-000000000002', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('spare'), pg_temp.id('mat'), 2, now() - interval '6 hours', now() - interval '6 hours', pg_temp.id('owner'), gen_random_uuid(), null),
  ('e7000000-0000-0000-0000-000000000003', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('spare'), pg_temp.id('mat'), 3, now() - interval '1 hour', now() - interval '1 hour', 'aaaaaaaa-0000-0000-0000-0000000000e3', gen_random_uuid(), null),
  ('e7000000-0000-0000-0000-000000000004', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('fin'), pg_temp.id('mat'), 4, now() - interval '6 hours', now() - interval '6 hours', pg_temp.id('owner'), gen_random_uuid(), '91000000-0000-0000-0000-0000000000d3'),
  ('e7000000-0000-0000-0000-000000000005', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('fin'), pg_temp.id('mat'), 5, now() - interval '1 hour', now() - interval '1 hour', pg_temp.id('manager'), gen_random_uuid(), '91000000-0000-0000-0000-0000000000d3');

select is((select array_agg(coalesce(shift_instance_id::text, 'off') order by loose_pieces) from public.finished_goods_entries where id::text like 'e7000000-%'),
  array['91000000-0000-0000-0000-0000000000d1', 'off', 'off', '91000000-0000-0000-0000-0000000000d3', '91000000-0000-0000-0000-0000000000d3'],
  'fixtures: entry 1 in the running shift, 2 and 3 off-shift, 4 and 5 in the skipped running shift');

-- ══ H1: finished goods results ════════════════════════════════════════════
select is(pg_temp.val_as('manager', $$select row(r.pieces, r.staff_id, r.duplicate)::text
                                       from public.record_finished_goods(pg_temp.id('mat'), 0, 7, pg_temp.cid(1), pg_temp.ana()) r$$),
  '(7,,f)', 'record_finished_goods: staff_id is null in the result');
select is(pg_temp.val_as('owner', $$select row(r.pieces, r.staff_id, r.duplicate)::text
                                     from public.record_finished_goods(pg_temp.id('napkin'), 1, 0, pg_temp.cid(1), null) r$$),
  '(7,,t)', 'H1: the owner replays the manager''s client_id (no session) → duplicate, staff_id null');
select is((select array[staff_id::text, entered_by::text] from public.finished_goods_entries where client_id = pg_temp.cid(1)),
  array['b0000000-0000-0000-0000-0000000000a1', pg_temp.id('manager')::text], 'the row itself keeps its attribution (audit)');
select set_config('test.f1', (select id::text from public.finished_goods_entries where client_id = pg_temp.cid(1)), true);
select is(pg_temp.val_as('manager', $$select row(r.void_reason, r.staff_id, r.duplicate)::text from public.void_finished_goods(current_setting('test.f1')::uuid, 'typo') r$$),
  '(typo,,f)', 'void_finished_goods: staff_id null');
select is(pg_temp.val_as('manager', $$select row(r.void_reason, r.staff_id, r.duplicate)::text from public.void_finished_goods(current_setting('test.f1')::uuid, 'again') r$$),
  '(typo,,t)', 'H1: voiding again (duplicate path) → staff_id null');
select is((select count(*)::int from pg_proc p where p.oid = 'app.finished_goods_result(uuid,boolean)'::regprocedure
             and obj_description(p.oid, 'pg_proc') like '%staff_id always null%'), 1, 'finished_goods_result documents the hidden staff_id');

-- ══ H1b: soil estimate results ════════════════════════════════════════════
select is(pg_temp.val_as('manager', $$select row(r.qty, r.entered_by, r.staff_id)::text
                                       from public.record_soil_estimate(pg_temp.id('gNapkin'), 3, 'load', pg_temp.cid(2), pg_temp.ben()) r$$),
  '(3.00,,)', 'record_soil_estimate: entered_by and staff_id null on insert');
select is(pg_temp.run_as('owner', $$select public.record_soil_estimate(pg_temp.id('gMat'), 2, 'load', pg_temp.cid(3), pg_temp.ana())$$), '1',
  'the owner records an estimate signed by Ana');
select is(pg_temp.val_as('manager', $$select row(r.qty, r.entered_by, r.staff_id)::text
                                       from public.record_soil_estimate(pg_temp.id('gMat'), 9, 'load', pg_temp.cid(3), null) r$$),
  '(2.00,,)', 'H1b: the manager replays the owner''s client_id → the saved row, entered_by and staff_id null');
select is((select array[staff_id::text, entered_by::text] from public.soil_estimates where client_id = pg_temp.cid(3)),
  array['b0000000-0000-0000-0000-0000000000a1', pg_temp.id('owner')::text], 'the estimate row keeps its attribution');

-- ══ M1: queue RPC results ═════════════════════════════════════════════════
select is(pg_temp.val_as('owner', $$select row(r.created_by, r.updated_by, r.updated_by_staff_id)::text
                                     from public.create_queue_item(pg_temp.id('wash'), 2, 'load', pg_temp.cid(4), pg_temp.id('gNapkin')) r$$),
  '(,,)', 'create_queue_item: no who-entered columns');
select is(pg_temp.val_as('owner', $$select row(r.created_by, r.updated_by, r.updated_by_staff_id)::text
                                     from public.create_queue_item(pg_temp.id('wash'), 2, 'load', pg_temp.cid(4), pg_temp.id('gNapkin')) r$$),
  '(,,)', 'create_queue_item replay: no who-entered columns');
select is(pg_temp.run_as('owner', $$select public.create_queue_item(pg_temp.id('wash'), 1, 'load', pg_temp.cid(5), pg_temp.id('gMat'))$$), '1', 'a second item');
create function pg_temp.qv(n int) returns int language sql stable as $$
  select version from public.queue_items where client_id = pg_temp.cid(n);
$$;
create function pg_temp.qid(n int) returns uuid language sql stable as $$
  select id from public.queue_items where client_id = pg_temp.cid(n);
$$;
select set_config('test.q4', pg_temp.qid(4)::text, true), set_config('test.v4', pg_temp.qv(4)::text, true);
select is(pg_temp.val_as('owner', $$select row(r.qty, r.created_by, r.updated_by, r.updated_by_staff_id)::text
                                     from public.update_queue_item(current_setting('test.q4')::uuid, current_setting('test.v4')::int, 3, 'load', false, false, 'more') r$$),
  '(3.00,,,)', 'update_queue_item: no who-entered columns');
select set_config('test.q5', pg_temp.qid(5)::text, true), set_config('test.v5', pg_temp.qv(5)::text, true);
select is(pg_temp.val_as('owner', $$select row(r.created_by, r.updated_by, r.updated_by_staff_id)::text
                                     from public.reorder_queue_item(current_setting('test.q5')::uuid, current_setting('test.v5')::int, null) r$$),
  '(,,)', 'reorder_queue_item: no who-entered columns');
select set_config('test.v4', pg_temp.qv(4)::text, true);
select is(pg_temp.val_as('manager', $$select row(r.status, r.created_by, r.updated_by, r.updated_by_staff_id)::text
                                       from public.set_queue_item_status(current_setting('test.q4')::uuid, 'in_progress', current_setting('test.v4')::int) r$$),
  '(in_progress,,,)', 'set_queue_item_status: no who-entered columns');
select set_config('test.v4', pg_temp.qv(4)::text, true);
select is(pg_temp.val_as('manager', $$select row(r.status, r.created_by, r.updated_by, r.updated_by_staff_id)::text
                                       from public.set_queue_item_status(current_setting('test.q4')::uuid, 'in_progress', current_setting('test.v4')::int) r$$),
  '(in_progress,,,)', 'set_queue_item_status, same status (early return): no who-entered columns');
select set_config('test.v5', pg_temp.qv(5)::text, true);
select is(pg_temp.val_as('owner', $$select row(r.status, r.created_by, r.updated_by, r.updated_by_staff_id)::text
                                     from public.cancel_queue_item(current_setting('test.q5')::uuid, current_setting('test.v5')::int) r$$),
  '(cancelled,,,)', 'cancel_queue_item: no who-entered columns');
select set_config('test.v5', pg_temp.qv(5)::text, true);
select is(pg_temp.val_as('owner', $$select row(r.status, r.created_by, r.updated_by, r.updated_by_staff_id)::text
                                     from public.cancel_queue_item(current_setting('test.q5')::uuid, current_setting('test.v5')::int) r$$),
  '(cancelled,,,)', 'cancel_queue_item, already cancelled (idempotent path): no who-entered columns');
select is((select array[created_by::text] from public.queue_items where client_id = pg_temp.cid(4)),
  array[pg_temp.id('owner')::text], 'the queue row keeps created_by (audit)');

-- ══ void_finished_goods: reviewer's attack cases ═══════════════════════════
select is(array[pg_temp.run_uid('aaaaaaaa-0000-0000-0000-0000000000e1', $$select public.void_finished_goods('e7000000-0000-0000-0000-000000000001', 'x')$$),
                pg_temp.run_uid('aaaaaaaa-0000-0000-0000-0000000000e2', $$select public.void_finished_goods('e7000000-0000-0000-0000-000000000001', 'x')$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED}', 'a manager of plant A2 (same org) and a manager of plant B cannot void a plant A running-shift entry');
select is(array[pg_temp.run_as('manager', $$select public.void_finished_goods('e7000000-0000-0000-0000-000000000002', '')$$),
                pg_temp.run_as('manager', $$select public.void_finished_goods(gen_random_uuid(), '')$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED}', 'an out-of-scope entry with an empty reason → NOT_AUTHORIZED (scope before validation), same as a missing id');
select is(array[pg_temp.run_as('display', $$select public.void_finished_goods('e7000000-0000-0000-0000-000000000001', 'x')$$),
                pg_temp.run_as('display_nodev', $$select public.void_finished_goods('e7000000-0000-0000-0000-000000000001', 'x')$$),
                pg_temp.run_as('anon', $$select public.void_finished_goods('e7000000-0000-0000-0000-000000000001', 'x')$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED,42501}', 'display accounts: NOT_AUTHORIZED; anon: no EXECUTE');
update public.memberships set role = 'lead' where user_id = 'aaaaaaaa-0000-0000-0000-0000000000e3';
select is(pg_temp.run_uid('aaaaaaaa-0000-0000-0000-0000000000e3', $$select public.void_finished_goods('e7000000-0000-0000-0000-000000000003', 'mine')$$),
  'NOT_AUTHORIZED', 'a manager demoted to lead cannot void their own 1-hour-old entry');
select is(array[pg_temp.run_as('manager', $$select public.void_finished_goods('e7000000-0000-0000-0000-000000000004', 'x')$$),
                pg_temp.run_as('manager', $$select public.void_finished_goods('e7000000-0000-0000-0000-000000000005', 'mine')$$)],
  '{NOT_AUTHORIZED,1}', 'a running but SKIPPED shift is not "running": refused, unless it is the manager''s own entry inside the window');
select is(pg_temp.val_as('owner', $$select row(r.pieces, r.duplicate, r.staff_id)::text from public.void_finished_goods('e7000000-0000-0000-0000-000000000002', 'old') r$$),
  '(2,f,)', 'the org-wide owner (membership with no plant) voids an entry outside the window and off-shift');

select * from finish();
rollback;
