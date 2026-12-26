-- Owner decision 2026-12-25 (A): nobody on duty → the owner gets it.
--
-- Where app.managers_on_duty picks recipients:
--   * create_task "to the manager on duty" (p_assignee_user_id null): until now VALIDATION_FAILED when
--     nobody was on duty. Now the task goes to the plant's owners (app.plant_owner_users: plant and
--     org-wide owner memberships), tasks.sent_to_owner_fallback = true, and the result carries
--     sent_to_owner_fallback so the screen can say "Nobody is on duty, so it went to you". Pushes and the
--     10-minute reminders follow assignee_user_ids as before; the creating owner is the actor of
--     task_assigned, so only the OTHER owners get that first push (20261109215631), and the reminders
--     (system kind) reach every assignee.
--   * washer_idle push: already owners ∪ managers on duty, so the owners get it when nobody is on duty.
--     Unchanged.
--   * mark_route_loaded: managers_on_duty is a permission check there (manager on duty OR an owner), not
--     a recipient list. Unchanged.
-- Plus a read for the owner's Home warning: get_unstaffed_shifts(p_plant_id, p_hours default 24).
-- Bodies start from main's current definitions (20261106025957 create_task; 20261106123654
-- guard_task_update / task_result; get_tasks is unchanged: it returns app.task_result(...).*).
-- No names beyond the owner-only names task_result already had.

-- ── tasks.sent_to_owner_fallback ─────────────────────────────────────────
alter table public.tasks add column sent_to_owner_fallback boolean not null default false;
comment on column public.tasks.sent_to_owner_fallback is
  'Owner 2026-12-25: true when the task was sent "to the manager on duty" while nobody was on duty, so it went to the plant''s owners (assignee_user_ids).';
grant select (sent_to_owner_fallback) on public.tasks to authenticated;

-- ── guard_task_update: the new column is part of the task itself ─────────
create or replace function app.guard_task_update()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
begin
  if (new.org_id, new.plant_id, new.body, new.to_on_duty, new.assignee_user_ids, new.created_by, new.client_id, new.created_at,
      new.sent_to_owner_fallback)
     is distinct from
     (old.org_id, old.plant_id, old.body, old.to_on_duty, old.assignee_user_ids, old.created_by, old.client_id, old.created_at,
      old.sent_to_owner_fallback) then
    raise exception 'VALIDATION_FAILED' using detail = 'tasks: the task itself never changes';
  end if;
  if old.done_at is null then
    -- open → done (done_at, done_by, done_note); never straight to reviewed.
    if new.reviewed_at is not null or new.reviewed_by is not null then
      raise exception 'VALIDATION_FAILED' using detail = 'tasks: only a done task can be reviewed';
    end if;
  elsif old.reviewed_at is null then
    -- done → reviewed (reviewed_at, reviewed_by), once; the done fields stay as they are.
    if (new.done_at, new.done_by, new.done_note) is distinct from (old.done_at, old.done_by, old.done_note)
       or new.reviewed_at is null then
      raise exception 'VALIDATION_FAILED' using detail = 'tasks: a done task can only be marked reviewed';
    end if;
  else
    raise exception 'VALIDATION_FAILED' using detail = 'tasks: a reviewed task never changes';
  end if;
  return new;
end;
$function$;
comment on function app.guard_task_update() is
  'BEFORE UPDATE on tasks: the only allowed changes are open → done (done_at, done_by, done_note) and done → reviewed (reviewed_at, reviewed_by), once each; the task itself (including sent_to_owner_fallback) never changes; VALIDATION_FAILED otherwise (owner 2026-11-06, 2026-12-25).';

-- ── task_result gains sent_to_owner_fallback (last attribute) ────────────
alter type public.task_result add attribute sent_to_owner_fallback boolean;
comment on type public.task_result is
  'create_task / complete_task / review_task / get_tasks result. awaiting_review = done and not yet reviewed. created_by_name / done_by_name / reviewed_by_name: OWNER callers only (owner 2026-11-06), null for every other role. sent_to_owner_fallback: sent to the manager on duty while nobody was on duty, so it went to the owners (owner 2026-12-25). No user ids of who wrote / closed / reviewed.';

