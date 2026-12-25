-- Owner decision 2026-12-25: a manager may see and fix THEIR OWN finished-goods entries from the last
-- 5 hours, even when the entry is not in the area's running shift: a late "My shift" entry
-- (app.resolve_entry_shift keeps an ended home shift for up to 6 h), a "Next shift" entry, or an
-- off-shift entry (shift_instance_id null). fge_select (20261106022557) shows managers only the
-- running shift's rows, so such an entry vanished for them after the 10-second Undo.
--
-- 1. app.finished_goods_fix_window(): the 5 hours, in one place.
-- 2. public.get_my_recent_finished_goods(p_plant_id): the caller's own entries ("own" = entered_by,
--    the signed-in account that called record_finished_goods; NOT staff_id, the name + PIN person)
--    recorded (created_at, the server insert time) inside the window. created_at, not occurred_at, so
--    an entry that syncs late from the 6-hour offline outbox still shows. No who-entered columns.
-- 3. public.void_finished_goods: the owner voids any entry of the plant (unchanged). A manager voids
--    (a) their own entry recorded inside the window, or (b) any entry of the area's running shift
--    (the rows fge_select shows them). Anything else → NOT_AUTHORIZED, the same error as a missing id
--    or another tenant's entry, and checked BEFORE the already-voided shortcut (no oracle, no read of
--    another shift's row through the duplicate result).
--    Until now the RPC let a manager void any entry of the plant by id; (b) narrows that to the
--    current-shift rule of 2026-11-05.
-- The fge_select policy is unchanged: managers still read raw rows only for the running shift.

create function app.finished_goods_fix_window()
returns interval language sql immutable set search_path = '' as $$
  select interval '5 hours';
$$;
comment on function app.finished_goods_fix_window() is
  'Owner 2026-12-25: how long a manager may see (get_my_recent_finished_goods) and void (void_finished_goods) their own finished-goods entries outside the running shift, counted from the server insert time (created_at). The one place the 5 hours live.';
revoke all on function app.finished_goods_fix_window() from public, anon, authenticated;

create function public.get_my_recent_finished_goods(p_plant_id uuid)
returns table (
  id                uuid,
  client_id         uuid,
  area_id           uuid,
  item_type_id      uuid,
  wash_group_id     uuid,
  packs             int,
  pack_size_used    int,
  loose_pieces      int,
  pieces            int,
  occurred_at       timestamptz,
  recorded_at       timestamptz,
  fix_until         timestamptz,
  shift_instance_id uuid,
  production_date   date,
  note              text,
  voided_at         timestamptz,
  void_reason       text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  -- Same error for a missing plant, another tenant's plant and no role (no oracle). has_role includes
  -- the must_change_password gate (app.password_ok).
  if p_plant_id is null or not app.has_role(p_plant_id, '{owner,manager}') then
    raise exception 'NOT_AUTHORIZED' using detail = 'get_my_recent_finished_goods requires owner or manager on the plant';
  end if;
  return query
    select f.id, f.client_id, f.area_id, f.item_type_id, f.wash_group_id, f.packs, f.pack_size_used, f.loose_pieces,
           f.pieces, f.occurred_at, f.created_at, f.created_at + app.finished_goods_fix_window(), f.shift_instance_id,
           f.production_date, f.note, f.voided_at, f.void_reason
      from public.finished_goods_entries f
     where f.entered_by = (select auth.uid())
       and f.plant_id = p_plant_id
       and f.created_at >= pg_catalog.now() - app.finished_goods_fix_window()
     order by f.created_at desc, f.id
     limit 500;
end;
$$;
comment on function public.get_my_recent_finished_goods(uuid) is
  'E1/E4 RPC (owner/manager; owner 2026-12-25): the caller''s OWN finished-goods entries (entered_by = the signed-in account) of the plant recorded in the last app.finished_goods_fix_window() (5 h, by server insert time recorded_at, so late outbox syncs show), voided ones included, newest first (max 500), whatever their shift (ended home shift, next shift, off-shift). fix_until = when a manager can no longer void it outside the running shift. Returns no who-entered columns (entered_by, staff_id, voided_by). Errors: NOT_AUTHORIZED (missing plant, other tenant, no owner/manager role, or must_change_password; one code).';
revoke all on function public.get_my_recent_finished_goods(uuid) from public, anon;
grant execute on function public.get_my_recent_finished_goods(uuid) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.void_finished_goods(p_id uuid, p_reason text)
 RETURNS public.finished_goods_result
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_f      record;
  v_reason text;
begin
  select f.id, f.plant_id, f.area_id, f.shift_instance_id, f.entered_by, f.created_at, f.voided_at into v_f
    from public.finished_goods_entries f where f.id = p_id;
  if v_f.id is null or not app.has_role(v_f.plant_id, '{owner,manager}') then
    raise exception 'NOT_AUTHORIZED' using detail = 'void_finished_goods requires owner or manager on the entry''s plant';
  end if;
  -- Managers (owner 2026-12-25): their own entry inside the fix window, or any entry of the area's
  -- running shift. Checked before the already-voided shortcut, with the same error (no oracle).
  if not app.has_role(v_f.plant_id, '{owner}')
     and not (v_f.entered_by = (select auth.uid())
              and v_f.created_at >= pg_catalog.now() - app.finished_goods_fix_window())
     and not exists (select 1 from public.shift_instances si
                      where si.id = v_f.shift_instance_id and si.area_id = v_f.area_id and si.skipped_at is null
                        and si.starts_at <= pg_catalog.now() and si.ends_at > pg_catalog.now()) then
    raise exception 'NOT_AUTHORIZED' using detail = 'void_finished_goods: managers void their own entries of the last 5 hours or entries of the running shift';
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
$function$;
comment on function public.void_finished_goods(uuid, text) is
  'E4 RPC (owner/manager): voids a finished-goods entry with a reason (1–200 chars); voided entries leave every total but stay visible (never deleted). Audited as finished_goods_entries.void. The owner voids any entry of the plant; a manager voids their own entry (entered_by = caller) recorded within app.finished_goods_fix_window() (5 h, owner 2026-12-25) or any entry of the area''s running shift. Already voided → returns it (duplicate=true), after the same checks. A replacement is a new record_finished_goods call. Errors: NOT_AUTHORIZED (one code for missing, other tenant, no role and out of scope), VALIDATION_FAILED.';
