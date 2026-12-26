-- Owner 2026-12-25 (A), 20261225193650_add_owner_fallback_when_nobody_on_duty: nobody on duty → the owner gets it. create_task "to the manager on duty" with
-- nobody on duty goes to the plant's owners (sent_to_owner_fallback), and get_unstaffed_shifts lists the
-- coming shifts with no manager assigned (owner only, no names).
-- Matrix arrays: [owner, manager, lead, viewer, display, display-without-device, owner of B, anon].
begin;
\ir _fixtures.psql
select plan(22);

create function pg_temp.cid(n int) returns uuid language sql immutable as $$
  select ('c8000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function pg_temp.t(n int) returns uuid language sql stable as $$ select id from public.tasks where client_id = pg_temp.cid(n) $$;
grant execute on function pg_temp.cid(int), pg_temp.t(int) to authenticated, anon;

-- A plant-scoped owner of plant A too (both owners get the fallback).
insert into public.memberships (user_id, org_id, plant_id, role) values (pg_temp.id('ownerP'), pg_temp.id('orgA'), pg_temp.id('plantA'), 'owner');

-- ══ create_task with nobody on duty ═════════════════════════════════════
select is(pg_temp.val_as('owner', $$select row((r).to_on_duty, (r).assignee_user_ids, (r).sent_to_owner_fallback, (r).duplicate)::text
                                      from (select public.create_task(pg_temp.id('plantA'), 'Check the boiler', pg_temp.cid(1)) r) x$$),
  (select row(true, (select array_agg(u order by u) from unnest(array[pg_temp.id('owner'), pg_temp.id('ownerP')]) u), true, false)::text),
  'nobody on duty: the task goes to the plant''s owners (org-wide and plant owner) with sent_to_owner_fallback');
select is(pg_temp.val_as('owner', $$select (public.create_task(pg_temp.id('plantA'), 'Check the boiler', pg_temp.cid(1))).sent_to_owner_fallback::text$$),
  'true', 'idempotent replay keeps the flag');
select is(pg_temp.val_as('owner', $$select sent_to_owner_fallback::text from public.tasks where id = pg_temp.t(1)$$), 'true',
  'tasks.sent_to_owner_fallback is stored and selectable');
select is((select array_agg(distinct u order by u) from public.alert_events a cross join lateral app.alert_recipient_users(a) u
            where a.kind = 'task_assigned' and a.subject_id = pg_temp.t(1)),
  array[pg_temp.id('ownerP')],
  'the task_assigned push goes to the other owners (the creating owner is the actor: no alert for their own action)');
select is(pg_temp.val_as('owner', $$select string_agg((t).sent_to_owner_fallback::text, ',') from public.get_tasks(pg_temp.id('plantA')) t$$),
  'true', 'get_tasks returns sent_to_owner_fallback');
select is(pg_temp.as_service($$update public.tasks set sent_to_owner_fallback = false where id = pg_temp.t(1)$$),
  'VALIDATION_FAILED', 'the flag never changes after insert');
select is(pg_temp.val_as('ownerP', $$select ((public.complete_task(pg_temp.t(1))).done_at is not null)::text$$), 'true',
  'an owner closes the fallback task');

-- ══ A manager on duty, or a named manager: no fallback ══════════════════
insert into public.shifts (id, org_id, plant_id, area_id, name, start_local, end_local, days_of_week, active) values
  ('90000000-0000-0000-0000-0000000008a1', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), 'Running', '00:00', '01:00', '{0}', false);
insert into public.shift_instances (id, org_id, plant_id, area_id, shift_id, business_date, starts_at, ends_at) values
  ('91000000-0000-0000-0000-0000000008a1', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), '90000000-0000-0000-0000-0000000008a1',
   '2000-01-01', now() - interval '1 hour', now() + interval '3 hours');
select is(pg_temp.val_as('owner', $$select string_agg(shift_name || ':' || running_now::text, ',') from public.get_unstaffed_shifts(pg_temp.id('plantA'))$$),
  'Running:true', 'get_unstaffed_shifts: the running shift with no manager is listed (running_now)');
insert into public.manager_shift_assignments (org_id, plant_id, membership_id, shift_id)
select pg_temp.id('orgA'), pg_temp.id('plantA'), m.id, '90000000-0000-0000-0000-0000000008a1' from public.memberships m where m.user_id = pg_temp.id('manager');
select is(pg_temp.val_as('owner', $$select row((r).assignee_user_ids, (r).sent_to_owner_fallback)::text
                                      from (select public.create_task(pg_temp.id('plantA'), 'Sweep', pg_temp.cid(2)) r) x$$),
  (select row(array[pg_temp.id('manager')], false)::text), 'a manager on duty: the task goes to them, no fallback');
select is(pg_temp.val_as('owner', $$select (public.create_task(pg_temp.id('plantA'), 'Sweep', pg_temp.cid(3), pg_temp.id('manager'))).sent_to_owner_fallback::text$$),
  'false', 'a named manager: no fallback');
select is(pg_temp.val_as('owner', $$select count(*)::text from public.get_unstaffed_shifts(pg_temp.id('plantA'))$$), '0',
  'once a manager is assigned the shift is no longer unstaffed');

