# Module 04: Work assignment and tracking

**Goal:** projects and tasks that time entries can attach to.
**Depends on:** 02.

## Tables
| Table | Columns |
| --- | --- |
| projects | name, code, description, owner_id (employee), status (active, on_hold, closed), start_date, end_date |
| project_members | project_id, employee_id |
| tasks | project_id, title, description, assignee_id, created_by, status (todo, in_progress, in_review, done, blocked), blocked_reason, priority (low, medium, high), due_date, estimate_minutes, completed_at |
| task_comments | task_id, author_id, body |
| task_attachments | task_id, storage_path, name, size, uploaded_by |

## Rules
- Admins manage all projects. Managers create projects and manage those they own.
- Project members see its tasks. An assignee must be a project member.
- An assignee changes status and comments. Owner or admin changes assignee, due date and estimate.
- Blocked requires a reason. Done sets `completed_at`; reopening clears it.
- Closed projects accept no new tasks or time.
- Archive, do not delete, tasks that have time logged.
- Attachments: private bucket, size and type limits.
- Notify on assignment, comment and approaching due date.

## Screens
Project list, project board and list, task side panel, My tasks (overdue, today, later),
team workload (open tasks and estimated hours per person).

## Tests that must pass
- [ ] A non-member of a project cannot read its tasks or attachments.
- [ ] An assignee cannot reassign or change the due date.
- [ ] A manager cannot edit another manager's project.
- [ ] A closed project rejects new tasks.

## Prompt
> Read CLAUDE.md and docs/modules/04-work.md. Plan this module only. Keep it simple: no Gantt,
> sprints or dependencies. Wait for my approval.
