-- Owner 2026-12-25, held review items:
-- M1 option A: managers correct any cycle of the running shift, plus ONLY their own cycles of a shift
--   that ended within 5 h; other people's previous-shift cycles are the owner's (absent from the list,
--   NOT_AUTHORIZED on void). Owner unchanged.
-- L4: corrections touch the queue only while the linked item is open: void gives a load back
--   (floor 0, version bump), add_missed_washer_load(p_queue_item_id) counts one like a tap.
begin;
\ir _fixtures.psql
select plan(29);

-- A second manager, with its own run helpers.
insert into auth.users (id, email) values ('aaaaaaaa-0000-0000-0000-0000000014d2', 'manager2@a.test');
insert into public.memberships (user_id, org_id, plant_id, role) values
  ('aaaaaaaa-0000-0000-0000-0000000014d2', pg_temp.id('orgA'), pg_temp.id('plantA'), 'manager');
create function pg_temp.m2(p_sql text) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.login('aaaaaaaa-0000-0000-0000-0000000014d2');
  execute p_sql into v;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return v;
exception when others then
  perform set_config('request.jwt.claims', '', true);
  return case when sqlstate = 'P0001' then sqlerrm else sqlstate end;
end;
$$;

-- Washroom: cur (running, started 1 h ago), recent (ended 1 h ago).
insert into public.shifts (id, org_id, plant_id, area_id, name, start_local, end_local, days_of_week, active) values
  ('90000000-0000-0000-0000-0000000014a1', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), 'Cur', '00:00', '01:00', '{0}', false),
  ('90000000-0000-0000-0000-0000000014a2', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), 'Recent', '00:00', '01:00', '{0}', false);
insert into public.shift_instances (id, org_id, plant_id, area_id, shift_id, business_date, starts_at, ends_at) values
  ('91000000-0000-0000-0000-0000000014a1', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), '90000000-0000-0000-0000-0000000014a1',
   '2000-01-01', now() - interval '1 hour', now() + interval '5 hours'),
  ('91000000-0000-0000-0000-0000000014a2', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), '90000000-0000-0000-0000-0000000014a2',
   '2000-01-02', now() - interval '9 hours', now() - interval '1 hour');
