-- Owner decision 2026-12-25 (D): washer tap corrections by managers and the owner, with name + PIN
-- (CLAUDE.md: "Manager corrections use name + PIN"; carry-forward: corrections are void + re-enter,
-- washer_cycles has UPDATE revoked, so both happen inside definer RPCs). Until now only the 30-minute
-- undo_washer_load existed. No notifications.
--
-- * app.cycle_source gains 'manual_correction' (a load added after the fact).
-- * washer_cycles.voided_by_staff_id: the name + PIN person who voided (attribution only; never
--   selectable, stripped from audit images like every who-entered key). voided_by = the account.
-- * Who and when:
--     owner    any cycle started within the last 30 days (the p_occurred_at limit used elsewhere);
--     manager  cycles of the area's running shift, or of a shift that ended within the last
--              app.correction_window() (5 h, = app.finished_goods_fix_window()). An added load's
--              p_started_at must fall in such a shift. Off-shift cycles (no shift) are owner-only.
--   Leads, viewers and displays: NOT_AUTHORIZED. Out of a manager's window = NOT_AUTHORIZED, the same
--   error as a missing id or another tenant's cycle (no oracle), checked before any shortcut.
-- * public.add_missed_washer_load: inserts source 'manual_correction' (load_factor snapshot, shift and
--   production_date resolved as for start_washer_load). Never touches the queue.
-- * public.void_washer_load: voids a manual or manual_correction cycle with a reason. Never touches
--   the queue (undo_washer_load stays the 30-minute "undo the tap" that reopens a queue item).
-- * public.get_recent_washer_loads: the correction list (no names).
-- Voided cycles are already excluded from every reader (views washroom_by_shift and
-- daily_reconciliation, get_washroom_board, get_wash_group_pace, alert payloads, the washer-idle alarm,
-- standard_loads / rewash_loads); nothing filters on source = 'manual', so corrections count like taps.

alter type app.cycle_source add value if not exists 'manual_correction';

alter table public.washer_cycles add column voided_by_staff_id uuid;
alter table public.washer_cycles add constraint washer_cycles_voided_by_staff_fkey
  foreign key (voided_by_staff_id, plant_id) references public.entry_staff(id, plant_id);
alter table public.washer_cycles add constraint washer_cycles_void_staff_only_when_voided
  check (voided_by_staff_id is null or voided_at is not null);
create index washer_cycles_voided_by_staff_idx on public.washer_cycles (voided_by_staff_id, plant_id);
comment on column public.washer_cycles.voided_by_staff_id is
  'Owner 2026-12-25: the name + PIN person who voided the cycle through void_washer_load (attribution only; never selectable or returned).';
-- Column grants (20261104201022): authenticated reads listed columns only; voided_by_staff_id is not granted.

CREATE OR REPLACE FUNCTION app.audit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_before jsonb;
  v_after  jsonb;
  v_org    uuid;
  v_plant  uuid;
  v_action text := tg_table_name || '.' || lower(tg_op);
  v_device uuid;
