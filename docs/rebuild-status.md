# Rebuild handoff

The Rust and Vue implementations are available in `apps/api` and `apps/web`. The [development guide](rebuild-development.md) covers the local stack, verification, staging and release. The Flask source and deployment remain available for the staged transition.

## Delivery review

| Loop | Result |
| --- | --- |
| 1 | The repository PRD supplied the feature, security and workbook baseline. The requested Vue stack replaces its Next.js implementation. |
| 2 | Vue, Axum and the generated OpenAPI types build with locked dependencies. |
| 3 | A fresh PostgreSQL 17 database migrated and the first administrator bootstrapped in local Compose. |
| 4 | Rust tests checked role logic for all 12 RW roles, USER, ADMIN and SUPERADMIN. Integration checks covered RW isolation, CSRF and missing permissions. |
| 5 | Silver Mist tokens, light theme, expandable rail, mobile dock and inline/structured loading are implemented. Exact parity needs the original V3 assets. |
| 6 | Playwright covered login, forced password change and logout. The UI implements profile and unassigned USER status. |
| 7 | The browser and API checks verified scoped record search and lookup. The records screen includes filters, sorting and pagination. |
| 8 | Playwright verified a persisted edit, stale-version rejection and delete cancellation. Test setup and cleanup exercised creation and deletion on the API. |
| 9 | The API tests exercised group totals and report membership with an explicit reference date. Dashboard, age/KB summaries and chart views are wired to PostgreSQL. |
| 10 | The Rust tests checked the nine-column template. Integration checks downloaded a filtered export and KB report. |
| 11 | A workbook exported by the API imported successfully after duplicate acknowledgement. Repeat commit returned a conflict. Rust tests covered the date epochs, formula rejection and scope errors. |
| 12 | Account administration and SMTP reset are implemented. A local reset request returned 503 without SMTP configuration. Sending and receiving a real code remain unverified. |
| 13 | The integration scenario downloaded child and account backups and checked that an RW operator could not create a backup. |
| 14 | Both restore types completed in a disposable database with a private snapshot volume. Account restore revoked the session and required a password change at next login. |
| 15 | Local integration checks passed with synthetic workbooks. Operational workbook acceptance and the full PRD scenario matrix remain open. |
| 16 | The browser verified an inline loading state, request failure recovery and menu focus return. Motion for Vue respects the user's reduced-motion preference. |
| 17 | Rendered login and records screens were inspected. Chromium checked records layout at 320, 390, 768, 1024 and 1440px and both desktop rail modes. The Impeccable detector flagged the PRD-specified Inter stack. A complete WCAG and performance audit remains open. |
| 18 | The non-root image pair and isolated Docker Compose candidate passed both Playwright scenarios through Caddy. Stopping Redis produced a 503 readiness response while liveness stayed up. Readiness recovered after restart. |
| 19 | An isolated redeployment of the known-good image pair recovered readiness and preserved an existing PostgreSQL record. Production HTTPS, SMTP, registry and SSH access, and the production rollback workflow await authorized staging. |
| 20 | Implementation handed off for review. Release acceptance stays open while the production and workbook checks are pending. |

## Verification evidence

- Rust formatting and Clippy passed. Six Rust tests passed.
- Vue lint, generated type/token checks, typecheck and production build passed.
- Two Playwright integration scenarios passed on the isolated Docker stack.
- Local API image ID is `sha256:80114a770f3481fb424d13b69310ddc271cb98459ba791045c585f1a910806ef`. Local web image ID is `sha256:99ad87df9e3a2f4cd0f682a862152510b7473d85f050a0d2d76c299713590d4d`.
- The cloud workspace stores synthetic screenshots and detector output under `/workspace/.nextgen-dev/rebuild`. The [design notes](../apps/web/DESIGN.md) document the provisional theme and motion decisions.

The CI and deployment files are checked locally. Hosted GitHub Actions, release image publication, real mail delivery and the VPS cutover have yet to run. The approved Silver Mist V3 source and anonymized operational workbooks are needed for final design and workbook acceptance.
