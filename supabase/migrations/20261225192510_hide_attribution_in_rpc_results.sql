-- Security review 2026-12-25 (ported onto main 2026-12-25): who-entered leaked through RPC results.
-- Who entered a row is attribution only and hidden from every client read since 20261104201022 (owner
-- 2026-11-04: no "entered by" names anywhere; owners see names only through their owner-only reads,
-- e.g. get_owner_entry_names / the owner boards, which this migration does not touch). Some definer
-- RPCs still returned it, on the replay paths too:
--
-- H1  app.finished_goods_result (record_finished_goods, void_finished_goods and their duplicate paths)
--     returned f.staff_id. Replaying any same-plant client_id returned that entry's staff_id (→ a name
--     through entry_staff_public; entries before 2026-11-07 still carry one). staff_id is now always
--     null; the result type keeps its shape, so signatures and src/types/database.ts do not change.
-- H1b public.record_soil_estimate returned the soil_estimates row with entered_by and staff_id, on the
--     replay path too. Both are now null in every result.
-- M1  The five queue write RPCs (create / update / reorder / cancel / set_status) returned the raw
--     queue_items row with created_by, updated_by and updated_by_staff_id. Now null in every result
--     (app.queue_item_result). No client reads those fields.
-- F   set_queue_item_status (owner/manager/lead) answered for ANY queue item of the plant by id: the
--     version check (QUEUE_VERSION_CONFLICT "found N") and the same-status early return (the whole row)
--     ran before any visibility check, bypassing 20261106024452 (non-owners read only open items and
--     items done in the area's running shift). update_queue_item's manager exception compared the
--     caller's fields with the stored row before the version check (a probe on done / cancelled items).
--     Now app.queue_item_visible_to_non_owner (the non-owner branch of policy queue_items_select) is
--     checked for non-owners right after the role check and again on the locked row, BEFORE the version
--     check and any return; a hidden item raises the same NOT_AUTHORIZED as a missing id. Owners are
--     unchanged.
-- L1  (review of this port) create_queue_item's client_id replay returned any same-plant row to a manager.
--     A non-owner replay now returns only an item they can still see (app.queue_item_visible_to_non_owner);
--     otherwise the same VALIDATION_FAILED 'p_client_id: already used' as another plant's client_id.
-- L3  import_batches.source shares app.cycle_source, so it accepted 'manual'. Only Accu-Flow imports
--     write batches (nothing writes them yet); limit it to the two Accu-Flow sources.
--
-- Every body below is main's current definition (pg_get_functiondef after 20261110153115) with only
-- these lines changed. CREATE OR REPLACE keeps each function's owner, ACL, signature, defaults and comment.

-- ── helpers ──────────────────────────────────────────────────────────────
create function app.queue_item_result(p_q public.queue_items)
returns public.queue_items language plpgsql immutable set search_path = '' as $$
begin
  p_q.created_by := null;
  p_q.updated_by := null;
  p_q.updated_by_staff_id := null;
  return p_q;
end;
$$;
comment on function app.queue_item_result(public.queue_items) is
  'Security review 2026-12-25 (internal): the queue_items row a write RPC returns, with who-entered (created_by, updated_by, updated_by_staff_id) set to null. Owners read names only through owner-only reads.';
revoke all on function app.queue_item_result(public.queue_items) from public, anon, authenticated;

create function app.queue_item_visible_to_non_owner(p_q public.queue_items)
returns boolean language sql stable security definer set search_path = '' as $$
  -- Keep in step with policy queue_items_select (20261106024452), non-owner branch.
  select p_q.status in ('queued', 'in_progress')
      or (p_q.status = 'done' and exists (
            select 1 from public.shift_instances si
             where si.area_id = p_q.area_id and si.plant_id = p_q.plant_id
               and si.skipped_at is null and si.starts_at <= pg_catalog.now() and si.ends_at > pg_catalog.now()
               and p_q.completed_at >= si.starts_at and p_q.completed_at < si.ends_at));
$$;
comment on function app.queue_item_visible_to_non_owner(public.queue_items) is
  'Security review 2026-12-25 (internal): true when a manager / lead may see this queue item: open (queued, in_progress) or done in the area''s running shift. Same rule as the non-owner branch of policy queue_items_select (20261106024452); keep both in step.';
revoke all on function app.queue_item_visible_to_non_owner(public.queue_items) from public, anon, authenticated;

-- ── H1 ──────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION app.finished_goods_result(p_id uuid, p_duplicate boolean)
 RETURNS finished_goods_result
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select f.id, f.item_type_id, f.wash_group_id, f.area_id, f.station_id, f.queue_item_id, f.packs, f.pack_size_used,
         f.loose_pieces, f.pieces, f.occurred_at, f.shift_instance_id, f.production_date,
         null::uuid,   -- staff_id: who-entered is never returned (security review 2026-12-25)
         f.voided_at, f.void_reason,
         case when f.pack_size_used is not null and f.loose_pieces >= f.pack_size_used then 'LOOSE_EXCEEDS_PACK' end,
         p_duplicate
    from public.finished_goods_entries f
   where f.id = p_id;
$function$;

do $$
begin
  execute format('comment on function app.finished_goods_result(uuid, boolean) is %L',
    coalesce(obj_description('app.finished_goods_result(uuid, boolean)'::regprocedure, 'pg_proc') || ' ', '')
    || 'staff_id always null: who-entered is never returned (security review 2026-12-25; owners read names through owner-only reads).');
end;
$$;
-- ── H1b ─────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.record_soil_estimate(p_wash_group_id uuid, p_qty numeric, p_unit app.qty_unit, p_client_id uuid, p_staff_session_id uuid DEFAULT NULL::uuid, p_note text DEFAULT NULL::text, p_entered_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS soil_estimates
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_g        record;
  v_row      public.soil_estimates;
  v_note     text;
  v_staff    uuid;
  v_now      timestamptz := pg_catalog.now();
  v_ts       timestamptz;
  v_recorded timestamptz;
begin
  select g.id, g.org_id, g.plant_id, g.active, g.allow_basket_estimates, g.allow_bin_estimates into v_g
    from public.wash_groups g where g.id = p_wash_group_id;
  if v_g.id is null or not app.has_role(v_g.plant_id, '{owner,manager}') then
    raise exception 'NOT_AUTHORIZED' using detail = 'record_soil_estimate requires owner or manager on the wash group''s plant';
  end if;
  if p_client_id is null then
    raise exception 'VALIDATION_FAILED' using detail = 'p_client_id: required';
  end if;
  -- Idempotent retry: returns the saved row BEFORE the insert and the queue sync, so a retry never
  -- syncs the queue twice.
  select e.* into v_row from public.soil_estimates e where e.client_id = p_client_id;
  if v_row.id is not null then
    if v_row.plant_id = v_g.plant_id then
      v_row.entered_by := null; v_row.staff_id := null;   -- who-entered is never returned (security review 2026-12-25)
      return v_row;
    end if;
    raise exception 'VALIDATION_FAILED' using detail = 'p_client_id: already used';
  end if;
  -- Offline estimates keep their real time; checked after idempotency, so a late retry of a saved
  -- estimate still returns it.
  v_ts := coalesce(p_entered_at, v_now);
  if v_ts < v_now - interval '6 hours' or v_ts > v_now + interval '1 minute' then
    raise exception 'OUT_OF_RANGE_TIMESTAMP' using detail = 'p_entered_at: must be within the last 6 hours (up to 1 minute ahead)';
  end if;
  if not v_g.active then
    raise exception 'VALIDATION_FAILED' using detail = 'wash_group_id: the wash group is inactive';
  end if;
  perform app.check_qty(p_qty, 0, 10000, 'qty');
  if p_unit is null or p_unit not in ('load', 'basket', 'bin') then
    raise exception 'VALIDATION_FAILED' using detail = 'unit: load, basket or bin';
  end if;
  if p_unit = 'basket' and not v_g.allow_basket_estimates then
    raise exception 'VALIDATION_FAILED' using detail = 'unit: basket estimates are not allowed for this wash group';
  end if;
  if p_unit = 'bin' and not v_g.allow_bin_estimates then
    raise exception 'VALIDATION_FAILED' using detail = 'unit: bin estimates are not allowed for this wash group';
  end if;
  v_note := app.clean_note(p_note, 280, 'note');
  -- 2026-11-07: no entry PIN. The signed-in account is the attribution (entered_by); staff_id stays null
  -- and p_staff_session_id is ignored (kept so the deployed app keeps working).
  v_staff := null;

  -- Owner 2026-11-06 (C), race-free since 2026-11-07 (security review e): the (plant, account) batch lock
  -- is taken BEFORE the insert, and recorded_at is the wall clock under that lock, so recorded_at only
  -- grows per (plant, account) and every estimate is judged against the batches committed before it.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('estimate_alert:' || v_g.plant_id::text || ':' || (select auth.uid())::text, 0));
  v_recorded := pg_catalog.clock_timestamp();

  insert into public.soil_estimates as e (org_id, plant_id, wash_group_id, qty, unit, note, entered_by, staff_id, client_id, entered_at, recorded_at)
  values (v_g.org_id, v_g.plant_id, v_g.id, p_qty, p_unit, v_note, (select auth.uid()), v_staff, p_client_id, v_ts, v_recorded)
  on conflict (client_id) do nothing
  returning e.* into v_row;
  if v_row.id is null then
    raise exception 'VALIDATION_FAILED' using detail = 'p_client_id: already used';   -- concurrent retry; the client refetches
  end if;
  -- A batch = the estimates one account records on this plant within 10 minutes of the batch's FIRST
  -- estimate (its recorded_at; the alert's sent_at for rows recorded before recorded_at existed).
  if not exists (select 1 from public.alert_events a
                   join public.soil_estimates s on s.id = a.subject_id and s.plant_id = a.plant_id
                  where a.kind = 'estimate_entered' and a.plant_id = v_g.plant_id
                    and s.entered_by = (select auth.uid())
                    and coalesce(s.recorded_at, a.sent_at) > v_recorded - interval '10 minutes') then
    perform app.raise_owner_alert(v_g.org_id, v_g.plant_id, 'estimate_entered', v_row.id);
  end if;
  -- Owner 2026-11-09: the estimate fills the washroom queue (same transaction, under the queue lock;
  -- lock order batch → queue, and no queue writer takes the batch lock).
  perform app.sync_estimate_queue_item(v_row.id);
  v_row.entered_by := null; v_row.staff_id := null;   -- who-entered is never returned (security review 2026-12-25)
  return v_row;
end;
$function$;

-- ── M1 ──────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.create_queue_item(p_area_id uuid, p_qty numeric, p_unit app.qty_unit, p_client_id uuid, p_wash_group_id uuid DEFAULT NULL::uuid, p_item_type_id uuid DEFAULT NULL::uuid, p_is_rush boolean DEFAULT false, p_note text DEFAULT NULL::text, p_assigned_machine_id uuid DEFAULT NULL::uuid, p_is_rewash boolean DEFAULT false)
 RETURNS queue_items
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_area  record;
  v_group uuid;
  v_item_group uuid;
  v_note  text;
  v_row   public.queue_items;
  v_new   boolean := false;
begin
  select a.id, a.org_id, a.plant_id, a.kind, a.active into v_area from public.areas a where a.id = p_area_id;
  if v_area.id is null or not app.has_role(v_area.plant_id, '{owner,manager}') then
    raise exception 'NOT_AUTHORIZED' using detail = 'create_queue_item requires owner (or manager, rewash only) on the area''s plant';
  end if;
  -- Manager exception 2: rewash only, not rush, not assigned, in load / basket / bin.
  if not app.has_role(v_area.plant_id, '{owner}')
     and not coalesce(p_is_rewash is true and p_is_rush is false and p_assigned_machine_id is null
                      and p_unit in ('load', 'basket', 'bin'), false) then
    raise exception 'NOT_AUTHORIZED' using detail = 'managers may only add rewash items (not rush, not assigned) in loads, baskets or bins';
  end if;
  if p_client_id is null then
    raise exception 'VALIDATION_FAILED' using detail = 'p_client_id: required';
  end if;
  -- Idempotency: a retry returns the row it created (same plant only).
  select q.* into v_row from public.queue_items q where q.client_id = p_client_id;
  if v_row.id is not null then
    -- Security review L1: a non-owner replay only returns an item they can still see (no read of
    -- past-shift or cancelled items by client_id).
    if v_row.plant_id = v_area.plant_id
       and (app.has_role(v_area.plant_id, '{owner}') or app.queue_item_visible_to_non_owner(v_row)) then
      return app.queue_item_result(v_row);
    end if;
    raise exception 'VALIDATION_FAILED' using detail = 'p_client_id: already used';
  end if;

  if not v_area.active then
    raise exception 'VALIDATION_FAILED' using detail = 'area_id: area is inactive';
  end if;
  if p_item_type_id is not null then
    select i.wash_group_id into v_item_group from public.item_types i
     where i.id = p_item_type_id and i.plant_id = v_area.plant_id and i.active;
    if v_item_group is null then
      raise exception 'VALIDATION_FAILED' using detail = 'item_type_id: no active item with this id in the plant';
    end if;
  end if;
  v_group := coalesce(p_wash_group_id, v_item_group);
  if v_group is null or not exists (select 1 from public.wash_groups g
                                     where g.id = v_group and g.plant_id = v_area.plant_id and g.active) then
    raise exception 'VALIDATION_FAILED' using detail = 'wash_group_id: no active wash group with this id in the plant';
  end if;
  if v_item_group is not null and v_item_group <> v_group then
    raise exception 'VALIDATION_FAILED' using detail = 'item_type_id: the item is not in this wash group';
  end if;
  perform app.check_queue_qty_unit(v_area.plant_id, p_item_type_id, p_qty, p_unit);
  v_note := app.clean_note(p_note, 140, 'note');
  if p_is_rush is null or p_is_rewash is null then
    raise exception 'VALIDATION_FAILED' using detail = 'p_is_rush, p_is_rewash: not null';
  end if;
  if p_is_rewash and v_area.kind <> 'washroom' then
    raise exception 'VALIDATION_FAILED' using detail = 'is_rewash: only washroom work can be a rewash';
  end if;
  perform app.check_assignable_washer(p_assigned_machine_id, v_area.plant_id, v_area.id);

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('queue:' || v_area.id::text, 0));
  -- C1: RUSH lands at the top of the rush items, normal work at the bottom of the normal items.
  insert into public.queue_items as q (org_id, plant_id, area_id, wash_group_id, item_type_id, qty, unit, position,
                                       is_rush, note, created_by, client_id, assigned_machine_id, is_rewash)
  values (v_area.org_id, v_area.plant_id, v_area.id, v_group, p_item_type_id, p_qty, p_unit,
          app.queue_edge_position(v_area.id, p_is_rush, p_is_rush, null),
          p_is_rush, v_note, (select auth.uid()), p_client_id, p_assigned_machine_id, p_is_rewash)
  on conflict (client_id) do nothing
  returning q.* into v_row;
  v_new := v_row.id is not null;
  if v_row.id is null then   -- a concurrent retry won the race
    select q.* into v_row from public.queue_items q where q.client_id = p_client_id and q.plant_id = v_area.plant_id;
    if v_row.id is null
       or (not app.has_role(v_area.plant_id, '{owner}') and not app.queue_item_visible_to_non_owner(v_row)) then
      raise exception 'VALIDATION_FAILED' using detail = 'p_client_id: already used';
    end if;
  end if;
  -- Owner 2026-11-06 (C): a manager's rewash tells the owners (rewash_added; never on a retry).
  if v_new and p_is_rewash and not app.has_role(v_area.plant_id, '{owner}') then
    perform app.raise_owner_alert(v_area.org_id, v_area.plant_id, 'rewash_added', v_row.id);
  end if;
  return app.queue_item_result(v_row);
end;
$function$;

CREATE OR REPLACE FUNCTION public.reorder_queue_item(p_id uuid, p_expected_version integer, p_after_id uuid DEFAULT NULL::uuid)
 RETURNS queue_items
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v       public.queue_items;
  v_after numeric;
  v_next  numeric;
  v_pos   numeric;
begin
  v := app.lock_queue_item(p_id, p_expected_version, '{owner}');
  if v.status not in ('queued', 'in_progress') then
    raise exception 'VALIDATION_FAILED' using detail = 'status: only open items can be moved';
  end if;
  if p_after_id = p_id then
    raise exception 'VALIDATION_FAILED' using detail = 'p_after_id: cannot be the item itself';
  end if;

  for i in 1..2 loop
    if p_after_id is null then
      v_pos := app.queue_edge_position(v.area_id, v.is_rush, true, v.id);
      exit;
    end if;
    select q.position into v_after from public.queue_items q
     where q.id = p_after_id and q.plant_id = v.plant_id and q.area_id = v.area_id
       and q.is_rush = v.is_rush and q.status in ('queued', 'in_progress');
    if v_after is null then
      raise exception 'VALIDATION_FAILED' using detail = 'p_after_id: not an open item of the same area and rush group';
    end if;
    select min(q.position) into v_next from public.queue_items q
     where q.area_id = v.area_id and q.is_rush = v.is_rush and q.status in ('queued', 'in_progress')
       and q.id <> v.id and q.position > v_after;
    if v_next is null then
      v_pos := v_after + 1;
      exit;
    elsif v_next - v_after >= 0.000001 then
      v_pos := (v_after + v_next) / 2;
      exit;
    end if;
    -- Gap too small: renumber the partition 1..n (bumps those versions), then compute again.
    update public.queue_items q set position = r.n
      from (select q2.id, row_number() over (order by q2.position, q2.id) as n
              from public.queue_items q2
             where q2.area_id = v.area_id and q2.is_rush = v.is_rush and q2.status in ('queued', 'in_progress')) r
     where q.id = r.id and q.position <> r.n;
  end loop;

  update public.queue_items q set position = v_pos where q.id = v.id returning q.* into v;
  return app.queue_item_result(v);
end;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_queue_item(p_id uuid, p_expected_version integer)
 RETURNS queue_items
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v public.queue_items;
begin
  select q.* into v from public.queue_items q where q.id = p_id;
  if v.id is null or not app.has_role(v.plant_id, '{owner}') then
    raise exception 'NOT_AUTHORIZED' using detail = 'cancel_queue_item requires owner on the item''s plant';
  end if;
  if v.status = 'cancelled' then
    return app.queue_item_result(v);      -- idempotent retry
  end if;
  v := app.lock_queue_item(p_id, p_expected_version, '{owner}');
  update public.queue_items q set status = 'cancelled' where q.id = v.id returning q.* into v;  -- done → cancelled raises INVALID_STATUS_TRANSITION
  return app.queue_item_result(v);
end;
$function$;

-- ── M1 + F ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.update_queue_item(p_id uuid, p_expected_version integer, p_qty numeric, p_unit app.qty_unit, p_is_rush boolean, p_is_rewash boolean, p_note text DEFAULT NULL::text, p_assigned_machine_id uuid DEFAULT NULL::uuid)
 RETURNS queue_items
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v       public.queue_items;
  v_kind  app.area_kind;
  v_note  text;
  v_pos   numeric;
  v_need  int;
begin
  select q.* into v from public.queue_items q where q.id = p_id;
  if v.id is null or not app.has_role(v.plant_id, '{owner,manager}') then
    raise exception 'NOT_AUTHORIZED' using detail = 'update_queue_item requires owner (or manager, moving a load off a down washer) on the item''s plant';
  end if;
  -- Security review 2026-12-25 (F): a non-owner gets the missing-id answer for an item they cannot see,
  -- before the field comparison, the version check and any return; again on the locked row.
  if not app.has_role(v.plant_id, '{owner}') and not app.queue_item_visible_to_non_owner(v) then
    raise exception 'NOT_AUTHORIZED' using detail = 'update_queue_item requires owner (or manager, moving a load off a down washer) on the item''s plant';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('queue:' || v.area_id::text, 0));
  select q.* into v from public.queue_items q where q.id = p_id for update;
  if not app.has_role(v.plant_id, '{owner}') and not app.queue_item_visible_to_non_owner(v) then
    raise exception 'NOT_AUTHORIZED' using detail = 'update_queue_item requires owner (or manager, moving a load off a down washer) on the item''s plant';
  end if;

  -- Manager exception 1: only the assignment changes, and only away from a washer that is down
  -- (marked down now, or deactivated). The target is validated below like any assignment.
  if not app.has_role(v.plant_id, '{owner}')
     and not coalesce(v.assigned_machine_id is not null
              and p_assigned_machine_id is distinct from v.assigned_machine_id
              and (app.machine_is_down_at(v.assigned_machine_id, v.plant_id, pg_catalog.now())
                   or not exists (select 1 from public.machines m
                                   where m.id = v.assigned_machine_id and m.plant_id = v.plant_id and m.active))
              and p_qty = v.qty and p_unit = v.unit
              and p_is_rush = v.is_rush and p_is_rewash = v.is_rewash
              and nullif(pg_catalog.btrim(p_note), '') is not distinct from v.note, false) then
    raise exception 'NOT_AUTHORIZED' using detail = 'managers may only move a load off a washer that is down (send every other field unchanged)';
  end if;

  if p_expected_version is null then
    raise exception 'VALIDATION_FAILED' using detail = 'p_expected_version: required';
  end if;
  if v.version <> p_expected_version then
    raise exception 'QUEUE_VERSION_CONFLICT' using detail = format('expected %s, found %s', p_expected_version, v.version);
  end if;
  if v.status not in ('queued', 'in_progress') then
    raise exception 'VALIDATION_FAILED' using detail = 'status: done or cancelled items cannot be edited';
  end if;
  perform app.check_queue_qty_unit(v.plant_id, v.item_type_id, p_qty, p_unit);
  v_note := app.clean_note(p_note, 140, 'note');
  if p_is_rush is null or p_is_rewash is null then
    raise exception 'VALIDATION_FAILED' using detail = 'p_is_rush, p_is_rewash: not null';
  end if;
  select a.kind into v_kind from public.areas a where a.id = v.area_id;
  if p_is_rewash and v_kind <> 'washroom' then
    raise exception 'VALIDATION_FAILED' using detail = 'is_rewash: only washroom work can be a rewash';
  end if;
  if p_assigned_machine_id is distinct from v.assigned_machine_id then
    perform app.check_assignable_washer(p_assigned_machine_id, v.plant_id, v.area_id);
  end if;
  -- C3: toggling RUSH moves the item to the top of its new partition.
  v_pos := case when p_is_rush is distinct from v.is_rush
                then app.queue_edge_position(v.area_id, p_is_rush, true, v.id) else v.position end;

  update public.queue_items q
     set qty = p_qty, unit = p_unit, is_rush = p_is_rush, is_rewash = p_is_rewash, note = v_note,
         assigned_machine_id = p_assigned_machine_id, position = v_pos
   where q.id = v.id
  returning q.* into v;

  -- A smaller quantity can make an item that start-taps already covered complete.
  v_need := app.queue_loads_needed(v.wash_group_id, v.item_type_id, v.qty, v.unit);
  if v.status = 'in_progress' and v_need is not null and v.loads_started >= v_need then
    update public.queue_items q set status = 'done' where q.id = v.id returning q.* into v;
  end if;
  return app.queue_item_result(v);
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_queue_item_status(p_id uuid, p_status app.queue_status, p_expected_version integer)
 RETURNS queue_items
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v       public.queue_items;
  v_owner boolean;