begin
  -- Columns are read through jsonb so this one function works on tables without them.
  -- Security L1: pin_hash and the lockout counters are never written to audit_log.
  v_after := to_jsonb(new) - 'pin_hash' - 'failed_pin_attempts' - 'locked_until';
  if tg_op = 'UPDATE' then
    v_before := to_jsonb(old) - 'pin_hash' - 'failed_pin_attempts' - 'locked_until';
    if tg_table_name = 'entry_staff'
       and (to_jsonb(old) ->> 'pin_hash') is distinct from (to_jsonb(new) ->> 'pin_hash') then
      v_action := 'entry_staff.pin_set';
    elsif v_before = v_after then
      return null;  -- no-op update
    elsif tg_table_name = 'entry_staff' and (v_before - 'updated_at') = (v_after - 'updated_at') then
      return null;  -- D12: lockout-counter-only update
    end if;
    if tg_table_name in ('finished_goods_entries', 'washer_cycles')
       and v_before ->> 'voided_at' is null and v_after ->> 'voided_at' is not null then
      v_action := tg_table_name || '.void';
    end if;
  end if;

  -- Security review H1 (2026-11-04): push subscription keys and endpoints never reach audit_log
  -- (owners/managers read it). Keep only the push service host. On a rebind to another org, the
  -- previous org's ids are dropped from "before" so they are not shown to the new org.
  if tg_table_name = 'push_subscriptions' then
    v_after := (v_after - 'endpoint' - 'p256dh' - 'auth')
               || pg_catalog.jsonb_build_object('endpoint_host',
                    pg_catalog.substring(to_jsonb(new) ->> 'endpoint', '^https?://([^/:?#]+)'));
    if v_before is not null then
      v_before := (v_before - 'endpoint' - 'p256dh' - 'auth')
                  || pg_catalog.jsonb_build_object('endpoint_host',
                       pg_catalog.substring(to_jsonb(old) ->> 'endpoint', '^https?://([^/:?#]+)'));
      if v_before ->> 'org_id' is distinct from v_after ->> 'org_id' then
        v_before := v_before - 'org_id' - 'plant_id' - 'user_id' - 'user_agent';
      end if;
    end if;
  end if;

  -- Security review 2026-11-06 H1 (owner: no names anywhere): who entered / created / updated /
  -- voided a row never reaches the audit images (audit_log.actor_user_id stays: the audit's own actor).
  v_after := v_after - 'entered_by' - 'staff_id' - 'created_by' - 'voided_by' - 'updated_by' - 'updated_by_staff_id' - 'done_by' - 'voided_by_staff_id';
  if v_before is not null then
    v_before := v_before - 'entered_by' - 'staff_id' - 'created_by' - 'voided_by' - 'updated_by' - 'updated_by_staff_id' - 'done_by' - 'voided_by_staff_id';
  end if;

  if tg_table_name = 'organizations' then
    v_org := new.id;
  else
    v_org := (v_after ->> 'org_id')::uuid;
  end if;
  if tg_table_name = 'plants' then
    v_plant := new.id;
  else
    v_plant := (v_after ->> 'plant_id')::uuid;
  end if;

  -- devices exists from migration create_devices_and_pairing on (plpgsql resolves at call time).
  select d.id into v_device from public.devices d
   where d.user_id = (select auth.uid()) and d.revoked_at is null;

  insert into public.audit_log (org_id, plant_id, actor_user_id, actor_device_id, action, entity, entity_id, before, after)
  values (v_org, v_plant, (select auth.uid()), v_device, v_action, tg_table_name,
          (v_after ->> 'id')::uuid, v_before, v_after);
  return null;
end;
$function$;
comment on function app.audit() is
  '§4.5/H2 AFTER INSERT/UPDATE: writes audit_log with before/after (pin_hash and lockout counters stripped, lockout-only updates skipped; D12, security L1). push_subscriptions: endpoint, p256dh and auth are never written (only endpoint_host), and a cross-org rebind drops the previous org''s ids from before (security review H1, 2026-11-04). Who-entered keys (entered_by, staff_id, created_by, voided_by, voided_by_staff_id, updated_by, updated_by_staff_id, done_by) are stripped from before/after (security review 2026-11-06 H1). Voiding a finished_goods_entries or washer_cycles row is logged as <table>.void.';

-- ── Correction window ────────────────────────────────────────────────────
create function app.correction_window()
returns interval language sql immutable set search_path = '' as $$
  select app.finished_goods_fix_window();
$$;
comment on function app.correction_window() is
  'Owner 2026-12-25: how long after a shift ends a manager may still correct its washer loads (= app.finished_goods_fix_window(), 5 h, so finished goods and washer corrections stay aligned).';
revoke all on function app.correction_window() from public, anon, authenticated;

create function app.manager_fix_until(p_shift_instance_id uuid, p_area_id uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  -- When a manager can no longer correct rows of this shift instance: its end + the window, if it has
  -- started and is in that area. Null = never (no shift, skipped, not started, wrong area).
  select si.ends_at + app.correction_window()
    from public.shift_instances si
   where si.id = p_shift_instance_id and si.area_id = p_area_id and si.skipped_at is null
     and si.starts_at <= pg_catalog.now();
$$;
comment on function app.manager_fix_until(uuid, uuid) is
  'Owner 2026-12-25 (internal): end of the shift instance + app.correction_window() when it has started in that area (not skipped), else null. A manager may correct a washer cycle while now() < this.';
revoke all on function app.manager_fix_until(uuid, uuid) from public, anon, authenticated;

create function app.washer_cycle_fix_until(p_w public.washer_cycles, p_owner boolean)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select case
           when p_w.voided_at is not null or p_w.source::text not in ('manual', 'manual_correction') then null
           when p_owner then p_w.started_at + interval '30 days'
           else app.manager_fix_until(p_w.shift_instance_id, p_w.area_id)
         end;
$$;
comment on function app.washer_cycle_fix_until(public.washer_cycles, boolean) is
  'Owner 2026-12-25 (internal): until when the caller (owner: started_at + 30 days; manager: app.manager_fix_until) may void this cycle; null when voided or not a manual / manual_correction cycle.';
revoke all on function app.washer_cycle_fix_until(public.washer_cycles, boolean) from public, anon, authenticated;

-- ── add_missed_washer_load ───────────────────────────────────────────────
create function public.add_missed_washer_load(
  p_staff_session_id uuid,
  p_machine_id       uuid,
  p_wash_group_id    uuid,
  p_started_at       timestamptz,
  p_is_rewash        boolean,
  p_client_id        uuid)
returns public.washer_load_result
language plpgsql security definer set search_path = '' as $$
declare
  v_m        record;
  v_owner    boolean;
  v_existing record;
  v_shift    uuid;
  v_staff    uuid;
  v_cycle    uuid;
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
      return app.washer_load_result(v_existing.id, true);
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

  v_staff := app.use_staff_session(p_staff_session_id, v_m.plant_id);

  insert into public.washer_cycles as w (org_id, plant_id, area_id, machine_id, wash_group_id, wash_formula_id,
                                         shift_instance_id, started_at, load_count, source, entered_by, staff_id,
                                         client_id, is_rewash)
  select v_m.org_id, v_m.plant_id, v_m.area_id, v_m.id, g.id, g.wash_formula_id,
         v_shift, p_started_at, 1, 'manual_correction', (select auth.uid()), v_staff, p_client_id, p_is_rewash
    from public.wash_groups g
   where g.id = p_wash_group_id and g.plant_id = v_m.plant_id
  on conflict (client_id) do nothing
  returning w.id into v_cycle;
  if v_cycle is null then
    raise exception 'VALIDATION_FAILED' using detail = 'p_client_id: already used';   -- concurrent retry; the client refetches
  end if;
  return app.washer_load_result(v_cycle, false);
end;
$$;
comment on function public.add_missed_washer_load(uuid, uuid, uuid, timestamptz, boolean, uuid) is
  'Washer correction RPC (owner/manager + name + PIN; owner 2026-12-25): records a washer load that was never tapped (source manual_correction). p_started_at: from 30 days ago to now for the owner; for a manager it must fall in the washroom''s running shift or a shift that ended within app.correction_window() (5 h). Wash group: active, of the plant; formula, load factor snapshot, shift and production_date as for start_washer_load. Never touches the queue. Idempotent on p_client_id (owner or the same account gets duplicate=true). Returns public.washer_load_result (no names). Errors: NOT_AUTHORIZED, VALIDATION_FAILED, OUT_OF_RANGE_TIMESTAMP, STAFF_SESSION_REQUIRED.';
revoke all on function public.add_missed_washer_load(uuid, uuid, uuid, timestamptz, boolean, uuid) from public, anon;
grant execute on function public.add_missed_washer_load(uuid, uuid, uuid, timestamptz, boolean, uuid) to authenticated, service_role;

-- ── void_washer_load ─────────────────────────────────────────────────────
create function public.void_washer_load(p_staff_session_id uuid, p_cycle_id uuid, p_reason text)
returns public.washer_load_result
language plpgsql security definer set search_path = '' as $$
declare
  v_w      public.washer_cycles;
  v_owner  boolean;
  v_until  timestamptz;
  v_reason text;
  v_staff  uuid;
begin
  select w.* into v_w from public.washer_cycles w where w.id = p_cycle_id;
  if v_w.id is null or not app.has_role(v_w.plant_id, '{owner,manager}') then
    raise exception 'NOT_AUTHORIZED' using detail = 'void_washer_load requires owner or manager on the cycle''s plant';
  end if;
  v_owner := app.has_role(v_w.plant_id, '{owner}');
  -- Managers: the running shift or one that ended within the window. Same error as a missing id, and
  -- before the already-voided shortcut (no oracle, no read of another shift's row).
  if not v_owner and coalesce(app.manager_fix_until(v_w.shift_instance_id, v_w.area_id) <= pg_catalog.now(), true) then
    raise exception 'NOT_AUTHORIZED' using detail = 'void_washer_load: managers correct loads of the running shift or a shift that ended in the last 5 hours';
  end if;
  if v_w.voided_at is not null then
    return app.washer_load_result(v_w.id, true);   -- idempotent retry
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
  return app.washer_load_result(v_w.id, not found);
end;
$$;
comment on function public.void_washer_load(uuid, uuid, text) is
  'Washer correction RPC (owner/manager + name + PIN; owner 2026-12-25): voids a washer tap or added load (source manual or manual_correction) with a reason (1–200 chars); voided loads leave every total, board, pace and alarm but stay in history (never deleted). Owner: any cycle started within 30 days. Manager: cycles of the running shift or of a shift that ended within app.correction_window() (5 h); anything else is NOT_AUTHORIZED, the same as a missing id. Already voided → returns it (duplicate=true, after the same checks). Never touches the queue. Re-enter with add_missed_washer_load. Returns public.washer_load_result (no names). Errors: NOT_AUTHORIZED, VALIDATION_FAILED, OUT_OF_RANGE_TIMESTAMP, STAFF_SESSION_REQUIRED.';
revoke all on function public.void_washer_load(uuid, uuid, text) from public, anon;
grant execute on function public.void_washer_load(uuid, uuid, text) to authenticated, service_role;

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
                else coalesce(app.manager_fix_until(w.shift_instance_id, w.area_id) > pg_catalog.now(), false) end
     order by w.started_at desc, w.id
     limit 500;
end;
$$;
comment on function public.get_recent_washer_loads(uuid, uuid) is
  'Washer correction list (owner/manager; owner 2026-12-25): the plant''s washer cycles the caller may correct, newest first (max 500), optionally one machine: owner = started in the last 30 days; manager = cycles of the running shift or a shift that ended within app.correction_window() (5 h). Voided ones included. Columns: id, machine_id, machine_name, area_id, wash_group_id, wash_group_name, started_at, is_rewash, source, shift_instance_id, production_date, voided_at, void_reason, fixable_until (until when void_washer_load accepts it; null when voided or an import). No who-entered columns. Errors: NOT_AUTHORIZED (missing plant, other tenant, no owner/manager role, must_change_password; one code).';
revoke all on function public.get_recent_washer_loads(uuid, uuid) from public, anon;
grant execute on function public.get_recent_washer_loads(uuid, uuid) to authenticated, service_role;
