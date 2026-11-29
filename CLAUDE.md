# HRMS — working rules

Multi-company HR app: people, leave, work tracking, later payroll. Built module by module from `docs/modules/`.
Build one module at a time, in order. Each module's "Tests that must pass" list is its definition of done.

## Stack

Next.js (App Router, TypeScript strict) · Tailwind v4 · shadcn/ui (new-york, Radix) · Supabase (Postgres, Auth, Storage)
· Zod · decimal.js · Vitest · pgTAP · Playwright · pnpm · Vercel.

## Layout

```
src/
  app/                    routes only; keep logic out of page files
    (app)/                signed-in area, wrapped in the app shell
    api/health/           liveness check
  components/
    ui/                   shadcn primitives (generated style; edit sparingly)
    shell/                left menu, top bar, phone drawer, nav config
    shared/               data table, page header, empty/loading/error states, status badge, confirm dialog
  features/<module>/      a module's server actions, queries, components, schemas (from module 01 on)
  lib/
    env/                  Zod-validated environment (client.ts, server.ts)
    supabase/             client.ts (browser), server.ts (user, RLS), admin.ts (service role, server only)
    dates/                company time-zone helpers — the only place dates are converted
    money/                Decimal + INR formatting — never use JS numbers for money
supabase/
  migrations/             timestamped SQL; never edit a migration that has reached staging
  tests/database/         pgTAP tests, run by `pnpm test:db`
  seed.sql                local demo data only
tests/e2e/                Playwright
docs/modules/             module specs
```

## Rules

- **Security lives in the database.** Every `public` table has RLS (a test fails otherwise). Policies first, UI second.
  Never rely on hiding a button.
- `lib/supabase/admin.ts` bypasses RLS: only for scripts, jobs and flows that have already authorised the caller.
- Every table that belongs to a company has `company_id` and is filtered by it in its policies.
- IDs are `uuid default gen_random_uuid()`. Tables get `created_at`, and `updated_at` via `private.set_updated_at()`.
- Internal SQL helpers go in schema `private`; SQL functions use `set search_path = ''` and fully qualified names.
- Calendar dates are `date` / `"YYYY-MM-DD"` strings. Instants are `timestamptz`. Convert only with `lib/dates`
  using the company time zone (default `Asia/Kolkata`).
- Money is `numeric(14,2)` in SQL and `Decimal` in TS, half-up rounding, displayed with `formatINR`.
- Server actions validate input with Zod and return `{ ok: true, data } | { ok: false, error }`; never throw raw DB errors to users.
- No secrets in the repo. Only `.env.example` is committed. New variables go in `src/lib/env/schema.ts` and `.env.example`.
- Users are deactivated, never deleted. Business records are archived or reversed, not deleted.

## Commands

`pnpm dev` · `pnpm lint` · `pnpm typecheck` · `pnpm test` · `pnpm test:db` · `pnpm test:e2e` · `pnpm db:reset` · `pnpm db:new <name>`

Before pushing: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:db`.
