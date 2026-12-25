-- Security review 2026-12-25 of A–F (PASS WITH NOTES): L1, L2, L3 and a tidy-up.
-- (M1, whether managers may see / void other people's previous-shift cycles, and L4, whether
-- corrections adjust queue loads_started, wait on the owner and are NOT changed here.)
--
-- L1 set_user_language: the target must be FULLY in the caller's scope, as manage-users
--    canManageTarget: every membership of the target, revoked ones included, is in the plant's org and
--    either plant-scoped to this plant or org-wide, and an org-wide one only counts for a caller who is
--    an org-wide owner of that org. So a plant-scoped owner (or staff admin) cannot change the language
--    of someone who also belongs to another plant or org, or of an org-wide owner.
-- L2 app.washer_load_result returns the linked queue item's status, version and loads. The correction
--    and undo paths (void_washer_load, the add_missed_washer_load replay, undo_washer_load) now use
--    app.washer_load_result_scoped: for non-owners those queue fields are null unless the item is one
--    they can see (app.queue_item_visible_to_non_owner). start_washer_load is unchanged (its item is the
--    one just tapped).
-- L3 import_batches.source shares app.cycle_source, so it accepted 'manual' and 'manual_correction'.
--    No code writes import batches other than Accu-Flow (no rows use 'manual'); limit it to the two
--    Accu-Flow sources.
-- Tidy: void_washer_load had an unused variable (v_until).

