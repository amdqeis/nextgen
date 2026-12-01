# PAAREDI rebuild plan

Rebuild the Nextgen repository as a Vue 3 application backed by a Rust API. The first working slice is a petugas RW signing in, finding a record in their own RW, and making a validated edit. Release scope then expands to all workflows in the PAAREDI PRD, including Excel compatibility and audited restore.

## Sources and decisions

| Source | How it applies |
| --- | --- |
| User request | Plan the rebuild in Rust and Vue. Use Framer Motion-style interactions and loading animations, apply Emil Kowalski’s skills and Impeccable, and cap the work at 20 loops. |
| Repository PRD and Flask code | Use the PRD as the target for roles, routes, API, reporting, workbook compatibility, and release acceptance. Use Flask to confirm legacy behavior and file formats. The Vue request supersedes Next.js and React-specific implementation instructions. |
| `DESIGN_SYSTEM_V3_RESEARCH.md` | Treat RULE-024–035 as design guidance. Carry forward the approved RULE-001–023 where applicable. Starter colors and measurements are candidates. The attachment’s directions to ship code and screenshots apply to a future implementation, while this task delivers the plan. |
| Visual source gap | The PRD describes Silver Mist V3, but its linked `DesignSystem/` master, tokens, and iconography are missing from the checkout. Obtain the approved source or record an explicit replacement decision before claiming exact token, navigation, or motion parity. Engineering and provisional layouts can proceed in parallel. |

The PRD’s chosen initial deployment is a fresh database. Keep the Flask deployment and database available during staging. Account provisioning is deliberate, and any later legacy data recovery uses the authorized restore workflow. Use synthetic records during development and anonymized, approved operational workbooks for release acceptance.

## Architecture

| Area | Proposed implementation |
| --- | --- |
| Frontend | `apps/web` uses Vue 3, TypeScript, Vite, and Vue Router. Use route-level code splitting and an API client typed against a checked-in OpenAPI contract. Render the login portal and application shell from static assets. Use same-origin API requests and keep private caches in memory and scoped to the active session. Clear them on logout, expiry, role change, or forced password reset. |
| Motion | Use **Motion for Vue** (`motion-v`), the Vue package from Motion, formerly Framer Motion. Use Vue-native primitives for interactive enter/exit and gestures. Use CSS for simple press, focus and predetermined loading effects. Verify package features, reduced motion, peer dependencies, and bundle size in the first UI spike. |
| Backend | `apps/api` uses stable Rust, Axum, Tokio, Serde, and SQLx. Separate HTTP handlers, authorization policy, services, repositories, and Excel processing. Own validation, access rules, report calculations, and transactional writes in Rust with PostgreSQL. |
| Storage and services | PostgreSQL 17 stores records, users, audit history, operation ledger and revision counters. Redis 8 stores opaque sessions, rate limits and OTP challenges. SMTP via Lettre handles password resets. Use bcrypt for existing backup compatibility and bound concurrent hashing and XLSX processing. |
| Delivery | Package the Vue build into a non-root static web image and the Rust binary into a separate non-root API image. Use Caddy for same-origin Vue history fallback and `/api/v1/*` routing. Keep PostgreSQL and Redis internal. Pin toolchains, lockfiles, and deployment image digests. |

No public registration. `USER` sees account status and profile only. `RW1`–`RW12` act within their own district. `ADMIN` manages all districts and permitted operator accounts. `SUPERADMIN` also manages administrators, backups, restores and audit. Apply scope in SQL before lookups, counts, pagination, charts and exports. Preserve the PRD's cookie, session rotation, CSRF, origin checks, forced password changes, OTP, and last-superadmin controls. Recheck authority on writes and mark private responses `Cache-Control: no-store`. Preserve audit entries after account changes, and exclude personal data and authentication secrets from logs and audit payloads.

## Design and interaction

Use Impeccable’s **Operate** mode for the login portal and internal workspace. The portal leads with PAAREDI, a short Indonesian description, and the `Masuk` form. Data Anak leads with the scoped search and table, with `Tambah anak` as the dominant action for permitted roles. The dashboard leads with RW context, actual record or document status, and shortcuts to data entry and reports. Give the largest region to the primary task. Charts use labels, units and dates, with underlying values available in an accessible table.

Use Silver Mist’s silver-gray canvas, charcoal text, matte surfaces, and cream selection accent from the PRD. Treat the attachment’s sample green palette as illustrative. Build primitive, semantic, and component tokens from one DTCG-compatible source and generate CSS variables. Use the PRD type stack, a 4px spacing scale and tabular numbers. Make compact table density optional while retaining 44px targets for interactive controls. Validate light and any approved dark or high-contrast modes with actual component states.

