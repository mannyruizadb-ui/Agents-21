-- Owner decision 2026-12-25 (D), ported onto main: washer tap corrections by managers and the owner.
-- Until now only the 5-minute undo_washer_load (20261106133543) existed. Entry PINs are gone (2026-11-07;
-- PIN RPCs revoked 20261110104605), so corrections carry NO name + PIN: the signed-in account is the
-- attribution (entered_by on an added load, voided_by on a void), hidden from every client read and
-- stripped from audit images like every who-entered key (app.audit, unchanged). No notifications.
--
-- * app.cycle_source gains 'manual_correction' (a load added after the fact). Readers do not filter on
--   source = 'manual', so an added load counts like a tap; every reader already skips voided cycles
--   (views washroom_by_shift and daily_reconciliation, get_washroom_board, get_wash_group_pace,
--   get_off_queue_starts, app.estimate_starts_since / loads_left, alert payloads, the washer-idle alarm,
--   the running-washer guard). import_batches refuses it (20261225192510 L3).
-- * Who and when (owner 2026-12-25, M1 option A):
--     owner    any cycle started within the last 30 days (the 30-day limit used elsewhere);
--     manager  any cycle of the area's RUNNING shift (whoever tapped it), plus their OWN cycles
--              (entered_by = the signed-in account) of a shift that ended within app.correction_window()
--              (5 h). Someone else's previous-shift cycle is the owner's to fix. An added load's
--              p_started_at must fall in the running shift or a shift that ended within 5 h (the new row
--              is the manager's own). Off-shift cycles (no shift) are owner-only.
--   Leads, viewers and displays: NOT_AUTHORIZED. Out of a manager's window = NOT_AUTHORIZED, the same
--   error as a missing id or another tenant's cycle (no oracle), checked before any shortcut.
-- * Queue (L4): corrections touch a queue item only while it is OPEN (queued / in_progress).
--     void_washer_load: a linked open item gets loads_started − 1 (never below 0; version bumps through
--       app.bump_queue_version; status unchanged). Done and cancelled items never change.
--     add_missed_washer_load(p_queue_item_id): must be an open item of the washer's area and the same
--       wash group; under the same area queue lock it gets start_washer_load's transitions (loads_started
--       + 1, queued → in_progress, done once the taps cover it) and the cycle takes its rewash flag.
-- * Results: app.washer_load_result_scoped — for non-owners the linked queue item's status, version and
--   loads are null unless the item is visible to them (app.queue_item_visible_to_non_owner). Used by the
--   corrections, undo_washer_load and start_washer_load's replay paths (a replayed client_id can be an
--   old tap; a fresh tap's item is the one just tapped and keeps the full result).
-- undo_washer_load and start_washer_load are main's current bodies (pg_get_functiondef) with only the
-- result calls changed.

alter type app.cycle_source add value if not exists 'manual_correction';

-- ── Correction window ────────────────────────────────────────────────────
create function app.correction_window()
returns interval language sql immutable set search_path = '' as $$
  select interval '5 hours';
$$;
comment on function app.correction_window() is
  'Owner 2026-12-25 (M1 option A): how long after a shift ends a manager may still correct their own washer loads of it (5 h).';
revoke all on function app.correction_window() from public, anon, authenticated;

