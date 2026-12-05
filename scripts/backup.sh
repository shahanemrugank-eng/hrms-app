#!/usr/bin/env bash
# Daily database dump (see docs/operations/backup-restore.md). Needs DATABASE_URL; writes ./backups/hrms-YYYY-MM-DD.dump.
# Keeps privileges in the dump: without them a restored database has no grants and the app cannot read anything.
# Storage buckets are not in the database: copy them separately. Encrypt the output before it leaves this machine.
set -euo pipefail
: "${DATABASE_URL:?Set DATABASE_URL to the project's connection string}"
mkdir -p backups
out="backups/hrms-$(date +%F).dump"
pg_dump "$DATABASE_URL" --schema=public --schema=private --schema=auth --no-owner -Fc -f "$out"
pg_restore --list "$out" > /dev/null # the dump is readable
echo "Wrote $out ($(du -h "$out" | cut -f1))"
find backups -name 'hrms-*.dump' -mtime +30 -delete
