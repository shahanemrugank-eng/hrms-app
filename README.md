# HRMS

Multi-company HR app — people, leave and work tracking. Next.js + Supabase.
Specs live in [`docs/modules`](docs/modules); working rules in [`CLAUDE.md`](CLAUDE.md).

## Run locally

Requirements: Node 22+, pnpm 10 (`corepack enable`), Docker.

```bash
git clone https://github.com/shahanemrugank-eng/hrms-app.git
cd hrms-app
pnpm install
pnpm db:start            # starts local Supabase; prints API URL and keys
cp .env.example .env.local   # paste API_URL, ANON_KEY and SERVICE_ROLE_KEY from the previous step
openssl rand -base64 32      # paste as PII_ENCRYPTION_KEY in .env.local
pnpm dev                 # http://localhost:3000
```

The app refuses to start if an environment variable is missing or invalid, and says which one.

### Demo accounts (local only)

`pnpm db:start` / `pnpm db:reset` loads demo data. Every password is `Password123`.

| Email                 | Role                                                 |
| --------------------- | ---------------------------------------------------- |
| `super@hrms.local`    | Platform super admin                                 |
| `admin@acme.local`    | Admin, Acme                                          |
| `manager@acme.local`  | Manager, Acme                                        |
| `member@acme.local`   | Member, Acme                                         |
| `admin@globex.local`  | Admin, Globex                                        |
| `member@globex.local` | Member of Globex and Acme (try the company switcher) |

Acme also has demo employees, departments, an alternate-Saturday work week, 2026 holidays and an announcement.

Admins and the super admin must set up two-step sign-in (any authenticator app) on first sign-in.
Emails the app sends (invitations, password resets, notifications) land in Mailpit: http://127.0.0.1:54324.

### First super admin

There is no sign-up and no UI for this. Run once per environment:

```bash
pnpm admin:create-super-admin --email you@example.com --name "Your Name"
```

It prints a one-time link to set the password.

## Scripts

| Script               | What it does                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------- |
| `pnpm dev`           | Dev server                                                                                        |
| `pnpm lint`          | ESLint, zero warnings allowed                                                                     |
| `pnpm typecheck`     | TypeScript, strict                                                                                |
| `pnpm test`          | Unit tests (Vitest)                                                                               |
| `pnpm test:db`       | Database tests (pgTAP) against local Supabase                                                     |
| `pnpm test:e2e`      | Browser tests (Playwright, desktop and phone). First run: `pnpm exec playwright install chromium` |
| `pnpm db:reset`      | Rebuild the local database from migrations and seed                                               |
| `pnpm db:new <name>` | New migration file                                                                                |

## More

- [Database setup](docs/database-setup.md)
- [Staging deployment](docs/deployment.md)
