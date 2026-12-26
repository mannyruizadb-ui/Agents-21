-- Owner decision 2026-12-25 (C): one language per person, set by an admin (the owner, or a manager the
-- owner granted can_manage_staff) from People.
--
-- public.set_user_language(p_plant_id, p_user_id, p_language):
--   * Caller: app.can_manage_staff(p_plant_id) (owner, or manager with can_manage_staff; includes the
--     password gate).
--   * Target: an ACTIVE, non-display membership that applies to the plant, no display membership
--     anywhere (devices are paired, never managed here), and EVERY membership of the target (revoked
--     ones included) inside the caller's scope, as manage-users canManageTarget: in the plant's org and
--     plant-scoped to this plant, or org-wide only when the caller is an org-wide owner of that org.
--     A staff admin who is not an owner of the plant never changes an owner's language. Every "no" is
--     the same NOT_AUTHORIZED as a missing plant or user (no oracle).
--   * Language: a known code enabled for the plant (plants.enabled_languages), matched exactly after
--     trimming (codes like pt-BR keep their case); else VALIDATION_FAILED. profiles_check_languages
--     still applies.
--   * Writes profiles.language (creates the profile row if missing) and an audit_log row
--     (profiles.language_set, before/after language only).
-- Users keep reading their own language through profiles (profiles_select_own); the People list
-- (manage-users list) now returns each person's language.

create function public.set_user_language(p_plant_id uuid, p_user_id uuid, p_language text)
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
  v_org_owner := coalesce(app.has_org_role(v_plant.org_id, '{owner}'), false);
  if p_user_id is null
     -- an ACTIVE non-display membership that applies to the plant
     or not exists (select 1 from public.memberships m
                     where m.user_id = p_user_id and m.revoked_at is null and m.role <> 'display'
                       and m.org_id = v_plant.org_id and (m.plant_id is null or m.plant_id = v_plant.id))
     -- every membership (revoked included) inside the caller's scope (null-safe for org-wide rows)
     or exists (select 1 from public.memberships m
                 where m.user_id = p_user_id
                   and not (m.org_id = v_plant.org_id
                            and (coalesce(m.plant_id = v_plant.id, false) or (m.plant_id is null and v_org_owner))))
     or exists (select 1 from public.memberships m where m.user_id = p_user_id and m.role = 'display')
     -- a staff admin who is not an owner of the plant never changes an owner's language
     or (not app.has_role(v_plant.id, '{owner}')
         and exists (select 1 from public.memberships m where m.user_id = p_user_id and m.role = 'owner')) then
    raise exception 'NOT_AUTHORIZED' using detail = 'set_user_language requires the owner or a staff admin of the plant, and a person of that plant';
  end if;
  v_lang := pg_catalog.btrim(p_language);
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
  'People RPC (owner, or a manager with can_manage_staff; owner 2026-12-25): sets the app language of a person of the plant. The person needs an active non-display membership there, and EVERY membership of theirs (revoked ones included) must be in the caller''s scope: this plant, or org-wide in its org only for an org-wide owner caller (as manage-users canManageTarget). A non-owner admin cannot change an owner''s. p_language must be a code enabled for the plant (exact match after trimming). Creates the profile row if missing; audited as profiles.language_set (language only). Returns user_id, language. Errors: NOT_AUTHORIZED (missing plant or person, other tenant, not an admin, out of scope; one code), VALIDATION_FAILED.';
revoke all on function public.set_user_language(uuid, uuid, text) from public, anon;
grant execute on function public.set_user_language(uuid, uuid, text) to authenticated, service_role;
