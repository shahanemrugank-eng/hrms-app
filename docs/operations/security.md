# Security hardening (module 07)

## Done

| Area           | What                                                                                                                                                                                                                                                        | Where                                          |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Policies       | Every public table has row-level security (test `rls_enabled`); tenant isolation tested for every company table (`01_tenant_isolation`)                                                                                                                     | `supabase/tests/database`                      |
| Server actions | Every exported action checks the caller; a test fails CI when one does not (public ones are listed with the reason)                                                                                                                                         | `src/features/actions-guard.test.ts`           |
| Helpers        | A helper exported from a `"use server"` file becomes a public endpoint: `parseWeeklyOffs` was one and is no longer exported                                                                                                                                 | `src/features/calendar/actions.ts`             |
| Rate limits    | Sign-in: 5 failed attempts per account and 30 per address per 15 min (failures only; success clears the account). Password reset: 3 per account per hour. Invitations: 50 per company per hour. Invitation links: 20 failed attempts per address per 15 min | `src/lib/rate-limit.ts`, `private.rate_limits` |
| Headers        | CSP (`frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`), X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy, COOP, HSTS in production, no X-Powered-By                                                                       | `next.config.ts`                               |
| Uploads        | Type and size checked, and the first bytes must match the declared type (a script renamed to .pdf, HTML or SVG as text, binaries as text are refused)                                                                                                       | `src/lib/storage.ts`                           |
| Logs           | Server logs carry error codes and messages only, never the error object (Postgres `details` can contain row values such as names or PAN)                                                                                                                    | `src/lib/action.ts`, `notify.ts`               |
| Dependencies   | `pnpm audit`: no known vulnerabilities (postcss pinned to 8.5.23+ through an override)                                                                                                                                                                      | `package.json`                                 |
| Performance    | Policies on daily-growing tables use sets computed once per query (see `performance.md`)                                                                                                                                                                    | migration `20261129090000_rls_performance`     |
| Exports        | Report CSVs, payroll files and personal-data exports are admin- or role-limited, audited, and neutralised against formula injection                                                                                                                         | `src/features/reports`, `src/features/payroll` |

## Known gaps (next steps)

1. The CSP allows inline scripts (`'unsafe-inline'`) because Next.js inlines its bootstrap. Move to per-request
   nonces with `'strict-dynamic'` in the middleware.
2. Supabase Auth has its own sign-in limits; set them in the dashboard (Authentication → Rate limits) for
   production, alongside the app's.
3. Two-step sign-in is required for admins and platform admins only. Consider it for managers.
4. Alert on unusual volumes (many failed sign-ins, many exports, device floods): logs are in place, alerts are not.

## Independent review (required before the pilot)

The spec asks for an attacker-style review **in a separate session**, by someone (or something) that did not build
the app, using only local or staging data and reporting findings without fixing them:

> Act as an attacker with a member login, then a manager login. Try to read another employee's salary or another
> company's data, approve your own requests, and change locked records. Report findings with steps to reproduce.
> Use only local or staging data. Do not fix anything yet.

A human security reviewer must also sign off ("Someone other than you has reviewed security").
