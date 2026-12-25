-- Owner answers 2026-12-25 to the two held review items (M1, L4).
--
-- M1 (option A): a manager corrects
--   (a) any cycle of the area's RUNNING shift (whoever tapped it), and
--   (b) from a shift that ended within app.correction_window() (5 h), ONLY the cycles they entered
--       themselves (washer_cycles.entered_by = the signed-in account: their own taps or added loads).
--   Someone else's previous-shift cycle (another manager's, the station tablet's) is the owner's to fix:
--   absent from get_recent_washer_loads and NOT_AUTHORIZED on void_washer_load (same error as a missing
--   id, before the already-voided shortcut). add_missed_washer_load into the ended shift stays allowed
--   for managers (the new row is their own). The owner is unchanged (30 days).
--   app.manager_cycle_fix_until(w): own cycle → shift end + 5 h; anyone else's → the shift end.
--
-- L4: corrections update the queue only while the linked queue item is still OPEN (queued /
--   in_progress); done and cancelled items are never changed.
--   * void_washer_load on a cycle linked to an open item: loads_started − 1 (never below 0; the version
--     bumps through app.bump_queue_version). The status is left as it is.
--   * add_missed_washer_load gains p_queue_item_id (default null). When given, the item must be an open
--     item of the washer's area (else VALIDATION_FAILED, one message for missing / other tenant / done /
--     cancelled; open items are visible to every role that may call this) and of the same wash group;
--     the cycle takes the item's rewash flag. loads_started + 1, queued → in_progress, and done once the
--     taps cover the item (app.queue_loads_needed), exactly as start_washer_load.
--   The signature change drops the 6-argument add_missed_washer_load.
-- Results stay app.washer_load_result_scoped (queue fields hidden from non-owners unless visible).

-- ── M1 ──────────────────────────────────────────────────────────────────
create function app.manager_cycle_fix_until(p_w public.washer_cycles)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select case when p_w.entered_by is not distinct from (select auth.uid()) and p_w.entered_by is not null
              then si.ends_at + app.correction_window()
              else si.ends_at end
    from public.shift_instances si
   where si.id = p_w.shift_instance_id and si.area_id = p_w.area_id and si.skipped_at is null
     and si.starts_at <= pg_catalog.now();
$$;
comment on function app.manager_cycle_fix_until(public.washer_cycles) is
  'Owner 2026-12-25, M1 option A (internal): until when the calling manager may correct this cycle: their own cycle (entered_by = caller) → shift end + app.correction_window() (5 h); anyone else''s → the shift end (running shift only). Null = never (off-shift, skipped, not started, wrong area).';
revoke all on function app.manager_cycle_fix_until(public.washer_cycles) from public, anon, authenticated;

create or replace function app.washer_cycle_fix_until(p_w public.washer_cycles, p_owner boolean)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select case
           when p_w.voided_at is not null or p_w.source::text not in ('manual', 'manual_correction') then null
           when p_owner then p_w.started_at + interval '30 days'
           else app.manager_cycle_fix_until(p_w)
         end;
$$;
comment on function app.washer_cycle_fix_until(public.washer_cycles, boolean) is
  'Owner 2026-12-25 (internal): until when the caller may void this cycle (owner: started_at + 30 days; manager: app.manager_cycle_fix_until, M1 option A); null when voided or not a manual / manual_correction cycle.';

create or replace function public.get_recent_washer_loads(p_plant_id uuid, p_machine_id uuid default null)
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
           w.shift_instance_id, w.production_date, w.voided_at, w.void_reason,
           app.washer_cycle_fix_until(w, v_owner)
      from public.washer_cycles w
      left join public.machines m on m.id = w.machine_id and m.plant_id = w.plant_id
      left join public.wash_groups g on g.id = w.wash_group_id and g.plant_id = w.plant_id
     where w.plant_id = p_plant_id
       and (p_machine_id is null or w.machine_id = p_machine_id)
       and case when v_owner then w.started_at >= pg_catalog.now() - interval '30 days'
                else coalesce(app.manager_cycle_fix_until(w) > pg_catalog.now(), false) end
     order by w.started_at desc, w.id
     limit 500;
end;
$$;
comment on function public.get_recent_washer_loads(uuid, uuid) is
  'Washer correction list (owner/manager; owner 2026-12-25): the plant''s washer cycles the caller may correct, newest first (max 500), optionally one machine. Owner: started in the last 30 days. Manager (M1 option A): every cycle of the area''s running shift, plus their OWN cycles (entered by their account) of a shift that ended within app.correction_window() (5 h); other people''s previous-shift cycles are not listed. Voided ones included. Columns: id, machine_id, machine_name, area_id, wash_group_id, wash_group_name, started_at, is_rewash, source, shift_instance_id, production_date, voided_at, void_reason, fixable_until (until when void_washer_load accepts it for this caller: own → shift end + 5 h, others'' → shift end; owner → started + 30 days; null when voided or an import). No who-entered columns. Errors: NOT_AUTHORIZED (missing plant, other tenant, no owner/manager role, must_change_password; one code).';

-- ── void_washer_load: M1 rule + L4 queue give-back ───────────────────────
create or replace function public.void_washer_load(p_staff_session_id uuid, p_cycle_id uuid, p_reason text)
returns public.washer_load_result
language plpgsql security definer set search_path = '' as $$
declare
  v_w      public.washer_cycles;
  v_owner  boolean;
  v_reason text;
  v_staff  uuid;
