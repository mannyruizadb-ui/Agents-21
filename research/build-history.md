# Build history (verbatim archive)

Build status bullets from `.claude/CLAUDE.md` "Current state" as they stood before the 2026-11-09 trim, copied verbatim (ranges 25–289 minus the owner-answer blocks now in `research/owner-answers.md`). Superseded items are kept here for the record. Current state is in CLAUDE.md. Git history has the commits and migration IDs.

## 2026-12-25: branch `claude/rebuild-on-main-179822494623452` (not merged, not deployed)

- **Main, PRs #17–#25 (merged 2026-11-09…10):**
  - #17 record the 2026-11-07…09 owner decisions in project notes.
  - #18 one "Dirty work out there" summary; AA loads unknown fix; Home tidy; Alfombras.
  - #19 Back button on every screen except Home.
  - #20 owner-only setup editing, queue drag, AA Linen views, update banner.
  - #21 shared plant iPad sign-in; load-out shows piece counts.
  - #22 app audit fixes, one loads-left rule, new manager Home.
  - #23 finished-goods entry for finishing; Setup → Items.
  - #24 owner-only items and stock; two-colour mixed groups; old-sheets count.
  - #25 owner's password kept on new accounts; never freezes after a password change.
  - Cloud migrations head `20261110153115` (meta-reported). The last deploy-db run recorded in these notes is 10 (2026-11-06).
