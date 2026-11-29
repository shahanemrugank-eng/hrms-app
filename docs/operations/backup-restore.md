# Backups and restore

**Status (29 Nov 2026):** the procedure below was rehearsed on the local database: dump, restore into a new
database, then compare. Row counts and the schema fingerprint (functions, policies, grants, constraints, indexes,
row-level security) matched. **A restore of the real staging or production backup has not been tried yet**: that
is the owner's step and a "Done when" item of module 07.

## What is backed up

| Layer                                       | How                                                                                                                            | Kept                                 |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------ |
| Database (all company data)                 | Supabase daily backups (Pro plan and above); point-in-time recovery as an add-on                                               | 7 days (Pro), longer on higher plans |
| Database, our own copy                      | `scripts/backup.sh` (below), run daily from a trusted machine or CI, stored encrypted off Supabase                             | 30 days suggested                    |
| Files (documents, photos, task attachments) | Supabase Storage is **not** in the database backup: copy the buckets (`supabase storage` or the S3 API) with the database dump | Same as the dump                     |
| Code and migrations                         | GitHub                                                                                                                         | Forever                              |

The encryption key `PII_ENCRYPTION_KEY` must be kept in the password manager: without it PAN and bank account
numbers in any backup cannot be read. Never store it next to the backups.

## Taking a dump

```bash
pg_dump "$DATABASE_URL" --schema=public --schema=private --schema=auth --no-owner -Fc -f hrms-$(date +%F).dump
```

**Keep privileges in the dump** (do not add `--no-privileges`). The rehearsal showed that without them the restored
database has no grants for `authenticated`, and every screen fails.

## Restoring (into a new project, never over the live one)

1. Create a new Supabase project in the same region; note its connection string.
2. `pg_restore -d "$NEW_DATABASE_URL" --no-owner hrms-YYYY-MM-DD.dump` ("schema already exists" notices are harmless).
3. Copy the storage buckets.
4. Check: run the fingerprint query (in `docs/database-setup.md`) on both databases and compare row counts of
   `employees`, `time_entries`, `payroll_items`, `audit_log` and `auth.users`.
5. Point a staging deploy at the new project, sign in as an admin, open People, a payslip PDF and a document.
6. Record the date, who did it, how long it took and anything that went wrong at the end of this file.

## Rehearsals

| Date        | Where          | Result                                                                     |
| ----------- | -------------- | -------------------------------------------------------------------------- |
| 29 Nov 2026 | Local (Docker) | Counts and schema identical; found that `--no-privileges` drops all grants |
