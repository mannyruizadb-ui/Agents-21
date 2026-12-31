-- Security review 2026-12-31 of 20261231171408 (lock manager fixes to their own shift): undo_washer_load
-- let ANY lead or manager of the plant void ANY manual tap within 5 minutes, which the 2026-12-26 lock
-- ("Lock washers too") does not cover. Now:
-- * only the account that recorded the tap (entered_by = auth.uid(); the washer station tablet signs in
--   as one account, so its own taps still undo) or the owner; anyone else gets NOT_AUTHORIZED, the same
--   answer as a missing id, checked right after the role check;
-- * the already-voided answer (duplicate=true) moves after the author, source and 5-minute checks, so
--   it tells nothing about other people's taps.
-- Body = main's current definition (pg_get_functiondef after a reset: 20261225193051's scoped results,
-- the 5-minute window of 20261106133543, the don't-reopen-done-estimate rule of 20261109193413) with
-- only those two changes. Same signature and grants.

CREATE OR REPLACE FUNCTION public.undo_washer_load(p_cycle_id uuid, p_reason text DEFAULT NULL::text)
 RETURNS washer_load_result
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_w      public.washer_cycles;
  v_q      public.queue_items;
  v_reason text;
  v_need   int;
  v_status app.queue_status;
begin
  select w.* into v_w from public.washer_cycles w where w.id = p_cycle_id;
  if v_w.id is null or not app.has_role(v_w.plant_id, '{owner,manager,lead}') then
    raise exception 'NOT_AUTHORIZED' using detail = 'undo_washer_load requires owner, manager or lead on the cycle''s plant';
  end if;
  -- Security review 2026-12-31: only the account that tapped it (the station tablet's own account
  -- included), or the owner. Same error as a missing id; checked before every other answer.
  if v_w.entered_by is distinct from (select auth.uid()) and not app.has_role(v_w.plant_id, '{owner}') then
    raise exception 'NOT_AUTHORIZED' using detail = 'undo_washer_load requires owner, manager or lead on the cycle''s plant';
  end if;
  if v_w.source <> 'manual' then
    raise exception 'VALIDATION_FAILED' using detail = 'cycle: only manual washer taps can be undone';
  end if;
  if v_w.created_at < pg_catalog.now() - interval '5 minutes' then
    raise exception 'OUT_OF_RANGE_TIMESTAMP' using detail = 'undo is allowed within 5 minutes of the tap being recorded';
  end if;
  if v_w.voided_at is not null then
    return app.washer_load_result_scoped(v_w.id, true);   -- idempotent retry (after the author and window checks)
  end if;
  v_reason := coalesce(app.clean_note(p_reason, 200, 'reason'), 'undo');

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('queue:' || v_w.area_id::text, 0));
  update public.washer_cycles w
     set voided_at = pg_catalog.now(), voided_by = (select auth.uid()), void_reason = v_reason
   where w.id = v_w.id and w.voided_at is null;
  if not found then
    return app.washer_load_result_scoped(v_w.id, true);   -- a concurrent undo won
  end if;

  if v_w.queue_item_id is not null then
    select q.* into v_q from public.queue_items q
     where q.id = v_w.queue_item_id and q.plant_id = v_w.plant_id for update;
    v_need := app.queue_loads_needed(v_q.wash_group_id, v_q.item_type_id, v_q.qty, v_q.unit);
    v_status := v_q.status;
    -- Reopen only what THIS tap changed: its transaction stamped the item's started_at / completed_at
    -- = the cycle's created_at (the cycle's started_at can be an earlier offline tap time). A cancelled
    -- item, or one completed by hand later, keeps its status.
    if v_q.status = 'done' and v_q.completed_at = v_w.created_at then
      v_status := 'in_progress';
    end if;
    if v_status = 'in_progress' and v_q.loads_started <= 1 and v_q.started_at = v_w.created_at then
      v_status := 'queued';
    end if;
    -- Owner 2026-11-09 / security review: a done estimate item is not reopened while a newer open
    -- estimate item of the same (area, group) exists (one open estimate item per group).
    if v_q.status = 'done' and v_status <> 'done' and v_q.from_estimate
       and exists (select 1 from public.queue_items o
                    where o.area_id = v_q.area_id and o.plant_id = v_q.plant_id and o.wash_group_id = v_q.wash_group_id
                      and o.from_estimate and o.status in ('queued', 'in_progress') and o.id <> v_q.id) then
      v_status := 'done';
    end if;
    -- One UPDATE: lowering loads_started is what lets app.bump_queue_version reopen the item.
    update public.queue_items q
       set loads_started = greatest(q.loads_started - 1, 0),
           status = case when q.loads_started > 0 then v_status else q.status end
     where q.id = v_q.id;
  end if;
  return app.washer_load_result_scoped(v_w.id, false);
end;
$function$;

comment on function public.undo_washer_load(uuid, text) is
  'F1 RPC (owner/manager/lead): undoes a manual washer tap within 5 minutes of when it was recorded (created_at; owner 2026-11-06, was 30 minutes; an offline tap''s started_at can be earlier). Security review 2026-12-31: only the account that recorded the tap (entered_by), or the owner; anyone else NOT_AUTHORIZED (same as a missing id). VOIDS the cycle (voided_at/by, void_reason = p_reason or ''undo''; excluded from every report; never deleted) and gives the load back to its queue item (loads_started−1; reopens done → in_progress, or in_progress → queued, only if this tap made that change). 2026-11-09: a done from_estimate item is NOT reopened when another open from_estimate item of the same area and wash group exists (it keeps status done; the load is still given back). Already voided → returns it (duplicate=true), after the author, source and 5-minute checks. Errors: NOT_AUTHORIZED, OUT_OF_RANGE_TIMESTAMP, VALIDATION_FAILED. The linked queue item''s status, version and loads are null for a non-owner unless the item is visible to them (app.washer_load_result_scoped; security review 2026-12-25 L2). For older loads use void_washer_load.';
