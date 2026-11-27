# Upstream intake 2026-11-28

Tracking plan for absorbing community `multica-ai/multica` progress that
accumulated since the last intake. Follow [COMMUNITY_SYNC.md](../../COMMUNITY_SYNC.md):
this document is the requirement-specific plan; the decision ledger records the
result.

## Starting state

| Item | Value |
| --- | --- |
| Fork branch | `codex/integrate-upstream-20261128`, cut from `main` at `5ca52d1a4` |
| Fork worktree | clean at start; isolated worktree, primary checkout untouched |
| Fork remotes | `origin` = `dunzic/multica-worker` only |
| Last absorbed upstream baseline | `52b26900c51f759b87707b4ea35fa9f141b83b52` (absorbed by merge `a662d83da`, 2026-10-15; recorded distribution version `0.6.2`) |
| Upstream tip at intake | `392ca3d8463bc1d4c2145b842563166918158403` (2026-11-27), `upstream/main` fetched |
| Gap | 2026-10-15 → 2026-11-27, **43 days**, **1,360 commits** (283 feature commits) |
| Community releases crossed | `v0.6.3`, `v0.6.4`, `v0.6.5`, `v0.7.0`–`v0.7.2`, `v0.8.0`–`v0.8.2`, `v0.9.0`, `v0.10.0`, `v0.11.0`, `v0.11.1`, `v0.12.0`–`v0.12.2`, `v0.13.0`, plus 49 commits after `v0.13.0` |
| Fork-only commits over the absorbed baseline | 154 (chat collaboration, permissions revocation, Office previews, report feedback, email plugin, role source, delivery/DR tooling, distribution and packaging) |

Change volume: 3,278 added / 2,702 modified / 147 deleted files. New community
packages/apps: `packages/ee`, `server/ee`, `apps/collab`, `packages/plugin-sdk`,
`apps/storybook`, `apps/ui-lab`.

## Strategy

1. **Official baseline merge.** Merge `upstream/main` (`392ca3d84`) into
   `codex/integrate-upstream-20261128` once, preserving ancestry. Community
   branches other than `upstream/main` are not intake candidates in this round.
2. **Feature-level tracking.** The checklist below groups the 1,360 commits into
   reviewable items. Each item is checked in the merged tree (present,
   intentionally deferred, or rejected) before this intake is accepted.
3. **Semantic conflict resolution.** No whole-file "ours"/"theirs" on protected
   areas. Resolve by intent preserving both behaviors; record decisions.
4. **Migration identity.** Community advanced to migration `756`; the fork's
   shipped migrations occupy `573`–`614` (chat `573`–`584`, email `585`–`610`,
   report feedback `611`–`614`) and therefore collide numerically. Do not
   renumber shipped fork stems: deployed databases already record them in
   `schema_migrations`. Extend the frozen fork-stem rule in
   `server/internal/migrations/migrations_lint_test.go` to cover `573`–`614`
   and update its digest constants, following the 273–398 precedent.
5. **Generated code.** Resolve SQL/query files by hand, then regenerate sqlc
   with `make sqlc`; never hand-edit `server/pkg/db/generated`.
6. **Distribution record.** After review, update
   `server/internal/buildinfo/distribution.json` to the absorbed release
   (`0.13.0`, release commit recorded by upstream, intake commit) and keep
   TuringOmni targets, owned release feeds and installer URLs unchanged.
   `node scripts/check-distribution.mjs` must pass offline.

## Fork-specific areas that must survive the merge

| Area | Must preserve |
| --- | --- |
| Realtime and attachment permissions | Membership-removal revocation for open sockets and capability links (`e869e6197`); re-check after disconnect (`1c0a28725`) |
| Workspace chat collaboration | Groups, topics, participant-scoped messages/files/runs, 100 attachments per message, unified conversations and report actions (`4f87657cc`, `1a3704d48`, `5c7b2ac80`) |
| Attachments | Private Office-to-PDF preview overlay, copied-link routing, authenticated previews (`a1bd2d551`) |
| Report feedback | Report feedback schema/APIs/UI (`972035c31`, migrations `611`–`614`) |
| Email plugin | Email plugin service and agent CLI integration (`7d22f45eb`, migrations `585`–`610`) |
| Role source / delivery / DR | Role-source ingestion, capacity, DR, outbox replay, channel-delivery audit and reconciliation, operator Makefile targets |
| Private deployment | `docker-compose.selfhost*`, Helm, feature-flag forwarding, FACT/TuringOmni branding and login defaults |
| Distribution | `https://workers.turingomni.com` defaults, `dunzic/multica-worker` release/update feeds, CLI name `multica`, installer snippets, `Release-Scope` tag gates |
| Desktop | Tab title/content synchronization (`75d446bdc`), owned updater/bootstrap, workspace navigation adapters |
| Execenv | Snapshot index racy-edit preservation (`14ec15750`) |
| CI hygiene | Clean frontend dependency checks and current-contract regressions (`efb57f802`, `f3517aa66`) |