Prototype **one adaptive navigation component** with a matte floating desktop rail that expands from icons to labels, and a narrow-screen dock with a labeled drawer for overflow. This is the proposed reconciliation of the PRD dock and the attachment’s desktop-sidebar guidance. Keep the top of each page available for title, RW context, filters and the primary action. Verify the rail and dock against the missing V3 source before locking placement. Use container queries and let wide tables scroll locally. Preserve focus, accessible labels and access to the final control above the dock.

Document anatomy, variants, keyboard behavior, tokens and applicable states for the button, field, data table, filter, dialog, side navigation, toast and loading indicators. Use separate fixtures for first-use empty, no matching results, loading, stale refresh, validation error, network failure, unauthorized or expired session, and success. Preserve unsaved form inputs on recoverable failure.

### Motion and loading

Timing values below are initial tuning targets. Carry forward approved values when the source is available. Use Emil’s `animate`, `animation-performance` and `review-animations` guidance for the implementation reviews.

| Interaction | Behavior | Reduced motion |
| --- | --- | --- |
| Frequent search, filtering, sorting and keyboard navigation | Update immediately. Keep focus stable, cancel or ignore superseded responses, and retain previous rows during refresh. | Same behavior with a static status indicator. |
| Press, menus and dialogs | Press to scale 0.97 in about 140ms. Scale anchored popovers from their trigger with a short ease-out. Use restrained 180–260ms Motion transitions for occasional dialogs and drawers. Handle interruption and restore focus reliably. | Instant movement with visible focus and state. A short opacity-only transition is optional. |
| Initial table or chart load | Reserve final geometry with structured skeletons. Use a subtle CSS opacity pulse only while appropriate. Start with a 150ms reveal delay to avoid flashing on quick responses. Show an accessible busy label and replace the skeleton as soon as data arrives. | Static skeleton and the same text status. |
| Login, save and Excel operations | Use a stable-width button and inline pending status. For preview and restore, show the real current phase. Use determinate progress only when measured. Preserve context on failure, allow safe retries, and reflect success after API confirmation. | Static indicator and announced phase changes. |
| Slow or failed requests | Replace looping animation with a static explanation after a proposed 8 seconds of waiting. End the pending state on completion, failure, cancellation, or timeout. For ambiguous write outcomes, check status before retrying. | Same text and recovery actions. |
| Directional steps and validation | Use directional motion for occasional import or restore steps and stable focus during errors. Keep visible messages, field links, and error announcements even when an approved shake is used. | Step content switches immediately, with the same visible and announced errors. |

Prefer opacity and transforms. Keep the app shell and primary actions usable during transitions. Keep tooltip delay grouping and measured accordion height where those components are used. Reserve velocity-aware springs and drag resistance for interactions that need them. Avoid layout animations on each table row and measure motion on a throttled device while requests are in flight.

## Delivery loops

Each loop delivers one reviewable slice. Run its exit check and record evidence or the blocker before advancing. Count any corrective rerun as a loop and combine independent checks within a loop. The table gives the intended sequence if every loop exits on its first pass. Stop when done or after loop 20, whichever comes first. At the limit, record accepted work, failed and unrun checks, and the next unresolved item. A blocked acceptance gate prevents release.

