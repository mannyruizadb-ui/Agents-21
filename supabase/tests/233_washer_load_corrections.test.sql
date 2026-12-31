-- Owner 2026-12-25 (D), 20261225193051_add_washer_load_corrections: washer tap corrections by managers
-- and the owner, WITHOUT name + PIN (entry PINs removed 2026-11-07): the signed-in account is the
-- attribution. add_missed_washer_load (source manual_correction), void_washer_load (void + re-enter) and
-- the list get_recent_washer_loads. Owner: 30 days. Manager (owner 2026-12-26, "Lock washers too";
-- 20261231171408): only the running shift they are assigned to, whoever tapped; locked at shift end
-- (more in 234 and 237). Voided loads leave every total. No oracle, no
-- names. L2: queue fields in correction / undo / replay results are hidden from non-owners unless visible.
-- Matrix arrays: [owner, manager, lead, viewer, display, display-without-device, owner of B, anon].
begin;
\ir _fixtures.psql
select plan(45);

-- Washroom shifts relative to now: cur (running), recent (ended 1 h ago), old (ended 10 h ago);
-- 10 h → 9 h ago is off-shift.
insert into public.shifts (id, org_id, plant_id, area_id, name, start_local, end_local, days_of_week, active) values
  ('90000000-0000-0000-0000-0000000011a1', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), 'Cur', '00:00', '01:00', '{0}', false),
  ('90000000-0000-0000-0000-0000000011a2', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), 'Recent', '00:00', '01:00', '{0}', false),
  ('90000000-0000-0000-0000-0000000011a3', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), 'Old', '00:00', '01:00', '{0}', false);
insert into public.shift_instances (id, org_id, plant_id, area_id, shift_id, business_date, starts_at, ends_at) values
  ('91000000-0000-0000-0000-0000000011a1', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), '90000000-0000-0000-0000-0000000011a1',
   '2000-01-01', now() - interval '1 hour', now() + interval '5 hours'),
  ('91000000-0000-0000-0000-0000000011a2', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), '90000000-0000-0000-0000-0000000011a2',
   '2000-01-02', now() - interval '9 hours', now() - interval '1 hour'),
  ('91000000-0000-0000-0000-0000000011a3', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), '90000000-0000-0000-0000-0000000011a3',
   '2000-01-03', now() - interval '30 hours', now() - interval '10 hours');
create function pg_temp.si(p text) returns uuid language sql immutable as $$
  select (case p when 'cur' then '91000000-0000-0000-0000-0000000011a1' when 'recent' then '91000000-0000-0000-0000-0000000011a2'
                 when 'old' then '91000000-0000-0000-0000-0000000011a3' end)::uuid;
$$;
create function pg_temp.cid(n int) returns uuid language sql immutable as $$
  select ('c1100000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function pg_temp.w(n int) returns uuid language sql stable security definer as $$
  select id from public.washer_cycles where client_id = pg_temp.cid(n);
$$;
grant execute on function pg_temp.si(text), pg_temp.cid(int), pg_temp.w(int) to authenticated, anon;
-- The manager is assigned to the running and the recent shift (2026-12-26: assigned + running only).
select pg_temp.assign(pg_temp.si('cur')), pg_temp.assign(pg_temp.si('recent'));
insert into public.machines (id, org_id, plant_id, area_id, name, kind) values
  ('60000000-0000-0000-0000-0000000011d1', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), 'Dryer 1', 'dryer'),
  ('60000000-0000-0000-0000-0000000011b1', pg_temp.id('orgB'), pg_temp.id('plantB'), pg_temp.id('washB'), 'Washer B', 'washer');

select has_function('public', 'add_missed_washer_load', array['uuid', 'uuid', 'timestamp with time zone', 'boolean', 'uuid', 'uuid'], 'add_missed_washer_load(machine, group, started_at, rewash, client_id, queue_item_id)');
select has_function('public', 'void_washer_load', array['uuid', 'text'], 'void_washer_load(cycle, reason)');
select has_function('public', 'get_recent_washer_loads', array['uuid', 'uuid'], 'get_recent_washer_loads(plant, machine)');

-- ══ add_missed_washer_load ══════════════════════════════════════════════
select is(pg_temp.writes($$select public.add_missed_washer_load(pg_temp.id('machine'), pg_temp.id('gNapkin'), now() - interval '30 minutes', false, null)$$),
  '{VALIDATION_FAILED,VALIDATION_FAILED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,42501}',
  'matrix: owner and manager pass the role check (then need a client_id); lead, viewer, display and another tenant NOT_AUTHORIZED; anon no EXECUTE');
