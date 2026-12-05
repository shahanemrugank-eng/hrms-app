# Production setup and pilot

## Separate production project (not done yet)

The "HRMS" Supabase project is staging (and is in Singapore). Production needs its own project and keys:

1. Create a Supabase project in **South Asia (Mumbai)**, Pro plan (daily backups), strong database password.
2. Apply the migrations with `supabase db push` (or the connector), then check the fingerprint against staging.
3. A new `PII_ENCRYPTION_KEY` (never reuse staging's), new service role key, SMTP for real email.
4. Vercel: a production environment with these variables; `NEXT_PUBLIC_APP_URL` = the real domain.
5. Auth: sign-up disabled, site URL and redirect URLs set, rate limits set, email templates reviewed.
6. Create the super admin (`pnpm admin:create-super-admin`), set up two-step sign-in, create the company.
7. Have the accountant verify the statutory rules (Platform → Statutory rules) before the first payroll.

## Pilot (from the module 07 spec)

1. One team uses time and leave for two weeks.
2. Payroll runs alongside the current method for at least two months.
3. Switch only after both months match to the rupee. **Do not make April the first live payroll** (new financial
   year, new ESI contribution period).

## Done when (module 07)

| Item                                         | Status                                                                                             |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| No open critical or high findings            | App audit and dependency audit clean; the attacker-style review (separate session) has not run yet |
| Restore has been tried successfully          | Rehearsed locally; a real staging/production restore is still to do                                |
| Someone other than you has reviewed security | Not yet                                                                                            |
| A short user guide exists for each role      | Yes: `docs/guides`                                                                                 |
