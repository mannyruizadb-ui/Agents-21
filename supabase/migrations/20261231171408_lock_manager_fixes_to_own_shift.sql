-- Owner decisions 2026-12-26 (research/owner-answers.md § 2026-12-26): one rule for every manager FIX of
-- finished goods and washer loads.
--   Finished goods: "They should only be able to fix their own shift, not touch anybody else's" and
--   "Lock it at shift end". Washer loads: "Lock washers too".
-- A MANAGER may fix (void; for washers also add a missed load) only entries of a shift instance that is
-- RUNNING NOW in that area (not skipped, starts_at ≤ now() < ends_at) AND whose shift the manager is
-- assigned to in public.manager_shift_assignments (active, through an active manager membership of that
-- plant or org-wide). Anything else (another shift, a shift that ended even a minute ago, an off-shift
-- entry with no shift instance) is the owner's. Owner windows are unchanged (finished goods: void any
-- entry; washer loads: 30 days).
--
-- * app.caller_assigned_to_shift(shift, plant): new internal helper (the assignment test).
-- * app.manager_fix_until(shift_instance, area): replaced. Was "instance started + 5 h after its end"
--   (M1 option A, 20261225193051); now the running instance's ends_at when the caller is assigned to its
--   shift, else null (not fixable).
-- * app.manager_cycle_fix_until(washer_cycles): replaced. Drops option A's "own loads of a shift that
--   ended ≤ 5 h ago" and "any cycle of the running shift, whoever is assigned"; now
--   app.manager_fix_until(cycle's shift instance, cycle's area). Callers unchanged in shape:
--   void_washer_load (its body already refuses null / past values with NOT_AUTHORIZED, before the
--   already-voided answer), get_recent_washer_loads (list + fixable_until) and app.washer_cycle_fix_until.
-- * app.correction_window(): dropped (its only callers were the two helpers above).
-- * add_missed_washer_load: main's body (pg_get_functiondef) with the manager window check now raising
--   NOT_AUTHORIZED (was OUT_OF_RANGE_TIMESTAMP "running shift or ended within 5 h").
-- * get_recent_washer_loads: main's body with only an inline comment changed (2-day bound kept).
-- * void_finished_goods: a manager voids only entries whose shift instance passes app.manager_fix_until
--   (drops the "next shift" and current off-shift-gap cases of app.fg_manager_window_ok). One narrow
--   exception keeps PRD E1's Undo working: the account that entered the row may void it with reason
--   'undo' within 2 minutes of the server saving it (the client's Undo lasts 10–60 s, a11y_prefs). That
--   is undoing an entry, not fixing a shift (same reasoning as record_finished_goods' entry window,
--   which is unchanged: managers still ENTER into the current or next shift, PRD A8). NOT_AUTHORIZED is
--   still checked before the already-voided answer (no oracle).
-- * app.fg_manager_window_ok: unchanged; now used by record_finished_goods only (comment updated).
-- * public.get_my_fix_shifts(p_area_id): new read for the fix screens: the running shift instance(s) of
--   the area the caller may fix (manager: assigned; owner: every running one). No names.
-- Error codes: NOT_AUTHORIZED, VALIDATION_FAILED, OUT_OF_RANGE_TIMESTAMP (PRD §5.1); no new codes.

-- ── Assignment test ──────────────────────────────────────────────────────
create function app.caller_assigned_to_shift(p_shift_id uuid, p_plant_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.manager_shift_assignments a
      join public.memberships m on m.id = a.membership_id
     where a.shift_id = p_shift_id and a.plant_id = p_plant_id and a.active
       and m.user_id = (select auth.uid()) and m.role = 'manager' and m.revoked_at is null
       and m.org_id = a.org_id and (m.plant_id is null or m.plant_id = a.plant_id));
$$;
comment on function app.caller_assigned_to_shift(uuid, uuid) is
  'Owner 2026-12-26 (internal): true when the signed-in account is assigned to this shift in public.manager_shift_assignments (active row, through an active manager membership of the plant or org-wide). Schedule data only; never reported per person.';
revoke all on function app.caller_assigned_to_shift(uuid, uuid) from public, anon, authenticated;

-- ── Manager fix window: the running shift the manager is assigned to ─────
create or replace function app.manager_fix_until(p_shift_instance_id uuid, p_area_id uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  -- The instance's end, when it is running now in that area and the caller is assigned to its shift.
  -- Null = not fixable by this manager (no shift, skipped, not started, ended, wrong area, not theirs).
  select si.ends_at
    from public.shift_instances si
   where si.id = p_shift_instance_id and si.area_id = p_area_id and si.skipped_at is null
     and si.starts_at <= pg_catalog.now() and si.ends_at > pg_catalog.now()
     and app.caller_assigned_to_shift(si.shift_id, si.plant_id);
$$;
comment on function app.manager_fix_until(uuid, uuid) is
  'Owner 2026-12-26 (internal): until when the calling manager may fix entries of this shift instance: its ends_at when it is running now in that area (not skipped, starts_at ≤ now() < ends_at) and the caller is assigned to its shift (app.caller_assigned_to_shift); else null. Used for washer-load corrections and finished-goods voids. Replaces the 2026-12-25 "+ 5 h" window.';

create or replace function app.manager_cycle_fix_until(p_w public.washer_cycles)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select app.manager_fix_until(p_w.shift_instance_id, p_w.area_id);
$$;
comment on function app.manager_cycle_fix_until(public.washer_cycles) is
  'Owner 2026-12-26 "Lock washers too" (internal): until when the calling manager may correct this cycle = app.manager_fix_until(its shift instance, its area): the running shift they are assigned to, whoever tapped the load; null otherwise (off-shift, ended, another shift).';

drop function app.correction_window();

comment on function app.washer_cycle_fix_until(public.washer_cycles, boolean) is
  'Internal: until when the caller may void this cycle (owner: started_at + 30 days; manager: app.manager_cycle_fix_until = the end of the running shift they are assigned to); null when voided or not a manual / manual_correction cycle.';

-- ── add_missed_washer_load (main's body; manager window → NOT_AUTHORIZED) ─
CREATE OR REPLACE FUNCTION public.add_missed_washer_load(p_machine_id uuid, p_wash_group_id uuid, p_started_at timestamp with time zone, p_is_rewash boolean, p_client_id uuid, p_queue_item_id uuid DEFAULT NULL::uuid)
 RETURNS washer_load_result
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  -- Owner 2026-12-26 ("Lock washers too"): a manager adds loads only into a shift instance of this area
  -- that is running now and whose shift they are assigned to (app.manager_fix_until); anything else,
  -- including a shift that ended a minute ago, is the owner's.
  if not v_owner and coalesce(app.manager_fix_until(v_shift, v_m.area_id) <= v_now, true) then
    raise exception 'NOT_AUTHORIZED'
      using detail = 'add_missed_washer_load: managers add loads only to the running shift they are assigned to; anything else is owner-only';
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
$function$
;
comment on function public.add_missed_washer_load(uuid, uuid, timestamptz, boolean, uuid, uuid) is
  'Washer correction RPC (owner/manager; owner 2026-12-25; no PIN: entered_by = the signed-in account, never returned): records a washer load that was never tapped (source manual_correction). p_started_at: from 30 days ago to now (+1 min), else OUT_OF_RANGE_TIMESTAMP. Owner 2026-12-26 ("Lock washers too"): for a MANAGER p_started_at must fall in a washroom shift instance that is running now and whose shift they are assigned to (app.manager_fix_until), else NOT_AUTHORIZED; the owner keeps the 30 days. Wash group: active, of the plant; formula, load factor snapshot, shift, production_date and customer as for start_washer_load. Optional p_queue_item_id: an OPEN queue item of the washer''s area with the same wash group (else VALIDATION_FAILED); the load counts on it like a tap (loads_started + 1, queued → in_progress, done when the taps cover it) and the cycle takes the item''s rewash flag. Without it the queue is untouched. Idempotent on p_client_id (the owner or the same account gets duplicate=true; anyone else VALIDATION_FAILED). Returns public.washer_load_result (no names; queue fields null for a non-owner unless the item is visible). Errors: NOT_AUTHORIZED, VALIDATION_FAILED, OUT_OF_RANGE_TIMESTAMP.';

comment on function public.void_washer_load(uuid, text) is
  'Washer correction RPC (owner/manager; owner 2026-12-25; no PIN: voided_by = the signed-in account, never returned): voids a washer tap or added load (source manual or manual_correction) with a reason (1–200 chars); voided loads leave every total, board, pace, loads-left count and alarm but stay in history (never deleted). Owner: any cycle started within 30 days (else OUT_OF_RANGE_TIMESTAMP). Manager (owner 2026-12-26, "Lock washers too"): only cycles of a shift instance that is running now and whose shift they are assigned to (app.manager_cycle_fix_until), whoever tapped them; anything else (another shift, a shift that has ended, off-shift) is NOT_AUTHORIZED, the same as a missing id, checked before the already-voided answer. A linked queue item that is still open (queued / in_progress) gets loads_started − 1 (never below 0; version bumps; status unchanged); done and cancelled items never change (L4). Already voided → returns it (duplicate=true, after the same checks). Re-enter with add_missed_washer_load. Returns public.washer_load_result (no names; queue fields null for a non-owner unless the item is visible). Errors: NOT_AUTHORIZED, VALIDATION_FAILED, OUT_OF_RANGE_TIMESTAMP.';

-- ── get_recent_washer_loads (main's body; inline comment only) ───────────
CREATE OR REPLACE FUNCTION public.get_recent_washer_loads(p_plant_id uuid, p_machine_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, machine_id uuid, machine_name text, area_id uuid, wash_group_id uuid, wash_group_name text, started_at timestamp with time zone, is_rewash boolean, source app.cycle_source, queue_item_id uuid, shift_instance_id uuid, production_date date, voided_at timestamp with time zone, void_reason text, fixable_until timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
                -- cheap bound first (a running shift started under a day ago), then the per-row rule
                else w.started_at >= pg_catalog.now() - interval '2 days'
                     and coalesce(app.manager_cycle_fix_until(w) > pg_catalog.now(), false) end
     order by w.started_at desc, w.id
     limit 500;
end;
$function$
;
comment on function public.get_recent_washer_loads(uuid, uuid) is
  'Washer correction list (owner/manager; owner 2026-12-25): the plant''s washer cycles the caller may correct, newest first (max 500), optionally one machine. Owner: started in the last 30 days. Manager (owner 2026-12-26, "Lock washers too"): only cycles of a shift instance running now whose shift they are assigned to (app.manager_cycle_fix_until), whoever tapped them; nothing from an ended shift. Voided ones included (voided_at, void_reason). fixable_until = until when void_washer_load accepts it for this caller (manager → the running shift''s end; owner → started + 30 days; null when voided or an import). source: manual (a tap), manual_correction (an added load), accuflow_*. No who-entered columns. Errors: NOT_AUTHORIZED (missing plant, other tenant, no owner/manager role, must_change_password; one code).';

-- ── void_finished_goods ─────────────────────────────────────────────────
create or replace function public.void_finished_goods(p_id uuid, p_reason text)
returns public.finished_goods_result language plpgsql volatile security definer set search_path = '' as $$
declare
  v_f      record;
  v_reason text;
begin
  select f.id, f.plant_id, f.area_id, f.shift_instance_id, f.entered_by, f.created_at, f.voided_at into v_f
    from public.finished_goods_entries f where f.id = p_id;
  if v_f.id is null or not app.has_role(v_f.plant_id, '{owner,manager}') then
    raise exception 'NOT_AUTHORIZED' using detail = 'void_finished_goods requires owner or manager on the entry''s plant';
  end if;
  -- Owner 2026-12-26: a manager voids only entries of the area's running shift that they are assigned
  -- to; locked at shift end. Exception: undoing their own entry (reason 'undo') within 2 minutes of it
  -- being saved (PRD E1 Undo). Before the already-voided answer: no oracle on other rows.
  if not app.has_role(v_f.plant_id, '{owner}')
     and app.manager_fix_until(v_f.shift_instance_id, v_f.area_id) is null
     and not (p_reason = 'undo' and v_f.entered_by = (select auth.uid())
              and v_f.created_at >= pg_catalog.now() - interval '2 minutes') then
    raise exception 'NOT_AUTHORIZED' using detail = 'void_finished_goods: managers fix only entries of the running shift they are assigned to; anything else is owner-only';
  end if;
  if v_f.voided_at is not null then
    return app.finished_goods_result(v_f.id, true);
  end if;
  v_reason := app.clean_note(p_reason, 200, 'reason');
  if v_reason is null then
    raise exception 'VALIDATION_FAILED' using detail = 'reason: required (1–200 characters)';
  end if;
  update public.finished_goods_entries f
     set voided_at = pg_catalog.now(), voided_by = (select auth.uid()), void_reason = v_reason
   where f.id = v_f.id and f.voided_at is null;
  return app.finished_goods_result(v_f.id, not found);
end;
$$;
comment on function public.void_finished_goods(uuid, text) is
  'E4 RPC (owner/manager): voids a finished-goods entry with a reason (1–200 chars); voided entries leave every total but stay visible (never deleted). Audited as finished_goods_entries.void. Owner: any entry. Manager (owner 2026-12-26: "only fix their own shift", "Lock it at shift end"): only entries whose shift instance is running now in that area and whose shift they are assigned to (app.manager_fix_until); next-shift, ended-shift and off-shift entries are owner-only. Exception (PRD E1 Undo): the account that entered a row may void it with p_reason ''undo'' within 2 minutes of it being saved. Otherwise NOT_AUTHORIZED, checked before the already-voided answer. Already voided → returns it (duplicate=true). A replacement is a new record_finished_goods call. Errors: NOT_AUTHORIZED, VALIDATION_FAILED.';

comment on function app.fg_manager_window_ok(uuid, uuid, timestamptz) is
  'Audit 2026-11-10 (owner rule 2026-11-05), ENTRY only (record_finished_goods; voids use app.manager_fix_until since 2026-12-26): true when a finished-goods entry with this area / shift instance / occurred_at is in the manager entry window: its shift instance is the area''s current one or the next one (app.clock_entry_shift own / next at now()); an off-shift entry (null shift) only while the area is off-shift now and occurred_at ≥ the end of the area''s last non-skipped instance (no lower bound when the area never had one). Internal.';

-- ── get_my_fix_shifts ───────────────────────────────────────────────────
create function public.get_my_fix_shifts(p_area_id uuid)
returns table (id uuid, shift_id uuid, starts_at timestamptz, ends_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_area  record;
  v_owner boolean;
begin
  select a.id, a.plant_id into v_area from public.areas a where a.id = p_area_id;
  if v_area.id is null or not app.has_role(v_area.plant_id, '{owner,manager}') then
    raise exception 'NOT_AUTHORIZED' using detail = 'get_my_fix_shifts requires owner or manager on the area''s plant';
  end if;
  v_owner := app.has_role(v_area.plant_id, '{owner}');
  return query
    select si.id, si.shift_id, si.starts_at, si.ends_at
      from public.shift_instances si
     where si.area_id = v_area.id and si.plant_id = v_area.plant_id and si.skipped_at is null
       and si.starts_at <= pg_catalog.now() and si.ends_at > pg_catalog.now()
       and (v_owner or app.caller_assigned_to_shift(si.shift_id, si.plant_id))
     order by si.starts_at desc, si.id;
end;
$$;
comment on function public.get_my_fix_shifts(uuid) is
  'Fix screens (owner/manager; owner 2026-12-26): the shift instance(s) of this area running now (not skipped, starts_at ≤ now() < ends_at) that the caller may fix: a manager only those whose shift they are assigned to (manager_shift_assignments), the owner every running one (the owner can also fix older entries: 30 days for washer loads, any finished-goods entry). Empty = this manager can fix nothing in the area now (not on their shift, or between shifts): send them to the owner. A manager may add a missed washer load at a time in [starts_at, now] and fix entries of these instances until ends_at. No names. Errors: NOT_AUTHORIZED (missing area, other tenant, no owner/manager role, must_change_password; one code).';
revoke all on function public.get_my_fix_shifts(uuid) from public, anon;
grant execute on function public.get_my_fix_shifts(uuid) to authenticated, service_role;