select is(pg_temp.val_as('owner', $$select row((r).shift_instance_id, (r).is_rewash, (r).duplicate, (r).voided_at is null)::text
            from (select public.add_missed_washer_load(pg_temp.id('machine'), pg_temp.id('gNapkin'), now() - interval '30 minutes', true, pg_temp.cid(1)) r) x$$),
  (select row(pg_temp.si('cur'), true, false, true)::text), 'the owner adds a missed rewash load to the running shift');
select is((select row(source, load_count, load_factor_used, staff_id, entered_by, production_date is not null, wash_formula_id, queue_item_id)::text
             from public.washer_cycles where id = pg_temp.w(1)),
  (select row('manual_correction'::app.cycle_source, 1, 1.00, null::uuid, pg_temp.id('owner'), true,
              (select g.wash_formula_id from public.wash_groups g where g.id = pg_temp.id('gNapkin')), null::uuid)::text),
  'stored as manual_correction: load factor snapshot, no staff, entered_by = the account, the group''s formula, production date, no queue item');
select is(pg_temp.val_as('owner', $$select (public.add_missed_washer_load(pg_temp.id('machine'), pg_temp.id('gNapkin'), now() - interval '30 minutes', true, pg_temp.cid(1))).duplicate::text$$),
  'true', 'idempotent on client_id');
select is(pg_temp.run_as('manager', $$select public.add_missed_washer_load(pg_temp.id('machine'), pg_temp.id('gNapkin'), now() - interval '30 minutes', true, pg_temp.cid(1))$$),
  'VALIDATION_FAILED', 'someone else''s client_id is not replayed to a manager');
select is(pg_temp.run_as('manager', $$select public.add_missed_washer_load(pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '3 hours', false, pg_temp.cid(2))$$),
  'NOT_AUTHORIZED', 'a manager assigned to the shift that ended 1 hour ago can no longer add to it (locked at shift end)');
-- Their own load of that shift, as option A (20261225193051) allowed them to add it.
select pg_temp.as_service($$insert into public.washer_cycles (org_id, plant_id, area_id, machine_id, wash_group_id, started_at, source, entered_by, client_id)
  values (pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '3 hours',
          'manual_correction', pg_temp.id('manager'), pg_temp.cid(2))$$);
select is(pg_temp.val_as('manager', $$select (public.add_missed_washer_load(pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '20 minutes', false, pg_temp.cid(3))).shift_instance_id::text$$),
  pg_temp.si('cur')::text, 'a manager adds a load to the running shift');
