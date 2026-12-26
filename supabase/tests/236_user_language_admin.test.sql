-- Owner 2026-12-25 (C), 20261225194013_add_user_language_admin: one language per person, set by the
-- owner or a staff admin (can_manage_staff) through set_user_language. L1: the target must be fully in the
-- caller's scope (as manage-users canManageTarget). Plant-scoped, no oracle, audited, no names.
-- Matrix arrays: [owner, manager, lead, viewer, display, display-without-device, owner of B, anon].
begin;
\ir _fixtures.psql
select plan(25);

-- A staff-admin manager of plant A, with its own run helper; a viewer of plant A2 only.
insert into auth.users (id, email) values ('aaaaaaaa-0000-0000-0000-0000000000e2', 'admin@a.test');
insert into public.memberships (user_id, org_id, plant_id, role, can_manage_staff) values
  ('aaaaaaaa-0000-0000-0000-0000000000e2', pg_temp.id('orgA'), pg_temp.id('plantA'), 'manager', true),
  (pg_temp.id('a2viewer'), pg_temp.id('orgA'), pg_temp.id('plantA2'), 'viewer', false);
create function pg_temp.as_admin(p_sql text) returns text language plpgsql as $$
declare
  n bigint;
begin
  perform pg_temp.login('aaaaaaaa-0000-0000-0000-0000000000e2');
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

select has_function('public', 'set_user_language', array['uuid', 'uuid', 'text'], 'set_user_language(uuid, uuid, text) exists');
select is(pg_temp.writes($$select public.set_user_language(pg_temp.id('plantA'), pg_temp.id('lead'), 'es')$$),
  '{1,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,42501}',
  'matrix: the owner; a manager without can_manage_staff, lead, viewer, display and another tenant''s owner NOT_AUTHORIZED; anon no EXECUTE');
select is((select language from public.profiles where user_id = pg_temp.id('lead')), 'es', 'the profile row is created when missing');
select is(pg_temp.val_as('lead', $$select language from public.profiles where user_id = auth.uid()$$), 'es',
  'the person reads their own language through profiles');
select ok(exists (select 1 from public.audit_log
                   where action = 'profiles.language_set' and entity_id = pg_temp.id('lead') and plant_id = pg_temp.id('plantA')
                     and after = '{"language":"es"}' and before is null and actor_user_id = pg_temp.id('owner')),
  'audited as profiles.language_set with the language only');
select is(pg_temp.val_as('owner', $$select row(r.user_id, r.language)::text from public.set_user_language(pg_temp.id('plantA'), pg_temp.id('manager'), ' en ') r$$),
  (select row(pg_temp.id('manager'), 'en')::text), 'returns user_id + language; the code is trimmed');
select ok(exists (select 1 from public.audit_log where action = 'profiles.language_set' and entity_id = pg_temp.id('manager')
                     and before = '{"language":"es"}' and after = '{"language":"en"}'), 'before / after recorded');
select is(pg_temp.val_as('owner', $$select (public.set_user_language(pg_temp.id('plantA'), pg_temp.id('owner'), 'es')).language$$), 'es',
  'the owner may set their own language');

-- ══ Staff-admin manager ═════════════════════════════════════════════════
select is(pg_temp.as_admin($$select public.set_user_language(pg_temp.id('plantA'), pg_temp.id('viewer'), 'es')$$), '1',
  'a manager with can_manage_staff sets a viewer''s language');