create function app.manager_fix_until(p_shift_instance_id uuid, p_area_id uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  -- When a manager can no longer add loads into this shift instance: its end + the window, if it has
  -- started and is in that area. Null = never (no shift, skipped, not started, wrong area).
  select si.ends_at + app.correction_window()
    from public.shift_instances si
   where si.id = p_shift_instance_id and si.area_id = p_area_id and si.skipped_at is null
     and si.starts_at <= pg_catalog.now();
$$;
comment on function app.manager_fix_until(uuid, uuid) is
  'Owner 2026-12-25 (internal): end of the shift instance + app.correction_window() when it has started in that area (not skipped), else null. A manager may add a missed load into it while now() < this.';
revoke all on function app.manager_fix_until(uuid, uuid) from public, anon, authenticated;

create function app.manager_cycle_fix_until(p_w public.washer_cycles)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select case when p_w.entered_by is not null and p_w.entered_by = (select auth.uid())
              then si.ends_at + app.correction_window()
              else si.ends_at end
    from public.shift_instances si
   where si.id = p_w.shift_instance_id and si.area_id = p_w.area_id and si.skipped_at is null
     and si.starts_at <= pg_catalog.now();
$$;
comment on function app.manager_cycle_fix_until(public.washer_cycles) is
  'Owner 2026-12-25, M1 option A (internal): until when the calling manager may correct this cycle: their own cycle (entered_by = caller) → shift end + app.correction_window() (5 h); anyone else''s → the shift end (running shift only). Null = never (off-shift, skipped, not started, wrong area).';
revoke all on function app.manager_cycle_fix_until(public.washer_cycles) from public, anon, authenticated;

create function app.washer_cycle_fix_until(p_w public.washer_cycles, p_owner boolean)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select case
           when p_w.voided_at is not null or p_w.source::text not in ('manual', 'manual_correction') then null
           when p_owner then p_w.started_at + interval '30 days'
           else app.manager_cycle_fix_until(p_w)
         end;
$$;
comment on function app.washer_cycle_fix_until(public.washer_cycles, boolean) is
  'Owner 2026-12-25 (internal): until when the caller may void this cycle (owner: started_at + 30 days; manager: app.manager_cycle_fix_until); null when voided or not a manual / manual_correction cycle.';
revoke all on function app.washer_cycle_fix_until(public.washer_cycles, boolean) from public, anon, authenticated;

-- ── Scoped result ────────────────────────────────────────────────────────
create function app.washer_load_result_scoped(p_cycle_id uuid, p_duplicate boolean)
returns public.washer_load_result language plpgsql stable security definer set search_path = '' as $$
declare
  r public.washer_load_result;
  q public.queue_items;
begin
  r := app.washer_load_result(p_cycle_id, p_duplicate);
  if r.queue_item_id is not null then
    select x.* into q from public.queue_items x
      join public.washer_cycles w on w.id = p_cycle_id and w.plant_id = x.plant_id
     where x.id = r.queue_item_id;
    if q.id is null
       or (not app.has_role(q.plant_id, '{owner}') and not app.queue_item_visible_to_non_owner(q)) then
      r.queue_status := null; r.queue_version := null; r.loads_started := null; r.loads_needed := null;
    end if;
  end if;
  return r;
end;
$$;
comment on function app.washer_load_result_scoped(uuid, boolean) is
  'Security review 2026-12-25 L2 (internal): app.washer_load_result, with the linked queue item''s queue_status, queue_version, loads_started and loads_needed null for a non-owner unless the item is visible to them (app.queue_item_visible_to_non_owner). Used by the correction RPCs, undo_washer_load and start_washer_load''s replay paths.';
revoke all on function app.washer_load_result_scoped(uuid, boolean) from public, anon, authenticated;

-- ── start_washer_load: replay paths scoped ───────────────────────────────
CREATE OR REPLACE FUNCTION public.start_washer_load(p_machine_id uuid, p_client_id uuid, p_queue_item_id uuid DEFAULT NULL::uuid, p_wash_group_id uuid DEFAULT NULL::uuid, p_tapped_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_confirm_running boolean DEFAULT false, p_off_queue_reason text DEFAULT NULL::text)
 RETURNS washer_load_result
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_m         record;
  v_q         public.queue_items;
  v_next      record;
  v_group     uuid;
  v_cycle     uuid;
  v_need      int;
  v_now       timestamptz := pg_catalog.now();
  v_ts        timestamptz;
  v_down      timestamptz;
  v_existing  record;
  v_end       timestamptz;
  v_off_queue boolean;
begin
  -- Role check FIRST: a missing machine and another tenant's machine give the same answer.
  select m.id, m.org_id, m.plant_id, m.area_id, m.kind, m.active into v_m from public.machines m where m.id = p_machine_id;
  if v_m.id is null or not app.has_role(v_m.plant_id, '{owner,manager,lead}') then
    raise exception 'NOT_AUTHORIZED' using detail = 'start_washer_load requires owner, manager or lead on the washer''s plant';
  end if;
  if p_client_id is null then
    raise exception 'VALIDATION_FAILED' using detail = 'p_client_id: required';
  end if;
  -- Idempotency before the time window, the reason check and the running guard: an offline retry of a
  -- tap that was already saved returns it.
  select w.id, w.plant_id into v_existing from public.washer_cycles w where w.client_id = p_client_id;
  if v_existing.id is not null then
    if v_existing.plant_id = v_m.plant_id then
      return app.washer_load_result_scoped(v_existing.id, true);   -- idempotent retry: nothing advances twice
    end if;
    raise exception 'VALIDATION_FAILED' using detail = 'p_client_id: already used';
  end if;
  if p_off_queue_reason is not null
     and p_off_queue_reason not in ('not_ready', 'wrong_washer', 'urgent', 'other') then
    raise exception 'VALIDATION_FAILED' using detail = 'p_off_queue_reason: not_ready, wrong_washer, urgent or other';
  end if;
  if v_m.kind <> 'washer' or not v_m.active then
    raise exception 'VALIDATION_FAILED' using detail = 'machine_id: not an active washer';
  end if;
  v_ts := coalesce(p_tapped_at, v_now);
  if v_ts < v_now - interval '30 minutes' or v_ts > v_now + interval '1 minute' then
    raise exception 'OUT_OF_RANGE_TIMESTAMP' using detail = 'p_tapped_at: must be within the last 30 minutes (up to 1 minute ahead)';
  end if;
  if app.machine_is_down_at(v_m.id, v_m.plant_id, v_ts) then
    raise exception 'MACHINE_DOWN' using detail = 'machine_id: this washer is marked down; mark it up first';
  end if;
  -- L1: down NOW → only a tap clearly before the down event (≥ 60 s) is accepted.
  v_down := app.machine_down_since(v_m.id, v_m.plant_id, v_now);
  if v_down is not null and v_ts > v_down - interval '60 seconds' then
    raise exception 'MACHINE_DOWN' using detail = 'machine_id: this washer is marked down; the tap is not clearly before that';
  end if;
  if p_wash_group_id is not null and not exists (
       select 1 from public.wash_groups g where g.id = p_wash_group_id and g.plant_id = v_m.plant_id and g.active) then
    raise exception 'VALIDATION_FAILED' using detail = 'wash_group_id: no active wash group with this id in the plant';
  end if;

  -- Serialize with the queue RPCs and every other start/undo of this area (positions, loads_started,
  -- what the queue has next, the running guard below).
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('queue:' || v_m.area_id::text, 0));

  -- Re-check idempotency under the lock: a concurrent retry of the same tap that committed while we
  -- waited is a duplicate, not a second load on a running washer.
  select w.id, w.plant_id into v_existing from public.washer_cycles w where w.client_id = p_client_id;
  if v_existing.id is not null then
    if v_existing.plant_id = v_m.plant_id then
      return app.washer_load_result_scoped(v_existing.id, true);
    end if;
    raise exception 'VALIDATION_FAILED' using detail = 'p_client_id: already used';
  end if;

  -- Owner 2026-11-09: what the queue had next for this washer (its top open assigned item, else the area's
  -- top open unassigned item), before this tap changes anything. Same rule as 20261107003625.
  select q.id, q.wash_group_id into v_next from public.queue_items q
   where q.plant_id = v_m.plant_id and q.area_id = v_m.area_id
     and q.status in ('queued', 'in_progress')
     and (q.assigned_machine_id = v_m.id or q.assigned_machine_id is null)
   order by (q.assigned_machine_id is not null) desc, q.is_rush desc, q.position, q.id
   limit 1;

  if p_queue_item_id is not null then
    select q.* into v_q from public.queue_items q
     where q.id = p_queue_item_id and q.plant_id = v_m.plant_id and q.area_id = v_m.area_id
       and q.status in ('queued', 'in_progress')
       for update;
    if v_q.id is null then
      raise exception 'VALIDATION_FAILED' using detail = 'queue_item_id: not an open queue item of this washer''s area';
    end if;
    if p_wash_group_id is not null and p_wash_group_id <> v_q.wash_group_id then
      raise exception 'VALIDATION_FAILED' using detail = 'wash_group_id: does not match the queue item';
    end if;
  else
    select q.* into v_q from public.queue_items q
     where q.plant_id = v_m.plant_id and q.area_id = v_m.area_id
       and q.status in ('queued', 'in_progress')
       and (q.assigned_machine_id = v_m.id or q.assigned_machine_id is null)
       and (p_wash_group_id is null or q.wash_group_id = p_wash_group_id)
     order by (q.assigned_machine_id is not null) desc, q.is_rush desc, q.position, q.id
     limit 1
       for update;
  end if;

  v_group := coalesce(v_q.wash_group_id, p_wash_group_id);
  if v_group is null then
    raise exception 'VALIDATION_FAILED' using detail = 'nothing queued for this washer: choose a wash group';
  end if;

  -- Owner 2026-11-09: off-queue = the queue had a next item for this washer and this start is not it (no
  -- queue item, or another group). Nothing queued for the washer → not off-queue (no reason asked).
  v_off_queue := v_next.id is not null
                 and (v_q.id is null or v_q.wash_group_id is distinct from v_next.wash_group_id);
  if v_off_queue and p_off_queue_reason is null then
    -- The caller has owner/manager/lead on this plant (checked above) and can read the queue anyway.
    raise exception 'OFF_QUEUE_REASON_REQUIRED' using detail = 'p_off_queue_reason: required (not the queue''s next for this washer); expected_wash_group_id='
      || v_next.wash_group_id::text;
  end if;

  -- Owner 2026-11-06: a washer still running at the tap time needs an explicit confirmation.
  -- Checked after every other refusal, so a confirmed retry cannot fail on something else first.
  -- Any live cycle of this washer whose expected end (started_at + its formula's cycle_minutes) is
  -- after the tap time counts, including one started after an offline tap's time (they overlap).
  -- cycle_minutes ≤ 300 (wash_formulas CHECK) bounds the scan. Unknown cycle time → no guard.
  if not coalesce(p_confirm_running, false) then
    select max(w.started_at + pg_catalog.make_interval(mins => f.cycle_minutes)) into v_end
      from public.washer_cycles w
      join public.wash_formulas f on f.id = w.wash_formula_id
     where w.machine_id = v_m.id and w.plant_id = v_m.plant_id
       and w.voided_at is null
       and f.cycle_minutes is not null
       and w.started_at > v_ts - interval '300 minutes'
       and w.started_at + pg_catalog.make_interval(mins => f.cycle_minutes) > v_ts;
    if v_end is not null then
      raise exception 'WASHER_RUNNING' using detail = 'machine_id: still running until '
        || pg_catalog.to_char(v_end at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
        || '; confirm to start another';
    end if;
  end if;

  insert into public.washer_cycles as w (org_id, plant_id, area_id, machine_id, wash_group_id, wash_formula_id,
                                         shift_instance_id, started_at, load_count, source, entered_by, client_id,
                                         is_rewash, queue_item_id, off_queue, off_queue_reason)
  select v_m.org_id, v_m.plant_id, v_m.area_id, v_m.id, v_group, g.wash_formula_id,
         app.shift_instance_at(v_m.area_id, v_ts), v_ts, 1, 'manual', (select auth.uid()), p_client_id,
         coalesce(v_q.is_rewash, false), v_q.id,
         v_off_queue, case when v_off_queue then p_off_queue_reason end
    from public.wash_groups g
   where g.id = v_group and g.plant_id = v_m.plant_id
  on conflict (client_id) do nothing
  returning w.id into v_cycle;
  if v_cycle is null then   -- a concurrent retry won the race
    select w.id into v_cycle from public.washer_cycles w where w.client_id = p_client_id and w.plant_id = v_m.plant_id;
    if v_cycle is null then
      raise exception 'VALIDATION_FAILED' using detail = 'p_client_id: already used';
    end if;
    return app.washer_load_result_scoped(v_cycle, true);
  end if;

  if v_q.id is not null then
    update public.queue_items q
       set loads_started = q.loads_started + 1,
           status = case when q.status = 'queued' then 'in_progress'::app.queue_status else q.status end
     where q.id = v_q.id
    returning q.* into v_q;
    v_need := app.queue_loads_needed(v_q.wash_group_id, v_q.item_type_id, v_q.qty, v_q.unit);
    if v_need is not null and v_q.loads_started >= v_need then
      update public.queue_items q set status = 'done' where q.id = v_q.id;
    end if;
  end if;
  return app.washer_load_result(v_cycle, false);
end;
$function$;

-- ── undo_washer_load: scoped results ─────────────────────────────────────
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
  if v_w.voided_at is not null then
    return app.washer_load_result_scoped(v_w.id, true);   -- idempotent retry
  end if;
  if v_w.source <> 'manual' then
    raise exception 'VALIDATION_FAILED' using detail = 'cycle: only manual washer taps can be undone';
  end if;
  if v_w.created_at < pg_catalog.now() - interval '5 minutes' then
    raise exception 'OUT_OF_RANGE_TIMESTAMP' using detail = 'undo is allowed within 5 minutes of the tap being recorded';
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
do $$
begin
  execute format('comment on function public.start_washer_load(uuid, uuid, uuid, uuid, timestamptz, boolean, text) is %L',
    coalesce(obj_description('public.start_washer_load(uuid, uuid, uuid, uuid, timestamptz, boolean, text)'::regprocedure, 'pg_proc') || ' ', '')
    || 'On a replay (duplicate=true) the linked queue item''s status, version and loads are null for a non-owner unless the item is visible to them (app.washer_load_result_scoped; security review 2026-12-25 L2).');
  execute format('comment on function public.undo_washer_load(uuid, text) is %L',
    coalesce(obj_description('public.undo_washer_load(uuid, text)'::regprocedure, 'pg_proc') || ' ', '')
    || 'The linked queue item''s status, version and loads are null for a non-owner unless the item is visible to them (app.washer_load_result_scoped; security review 2026-12-25 L2). For older loads use void_washer_load.');
end;
$$;

-- ── add_missed_washer_load ───────────────────────────────────────────────
create function public.add_missed_washer_load(
  p_machine_id    uuid,
  p_wash_group_id uuid,
  p_started_at    timestamptz,
  p_is_rewash     boolean,
  p_client_id     uuid,
  p_queue_item_id uuid default null)
returns public.washer_load_result
language plpgsql security definer set search_path = '' as $$
declare
  v_m        record;
  v_owner    boolean;
  v_existing record;
  v_q        public.queue_items;
  v_rewash   boolean;
  v_shift    uuid;
  v_cycle    uuid;
  v_need     int;
  v_now      timestamptz := pg_catalog.now();
begin
  -- Role check FIRST: a missing machine and another tenant's machine give the same answer.
  select m.id, m.org_id, m.plant_id, m.area_id, m.kind into v_m from public.machines m where m.id = p_machine_id;
  if v_m.id is null or not app.has_role(v_m.plant_id, '{owner,manager}') then
    raise exception 'NOT_AUTHORIZED' using detail = 'add_missed_washer_load requires owner or manager on the washer''s plant';
  end if;
  v_owner := app.has_role(v_m.plant_id, '{owner}');
  if p_client_id is null then
    raise exception 'VALIDATION_FAILED' using detail = 'p_client_id: required';
  end if;
  -- Idempotent retry: only the owner, or the account that added it, gets the earlier row back.
  select w.id, w.plant_id, w.entered_by into v_existing from public.washer_cycles w where w.client_id = p_client_id;
  if v_existing.id is not null then
    if v_existing.plant_id = v_m.plant_id and (v_owner or v_existing.entered_by = (select auth.uid())) then
      return app.washer_load_result_scoped(v_existing.id, true);
    end if;
    raise exception 'VALIDATION_FAILED' using detail = 'p_client_id: already used';
  end if;
  if v_m.kind <> 'washer' then
    raise exception 'VALIDATION_FAILED' using detail = 'machine_id: not a washer';
  end if;
  if p_wash_group_id is null or not exists (
       select 1 from public.wash_groups g where g.id = p_wash_group_id and g.plant_id = v_m.plant_id and g.active) then
    raise exception 'VALIDATION_FAILED' using detail = 'wash_group_id: no active wash group with this id in the plant';
  end if;
  if p_is_rewash is null then
    raise exception 'VALIDATION_FAILED' using detail = 'p_is_rewash: true or false';
  end if;
  if p_started_at is null or p_started_at > v_now + interval '1 minute' or p_started_at < v_now - interval '30 days' then
    raise exception 'OUT_OF_RANGE_TIMESTAMP' using detail = 'started_at: from 30 days ago to now';
  end if;
  v_shift := app.shift_instance_at(v_m.area_id, p_started_at);
  if not v_owner and coalesce(app.manager_fix_until(v_shift, v_m.area_id) <= v_now, true) then
    raise exception 'OUT_OF_RANGE_TIMESTAMP'
      using detail = 'started_at: managers add loads to the running shift or a shift that ended in the last 5 hours';
  end if;

  -- Serialize with the queue RPCs and every start / undo of this area (positions, loads_started).
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('queue:' || v_m.area_id::text, 0));
  v_rewash := p_is_rewash;
  if p_queue_item_id is not null then
    -- Only an OPEN item of this washer's area; one message for missing, other tenant, done or cancelled
    -- (open items are visible to every role that may call this).
    select q.* into v_q from public.queue_items q
     where q.id = p_queue_item_id and q.plant_id = v_m.plant_id and q.area_id = v_m.area_id
       and q.status in ('queued', 'in_progress')
       for update;
    if v_q.id is null then
      raise exception 'VALIDATION_FAILED' using detail = 'queue_item_id: not an open queue item of this washer''s area';
    end if;
    if v_q.wash_group_id <> p_wash_group_id then
      raise exception 'VALIDATION_FAILED' using detail = 'wash_group_id: does not match the queue item';
    end if;
    v_rewash := v_q.is_rewash;   -- the queue item's rewash flag wins
  end if;

  insert into public.washer_cycles as w (org_id, plant_id, area_id, machine_id, wash_group_id, wash_formula_id,
                                         shift_instance_id, started_at, load_count, source, entered_by,
                                         client_id, is_rewash, queue_item_id)
  select v_m.org_id, v_m.plant_id, v_m.area_id, v_m.id, g.id, g.wash_formula_id,
         v_shift, p_started_at, 1, 'manual_correction', (select auth.uid()), p_client_id, v_rewash, v_q.id
    from public.wash_groups g
   where g.id = p_wash_group_id and g.plant_id = v_m.plant_id
  on conflict (client_id) do nothing
  returning w.id into v_cycle;
  if v_cycle is null then
    raise exception 'VALIDATION_FAILED' using detail = 'p_client_id: already used';   -- concurrent retry; the client refetches
  end if;

  -- L4: count the load on the open item exactly as start_washer_load does.
  if v_q.id is not null then
    update public.queue_items q
       set loads_started = q.loads_started + 1,
           status = case when q.status = 'queued' then 'in_progress'::app.queue_status else q.status end
     where q.id = v_q.id
    returning q.* into v_q;
    v_need := app.queue_loads_needed(v_q.wash_group_id, v_q.item_type_id, v_q.qty, v_q.unit);
    if v_need is not null and v_q.loads_started >= v_need then
      update public.queue_items q set status = 'done' where q.id = v_q.id;
    end if;
  end if;
  return app.washer_load_result_scoped(v_cycle, false);
end;
$$;
comment on function public.add_missed_washer_load(uuid, uuid, timestamptz, boolean, uuid, uuid) is
  'Washer correction RPC (owner/manager; owner 2026-12-25; no PIN: entered_by = the signed-in account, never returned): records a washer load that was never tapped (source manual_correction). p_started_at: from 30 days ago to now (+1 min) for the owner; for a manager it must fall in the washroom''s running shift or a shift that ended within app.correction_window() (5 h), else OUT_OF_RANGE_TIMESTAMP. Wash group: active, of the plant; formula, load factor snapshot, shift, production_date and customer as for start_washer_load. Optional p_queue_item_id: an OPEN queue item of the washer''s area with the same wash group (else VALIDATION_FAILED); the load counts on it like a tap (loads_started + 1, queued → in_progress, done when the taps cover it) and the cycle takes the item''s rewash flag. Without it the queue is untouched. Idempotent on p_client_id (the owner or the same account gets duplicate=true; anyone else VALIDATION_FAILED). Returns public.washer_load_result (no names; queue fields null for a non-owner unless the item is visible). Errors: NOT_AUTHORIZED, VALIDATION_FAILED, OUT_OF_RANGE_TIMESTAMP.';
revoke all on function public.add_missed_washer_load(uuid, uuid, timestamptz, boolean, uuid, uuid) from public, anon;
grant execute on function public.add_missed_washer_load(uuid, uuid, timestamptz, boolean, uuid, uuid) to authenticated, service_role;

-- ── void_washer_load ─────────────────────────────────────────────────────
create function public.void_washer_load(p_cycle_id uuid, p_reason text)
returns public.washer_load_result
language plpgsql security definer set search_path = '' as $$
declare
  v_w      public.washer_cycles;
  v_owner  boolean;
  v_reason text;
begin
  select w.* into v_w from public.washer_cycles w where w.id = p_cycle_id;
  if v_w.id is null or not app.has_role(v_w.plant_id, '{owner,manager}') then
    raise exception 'NOT_AUTHORIZED' using detail = 'void_washer_load requires owner or manager on the cycle''s plant';
  end if;
  v_owner := app.has_role(v_w.plant_id, '{owner}');
  -- Managers (M1 option A): any cycle of the running shift, or their own of a shift that ended within
  -- the window. Same error as a missing id, before the already-voided shortcut (no oracle).
  if not v_owner and coalesce(app.manager_cycle_fix_until(v_w) <= pg_catalog.now(), true) then
    raise exception 'NOT_AUTHORIZED' using detail = 'void_washer_load requires owner or manager on the cycle''s plant';
  end if;
  if v_w.voided_at is not null then
    return app.washer_load_result_scoped(v_w.id, true);   -- idempotent retry
  end if;
  if v_w.source::text not in ('manual', 'manual_correction') then
    raise exception 'VALIDATION_FAILED' using detail = 'cycle: only washer taps and added loads can be voided here';
  end if;
  if v_owner and v_w.started_at < pg_catalog.now() - interval '30 days' then
    raise exception 'OUT_OF_RANGE_TIMESTAMP' using detail = 'cycle: older than 30 days';
  end if;
  v_reason := app.clean_note(p_reason, 200, 'reason');
  if v_reason is null then
    raise exception 'VALIDATION_FAILED' using detail = 'reason: required (1–200 characters)';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('queue:' || v_w.area_id::text, 0));
  update public.washer_cycles w
     set voided_at = pg_catalog.now(), voided_by = (select auth.uid()), void_reason = v_reason
   where w.id = v_w.id and w.voided_at is null;
  if not found then
    return app.washer_load_result_scoped(v_w.id, true);   -- a concurrent void or undo won
  end if;
  -- L4: give the load back only while the queue item is still open; done / cancelled never change.
  if v_w.queue_item_id is not null then
    update public.queue_items q
       set loads_started = greatest(q.loads_started - 1, 0)
     where q.id = v_w.queue_item_id and q.plant_id = v_w.plant_id
       and q.status in ('queued', 'in_progress') and q.loads_started > 0;
  end if;
  return app.washer_load_result_scoped(v_w.id, false);
