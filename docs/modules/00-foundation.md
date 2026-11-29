# Module 00: Foundation

**Goal:** an empty but deployable app that every later module plugs into. No business features.
**Depends on:** nothing. Follow `docs/database-setup.md` for the database.

## Build
1. Next.js app with TypeScript strict, Tailwind and shadcn/ui, in the layout given in `CLAUDE.md`.
2. Local Supabase through its CLI, with migrations and a seed script.
3. Environment variables validated with Zod at startup; commit `.env.example` only.
4. Browser and server Supabase clients; a separate server-only admin client.
5. UI shell: left menu, top bar, responsive drawer on phones, toast, confirm dialog.
6. Shared components: data table, page header, empty, loading and error states, status badge.
7. `src/lib/dates` (company time zone helpers) and `src/lib/money` (decimal, INR format), with tests.
8. Scripts: `lint`, `typecheck`, `test`, `test:db`, `test:e2e`.
9. CI that runs all scripts on every pull request.
10. Staging deployment (Vercel plus a Supabase staging project, Mumbai region).
11. A database test that fails if any table in `public` has row-level security disabled.

## You do by hand
Create the GitHub, Supabase and Vercel accounts, and enter the keys yourself.

## Done when
- [ ] A fresh clone runs locally by following the README.
- [ ] CI is green.
- [ ] A merged change appears on staging.
- [ ] No secret is in the repository.

## Prompt
> Read CLAUDE.md and docs/modules/00-foundation.md. Plan this module only. List the files,
> commands, packages and the steps I must do by hand. Do not write code until I approve.