begin
  -- Security review 2026-12-25 (F): role + visibility FIRST, before the version check and any return.
  -- A missing id, another tenant's item and an item a non-owner cannot see give the same answer.
  select q.* into v from public.queue_items q where q.id = p_id;
  if v.id is null or not app.has_role(v.plant_id, '{owner,manager,lead}') then
    raise exception 'NOT_AUTHORIZED' using detail = 'queue item not found, or the caller lacks the role on its plant';
  end if;
  v_owner := app.has_role(v.plant_id, '{owner}');
  if not v_owner and not app.queue_item_visible_to_non_owner(v) then
    raise exception 'NOT_AUTHORIZED' using detail = 'queue item not found, or the caller lacks the role on its plant';
  end if;
  v := app.lock_queue_item(p_id, p_expected_version, '{owner,manager,lead}');
  if not v_owner and not app.queue_item_visible_to_non_owner(v) then   -- changed while we waited for the lock
    raise exception 'NOT_AUTHORIZED' using detail = 'queue item not found, or the caller lacks the role on its plant';
  end if;
  if p_status is null or p_status not in ('in_progress', 'done') then
    raise exception 'VALIDATION_FAILED' using detail = 'p_status: in_progress or done (cancel with cancel_queue_item)';
  end if;
  if v.status = p_status then
    return app.queue_item_result(v);
  end if;
  if p_status = 'done' and v.status = 'queued' then
    update public.queue_items q set status = 'in_progress' where q.id = v.id;
  end if;
  update public.queue_items q set status = p_status where q.id = v.id returning q.* into v;  -- trigger rejects illegal moves
  return app.queue_item_result(v);
