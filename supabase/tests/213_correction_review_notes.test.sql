-- Security review 2026-12-25 of A–F (PASS WITH NOTES): L1 set_user_language target fully in scope,
-- L2 queue fields hidden from non-owners in correction / undo results, L3 import_batches sources.
begin;
\ir _fixtures.psql
select plan(12);

-- ══ L1 ══════════════════════════════════════════════════════════════════
-- ownerP: plant-scoped owner of plant A. split: lead of plant A AND viewer in org B.
-- gone: lead of plant A with a REVOKED viewer membership in plant A2.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-0000000013a1', 'split@a.test'),
  ('aaaaaaaa-0000-0000-0000-0000000013a2', 'gone@a.test');
insert into public.memberships (user_id, org_id, plant_id, role, revoked_at) values
  (pg_temp.id('ownerP'), pg_temp.id('orgA'), pg_temp.id('plantA'), 'owner', null),
  ('aaaaaaaa-0000-0000-0000-0000000013a1', pg_temp.id('orgA'), pg_temp.id('plantA'), 'lead', null),
  ('aaaaaaaa-0000-0000-0000-0000000013a1', pg_temp.id('orgB'), pg_temp.id('plantB'), 'viewer', null),
  ('aaaaaaaa-0000-0000-0000-0000000013a2', pg_temp.id('orgA'), pg_temp.id('plantA'), 'lead', null),
  ('aaaaaaaa-0000-0000-0000-0000000013a2', pg_temp.id('orgA'), pg_temp.id('plantA2'), 'viewer', now());

