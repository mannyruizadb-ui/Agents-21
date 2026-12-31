-- Owner decisions 2026-12-26 (20261231171408_lock_manager_fixes_to_own_shift): finished goods "They
-- should only be able to fix their own shift, not touch anybody else's" + "Lock it at shift end";
-- washer loads "Lock washers too". A MANAGER fixes (void; washers also add a missed load) only entries
-- of a shift instance RUNNING NOW in that area whose shift they are assigned to
-- (manager_shift_assignments, active). Everything else is the owner's (owner windows unchanged).
-- Exception: a manager undoes their own finished-goods entry (reason 'undo') within 2 minutes (PRD E1).
-- Also get_my_fix_shifts(area). Matrix arrays: [owner, manager, lead, viewer, display,
-- display-without-device, owner of B, anon].
begin;
\ir _fixtures.psql
select plan(49);

-- Users: manager2 (plant A manager, assigned to the NEXT shift only), managerA2 (plant A2 manager).
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-0000000237a2', 'manager2@a.test'),
  ('aaaaaaaa-0000-0000-0000-0000000237c2', 'manager@a2.test');
insert into public.memberships (user_id, org_id, plant_id, role) values
  ('aaaaaaaa-0000-0000-0000-0000000237a2', pg_temp.id('orgA'), pg_temp.id('plantA'), 'manager'),
  ('aaaaaaaa-0000-0000-0000-0000000237c2', pg_temp.id('orgA'), pg_temp.id('plantA2'), 'manager');
-- Runs p_sql as a user id; first column of the first row as text, or the error code.
create function pg_temp.v(p_uid uuid, p_sql text) returns text language plpgsql as $$
declare
  r text;
begin
  perform pg_temp.login(p_uid);
  execute p_sql into r;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return r;
exception when others then
  perform set_config('request.jwt.claims', '', true);
  return case when sqlstate = 'P0001' then sqlerrm else sqlstate end;
end;
$$;
create function pg_temp.m2(p_sql text) returns text language sql as $$
  select pg_temp.v('aaaaaaaa-0000-0000-0000-0000000237a2', p_sql);
$$;
create function pg_temp.ma2(p_sql text) returns text language sql as $$
  select pg_temp.v('aaaaaaaa-0000-0000-0000-0000000237c2', p_sql);
$$;

-- Areas: W2 washroom (running + an earlier ended instance + next), W3 washroom (last instance ended ONE
-- MINUTE ago, nothing running), F2 finishing (past, running, next), F3 finishing (ended one minute ago).
insert into public.areas (id, org_id, plant_id, name, kind) values
  ('30000000-0000-0000-0000-000000237a01', pg_temp.id('orgA'), pg_temp.id('plantA'), 'Washroom 2', 'washroom'),
  ('30000000-0000-0000-0000-000000237a02', pg_temp.id('orgA'), pg_temp.id('plantA'), 'Washroom 3', 'washroom'),
  ('30000000-0000-0000-0000-000000237f02', pg_temp.id('orgA'), pg_temp.id('plantA'), 'Finishing 2', 'finishing'),
  ('30000000-0000-0000-0000-000000237f03', pg_temp.id('orgA'), pg_temp.id('plantA'), 'Finishing 3', 'finishing');
insert into public.machines (id, org_id, plant_id, area_id, name, kind) values
  ('60000000-0000-0000-0000-000000237a01', pg_temp.id('orgA'), pg_temp.id('plantA'), '30000000-0000-0000-0000-000000237a01', 'W2 washer', 'washer'),
  ('60000000-0000-0000-0000-000000237a02', pg_temp.id('orgA'), pg_temp.id('plantA'), '30000000-0000-0000-0000-000000237a02', 'W3 washer', 'washer');
