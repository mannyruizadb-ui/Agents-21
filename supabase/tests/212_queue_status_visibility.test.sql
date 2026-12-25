-- Security review 2026-12-25 (F): set_queue_item_status must not reveal past queue items to non-owners
-- (QUEUE_VERSION_CONFLICT "found N" or the same-status row). Non-owners act only on items they can see
-- (open, or done in the area's running shift); anything else is NOT_AUTHORIZED like a missing id, with
-- the right or the wrong version. update_queue_item: non-owners get NOT_AUTHORIZED for done or
-- cancelled items before the field comparison and the version check.
begin;
\ir _fixtures.psql
select plan(14);

-- Error code + detail, to prove the detail leaks no version.
create function pg_temp.err_as(p_user text, p_sql text) returns text language plpgsql as $$
declare
  v_detail text;
begin
  perform pg_temp.login(pg_temp.id(p_user));
  execute p_sql;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return 'ok';
exception when others then
  get stacked diagnostics v_detail = pg_exception_detail;
  perform set_config('request.jwt.claims', '', true);
  return sqlerrm || ': ' || coalesce(v_detail, '');
end;
$$;
create function pg_temp.q(n int) returns uuid language sql immutable as $$
  select ('e2120000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
$$;
grant execute on function pg_temp.q(int) to authenticated, anon;

select ok(pg_temp.current_shift(pg_temp.id('wash')) is not null, 'fixture: a running washroom shift');
-- The running washroom shift started 6 h ago. q1 done 8 h ago (a past shift), q2 done 20 min ago,
-- q3 cancelled, q4 in progress.
insert into public.queue_items (id, org_id, plant_id, area_id, wash_group_id, qty, unit, position, created_by, client_id, status, started_at, completed_at) values
  (pg_temp.q(1), pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('gMat'), 1, 'load', 1, pg_temp.id('owner'), gen_random_uuid(), 'done', now() - interval '9 hours', now() - interval '8 hours'),
  (pg_temp.q(2), pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('gMat'), 1, 'load', 2, pg_temp.id('owner'), gen_random_uuid(), 'done', now() - interval '40 minutes', now() - interval '20 minutes'),
  (pg_temp.q(3), pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('gMat'), 1, 'load', 3, pg_temp.id('owner'), gen_random_uuid(), 'cancelled', null, null),
  (pg_temp.q(4), pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('gMat'), 1, 'load', 4, pg_temp.id('owner'), gen_random_uuid(), 'in_progress', now() - interval '10 minutes', null);
select is((select array_agg(version order by id) from public.queue_items where id in (pg_temp.q(1), pg_temp.q(2), pg_temp.q(3), pg_temp.q(4))),
  array[1, 1, 1, 1], 'fixture: every item is at version 1');

-- ══ set_queue_item_status ═══════════════════════════════════════════════
select is(array[
  pg_temp.run_as('lead', $$select public.set_queue_item_status(pg_temp.q(1), 'done', 1)$$),
  pg_temp.run_as('lead', $$select public.set_queue_item_status(pg_temp.q(1), 'done', 99)$$),
  pg_temp.run_as('manager', $$select public.set_queue_item_status(pg_temp.q(1), 'done', 1)$$),
  pg_temp.run_as('manager', $$select public.set_queue_item_status(pg_temp.q(1), 'done', 99)$$),
  pg_temp.run_as('manager', $$select public.set_queue_item_status(pg_temp.q(1), 'in_progress', 1)$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED}',
  'lead and manager: an item done in a past shift is NOT_AUTHORIZED with the right and the wrong version');
select is(array[pg_temp.err_as('manager', $$select public.set_queue_item_status(pg_temp.q(1), 'done', 99)$$),
                pg_temp.err_as('manager', $$select public.set_queue_item_status(gen_random_uuid(), 'done', 99)$$)],
  array['NOT_AUTHORIZED: queue item not found, or the caller lacks the role on its plant',
        'NOT_AUTHORIZED: queue item not found, or the caller lacks the role on its plant'],
  'the same code and detail as a missing id (no version revealed)');
select is(array[
  pg_temp.run_as('lead', $$select public.set_queue_item_status(pg_temp.q(3), 'done', 1)$$),
  pg_temp.run_as('manager', $$select public.set_queue_item_status(pg_temp.q(3), 'done', 99)$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED}', 'a cancelled item is hidden from non-owners too');
select is(pg_temp.run_as('owner', $$select public.set_queue_item_status(pg_temp.q(1), 'done', 99)$$), 'QUEUE_VERSION_CONFLICT',
  'the owner still gets the version conflict');
select is(pg_temp.val_as('owner', $$select row((r).status, (r).created_by)::text from public.set_queue_item_status(pg_temp.q(1), 'done', 1) r$$),
  '(done,)', 'the owner still gets the row (who-entered hidden)');
select is(pg_temp.run_as('manager', $$select public.set_queue_item_status(pg_temp.q(2), 'done', 99)$$), 'QUEUE_VERSION_CONFLICT',
  'an item done in the running shift: a manager gets the normal version conflict');
select is(pg_temp.val_as('lead', $$select row((r).status, (r).created_by, (r).updated_by)::text from public.set_queue_item_status(pg_temp.q(2), 'done', 1) r$$),
  '(done,,)', 'an item done in the running shift: the same-status row, who-entered hidden');
select is(pg_temp.val_as('lead', $$select (r).status::text from public.set_queue_item_status(pg_temp.q(4), 'done', 1) r$$),
  'done', 'a lead still marks an open item done');
select is(array[
  pg_temp.run_as('viewer', $$select public.set_queue_item_status(pg_temp.q(2), 'done', 1)$$),
  pg_temp.run_as('ownerB', $$select public.set_queue_item_status(pg_temp.q(2), 'done', 1)$$),
  pg_temp.run_as('display', $$select public.set_queue_item_status(pg_temp.q(2), 'done', 1)$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED}', 'viewer, another tenant and a display: NOT_AUTHORIZED');

-- ══ update_queue_item ═══════════════════════════════════════════════════
select is(array[
  pg_temp.run_as('manager', $$select public.update_queue_item(pg_temp.q(1), 99, 1, 'load', false, false, null, null)$$),
  pg_temp.run_as('manager', $$select public.update_queue_item(pg_temp.q(3), 1, 1, 'load', false, false, null, null)$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED}', 'update_queue_item: a manager gets NOT_AUTHORIZED for done and cancelled items (no version or field oracle)');
select is(pg_temp.run_as('owner', $$select public.update_queue_item(pg_temp.q(1), 1, 1, 'load', false, false, null, null)$$), 'VALIDATION_FAILED',
  'the owner still learns a done item cannot be edited');
select is(pg_temp.run_as('manager', $$select public.update_queue_item(pg_temp.q(4), 2, 1, 'load', false, false, null, null)$$), 'NOT_AUTHORIZED',
  'even an item done in the running shift (visible) is NOT_AUTHORIZED to edit for a manager');

select * from finish();
rollback;
