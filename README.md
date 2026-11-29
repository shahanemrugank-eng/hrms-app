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
pnpm dev                 # http://localhost:3000
```

The app refuses to start if an environment variable is missing or invalid, and says which one.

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
