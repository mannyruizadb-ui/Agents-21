# PlantBoard — project memory

Real-time operations board for **America's Dust Busters (ADB) / Star Linen Service**, a family-owned commercial floor-mat and linen rental laundry. It is at 222 NE 68th St, Miami FL, and has been operating since 1988.
- Managers estimate the dirty work waiting, in wash loads (or baskets converted to loads).
- The owner orders the work queue from their phone.
- Wall screens in the washroom and finishing room show Now / Next / Later.
- The washroom records loads run per item. The finishing manager records finished goods by unit or by pack + loose.
- Each area gets a shift report; washroom ↔ finishing reconciliation is per business day.
- Every shift ends with an automatic output report.

**Mission:** stop running the plant by phone calls.

**Success, measured against a pre-launch baseline:**
- Phone calls made to give direction: −50% by month 1, −70% by month 3.
- Displays online ≥ 98% of shift time.
- ≥ 90% of shift output logged in the app.

Full context lives in these docs. Read the relevant one before non-trivial work; they are deliberately not `@`-imported, to save context:
- `research/PRD.md` — **source of truth.** Features with IDs (A1…H5), schema DDL (§4), API (§5), non-functional requirements (§6), scope (§7), metrics (§8).
- `research/tech-stack.md` — stack choices, costs, MCP servers, integration pain points.
- `research/viability-analysis.md` — build vs. buy, risks, the washer-data findings (§6).
- `research/agents.md`: subagent architecture. The 6 Foundation agents are live in `.claude/agents/`; others are added per phase. `research/roadmap.md`: milestones, cost guardrails (§1.4).
- `research/americas-dust-busters-dossier.md` — company research. **Contains legal history; never quote it in code, commits or public places.**

## Current state (update this section as work progresses)

- **Main (to PR #25, 2026-11-10):** PRs #17–#25 merged after #16: decisions log, "Dirty work out there" summary, back button everywhere, owner-only setup and queue drag, shared plant iPad sign-in, audit fixes and manager Home, finished-goods entry for finishing (PR #23), owner-only items and stock, password kept on new accounts. Cloud migrations head `20261110153115`. Detail: `research/build-history.md`.
- **PR #26 (2026-12-26): merged and deployed** (deploy-db run 23, `deploy_functions=true`; cloud head `20261225194013`). Rebuilt the 12-25 work on main: who-entered hidden from non-owners; washer load fix/void/recent loads (owner 30 days; manager: running shift any author, plus own loads ≤ 5 h after their shift); tasks fall back to plant owners when nobody is on duty, plus a no-manager warning; per-person language in People (not applied at sign-in yet: `APPLY_PROFILE_LANGUAGE_AT_SIGN_IN`); washer fix screen `/control/washers/fix`. Tests: **2161 pgTAP, 454 Vitest, 12 pilot + 142 accessibility Playwright** (CI job `e2e`). Post-deploy: 5 new RPCs have no anon EXECUTE; advisors show only the known definer/no-policy notes. Known limits: washer fixes are online-only; the wall TV display route is still a placeholder.
- **Branch `claude/rebuild-on-main-179822494623452` (2026-12-31): NOT merged, NOT deployed.** Owner rule (12-26/12-31): a manager fixes only their own shift, while it runs (washer add/void, FG void), via `manager_shift_assignments`; no shift ticked = can't fix, owner does. Migrations `20261231171408_lock_manager_fixes_to_own_shift` (new `get_my_fix_shifts`, drops `app.correction_window`; FG Undo own entry ≤ 2 min kept, owner to confirm) and `20261231173104_limit_washer_undo_to_own_tap` (washer Undo: tap's own account or owner). Screens follow (`afcdf34`), People flags managers with no shift. Tests: **2210 pgTAP, 459 Vitest, 142 a11y**.
  - Before deploy: owner ticks managers' shifts in People (12-31: only 1 of 3 had one; read-only check `select count(distinct membership_id) from manager_shift_assignments where active`).
- **Built and live:** Sprint Zero through PR #16 (pilot, alerts, load-out, tasks, People shifts, redesign, 6-digit sign-in with pepper and lockout, owner logo and dashboard, estimates fill the washroom queue). Last deploy-db run in these notes: 23 (2026-12-26, PR #26); runs 11–22 are not recorded here.
  - Rollout (owner): week 1 owner + Denise on the shared iPad; week 2 Denise on her phone; then Yasmary; then other managers one at a time. TVs and washer tablets last.
  - Sign-in: owner on `pw_v`=2. One 11-03 manager account is still legacy: convert on next sign-in or reset, then `SIGN_IN_LEGACY_UPGRADE=off`. Owed: `SIGN_IN_TRUSTED_IP_HEADER` diagnostic, Auth per-IP rate limit, advisors.