insert into public.shifts (id, org_id, plant_id, area_id, name, start_local, end_local, days_of_week, active) values
  ('90000000-0000-0000-0000-000000237a11', pg_temp.id('orgA'), pg_temp.id('plantA'), '30000000-0000-0000-0000-000000237a01', 'Run', '00:00', '01:00', '{0}', false),
  ('90000000-0000-0000-0000-000000237a12', pg_temp.id('orgA'), pg_temp.id('plantA'), '30000000-0000-0000-0000-000000237a01', 'Before', '00:00', '01:00', '{0}', false),
  ('90000000-0000-0000-0000-000000237a13', pg_temp.id('orgA'), pg_temp.id('plantA'), '30000000-0000-0000-0000-000000237a01', 'Next', '00:00', '01:00', '{0}', false),
  ('90000000-0000-0000-0000-000000237a21', pg_temp.id('orgA'), pg_temp.id('plantA'), '30000000-0000-0000-0000-000000237a02', 'Ended', '00:00', '01:00', '{0}', false),
  ('90000000-0000-0000-0000-000000237f11', pg_temp.id('orgA'), pg_temp.id('plantA'), '30000000-0000-0000-0000-000000237f02', 'Run', '00:00', '01:00', '{0}', false),
  ('90000000-0000-0000-0000-000000237f12', pg_temp.id('orgA'), pg_temp.id('plantA'), '30000000-0000-0000-0000-000000237f02', 'Past', '00:00', '01:00', '{0}', false),
  ('90000000-0000-0000-0000-000000237f13', pg_temp.id('orgA'), pg_temp.id('plantA'), '30000000-0000-0000-0000-000000237f02', 'Next', '00:00', '01:00', '{0}', false),
  ('90000000-0000-0000-0000-000000237f21', pg_temp.id('orgA'), pg_temp.id('plantA'), '30000000-0000-0000-0000-000000237f03', 'Ended', '00:00', '01:00', '{0}', false);
delete from public.shift_instances where area_id in ('30000000-0000-0000-0000-000000237a01', '30000000-0000-0000-0000-000000237a02',
                                                      '30000000-0000-0000-0000-000000237f02', '30000000-0000-0000-0000-000000237f03');
insert into public.shift_instances (id, org_id, plant_id, area_id, shift_id, business_date, starts_at, ends_at)
select ('91000000-0000-0000-0000-' || right(s.id::text, 12))::uuid, s.org_id, s.plant_id, s.area_id, s.id, '2000-01-01', x.st, x.en
  from public.shifts s
  join (values ('90000000-0000-0000-0000-000000237a11'::uuid, now() - interval '2 hours',  now() + interval '6 hours'),
               ('90000000-0000-0000-0000-000000237a12'::uuid, now() - interval '12 hours', now() - interval '4 hours'),
               ('90000000-0000-0000-0000-000000237a13'::uuid, now() + interval '6 hours',  now() + interval '14 hours'),
               ('90000000-0000-0000-0000-000000237a21'::uuid, now() - interval '9 hours',  now() - interval '1 minute'),
               ('90000000-0000-0000-0000-000000237f11'::uuid, now() - interval '2 hours',  now() + interval '6 hours'),
               ('90000000-0000-0000-0000-000000237f12'::uuid, now() - interval '12 hours', now() - interval '4 hours'),
               ('90000000-0000-0000-0000-000000237f13'::uuid, now() + interval '6 hours',  now() + interval '14 hours'),
               ('90000000-0000-0000-0000-000000237f21'::uuid, now() - interval '9 hours',  now() - interval '1 minute')) x(id, st, en)
    on x.id = s.id;
create function pg_temp.i(p text) returns uuid language sql immutable as $$
  select ('91000000-0000-0000-0000-000000237' || p)::uuid;   -- instance id by its shift's suffix
$$;
grant execute on function pg_temp.i(text) to authenticated;

-- Assignments: the fixture manager on EVERY shift above (so only "running" decides); manager2 on the
-- two Next shifts only.
select pg_temp.assign(pg_temp.i(x)) from unnest(array['a11', 'a12', 'a13', 'a21', 'f11', 'f12', 'f13', 'f21']) x;
insert into public.manager_shift_assignments (org_id, plant_id, membership_id, shift_id)
select pg_temp.id('orgA'), pg_temp.id('plantA'), m.id, s.id
  from public.memberships m, (values ('90000000-0000-0000-0000-000000237a13'::uuid), ('90000000-0000-0000-0000-000000237f13'::uuid)) s(id)
 where m.user_id = 'aaaaaaaa-0000-0000-0000-0000000237a2';