begin
  select w.* into v_w from public.washer_cycles w where w.id = p_cycle_id;
  if v_w.id is null or not app.has_role(v_w.plant_id, '{owner,manager}') then
    raise exception 'NOT_AUTHORIZED' using detail = 'void_washer_load requires owner or manager on the cycle''s plant';
  end if;
  v_owner := app.has_role(v_w.plant_id, '{owner}');
  -- Managers (M1 option A): any cycle of the running shift, or their own of a shift that ended within
  -- the window. Same error as a missing id, before the already-voided shortcut (no oracle).
  if not v_owner and coalesce(app.manager_cycle_fix_until(v_w) <= pg_catalog.now(), true) then
    raise exception 'NOT_AUTHORIZED'
      using detail = 'void_washer_load: managers correct loads of the running shift, or their own loads of a shift that ended in the last 5 hours';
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

  v_staff := app.use_staff_session(p_staff_session_id, v_w.plant_id);

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('queue:' || v_w.area_id::text, 0));
  update public.washer_cycles w
     set voided_at = pg_catalog.now(), voided_by = (select auth.uid()), void_reason = v_reason, voided_by_staff_id = v_staff
   where w.id = v_w.id and w.voided_at is null;
  if not found then
    return app.washer_load_result_scoped(v_w.id, true);   -- a concurrent void won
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
comment on function public.void_washer_load(uuid, uuid, text) is
  'Washer correction RPC (owner/manager + name + PIN; owner 2026-12-25): voids a washer tap or added load (source manual or manual_correction) with a reason (1–200 chars); voided loads leave every total, board, pace and alarm but stay in history (never deleted). Owner: any cycle started within 30 days. Manager (M1 option A): any cycle of the area''s running shift, or their OWN cycle of a shift that ended within app.correction_window() (5 h); anything else is NOT_AUTHORIZED, the same as a missing id. If the cycle is linked to a queue item that is still open (queued / in_progress), that item''s loads_started goes down by 1 (never below 0; version bumps; status unchanged); done and cancelled items never change (L4). Already voided → returns it (duplicate=true, after the same checks). Re-enter with add_missed_washer_load. Returns public.washer_load_result (no names; for a non-owner the linked queue fields are null unless the item is visible to them). Errors: NOT_AUTHORIZED, VALIDATION_FAILED, OUT_OF_RANGE_TIMESTAMP, STAFF_SESSION_REQUIRED.';

-- ── add_missed_washer_load: optional open queue item (L4) ────────────────
drop function public.add_missed_washer_load(uuid, uuid, uuid, timestamptz, boolean, uuid);

create function public.add_missed_washer_load(
  p_staff_session_id uuid,
  p_machine_id       uuid,
  p_wash_group_id    uuid,
  p_started_at       timestamptz,
  p_is_rewash        boolean,
  p_client_id        uuid,
  p_queue_item_id    uuid default null)
returns public.washer_load_result
language plpgsql security definer set search_path = '' as $$
declare
  v_m        record;
  v_owner    boolean;
  v_existing record;
  v_q        public.queue_items;
  v_rewash   boolean;
  v_shift    uuid;
  v_staff    uuid;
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

  -- Serialize with the queue RPCs of this area (positions, loads_started).
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('queue:' || v_m.area_id::text, 0));
  v_rewash := p_is_rewash;
  if p_queue_item_id is not null then
    -- Only an OPEN item of this washer's area; one message for missing, other tenant, done or cancelled.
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

  v_staff := app.use_staff_session(p_staff_session_id, v_m.plant_id);

  insert into public.washer_cycles as w (org_id, plant_id, area_id, machine_id, wash_group_id, wash_formula_id,
                                         shift_instance_id, started_at, load_count, source, entered_by, staff_id,
                                         client_id, is_rewash, queue_item_id)
  select v_m.org_id, v_m.plant_id, v_m.area_id, v_m.id, g.id, g.wash_formula_id,
         v_shift, p_started_at, 1, 'manual_correction', (select auth.uid()), v_staff, p_client_id, v_rewash, v_q.id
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
comment on function public.add_missed_washer_load(uuid, uuid, uuid, timestamptz, boolean, uuid, uuid) is
  'Washer correction RPC (owner/manager + name + PIN; owner 2026-12-25): records a washer load that was never tapped (source manual_correction). p_started_at: from 30 days ago to now for the owner; for a manager it must fall in the washroom''s running shift or a shift that ended within app.correction_window() (5 h). Wash group: active, of the plant; formula, load factor snapshot, shift and production_date as for start_washer_load. Optional p_queue_item_id (L4): an OPEN queue item of the washer''s area with the same wash group (else VALIDATION_FAILED); the load counts on it like a tap (loads_started + 1, queued → in_progress, done when the taps cover it) and the cycle takes the item''s rewash flag. Without it the queue is untouched. Idempotent on p_client_id (owner or the same account gets duplicate=true). Returns public.washer_load_result (no names; queue fields null for a non-owner unless the item is visible). Errors: NOT_AUTHORIZED, VALIDATION_FAILED, OUT_OF_RANGE_TIMESTAMP, STAFF_SESSION_REQUIRED.';
revoke all on function public.add_missed_washer_load(uuid, uuid, uuid, timestamptz, boolean, uuid, uuid) from public, anon;
grant execute on function public.add_missed_washer_load(uuid, uuid, uuid, timestamptz, boolean, uuid, uuid) to authenticated, service_role;