end;
$function$;

-- The queue RPC comments say "Returns the queue_items row": note the hidden columns (and F).
do $$
declare
  r record;
begin
  for r in select p.oid::regprocedure as fn, coalesce(obj_description(p.oid, 'pg_proc'), '') as c
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public'
              and p.proname in ('create_queue_item', 'update_queue_item', 'reorder_queue_item', 'cancel_queue_item', 'set_queue_item_status')
  loop
    execute format('comment on function %s is %L', r.fn,
      r.c || ' The returned row has created_by, updated_by and updated_by_staff_id null (who-entered hidden; security review 2026-12-25).'
          || case when r.fn::text like 'set_queue_item_status%' or r.fn::text like 'update_queue_item%'
                  then ' Non-owners get NOT_AUTHORIZED (as for a missing id) for an item they cannot see (app.queue_item_visible_to_non_owner), before the version check.'
                  else '' end);
  end loop;
end;
$$;
do $$
begin
  execute format('comment on function public.record_soil_estimate(uuid, numeric, app.qty_unit, uuid, uuid, text, timestamptz) is %L',
    replace(coalesce(obj_description('public.record_soil_estimate(uuid, numeric, app.qty_unit, uuid, uuid, text, timestamptz)'::regprocedure, 'pg_proc'), ''),
            'Returns the soil_estimates row.',
            'Returns the soil_estimates row with entered_by and staff_id always null (who-entered hidden; security review 2026-12-25).'));
end;
$$;

-- ── L3 ──────────────────────────────────────────────────────────────────
alter table public.import_batches add constraint import_batches_source_accuflow
  check (source in ('accuflow_csv', 'accuflow_api'));
comment on constraint import_batches_source_accuflow on public.import_batches is
  'Security review 2026-12-25 (L3): import batches are Accu-Flow files or API pulls only; manual taps and corrections never come in a batch.';