-- ══ get_unstaffed_shifts ════════════════════════════════════════════════
select has_function('public', 'get_unstaffed_shifts', array['uuid', 'integer'], 'get_unstaffed_shifts(uuid, int) exists');
insert into public.shifts (id, org_id, plant_id, area_id, name, start_local, end_local, days_of_week, active) values
  ('90000000-0000-0000-0000-0000000008a2', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('fin'), 'Soon', '00:00', '01:00', '{0}', false),
  ('90000000-0000-0000-0000-0000000008a3', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('fin'), 'Tomorrow', '00:00', '01:00', '{0}', false),
  ('90000000-0000-0000-0000-0000000008a4', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('fin'), 'Ended', '00:00', '01:00', '{0}', false),
  ('90000000-0000-0000-0000-0000000008a5', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('fin'), 'Skipped', '00:00', '01:00', '{0}', false),
  ('90000000-0000-0000-0000-0000000008b1', pg_temp.id('orgB'), pg_temp.id('plantB'), pg_temp.id('washB'), 'Other tenant', '00:00', '01:00', '{0}', false);
insert into public.shift_instances (id, org_id, plant_id, area_id, shift_id, business_date, starts_at, ends_at, skipped_at) values
  ('91000000-0000-0000-0000-0000000008a2', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('fin'), '90000000-0000-0000-0000-0000000008a2',
   '2000-01-02', now() + interval '2 hours', now() + interval '8 hours', null),
  ('91000000-0000-0000-0000-0000000008a3', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('fin'), '90000000-0000-0000-0000-0000000008a3',
   '2000-01-03', now() + interval '30 hours', now() + interval '36 hours', null),
  ('91000000-0000-0000-0000-0000000008a4', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('fin'), '90000000-0000-0000-0000-0000000008a4',
   '2000-01-04', now() - interval '6 hours', now() - interval '1 hour', null),
  ('91000000-0000-0000-0000-0000000008a5', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('fin'), '90000000-0000-0000-0000-0000000008a5',
   '2000-01-05', now() + interval '3 hours', now() + interval '9 hours', now()),
  ('91000000-0000-0000-0000-0000000008b1', pg_temp.id('orgB'), pg_temp.id('plantB'), pg_temp.id('washB'), '90000000-0000-0000-0000-0000000008b1',
   '2000-01-06', now() + interval '1 hours', now() + interval '9 hours', null);
select is(pg_temp.reads($$select * from public.get_unstaffed_shifts(pg_temp.id('plantA'))$$),
  '{1,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,42501}',
  'matrix: owner only; managers, leads, viewers, displays and another tenant''s owner NOT_AUTHORIZED; anon has no EXECUTE');
select is(pg_temp.val_as('owner', $$select string_agg(shift_name || '@' || area_name || ':' || running_now::text, ',' order by starts_at)
                                      from public.get_unstaffed_shifts(pg_temp.id('plantA'))$$),
  'Soon@Finishing:false', 'default 24 h: the coming finishing shift; not the staffed, ended, skipped or later ones');
select is(pg_temp.val_as('owner', $$select string_agg(shift_name, ',' order by starts_at) from public.get_unstaffed_shifts(pg_temp.id('plantA'), 48)$$),
  'Soon,Tomorrow', 'p_hours 48 reaches the shift starting in 30 h');
select is(array[pg_temp.run_as('owner', $$select public.get_unstaffed_shifts(pg_temp.id('plantA'), 0)$$),
                pg_temp.run_as('owner', $$select public.get_unstaffed_shifts(pg_temp.id('plantA'), 169)$$),
                pg_temp.run_as('owner', $$select public.get_unstaffed_shifts(pg_temp.id('plantA'), null)$$)],
  '{VALIDATION_FAILED,VALIDATION_FAILED,VALIDATION_FAILED}', 'p_hours must be 1–168');
select is(array[pg_temp.run_as('owner', $$select public.get_unstaffed_shifts(pg_temp.id('plantB'))$$),
                pg_temp.run_as('owner', $$select public.get_unstaffed_shifts(gen_random_uuid())$$),
                pg_temp.run_as('owner', $$select public.get_unstaffed_shifts(null)$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED}', 'another tenant''s plant, a missing plant and null: one error (no oracle)');
select is(pg_temp.val_as('ownerB', $$select string_agg(shift_name, ',') from public.get_unstaffed_shifts(pg_temp.id('plantB'))$$),
  'Other tenant', 'each owner sees only their own plant''s shifts');

-- An inactive assignment or a revoked manager does not staff a shift.
update public.manager_shift_assignments set active = false where shift_id = '90000000-0000-0000-0000-0000000008a1';
select is(pg_temp.val_as('owner', $$select string_agg(shift_name, ',' order by starts_at) from public.get_unstaffed_shifts(pg_temp.id('plantA'))$$),
  'Running,Soon', 'an inactive assignment does not count');
update public.manager_shift_assignments set active = true where shift_id = '90000000-0000-0000-0000-0000000008a1';
update public.memberships set revoked_at = now() where user_id = pg_temp.id('manager');
select is(pg_temp.val_as('owner', $$select string_agg(shift_name, ',' order by starts_at) from public.get_unstaffed_shifts(pg_temp.id('plantA'))$$),
  'Running,Soon', 'a revoked manager does not count');
select is(pg_temp.val_as('owner', $$select (public.create_task(pg_temp.id('plantA'), 'Anyone?', pg_temp.cid(4))).sent_to_owner_fallback::text$$),
  'true', 'with the only manager revoked, "on duty" falls back to the owners again');
select is(pg_temp.val_as('owner', $$select (x::jsonb ?| array['full_name', 'user_id', 'membership_id', 'username'])::text
                                      from (select to_jsonb(u)::text x from public.get_unstaffed_shifts(pg_temp.id('plantA')) u limit 1) s$$),
  'false', 'no names or user ids in the result');

select * from finish();
rollback;