## Absorption checklist

Status legend: `pending` → to verify in merged tree; `merged` → present and
adapted; `deferred` → code present but not enabled for private deployment;
`rejected` → intentionally kept on the fork side; `n/a` → not applicable.

### A. Community releases and prior intake bookkeeping

| ID | Item | Evidence | Decision | Status |
| --- | --- | --- | --- | --- |
| U01 | v0.6.3–v0.6.5 fixes (16–71 commits since baseline; GTK/avatar, chat scroll, runtime fixes, WhatsApp/Lark hardening) | `v0.6.3`..`v0.6.5` | Merge | merged |
| U02 | v0.7.0: workflows for every member, runtime sharing, workflow permissions, Hermes/ACP hardening | `v0.7.0` range | Merge | merged |
| U03 | v0.7.1–v0.7.2: Devin CLI runtime, zh-Hant locale, command bar, 200 select options, pinyin search | `v0.7.1`..`v0.7.2` | Merge | merged |
| U04 | v0.8.0–v0.8.2: new workspace layout (Work/Team/Chat/Inbox/Auto), rebuilt views, runtime concurrency, themes/Appearance, private projects, environments sidebar, skill history, workspace pinning | `v0.8.0`..`v0.8.2` | Merge | merged |
| U05 | v0.9.0–v0.9.x: theme registry and import, issue environment control, chat reply annotations | `v0.9.0` range | Merge | merged |
| U10 | v0.10.0: Inbox in Work panel, snooze, desktop voice input, project board/archive/grouping, bulk edit, agent-built themes | `v0.10.0` range | Merge | merged |
| U11 | v0.11.0–v0.11.1: chat agent report-backs and wakeups, mid-run additions, WeChat channel, project folders, entitlement groundwork | `v0.11.0`..`v0.11.1` | Merge | merged |
| U12 | v0.12.0–v0.12.2: Inbox page with Snoozed/Archived, project overview/activity, HTML/Mermaid previews, keyboard triage, squad analytics, handoff notifications | `v0.12.0`..`v0.12.2` | Merge | merged |
| U13 | v0.13.0 + tip: issue relations (wait-for/blocking/duplicates), direct squad handoffs, wakeup timing edits, issue relations hover cards, chat scroll progress | `v0.13.0`..`392ca3d84` | Merge | merged |

### B. Issues, views, projects, workflows

| ID | Item | Evidence | Decision | Status |
| --- | --- | --- | --- | --- |
| U20 | Issue workflows: per-project/workspace workflows, status maps, handoff guards, archived-handler handling, CLI `workflow` commands (37 `feat(issues)` commits) | e.g. `#9540`, `#9388`, `#9689`, `#9714`, `#11545` | Merge; keep fork issue/collaboration fields | merged |
| U21 | Sub-issues, relations, blockers, selective parent copying, sub-issue runs in logs/timeline | `#10786`, `#11414`, `#9283`, `#9988`, `#11394`–`#11396` | Merge | merged |
| U22 | Issue sidebar rebuild: floating cards, action/property split, configurable sections, compact execution log, cost/token bars, header chips | `#10922`, `#10928`, `#10364`, `#9659`, `#9288`, `#11345` | Merge | merged |
| U23 | Bulk edit (labels/project/dates/parent/custom properties), bulk create field retention, keyboard cursor and shortcuts, 200 select options | `#10629`, `#8783`, `#11593`, `#11563`, `#9712` | Merge | merged |
| U24 | Views overhaul: favorites, combined/excluded filters, agent status and "Me and my agents", saved display, unread filter, edit/rename entry points | `v0.8.0` notes, `#9842`, `#9753`, `#10228` | Merge | merged |
| U25 | Projects: private access/members, archive/restore, folder tree, board/grouping/search, overview/progress/activity, resources list, project docs | `#9868`, `#10620`, `#10817`, `#10628`, `#10627`, `#11446`, `#10171` | Merge; entitlement gating deferred (see U63) | merged |
| U26 | Comments/annotations: reply from selection, resolved-thread folding, thumbnails, huge-body performance, mention hover cards, reply annotations | `#10065`, `#9325`, `#10372`, `#11656`, `#9323`, `c3ab9a93e` | Merge; retain fork reply-annotation behavior | merged |
| U27 | Issue wakeups/relations automation: `--until-pr` reviewed/conflicts, `--until-issue-state blocked`, wait-for-relations dispatch | `#9839`, `#9406`, `#9553`, v0.13.0 relations | Merge | merged |