-- Washer cycles (as the tablet would have tapped them): W2 running shift by the lead (1, 2) and by
-- manager2 (3); W2 earlier shift by the manager (4); W3 ended a minute ago, by the manager (5).
create function pg_temp.c(n int) returns uuid language sql immutable as $$
  select ('c2370000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function pg_temp.w(n int) returns uuid language sql stable security definer as $$
  select id from public.washer_cycles where client_id = pg_temp.c(n);
$$;
grant execute on function pg_temp.c(int), pg_temp.w(int) to authenticated;
insert into public.washer_cycles (org_id, plant_id, area_id, machine_id, wash_group_id, started_at, source, entered_by, client_id)
select pg_temp.id('orgA'), pg_temp.id('plantA'), m.area_id, m.id, pg_temp.id('gMat'), now() - x.ago, 'manual', x.who, pg_temp.c(x.n)
  from (values (1, '60000000-0000-0000-0000-000000237a01'::uuid, interval '50 minutes', pg_temp.id('lead')),
               (2, '60000000-0000-0000-0000-000000237a01'::uuid, interval '40 minutes', pg_temp.id('lead')),
               (3, '60000000-0000-0000-0000-000000237a01'::uuid, interval '30 minutes', 'aaaaaaaa-0000-0000-0000-0000000237a2'::uuid),
               (4, '60000000-0000-0000-0000-000000237a01'::uuid, interval '6 hours',    pg_temp.id('manager')),
               (5, '60000000-0000-0000-0000-000000237a02'::uuid, interval '30 minutes', pg_temp.id('manager'))) x(n, mid, ago, who)
  join public.machines m on m.id = x.mid;
select is((select string_agg(coalesce(right(shift_instance_id::text, 3), 'none'), ',' order by client_id) from public.washer_cycles where client_id::text like 'c2370000%'),
  'a11,a11,a11,a12,a21', 'fixture: cycles 1–3 in W2''s running shift, 4 in its earlier shift, 5 in W3''s shift that ended a minute ago');

-- ══ Washers: assigned manager, running shift → OK ══════════════════════
select is(pg_temp.val_as('manager', $$select (public.add_missed_washer_load('60000000-0000-0000-0000-000000237a01', pg_temp.id('gMat'), now() - interval '10 minutes', false, pg_temp.c(10))).shift_instance_id::text$$),
  pg_temp.i('a11')::text, 'assigned manager adds a missed load to the running shift');
select is(pg_temp.val_as('manager', $$select ((public.void_washer_load(pg_temp.w(1), 'wrong washer')).voided_at is not null)::text$$),
  'true', 'assigned manager voids the lead''s tap of the running shift');
select is(pg_temp.val_as('manager', $$select string_agg(coalesce((fixable_until = (select ends_at from public.shift_instances where id = pg_temp.i('a11')))::text, 'null'), ',' order by started_at)
                                        from public.get_recent_washer_loads(pg_temp.id('plantA'), '60000000-0000-0000-0000-000000237a01')$$),
  'null,true,true,true', 'manager list for W2: the four running-shift loads only (not their own load of the earlier shift); fixable until the running shift ends, null once voided');

-- ══ Washers: unassigned manager in the running shift → NOT_AUTHORIZED ══
select is(array[pg_temp.m2($$select public.add_missed_washer_load('60000000-0000-0000-0000-000000237a01', pg_temp.id('gMat'), now() - interval '10 minutes', false, gen_random_uuid())::text$$),
                pg_temp.m2($$select public.void_washer_load(pg_temp.w(2), 'x')::text$$),
                pg_temp.m2($$select public.void_washer_load(pg_temp.w(3), 'x')::text$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED}',
  'manager2 (assigned to the next shift, not the running one): no add, no void, not even their own tap');
select is(pg_temp.m2($$select count(*)::text from public.get_recent_washer_loads(pg_temp.id('plantA'))$$), '0',
  'manager2 lists nothing to fix');
select pg_temp.as_service($$update public.manager_shift_assignments set active = false
                             where shift_id = '90000000-0000-0000-0000-000000237a11'$$);
select is(pg_temp.run_as('manager', $$select public.void_washer_load(pg_temp.w(2), 'x')$$), 'NOT_AUTHORIZED',
  'a deactivated assignment no longer counts');
select pg_temp.assign(pg_temp.i('a11'));
select is(pg_temp.val_as('manager', $$select ((public.void_washer_load(pg_temp.w(2), 'x')).voided_at is not null)::text$$), 'true',
  're-activated: the void goes through');

-- ══ Washers: assigned manager after shift end (1 minute) → NOT_AUTHORIZED
select is(array[pg_temp.run_as('manager', $$select public.void_washer_load(pg_temp.w(5), 'x')$$),
                pg_temp.run_as('manager', $$select public.add_missed_washer_load('60000000-0000-0000-0000-000000237a02', pg_temp.id('gMat'), now() - interval '30 minutes', false, gen_random_uuid())$$),
                pg_temp.run_as('manager', $$select public.void_washer_load(pg_temp.w(4), 'x')$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED}',
  'locked at shift end: their own load of a shift that ended ONE minute ago, a new load into it, their own load of an earlier W2 shift');
select is(pg_temp.val_as('manager', $$select count(*)::text from public.get_recent_washer_loads(pg_temp.id('plantA'), '60000000-0000-0000-0000-000000237a02')$$), '0',
  '... and the ended shift''s loads are not listed for them');
select is(pg_temp.run_as('manager', $$select public.add_missed_washer_load('60000000-0000-0000-0000-000000237a01', pg_temp.id('gMat'), now() - interval '3 hours', false, gen_random_uuid())$$),
  'NOT_AUTHORIZED', 'W2 off-shift gap before the running shift: NOT_AUTHORIZED');

-- ══ Washers: owner unaffected ═══════════════════════════════════════════
select is(array[pg_temp.val_as('owner', $$select ((public.void_washer_load(pg_temp.w(5), 'owner fix')).voided_at is not null)::text$$),
                pg_temp.val_as('owner', $$select ((public.void_washer_load(pg_temp.w(4), 'owner fix')).voided_at is not null)::text$$),
                pg_temp.val_as('owner', $$select (public.add_missed_washer_load('60000000-0000-0000-0000-000000237a02', pg_temp.id('gMat'), now() - interval '30 minutes', false, gen_random_uuid())).shift_instance_id::text$$)],
  array['true', 'true', pg_temp.i('a21')::text], 'the owner voids both and adds into the ended shift (30 days)');
select is(pg_temp.run_as('manager', $$select public.void_washer_load(pg_temp.w(5), 'x')$$), 'NOT_AUTHORIZED',
  'voided by the owner: still NOT_AUTHORIZED for the manager (no oracle)');

-- ══ Washers: another plant's manager → NOT_AUTHORIZED ═══════════════════
select is(array[pg_temp.ma2($$select public.void_washer_load(pg_temp.w(3), 'x')::text$$),
                pg_temp.ma2($$select public.add_missed_washer_load('60000000-0000-0000-0000-000000237a01', pg_temp.id('gMat'), now() - interval '5 minutes', false, gen_random_uuid())::text$$),
                pg_temp.ma2($$select count(*)::text from public.get_recent_washer_loads(pg_temp.id('plantA'))$$),
                pg_temp.ma2($$select count(*)::text from public.get_my_fix_shifts('30000000-0000-0000-0000-000000237a01')$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED}', 'a manager of plant A2 (same org): void, add, list and get_my_fix_shifts for plant A are NOT_AUTHORIZED');
select is(pg_temp.as_service($$insert into public.manager_shift_assignments (org_id, plant_id, membership_id, shift_id)
                               select pg_temp.id('orgA'), pg_temp.id('plantA'), m.id, '90000000-0000-0000-0000-000000237a11'
                                 from public.memberships m where m.user_id = 'aaaaaaaa-0000-0000-0000-0000000237c2'$$),
  'VALIDATION_FAILED', '... and cannot be assigned to a plant A shift');

-- ══ Finished goods ══════════════════════════════════════════════════════
create function pg_temp.fg(p_user text, p_area text, p_ago interval, p_choice text default 'own') returns uuid language sql as $$
  select pg_temp.val_as(p_user, format($q$select (public.record_finished_goods(pg_temp.id('mat'), 0, 1, gen_random_uuid(), null, p_shift_choice => %L,
                                                   p_area_id => %L::uuid, p_occurred_at => now() - %L::interval)).id::text$q$, p_choice, p_area, p_ago))::uuid;
$$;
create temp table fx (k text primary key, id uuid);
insert into fx values
  ('run_mgr',   pg_temp.fg('manager', '30000000-0000-0000-0000-000000237f02', '30 minutes')),
  ('run_mgr2',  pg_temp.fg('manager', '30000000-0000-0000-0000-000000237f02', '25 minutes')),
  ('run_owner', pg_temp.fg('owner',   '30000000-0000-0000-0000-000000237f02', '20 minutes')),
  ('next_mgr',  pg_temp.fg('manager', '30000000-0000-0000-0000-000000237f02', '0', 'next')),
  ('next_mgr2', pg_temp.fg('manager', '30000000-0000-0000-0000-000000237f02', '0', 'next')),
  ('past',      pg_temp.fg('owner',   '30000000-0000-0000-0000-000000237f02', '6 hours')),
  ('ended',     pg_temp.fg('owner',   '30000000-0000-0000-0000-000000237f03', '30 minutes')),
  ('gap',       pg_temp.fg('manager', '30000000-0000-0000-0000-000000237f03', '0'));
grant select on fx to authenticated;
select is((select string_agg(k || ':' || coalesce(right(f.shift_instance_id::text, 3), 'none'), ',' order by k collate "C") from fx join public.finished_goods_entries f on f.id = fx.id),
  'ended:f21,gap:none,next_mgr:f13,next_mgr2:f13,past:f12,run_mgr:f11,run_mgr2:f11,run_owner:f11',
  'fixture: record_finished_goods unchanged: a manager still ENTERS into the running shift, the next shift and the off-shift gap');
create function pg_temp.vfg(p_user text, p_k text, p_reason text default 'typo') returns text language sql as $$
  select pg_temp.run_as(p_user, format($q$select public.void_finished_goods(%L, %L)$q$, (select id from fx where k = p_k), p_reason));
$$;
select is(array[pg_temp.vfg('manager', 'run_mgr'), pg_temp.vfg('manager', 'run_owner')], '{1,1}',
  'assigned manager voids entries of the running shift (their own and the owner''s)');
select is(array[pg_temp.vfg('manager', 'next_mgr'), pg_temp.vfg('manager', 'past'), pg_temp.vfg('manager', 'ended'), pg_temp.vfg('manager', 'gap')],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED}',
  'assigned manager cannot void: a next-shift entry, a past-shift entry, an entry of a shift that ended one minute ago, an off-shift entry');
select is(pg_temp.m2(format($$select public.void_finished_goods(%L, 'typo')::text$$, (select id from fx where k = 'run_mgr2'))), 'NOT_AUTHORIZED',
  'unassigned manager (manager2) in the running shift: NOT_AUTHORIZED');
select is(pg_temp.ma2(format($$select public.void_finished_goods(%L, 'typo')::text$$, (select id from fx where k = 'run_mgr2'))), 'NOT_AUTHORIZED',
  'another plant''s manager: NOT_AUTHORIZED');
select is(pg_temp.vfg('manager', 'run_mgr', ''), '1', 'already voided (by them, in their shift): the duplicate answer, after the scope check');
-- Undo (PRD E1): own entry, reason 'undo', within 2 minutes of being saved.
select is(array[pg_temp.vfg('manager', 'next_mgr', 'undo'), pg_temp.vfg('manager', 'gap', 'undo')], '{1,1}',
  'Undo: the manager takes back their own just-saved next-shift and off-shift entries');
select is(array[pg_temp.m2(format($$select public.void_finished_goods(%L, 'undo')::text$$, (select id from fx where k = 'next_mgr2'))),
                pg_temp.vfg('manager', 'past', 'undo')],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED}', 'Undo is only for the account that entered it (manager2 on the manager''s entry; the manager on the owner''s)');
select pg_temp.as_service($$insert into public.finished_goods_entries (org_id, plant_id, area_id, item_type_id, packs, loose_pieces, occurred_at, source, entered_by, client_id, created_at)
                            values (pg_temp.id('orgA'), pg_temp.id('plantA'), '30000000-0000-0000-0000-000000237f03', pg_temp.id('mat'), 0, 1, now() - interval '30 seconds',
                                    'manual', pg_temp.id('manager'), 'c2370000-0000-0000-0000-0000000000f1', now() - interval '3 minutes')$$);
insert into fx select 'gap_old', id from public.finished_goods_entries where client_id = 'c2370000-0000-0000-0000-0000000000f1';
select is((select created_at < now() - interval '2 minutes' and shift_instance_id is null from public.finished_goods_entries where id = (select id from fx where k = 'gap_old')),
  true, 'fixture: an own off-shift entry saved 3 minutes ago (after the F3 shift ended)');
select is(pg_temp.vfg('manager', 'gap_old', 'undo'), 'NOT_AUTHORIZED', 'Undo after 2 minutes: NOT_AUTHORIZED (owner-only)');
select is(array[pg_temp.vfg('owner', 'past'), pg_temp.vfg('owner', 'ended'), pg_temp.vfg('owner', 'next_mgr2'), pg_temp.vfg('owner', 'gap_old')],
  '{1,1,1,1}', 'the owner voids any of them');
select is(pg_temp.vfg('manager', 'past'), 'NOT_AUTHORIZED', 'voided by the owner: still NOT_AUTHORIZED for the manager (no oracle)');
select is(pg_temp.vfg('lead', 'run_mgr2'), 'NOT_AUTHORIZED', 'a lead never voids');

-- ══ get_my_fix_shifts ═══════════════════════════════════════════════════
select has_function('public', 'get_my_fix_shifts', array['uuid'], 'get_my_fix_shifts(area)');
select is(pg_temp.reads($$select * from public.get_my_fix_shifts('30000000-0000-0000-0000-000000237a01')$$),
  '{1,1,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,42501}',
  'matrix: owner and the assigned manager get the running shift; lead, viewer, displays and another tenant NOT_AUTHORIZED; anon no EXECUTE');
select is(pg_temp.val_as('manager', $$select row(id, shift_id, starts_at, ends_at)::text from public.get_my_fix_shifts('30000000-0000-0000-0000-000000237f02')$$),
  (select row(id, shift_id, starts_at, ends_at)::text from public.shift_instances where id = pg_temp.i('f11')),
  'manager: the running instance (id, shift, starts_at, ends_at)');
select is(array[pg_temp.val_as('manager', $$select count(*)::text from public.get_my_fix_shifts('30000000-0000-0000-0000-000000237a02')$$),
                pg_temp.m2($$select count(*)::text from public.get_my_fix_shifts('30000000-0000-0000-0000-000000237f02')$$),
                pg_temp.val_as('owner', $$select count(*)::text from public.get_my_fix_shifts('30000000-0000-0000-0000-000000237a02')$$)],
  '{0,0,0}', 'empty: a shift that ended a minute ago (even assigned), an unassigned manager, the owner when nothing runs');
select is(pg_temp.run_as('manager', $$select * from public.get_my_fix_shifts(gen_random_uuid())$$, true), 'NOT_AUTHORIZED', 'a missing area: NOT_AUTHORIZED');
select is((select array_agg(p.parameter_name::text order by p.ordinal_position) from information_schema.parameters p
            join information_schema.routines r on r.specific_name = p.specific_name
           where r.routine_schema = 'public' and r.routine_name = 'get_my_fix_shifts' and p.parameter_mode = 'OUT'),
  '{id,shift_id,starts_at,ends_at}', 'no names in the result');

-- ══ Security review 2026-12-31 follow-ups ══════════════════════════════
-- Users: b1 org-wide manager; b2 plant A manager (assigned) + org-wide manager (unassigned), then the
-- assigned membership is revoked; b3 plant A manager (assigned), then demoted to lead.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-0000000237b1', 'orgwide@a.test'),
  ('aaaaaaaa-0000-0000-0000-0000000237b2', 'revoked@a.test'),
  ('aaaaaaaa-0000-0000-0000-0000000237b3', 'demoted@a.test');
insert into public.memberships (id, user_id, org_id, plant_id, role) values
  ('a2370000-0000-0000-0000-0000000000b1', 'aaaaaaaa-0000-0000-0000-0000000237b1', pg_temp.id('orgA'), null, 'manager'),
  ('a2370000-0000-0000-0000-0000000000b2', 'aaaaaaaa-0000-0000-0000-0000000237b2', pg_temp.id('orgA'), pg_temp.id('plantA'), 'manager'),
  ('a2370000-0000-0000-0000-0000000000b4', 'aaaaaaaa-0000-0000-0000-0000000237b2', pg_temp.id('orgA'), null, 'manager'),
  ('a2370000-0000-0000-0000-0000000000b3', 'aaaaaaaa-0000-0000-0000-0000000237b3', pg_temp.id('orgA'), pg_temp.id('plantA'), 'manager');
insert into public.manager_shift_assignments (org_id, plant_id, membership_id, shift_id)
select pg_temp.id('orgA'), pg_temp.id('plantA'), m.id, '90000000-0000-0000-0000-000000237a11'::uuid
  from (values ('a2370000-0000-0000-0000-0000000000b1'::uuid), ('a2370000-0000-0000-0000-0000000000b2'::uuid), ('a2370000-0000-0000-0000-0000000000b3'::uuid)) m(id);
insert into public.washer_cycles (org_id, plant_id, area_id, machine_id, wash_group_id, started_at, source, entered_by, client_id)
select pg_temp.id('orgA'), pg_temp.id('plantA'), '30000000-0000-0000-0000-000000237a01', '60000000-0000-0000-0000-000000237a01', pg_temp.id('gMat'),
       now() - make_interval(mins => 15 - n), 'manual', pg_temp.id('lead'), pg_temp.c(n)
  from generate_series(6, 9) n;
-- (a) org-wide manager membership, assigned
select is(array[pg_temp.v('aaaaaaaa-0000-0000-0000-0000000237b1', $$select ((public.void_washer_load(pg_temp.w(6), 'x')).voided_at is not null)::text$$),
                pg_temp.v('aaaaaaaa-0000-0000-0000-0000000237b1', $$select string_agg(id::text, ',') from public.get_my_fix_shifts('30000000-0000-0000-0000-000000237a01')$$)],
  array['true', pg_temp.i('a11')::text], '(a) an org-wide manager membership, assigned: fixes plant A''s running shift; get_my_fix_shifts returns it');
-- (b) the assigned membership revoked, another active manager membership left
update public.memberships set revoked_at = now() where id = 'a2370000-0000-0000-0000-0000000000b2';
select is(array[pg_temp.v('aaaaaaaa-0000-0000-0000-0000000237b2', $$select public.void_washer_load(pg_temp.w(7), 'x')::text$$),
                pg_temp.v('aaaaaaaa-0000-0000-0000-0000000237b2', $$select count(*)::text from public.get_my_fix_shifts('30000000-0000-0000-0000-000000237a01')$$)],
  '{NOT_AUTHORIZED,0}', '(b) assignment''s membership revoked (an unassigned org-wide manager membership remains): NOT_AUTHORIZED, nothing to fix');
-- (c) demoted to lead, assignment still active
update public.memberships set role = 'lead' where id = 'a2370000-0000-0000-0000-0000000000b3';
select is(array[pg_temp.v('aaaaaaaa-0000-0000-0000-0000000237b3', $$select public.void_washer_load(pg_temp.w(7), 'x')::text$$),
                pg_temp.v('aaaaaaaa-0000-0000-0000-0000000237b3', $$select count(*)::text from public.get_my_fix_shifts('30000000-0000-0000-0000-000000237a01')$$),
                (select active::text from public.manager_shift_assignments where membership_id = 'a2370000-0000-0000-0000-0000000000b3')],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED,true}', '(c) membership demoted to lead with its assignment still active: NOT_AUTHORIZED');
-- The helper is internal (no client EXECUTE): call it as postgres with the demoted user's claims.
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-0000-0000-0000000237b3", "role": "authenticated"}', true);
select is(app.manager_fix_until(pg_temp.i('a11'), '30000000-0000-0000-0000-000000237a01'), null,
  '(c) ... and the helper itself ignores the non-manager membership');
select set_config('request.jwt.claims', '', true);
-- (d) skipped instance during its hours
insert into public.areas (id, org_id, plant_id, name, kind) values
  ('30000000-0000-0000-0000-000000237f04', pg_temp.id('orgA'), pg_temp.id('plantA'), 'Finishing 4', 'finishing');
insert into public.shifts (id, org_id, plant_id, area_id, name, start_local, end_local, days_of_week, active) values
  ('90000000-0000-0000-0000-000000237f41', pg_temp.id('orgA'), pg_temp.id('plantA'), '30000000-0000-0000-0000-000000237f04', 'Run', '00:00', '01:00', '{0}', false);
delete from public.shift_instances where area_id = '30000000-0000-0000-0000-000000237f04';
insert into public.shift_instances (id, org_id, plant_id, area_id, shift_id, business_date, starts_at, ends_at) values
  (pg_temp.i('f41'), pg_temp.id('orgA'), pg_temp.id('plantA'), '30000000-0000-0000-0000-000000237f04', '90000000-0000-0000-0000-000000237f41', '2000-01-01',
   now() - interval '2 hours', now() + interval '6 hours');
select pg_temp.assign(pg_temp.i('f41'));
insert into fx values ('skip', pg_temp.fg('owner', '30000000-0000-0000-0000-000000237f04', '30 minutes'));
select is((select shift_instance_id from public.finished_goods_entries where id = (select id from fx where k = 'skip')), pg_temp.i('f41'),
  '(d) fixture: an entry of the F4 running instance');
update public.shift_instances set skipped_at = now() where id = pg_temp.i('f41');
select is(array[pg_temp.vfg('manager', 'skip'),
                pg_temp.val_as('manager', $$select count(*)::text from public.get_my_fix_shifts('30000000-0000-0000-0000-000000237f04')$$),
                pg_temp.val_as('owner', $$select count(*)::text from public.get_my_fix_shifts('30000000-0000-0000-0000-000000237f04')$$)],
  '{NOT_AUTHORIZED,0,0}', '(d) instance skipped during its hours: not fixable by the assigned manager, not in get_my_fix_shifts');
-- (e) only the exact reason 'undo' is the Undo
insert into fx values ('next_mgr3', pg_temp.fg('manager', '30000000-0000-0000-0000-000000237f02', '0', 'next'));
select is(array[pg_temp.vfg('manager', 'next_mgr3', 'UNDO'), pg_temp.vfg('manager', 'next_mgr3', ' undo'), pg_temp.vfg('manager', 'next_mgr3', 'undo ')],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED}', '(e) ''UNDO'', '' undo'' and ''undo '' are not the Undo: NOT_AUTHORIZED for a next-shift entry');
select is(pg_temp.vfg('manager', 'next_mgr3', 'undo'), '1', '(e) ... the exact ''undo'' is');
-- (f) assigned to a shift of another area of the same plant
select pg_temp.as_service($$insert into public.manager_shift_assignments (org_id, plant_id, membership_id, shift_id)
                            select pg_temp.id('orgA'), pg_temp.id('plantA'), m.id, '90000000-0000-0000-0000-000000237f11'
                              from public.memberships m where m.user_id = 'aaaaaaaa-0000-0000-0000-0000000237a2'$$);
select is(array[pg_temp.m2($$select public.void_washer_load(pg_temp.w(8), 'x')::text$$),
                pg_temp.m2($$select count(*)::text from public.get_my_fix_shifts('30000000-0000-0000-0000-000000237a01')$$),
                pg_temp.m2($$select (public.void_finished_goods((select id from fx where k = 'run_mgr2'), 'typo')).voided_at is not null$$)],
  '{NOT_AUTHORIZED,0,true}', '(f) manager2 assigned to finishing''s running shift: NOT_AUTHORIZED on the washroom''s (same plant, same hours); fixes finishing');
-- (g) washers have no 'undo' exception; undo_washer_load is the tap author's (or the owner's)
select is(pg_temp.m2($$select public.void_washer_load(pg_temp.w(3), 'undo')::text$$), 'NOT_AUTHORIZED',
  '(g) void_washer_load with ''undo'' by the tap''s author while unassigned: NOT_AUTHORIZED');
select is(array[pg_temp.run_as('manager', $$select public.undo_washer_load(pg_temp.w(3))$$),
                pg_temp.run_as('lead', $$select public.undo_washer_load(pg_temp.w(3))$$),
                pg_temp.v('aaaaaaaa-0000-0000-0000-0000000237b1', $$select public.undo_washer_load(pg_temp.w(3))::text$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED}', '(g) undo_washer_load of manager2''s tap (recorded just now) by any other account: NOT_AUTHORIZED, assigned or not');
select is(array[pg_temp.m2($$select ((public.undo_washer_load(pg_temp.w(3))).voided_at is not null)::text$$),
                pg_temp.run_as('manager', $$select public.undo_washer_load(pg_temp.w(3))$$)],
  '{true,NOT_AUTHORIZED}', '(g) its author undoes it within 5 minutes; afterwards another account still gets NOT_AUTHORIZED, not "already voided"');
select is(pg_temp.val_as('owner', $$select (public.undo_washer_load(pg_temp.w(9))).voided_at is not null$$), 'true',
  '(g) the owner undoes the lead''s tap within 5 minutes');

-- ══ Helpers ═════════════════════════════════════════════════════════════
select ok(not has_function_privilege('authenticated', 'app.caller_assigned_to_shift(uuid, uuid)', 'execute')
          and not has_function_privilege('anon', 'app.caller_assigned_to_shift(uuid, uuid)', 'execute')
          and not has_function_privilege('authenticated', 'app.manager_fix_until(uuid, uuid)', 'execute')
          and not has_function_privilege('authenticated', 'app.manager_cycle_fix_until(public.washer_cycles)', 'execute'),
  'the fix helpers are internal');
select hasnt_function('app', 'correction_window', 'app.correction_window (the 5 h window) is gone');

select * from finish();
rollback;