create or replace function app.task_result(p_id uuid, p_duplicate boolean)
 returns public.task_result
 language sql
 stable
 set search_path to ''
as $function$
  select t.id, t.plant_id, t.body, t.to_on_duty, t.assignee_user_ids, t.created_at, t.done_at, t.done_note, p_duplicate,
         t.reviewed_at, t.done_at is not null and t.reviewed_at is null,
         case when o.is_owner then app.person_name(t.created_by, null, t.plant_id) end,
         case when o.is_owner then app.person_name(t.done_by, null, t.plant_id) end,
         case when o.is_owner then app.person_name(t.reviewed_by, null, t.plant_id) end,
         t.sent_to_owner_fallback
    from public.tasks t
   cross join lateral (select app.has_role(t.plant_id, '{owner}') as is_owner) o
   where t.id = p_id;
$function$;
comment on function app.task_result(uuid, boolean) is
  'Builds public.task_result (internal; names only when the caller is an owner of the task''s plant).';
revoke all on function app.task_result(uuid, boolean) from public, anon, authenticated;

-- ── create_task: nobody on duty → the owners ─────────────────────────────
create or replace function public.create_task(p_plant_id uuid, p_body text, p_client_id uuid, p_assignee_user_id uuid default null::uuid)
 returns public.task_result
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_plant    record;
  v_body     text;
  v_to       uuid[];
  v_fallback boolean := false;
  v_t        public.tasks;
begin
  select p.id, p.org_id into v_plant from public.plants p where p.id = p_plant_id;
  if v_plant.id is null or not app.has_role(v_plant.id, '{owner}') then
    raise exception 'NOT_AUTHORIZED' using detail = 'create_task requires owner on the plant';
  end if;
  if p_client_id is null then
    raise exception 'VALIDATION_FAILED' using detail = 'p_client_id: required';
  end if;
  select t.* into v_t from public.tasks t where t.client_id = p_client_id;
  if v_t.id is not null then
    if v_t.plant_id = v_plant.id then
      return app.task_result(v_t.id, true);
    end if;
    raise exception 'VALIDATION_FAILED' using detail = 'p_client_id: already used';
  end if;
  v_body := app.clean_note(p_body, 200, 'body');
  if v_body is null then
    raise exception 'VALIDATION_FAILED' using detail = 'body: 1–200 characters';
  end if;
  if p_assignee_user_id is not null then
    if not exists (select 1 from public.memberships m
                    where m.user_id = p_assignee_user_id and m.role = 'manager' and m.revoked_at is null
                      and m.org_id = v_plant.org_id and (m.plant_id is null or m.plant_id = v_plant.id)) then
      raise exception 'VALIDATION_FAILED' using detail = 'assignee: not an active manager of this plant';
    end if;
    v_to := array[p_assignee_user_id];
  else
    select coalesce(pg_catalog.array_agg(u order by u), '{}') into v_to from app.managers_on_duty(v_plant.id, pg_catalog.now()) u;
    if pg_catalog.cardinality(v_to) = 0 then
      -- Owner 2026-12-25: nobody on duty → the plant's owners (the caller is one of them, so never empty).
      select coalesce(pg_catalog.array_agg(u order by u), '{}') into v_to from app.plant_owner_users(v_plant.id) u;
      v_fallback := true;
    end if;
  end if;

  insert into public.tasks as t (org_id, plant_id, body, to_on_duty, assignee_user_ids, created_by, client_id, sent_to_owner_fallback)
  values (v_plant.org_id, v_plant.id, v_body, p_assignee_user_id is null, v_to, (select auth.uid()), p_client_id, v_fallback)
  on conflict (client_id) do nothing
  returning t.* into v_t;
  if v_t.id is null then
    raise exception 'VALIDATION_FAILED' using detail = 'p_client_id: already used';
  end if;
  insert into public.alert_events (org_id, plant_id, kind, subject_id, recipients, dedupe_key)
  values (v_t.org_id, v_t.plant_id, 'task_assigned', v_t.id, '{}', '0');
  return app.task_result(v_t.id, false);