select is(array[pg_temp.as_admin($$select public.set_user_language(pg_temp.id('plantA'), pg_temp.id('owner'), 'en')$$),
                pg_temp.as_admin($$select public.set_user_language(pg_temp.id('plantA'), pg_temp.id('ownerP'), 'en')$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED}', 'a staff-admin manager cannot change an owner''s language (or a person with no membership)');
select is(pg_temp.as_admin($$select public.set_user_language(pg_temp.id('plantA2'), pg_temp.id('a2viewer'), 'es')$$), 'NOT_AUTHORIZED',
  'a plant-scoped staff admin has no say in another plant');

-- ══ Target scope (one error, no oracle) ═════════════════════════════════
select is(array[
  pg_temp.run_as('owner', $$select public.set_user_language(pg_temp.id('plantA'), pg_temp.id('display'), 'es')$$),
  pg_temp.run_as('owner', $$select public.set_user_language(pg_temp.id('plantA'), pg_temp.id('nobody'), 'es')$$),
  pg_temp.run_as('owner', $$select public.set_user_language(pg_temp.id('plantA'), pg_temp.id('ownerB'), 'es')$$),
  pg_temp.run_as('owner', $$select public.set_user_language(pg_temp.id('plantA'), pg_temp.id('a2viewer'), 'es')$$),
  pg_temp.run_as('owner', $$select public.set_user_language(pg_temp.id('plantA'), gen_random_uuid(), 'es')$$),
  pg_temp.run_as('owner', $$select public.set_user_language(pg_temp.id('plantA'), null, 'es')$$),
  pg_temp.run_as('owner', $$select public.set_user_language(gen_random_uuid(), pg_temp.id('lead'), 'es')$$),
  pg_temp.run_as('ownerB', $$select public.set_user_language(pg_temp.id('plantB'), pg_temp.id('lead'), 'es')$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED}',
  'display account, no membership, another tenant, another plant only, unknown or null user, missing plant, cross-tenant caller: NOT_AUTHORIZED');
select is(pg_temp.run_as('owner', $$select public.set_user_language(pg_temp.id('plantA2'), pg_temp.id('a2viewer'), 'es')$$), '1',
  'the org-wide owner manages plant A2''s viewer from plant A2');
update public.memberships set revoked_at = now() where user_id = pg_temp.id('viewer');
select is(pg_temp.run_as('owner', $$select public.set_user_language(pg_temp.id('plantA'), pg_temp.id('viewer'), 'en')$$), 'NOT_AUTHORIZED',
  'a revoked membership is out of scope');

-- ══ Language validation ═════════════════════════════════════════════════
select is(array[
  pg_temp.run_as('owner', $$select public.set_user_language(pg_temp.id('plantA'), pg_temp.id('lead'), 'ht')$$),
  pg_temp.run_as('owner', $$select public.set_user_language(pg_temp.id('plantA'), pg_temp.id('lead'), 'xx')$$),
  pg_temp.run_as('owner', $$select public.set_user_language(pg_temp.id('plantA'), pg_temp.id('lead'), '')$$),
  pg_temp.run_as('owner', $$select public.set_user_language(pg_temp.id('plantA'), pg_temp.id('lead'), null)$$),
  pg_temp.run_as('owner', $$select public.set_user_language(pg_temp.id('plantA'), pg_temp.id('lead'), 'EN')$$)],
  '{VALIDATION_FAILED,VALIDATION_FAILED,VALIDATION_FAILED,VALIDATION_FAILED,VALIDATION_FAILED}',
  'a known language not enabled for the plant (ht), an unknown code, empty, null and a wrong-case code (codes match exactly) are refused');
select is(pg_temp.run_as('ownerB', $$select public.set_user_language(pg_temp.id('plantA'), pg_temp.id('lead'), 'xx')$$), 'NOT_AUTHORIZED',
  'the role check runs before validation (no oracle on another tenant''s settings)');
select is((select language from public.profiles where user_id = pg_temp.id('lead')), 'es', 'refused calls change nothing');
select is((select count(*)::int from public.audit_log where action = 'profiles.language_set' and after ? 'full_name'), 0,
  'no names in the audit images');

-- ══ L1 (security review): every membership of the target inside the caller's scope ══════════════════════════════════════════════════════════════════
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

-- ══ Review (c): a non-owner staff admin and targets outside a plant-scoped scope ══
insert into auth.users (id, email) values ('aaaaaaaa-0000-0000-0000-0000000013a3', 'orgmgr@a.test');
insert into public.memberships (user_id, org_id, plant_id, role) values
  ('aaaaaaaa-0000-0000-0000-0000000013a3', pg_temp.id('orgA'), null, 'manager');
select is(array[
  pg_temp.as_admin($$select public.set_user_language(pg_temp.id('plantA'), 'aaaaaaaa-0000-0000-0000-0000000013a3', 'es')$$),
  pg_temp.as_admin($$select public.set_user_language(pg_temp.id('plantA'), 'aaaaaaaa-0000-0000-0000-0000000013a2', 'es')$$),
  pg_temp.as_admin($$select public.set_user_language(pg_temp.id('plantA'), 'aaaaaaaa-0000-0000-0000-0000000013a1', 'es')$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED}',
  'a staff-admin manager: an org-wide manager, a person with a revoked membership in another plant, and a person also in another org are out of scope');
select is(pg_temp.run_as('owner', $$select public.set_user_language(pg_temp.id('plantA'), 'aaaaaaaa-0000-0000-0000-0000000013a3', 'es')$$), '1',
  'the org-wide owner does set the org-wide manager''s language');

select * from finish();
rollback;