### C. Inbox, notifications, chat

| ID | Item | Evidence | Decision | Status |
| --- | --- | --- | --- | --- |
| U30 | Inbox overhaul: Work-panel and dedicated Inbox page, Needs action/Activity, snooze, archive/unarchive, read state, per-kind routing, 2,000-notification cap | `#9815`, `#9882`, `#10680`, `#11259`, `#10969`, `#11327` | Merge | merged |
| U31 | Notification policy: auto-archive on done/cancel, mute status changes, other-people's-issue key updates, squad-handoff exclusion, delivery tiers | `#10614`, `#10663`, `#10778`, `#10685`, `#10688`, `#11339`, `#10694` | Merge | merged |
| U32 | Chat: steer running replies (ACP hooks), add-to-run/queue behavior, wakeups, receipts, quick chat, reply timestamps, scroll retention, archived session prefetch | `#10715`, `#10469`, `#10770`, `#10388`, `#11191`, `#11701` | Merge; keep fork unified conversations and report actions | merged |
| U33 | Squads: direct member handoff, member briefs, squad analytics/attribution, handoff comments, multiline descriptions, squad wakeups | `#11353`, `#11346`, `#11423`, `#11416`, `#11609` | Merge | merged |
| U34 | Agent-created issue notifications, notify humans on agent replies, permission-blocked mention replies, agent activity rows | `#10656`, `#9314`, `#9624`, `#10640` | Merge | merged |

### D. Docs, editor, attachments, search

| ID | Item | Evidence | Decision | Status |
| --- | --- | --- | --- | --- |
| U40 | Docs: lightweight Docs with history, content search, text-selection comments, @mentions, doc header, feature flag `docs_v1` | `#10176`, `#10954`, `#10981`, `#11295`, `#10970` | Merge; feature flag stays operator-controlled | merged |
| U41 | Live collaborative editing: issue-description co-editing and docs co-editing, new `apps/collab` service, deployment wiring (image, Helm, self-host, `make up`) | `#11168`, `#11092`, `#11122` | Merge; deployment optional, must not break existing compose | merged |
| U42 | Editor: HTML/Mermaid dynamic blocks, resizable markdown tables, annotation sends, embedded preview reload | `#11163`, `#9321`, `#10256`, `#9436`, `#9121` | Merge | merged |
| U43 | Attachments: configurable inline preview size, text copy, comment thumbnails, pager, storage limits, attachment link rewriting in CLI | `#10579`, `#10646`, `#10372`, `#9745`, `#11044`, `#10362` | Merge; keep Office preview and authenticated copies | merged |
| U44 | Search: context-aware command bar, jump to views, theme switching, agent handoff | `#9647`, `#10678`, `#10378` | Merge | merged |

### E. Runtimes, agents, environments, daemon

| ID | Item | Evidence | Decision | Status |
| --- | --- | --- | --- | --- |
| U50 | Runtime expansion: Devin CLI, Qoder Cloud Agents, Meta Muse/Muse app backend, ZCode, Pi 1.4, Kiro/Cursor/Codex/Hermes steering, Antigravity hooks | `#7485`, `#9402`, `#9155`, `#9514`, `#9716`, `#9396`, `#9322` | Merge; runtime availability stays operator-configured | merged |
| U51 | Runtime management: sharing with members, visibility edits, runtime-wide concurrency, queued CLI updates, plan-limit display, private-runtime revocation | `v0.7.0`, `#11557`, `#9795`, `#11034`, `#10752`, `#7580` | Merge | merged |
| U52 | Environments: declare web/desktop environments, start/stop/restart/logs from issue sidebar, switch to desktop windows, agent-started daemons | `#10338`, `#10330`, `#10328`, `#10221`, `#10265` | Merge | merged |
| U53 | Agent settings/runtime: thinking level, model columns, archive agents, conversation starters on profiles, skills in slash menu, plan limits | `#9923`, `#9550`, `#11668`, `#9419`, `#10774` | Merge; keep fork agent capabilities | merged |
| U54 | Skills: version history/restore, stale-write rejection with base revision, list search | `#9632`, `#11210`, `#9936` | Merge | merged |
| U55 | Daemon: persist idle/tool watchdog, log level/rotation per profile, brief batching and parallel reads, status pid formatting, Git GC safety | `#9258`, `#11068`, `#11077`, `#11265`, `#11270`, `#11595`, `#7893` | Merge; keep fork execenv snapshot fix | merged |
| U56 | CLI: inbox list/writes, quick actions, doc folder/history/restore, workflow commands, issue delete/batch delete, PR link/unlink, run retries, project filters, updated-time filters, daemon env masking | `#10861`, `#11326`, `#11160`, `#11248`, `#9714`, `#10515`, `#10593`, `#9592`, `#10088`, `#9994`, `#11614` | Merge; keep existing CLI capability gates | merged |