select is(array[
  pg_temp.run_as('manager', $$select public.add_missed_washer_load(pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '12 hours', false, gen_random_uuid())$$),
  pg_temp.run_as('manager', $$select public.add_missed_washer_load(pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '9 hours 30 minutes', false, gen_random_uuid())$$),
  pg_temp.run_as('manager', $$select public.add_missed_washer_load(pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '3 days', false, gen_random_uuid())$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED}',
  'a manager cannot add to an ended shift, off-shift, or days back: NOT_AUTHORIZED (owner-only)');
select is(pg_temp.val_as('owner', $$select (public.add_missed_washer_load(pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '12 hours', false, pg_temp.cid(4))).shift_instance_id::text$$),
  pg_temp.si('old')::text, 'the owner adds to an older shift');
select is(pg_temp.val_as('owner', $$select coalesce((public.add_missed_washer_load(pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '9 hours 30 minutes', false, pg_temp.cid(5))).shift_instance_id::text, 'off-shift')$$),
  'off-shift', 'the owner adds an off-shift load');
select is(array[
  pg_temp.run_as('owner', $$select public.add_missed_washer_load(pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '31 days', false, gen_random_uuid())$$),
  pg_temp.run_as('owner', $$select public.add_missed_washer_load(pg_temp.id('machine'), pg_temp.id('gMat'), now() + interval '5 minutes', false, gen_random_uuid())$$),
  pg_temp.run_as('owner', $$select public.add_missed_washer_load(pg_temp.id('machine'), pg_temp.id('gMat'), null, false, gen_random_uuid())$$)],
  '{OUT_OF_RANGE_TIMESTAMP,OUT_OF_RANGE_TIMESTAMP,OUT_OF_RANGE_TIMESTAMP}', 'owner: within 30 days and not in the future');
select is(array[
  pg_temp.run_as('owner', $$select public.add_missed_washer_load('60000000-0000-0000-0000-0000000011d1', pg_temp.id('gMat'), now() - interval '5 minutes', false, gen_random_uuid())$$),
  pg_temp.run_as('owner', $$select public.add_missed_washer_load(pg_temp.id('machine'), pg_temp.id('groupB'), now() - interval '5 minutes', false, gen_random_uuid())$$),
  pg_temp.run_as('owner', $$select public.add_missed_washer_load(pg_temp.id('machine'), null, now() - interval '5 minutes', false, gen_random_uuid())$$),
  pg_temp.run_as('owner', $$select public.add_missed_washer_load(pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '5 minutes', null, gen_random_uuid())$$),
  pg_temp.run_as('owner', $$select public.add_missed_washer_load(pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '5 minutes', false, null)$$)],
  '{VALIDATION_FAILED,VALIDATION_FAILED,VALIDATION_FAILED,VALIDATION_FAILED,VALIDATION_FAILED}',
  'not a washer, another tenant''s or no wash group, null rewash, no client_id');
select is(array[
  pg_temp.run_as('manager', $$select public.add_missed_washer_load('60000000-0000-0000-0000-0000000011b1', pg_temp.id('gMat'), now(), false, gen_random_uuid())$$),
  pg_temp.run_as('manager', $$select public.add_missed_washer_load(gen_random_uuid(), pg_temp.id('gMat'), now(), false, gen_random_uuid())$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED}', 'another tenant''s washer and a missing one: the same NOT_AUTHORIZED');
select is((select standard_loads from public.washroom_by_shift where shift_instance_id = pg_temp.si('cur') and wash_group_id = pg_temp.id('gMat')),
  1.00::numeric, 'an added load counts in the shift totals like a tap');

-- ══ void_washer_load ════════════════════════════════════════════════════
-- A tap by the owner in the running shift (6), an Accu-Flow import (7).
select is(pg_temp.run_as('owner', $$select public.start_washer_load(pg_temp.id('machine'), pg_temp.cid(6), null, pg_temp.id('gTowel'))$$), '1', 'fixture: a tap now');
insert into public.washer_cycles (org_id, plant_id, area_id, machine_id, wash_group_id, started_at, source, external_id, client_id)
values (pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('machine'), pg_temp.id('gTowel'), now() - interval '10 minutes', 'accuflow_csv', 'X-1', pg_temp.cid(7));
select is(pg_temp.writes($$select public.void_washer_load(pg_temp.w(6), null)$$),
  '{VALIDATION_FAILED,VALIDATION_FAILED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,42501}',
  'matrix: owner and manager pass the role check (then need a reason); others NOT_AUTHORIZED; anon no EXECUTE');
select is(array[
  pg_temp.run_as('manager', $$select public.void_washer_load(pg_temp.w(4), 'x')$$),
  pg_temp.run_as('manager', $$select public.void_washer_load(pg_temp.w(5), 'x')$$),
  pg_temp.run_as('manager', $$select public.void_washer_load(gen_random_uuid(), 'x')$$),
  pg_temp.run_as('ownerB', $$select public.void_washer_load(pg_temp.w(6), 'x')$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED}',
  'a manager: an ended shift, off-shift, a missing id and another tenant are one error');
select is(array[
  pg_temp.run_as('manager', $$select public.void_washer_load(pg_temp.w(6), '   ')$$),
  pg_temp.run_as('owner', $$select public.void_washer_load(pg_temp.w(7), 'import')$$)],
  '{VALIDATION_FAILED,VALIDATION_FAILED}', 'a blank reason is refused; imports are not voided here');
select is(pg_temp.val_as('manager', $$select ((r).voided_at is not null and not (r).duplicate)::text
            from (select public.void_washer_load(pg_temp.w(6), 'wrong washer') r) x$$),
  'true', 'a manager voids the owner''s tap of the running shift');
select is((select row(void_reason, voided_by)::text from public.washer_cycles where id = pg_temp.w(6)),
  (select row('wrong washer', pg_temp.id('manager'))::text), 'reason and the account stored');
select is(pg_temp.val_as('manager', $$select (public.void_washer_load(pg_temp.w(6), 'again')).duplicate::text$$),
  'true', 'already voided: duplicate (no second update)');
select is(array[pg_temp.run_as('manager', $$select public.void_washer_load(pg_temp.w(2), 'not run')$$),
                pg_temp.val_as('owner', $$select ((r).voided_at is not null)::text from (select public.void_washer_load(pg_temp.w(2), 'not run') r) x$$)],
  '{NOT_AUTHORIZED,true}', 'their own load of the shift that ended 1 hour ago: NOT_AUTHORIZED for the manager (no 5 h window); the owner voids it');
select is(pg_temp.val_as('owner', $$select ((r).voided_at is not null)::text from (select public.void_washer_load(pg_temp.w(4), 'dup') r) x$$),
  'true', 'the owner voids a load of an older shift');
select is(pg_temp.run_as('manager', $$select public.void_washer_load(pg_temp.w(4), 'x')$$), 'NOT_AUTHORIZED',
  'an old voided load is still NOT_AUTHORIZED for a manager (checked before the voided shortcut)');
select is(array[pg_temp.run_as('owner', $$select voided_by from public.washer_cycles$$),
                pg_temp.run_as('owner', $$select entered_by from public.washer_cycles$$)],
  '{42501,42501}', 'voided_by and entered_by are never selectable');
select ok(exists (select 1 from public.audit_log where entity = 'washer_cycles' and entity_id = pg_temp.w(6) and action = 'washer_cycles.update' and after->>'voided_at' is not null
                     and not (after ?| array['voided_by', 'staff_id', 'entered_by'])),
  'the void is audited (washer_cycles.update) without who-entered keys');
select is((select coalesce(sum(loads_run), 0)::int from public.washroom_by_shift where shift_instance_id = pg_temp.si('recent')), 0,
  'a voided load leaves the shift totals');
select is(pg_temp.as_service($$update public.washer_cycles set voided_at = now(), void_reason = 'x' where id = pg_temp.w(3)$$),
  '23514', 'a void needs the account too (void columns are all or nothing)');

-- ══ get_recent_washer_loads ═════════════════════════════════════════════
select is(pg_temp.reads($$select * from public.get_recent_washer_loads(pg_temp.id('plantA'))$$),
  '{7,4,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,42501}',
  'matrix: the owner sees 30 days; a manager only the running shift they are assigned to (not their own load of the ended one); others NOT_AUTHORIZED');
select is(pg_temp.val_as('manager', $$select string_agg(source::text || ':' || (fixable_until is not null)::text, ',' order by started_at)
                                        from public.get_recent_washer_loads(pg_temp.id('plantA'))$$),
  'manual_correction:true,manual_correction:true,accuflow_csv:false,manual:false',
  'manager list: the running shift''s loads only; fixable_until null once voided or for an import');
select is(pg_temp.val_as('manager', $$select fixable_until::text from public.get_recent_washer_loads(pg_temp.id('plantA')) where id = pg_temp.w(3)$$),
  (select ends_at from public.shift_instances where id = pg_temp.si('cur'))::text,
  'a manager''s own load: fixable_until = the running shift''s end (no + 5 h)');
select is(pg_temp.val_as('owner', $$select row(fixable_until, machine_name, wash_group_name)::text from public.get_recent_washer_loads(pg_temp.id('plantA')) where id = pg_temp.w(5)$$),
  (select row(started_at + interval '30 days', 'Washer 1', 'Mats')::text from public.washer_cycles where id = pg_temp.w(5)),
  'the owner''s fixable_until = started + 30 days; machine and group names (no person names)');
select is(pg_temp.val_as('owner', $$select (fixable_until is null)::text from public.get_recent_washer_loads(pg_temp.id('plantA')) where id = pg_temp.w(7)$$),
  'true', 'an import is listed but not fixable here');
select is(array[pg_temp.val_as('owner', $$select count(*)::text from public.get_recent_washer_loads(pg_temp.id('plantA'), '60000000-0000-0000-0000-0000000011d1')$$),
                pg_temp.run_as('manager', $$select * from public.get_recent_washer_loads(pg_temp.id('plantB'))$$, true),
                pg_temp.run_as('manager', $$select * from public.get_recent_washer_loads(null)$$, true)],
  '{0,NOT_AUTHORIZED,NOT_AUTHORIZED}', 'machine filter; another tenant''s plant and null are NOT_AUTHORIZED');
select is((select array_agg(p.parameter_name::text order by p.ordinal_position) from information_schema.parameters p
            join information_schema.routines r on r.specific_name = p.specific_name
           where r.routine_schema = 'public' and r.routine_name = 'get_recent_washer_loads' and p.parameter_mode = 'OUT'
             and p.parameter_name::text in ('entered_by', 'staff_id', 'voided_by', 'created_by')), null,
  'no who-entered columns in the list');

-- ══ Same org, other plant: a manager of plant A2 has no say in plant A ══
insert into auth.users (id, email) values ('aaaaaaaa-0000-0000-0000-0000000011e2', 'manager@a2.test');
insert into public.memberships (user_id, org_id, plant_id, role) values
  ('aaaaaaaa-0000-0000-0000-0000000011e2', pg_temp.id('orgA'), pg_temp.id('plantA2'), 'manager');
create function pg_temp.as_a2(p_sql text) returns text language plpgsql as $$
declare
  n bigint;
begin
  perform pg_temp.login('aaaaaaaa-0000-0000-0000-0000000011e2');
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
select is(array[
  pg_temp.as_a2($$select public.void_washer_load(pg_temp.w(3), 'x')$$),
  pg_temp.as_a2($$select public.add_missed_washer_load(pg_temp.id('machine'), pg_temp.id('gMat'), now() - interval '10 minutes', false, gen_random_uuid())$$),
  pg_temp.as_a2($$select * from public.get_recent_washer_loads(pg_temp.id('plantA'))$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED}',
  'a manager of another plant in the same org: void, add and list for plant A are NOT_AUTHORIZED');
select is((select voided_at is null from public.washer_cycles where id = pg_temp.w(3)), true, '... and the load is untouched');

-- ══ L2: queue fields hidden from non-owners unless the item is visible ═══
-- A queue item done 2 h ago (in the shift that ended: hidden from non-owners), with taps on it. The
-- manager's tap (001) is in the running shift (the only one a manager may fix since 2026-12-26).
insert into public.queue_items (id, org_id, plant_id, area_id, wash_group_id, qty, unit, position, created_by, client_id, status, started_at, completed_at, loads_started) values
  ('e2130000-0000-0000-0000-000000000001', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('gMat'), 3, 'load', 50,
   pg_temp.id('owner'), gen_random_uuid(), 'done', now() - interval '5 hours', now() - interval '2 hours', 3);
insert into public.washer_cycles (id, org_id, plant_id, area_id, machine_id, wash_group_id, started_at, source, entered_by, client_id, queue_item_id) values
  ('e2131000-0000-0000-0000-000000000001', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('machine'), pg_temp.id('gMat'),
   now() - interval '40 minutes', 'manual', pg_temp.id('manager'), 'c2130000-0000-0000-0000-000000000001', 'e2130000-0000-0000-0000-000000000001'),
  ('e2131000-0000-0000-0000-000000000002', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('machine'), pg_temp.id('gMat'),
   now() - interval '3 hours', 'manual', pg_temp.id('owner'), gen_random_uuid(), 'e2130000-0000-0000-0000-000000000001'),
  ('e2131000-0000-0000-0000-000000000003', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('machine'), pg_temp.id('gMat'),
   now() - interval '2 hours 10 minutes', 'manual', pg_temp.id('lead'), gen_random_uuid(), 'e2130000-0000-0000-0000-000000000001');
select is(pg_temp.val_as('manager', $$select row((r).queue_item_id is not null, (r).queue_status, (r).queue_version, (r).loads_started, (r).loads_needed, (r).voided_at is not null)::text
            from (select public.void_washer_load('e2131000-0000-0000-0000-000000000001', 'wrong washer') r) x$$),
  '(t,,,,,t)', 'L2: a manager voiding a running-shift tap linked to an item done in the ended shift does not see its status, version or loads');
select is(pg_temp.val_as('manager', $$select row((r).queue_status, (r).queue_version, (r).duplicate)::text
            from (select public.void_washer_load('e2131000-0000-0000-0000-000000000001', 'again') r) x$$),
  '(,,t)', 'L2: the already-voided replay hides them too');
select is(pg_temp.val_as('owner', $$select row((r).queue_status, (r).loads_started)::text
            from (select public.void_washer_load('e2131000-0000-0000-0000-000000000002', 'dup') r) x$$),
  '(done,3)', 'L2: the owner still gets the queue fields (a done item never changes on a void)');
select is(pg_temp.val_as('lead', $$select row((r).queue_status, (r).queue_version, (r).voided_at is not null)::text
            from (select public.undo_washer_load('e2131000-0000-0000-0000-000000000003') r) x$$),
  '(,,t)', 'L2: undo_washer_load (a tap recorded just now) hides a hidden item''s queue fields from a lead');
select is(array[pg_temp.val_as('lead', $$select row((r).duplicate, (r).queue_status, (r).loads_started)::text
                   from public.start_washer_load(pg_temp.id('machine'), 'c2130000-0000-0000-0000-000000000001') r$$),
                pg_temp.val_as('owner', $$select row((r).duplicate, (r).queue_status, (r).loads_started)::text
                   from public.start_washer_load(pg_temp.id('machine'), 'c2130000-0000-0000-0000-000000000001') r$$)],
  array['(t,,)', '(t,done,2)'], 'L2: start_washer_load replaying an old tap''s client_id hides the queue fields from a lead, not from the owner');

select * from finish();
rollback;