- **This branch: 21 commits ahead of main (`3eb0e47`…`e1b4a62`).**
  - Migrations:
    - `20261225192510_hide_attribution_in_rpc_results`: who-entered hidden from non-owners in write and replay results; non-owner queue visibility in update, set_status and create replays; `import_batches` accuflow source check (this branch's review note L3).
    - `20261225193051_add_washer_load_corrections`: `add_missed_washer_load`, `void_washer_load`, `get_recent_washer_loads`, no PINs; owner 30 days; manager as in CLAUDE.md; queue count sync; plant and time index.
    - `20261225193650_add_owner_fallback_when_nobody_on_duty`: tasks go to plant owners when nobody is on duty (`sent_to_owner_fallback`); `get_unstaffed_shifts`.
    - `20261225194013_add_user_language_admin`: `set_user_language`; manage-users list returns language.
  - Frontend:
    - washer fix screen `/control/washers/fix`, linked from the washer board and the late-tap banner;
    - "Nobody is on duty, so it went to you", and the owner Home no-manager warning (capped at three shifts, `26f5d7a`);
    - People language per person, not applied at sign-in (flag `APPLY_PROFILE_LANGUAGE_AT_SIGN_IN` in `src/lib/profileLanguage.ts`);
    - 12 small fixes: sign-out keeps unsent entries on personal phones; refused entries can be re-entered or thrown away; estimate drafts kept 12 h; Alerts-off banner; task Done confirm; rpcError mapping; sign-in hints; nav flicker; washer undo timed from the real tap; Estimates title; a rewash retry the server already has counts as sent (`7b30461`).
  - Tests: **2161 pgTAP, 454 Vitest.** pgTAP clock-proofed (`bd5f55f`): main's tests had failed by date (pinned to Nov 2026). Playwright not re-run.
  - Security review: PASS WITH NOTES. Its L1 is fixed (`1dfe9ea` applied the review notes to replays, recent loads and scope tests).
  - Carry-forward: `record_finished_goods` and `start_washer_load` replays reveal a past shift's `voided_at` to managers (low); `void_reason` free text could contain a name (consider presets only).
  - `origin/claude/amazing-planck-k88ki3` is a stale backup on the Nov 6 base. Never merge it.

## Current state (update this section as work progresses)

- **PR #9 open (2026-11-06, https://github.com/mannyruizadb-ui/Agents-21/pull/9). NOT deployed; deploy-db needs the owner's OK.** App and migrations ship together (`load_out_lines` now uses column grants; the client select is fixed in the PR).
  - Bug fix `5dd6608`: washer UNDO raced an in-flight START (the tap was removed locally while the server saved it, so the queue lost loads). `undoTap` now waits for the flush. Regression test added.
  - Migrations `20261106123651…123701` (5). **1296 pgTAP** and **176 Vitest** pass. security-reviewer PASS WITH NOTES:
    - L1 `app.audit` should strip `reviewed_by`;
    - L2 the tasks RLS policy is broader than `get_tasks`;
    - L3 `memberships` anon table grants still open;
    - L6 `alert_dismissals` has no retention;
    - L7 never render names on the station or washer board (shared tablet);
    - M1 document in PRD v1.6 that names are attribution, not per-person output, and get the owner's HR/legal note.
  - Not done: browser click-through and axe scan of the changed screens; UI for the 3 owner-only history reads.
  - Waiting on the owner: (1) START on a running washer: confirm prompt (recommended) or hard block; (2) cut the server undo window from 30 min to 2 min; (3) confirm per-person alert clearing.
  - After deploy: check the father's membership scope (plant or org-wide); confirm the Bolsas migration changed 1 row; run the advisors.
- **Sprint Zero DONE (2026-10-30, `research/roadmap.md` §3):** React 19/Router 8/Vite 8 PWA scaffold, magic-link sign-in, EN/ES locales (ES pending AI review), Supabase init, CI (app + migrations/pgTAP + hook tests), Foundation agents and guard hooks. Local Supabase works when Docker is started; CI always proves SQL.
- **Supabase: "Plant Ops Board"** (ref `ypurifebjiivvltbcufx`, us-east-1). The only cloud project (staging until the pilot), schema + seed uploaded 2026-11-02 via the manual deploy-db workflow (staging until the pilot). Never touch "ADB Project" or "Fleet Repair Log".
- **M1 part 1 DONE (2026-11-01): database foundation**
  - 8 migrations in `supabase/migrations/20261101*`: 26 tables, RLS per role, staff PIN RPCs, pairing codes, DST-safe shift generation, `resolve_entry_shift`, reporting views.
  - `supabase/seed.sql`: ADB plant, items, machines, per-area shifts (updated 2026-11-01, see below).
  - **359 pgTAP tests pass**, locally and in CI.
  - Reviews: architect PASS; security-reviewer PASS after a BLOCK (devices and pairing codes are now RPC-only; no trigger oracles). Deviations are recorded in PRD v1.5.
- **PR #2 (M1 part 1) merged to main by the owner (2026-11-01).**
  - **Wash groups BUILT** (`20261101214357_create_wash_groups.sql`):
    - The washroom works by wash group: estimates, queue, washer cycles and the TVs. Finishing counts items. Reconciliation is per production day per group.
    - 33 groups, 73 items in the seed (green + red napkins wash together); every group has a formula (Scraper, City & Brito, red & blue tablecloths, bone into whites, mechanic towels white/color pack 100, bone + chambray napkins together, butcher coats M/L/XL). Mat pieces per standard load: 16 (3×5), 12 (4×6), 9 (3×10), ≈3.5 (5×7), ≈35 (2×3).
    - History is snapshotted: `finished_goods_entries.wash_group_id`, `washer_cycles.load_factor_used`.
    - **480 pgTAP tests pass.** security-reviewer: BLOCK (cross-tenant error-code oracle) → fixed → PASS WITH NOTES. architect: PASS WITH NOTES.
    - PRD v1.6 rewrite still owed: A2, B, C1/C4, D1/D2, F, G1–G3, §4.4–4.9, §5.3.
  - **Formulas, washer assignment, rewash (2026-11-02; 549 pgTAP tests pass; security-reviewer PASS WITH NOTES):**
    - 6 Milnor formulas with cycle minutes. Each wash group maps to one formula (`wash_groups.wash_formula_id`); one formula covers many groups, so Accu-Flow rows alone can't tell which group ran.
    - The owner can assign a queue item to a washer (`queue_items.assigned_machine_id`; the machine must be in the same area).
    - `washer_cycles.is_rewash`: rewash loads are excluded from `standard_loads` and reconciliation and reported as `rewash_loads`.
    - 2026-11-02 follow-up (566 tests; security PASS WITH NOTES): assignment is washers-only (FK on generated `assigned_machine_kind`). Rewash comes from finishing, so it is set on the queue item (`queue_items.is_rewash`). Managers may move loads off broken washers.
    - M2 notes:
      - the start-load RPC copies `is_rewash` and must look up by id + plant + area with a role guard first (no oracle);
      - the UI hides inactive washers.
    - Washroom patterns and the learning plan are in `research/washroom-patterns.md`. Build no rules before about 3 weeks of tap data.
    - Security carry-forward: M2 must `revoke update` on washer_cycles; corrections are void + re-enter.
  - **Owner's existing inventory app "LinenTrack"** (separate Netlify + Supabase app, labeled "Test DB"):
    - Nightly mat and linen counts, par levels, damage and repair, route-count variance. Don't rebuild inventory in PlantBoard; integrate later.
    - Its item list differs from the seed (Scraper, City, Brito mats; red, blue and bone tablecloths; mechanic towels; …). Waiting on the owner.
    - Its login has security issues (PIN is the account password, lockout only in the browser, user list shown before sign-in). Reported to the owner; its repo isn't in this session.
  - The mat roller (20:00 until the mats are done) is in **finishing**. Goals: learn first; pace actuals ship in M2, goals and alerts about 2 weeks after go-live.
  - **Live:**
    - Netlify site `adb-plantboard` (https://adb-plantboard.netlify.app), linked to `main`, env vars set.
    - PR #3 merged 2026-11-02.
    - **Cloud DB uploaded 2026-11-02** (owner said "upload"; workflow run 2): 19 migrations + seed.
      - Verified: 1 plant, 2 areas, 33 wash groups, 73 items, 6 formulas, 10 machines, 8 shifts, 0 users, 0 tables without RLS.
      - Advisors show by-design items only: RLS with no policy on the RPC-only `staff_sessions` and `alert_events`; definer RPCs callable by authenticated users that check roles inside.
  - **Displays (PRD D1 v1.6):** screens are configurable data (machine or area layout), so TVs can be added anywhere without code. Launch: washroom TV A = washers 1–3, TV B = washers 4–6, finishing 1 TV. No dryer TV (dryers are 5 steps away). NOW + NEXT only. **The washman taps** each washer start, one tap, PIN once per shift.
  - Security notes to carry forward:
    - snapshot `load_factor` per washer cycle;
    - store `production_date` on off-shift rows in the M2 RPCs;
    - invite-user must gate the `can_manage_staff` and owner role grants;
    - duplicate-PIN errors reveal which PINs are in use (accepted for now; PINs are attribution only).
- **M2 server side BUILT (2026-11-04; 791 pgTAP tests pass; security-reviewer PASS WITH NOTES):** 8 migrations `20261103212038…212055`.
  - Queue RPCs: create / reorder / update / cancel / set_status / get_queue.
  - Washer taps: `start_washer_load` / `undo_washer_load` / `get_washroom_board` (no PIN).
  - Entries: `record_soil_estimate` and `record_finished_goods` (staff session), `void_finished_goods`.
  - Reports: `get_shift_report` / `get_day_report` / `get_wash_group_pace`. Totals only; crew hours removed pending HR/legal review.
  - Direct operational writes revoked. Setup tables are editable through column grants and history guards; shift edits regenerate instances.
  - pg_cron nightly `generate-shift-instances`; after the cloud deploy, check `cron.job`.
  - Follow-ups:
    - L3: revoke anon table grants.
    - L4: column grants on `shift_crew_hours`, `display_messages` and `shift_instances`.
    - Per-plant `client_id` uniqueness.
    - Throttle queue and estimate writes.
    - Record in PRD v1.6 §4.7 the display read of the washer board and the owner/manager-only estimates.
  - Waiting on the owner: who enters estimates, setting `ships_next_morning` in the cloud.
- **PR #7 merged (2026-11-06 03:26)** (load-out, tasks, People shifts and load-out grant). deploy-db run 8 applied `20261106030529`. Everything built so far is live.
- **Redesign built (2026-11-06), PR #8 open:**
  - Home dashboard + Customize, bottom nav, More grid, Alerts tab (`get_my_alerts`; badge uses `get_my_alert_count(p_since)`).
  - Every screen restyled dark.
  - Spanish seeded names via `src/lib/seededNames.ts`.
  - Logo placeholder in `public/brand/` until the owner sends one.
  - deploy-db runs 9 and 10 applied `20261106034215` and `040455`. The cloud is fully up to date with the branch's migrations.
  - Not done: axe scan, 200% text run.
- **Third cloud upload (2026-11-06 03:09, deploy-db run 7, head 452d155):**
  - `20261106024855` (push delivery for every kind + washer idle), `025433` (load-out), `025957` (tasks), plus send-alerts redeployed (all builders).
  - PR #7 is open: load-out board and entry, tasks, People shift and load-out settings.
  - `20261106030529` (review tidy-ups) is on the branch, NOT deployed; review pending.
- **PR #6 merged (2026-11-06 02:49; CI on main green):**
  - Push alerts are on: VAPID public key in `netlify.toml`.
  - Owner Setup screens for machines and down reasons.
  - deploy-db run 6 applied `20261106022343` (holidays), `022557` (current shift only), `024122` (manager shift assignments) and `024452` (audit log, queue history and crew hours owner-only; who-entered stripped from new audit rows).
  - Old cloud audit rows still hold who-entered keys (owner-only now); scrubbing them waits on the owner.
  - On the branch, not deployed: `6466ef0` (push delivery for every kind + washer idle 15 min + alert_tick cron) and `c3be065` (send-alerts uses `claim_push_notifications`). Security review pending; deploy both together (deploy_functions=true).
  - In progress: load-out (B), then tasks (C).
  - The owner asked for a Google Stitch UI prompt: `research/stitch-ui-prompt.md`. A UI redesign comes after the Stitch designs.
- **PILOT VERSION LIVE (2026-11-06): PR #5 merged by the owner.**
  - deploy-db run 5 applied 36 migrations (latest `20261105171442`) and deployed `send-alerts` (ACTIVE, verify_jwt off) plus its secrets.
  - Security advisors: by-design items only.
  - Still owed: the owner pastes the VAPID public key from the run 42138682577 job summary, then set Netlify `VITE_VAPID_PUBLIC_KEY` and redeploy. Until then the alerts card says "not set up".
  - Next:
    - Setup screens for machines and down reasons;
    - managers limited to the current shift only (the views are still readable);
    - holiday closures;
    - then tasks, AA Linen time, the load-out list.
  - VAPID public key is in `netlify.toml` (`VITE_VAPID_PUBLIC_KEY`; public by design). The Netlify MCP can't set env vars (403).
- **Pilot build progress (2026-11-04…05, now merged in PR #5):**
  - Screens:
    - washer board `/control/washers`, with "Next in queue" shown once;
    - washer station `/station/washer/:machineId` (one-tap START, undo, offline tap queue with real tap time);
    - queue `/control/queue` (owner edits; managers can add rewash and move loads off a down washer);
    - machine down `/control/machines` (preset reason codes, translated);
    - estimates `/control/estimates` (compact list, bin/basket stepper, one PIN per batch, 10-minute reuse, offline outbox up to 6 h).
  - Device storage is scoped per account, with a guarded sign-out ("Send now / Keep for next time").
  - DB migrations `20261104163703…201022`:
    - machine_status_events and the `alert_events` `machine_down` rows (10-minute cooldown);
    - owner-only queue with the 2 manager exceptions;
    - loads_per_basket/bin and the 'bin' unit, seeded with the owner's numbers;
    - 33 group colors;
    - owner-only day report and pace;
    - PIN reuse 10 minutes;
    - `p_entered_at` (6 h) and `p_tapped_at` (30 min);
    - who-entered columns hidden from client reads (column grants).
  - Push notifications (2026-11-05):
    - DB: `push_subscriptions` (host allow-list, max 5 per user, rebind only with matching keys, kept out of audit), `memberships.notify_machine_down` + `set_alert_recipient` (owner only), `claim_push_alerts` (at most once), and a pg_cron `send-alerts` job every minute via pg_net + Vault (`send_alerts_url`, `send_alerts_secret`).
    - Client: `public/sw.js`, web manifest + icons, a notifications card with iOS Home Screen steps, and the People alert toggle.
    - L1: grants on the `net` schema can't be revoked as postgres; confirm in the cloud that the API exposes only `public` and `graphql_public`.
  - Spanish pass, plus an accessibility check at 200% text on the station and estimates: done. Owner to check the wording (Estimados, Contenedor/Canasta, ARRANCAR, Dañada/arreglada).
  - Checks: **1037 pgTAP** and **128 Vitest** tests pass. Security-reviewer, latest round (push layer): PASS WITH NOTES.
  - Left before the Monday pilot:
    - the `send-alerts` Edge Function; it needs the owner's OK for a Web Push library, plus VAPID keys (the private key as a function secret, `VITE_VAPID_PUBLIC_KEY` in Netlify);
    - checking Realtime with the column grants;
    - the owner's OK to run deploy-db on the cloud, then the PR and merge, in that order;
    - the owner creates the father's account.
  - Still waiting on the owner:
    - the manager screen matrix (then lock the views/reports server side);
    - who edits load factors;
    - tablecloths at 2 per bin;
    - the missing bin/basket numbers;
    - AA Linen questions.
- **Next, M1 part 2:**
  - invite-user and pair-device/revoke-device Edge Functions (create the edge-engineer agent first);
  - Custom Access Token Hook, pg_cron schedule, languages data migration for the cloud;
  - `suggested_pieces_per_load` and `shift_productivity` views.
- **Then M2:** staff-session write RPCs, then revoke the direct D8 inserts, then the dispatch-loop UI.
- **Process note:** the orchestrator subagent can't wait on its children in this harness, so meta runs pipelines directly (db-engineer → security-reviewer → architect).
- **Waiting on the owner (do not invent values):**
  1. Diamond Chemical's answer on Accu-Flow CloudView export: API, scheduled CSV/email, or none.
  2. Item list **received** (`research/item-catalog.md`). Still TBD there: napkin colors; baskets per load; pieces per load.
  3. Shift schedule **received** (`research/shift-schedule.md`). Business-day rule: owner rejected 14:00→14:00, alternative pending; still open: holidays. Also owner to do: GitHub ruleset on `main`.
  4. Which languages to enable beyond EN/ES. Creole can be added later as data plus a translation file. Also: voice-input test results on the real phones (iOS installed-app support and Creole recognition are unconfirmed).
  5. Screen locations: Wi-Fi strength and heat at each spot.
  6. Baseline tally of phone calls per shift.
- **Known debt and caveats:**
  - **PRD is v1.5**: v1.5 records the M1 implementation decisions; v1.4 entry staff + PIN (A8); v1.3 per-area shifts and day-level reconciliation; v1.2 accessibility/voice/languages; v1.1 the measurement model (wash loads, manager-only entry). See the PRD revision notes.
  - Supabase and Netlify prices in tech-stack.md came partly from third-party write-ups. Re-verify before buying.
  - The Accu-Flow CSV format is unknown. **Do not build the parser (F3) without a real sample file.**


## Archived: CLAUDE.md "Current state" as it stood before 2026-12-25 (verbatim)

- **2026-11-07…09 (live in the cloud unless noted):** PR #9 and #10 merged and deployed (task review, alert clearing, owner-only names, 6-digit sign-in with pepper and lockout, AA Linen customers and alert levels, entry PINs removed, back button). PR #11/#12 owner logo. PR #13 owner dashboard and off-queue start reasons. PR #15 (replaces #14, whose merge got stuck): phone/tablet/desktop layout, estimate categories, AA Linen switch, mats by basket. PR #16 estimates fill the washroom queue. Tests: **1713 pgTAP, 270 Vitest, 9 Playwright** (pilot specs, made-up local owner). Owner answers: `research/owner-answers.md` § 2026-11-07 to 2026-11-09.
  - Owner asked meta to merge PRs itself when ready. Branch protection on `main` is set (PR required, 0 approvals).
  - Rollout (owner): week 1 owner + Denise on the shared iPad; week 2 Denise on her phone; then Yasmary; then other managers one at a time. TVs and washer tablets last.
  - Sign-in: the owner signed in after deploy (`pw_v`=2). One manager account from 11-03 is still legacy (`pw_v` none): convert it on its next sign-in or reset, then set `SIGN_IN_LEGACY_UPGRADE=off`. Still owed: `SIGN_IN_TRUSTED_IP_HEADER` diagnostic, raise the Auth per-IP sign-in rate limit, run the advisors.
- **Built and live:** Sprint Zero, M1 part 1 (database), wash groups and formulas, M2 server and screens, pilot (PR #5), PR #6–#8 (alerts, load-out, tasks, People shifts, redesign). Last recorded deploy-db run: 10 (2026-11-06). Dated build log: `research/build-history.md`.
- **Owner answers by date (verbatim):** `research/owner-answers.md`: 2026-11-01, 11-02, 11-03 (sign-in, launch scope), 11-04, 11-05, 11-06, 11-07 to 11-09.
- **In progress / next:** access templates and per-person layouts (owner approved); finishing-goods entry screen (linens), not built; `Setup → Machines` rework (owner dislikes the layout); M1 part 2 items not confirmed built (pair-device/revoke-device, `suggested_pieces_per_load`, `shift_productivity`).
- **Waiting on the owner (do not invent values):**
  1. START on a running washer: confirm prompt (recommended) or hard block; cut the server undo window from 30 min to 2 min.
  2. Diamond Chemical Accu-Flow: owner says yes; sample file still needed. Never scrape the portal; no parser (F3) without a sample.
  3. Fulcrum load sheets: type or upload (dual option); sample export needed. Can Fulcrum export invoices?
  4. Pieces per load (sheets, coats) and the remaining factors: fill-in sheet `research/plantboard-fill-in-sheet.xlsx`.
  5. The roller's nightly cubby count: recorded in LinenTrack or on paper? (LinenTrack read vs. a nightly cubby-count screen.)
  6. What the owner doesn't like about the overall setup (unanswered; Setup → Machines question from 11-06 also open).
  7. Screen locations (Wi-Fi, heat); languages beyond EN/ES; voice-input test on real phones; baseline tally of phone calls per shift (#30).
  8. Managers' usual shifts ticked in People (asked before Monday 11-09; not confirmed).
- **Known debt and caveats:**
  - PR #9 review notes: L1 `app.audit` should strip `reviewed_by`; L2 tasks RLS broader than `get_tasks`; L3 `memberships` anon grants; L6 `alert_dismissals` retention; L7 no names on station or washer board; M1 PRD note + HR/legal note. Fix status is not recorded here; verify before widening the pilot.
  - Carry-forward: `revoke update` on `washer_cycles` (corrections are void + re-enter); Custom Access Token Hook must keep `app_metadata`; `net` schema grants (confirm the API exposes only `public` and `graphql_public`); duplicate-PIN errors reveal PINs (accepted). Full list in `research/build-history.md`.
  - PRD owed: v1.6 rewrite (A2, B, C1/C4, D1/D2, F, G1–G3, §4.4–4.9, §5.3, §4.7 display read); PRD is v1.5 until then. Supabase/Netlify prices come from third-party write-ups; re-verify before buying.
  - Process: the orchestrator can't wait on its children in this harness, so meta runs pipelines directly (db-engineer → security-reviewer → architect).