select is(array[
  pg_temp.run_as('owner', $$select public.set_user_language(pg_temp.id('plantA'), 'aaaaaaaa-0000-0000-0000-0000000013a1', 'es')$$),
  pg_temp.run_as('ownerP', $$select public.set_user_language(pg_temp.id('plantA'), 'aaaaaaaa-0000-0000-0000-0000000013a1', 'es')$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED}', 'L1: a person who also belongs to another org is out of scope, even for the org-wide owner');
select is(pg_temp.run_as('ownerP', $$select public.set_user_language(pg_temp.id('plantA'), pg_temp.id('owner'), 'es')$$), 'NOT_AUTHORIZED',
  'L1: a plant-scoped owner cannot change an org-wide owner''s language');
select is(array[
  pg_temp.run_as('ownerP', $$select public.set_user_language(pg_temp.id('plantA'), 'aaaaaaaa-0000-0000-0000-0000000013a2', 'es')$$),
  pg_temp.run_as('owner', $$select public.set_user_language(pg_temp.id('plantA'), 'aaaaaaaa-0000-0000-0000-0000000013a2', 'es')$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED}', 'L1: a revoked membership in another plant still blocks (as canManageTarget)');
select is(pg_temp.run_as('ownerP', $$select public.set_user_language(pg_temp.id('plantA'), pg_temp.id('lead'), 'es')$$), '1',
  'L1: a plant-scoped owner still sets the language of someone only in their plant');
select is(pg_temp.run_as('owner', $$select public.set_user_language(pg_temp.id('plantA'), pg_temp.id('owner'), 'es')$$), '1',
  'L1: the org-wide owner still sets their own (org-wide) language');

-- ══ L2 ══════════════════════════════════════════════════════════════════
-- A washroom shift that ended 1 hour ago; a queue item done in it; taps on it.
insert into public.shifts (id, org_id, plant_id, area_id, name, start_local, end_local, days_of_week, active) values
  ('90000000-0000-0000-0000-0000000013a1', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), 'Recent', '00:00', '01:00', '{0}', false);
insert into public.shift_instances (id, org_id, plant_id, area_id, shift_id, business_date, starts_at, ends_at) values
  ('91000000-0000-0000-0000-0000000013a1', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), '90000000-0000-0000-0000-0000000013a1',
   '2000-01-01', now() - interval '9 hours', now() - interval '1 hour');
insert into public.queue_items (id, org_id, plant_id, area_id, wash_group_id, qty, unit, position, created_by, client_id, status, started_at, completed_at, loads_started) values
  ('e2130000-0000-0000-0000-000000000001', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('gMat'), 3, 'load', 1,
   pg_temp.id('owner'), gen_random_uuid(), 'done', now() - interval '5 hours', now() - interval '2 hours', 3);
insert into public.washer_cycles (id, org_id, plant_id, area_id, machine_id, wash_group_id, started_at, source, entered_by, client_id, queue_item_id) values
  ('e2131000-0000-0000-0000-000000000001', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('machine'), pg_temp.id('gMat'),
   now() - interval '4 hours', 'manual', pg_temp.id('manager'), gen_random_uuid(), 'e2130000-0000-0000-0000-000000000001'),   -- the manager's own tap (M1 option A)
  ('e2131000-0000-0000-0000-000000000002', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('machine'), pg_temp.id('gMat'),
   now() - interval '3 hours', 'manual', pg_temp.id('owner'), gen_random_uuid(), 'e2130000-0000-0000-0000-000000000001'),
  ('e2131000-0000-0000-0000-000000000003', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('machine'), pg_temp.id('gMat'),
   now() - interval '2 hours 10 minutes', 'manual', pg_temp.id('owner'), gen_random_uuid(), 'e2130000-0000-0000-0000-000000000001');
insert into public.entry_staff (id, org_id, plant_id, display_name, pin_hash) values
  ('b0000000-0000-0000-0000-0000000013a1', pg_temp.id('orgA'), pg_temp.id('plantA'), 'Rosa', extensions.crypt('2580', extensions.gen_salt('bf')));
create function pg_temp.pin() returns uuid language sql volatile as $$
  select (public.start_staff_session('b0000000-0000-0000-0000-0000000013a1', '2580')).staff_session_id;
$$;
grant execute on function pg_temp.pin() to authenticated;
select is((select shift_instance_id from public.washer_cycles where id = 'e2131000-0000-0000-0000-000000000001'),
  '91000000-0000-0000-0000-0000000013a1'::uuid, 'fixture: the taps are in the shift that ended 1 hour ago');

select is(pg_temp.val_as('manager', $$select row((r).queue_item_id is not null, (r).queue_status, (r).queue_version, (r).loads_started, (r).loads_needed, (r).voided_at is not null)::text
            from (select public.void_washer_load(pg_temp.pin(), 'e2131000-0000-0000-0000-000000000001', 'wrong washer') r) x$$),
  '(t,,,,,t)', 'L2: a manager voiding their own previous-shift tap does not see the done item''s status, version or loads');
select is(pg_temp.val_as('manager', $$select row((r).queue_status, (r).queue_version, (r).duplicate)::text
            from (select public.void_washer_load(pg_temp.pin(), 'e2131000-0000-0000-0000-000000000001', 'again') r) x$$),
  '(,,t)', 'L2: the already-voided replay hides them too');
select is(pg_temp.val_as('owner', $$select row((r).queue_status, (r).loads_started is not null)::text
            from (select public.void_washer_load(pg_temp.pin(), 'e2131000-0000-0000-0000-000000000002', 'dup') r) x$$),
  '(done,t)', 'L2: the owner still gets the queue fields');
-- undo_washer_load by a lead: a tap recorded just now (offline, started in the past shift) on the done item.
update public.washer_cycles set entered_by = pg_temp.id('lead') where id = 'e2131000-0000-0000-0000-000000000003';
select is(pg_temp.val_as('lead', $$select row((r).queue_status, (r).queue_version, (r).voided_at is not null)::text
            from (select public.undo_washer_load('e2131000-0000-0000-0000-000000000003') r) x$$),
  '(,,t)', 'L2: undo_washer_load hides a hidden item''s queue fields from a lead');

-- ══ L3 ══════════════════════════════════════════════════════════════════
select is(array[
  pg_temp.run_as('lead', $$insert into public.import_batches (org_id, plant_id, source, created_by) values (pg_temp.id('orgA'), pg_temp.id('plantA'), 'manual_correction', auth.uid())$$),
  pg_temp.run_as('lead', $$insert into public.import_batches (org_id, plant_id, source, created_by) values (pg_temp.id('orgA'), pg_temp.id('plantA'), 'manual', auth.uid())$$)],
  '{23514,23514}', 'L3: import batches refuse manual_correction and manual');
select is(pg_temp.run_as('lead', $$insert into public.import_batches (org_id, plant_id, source, created_by) values (pg_temp.id('orgA'), pg_temp.id('plantA'), 'accuflow_api', auth.uid())$$),
  '1', 'L3: Accu-Flow sources still insert');

select * from finish();
rollback;
