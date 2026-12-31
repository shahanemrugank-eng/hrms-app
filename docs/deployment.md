# Staging deployment

Staging = a Vercel project + the Supabase project **"HRMS Mumbai"** (`qjrmemeosgdhbauwqqnl`, **Mumbai, ap-south-1**).
It replaced the first project "HRMS" (`epbkgsjlgtlnedxozlze`, Singapore) on 25 Dec 2026: schema, users (with passwords
and two-step sign-in) and all data were copied and checked table by table. `main` deploys to staging automatically.

## One-time setup (by hand)

### 1. Supabase staging project

1. supabase.com → New project → name `hrms-staging`, region **South Asia (Mumbai)**, strong DB password (save it in your password manager).
2. Authentication → Sign In / Providers: turn **off** "Allow new users to sign up". Email provider on.
3. Authentication → Multi-Factor: enable **TOTP**.
4. Authentication → URL Configuration: Site URL = your Vercel staging URL; add `https://<staging-domain>/**` to redirect URLs.
5. Project Settings → API: copy the Project URL, the anon/publishable key and the service-role/secret key.
6. Note the project ref (the `xxxx` in `https://xxxx.supabase.co`).
7. Account → Access Tokens: create a token for GitHub Actions.
8. Project Settings → Authentication → SMTP: connect a real email provider (Resend, Amazon SES, Postmark…),
   so password-reset emails are delivered. Supabase's built-in sender is rate-limited and not for real use.

### 2. GitHub repository

Settings → Environments → New environment `staging`, then add secrets:

| Secret                         | Value                          |
| ------------------------------ | ------------------------------ |
| `SUPABASE_ACCESS_TOKEN`        | the access token from step 1.7 |
| `SUPABASE_STAGING_PROJECT_REF` | the project ref                |
| `SUPABASE_STAGING_DB_PASSWORD` | the database password          |

Settings → Branches: protect `main`, require pull requests and the CI checks to pass.

### 3. Vercel project

1. vercel.com → Add New → Project → import this repository. Framework: Next.js. Install command: `pnpm install`.
2. Settings → Git: Production Branch = `main` (this project _is_ staging; production will be a separate project later).
3. Settings → Functions: region **Mumbai (bom1)**, next to the database.
4. Settings → Environment Variables (Production and Preview):

| Variable                        | Value                                                      |
| ------------------------------- | ---------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`      | Supabase Project URL                                       |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon / publishable key                                     |
| `SUPABASE_SERVICE_ROLE_KEY`     | service-role / secret key (**not** exposed to the browser) |
| `NEXT_PUBLIC_APP_URL`           | the staging URL, e.g. `https://hrms-staging.vercel.app`    |
| `NEXT_PUBLIC_DEFAULT_TIMEZONE`  | `Asia/Kolkata`                                             |

## Migrations already applied to "HRMS"

Modules 00–07 were applied with the Supabase connector, and `supabase_migrations.schema_migrations` records them
under the same version numbers as the files in `supabase/migrations`, so `supabase db push` will not re-run them.
Storage buckets (`employee-documents`, `employee-photos`) are created by the app on first upload.
Nightly `pg_cron` jobs: `hrms-leave-nightly` (19:00 UTC, leave credits and year end) and `hrms-task-reminders`
(19:05 UTC, due-tomorrow reminders), and `hrms-time-reminders` (03:30 UTC = 09:00 India time, missing-day
reminders), and `hrms-attendance-nightly` (00:15 UTC, rebuilds the last week of attendance and flags silent
devices), and `hrms-rate-limit-purge` (19:20 UTC, clears expired sign-in rate-limit counters). Check them in the Supabase dashboard under Integrations → Cron.
Storage buckets `task-attachments` (module 04) is also created by the app on first upload.

## Attendance devices (module 05b)

Devices, relays or vendor software send punches to `https://<domain>/api/attendance/v1/punches` with
`X-Device-Serial` and `Authorization: Bearer <secret>` (register the device under Attendance → Devices to get
the secret; it is shown once). The route is public by design and authenticates the device itself. Never expose
it over plain HTTP: a device that cannot do HTTPS needs a relay on the office network.

## How a change reaches staging

1. Open a pull request → CI runs lint, typecheck, unit, database and e2e tests and a secret scan.
2. Merge to `main` → Vercel builds and deploys; if `supabase/migrations` changed, the _Staging database_ workflow runs `supabase db push`.
3. Check `https://<staging-domain>/api/health` — `commit` shows the deployed SHA.

Migrations are additive and must be backwards compatible with the previous deploy, because the database
and the app deploy independently.
