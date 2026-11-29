# Performance at 500 employees and a year of data

`supabase/tests/perf/load.psql` builds a company of 500 people (1 admin, 50 managers with 9 reports each), 50
projects of 20 tasks, a year of weekly timesheets with daily entries (130,000 time entries), two attendance punches a
working day (260,000), and the attendance days, then times the heavy screens and reports **as an admin, a manager and
a member**, so row-level security runs as in the app. Everything is rolled back.

```bash
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f supabase/tests/perf/load.psql
```

## Results (local Docker, 29 Nov 2026)

| Query                                         | Before | After                                       |
| --------------------------------------------- | ------ | ------------------------------------------- |
| Time report, a year, admin                    | 148 s  | 0.2 s                                       |
| Time report, a year, manager                  | 150 s  | 0.03 s                                      |
| A member's attendance, a month                | 14.4 s | 0.015 s                                     |
| A member's time entries, a week               | 5.5 s  | 0.011 s                                     |
| A manager's team week of time entries         | 5.8 s  | 0.010 s                                     |
| All time entries a member can see (full scan) | 191 s  | 0.033 s                                     |
| Attendance report, a year, admin              | 0.6 s  | 0.09 s                                      |
| Daily attendance view, admin (500 rows)       | 0.66 s | 0.007 s                                     |
| Leave balances report, admin (500 people)     | 1.7 s  | 2.0 s (per person, acceptable for a report) |
| Missing days, 14 days, admin                  | 1.0 s  | 1.2 s (expected hours per person)           |
| Payroll inputs for 500 people                 | —      | 0.41 s (487 KB)                             |
| Payroll blockers                              | —      | 0.013 s                                     |

## Why it was slow, and the rule now

Policies like `using (private.can_see_time_of(employee_id))` call a function **for every row**, and each call runs
several lookups (about 1.5 ms). At 130,000 rows that is minutes. The fix keeps the same rules but writes them as
sets computed once per query:

```sql
using (employee_id in (select private.time_visible_employee_ids()))
```

Postgres evaluates the subquery once (a "hashed SubPlan") and checks each row with a hash lookup. **Write new
policies on tables that grow with time in this form.** The set helpers are in migration
`20261129090000_rls_performance.sql`; each names the function whose rule it repeats.
