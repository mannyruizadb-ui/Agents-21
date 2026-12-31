-- Security review 2026-12-25 (20261225192510_hide_attribution_in_rpc_results), ported onto main:
-- H1  record_finished_goods / void_finished_goods (insert, replay and duplicate paths): staff_id null.
-- H1b record_soil_estimate (insert and replay paths): entered_by and staff_id null.
-- M1  the five queue write RPCs: created_by, updated_by, updated_by_staff_id null.
-- F   set_queue_item_status / update_queue_item: a non-owner gets NOT_AUTHORIZED (same as a missing id,
--     no version revealed) for a queue item they cannot see (open, or done in the running shift).
-- L3  import_batches.source: Accu-Flow sources only.
-- The rows themselves keep their attribution (audit).
-- Matrix arrays: [owner, manager, lead, viewer, display, display-without-device, owner of B, anon].
begin;
\ir _fixtures.psql
select plan(41);

create function pg_temp.cid(n int) returns uuid language sql immutable as $$
  select ('c0000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
$$;
grant execute on function pg_temp.cid(int) to authenticated, anon;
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
-- Extra accounts: a manager of plant A2 only (same org) and a manager of plant B.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-0000000000e1', 'manager@a2.test'),
  ('aaaaaaaa-0000-0000-0000-0000000000e2', 'manager@b.test');
insert into public.memberships (user_id, org_id, plant_id, role) values
  ('aaaaaaaa-0000-0000-0000-0000000000e1', pg_temp.id('orgA'), pg_temp.id('plantA2'), 'manager'),
  ('aaaaaaaa-0000-0000-0000-0000000000e2', pg_temp.id('orgB'), pg_temp.id('plantB'), 'manager');
-- Shifts running now in finishing and the washroom (managers act only on the current shift).
select ok(pg_temp.current_shift(pg_temp.id('fin')) is not null and pg_temp.current_shift(pg_temp.id('wash')) is not null,
  'fixture: running finishing and washroom shifts');
-- An entry from long ago that still carries an entry-staff id (before 2026-11-07, entries had one).
insert into public.entry_staff (id, org_id, plant_id, display_name, pin_hash) values
  ('b0000000-0000-0000-0000-0000000000a1', pg_temp.id('orgA'), pg_temp.id('plantA'), 'Ana', extensions.crypt('2580', extensions.gen_salt('bf')));
insert into public.finished_goods_entries (id, org_id, plant_id, area_id, item_type_id, loose_pieces, occurred_at, entered_by, staff_id, client_id) values
  ('e7000000-0000-0000-0000-000000000002', pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('fin'), pg_temp.id('mat'), 2,
   pg_temp.ny('2026-11-03 11:30'), pg_temp.id('manager'), 'b0000000-0000-0000-0000-0000000000a1', pg_temp.cid(9));
insert into public.soil_estimates (org_id, plant_id, wash_group_id, qty, unit, entered_by, staff_id, client_id, entered_at)
values (pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('gTowel'), 1, 'load', pg_temp.id('owner'), 'b0000000-0000-0000-0000-0000000000a1', pg_temp.cid(8), pg_temp.ny('2026-11-03 11:30'));

-- ══ H1: finished goods results ════════════════════════════════════════════
select is(pg_temp.val_as('manager', $$select row(r.pieces, r.staff_id, r.duplicate)::text
                                       from public.record_finished_goods(pg_temp.id('mat'), 0, 7, pg_temp.cid(1), null) r$$),
  '(7,,f)', 'record_finished_goods: staff_id is null in the result');
select is(pg_temp.val_as('manager', $$select row(r.pieces, r.staff_id, r.duplicate)::text
                                       from public.record_finished_goods(pg_temp.id('napkin'), 1, 0, pg_temp.cid(9), null) r$$),
  '(2,,t)', 'H1: replaying an old entry''s client_id (it has a staff id) → duplicate, staff_id null');
select is((select staff_id::text from public.finished_goods_entries where client_id = pg_temp.cid(9)),
  'b0000000-0000-0000-0000-0000000000a1', 'the row itself keeps its attribution (audit)');
select set_config('test.f1', (select id::text from public.finished_goods_entries where client_id = pg_temp.cid(1)), true);
select pg_temp.assign((select shift_instance_id from public.finished_goods_entries where client_id = pg_temp.cid(1)));   -- 2026-12-26: own running shift
select is(pg_temp.val_as('manager', $$select row(r.void_reason, r.staff_id, r.duplicate)::text from public.void_finished_goods(current_setting('test.f1')::uuid, 'typo') r$$),
  '(typo,,f)', 'void_finished_goods: staff_id null');
select is(pg_temp.val_as('owner', $$select row(r.void_reason, r.staff_id, r.duplicate)::text from public.void_finished_goods('e7000000-0000-0000-0000-000000000002', 'old') r$$),
  '(old,,f)', 'the owner voids the old entry: staff_id null');
select is(pg_temp.val_as('owner', $$select row(r.void_reason, r.staff_id, r.duplicate)::text from public.void_finished_goods('e7000000-0000-0000-0000-000000000002', 'again') r$$),
  '(old,,t)', 'H1: voiding again (duplicate path) → staff_id null');
select is((select count(*)::int from pg_proc p where p.oid = 'app.finished_goods_result(uuid,boolean)'::regprocedure
             and obj_description(p.oid, 'pg_proc') like '%staff_id always null%'), 1, 'finished_goods_result documents the hidden staff_id');

-- void_finished_goods: scope before validation, no oracle.
select set_config('test.f3', (select f.id::text from public.finished_goods_entries f where f.client_id = pg_temp.cid(9)), true);
select is(array[pg_temp.run_uid('aaaaaaaa-0000-0000-0000-0000000000e1', $$select public.void_finished_goods(current_setting('test.f1')::uuid, 'x')$$),
                pg_temp.run_uid('aaaaaaaa-0000-0000-0000-0000000000e2', $$select public.void_finished_goods(current_setting('test.f1')::uuid, 'x')$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED}', 'a manager of plant A2 (same org) and a manager of plant B cannot void a plant A entry');
select is(array[pg_temp.run_as('manager', $$select public.void_finished_goods(current_setting('test.f3')::uuid, '')$$),
                pg_temp.run_as('manager', $$select public.void_finished_goods(gen_random_uuid(), '')$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED}', 'an old (owner-only) entry with an empty reason → NOT_AUTHORIZED, same as a missing id');
select is(array[pg_temp.run_as('display', $$select public.void_finished_goods(current_setting('test.f1')::uuid, 'x')$$),
                pg_temp.run_as('display_nodev', $$select public.void_finished_goods(current_setting('test.f1')::uuid, 'x')$$),
                pg_temp.run_as('anon', $$select public.void_finished_goods(current_setting('test.f1')::uuid, 'x')$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED,42501}', 'display accounts: NOT_AUTHORIZED; anon: no EXECUTE');

-- ══ H1b: soil estimate results ════════════════════════════════════════════
select is(pg_temp.val_as('manager', $$select row(r.qty, r.entered_by, r.staff_id)::text
                                       from public.record_soil_estimate(pg_temp.id('gNapkin'), 3, 'load', pg_temp.cid(2)) r$$),
  '(3.00,,)', 'record_soil_estimate: entered_by and staff_id null on insert');
select is((select entered_by::text from public.soil_estimates where client_id = pg_temp.cid(2)), pg_temp.id('manager')::text,
  'the estimate row keeps entered_by (audit)');
select is(pg_temp.val_as('manager', $$select row(r.qty, r.entered_by, r.staff_id)::text
                                       from public.record_soil_estimate(pg_temp.id('gTowel'), 9, 'load', pg_temp.cid(8)) r$$),
  '(1.00,,)', 'H1b: a manager replays the owner''s old client_id → the saved row, entered_by and staff_id null');
select is((select array[staff_id::text, entered_by::text] from public.soil_estimates where client_id = pg_temp.cid(8)),
  array['b0000000-0000-0000-0000-0000000000a1', pg_temp.id('owner')::text], 'the replayed row keeps its attribution');

-- ══ M1: queue RPC results ═════════════════════════════════════════════════
select is(pg_temp.val_as('owner', $$select row(r.created_by, r.updated_by, r.updated_by_staff_id)::text
                                     from public.create_queue_item(pg_temp.id('wash'), 2, 'load', pg_temp.cid(4), pg_temp.id('gMat')) r$$),
  '(,,)', 'create_queue_item: no who-entered columns');
select is(pg_temp.val_as('owner', $$select row(r.created_by, r.updated_by, r.updated_by_staff_id)::text
                                     from public.create_queue_item(pg_temp.id('wash'), 2, 'load', pg_temp.cid(4), pg_temp.id('gMat')) r$$),
  '(,,)', 'create_queue_item replay: no who-entered columns');
select is(pg_temp.val_as('manager', $$select row(r.is_rewash, r.created_by, r.updated_by)::text
                                       from public.create_queue_item(pg_temp.id('wash'), 1, 'load', pg_temp.cid(6), pg_temp.id('gTowel'), p_is_rewash => true) r$$),
  '(t,,)', 'create_queue_item (a manager''s rewash): no who-entered columns');
select is(pg_temp.run_as('owner', $$select public.create_queue_item(pg_temp.id('wash'), 1, 'load', pg_temp.cid(5), pg_temp.id('gTowel'))$$), '1', 'a second item');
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
select is((select created_by::text from public.queue_items where client_id = pg_temp.cid(4)),
  pg_temp.id('owner')::text, 'the queue row keeps created_by (audit)');

-- ══ F: non-owners act only on queue items they can see ═══════════════════
create function pg_temp.q(n int) returns uuid language sql immutable as $$
  select ('e2120000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
$$;
grant execute on function pg_temp.q(int) to authenticated, anon;
-- The running washroom shift started 6 h ago. q1 done 8 h ago (a past shift), q2 done 20 min ago,
-- q3 cancelled, q4 in progress.
insert into public.queue_items (id, org_id, plant_id, area_id, wash_group_id, qty, unit, position, created_by, client_id, status, started_at, completed_at) values
  (pg_temp.q(1), pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('gNapkin'), 1, 'load', 101, pg_temp.id('owner'), 'c2320000-0000-0000-0000-000000000001', 'done', now() - interval '9 hours', now() - interval '8 hours'),
  (pg_temp.q(2), pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('gNapkin'), 1, 'load', 102, pg_temp.id('owner'), 'c2320000-0000-0000-0000-000000000002', 'done', now() - interval '40 minutes', now() - interval '20 minutes'),
  (pg_temp.q(3), pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('gNapkin'), 1, 'load', 103, pg_temp.id('owner'), 'c2320000-0000-0000-0000-000000000003', 'cancelled', null, null),
  (pg_temp.q(4), pg_temp.id('orgA'), pg_temp.id('plantA'), pg_temp.id('wash'), pg_temp.id('gNapkin'), 1, 'load', 104, pg_temp.id('owner'), 'c2320000-0000-0000-0000-000000000004', 'in_progress', now() - interval '10 minutes', null);
select is((select array_agg(version order by id) from public.queue_items where id in (pg_temp.q(1), pg_temp.q(2), pg_temp.q(3), pg_temp.q(4))),
  array[1, 1, 1, 1], 'fixture: every item is at version 1');
select is(array[
  pg_temp.run_as('lead', $$select public.set_queue_item_status(pg_temp.q(1), 'done', 1)$$),
  pg_temp.run_as('lead', $$select public.set_queue_item_status(pg_temp.q(1), 'done', 99)$$),
  pg_temp.run_as('manager', $$select public.set_queue_item_status(pg_temp.q(1), 'done', 1)$$),
  pg_temp.run_as('manager', $$select public.set_queue_item_status(pg_temp.q(1), 'done', 99)$$),
  pg_temp.run_as('manager', $$select public.set_queue_item_status(pg_temp.q(1), 'in_progress', 1)$$),
  pg_temp.run_as('lead', $$select public.set_queue_item_status(pg_temp.q(3), 'done', 1)$$),
  pg_temp.run_as('manager', $$select public.set_queue_item_status(pg_temp.q(3), 'done', 99)$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED}',
  'set_queue_item_status: lead and manager get NOT_AUTHORIZED for an item done in a past shift or cancelled, with the right and the wrong version');
select is(array[pg_temp.err_as('manager', $$select public.set_queue_item_status(pg_temp.q(1), 'done', 99)$$),
                pg_temp.err_as('manager', $$select public.set_queue_item_status(gen_random_uuid(), 'done', 99)$$)],
  array['NOT_AUTHORIZED: queue item not found, or the caller lacks the role on its plant',
        'NOT_AUTHORIZED: queue item not found, or the caller lacks the role on its plant'],
  'the same code and detail as a missing id (no version revealed)');
select is(array[pg_temp.run_as('owner', $$select public.set_queue_item_status(pg_temp.q(1), 'done', 99)$$),
                pg_temp.val_as('owner', $$select row((r).status, (r).created_by)::text from public.set_queue_item_status(pg_temp.q(1), 'done', 1) r$$)],
  array['QUEUE_VERSION_CONFLICT', '(done,)'], 'the owner still gets the version conflict, and the row (who-entered hidden)');
select is(array[pg_temp.run_as('manager', $$select public.set_queue_item_status(pg_temp.q(2), 'done', 99)$$),
                pg_temp.val_as('lead', $$select row((r).status, (r).created_by, (r).updated_by)::text from public.set_queue_item_status(pg_temp.q(2), 'done', 1) r$$)],
  array['QUEUE_VERSION_CONFLICT', '(done,,)'], 'an item done in the running shift is visible: the normal version conflict, the same-status row with who-entered hidden');
select is(pg_temp.val_as('lead', $$select (r).status::text from public.set_queue_item_status(pg_temp.q(4), 'done', 1) r$$),
  'done', 'a lead still marks an open item done');
select is(array[
  pg_temp.run_as('viewer', $$select public.set_queue_item_status(pg_temp.q(2), 'done', 1)$$),
  pg_temp.run_as('ownerB', $$select public.set_queue_item_status(pg_temp.q(2), 'done', 1)$$),
  pg_temp.run_as('display', $$select public.set_queue_item_status(pg_temp.q(2), 'done', 1)$$),
  pg_temp.run_as('anon', $$select public.set_queue_item_status(pg_temp.q(2), 'done', 1)$$)],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED,NOT_AUTHORIZED,42501}', 'viewer, another tenant, a display: NOT_AUTHORIZED; anon: no EXECUTE');
select is(array[
  pg_temp.run_as('manager', $$select public.update_queue_item(pg_temp.q(1), 99, 1, 'load', false, false, null, null)$$),
  pg_temp.run_as('manager', $$select public.update_queue_item(pg_temp.q(3), 1, 1, 'load', false, false, null, null)$$),
  pg_temp.err_as('manager', $$select public.update_queue_item(pg_temp.q(1), 99, 1, 'load', false, false, null, null)$$) =
    pg_temp.err_as('manager', $$select public.update_queue_item(gen_random_uuid(), 99, 1, 'load', false, false, null, null)$$)]::text[],
  '{NOT_AUTHORIZED,NOT_AUTHORIZED,true}', 'update_queue_item: a manager gets NOT_AUTHORIZED for hidden (past done, cancelled) items, worded as a missing id');
select is(array[pg_temp.run_as('owner', $$select public.update_queue_item(pg_temp.q(1), 1, 1, 'load', false, false, null, null)$$),
                pg_temp.run_as('manager', $$select public.update_queue_item(pg_temp.q(4), 2, 1, 'load', false, false, null, null)$$)],
  '{VALIDATION_FAILED,NOT_AUTHORIZED}', 'the owner still learns a done item cannot be edited; a visible done item is still not a manager''s to edit');
select is((select count(*)::int from pg_proc p where p.proname in ('set_queue_item_status', 'update_queue_item', 'create_queue_item', 'reorder_queue_item', 'cancel_queue_item')
             and p.pronamespace = 'public'::regnamespace and obj_description(p.oid, 'pg_proc') like '%updated_by_staff_id null%'), 5,
  'the five queue RPC comments document the hidden columns');

-- ══ L1 (review): a non-owner client_id replay only returns an item they can still see ══
select is(array[
  pg_temp.run_as('manager', $$select public.create_queue_item(pg_temp.id('wash'), 1, 'load', 'c2320000-0000-0000-0000-000000000001', pg_temp.id('gNapkin'), p_is_rewash => true)$$),
  pg_temp.run_as('manager', $$select public.create_queue_item(pg_temp.id('wash'), 1, 'load', 'c2320000-0000-0000-0000-000000000003', pg_temp.id('gNapkin'), p_is_rewash => true)$$),
  pg_temp.err_as('manager', $$select public.create_queue_item(pg_temp.id('wash'), 1, 'load', 'c2320000-0000-0000-0000-000000000001', pg_temp.id('gNapkin'), p_is_rewash => true)$$)],
  array['VALIDATION_FAILED', 'VALIDATION_FAILED', 'VALIDATION_FAILED: p_client_id: already used'],
  'L1: a manager replaying the client_id of an item done in a past shift or cancelled gets ''already used'', not the row');
select is(array[
  pg_temp.run_as('manager', $$select public.create_queue_item(pg_temp.id('wash'), 1, 'load', 'c2320000-0000-0000-0000-000000000002', pg_temp.id('gNapkin'), p_is_rewash => true)$$),
  pg_temp.val_as('owner', $$select (r).id::text from public.create_queue_item(pg_temp.id('wash'), 1, 'load', 'c2320000-0000-0000-0000-000000000001', pg_temp.id('gNapkin')) r$$),
  pg_temp.val_as('owner', $$select (r).status::text from public.create_queue_item(pg_temp.id('wash'), 1, 'load', 'c2320000-0000-0000-0000-000000000003', pg_temp.id('gNapkin')) r$$)],
  array['1', pg_temp.q(1)::text, 'cancelled'],
  'L1: an item done in the running shift is still replayed to a manager; the owner gets any of the plant''s rows');
select is((select count(*)::int from public.queue_items where client_id::text like 'c2320000-%'), 4, 'L1: replays created nothing');

-- ══ L3: import batch sources ═════════════════════════════════════════════
select is(array[
  pg_temp.run_as('lead', $$insert into public.import_batches (org_id, plant_id, source, created_by) values (pg_temp.id('orgA'), pg_temp.id('plantA'), 'manual', auth.uid())$$),
  pg_temp.as_service($$insert into public.import_batches (org_id, plant_id, source) values (pg_temp.id('orgA'), pg_temp.id('plantA'), 'manual')$$)],
  '{23514,23514}', 'L3: import batches refuse the manual source (client and service role)');
select is(pg_temp.run_as('lead', $$insert into public.import_batches (org_id, plant_id, source, created_by) values (pg_temp.id('orgA'), pg_temp.id('plantA'), 'accuflow_api', auth.uid())$$),
  '1', 'L3: Accu-Flow sources still insert');

select * from finish();
rollback;