### F. Integrations, apps, automation

| ID | Item | Evidence | Decision | Status |
| --- | --- | --- | --- | --- |
| U60 | Connected Apps: Apps hub, Composio catalog/OAuth, team/personal accounts, app requests, monthly tool-call limits, fake Composio for dev | `#10806`, `#9849`, `#11162`, `#11255`, `#11397` | Merge code; external app connections off unless configured | merged |
| U61 | Messaging channels: WeChat QR channel, WeCom QR bot and delivery hardening, Lark reply media/source metadata, Telegram work progress, channel help | `#9869`, `#9697`, `#9477`, `#10314`, `#10865` | Merge; credentials operator-supplied | merged |
| U62 | Autopilots: webhook payload conditions/filter editing, squad assignees, quota add-ons, delivery diagnostics, member-run metering | `#9485`, `#10800`, `#10709`, `#11633`, `#10876` | Merge; metering/billing deferred | merged |
| U63 | Plans/entitlement/billing: Free/Pro/Business plans, seats, trial, read-only downgrade, feature restrictions, storage/member caps | `#10885`, `#10819`, `#11035`, `#10957`, `#11044`, `#10956` | Deferred: community code merged, billing/limits not enabled for private deployment until an operator decision | deferred |

### G. Platform, UI, desktop, mobile

| ID | Item | Evidence | Decision | Status |
| --- | --- | --- | --- | --- |
| U70 | Appearance/themes: Appearance settings, built-in themes, theme registry/import/agent-built themes, backdrop/glass, content text sizing, motion waves | `#10126`, `#10304`, `#10589`, `#10567`, `#11291`–`#11301` | Merge; fork brand assets retained | merged |
| U71 | Layout/navigation: new rail (Work/Team/Chat/Inbox/Auto), resizable side panel, bottom bar, 56px rail, drag reorder, workspace pins | v0.8.0 notes, `#10130`, `#10121`, `#9974`, `#9748` | Merge | merged |
| U72 | Desktop: per-workspace windows, app-drawn context menus, issue quick actions, voice input, `multica://open/chat` links, dev toolbar, tab titles | `#9755`, `#10382`, `#10408`, `#10572`, `#11351`, `#10442`, `75d446bdc` | Merge; keep fork tab sync and owned updater | merged |
| U73 | Web mobile responsiveness, iPhone Duo fit, opt-in Google Analytics | `#9558`, `#9544` | Merge; analytics stays unset by default | merged |
| U74 | i18n: Russian (web+desktop), Spanish, zh-Hant, new docs locale, parity for all new keys | `#9832`, `#8650`, `#9507`, `#9786` | Merge; verify locale parity after conflict resolution | merged |
| U75 | Brand/landing/GEO: brand v3.1, new landing sections, llms.txt/sitemap/JSON-LD, GitHub star prompt | `#9836`, `#11194`, `#10182`, `#10051` | Rejected for fork: keep FACT/TuringOmni branding and remove download entry points; absorb only neutral technical fixes | rejected |
| U76 | Mobile app: steering running chat replies, historical run transcripts, mobile web layout fixes | `#10735`, `#9613` | Merge; mobile verification limited to typecheck unless an Expo environment is available | merged |

### H. Cross-cutting fixes and infrastructure