end;
$$;
comment on function public.void_washer_load(uuid, text) is
  'Washer correction RPC (owner/manager; owner 2026-12-25; no PIN: voided_by = the signed-in account, never returned): voids a washer tap or added load (source manual or manual_correction) with a reason (1–200 chars); voided loads leave every total, board, pace, loads-left count and alarm but stay in history (never deleted). Owner: any cycle started within 30 days (else OUT_OF_RANGE_TIMESTAMP). Manager (M1 option A): any cycle of the area''s running shift, or their OWN cycle (entered by their account) of a shift that ended within app.correction_window() (5 h); anything else is NOT_AUTHORIZED, the same as a missing id. A linked queue item that is still open (queued / in_progress) gets loads_started − 1 (never below 0; version bumps; status unchanged); done and cancelled items never change (L4). Already voided → returns it (duplicate=true, after the same checks). Re-enter with add_missed_washer_load. Returns public.washer_load_result (no names; queue fields null for a non-owner unless the item is visible). Errors: NOT_AUTHORIZED, VALIDATION_FAILED, OUT_OF_RANGE_TIMESTAMP.';
revoke all on function public.void_washer_load(uuid, text) from public, anon;
grant execute on function public.void_washer_load(uuid, text) to authenticated, service_role;

-- ── get_recent_washer_loads ──────────────────────────────────────────────
create function public.get_recent_washer_loads(p_plant_id uuid, p_machine_id uuid default null)
returns table (
  id                uuid,
  machine_id        uuid,
  machine_name      text,
  area_id           uuid,
  wash_group_id     uuid,
  wash_group_name   text,
  started_at        timestamptz,
  is_rewash         boolean,
  source            app.cycle_source,
  queue_item_id     uuid,
  shift_instance_id uuid,
  production_date   date,
  voided_at         timestamptz,
  void_reason       text,
  fixable_until     timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_owner boolean;
begin
  if p_plant_id is null or not app.has_role(p_plant_id, '{owner,manager}') then
    raise exception 'NOT_AUTHORIZED' using detail = 'get_recent_washer_loads requires owner or manager on the plant';
  end if;
  v_owner := app.has_role(p_plant_id, '{owner}');
  return query
    select w.id, w.machine_id, m.name, w.area_id, w.wash_group_id, g.name, w.started_at, w.is_rewash, w.source,
           w.queue_item_id, w.shift_instance_id, w.production_date, w.voided_at, w.void_reason,
           app.washer_cycle_fix_until(w, v_owner)
      from public.washer_cycles w
      left join public.machines m on m.id = w.machine_id and m.plant_id = w.plant_id
      left join public.wash_groups g on g.id = w.wash_group_id and g.plant_id = w.plant_id
     where w.plant_id = p_plant_id
       and (p_machine_id is null or w.machine_id = p_machine_id)
       and case when v_owner then w.started_at >= pg_catalog.now() - interval '30 days'
                -- cheap bound first (a shift is under a day, + the 5 h window), then the per-row rule
                else w.started_at >= pg_catalog.now() - interval '2 days'
                     and coalesce(app.manager_cycle_fix_until(w) > pg_catalog.now(), false) end
     order by w.started_at desc, w.id
     limit 500;
end;
$$;
create index if not exists washer_cycles_plant_started_idx on public.washer_cycles (plant_id, started_at desc);
comment on function public.get_recent_washer_loads(uuid, uuid) is
  'Washer correction list (owner/manager; owner 2026-12-25): the plant''s washer cycles the caller may correct, newest first (max 500), optionally one machine. Owner: started in the last 30 days. Manager (M1 option A): every cycle of the area''s running shift, plus their OWN cycles (entered by their account) of a shift that ended within app.correction_window() (5 h); other people''s previous-shift cycles are not listed. Voided ones included (voided_at, void_reason). fixable_until = until when void_washer_load accepts it for this caller (own → shift end + 5 h, others'' → shift end; owner → started + 30 days; null when voided or an import). source: manual (a tap), manual_correction (an added load), accuflow_*. No who-entered columns. Errors: NOT_AUTHORIZED (missing plant, other tenant, no owner/manager role, must_change_password; one code).';
revoke all on function public.get_recent_washer_loads(uuid, uuid) from public, anon;
grant execute on function public.get_recent_washer_loads(uuid, uuid) to authenticated, service_role;