| Loop | Deliverable | Exit check |
| --- | --- | --- |
| 1 | Baseline inventory, PRD-to-test map, Vue architecture decision and navigation source review | Confirm routes, role permissions, workbook variants and environment dependencies. Record visual-source gaps and explicit decisions. |
| 2 | Vue and Rust workspaces, lockfiles, local PostgreSQL/Redis, typed API contract and CI skeleton | Clean setup boots. Vue build, Rust tests, and liveness/readiness checks run. Validate Motion for Vue in a small interaction. |
| 3 | Versioned PostgreSQL schema and one-time administrator CLI | Empty database initializes. Repeating startup preserves records and credentials. Exercise schema constraints and health dependency failures. |
| 4 | Authorization and session foundation | Scope and account hierarchy tests cover all roles and direct endpoint access. Test cookie, rotation, CSRF and expiry behavior. |
| 5 | Silver Mist tokens, primitives, navigation prototype and loading component contracts | Render portal and table states with genuine Indonesian copy. Compare both sidebar widths, narrow dock, zoom, focus and reduced motion. |
| 6 | Portal, login/logout, forced password change and USER account status | Run browser tests for valid and invalid login, direct navigation, restricted first login, logout and session expiry. |
| 7 | Data Anak list, detail, filters, sorting and pagination | Test stable ordering, real scoped totals, empty results and direct links. An RW operator receives no other RW records or counts. |
| 8 | Create, edit and delete flows with audit | Complete the first end-to-end workflow. Verify field errors, 409 on concurrent edits, scoped writes and a safe delete confirmation. |
| 9 | Dashboard, age groups, KB and chart endpoints plus Vue screens | Golden data yields consistent totals across charts and accessible tables. Check birthday, leap-day, reference-date and interval boundaries. |
| 10 | XLSX template, filtered data export, age and KB exports | Verify sheet names, merged cells, header positions and values, plus complete exports across multiple pages. |
| 11 | XLSX import preview and commit | Verify leading-zero NIK, 1900/1904 date systems, duplicate acknowledgements, bounded processing, atomic failure and single-commit retries. |
| 12 | Account management and SMTP reset | Exercise hierarchy, temporary passwords, last-superadmin protection and session revocation. Validate OTP expiry, rate limits and test delivery. |
| 13 | SUPERADMIN child and account backups plus audit screens | Verify exact legacy workbook format, access controls and private downloads. Hashes appear only in the designated backup file. |
| 14 | Preview and restore for both datasets | Verify revision conflicts, owned and expiring previews, explicit confirmation, snapshot failure, atomic replacement, sequence recovery and session invalidation. |
| 15 | Integration hardening and operational workbook review | Test absent dependencies, retry after connection loss, concurrent privilege changes and spreadsheet round trips. Get operator acceptance of an approved workbook of each available type. |
| 16 | Motion and loading review using Emil’s skills | Inspect pending, refresh, failure, interruption and reduced-motion behavior on rendered flows. Capture and resolve a before/after findings table. |
| 17 | Impeccable audit and antislop review | Inspect screenshots and interaction at 320, 390, 768, 1024 and 1440px, both rail modes, with keyboard and 200% zoom. Score against the attachment rubric and address zero scores. |
| 18 | Reproducible candidate images and deployment workflow | CI builds and smoke-tests the image pair with fresh migrations. Only `production` pushes can deploy. Test HTTPS and readiness in isolated staging. |
| 19 | Production readiness and rollback rehearsal | Verify SMTP, registry, permissions, backups, availability, and the pinned image rollback. Record the escalation path if new writes already exist. |
| 20 | Release decision and handoff | Review every applicable `AC-*` item, actual test results, screenshots, workbook acceptance, image digests and remaining blockers. Record approval status and stop. |

## Release evidence

- Run locked Rust formatting, Clippy, unit and service integration checks, plus Vue typecheck, lint, build, component tests and Playwright. Test production Compose configuration alongside a real staged startup with PostgreSQL and Redis. Capture test counts, failures and skips.
- Use Impeccable for interaction and visual review as each surface is built, then run the final rendered audit and detector. Keep component snapshots and synthetic fixtures. Use the attachment’s 12-dimension rubric with a proposed gate of zero scores resolved and partial scores reviewed. Use WCAG 2.2 AA checks, including keyboard, focus, contrast and announcements.
- Measure performance in the browser during staging, including layout shifts while content loads. Track field p75 goals of LCP ≤2.5s, INP ≤200ms and CLS ≤0.1 when enough production data exists. Label staging measurements as lab results.
- Rehearse cutover on a separate Compose project and database. Switch Caddy after authorized smoke tests, keep the previous image pair and upstream available, and use backward-compatible schema changes for normal rollback. If reverting to Flask after Vue/Rust has accepted writes, pause writes and negotiate explicit data recovery before switching.
- Use repository [acceptance criteria](prd/06-acceptance-criteria.md) as the release checklist. Record the approved design source, anonymized workbook evidence, SMTP and VPS verification, and acceptance owner. The new application, visual audit, and deployment are planned work.

## References

- [PAAREDI PRD](prd/README.md), [access and security](prd/03-rbac-security.md), [Excel contract](prd/04-excel-compatibility.md), [API and delivery](prd/05-technical-requirements.md)
- User attachment `DESIGN_SYSTEM_V3_RESEARCH.md`, especially RULE-024–035 and the acceptance scorecard
- [Emil Kowalski’s skills at the revision reviewed](https://github.com/emilkowalski/skills/tree/64eb3deb9a5fbfa041faf783e0bc3fd635872e9c/skills)
- [Impeccable at the revision reviewed](https://github.com/pbakaus/impeccable/tree/b49177d32788f2dc585c42831d845dacf1ebed2c)
- [Motion for Vue](https://github.com/motiondivision/motion-vue) and [motion-v package](https://www.npmjs.com/package/motion-v)