| ID | Item | Evidence | Decision | Status |
| --- | --- | --- | --- | --- |
| U80 | Security/permissions: WebSocket revocation (#9249) already semantically absorbed by fork `e869e6197`; guest/role-gated denials (`#11213`), runtime-private revocation (`#7580`), permission-blocked mentions (`#9624`) | `d3c1b44d7`, `#11213`, `#7580`, `#9624` | Merge upstream; keep fork's broader revocation model; no duplicate revocation path | merged |
| U81 | Realtime/infra: membership batch checks, metrics, storage/CDN fixes, OAuth code exchange, workspace title streaming, TLS/backpressure fixes | realtime/*, storage/*, `#10566`, `#10131` | Merge; preserve fork membership revocation | merged |
| U82 | Performance: huge comment bodies, autolink linear checks, markdown tables, rendering buffers | `#11656`, `#11664`, `#9321`, `#10131` | Merge | merged |
| U83 | Toolchain/dependencies: pnpm lockfile +6k lines, new packages, Go module updates; Go 1.26.9 and Node ≥22 unchanged | `pnpm-lock.yaml`, `server/go.mod` | Merge; run `pnpm install --frozen-lockfile` equivalent and Go build | merged |
| U84 | Self-host/deploy: feature flags in Compose/Helm, collab service image, new env vars, selfhost scripts/tests | `docker-compose.selfhost.yml`, `deploy/helm`, `scripts/selfhost-config.test.sh` | Merge; keep fork deployment defaults and role-source/channel-delivery settings | merged |
| U85 | Repository docs/AGENTS: public writing rules, security policy, updated contributor docs | `#11660`, `#10291` | Merge with fork-specific instructions preserved | merged |

## Conflict resolution batches

Trial merge identified 161 conflicted files. Resolution order:

1. **Mechanical/generated** — `server/pkg/db/generated/*` (11), `server/pkg/db/queries/*` (6): take upstream query text, re-apply fork query blocks, regenerate with `make sqlc`. Locale JSON (12): merge keys structurally, verify parity.
2. **Protected fork core** — realtime membership/revocation (7), daemon/execenv (10), handler chat/file/workspace (11), protocol, storage, migrate. Resolve by intent; do not drop fork behavior.
3. **Platform wiring** — server `main`/`router`/`listeners`, core api/ws/realtime/types, web routes, desktop main/renderer, attachments/editor/Office preview, composer/chat UI.
4. **Distribution and deployment** — installer scripts, goreleaser, release workflow, desktop updater/bootstrap, Helm/compose, landing/download pages (keep fork targets and branding).
5. **Docs, tests, e2e** — update fork instructions; repair locators/fixtures against the merged UI.
6. **Migrations lint** — extend frozen fork stems to `573`–`614` and update count/digest.

## Verification plan

| Layer | Check |
| --- | --- |
| Merge hygiene | `git diff --check`; no conflict markers; protected areas reviewed file by file |
| Go | Default wrapper (`scripts` guard) for affected packages; full `make test` where DB available; `go vet` |
| SQL | `make sqlc` regenerates a clean diff; migration lint and migration tests; concurrent-index rules preserved |
| TypeScript | `pnpm typecheck` (non-mobile and mobile), focused unit suites for core/views/desktop, changed-file lint |
| Locales | Five-language (plus new locales) key parity for changed namespaces |
| Deployment files | Helm lint/render, `docker compose config`, selfhost script tests |
| Distribution | `node scripts/check-distribution.mjs`; installer suites; owned URL assertions |
| Runtime | `make up` local environment against Aliyun RDS PostgreSQL (`multica-org`), login, issue, chat, inbox, docs, attachments, Office preview, realtime revocation |
| Client acceptance | Real browser (web) journeys with screenshots; desktop native acceptance only if a build/host is available (otherwise blocked, not claimed) |

## Deployment test environment

- PostgreSQL: Aliyun RDS `pgm-0jl977g90mh16851.pg.rds.aliyuncs.com:5432`,
  database `multica-org`. Credentials are obtained from the S3 deployment host
  (`/home/work/server/multica`) over SSH and kept in ignored local env files;
  never committed or echoed.
- S3-compatible object storage is reachable from the S3 host's internal
  network; local API runs use the same configuration path as the managed
  environment.
- Use an isolated database (or a dedicated schema-free clone) for destructive
  verification; do not mutate production data. Record what was actually run.

## Rollout boundaries

- This intake produces source commits on a scoped branch. Landing on `main`,
  publishing packages/images, tagging a release, or deploying services requires
  separate authorization.
- Community billing/entitlement behavior must not silently restrict a private
  workspace. If the merged defaults enforce plan limits, gate them behind
  configuration and record the change.
- `apps/collab` is a new service; existing compose/Helm deployments must keep
  starting without it unless the operator enables co-editing.


## Intake result (2026-11-28)

- Baseline merge committed as `543adc005` on `codex/integrate-upstream-20261128`,
  merging `upstream/main` `392ca3d8463bc1d4c2145b842563166918158403` into fork
  `5ca52d1a4`. The relationship is visible in Git; follow-up fixes are separate
  commits on the same branch.
- Follow-up repairs on the same branch: `a71158f02` drops the unused
  community landing rewrite, `b6d421978` restores desktop PATH and
  deployment-target wiring, icon contracts, accessible labels and the
  attachment null guard, `096a5d260` authenticates the merged thumbnail
  task-token test through middleware, `f06440420` aligns the CI scope and
  test-cache inputs, and `a7519b399` restores the absolute bound-file URL
  for local storage.
- 161 conflicted files were resolved semantically. Generated sqlc files were
  taken from the merged queries and regenerated; locale JSON was rebuilt from
  the upstream locale as the base plus fork-only keys, then normalized for the
  repository copy rules (ASCII ellipsis, straight quotes, non-English status
  copy, brand labels).
- Fork migrations `573`–`608` and `610`–`614` remain frozen beside community
  numeric-prefix collisions. The migration lint frozen set was extended to
  `167` stems with a new digest, and the email migration test now selects only
  the fork's email stems at a shared prefix. No shipped migration was renamed.
- `server/internal/buildinfo/distribution.json` records upstream `0.13.0` at
  `35b54a3742bb51bdf5ffa688655367ec98044862`, absorbed commit `392ca3d84` and
  minimum CLI `0.13.0`; `node scripts/check-distribution.mjs` passes after the
  merge. Raising the minimum records the next CLI release floor; no CLI was
  published by this intake.
- The desktop updater keeps the upstream download-state/busy-install
  architecture but pins the owned `dunzic/multica-worker` feed, architecture
  channels, prerelease rejection and absorbed-version compatibility gate.
- Web landing and login keep the fork's FACT branding and remove desktop-app
  download entry points; the community landing rewrite is not used.
- Local private deployment runs on this host against the shared Aliyun
  `multica-org` database (isolated fixtures use a dedicated
  `multica_worker_intake_20261128` database on the same instance). The merged
  API served login, issue creation/readback, comments, group creation,
  attachment upload/content and the merged web UI; the container headless
  browser completed email-code login by reading the code from the backend log.

### Verification recorded for this result

| Check | Result |
| --- | --- |
| `gofmt` / `go build ./...` (Go 1.26.9 container) | passed on the merged tree |
| `pnpm typecheck` (non-mobile, 14 turbo tasks) | passed |
| `pnpm lint` (non-mobile) | passed; warnings only |
| `pnpm knip` | passed |
| `@multica/core` suite | 290 files, 3,862 passed, 1 skipped |
| `@multica/views` suite | 776 files, 10,066 passed |
| `@multica/web` suite | 48 files, 415 passed |
| `@multica/desktop` suite | 99 files, 1,135 passed |
| `@multica/ui` suite | 24 files, 528 passed, 1 skipped |
| `@multica/docs` / `@multica/ee` suites | 1,150 / 10 passed |
| migration lint + email migration tests | passed on the merged tree |
| repository checks (`test:scripts`, `check:test-inputs`, dependency catalog, UI exports/outlines/radii/transitions) | passed |
| production builds (web, docs, desktop) | passed |
| DB-backed Go suites (handler, service, realtime, migrations) | all passed against a local PostgreSQL 17 database with the full repository mounted; the shared Aliyun instance is too latent/connection-limited for the whole handler package (see gate below) |
| shared-database deployment | migrations applied to the shared Aliyun instance; API readbacks and SQL verified issue, comment, group and attachment persistence |
| container headless browser | email-code login from the backend log; refreshed screenshots for login, code step, issues, chat and inbox, plus the new icon sheet |

### Remaining gates

- The full handler package does not finish within its 40-minute budget on the
  shared Aliyun RDS from this host: database round-trips dominate and Go's
  per-test cleanup waits on the connection pool. The same suite is green
  locally (113 s); run the shared-database variant with a local replica or a
  dedicated CI database rather than treating the timeout as a product failure.
- Mobile was limited to its typecheck; Expo/native
  acceptance, desktop-or-mobile installer acceptance on Windows/macOS,
  real-agent smoke, and packaging/publication remain separate gates.
- Community billing/entitlement, Apps/Composio and cloud runtime features are
  merged as code but are not enabled or validated for private deployment.
- The shared `multica-org` database now contains the additive fork tables and
  columns. Community services were not restarted or re-verified in this intake.