-- ── L1 ──────────────────────────────────────────────────────────────────
create or replace function public.set_user_language(p_plant_id uuid, p_user_id uuid, p_language text)
returns table (user_id uuid, language text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_plant     record;
  v_org_owner boolean;
  v_before    text;
  v_lang      text;
begin
  select p.id, p.org_id, p.enabled_languages into v_plant from public.plants p where p.id = p_plant_id;
  if v_plant.id is null or not app.can_manage_staff(v_plant.id) then
    raise exception 'NOT_AUTHORIZED' using detail = 'set_user_language requires the owner or a staff admin of the plant, and a person of that plant';
  end if;
  v_org_owner := app.has_org_role(v_plant.org_id, '{owner}');
  if p_user_id is null
     -- an ACTIVE non-display membership that applies to the plant
     or not exists (select 1 from public.memberships m
                     where m.user_id = p_user_id and m.revoked_at is null and m.role <> 'display'
                       and m.org_id = v_plant.org_id and (m.plant_id is null or m.plant_id = v_plant.id))
     -- every membership (revoked included) inside the caller's scope (security review L1)
     or exists (select 1 from public.memberships m
                 where m.user_id = p_user_id
                   and not (m.org_id = v_plant.org_id
                            and (coalesce(m.plant_id = v_plant.id, false) or (m.plant_id is null and v_org_owner))))   -- null-safe
     or exists (select 1 from public.memberships m where m.user_id = p_user_id and m.role = 'display')
     -- a staff admin who is not an owner of the plant never changes an owner's language
     or (not app.has_role(v_plant.id, '{owner}')
         and exists (select 1 from public.memberships m where m.user_id = p_user_id and m.role = 'owner')) then
    raise exception 'NOT_AUTHORIZED' using detail = 'set_user_language requires the owner or a staff admin of the plant, and a person of that plant';
  end if;
  v_lang := pg_catalog.lower(pg_catalog.btrim(p_language));
  if v_lang is null
     or not exists (select 1 from public.languages l where l.code = v_lang)
     or not (v_lang = any (v_plant.enabled_languages)) then
    raise exception 'VALIDATION_FAILED' using detail = 'language: not a language enabled for this plant';
  end if;

  select pr.language into v_before from public.profiles pr where pr.user_id = p_user_id for update;
  insert into public.profiles as pr (user_id, language) values (p_user_id, v_lang)
  on conflict on constraint profiles_pkey do update set language = excluded.language;
  if v_before is distinct from v_lang then
    insert into public.audit_log (org_id, plant_id, actor_user_id, action, entity, entity_id, before, after)
    values (v_plant.org_id, v_plant.id, (select auth.uid()), 'profiles.language_set', 'profiles', p_user_id,
            case when v_before is null then null else pg_catalog.jsonb_build_object('language', v_before) end,
            pg_catalog.jsonb_build_object('language', v_lang));
  end if;
  return query select p_user_id, v_lang;
end;
$$;
comment on function public.set_user_language(uuid, uuid, text) is
  'People RPC (owner, or a manager with can_manage_staff; owner 2026-12-25): sets the app language of a person of the plant. The person needs an active non-display membership there, and EVERY membership of theirs (revoked ones included) must be in the caller''s scope: this plant, or org-wide in its org only for an org-wide owner caller (as manage-users canManageTarget; security review L1). A non-owner admin cannot change an owner''s. p_language must be enabled for the plant. Creates the profile row if missing; audited as profiles.language_set (language only). Returns user_id, language. Errors: NOT_AUTHORIZED (missing plant or person, other tenant, not an admin, out of scope; one code), VALIDATION_FAILED.';

-- ── L2 ──────────────────────────────────────────────────────────────────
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
  'Security review 2026-12-25 L2 (internal): app.washer_load_result, with the linked queue item''s queue_status, queue_version, loads_started and loads_needed null for a non-owner unless the item is visible to them (app.queue_item_visible_to_non_owner). Used by the correction and undo RPCs.';
revoke all on function app.washer_load_result_scoped(uuid, boolean) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.undo_washer_load(p_cycle_id uuid, p_reason text DEFAULT NULL::text)
 RETURNS public.washer_load_result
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
  if v_w.created_at < pg_catalog.now() - interval '30 minutes' then
    raise exception 'OUT_OF_RANGE_TIMESTAMP' using detail = 'undo is allowed within 30 minutes of the tap being recorded';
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
  'F1 RPC (owner/manager/lead): undoes a manual washer tap within 30 minutes of when it was recorded (created_at; an offline tap''s started_at can be earlier). VOIDS the cycle (voided_at/by, void_reason = p_reason or ''undo''; excluded from every report; never deleted) and gives the load back to its queue item (loads_started−1; reopens done → in_progress, or in_progress → queued, only if this tap made that change). Already voided → returns it (duplicate=true). Errors: NOT_AUTHORIZED, OUT_OF_RANGE_TIMESTAMP, VALIDATION_FAILED. For a non-owner, the linked queue items status, version and loads are null in the result unless the item is open or done in the running shift (security review 2026-12-25 L2).';

-- void_washer_load: scoped result, no unused variable.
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
  -- Managers: the running shift or one that ended within the window. Same error as a missing id, and
  -- before the already-voided shortcut (no oracle, no read of another shift's row).
  if not v_owner and coalesce(app.manager_fix_until(v_w.shift_instance_id, v_w.area_id) <= pg_catalog.now(), true) then
    raise exception 'NOT_AUTHORIZED' using detail = 'void_washer_load: managers correct loads of the running shift or a shift that ended in the last 5 hours';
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
  return app.washer_load_result_scoped(v_w.id, not found);
end;
$$;
comment on function public.void_washer_load(uuid, uuid, text) is
  'Washer correction RPC (owner/manager + name + PIN; owner 2026-12-25): voids a washer tap or added load (source manual or manual_correction) with a reason (1–200 chars); voided loads leave every total, board, pace and alarm but stay in history (never deleted). Owner: any cycle started within 30 days. Manager: cycles of the running shift or of a shift that ended within app.correction_window() (5 h); anything else is NOT_AUTHORIZED, the same as a missing id. Already voided → returns it (duplicate=true, after the same checks). Never touches the queue. Re-enter with add_missed_washer_load. Returns public.washer_load_result (no names; for a non-owner the linked queue fields are null unless the item is visible to them, security review L2). Errors: NOT_AUTHORIZED, VALIDATION_FAILED, OUT_OF_RANGE_TIMESTAMP, STAFF_SESSION_REQUIRED.';

-- add_missed_washer_load: the replay path returns the scoped result too.
create or replace function public.add_missed_washer_load(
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
  return app.washer_load_result_scoped(v_cycle, false);
end;
$$;
comment on function public.add_missed_washer_load(uuid, uuid, uuid, timestamptz, boolean, uuid) is
  'Washer correction RPC (owner/manager + name + PIN; owner 2026-12-25): records a washer load that was never tapped (source manual_correction). p_started_at: from 30 days ago to now for the owner; for a manager it must fall in the washroom''s running shift or a shift that ended within app.correction_window() (5 h). Wash group: active, of the plant; formula, load factor snapshot, shift and production_date as for start_washer_load. Never touches the queue. Idempotent on p_client_id (owner or the same account gets duplicate=true). Returns public.washer_load_result (no names). Errors: NOT_AUTHORIZED, VALIDATION_FAILED, OUT_OF_RANGE_TIMESTAMP, STAFF_SESSION_REQUIRED.';

-- ── L3 ──────────────────────────────────────────────────────────────────
alter table public.import_batches add constraint import_batches_source_accuflow
  check (source in ('accuflow_csv', 'accuflow_api'));
