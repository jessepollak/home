# Vercel deploy (bun monorepo)

Follow this path to launch your own instance, finish Admin setup, and maintain it. It is not production or real-money authorization. Use the [operator checklist](operator-checklist.md) for instance-specific values and provider configuration.

## Launch

1. **Fork Home on GitHub.** A fork keeps the upstream relationship for later updates. The [README deploy button](../README.md#deploy-your-own) instead copies Home into a new repository and sets Root Directory; it does not provision a database.
2. In Vercel, choose **Add New → Project**, import your fork, and apply these settings. `apps/web/vercel.json` sets the Install Command: it deletes the `node_modules` trees Vercel restores from the build cache before installing, because an incremental install over a cached tree can link mismatched copies of the same package and fail the type check.

   If you cannot fork (for example, you own the upstream repository) or do not want Git integration, create the project from the CLI instead: `vercel project add <project>`, run `vercel link --project <project>` at the repository root, apply the same settings in Project Settings, and deploy a clean checkout with `vercel deploy --prod`. The CLI records the checkout's Git commit and branch in the deployment's metadata. After deploying, confirm **Admin → Overview → Running version** shows the commit; if it says **Build metadata is absent**, record the commit from `vercel inspect` instead. Deploy later updates the same way, from the merged checkout.

   | Setting | Value |
   | --- | --- |
   | Root Directory | `apps/web` |
   | Framework preset | Next.js |
   | Install Command | Leave unset: `apps/web/vercel.json` runs a clean `bun install --frozen-lockfile` |
   | Build Command | `bun run build` |
   | Node.js | 22+ |
   | Fluid compute | Enabled (Project Settings → Functions) |

   The build runs `bun run db:migrate && next build`. With `DATABASE_URL` set, production builds apply migrations; non-production Vercel builds skip them unless explicitly enabled. See [Environment](#environment) before configuring previews.

   New projects start with Vercel's standard Deployment Protection: preview and deployment-specific URLs require a Vercel login, while the production domain (`<project>.vercel.app` or your custom domain) is public from the first deploy. To keep the instance private until it is ready, set the [pre-release access gate](#pre-release-production-access) variables (`HOME_ACCESS_REQUIRED=1`, `HOME_ACCESS_PASSWORD`, `HOME_ACCESS_SIGNING_SECRET`; generate them as you do the session secret in step 4) before that deploy.
3. **Attach PostgreSQL separately.** Add the Neon integration from the Vercel Marketplace and connect its database to the Home project, or paste your own server-only `DATABASE_URL` into Vercel environment settings with `sslmode=require` (or `verify-full`). Use Neon's pooled hostname on Vercel. Database provisioning is an operator step, not something Home or the deploy button does. Keep scratch and preview databases separate from production.
4. Generate a session secret on your own device, for example `openssl rand -base64 32`. Paste it only into the Home project's Vercel environment settings as server-only `HOME_SESSION_SECRET`; it must be at least 32 UTF-8 bytes. Never put it in Git, a public form, or evidence.
5. Obtain the **Base smart-account address** of each administrator and set server-only `HOME_OPERATOR_ADDRESSES` in Vercel to a comma-separated list of unique `0x` addresses with 40 hex characters. Use the smart-account address of the account the administrator signs in with, Base Account or email; the address is what the allowlist matches, so a different wallet's address does not work. If you do not know its address, deploy with the session secret first, sign in, and open **Account** from the Home header or desktop sidebar (`/home?account=settings`). In its **Account** section, select the address under the Basename or **Base account**, then choose **Copy address** in the full-address popover. This control uses the signed-in smart-account address. Copy only that address into the allowlist, not session responses or cookies. Opening `/api/session` directly is not an address lookup: native Base sessions require the `X-Home-Account-Provider: base-account` request header. This is the verified session described in [Base Account sign-in](base-account.md#manual-user-smoke); it requires no transfer. Until the allowlist is configured, Admin remains denied.
6. **Email sign-in.** Set `NEXT_PUBLIC_CDP_PROJECT_ID`, `CDP_API_KEY_ID`, and `CDP_API_KEY_SECRET` from one CDP project, then add the exact production origin (for example `https://<project>.vercel.app`, no trailing slash) under that project's Embedded Wallets allowed domains ([CDP setup](cdp-setup.md#portal-click-path)). Without the CDP variables the sign-in dialog offers only Base Account; without the allowed domain, email fails with "We could not send a code". Also set `BASE_RPC_URL` to a CDP Node endpoint from the same project; [provider readiness](provider-readiness.md#required-for-launch) lists the other launch accounts, such as Codex for prices.
7. **Redeploy** after setting the environment variables. Sign in with the allowlisted account on the deployed Home origin, open `/admin`, and use **Overview → Setup**. If a separate deployment-access gate is enabled, pass it first; it does not make you an administrator.
8. **Clear the wallet's site warning before inviting customers.** Base Account sign-in opens the Coinbase wallet popup, which can warn "This site may be unsafe" with **Deny** and **Continue anyway** for a hostname its security screening has not reviewed, such as a fresh `<project>.vercel.app` URL. Email sign-in shows no such warning. Base's [guidance on malicious flags](https://docs.base.org/specifications/security/avoid-malicious-flags) sends these reviews to Blockaid. Pick the hostname customers will keep (a custom domain is easier to prove you own, but a new one is not exempt), deploy it, and submit it at [report.blockaid.io](https://report.blockaid.io/) under **Developer** with the exact origin, what the app does, and links that show you own it. If the warning already appears, submit under **Mistake** with a screenshot and the warning text. Review time is not published, so file as soon as the domain is live, repeat for every new customer-facing domain, and before launch open Base Account sign-in from a fresh browser profile to confirm the warning is gone. Never tell customers to choose **Continue anyway**.

### First-run Setup

Required checks are **Session signing** (`HOME_SESSION_SECRET`, at least 32 UTF-8 bytes), **Administrators** (`HOME_OPERATOR_ADDRESSES`), and **Database** (`DATABASE_URL`). The database check only verifies a connection and the presence of `schema_migrations` and `operator_settings`; it is not a check that every migration is current.

| Setup state | Meaning and recovery |
| --- | --- |
| Missing | A required variable is unset. Set it in Vercel environment settings, redeploy, and return to Admin. For Database, attach PostgreSQL and set `DATABASE_URL`. |
| Invalid | A configured value fails its format check. Correct the session secret or administrator list, redeploy, and return. An unset or invalid allowlist denies all Admin access, so fix it in Vercel rather than through Admin. |
| Unavailable | The database is configured but its check failed. Check the connection URL, database availability, network access, and credentials; redeploy if the environment changed, then reload Admin. |
| Needs migration | The database connected, but a required table is missing. Redeploy production to apply migrations, or run `DATABASE_URL=<database-url> bun run --cwd apps/web db:migrate` against the intended database from a private operator environment. Then reload Admin. Never run this against production from an unrelated preview. |
| Ready | The variable checks passed, or the database connected with the required tables present. This does not verify optional provider connections or authorize production use. |

Leaving Home to change Vercel settings, redeploying, and reloading `/admin` recomputes progress; there is no saved wizard state. There is **no public setup wizard or first-user administrator**. Optional checks — **Email sign-in**, **Hosted RPC**, **Prices**, **Secrets keyring**, and **Funding quotes** — do not block required setup. A credential marked **set** is not a verified provider connection; follow that provider's enablement checks before use.

Setup links to **General settings** (`/admin/settings`), **Products and markets** (`/admin/settings/products`), and **Money in and out** (`/admin/settings/funding`). Review these before offering new entries. **Running version** shows the commit, branch, environment, and deployment ID from `VERCEL_GIT_COMMIT_SHA`, `VERCEL_GIT_COMMIT_REF`, `VERCEL_ENV`, and `VERCEL_DEPLOYMENT_ID`. Without a valid commit SHA it says **Build metadata is absent**; do not infer a running commit from a moving branch name.

## Update, backup and recovery

Home's [releases](releases.md) explain version names and what a tag promises; each [changelog](../CHANGELOG.md) entry lists the upgrade steps for that version.

### Update a fork

1. Record the full running commit and deployment ID from **Admin → Overview → Running version**. In your local fork, add the upstream remote once, fetch, and inspect the changes before merging or deploying:

   ```sh
   git remote add upstream https://github.com/jessepollak/home.git
   git fetch upstream
   git diff --name-only <running-commit>..upstream/main -- apps/web/server/db/migrations apps/web/server/funding/migrations .env.example apps/web/shared/operator-settings/contract.ts
   ```

   If `upstream` already exists, verify its URL rather than adding it again. Review the actual diff, not just filenames, including any settings domain definitions imported by the contract. Check migrations, new environment requirements, and each domain's `schemaVersion`. There is no generic migration-compatibility gate. If Running version lacks metadata, establish the serving deployment's commit in Vercel before proceeding.
2. **Before merging or running any merge validation**, take a backup and rehearse its restore using the steps below. Keep the pre-update settings metadata so you can compare it after deployment.
3. Merge `upstream/main` into your fork's deployment branch with `git merge upstream/main`. Resolve conflicts while preserving intentional local changes and review the resolved diff against the running commit. Run `bun check` with `DATABASE_URL` unset or pointing only at a local/isolated scratch database, **never the serving database**. The check includes the app build, which applies migrations when `DATABASE_URL` is set, including values loaded from `apps/web/.env.local`; `env -u DATABASE_URL` alone does not prevent that file from supplying it. Use `DATABASE_URL="" bun check` to explicitly disable database access, or explicitly supply the isolated scratch URL. Only then push to a branch that auto-deploys.
4. Deploy the reviewed merge with the [launch settings](#launch). Confirm Admin → Running version shows the expected merged commit and deployment ID. Run `db:settings-fingerprint` again and confirm settings revisions and `valueSha256` hashes are unchanged unless an explicitly reviewed change required otherwise. The full fingerprint should match for a same-schema update with no settings or audit changes; applied migrations or new audit entries change the full fingerprint, so compare those separately with the expected changes. Do not accept an unexplained difference.

### Backup and restore rehearsal

Use PostgreSQL client tools at least as new as your database server: compare `pg_dump --version` with `psql "$SOURCE_DATABASE_URL" -Atc 'show server_version'`, because an older `pg_dump` refuses a newer server and an older `pg_restore` reports a newer dump as `unreadable`. Use Neon's unpooled (direct) connection string for `pg_dump`. Set `SOURCE_DATABASE_URL` and `SCRATCH_DATABASE_URL` privately; never record their values. Run these from the repository root; `--cwd apps/web` resolves `--file` inside `apps/web`, so pass the dump as an absolute path. Capture the source metadata close to the backup, while settings and audit metadata are stable:

```sh
DATABASE_URL="$SOURCE_DATABASE_URL" bun run --silent --cwd apps/web db:settings-fingerprint
TZ=UTC pg_dump --format=custom --file home-before-update.dump "$SOURCE_DATABASE_URL"
TZ=UTC bun run --silent --cwd apps/web db:backup-check -- --file "$PWD/home-before-update.dump" --max-age-hours 24
```

Alternatively, record the database provider's restore point and its time, then rehearse the provider's restore flow. A provider restore point is not a dump file and is not checked by `db:backup-check`.

`db:backup-check` inspects a custom-format dump with `pg_restore --list` without connecting to a database. It prints JSON metadata and a status line. `--silent` prevents Bun from echoing the full dump path. The default age limit is 24 hours; age uses the older of archive creation time and file modification time, so touching or copying a dump cannot make an old archive look fresh. JSON reports both `archiveCreatedAt` and `modifiedAt`. The archive header records wall-clock time without a reliable zone: run both `pg_dump` and `db:backup-check` with `TZ=UTC`. A header whose time cannot be parsed reports `unreadable` rather than falling back to file modification time.

| Outcome | Exit | Next step |
| --- | --- | --- |
| recent | 0 | Readable archive with required settings and migration entries within the age limit; rehearse its restore. |
| stale | 1 | Archive exceeds the age limit; take a fresh backup before updating. |
| missing | 2 | File is absent or empty; create a backup. |
| unreadable | 3 | Archive cannot be inspected or required entries are missing; check the file, format, permissions, and availability of `pg_restore`, then create or check a valid backup. |

**A readable artifact or provider restore point is not a verified restore.** Restore into an isolated scratch database or Neon branch, never production and never a preview sharing production's database. For an empty scratch database:

```sh
pg_restore --exit-on-error --no-owner --no-privileges --dbname "$SCRATCH_DATABASE_URL" home-before-update.dump
DATABASE_URL="$SCRATCH_DATABASE_URL" bun run --silent --cwd apps/web db:settings-fingerprint
```

`--no-privileges` skips grant statements: a Neon database created through the Vercel Marketplace carries a `neon_auth` schema whose default privileges the database owner cannot recreate, so without it the restore stops with `permission denied to change default privileges`. To get an empty scratch database on the same Neon project, run `CREATE DATABASE <scratch-name>` with the owner role and point `SCRATCH_DATABASE_URL` at it; drop it afterwards.

For a provider restore point, use the provider's restore-to-new-database/branch flow instead. Compare the source snapshot taken at backup time with the scratch result. `db:settings-fingerprint` uses a read-only transaction and emits JSON: migration count/latest, each settings domain's `schemaVersion`, `revision`, `updatedAt`, and `valueSha256`, audit count, and an aggregate `fingerprint`. It does not print settings values. Missing `DATABASE_URL` exits 2; connection or query failure exits 3. A matching result checks this metadata, not every restored table or external service; investigate differences before updating.

Keep the dump private: it contains customer data and may contain sealed secrets. Record only non-secret metadata in evidence: commit, deployment ID, migration count/latest, settings fingerprint/revisions/hashes, audit count, and backup-check JSON with a non-sensitive filename. Never record database URLs, customer records, cookies, provider credentials, or encryption keys.

A local rehearsal exercised a custom-format dump and isolated restore with 29 migrations, one saved regions setting, and one audit entry. Source and scratch metadata matched, as did a same-schema migration rerun. That is not hosted launch, Vercel rollback, provider-restore, or production recovery verification.

### Application rollback

Use **Vercel Instant Rollback** to return to a previous production deployment only after checking the diff between the running and target commits shows **no database migration and no settings `schemaVersion` change**. Check imported domain definitions too, retain the same database/keyring, and review the [secrets-at-rest rollback restriction](secrets-at-rest.md#balance-webhook-signing-secrets). Otherwise stop: an application rollback does not undo database changes, and older code rejects a stored settings schema version higher than it knows, causing that domain to fail closed. No generic gate proves backward compatibility.

Before rolling back, follow the [funding rollback caveat](operator-checklist.md#roll-back): corridors paused only in saved settings can reopen in older releases; removing provider credentials can strand open orders by stopping status refresh and webhooks. Do not remove them while those orders remain open. After rollback, reload Admin and confirm **Running version** shows the restored older commit and expected deployment ID, then compare the settings metadata again. If the target predates Running version, stop rather than claiming this confirmation succeeded.

### Database recovery

Database recovery requires **explicit approval from whoever owns the instance**. Restore the chosen backup or restore point to a **new database or Neon branch**, verify it in isolation, then repoint Vercel's `DATABASE_URL` and redeploy compatible application code. Do not overwrite production as a rehearsal or recovery shortcut.

Keep the same `HOME_SECRET_*` keyring, including the current and previous keys and key version needed by the restored rows, so sealed rows stay readable; follow [Secrets at rest](secrets-at-rest.md) for rotation and recovery limits. Never export keys into evidence. Confirm Running version and the restored settings metadata after redeployment. **Onchain transactions and provider events are not undone by a database restore**; reconcile them separately before resuming operations.

## Home application

Use the [Launch settings](#launch) for the Home application project. The following sections cover platform behavior and additional protections.

### Database pool lifecycle

The server opens up to two PostgreSQL pools per instance, one for the shared executor and one for the actions store, each with `max: 5`, a 30-second idle timeout and a 10-second connect timeout, and passes each to `attachDatabasePool` from `@vercel/functions`. After every client release, that pool keeps the instance alive through `waitUntil` for its idle timeout plus 100 ms, capped at the releasing request's remaining deadline minus one second, so `pg` closes idle connections before Fluid suspends the instance. Each pool holds its own wait; a later release on the same pool replaces it. Keep Fluid compute enabled.

### Pre-release production access

Home can place a replaceable shared deployment-access gate before customer authentication. Set `HOME_ACCESS_REQUIRED=1`, configure the server-only `HOME_ACCESS_PASSWORD` with at least 8 UTF-8 bytes (prefer a longer random password), and configure an independent server-only `HOME_ACCESS_SIGNING_SECRET` with at least 32 random UTF-8 bytes. Rotating either value invalidates every `home-access` cookie. Never use committed literal secret fixtures for either value. The credential, signing secret, and cookie are independent from Home customer sessions and any future administrator session; passing the gate never identifies or authorizes a customer, administrator, support agent, or configuration change.

When enabling this gate, configure `HOME_ACCESS_SIGNING_SECRET` before or with the first deployment that requires it. A deployment with `HOME_ACCESS_REQUIRED=1` and a missing or short signing secret, or a missing or short password, fails closed with `503 ACCESS_UNAVAILABLE` for protected pages and APIs; setting only one of the two values does not throw. While `HOME_ACCESS_REQUIRED` is unset, setting only one of the two values is a configuration error.

Access logout clears the `home-access` cookie in the current browser only. The token is stateless, so a copied `home-access` cookie stays valid until its seven-day expiry unless the password or the signing secret is rotated; rotating either value revokes every copy.

Keep Vercel Authentication enabled while deploying and verifying the gate. After authorized verification, change **Project Settings → Deployment Protection** to exactly **Only Preview Deployments**. This keeps previews behind Vercel Authentication and removes it only from production so the public Apple association file, signed webhook endpoints, and the action-bound wallet paymaster callback can reach Home. Roll back by restoring Vercel Authentication for production; do not widen the application's public-route allowlist.

Before that setting change, an operator must configure cross-instance Vercel Firewall rate-limit rules for access submissions and unauthenticated cost-bearing endpoints. The counters live in the firewall rather than in a function instance, so Home still intentionally has no in-memory or database rate limiter for this deployment boundary. Firewall configuration, protected-deployment checks, and WAF inspection are privileged operator actions, not CI proof, and the counts below are operator-owned starting points rather than values any check verifies.

| Route | Starting limit, per client IP | When the limit is reached | Other protection |
| --- | --- | --- | --- |
| `POST /api/access` | 10 requests / 60 s | `429` and no access cookie: the path rule rejects at the edge, and a client that still reaches the handler gets `ACCESS_UNAVAILABLE` | Two rules: a path rate-limit rule on the route, plus an `@vercel/firewall` condition with rate limit ID `home-access-login` that the handler looks up before comparing the credential |
| `POST /api/auth/base/nonce` | 30 / 60 s | Firewall rejection | None |
| `POST /api/auth/base/verify` | 30 / 60 s | Firewall rejection | None |
| `POST /api/actions/*/paymaster` | 60 / 60 s | Firewall rejection | Action-scoped wallet callback that forwards to a credential-bearing upstream |
| `GET /api/market-prices/history` | 120 / 60 s | Firewall rejection | Provider-backed read |
| `POST /api/client-errors` | 60 / 60 s | Firewall rejection | 2048-byte body cap and 30 reports / 60 s per instance |
| `POST /api/client-performance` | 60 / 60 s | Firewall rejection | 2048-byte body cap and per-instance timing and interaction windows |
| `POST /api/webhooks/cdp` | Not rate-limited | n/a | `X-Hook0-Signature` verification over a bounded body, with the 120-second balance read backstop |

`POST /api/access` carries both rules so the route stays throttled when the handler's check cannot answer. The path rule counts at the edge, before the function runs, and keeps counting while the lookup fails soft; the `home-access-login` condition is the one the handler looks up by ID before comparing the credential. A path rule alone leaves the in-code check unconfigured, and the ID rule alone leaves the route unthrottled whenever that lookup fails, times out, or is refused by deployment protection. Do not add a deny rule, a managed bot-protection rule, or a path rule that matches the rate-limit checker request itself (`/.well-known/vercel/rate-limit-api/*` or the `Bot/Vercel Rate Limit Checker` user agent): the SDK reports that match as a block, and the login then answers `429` for every visitor. See [Rate limiting with the SDK](https://vercel.com/docs/vercel-waf/rate-limiting-sdk).

The handler consults its rule only on a Vercel deployment, where those counters exist; anywhere else the submission proceeds without the check. A failed, timed-out, or unconfigured firewall check allows the submission and emits an error-level `access-login` server event with code `RATE_LIMIT_UNAVAILABLE` or `RATE_LIMIT_NOT_CONFIGURED`, so a firewall outage cannot lock out sign-in. The lookup carries only routing headers and never the request's cookies, so while Vercel Authentication still protects a deployment and no automation bypass secret is configured, deployment protection answers it without a decision: the submission proceeds with an `access-login` event, and the limit applies once the deployment is public. Setting `VERCEL_AUTOMATION_BYPASS_SECRET` lets that lookup reach the rule on a protected deployment. Keep each limit above your own retry count: a rule that is too tight, or one that denies rather than rate-limits, blocks every customer at the gate, and recovery is an operator edit in Vercel, not a deploy.

After the setting change, the operator runs unauthenticated live probes for the exact Apple file, protected pages and APIs, and rejected CDP, funding, and card webhook deliveries, then separately verifies deployment access, Home sign-in, Home sign-out, and access logout. The access-logout check confirms the current browser is gated again and records that a copied `home-access` cookie still passes until it expires or either credential is rotated; the operator also confirms that a deployment with only one of the two access values answers `503 ACCESS_UNAVAILABLE` on a protected page. These live probes must record the deployment and commit without recording the shared credential. Local tests and preview evidence do not establish that production, Deployment Protection, Firewall, or webhook delivery was verified.

### Administrator access

Set server-only `HOME_OPERATOR_ADDRESSES` to comma-separated `0x` + 40-hex-character Base smart-account addresses and redeploy. Blank, malformed, or duplicate entries deny every administrator; surrounding ASCII whitespace is accepted. Rotation or recovery means editing the list and redeploying: new addresses are admitted, removed addresses are denied, and customer sessions and data remain untouched. The deployment access gate, when enabled, runs first; a valid Home session and separate operator decision follow. `/admin` pages accept a server-reverified native Base Account session, or, for an email (CDP) sign-in, the 15-minute `home-operator-grant` cookie that `POST /api/admin/session` issues after verifying a fresh CDP access token, together with the matching CDP render-hint pair; a render hint alone only prompts that verification. The admin API (`/api/admin/*`) accepts the same native session or grant, or a verified CDP bearer token. The Settings section at `/admin` includes an Invest pane for discovery visibility; without a database it shows a full-catalog notice, and when the database read is unavailable it shows a retry-later notice. Support chat routes `/api/support/chat` and `/api/support/handoff` and administrator routes `/api/admin/support/assistant/credential` and `/api/admin/support/conversations/[id]/handler` remain behind the shared deployment-access gate; none are public or machine routes. Each request separately checks its customer or operator session, and every mutation enforces same-origin JSON. The assistant key is supplied by an operator, sealed in PostgreSQL with the existing server-only `HOME_SECRET_ENCRYPTION_KEY`/`HOME_SECRET_KEY_VERSION` keyring, and never placed in client or deployment variables. Missing keyring disables the assistant without changing the shared firewall. The operator console at `/admin` starts with the Overview setup checklist and Running version. It also provides Settings, the support inbox, and the Money fee revenue view when the settings store and database are available; Account entry and some operational data views are not yet available.

Growth payout-account configuration has a separate server-only allowlist, `HOME_PAYOUT_SIGNER_ADDRESSES`. It uses the same comma-separated address grammar and fail-closed behavior: unset/blank means no signers, and any empty, duplicate (case-insensitive), or malformed item invalidates the entire list. Edit it and redeploy to change eligible payout accounts. Administrator access does not make an account a payout signer. A non-null `growth.payoutAccount` write must match this list; a disabled draft with `payoutAccount: null` can still be saved when it is unset. This release reserves approved rewards only; it neither signs nor sends payouts.

On an authorized protected deployment, supply deployment access separately, then probe `curl -i https://<host>/api/admin/session`: without Home authentication expect 401, with a non-admin session expect 403, and with an administrator session expect 200 and the address. Check `Cache-Control` includes `private` and `no-store` for each; do not record access cookies, bearer tokens, or personal data. These are manual protected-deployment checks, not proof from local CI.

Brand settings, including the optional logo, terms and privacy URLs, use the `brand` domain in `operator_settings`; administrator GET/PUT `/api/admin/settings/brand` requires `DATABASE_URL` and returns 503 without it, never an in-memory value. The production build applies the existing migration. Previews pointed at the production database see the same brand row, and preview writes change production; Neon preview branches have separate data. After an upstream update, use an authenticated administrator session to GET `/api/admin/settings/brand` and confirm a saved override still returns `source: "stored"` with the revision recorded before the update. Record only HTTP status, source, and revision; never record cookies, addresses, or tokens. Customer pages apply saved brand values without a rebuild: Admin → Settings → Brand saves through the same API and clears the brand cache, so the next page load on the writing instance shows the change, and other instances pick it up within about a minute. A production build with `DATABASE_URL` set prerenders the saved brand into its static shells; a build without a database prerenders the code defaults and each instance picks up the saved row within that minute. If the brand row cannot be read, customers see the code defaults while the Brand editor shows an unavailable state. The brand domain is at settings `schemaVersion` 2. A version 1 row upgrades on read and keeps version 1 (so `db:settings-fingerprint` is unchanged by the deploy) until the next Brand save writes version 2; after that save, rolling back to a release before version 2 shows customers the code defaults and the Brand editor an unavailable state until the release is rolled forward again.

### Skew Protection

For your Home Vercel project, enable **Project Settings → Advanced → Skew Protection** with a 12-hour max age.

Next exposes the serving deployment ID to client code, and Home adds it as the `x-deployment-id` header on client requests to `/api/*`. No environment variable is required. We use the explicit header rather than the alternative experimental `experimental.useSkewCookie` option.

Public reads use the shared public-resource helper: a pinned 404 without a JSON body means the deployment expired and reloads the page once per expired deployment ID. All other failures surface as failed reads, never empty results.

Verify against a preview after an older deployment passes the configured max age:

```sh
# Set <old dpl id>, <current dpl id>, and <preview> from the Vercel preview deployments.
curl -sI -H "x-deployment-id: <old dpl id>" https://<preview>/api/market-prices    # 404 (expected; verify once on a preview)
curl -sI -H "x-deployment-id: <current dpl id>" https://<preview>/api/market-prices # 200
```

## Storybook workshop: separate project

Storybook must use a separate Vercel project (for example, `<project>-storybook`); it is not another output of your Home application project. Configure the Storybook project as follows:

| Setting | Value |
| --- | --- |
| Owner and source | Same Vercel team as the Home project; this repository or your fork |
| Root Directory | `apps/web` |
| Framework preset | Other |
| Install Command | Leave unset: `apps/web/vercel.json` runs a clean `bun install --frozen-lockfile` |
| Build Command | `bun run build-storybook` |
| Output Directory | `storybook-static` |
| Production Branch | `main` |
| Git integration | Current-main production deployment and a distinct, immutable preview deployment for each PR head |
| Deployment protection | Vercel Authentication on production and previews, unless the operator chooses a stricter existing convention |
| Environment variables | None; do not copy Home, provider, wallet, or database variables |

Both projects read `apps/web/vercel.json` because they share that root, so it sets only the clean Install Command; anything added there also changes the production Home application. Per-project Vercel settings are the isolation boundary. Project creation, team ownership, Git integration, and deployment protection are privileged operator actions; these documented settings do not claim that a hosted Storybook project or URL exists.

When this project is created before Storybook reaches `main`, the initial production deployment from `main` is expected to fail because that branch does not yet contain the Storybook build script. Keep **Production Branch** set to `main`; create or trigger the PR-head preview instead of temporarily treating the feature branch as production. After merge, verify that the first `main` deployment succeeds before calling current-main hosting complete.

A review reference records the project owner, relevant settings, commit SHA, deployment-specific URL, and direct [manager and canvas story links](design-system/component-workshop.md). Do not use a moving branch or project alias as the approval reference. Protected hosted access follows the provisioned paths in the [browser-validation contract](browser-validation.md); credential-free local start and static build remain the separate reproduction path.

After the operator provisions the project, verify without weakening protection:

- From `main`, confirm the deployment identifies the current `main` commit and opens a manager link and its canvas link at the deployment-specific URL.
- From a PR, confirm Git integration creates a different preview tied to the current PR-head commit; select stories, change mobile/desktop viewports, and exercise the dialog from both manager and canvas links.
- Push a new PR head and confirm it creates a new deployment-specific URL. Refresh current-head evidence rather than reusing the older preview.
- Confirm Vercel Authentication protects both production and preview access and that an authorized operator can open them.
- Confirm the project has no Home/provider/database environment variables, and record exact limitations or failed checks rather than claiming hosted acceptance.

## Environment

Copy names from [`.env.example`](../.env.example); keep values in Vercel or gitignored `apps/web/.env.local`. Never expose server keys with `NEXT_PUBLIC_`. The legacy `FUNDING_SANDBOX` flag is rejected. Keep `COINBASE_ONRAMP_MODE`, `PEER_OFFRAMP_MODE`, and the currently unused generic sandbox override `FUNDING_SANDBOX_CLIENT_IP` unset on production Vercel; Coinbase Embedded Orders does not consume that override.

Actions and balance observations require server-only `DATABASE_URL`; Home connects to PostgreSQL via `pg`, so Neon works as a regular Postgres database; keep `?sslmode=require` (or `verify-full`) in the URL and use Neon's pooled hostname on Vercel. The production build runs `bun run db:migrate` automatically before Next.js builds, so there is nothing to run by hand. With [Neon preview branches](#neon-preview-branches) enabled, each preview Git branch (one per PR) gets one `preview/<git-branch>` database branch copied from its parent. Every preview deployment of that Git branch reuses the same database branch, so data written by an earlier revision persists into later ones until the branch is deleted; treat preview data as production data. Non-production Vercel builds still skip migrations unless `HOME_MIGRATE_ON_BUILD=1` is set, even with a preview branch, so a PR adding a migration runs against the parent's schema until merge. Without preview branches, previews share the production database; keep the migration skip and **never** set `HOME_MIGRATE_ON_BUILD=1` for previews in that setup. Configure server-only `BASE_RPC_URL` and `ETHEREUM_RPC_URL` for hosted Base and mainnet ENS reads. Email sign-in requires the CDP project ID plus server validation keys. See [CDP setup](cdp-setup.md) for allowed origins.
The optional server-only HTTPS `CDP_PAYMASTER_URL` enables customer-paid USDC network fees through the CDP paymaster; leave it unset for the existing ETH-gas flow. Treat the URL as a credential and never expose it with `NEXT_PUBLIC_`.

## Neon preview branches

Vercel-Managed and Neon-Managed integrations create preview database branches named `preview/<git-branch>` ([Neon branch cleanup](https://neon.com/docs/guides/vercel-branch-cleanup)). Two workflows manage cleanup, not branch creation; both no-op (exit 0) without repository secret `NEON_API_KEY` and `NEON_PROJECT_ID` configured as a repository variable or secret, so forks without Neon stay green:

- `.github/workflows/neon-preview-cleanup.yml` deletes `preview/<head_ref>` when a PR closes. This is the primary path. An already-deleted branch counts as deleted, so cleanup stays idempotent when the Neon integration or the prune got there first.
- `.github/workflows/neon-preview-prune.yml` keeps headroom under Neon Free's 10-total-branch cap. The Neon integration is a required preview deployment step, so when the project is full a new branch's preview fails before building with "Resource provisioning failed". The prune runs on every push to a branch other than `main`, with a schedule and manual dispatch as backstops; GitHub runs the schedule hours apart, so it cannot be relied on alone. The planner in [`scripts/ci/neon-preview-prune-plan.mjs`](../scripts/ci/neon-preview-prune-plan.mjs) counts **all** project branches toward the cap, deletes stale eligible `preview/*` branches first (no open PR and at least one closed or merged PR), then deletes the oldest remaining previews until total branches reach cap minus `headroom`. The default `headroom` is 4, so `main + five previews = six total` leaves four slots under the 10-branch cap. It never deletes default, protected, or non-`preview/*` branches, nor `preview/main`, `preview/production`, or `preview/prod` (case-insensitive). A malformed or empty branch list stops the prune before deletion.

After stale previews, ordering is oldest-first, so when the project exceeds its total-branch target the prune can delete the preview database of a still-open, older PR even while that PR's Vercel preview stays up. That is accepted policy, not a bug; PR-close cleanup remains the primary path. Manual runs use the workflow's `headroom` (free slots to leave under the cap) and `dry_run` (list deletions without calling DELETE) inputs. If non-eligible branches prevent the target, the workflow warns when a slot remains; if the project remains at the cap after planned deletions, it reports an error naming non-eligible branches because the next preview deployment will fail.

## CDP balance activity webhook

Configure `CDP_API_KEY_ID` and `CDP_API_KEY_SECRET` in production. On the first authenticated balance read for an address, Home automatically finds an enabled `wallet_activity` subscription for Base mainnet and this deployment, adds the address when there is room, or creates a new subscription and stores its one-time signing secret as an authenticated envelope in PostgreSQL ([key provisioning and rotation](secrets-at-rest.md)). Configure the shared `HOME_SECRET_*` keyring on every writer before allowing new subscriptions; missing keys prevent creation, while unreadable rows reject deliveries and leave balance polling as the backstop. Production targets `https://${VERCEL_PROJECT_PRODUCTION_URL}/api/webhooks/cdp`; `HOME_WEBHOOK_ORIGIN` optionally overrides the public HTTPS origin for another managed environment. Registration is disabled without `DATABASE_URL` because an ephemeral instance cannot retain the signing secret.

Confirm registration through the `balances-webhook-subscription` server events and by listing webhook subscriptions with the CDP CLI/API. Then send a real test delivery, confirm `/api/webhooks/cdp` returns 200, and confirm the next authenticated balance read fully re-observes. A missed delivery remains bounded by the 120-second balance backstop.

Funding origin and client-IP derivation trust Vercel to own `x-forwarded-host`, `x-forwarded-proto`, and `x-forwarded-for`. The default presentation country uses Vercel's `x-vercel-ip-country` ([country resolution](regional-money.md#country-resolution)); off Vercel it is absent and the presentation default is `US`. Stock-buy eligibility separately trusts that edge header only when `VERCEL=1` or `HOME_TRUST_EDGE_COUNTRY_HEADER=true`; a self-hosted fork must have an edge that overwrites the header before setting that flag, and an absent or invalid country blocks stock buys. Stock sells to Base USDC remain allowed. Do not expose a bare `next start` server directly to untrusted clients without a proxy that overwrites those headers.

The action contract is [Actions](actions.md) under [Architecture](architecture.md): Home records confirmed actions, while CDP/Base and Base receipts provide execution status. A green deployment does not authorize a real-money launch.