- **In progress / next (owner answers 2026-12-26 in `research/owner-answers.md`):** layouts per role with owner-only per-person override, the manager bar inside that layout (owner wants in-app move/resize of widgets); language chosen at account creation and applied at every sign-in incl. the plant iPad (one-sign-in switch recommended, unconfirmed); `Setup → Machines` rework; M1 part 2 not confirmed built (pair/revoke-device, `suggested_pieces_per_load`, `shift_productivity`).
- **Waiting on the owner (do not invent values):**
  1. START on a running washer: confirm prompt (recommended) or hard block; undo window 30 → 2 min.
  2. Diamond Accu-Flow: owner says yes; sample file needed. Never scrape; no F3 parser without a sample.
  3. Fulcrum load sheets: type or upload; sample export needed; can Fulcrum export invoices?
  4. Pieces per load and other factors: `research/plantboard-fill-in-sheet.xlsx`.
  5. Roller's nightly cubby count: LinenTrack or paper?
  6. What the owner dislikes about the overall setup (open since 11-06).
  7. Screen locations (Wi-Fi, heat); languages beyond EN/ES; voice test on phones; phone-call baseline tally (#30).
  8. Managers' usual shifts ticked in People (not confirmed).
  9. FG Undo: keep a manager's own-entry Undo (≤ 2 min) outside their shift (recommended) or strict? Do managers ever pick their own bar (assumed no)? More than one shared tablet (only one plant iPad is supported)?
  10. tú vs usted (app mixes ~56/56); "Botar" / "Anotar otra vez"; big-number maximums.
- **Known debt and caveats:**
  - PR #9 review: L1 `app.audit` strip `reviewed_by`; L2 tasks RLS broader than `get_tasks`; L3 `memberships` anon grants; L6 `alert_dismissals` retention; L7 no names on station/washer board; M1 PRD + HR/legal note. Fix status unverified. This branch's review reuses L-labels: check which review a note belongs to.
  - `origin/claude/amazing-planck-k88ki3` is a stale backup on the Nov 6 base. Never merge it.
  - Carry-forward: `revoke update` on `washer_cycles`; Custom Access Token Hook keeps `app_metadata`; `net` grants; replays show a past shift's `voided_at` to managers (low); `void_reason` free text may hold a name (presets only?). Full list: `research/build-history.md`.
  - PRD is v1.5; v1.6 rewrite owed (A2, B, C1/C4, D1/D2, F, G1–G3, §4.4–4.9, §5.3, §4.7). 2026-12-25 decisions are not in the PRD yet. Supabase/Netlify prices unverified.

## Tech stack (decided; see tech-stack.md for rationale)

| Layer | Choice | Why |
|---|---|---|
| Frontend | React + TypeScript + Vite SPA, installable **PWA** (vite-plugin-pwa) | One codebase for TVs, phones and tablets. No app store. TVs run a browser. |
| UI libraries | TanStack Query, React Router, Tailwind + shadcn/ui, dnd-kit, react-i18next, React Hook Form + Zod, Recharts, date-fns(-tz) | |
| Backend | **Supabase**: Postgres, Auth, Realtime, Storage, Edge Functions (TS/Deno), pg_cron. **No custom server.** | The work is CRUD, live push and permissions. |
| API | PostgREST + Postgres RPC functions + generated TS types. **No tRPC, no GraphQL.** | Type safety without running a server. |
| Hosting | **Free tier**: Cloudflare Pages or Netlify Free. **Not Vercel Hobby**: non-commercial use only. | Owner: "extremely cheap" |
| CI/CD | GitHub Actions: typecheck, lint, Vitest, Playwright, `supabase db push`, deploy, nightly `pg_dump` to R2 | |
| Monitoring | Sentry (free) + device heartbeats → Resend email | |
| Budget | **≈ $10/mo new spend** (the Plant Ops Board project; the org's Supabase Pro is already paid). Everything else on free tiers. Hardware: owner buys the TVs (≈ $250–350/screen). See roadmap §1.4. | Any new cost = owner decision |

**Rejected (see tech-stack.md):** React Native (a PWA covers it), Next.js (no SSR/SEO need), Firebase (NoSQL makes reports painful), MongoDB Atlas (Device Sync/Data API EOL 2025), Python backend (one language).

## Architecture rules (always apply)

- **Multi-tenant from day one:**
  - Every operational row has `org_id` + `plant_id`.
  - Composite FKs (`(plant_id, org_id)`, `(area_id, plant_id)`, …) make cross-tenant references impossible.
  - **RLS is enabled on every table, deny-by-default.**
- **Roles:** `owner`, `manager`, `lead`, `viewer`, plus the device role `display` (read-only, own area). A shared area tablet signs in as a normal `lead` or `manager`. **Entry staff (PRD A8):** every data entry is confirmed with name + 4-digit PIN (data-entry people only). It's attribution, not security. Shift attribution follows the person's home shift, with a "next shift" option.
- **History is append-only. No hard deletes.**
  - `soil_estimates` are never updated.
  - Finished-goods entries are voided, not deleted.
  - Queue items are cancelled, not deleted.
- **Idempotency:** every client-originated insert carries a client-generated `client_id` UUID.
- **Displays never trust Realtime alone.** They refetch the full feed on connect, reconnect, `online`, `visibilitychange` and every 5 min, and always show the data's age.
- **Time:** store UTC (`timestamptz`). **Shifts are per area.** Report by `shift_instance_id` and business date, never calendar date. Plant timezone is `America/New_York`.
- **Measurement model (no scale, so never weights or lbs):**
  - **Wash loads** are the common unit.
  - Estimates are in loads or baskets (`baskets_per_load`, per item).
  - Finished goods are integers: `packs × pack_size_used + loose_pieces` = `pieces`, computed by the DB. Unit items use `loose_pieces` only.
  - Pack size is editable per item and can be overridden per entry. Past entries keep their `pack_size_used`.
  - Reconciliation uses the approximate `pieces_per_load`.
  - All conversion goes through the one SQL function `app.to_loads()`. A missing factor gives `null`, never a guess. Approximate values are flagged and shown with "≈".
- **Washer data:** the source is Diamond Chemical's Accu-Flow / CloudView, the chemical supplier's system on the Milnor washers.
  - Everything goes into one `washer_cycles` table, with `source` and `raw` columns.
  - Manual entry is the MVP path.
  - **Never scrape the CloudView portal.**

## Coding conventions

- TypeScript `strict`. No `any` or `@ts-ignore` without a comment explaining why. Prettier defaults with 2-space indent. ESLint must pass.
- **Naming:**
  - React components: `PascalCase.tsx`.
  - Hooks: `useThing.ts`.
  - Other TS modules: `camelCase.ts`.
  - Routes and Edge Function folders: `kebab-case`.
  - SQL: `snake_case`, plural table names, enums and helpers in schema `app`.
  - Migrations: `supabase migration new <verb_noun>`.
- **All user-facing text goes through react-i18next** (`src/locales/<code>.json`, lazy-loaded). **Languages are data**: the `languages` table plus `*_i18n` jsonb maps. Never hard-code a language list or add per-language columns.
- Zod schemas mirror the DB CHECK constraints. **The database is the final validator; never trust the client.**
- `src/types/database.ts` is **generated. Never hand-edit it.** Regenerate after every migration.
- Commits: short imperative sentence ("Add queue reorder RPC"), matching the existing history. One logical change per commit.
- Detailed rules load automatically from `.claude/rules/` when you touch matching files: database, frontend, edge functions.

## Commands (real, from package.json)

```
npm run dev | build | typecheck | lint | test        # Vitest; Playwright pilot specs: npx playwright test -c tests/e2e/playwright.config.ts
npm run db:start | db:reset | db:test | db:types     # Supabase CLI devDependency (needs Docker)
npx supabase migration new <verb_noun> </dev/null    # stdin must be closed or it waits
```

## File map (Sprint Zero created src/, supabase/, .github/; feature folders arrive per milestone)

```
.claude/CLAUDE.md, .claude/rules/   memory + path-scoped rules
research/                           planning docs (PRD, stack, viability, dossier)
src/app/{control,display,pair,auth}/   the 3 surfaces + sign-in (routes in src/router.tsx)
src/features/<epic>/                 estimates, queue, production, washroom, reports, admin
src/lib/                             supabase client, env, i18n, localize (query client lives in src/main.tsx)
src/locales/{en,es,ht}.json          translations
src/types/database.ts                GENERATED types
supabase/migrations/                 SQL migrations (timestamped)
supabase/functions/<name>/index.ts   Edge Functions (invite-user, pair-device, …)
supabase/tests/                      pgTAP tests, one file per table/role area
supabase/seed.sql                    ADB org, plant, areas, lines, machines, item types
tests/e2e/                           Playwright specs (display at 1920×1080, control at 390×844)
.github/workflows/                   ci.yml, deploy.yml, backup.yml
```

## External services & environment variables (names only; never commit values)

| Service | Purpose | Variables | Docs |
|---|---|---|---|
| Supabase | DB, auth, realtime, functions, storage | client: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` · functions (auto-injected): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` · CI: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`, `SUPABASE_DB_PASSWORD` | https://supabase.com/docs |
| Netlify | Static hosting | CI: `NETLIFY_AUTH_TOKEN`, `NETLIFY_SITE_ID` | https://docs.netlify.com/ |
| Resend | Alert and invite email (custom SMTP) | `RESEND_API_KEY`, `ALERT_FROM_EMAIL` | https://resend.com/docs |
| Sentry | Frontend errors | `VITE_SENTRY_DSN`, CI: `SENTRY_AUTH_TOKEN` | https://docs.sentry.io/platforms/javascript/guides/react/ |
| Cloudflare R2 | Nightly `pg_dump` backups | `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `BACKUP_DATABASE_URL` | https://developers.cloudflare.com/r2/ |
| Diamond Chemical Accu-Flow | Washer load data (pending) | TBD, e.g. `ACCUFLOW_API_KEY`, only if an API exists | via Diamond rep |
| GitHub | Repo `mannyruizadb-ui/Agents-21`, Actions | — | https://docs.github.com/en/actions |

**Secrets rules:**
- The service role key lives only in Edge Functions and CI.
- Only the publishable key ships to the browser.

**MCP servers in this workspace:** Supabase, Netlify, GitHub (and Gmail).
- Point Supabase MCP at **dev / local**, never at production with write access.

## Who we build for (PRD §2)

- **Owner-Operator Dispatcher (primary):**
  - On the phone all day; wants to set priorities in seconds from anywhere.
  - Fears missed rush orders, unproductive overtime, and software that needs babysitting.
- **Plant / finishing manager:** updates estimates and **is the only person who enters finished goods**, so entry speed is critical (≤ 5 taps, ≤ 10 s). Tired of relaying messages between the owner and the floor.
- **Washroom lead and finishing crew:**
  - Gloves on, hot and noisy room, Spanish or Haitian Creole first.
  - The crew only **reads** the wall displays. The lead may record washer loads until Accu-Flow data arrives.

**UX principles:**
- **Accessible to people with disabilities:** WCAG 2.2 AA; works with VoiceOver/TalkBack, iOS Voice Control/Android Voice Access (visible label = accessible name) and OS dictation in every field; per-user settings (text size, contrast, motion, confirm-before-save). **Voice entries are never saved without confirmation.**
- Each user sees their chosen language (switchable from any screen). ≤ 3 taps for any common action.
- Wall displays readable at 6 m: NOW text ≥ 96 px, nothing below 32 px, contrast ≥ 7:1.
- Entry keypads (finished goods, washer loads) have targets ≥ 56 px; numbers and icons over text.
- Never use color alone; always add an icon and text.
- Show data freshness everywhere.
- Offline must never lose an entry.
- **No per-worker output data.** Only *who entered* each row is recorded (A8). Reports never total or rank by person; screens show shift and area totals.

## How to work in this repo

- **The user wants pushback.** Question assumptions, back claims with evidence or sources, and say so when an idea is weak. Don't just agree.
- Before coding a feature:
  - Find its ID in the PRD and implement to its acceptance criteria.
  - If the PRD is silent or conflicts with reality, ask. Don't improvise scope.
- **Ask first when:**
  - a change touches tenancy, RLS, roles or the schema of existing tables;
  - you'd add a dependency or a paid service;
  - it would collect any per-person data, or change what productivity data is shown;
  - a value from the "waiting on the owner" list is needed.
- **Prove before pushing:** typecheck, lint, unit tests, `supabase test db` for any SQL change, and Playwright for display or entry UI.
- **Update the "Current state" section** at the end of any session that changes it.

**Never do without explicit approval:**
- Run migrations or write SQL against **production**.
- Disable RLS, or use the service role key in client code.
- Hard-delete operational data.
- Push to `main`, force-push, or rewrite history. Work on the session's feature branch.
- Add paid services or change hosting plans.
- Add per-person tracking of any kind, or use app data for payroll, pay or discipline.
  - Productivity data is operational, not timekeeping.
  - ADB has a 2013 DOL wage-and-hour finding on record, so this needs HR/legal review.
- Scrape vendor portals, contact vendors, or send email or messages on the owner's behalf.
- Commit secrets, or put dossier legal details anywhere public.
