-- Security review 2026-12-25 (BLOCK, pre-existing): who-entered leaked through RPC results.
-- Who entered a row is attribution only and hidden from every client read since 20261104201022 (owner
-- 2026-11-04: no "entered by" names anywhere). Some definer RPCs still returned it:
--
-- H1  app.finished_goods_result (record_finished_goods, void_finished_goods and the duplicate paths)
--     returned f.staff_id. record_finished_goods checks idempotency before the staff session, so replaying
--     any same-plant client_id returned that entry's staff_id (→ a name through entry_staff_public);
--     void_finished_goods on an already-voided entry did the same. staff_id is now always null; the
--     result type keeps its shape, so the RPC signatures and src/types/database.ts do not change.
-- H1b public.record_soil_estimate returned the soil_estimates row with entered_by and staff_id, on the
--     replay path too. Both are now null in every result.
-- M1  The five queue write RPCs (create / update / reorder / cancel / set_status) returned the raw
--     queue_items row with created_by, updated_by and updated_by_staff_id. Now null in every result.
--     No client reads those fields (checked src/).
--
-- Bodies are the current definitions (pg_get_functiondef) with only those lines added. CREATE OR
-- REPLACE keeps each function's owner, ACL and signature; the comments are restated.

-- ── H1 ──────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION app.finished_goods_result(p_id uuid, p_duplicate boolean)
 RETURNS public.finished_goods_result
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select f.id, f.item_type_id, f.wash_group_id, f.area_id, f.station_id, f.queue_item_id, f.packs, f.pack_size_used,
         f.loose_pieces, f.pieces, f.occurred_at, f.shift_instance_id, f.production_date, null::uuid,   -- staff_id: never returned (who-entered hidden)
         f.voided_at, f.void_reason,
         case when f.pack_size_used is not null and f.loose_pieces >= f.pack_size_used then 'LOOSE_EXCEEDS_PACK' end,
         p_duplicate
    from public.finished_goods_entries f
   where f.id = p_id;
$function$;
comment on function app.finished_goods_result(uuid, boolean) is
  'Builds public.finished_goods_result (internal). staff_id always null (who-entered hidden, 201022 / owner 2026-11-04).';

-- ── H1b ─────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.record_soil_estimate(p_wash_group_id uuid, p_qty numeric, p_unit app.qty_unit, p_client_id uuid, p_staff_session_id uuid, p_note text DEFAULT NULL::text, p_entered_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS public.soil_estimates
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_g     record;
  v_row   public.soil_estimates;
  v_note  text;
  v_staff uuid;
  v_now   timestamptz := pg_catalog.now();
  v_ts    timestamptz;
begin
  select g.id, g.org_id, g.plant_id, g.active, g.allow_basket_estimates, g.allow_bin_estimates into v_g
    from public.wash_groups g where g.id = p_wash_group_id;
  if v_g.id is null or not app.has_role(v_g.plant_id, '{owner,manager}') then
    raise exception 'NOT_AUTHORIZED' using detail = 'record_soil_estimate requires owner or manager on the wash group''s plant';
  end if;
  if p_client_id is null then
    raise exception 'VALIDATION_FAILED' using detail = 'p_client_id: required';
  end if;
  select e.* into v_row from public.soil_estimates e where e.client_id = p_client_id;
  if v_row.id is not null then
    if v_row.plant_id = v_g.plant_id then
      v_row.entered_by := null;   -- who-entered is never returned (owner 2026-11-04)
      v_row.staff_id := null;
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
  v_staff := app.use_staff_session(p_staff_session_id, v_g.plant_id);

  insert into public.soil_estimates as e (org_id, plant_id, wash_group_id, qty, unit, note, entered_by, staff_id, client_id, entered_at)
  values (v_g.org_id, v_g.plant_id, v_g.id, p_qty, p_unit, v_note, (select auth.uid()), v_staff, p_client_id, v_ts)
  on conflict (client_id) do nothing
  returning e.* into v_row;
  if v_row.id is null then
    raise exception 'VALIDATION_FAILED' using detail = 'p_client_id: already used';   -- concurrent retry; the client refetches
  end if;
  v_row.entered_by := null;   -- who-entered is never returned (owner 2026-11-04)
  v_row.staff_id := null;
  return v_row;
end;
$function$;
comment on function public.record_soil_estimate(uuid, numeric, app.qty_unit, uuid, uuid, text, timestamptz) is
  'B1 RPC (owner/manager + staff session, A8): appends a soil estimate for a wash group (never updates; 0 = cleared). qty 0–10,000 (2 decimals; e.g. 2.75 bins) in load, or basket / bin when the group allows it; note ≤ 280; p_entered_at = the device time of an offline entry (default now; within [now − 6 h, now + 1 min], else OUT_OF_RANGE_TIMESTAMP). Idempotent on p_client_id, checked before the time window and the session (returns the existing row, even after the single-use session is spent). Returns the soil_estimates row with entered_by and staff_id always null (who-entered hidden, 201022 / owner 2026-11-04). Errors: NOT_AUTHORIZED, VALIDATION_FAILED, OUT_OF_RANGE_TIMESTAMP, STAFF_SESSION_REQUIRED.';

-- ── M1 ──────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.create_queue_item(p_area_id uuid, p_qty numeric, p_unit app.qty_unit, p_client_id uuid, p_wash_group_id uuid DEFAULT NULL::uuid, p_item_type_id uuid DEFAULT NULL::uuid, p_is_rush boolean DEFAULT false, p_note text DEFAULT NULL::text, p_assigned_machine_id uuid DEFAULT NULL::uuid, p_is_rewash boolean DEFAULT false)
 RETURNS public.queue_items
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
    if v_row.plant_id = v_area.plant_id then
      v_row.created_by := null; v_row.updated_by := null; v_row.updated_by_staff_id := null;   -- who-entered hidden
      return v_row;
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
  if v_row.id is null then   -- a concurrent retry won the race
    select q.* into v_row from public.queue_items q where q.client_id = p_client_id and q.plant_id = v_area.plant_id;
    if v_row.id is null then
      raise exception 'VALIDATION_FAILED' using detail = 'p_client_id: already used';
    end if;
  end if;
  v_row.created_by := null; v_row.updated_by := null; v_row.updated_by_staff_id := null;   -- who-entered hidden
  return v_row;
end;
$function$;

CREATE OR REPLACE FUNCTION public.update_queue_item(p_id uuid, p_expected_version integer, p_qty numeric, p_unit app.qty_unit, p_is_rush boolean, p_is_rewash boolean, p_note text DEFAULT NULL::text, p_assigned_machine_id uuid DEFAULT NULL::uuid)
 RETURNS public.queue_items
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
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('queue:' || v.area_id::text, 0));
  select q.* into v from public.queue_items q where q.id = p_id for update;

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
  v.created_by := null; v.updated_by := null; v.updated_by_staff_id := null;   -- who-entered hidden
  return v;