end;
$function$;
comment on function public.create_task(uuid, text, uuid, uuid) is
  'Owner 2026-11-06 RPC (owner only; definer, role check first): sends a task (p_body 1–200 chars) to p_assignee_user_id (an active manager of the plant) or, when null, to the managers on duty now. Owner 2026-12-25: when nobody is on duty it goes to the plant''s owners (plant and org-wide) instead, and the result has sent_to_owner_fallback = true (the screen says "Nobody is on duty, so it went to you"). Pushes task_assigned at once and every 10 minutes until done (max 24 h). Idempotent on p_client_id (duplicate=true). Returns task_result. Errors: NOT_AUTHORIZED, VALIDATION_FAILED.';

-- ── get_unstaffed_shifts (owner's Home warning) ──────────────────────────
create function public.get_unstaffed_shifts(p_plant_id uuid, p_hours int default 24)
returns table (
  shift_instance_id uuid,
  shift_id          uuid,
  shift_name        text,
  area_id           uuid,
  area_name         text,
  starts_at         timestamptz,
  ends_at           timestamptz,
  running_now       boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  -- Same error for a missing plant, another tenant's plant and no owner role (no oracle). has_role
  -- includes the must_change_password gate.
  if p_plant_id is null or not app.has_role(p_plant_id, '{owner}') then
    raise exception 'NOT_AUTHORIZED' using detail = 'get_unstaffed_shifts requires owner on the plant';
  end if;
  if p_hours is null or p_hours not between 1 and 168 then
    raise exception 'VALIDATION_FAILED' using detail = 'p_hours: 1–168';
  end if;
  return query
    select si.id, s.id, s.name, a.id, a.name, si.starts_at, si.ends_at,
           si.starts_at <= pg_catalog.now()
      from public.shift_instances si
      join public.shifts s on s.id = si.shift_id and s.plant_id = si.plant_id
      join public.areas a on a.id = si.area_id and a.plant_id = si.plant_id
     where si.plant_id = p_plant_id
       and si.skipped_at is null
       and a.active
       and si.ends_at > pg_catalog.now()
       and si.starts_at < pg_catalog.now() + pg_catalog.make_interval(hours => p_hours)
       and not exists (
             select 1 from public.manager_shift_assignments msa
               join public.memberships m on m.id = msa.membership_id and m.role = 'manager' and m.revoked_at is null
                                        and m.org_id = msa.org_id and (m.plant_id is null or m.plant_id = msa.plant_id)
              where msa.shift_id = si.shift_id and msa.plant_id = si.plant_id and msa.active)
     order by si.starts_at, a.sort_order, a.name, si.id;
end;
$$;
comment on function public.get_unstaffed_shifts(uuid, int) is
  'Owner Home warning (owner only; owner 2026-12-25): the plant''s shift instances (not skipped, active area) running now or starting in the next p_hours (1–168, default 24) that have NO active manager assigned (manager_shift_assignments with an active manager membership; the same rule as app.managers_on_duty). Tasks sent "to the manager on duty" in such a shift go to the owners. Columns: shift_instance_id, shift_id, shift_name, area_id, area_name, starts_at, ends_at, running_now. No names. Errors: NOT_AUTHORIZED (missing plant, other tenant, not owner, must_change_password; one code), VALIDATION_FAILED.';
revoke all on function public.get_unstaffed_shifts(uuid, int) from public, anon;
grant execute on function public.get_unstaffed_shifts(uuid, int) to authenticated, service_role;
