# Develop and release the PAAREDI rebuild

The rebuild uses Vue 3, Motion for Vue, Axum, PostgreSQL 17 and Redis. Use the same-origin web entry point for browser and API requests. The legacy Flask process and database have their own configuration.

## Development

Install Node 24, Rustup and Docker Compose. Run the following from the repository root.

```bash
npm ci
rustup show
```

Set `PAAREDI_DB_PASSWORD` to a locally generated secret. Preserve it for subsequent startups of the same development volume. Set `DATABASE_URL` to `postgresql://paaredi:<url-encoded-password>@127.0.0.1:55433/paaredi`, with the same password.

```bash
docker compose -f infra/compose.dev.yml up -d --wait
export REDIS_URL=redis://127.0.0.1:56379/
export PUBLIC_APP_URL=http://127.0.0.1:5173
install -d -m 700 "${XDG_STATE_HOME:-$HOME/.local/state}/paaredi/snapshots"
export SNAPSHOT_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/paaredi/snapshots"
cargo run --locked -- migrate
```

Set `BOOTSTRAP_USERNAME` and `BOOTSTRAP_EMAIL` to the administrator's identity. Run `cargo run --locked -- bootstrap` with the temporary password supplied from a private file on standard input. Bootstrap succeeds once on a fresh database. Sign in and change the temporary password.

Start `cargo run --locked` and `npm run dev --workspace apps/web -- --port 5173 --strictPort` in separate terminals. `GET /api/v1/health/ready` checks application schema and Redis through the web entry point. Set `API_PROXY_TARGET` in Vite if using a different API bind address. Keep `PUBLIC_APP_URL` equal to the browser origin for write requests.

In this cloud workspace the Rust binaries are under `/workspace/.nextgen-dev/toolchains/cargo/bin`, with `CARGO_HOME` and `RUSTUP_HOME` under the same toolchains directory. Dedicated development database and administrator credentials are stored in private local files under `/workspace/.nextgen-dev/rebuild`.

## Verification

```bash
cargo fmt --all --check
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo test --workspace --locked
npm run check:contract
npm run check:tokens
npm run lint
npm run build --workspace apps/web
```

Regenerate frontend types with `npm run generate:contract` after changing [the API contract](../apps/api/openapi.json). Regenerate CSS variables with `npm run generate:tokens` after changing [the Silver Mist token source](../apps/web/tokens/silver-mist.tokens.json).

Use a disposable database for the Playwright suite, which includes a dataset restore. Install Chromium with `npx playwright install chromium` or set `CHROMIUM_PATH` to an available Chromium. Build both Dockerfiles, tag their images, and run `infra/check-candidate.sh` with `PAAREDI_API_IMAGE` and `PAAREDI_WEB_IMAGE` set to the resulting tags. The script creates isolated services, checks readiness and runs the browser and API scenarios. It then checks the readiness response with Redis stopped and restarted.

For a managed build host that intercepts TLS, pass its trusted bundle with Docker BuildKit `--secret id=paaredi_build_ca,src=<certificate-bundle>`. If the Docker builder cannot reach the Rust registry, run `cargo vendor --locked <directory>/vendor` from a trusted network and pass `--build-context cargo_sources=<directory>` to the API image build. This uses Cargo's lockfile and checksum verification without disabling TLS on networked steps.

## Staging and release

Store the production configuration outside the checkout in the deployment directory’s private `.env`. Configure `DATABASE_URL`, `PAAREDI_DB_PASSWORD` and `PUBLIC_APP_URL`. PostgreSQL runs on the private Compose network with hostname `postgres`. Give the deployment host permission to pull both private GHCR images. Enable the existing external Caddy network and use [the candidate route example](../infra/Caddyfile.gateway.example). Set `TRUSTED_GATEWAY_CIDR` to the gateway's verified address or private subnet. The web gateway overwrites the API client IP header and the API port stays private.

Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM`, and `SMTP_TLS_MODE` as `starttls` or `tls`. Verify password reset with an approved test mailbox. Provide the workflow’s SSH host, port, user, private key, known hosts and deployment path through GitHub environment secrets. Set the `PAAREDI_SMOKE_URL` production environment variable to the authorized HTTPS origin. The workflow builds and tests on PRs and deploys image pairs only after a push to `production`.

Keep the first rebuild database empty. Bootstrap the administrator once and verify login, RW scoping, workbook acceptance, and restore against the candidate before switching the existing Caddy upstream. The workflow records the active revision only after the candidate passes health and session probes. A failed candidate can restore the previous image pair if its migrations are backward compatible.

Set up private PostgreSQL backups including audit and application metadata, with tested restores and retention. The application also writes private pre-restore dataset snapshots. Backup downloads and staged workbook data contain private records. Restrict the database and snapshot volume to authorized operators.

After the new system accepts writes, returning to Flask requires pausing writes and planning how to retain the new data before routing users back. Image rollback within the rebuild and rollback to Flask have different data requirements.