end;
$function$;

CREATE OR REPLACE FUNCTION public.reorder_queue_item(p_id uuid, p_expected_version integer, p_after_id uuid DEFAULT NULL::uuid)
 RETURNS public.queue_items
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
  v.created_by := null; v.updated_by := null; v.updated_by_staff_id := null;   -- who-entered hidden
  return v;
end;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_queue_item(p_id uuid, p_expected_version integer)
 RETURNS public.queue_items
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
    v.created_by := null; v.updated_by := null; v.updated_by_staff_id := null;   -- who-entered hidden
    return v;      -- idempotent retry
  end if;
  v := app.lock_queue_item(p_id, p_expected_version, '{owner}');
  update public.queue_items q set status = 'cancelled' where q.id = v.id returning q.* into v;  -- done → cancelled raises INVALID_STATUS_TRANSITION
  v.created_by := null; v.updated_by := null; v.updated_by_staff_id := null;   -- who-entered hidden
  return v;
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_queue_item_status(p_id uuid, p_status app.queue_status, p_expected_version integer)
 RETURNS public.queue_items
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v public.queue_items;
begin
  v := app.lock_queue_item(p_id, p_expected_version, '{owner,manager,lead}');
  if p_status is null or p_status not in ('in_progress', 'done') then
    raise exception 'VALIDATION_FAILED' using detail = 'p_status: in_progress or done (cancel with cancel_queue_item)';
  end if;
  if v.status = p_status then
    v.created_by := null; v.updated_by := null; v.updated_by_staff_id := null;   -- who-entered hidden
    return v;
  end if;
  if p_status = 'done' and v.status = 'queued' then
    update public.queue_items q set status = 'in_progress' where q.id = v.id;
  end if;
  update public.queue_items q set status = p_status where q.id = v.id returning q.* into v;  -- trigger rejects illegal moves
  v.created_by := null; v.updated_by := null; v.updated_by_staff_id := null;   -- who-entered hidden
  return v;
end;
$function$;

-- The queue RPC comments say "Returns the queue_items row"; note the hidden columns.
do $$
declare
  r record;
begin
  for r in select p.oid::regprocedure as fn, obj_description(p.oid, 'pg_proc') as c
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public'
              and p.proname in ('create_queue_item', 'update_queue_item', 'reorder_queue_item', 'cancel_queue_item', 'set_queue_item_status')
  loop
    execute format('comment on function %s is %L', r.fn,
      r.c || ' created_by, updated_by and updated_by_staff_id are always null in the result (who-entered hidden, 201022 / owner 2026-11-04).');
  end loop;
end;
$$;
