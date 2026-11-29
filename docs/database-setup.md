# Database setup

**Choice:** PostgreSQL through Supabase (sign-in, file storage and row-level security included).

**You do not create tables by hand.** Claude Code writes migration files in
`supabase/migrations/` from each module's table list; the CLI applies them. Never change the
schema in the cloud dashboard.

| Environment | Where                                | Cost              | Data              |
| ----------- | ------------------------------------ | ----------------- | ----------------- |
| Development | Your computer: Supabase CLI + Docker | Free              | Made-up seed data |
| Staging     | Supabase free project, Mumbai region | Free              | Made-up data      |
| Production  | Supabase Pro project, Mumbai region  | From USD 25/month | Real data         |

## Development (module 00)

1. Install Docker Desktop and Node.js.
2. Ask Claude Code to add the Supabase CLI, then run `supabase init` and `supabase start`.
3. `supabase db reset` rebuilds the database from migrations and seed data.

If your computer cannot run Docker, use a second free cloud project for development.

## Staging and production

1. You create the account and projects, and keep passwords in a password manager.
2. `supabase link` to the project, then `supabase db push` to apply migrations (staging first).
3. Put keys in the hosting provider's environment settings, never in the repository.
4. Before real data: paid plan, backups on, and one restore rehearsed.

Check current prices and limits before subscribing.

## Current status (29 Nov 2026)

| Environment | Status                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Development | Done: Supabase CLI + Docker, `pnpm db:start` / `pnpm db:reset`, demo seed data.                                                                                                                                                                                                                                                                                                        |
| Staging     | Supabase project **"HRMS"**, but in **Singapore (ap-southeast-1)**, not Mumbai as planned. A region cannot be changed; create a Mumbai project and move to it if data residency matters. Migrations 00–05b applied (through the Supabase connector, at the owner's request, instead of `supabase db push`); their versions match the files, so `supabase db push` will not re-run them. |
| Production  | Not created yet. Module 07 asks for a separate Pro project in Mumbai with its own keys, backups on and one rehearsed restore before real data.                                                                                                                                                                                                                                         |

Rule kept: the schema is changed only by migration files in `supabase/migrations/`, never in the dashboard.

---

# How to: local database, migrations, auth

## Local

1. Install Docker Desktop (or Docker Engine) and start it.
2. `pnpm install` (installs the Supabase CLI as a dev dependency).
3. `pnpm db:start` — starts Postgres, Auth, Storage, Studio and Mailpit, applies `supabase/migrations`, runs `supabase/seed.sql`.
   It prints the API URL and keys; copy them into `.env.local`.
4. Studio: http://127.0.0.1:54323 · Mailpit (captured emails): http://127.0.0.1:54324

| Task                           | Command                                          |
| ------------------------------ | ------------------------------------------------ |
| Rebuild from migrations + seed | `pnpm db:reset`                                  |
| New migration                  | `pnpm db:new add_departments` then edit the file |
| Database tests (pgTAP)         | `pnpm test:db`                                   |
| Stop                           | `pnpm db:stop`                                   |

## Writing migrations

- One migration per change; never edit one that has reached staging — write a new one.
- Every new table in `public`: enable RLS and write its policies in the **same** migration.
  An event trigger turns RLS on automatically as a safety net, and `rls_enabled.test.sql` fails if any table lacks it.
- Put helper functions in schema `private` with `set search_path = ''`.
- Add pgTAP tests in `supabase/tests/database/<module>_*.test.sql`.

## Auth settings (local, `supabase/config.jsonc`)

- Public sign-up is disabled (invite-only).
- Passwords: at least 10 characters with lower, upper and digits.
- TOTP (authenticator app) MFA is enabled for enrolment and verification.

Apply the same settings to the hosted staging project in the dashboard (Authentication → Providers / Sign In / MFA).
