# Database setup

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