create function pg_temp.c(n int) returns uuid language sql immutable as $$
  select ('e2141000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function pg_temp.q(n int) returns uuid language sql immutable as $$
  select ('e2140000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function pg_temp.pin() returns uuid language sql volatile as $$
  select (public.start_staff_session('b0000000-0000-0000-0000-0000000014a1', '2580')).staff_session_id;
$$;
create function pg_temp.ql(n int) returns text language sql stable security definer as $$
  select row(status, loads_started, version)::text from public.queue_items where id = pg_temp.q(n);
$$;
create function pg_temp.wc(p_client uuid) returns uuid language sql stable security definer as $$
  select id from public.washer_cycles where client_id = p_client;
$$;
grant execute on function pg_temp.c(int), pg_temp.q(int), pg_temp.pin(), pg_temp.ql(int), pg_temp.wc(uuid) to authenticated;
insert into public.entry_staff (id, org_id, plant_id, display_name, pin_hash) values
  ('b0000000-0000-0000-0000-0000000014a1', pg_temp.id('orgA'), pg_temp.id('plantA'), 'Rosa', extensions.crypt('2580', extensions.gen_salt('bf')));

-- Queue: 1 open (in progress, 2 of 5 loads), 2 done, 3 queued with 0 loads, 4 queued 1 load,
-- 5 cancelled, 6 open in finishing, 7 open rewash (Mats).
insert into public.queue_items (id, org_id, plant_id, area_id, wash_group_id, qty, unit, position, created_by, client_id, status, started_at, completed_at, loads_started, is_rewash) values
  (pg_temp.q(1), pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('gMat'), 5, 'load', 1, pg_temp.id('owner'), gen_random_uuid(), 'in_progress', now() - interval '30 minutes', null, 2, false),
  (pg_temp.q(2), pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('gMat'), 3, 'load', 2, pg_temp.id('owner'), gen_random_uuid(), 'done', now() - interval '50 minutes', now() - interval '20 minutes', 3, false),
  (pg_temp.q(3), pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('gMat'), 2, 'load', 3, pg_temp.id('owner'), gen_random_uuid(), 'queued', null, null, 0, false),
  (pg_temp.q(4), pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('gMat'), 1, 'load', 4, pg_temp.id('owner'), gen_random_uuid(), 'queued', null, null, 0, false),
  (pg_temp.q(5), pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('gMat'), 1, 'load', 5, pg_temp.id('owner'), gen_random_uuid(), 'cancelled', null, null, 0, false),
  (pg_temp.q(6), pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('fin'), pg_temp.id('gMat'), 1, 'load', 6, pg_temp.id('owner'), gen_random_uuid(), 'queued', null, null, 0, false),
  (pg_temp.q(7), pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('gMat'), 4, 'load', 7, pg_temp.id('owner'), gen_random_uuid(), 'queued', null, null, 0, true);

-- Cycles: 1 recent by manager, 2 recent by manager2, 3 recent by the station tablet (lead account),
-- 4 cur by manager2, 5 cur by the tablet, 7 cur on queue 1, 8 cur on queue 2 (done), 9 cur on queue 3.
insert into public.washer_cycles (id, org_id, plant_id, area_id, machine_id, wash_group_id, started_at, source, entered_by, client_id, queue_item_id) values
  (pg_temp.c(1), pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '4 hours', 'manual', pg_temp.id('manager'), gen_random_uuid(), null),
  (pg_temp.c(2), pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '3 hours', 'manual', 'aaaaaaaa-0000-0000-0000-0000000014d2', gen_random_uuid(), null),
  (pg_temp.c(3), pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '2 hours', 'manual', pg_temp.id('lead'), gen_random_uuid(), null),
  (pg_temp.c(4), pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '50 minutes', 'manual', 'aaaaaaaa-0000-0000-0000-0000000014d2', gen_random_uuid(), null),
  (pg_temp.c(5), pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '40 minutes', 'manual', pg_temp.id('lead'), gen_random_uuid(), null),
  (pg_temp.c(7), pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '30 minutes', 'manual', pg_temp.id('lead'), gen_random_uuid(), pg_temp.q(1)),
  (pg_temp.c(8), pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '25 minutes', 'manual', pg_temp.id('lead'), gen_random_uuid(), pg_temp.q(2)),
  (pg_temp.c(9), pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '20 minutes', 'manual', pg_temp.id('lead'), gen_random_uuid(), pg_temp.q(3));

-- ══ M1: who sees what ═══════════════════════════════════════════════════
select is(pg_temp.val_as('manager', $$select string_agg(right(id::text, 2), ',' order by id) from public.get_recent_washer_loads(pg_temp.id('plantA'))$$),
  '01,04,05,07,08,09', 'manager: every running-shift cycle + only their own previous-shift cycle (not manager2''s or the tablet''s)');
select is(pg_temp.m2($$select string_agg(right(id::text, 2), ',' order by id) from public.get_recent_washer_loads(pg_temp.id('plantA'))$$),
  '02,04,05,07,08,09', 'the other manager sees their own previous-shift cycle instead');
select is(pg_temp.val_as('owner', $$select count(*)::text from public.get_recent_washer_loads(pg_temp.id('plantA'))$$), '8', 'the owner sees all');
select is(pg_temp.val_as('manager', $$select fixable_until::text from public.get_recent_washer_loads(pg_temp.id('plantA')) where id = pg_temp.c(1)$$),
  ((select ends_at from public.shift_instances where id = '91000000-0000-0000-0000-0000000014a2') + interval '5 hours')::text,
  'own previous-shift cycle: fixable until that shift''s end + 5 h');
select is(pg_temp.val_as('manager', $$select fixable_until::text from public.get_recent_washer_loads(pg_temp.id('plantA')) where id = pg_temp.c(4)$$),
  (select ends_at from public.shift_instances where id = '91000000-0000-0000-0000-0000000014a1')::text,
  'someone else''s running-shift cycle: fixable until the shift ends');
select is(pg_temp.m2($$select fixable_until::text from public.get_recent_washer_loads(pg_temp.id('plantA')) where id = pg_temp.c(4)$$),
  ((select ends_at from public.shift_instances where id = '91000000-0000-0000-0000-0000000014a1') + interval '5 hours')::text,
  'the same cycle for its author: shift end + 5 h');

-- ══ M1: void ════════════════════════════════════════════════════════════
select is(array[
  pg_temp.run_as('manager', $$select public.void_washer_load(null, pg_temp.c(2), 'x')$$),
  pg_temp.run_as('manager', $$select public.void_washer_load(null, pg_temp.c(3), 'x')$$),
  pg_temp.run_as('manager', $$select public.void_washer_load(null, gen_random_uuid(), 'x')$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED}',
  'a manager cannot void another manager''s or the tablet''s previous-shift tap (same error as a missing id)');
select is(pg_temp.val_as('manager', $$select ((public.void_washer_load(pg_temp.pin(), pg_temp.c(1), 'wrong washer')).voided_at is not null)::text$$),
  'true', 'a manager voids their own previous-shift tap');
select is(array[pg_temp.val_as('manager', $$select ((public.void_washer_load(pg_temp.pin(), pg_temp.c(4), 'x')).voided_at is not null)::text$$),
                pg_temp.val_as('manager', $$select ((public.void_washer_load(pg_temp.pin(), pg_temp.c(5), 'x')).voided_at is not null)::text$$)],
  '{true,true}', 'running-shift taps by anyone (another manager, the tablet) are still voidable');
select is(pg_temp.val_as('owner', $$select ((public.void_washer_load(pg_temp.pin(), pg_temp.c(2), 'owner fix')).voided_at is not null)::text$$),
  'true', 'the owner voids another manager''s previous-shift tap');
select is(pg_temp.run_as('manager', $$select public.void_washer_load(null, pg_temp.c(2), 'x')$$), 'NOT_AUTHORIZED',
  'still NOT_AUTHORIZED once voided (checked before the voided shortcut)');
select is(pg_temp.val_as('manager', $$select (public.add_missed_washer_load(pg_temp.pin(), pg_temp.id('machine'), pg_temp.id('gNapkin'),
            now() - interval '2 hours', false, 'c2140000-0000-0000-0000-000000000001')).shift_instance_id::text$$),
  '91000000-0000-0000-0000-0000000014a2', 'a manager still adds a load to the shift that ended');
select is(pg_temp.val_as('manager', $$select count(*)::text from public.get_recent_washer_loads(pg_temp.id('plantA'))
                                        where id = pg_temp.wc('c2140000-0000-0000-0000-000000000001')$$),
  '1', '... and it is their own, so it is listed for them');

-- ══ L4: void gives the load back only to an open item ═══════════════════
select is(pg_temp.ql(1), '(in_progress,2,1)', 'fixture: queue 1 in progress, 2 loads, version 1');
select is(pg_temp.val_as('owner', $$select ((public.void_washer_load(pg_temp.pin(), pg_temp.c(7), 'x')).voided_at is not null)::text$$), 'true', 'void the tap on queue 1');
select is(pg_temp.ql(1), '(in_progress,1,2)', 'open item: loads_started − 1, version bumped, status unchanged');
select is(pg_temp.val_as('owner', $$select ((public.void_washer_load(pg_temp.pin(), pg_temp.c(8), 'x')).voided_at is not null)::text$$), 'true', 'void the tap on queue 2');
select is(pg_temp.ql(2), '(done,3,1)', 'done item: never changed');
select is(pg_temp.val_as('manager', $$select ((public.void_washer_load(pg_temp.pin(), pg_temp.c(9), 'x')).voided_at is not null)::text$$), 'true', 'void the tap on queue 3');
select is(pg_temp.ql(3), '(queued,0,1)', 'floor: loads_started never goes below 0');

-- ══ L4: add_missed_washer_load with a queue item ════════════════════════
select hasnt_function('public', 'add_missed_washer_load', array['uuid', 'uuid', 'uuid', 'timestamp with time zone', 'boolean', 'uuid'],
  'the 6-argument add_missed_washer_load is gone');
select is(pg_temp.val_as('manager', $$select row((r).queue_item_id = pg_temp.q(1), (r).queue_status, (r).loads_started)::text
            from (select public.add_missed_washer_load(pg_temp.pin(), pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '10 minutes', false,
                         'c2140000-0000-0000-0000-000000000002', pg_temp.q(1)) r) x$$),
  '(t,in_progress,2)', 'an added load counts on the open item (loads_started + 1), visible to the manager');
select is(pg_temp.ql(1), '(in_progress,2,3)', 'queue 1: loads_started + 1, version bumped');
select is(pg_temp.val_as('manager', $$select (public.add_missed_washer_load(pg_temp.pin(), pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '10 minutes', false,
            'c2140000-0000-0000-0000-000000000002', pg_temp.q(1))).duplicate::text || pg_temp.ql(1)$$),
  'true(in_progress,2,3)', 'a retry with the same client_id is replayed without counting the load twice');
select is(pg_temp.val_as('owner', $$select ((public.add_missed_washer_load(pg_temp.pin(), pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '5 minutes', false,
            'c2140000-0000-0000-0000-000000000003', pg_temp.q(4))).queue_status)::text$$),
  'done', 'queued 1-load item: in_progress then done once the taps cover it, as start_washer_load');
select ok((select started_at is not null and completed_at is not null from public.queue_items where id = pg_temp.q(4)), 'started_at and completed_at stamped');
select is(pg_temp.val_as('owner', $$select (public.add_missed_washer_load(pg_temp.pin(), pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '5 minutes', false,
            'c2140000-0000-0000-0000-000000000004', pg_temp.q(7))).is_rewash::text$$),
  'true', 'the queue item''s rewash flag wins');
select is(array[
  pg_temp.run_as('manager', $$select public.add_missed_washer_load(pg_temp.pin(), pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '5 minutes', false, gen_random_uuid(), pg_temp.q(2))$$),
  pg_temp.run_as('manager', $$select public.add_missed_washer_load(pg_temp.pin(), pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '5 minutes', false, gen_random_uuid(), pg_temp.q(5))$$),
  pg_temp.run_as('manager', $$select public.add_missed_washer_load(pg_temp.pin(), pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '5 minutes', false, gen_random_uuid(), pg_temp.q(6))$$),
  pg_temp.run_as('manager', $$select public.add_missed_washer_load(pg_temp.pin(), pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '5 minutes', false, gen_random_uuid(), gen_random_uuid())$$),
  pg_temp.run_as('manager', $$select public.add_missed_washer_load(pg_temp.pin(), pg_temp.id('machine'), pg_temp.id('gNapkin'), now() - interval '5 minutes', false, gen_random_uuid(), pg_temp.q(3))$$)],
  '{VALIDATION_FAILED,VALIDATION_FAILED,VALIDATION_FAILED,VALIDATION_FAILED,VALIDATION_FAILED}',
  'refused: a done item, a cancelled item, another area''s item, a missing id, a different wash group');
select is(array[pg_temp.ql(2), pg_temp.ql(5)], array['(done,3,1)', '(cancelled,0,1)'], 'done and cancelled items untouched');

select * from finish();
rollback;
