-- Security review 2026-12-25 (F): set_queue_item_status (owner/manager/lead) leaked past queue items.
-- app.lock_queue_item raised QUEUE_VERSION_CONFLICT with detail "found N" for a wrong version, and the
-- same-status early return gave back the whole row, for ANY queue item of the plant by id. That bypassed
-- 20261106024452: non-owners read only open items and items done in the area's running shift.
--
-- Fix: app.queue_item_visible_to_non_owner(q) is the non-owner branch of the queue_items_select policy,
-- in one function. set_queue_item_status checks it for non-owners BEFORE app.lock_queue_item (so before
-- the version check) and before any return; a hidden item raises the same NOT_AUTHORIZED as a missing
-- id (no oracle, no version). It is checked again on the locked row (a concurrent change cannot slip
-- through). The who-entered nulling of 20261225163416 is kept.
--
-- Same class, update_queue_item (owner, or a manager moving a load off a down washer): the manager
-- exception compared the caller's fields with the stored row before the version check, so a manager
-- could probe a cancelled or done item's fields and version. Non-owners now get NOT_AUTHORIZED for any
-- item that is not open (done or cancelled items cannot be edited anyway), before those checks.
-- Owners are unchanged in both.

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
  'Security review 2026-12-25 (internal): true when a manager / lead / viewer may see this queue item: open (queued, in_progress) or done in the area''s running shift. Same rule as the non-owner branch of policy queue_items_select (20261106024452).';
revoke all on function app.queue_item_visible_to_non_owner(public.queue_items) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.set_queue_item_status(p_id uuid, p_status app.queue_status, p_expected_version integer)
 RETURNS public.queue_items
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v       public.queue_items;
  v_owner boolean;
begin
  -- Role + visibility FIRST, before the version check and any return (security review 2026-12-25 F):
  -- a missing id, another tenant's item and an item a non-owner cannot see give the same answer.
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
comment on function public.set_queue_item_status(uuid, app.queue_status, integer) is
  'C4 RPC (owner/manager/lead): marks a queue item in_progress or done (done from queued passes through in_progress). Same status → returns the row. Returns the queue_items row. Non-owners act only on items they can see (open, or done in the area''s running shift; app.queue_item_visible_to_non_owner); any other item is NOT_AUTHORIZED, the same as a missing id, before the version check (security review 2026-12-25). Errors: NOT_AUTHORIZED, QUEUE_VERSION_CONFLICT, INVALID_STATUS_TRANSITION, VALIDATION_FAILED. created_by, updated_by and updated_by_staff_id are always null in the result (who-entered hidden, 201022 / owner 2026-11-04).';

-- ── update_queue_item: non-owners act only on open items ───────────────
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

  -- Security review 2026-12-25 (F): a non-owner only ever acts on an open item; a done or cancelled
  -- item is NOT_AUTHORIZED like a missing id, before the field comparison and the version check.
  if not app.has_role(v.plant_id, '{owner}') and v.status not in ('queued', 'in_progress') then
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
  v.created_by := null; v.updated_by := null; v.updated_by_staff_id := null;   -- who-entered hidden
  return v;
end;
$function$;
comment on function public.update_queue_item(uuid, integer, numeric, app.qty_unit, boolean, boolean, text, uuid) is
  'C1/C3 RPC (owner; a manager may only move a load off a washer that is down — marked down or deactivated — to another active washer that is not down, or to unassigned, sending every other field unchanged; anything else NOT_AUTHORIZED, owner 2026-11-04): replaces the editable fields of an open queue item (send them all): qty + unit, RUSH (toggling moves it to the top of the new partition), rewash (washroom only), note (null clears), assigned washer (null = next free washer; a changed assignment must be an active washer of the area that is not down). An in-progress item whose start-taps already cover the new quantity becomes done. A non-owner gets NOT_AUTHORIZED for a done or cancelled item, before any other check (security review 2026-12-25). Returns the queue_items row. Errors: NOT_AUTHORIZED, QUEUE_VERSION_CONFLICT, VALIDATION_FAILED, COUNT_MODE_MISMATCH, MACHINE_DOWN. created_by, updated_by and updated_by_staff_id are always null in the result (who-entered hidden, 201022 / owner 2026-11-04).';
