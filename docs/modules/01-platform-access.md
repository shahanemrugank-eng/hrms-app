# Module 01: Platform and access

**Goal:** several companies in one app, with isolation proven by tests.
**Depends on:** 00. This is the most important module; do not rush it.

## Tables
| Table | Columns |
| --- | --- |
| companies | name, slug (unique), status (active, suspended), timezone, settings jsonb, fallback_approver_id (membership, nullable) |
| profiles | id = auth user id, full_name, email, phone |
| platform_admins | user_id |
| memberships | company_id, user_id, role (admin, manager, member), status (invited, active, inactive); unique (company_id, user_id) |
| invitations | company_id, email, role, token_hash, expires_at, accepted_at |
| support_grants | company_id, granted_by, reason, expires_at, revoked_at |
| audit_log | company_id (null for platform events), actor_id, action, entity, entity_id, before jsonb, after jsonb, created_at |
| notifications | company_id, user_id, type, title, link, read_at |

## Shared building blocks (later modules reuse these)
- SQL helpers: `is_platform_admin()`, `my_role(company_id)`, `is_member(company_id)`, `has_support_access(company_id)`.
- `src/lib/capabilities.ts`: one map from role to capability, for example `company.settings`, `people.manage`. Each module adds its own.
- `requireCapability(companyId, capability)` for server actions.
- `audit()` written in the same transaction as the change. Sensitive values are masked.
- `notify()` for in-app and email. Email carries a link, not sensitive content.

## Rules
- Invite-only. No public sign-up.
- Invitation links are single use and expire in 7 days.
- Two-step sign-in (authenticator app) is required for super admins and admins.
- A company always keeps at least one active admin (enforce in the database).
- A suspended company's users cannot read or write its data.
- Users are deactivated, never deleted.
- Support access is read-only, off by default, at most 72 hours, granted by a company admin, and logged.
- The first super admin is created by a one-off server script, never through the UI.

## Access
| Data | Super admin | Admin | Manager, Member |
| --- | --- | --- | --- |
| companies | read, create, suspend | read, update own | read own |
| memberships | invite first admin | manage | read own |
| audit_log | platform events | own company | none |
| notifications | own | own | own |

## Screens
Sign in, accept invitation, reset password, two-step setup, company switcher,
platform console (companies, status, invite admin, user counts, platform audit),
company settings, users and roles, audit log, notification list.

## Tests that must pass
- [x] A user of company A gets zero rows from company B on every table, and cannot insert or update there. (`01_tenant_isolation`)
- [x] A member cannot change their own role. (`01_roles`)
- [x] The last admin cannot be demoted or deactivated. (`01_last_admin`, e2e `access.spec`)
- [x] A suspended company is blocked. (`01_suspension`, e2e `access.spec`)
- [x] Super admin reads no company data without a grant; an expired or revoked grant gives nothing. (`01_support_access`)
- [x] Expired and reused invitations fail. (`01_invitations`, e2e `access.spec`)
- [x] audit_log cannot be updated or deleted by the app. (`01_audit_log`)

## Prompt
> Read CLAUDE.md and docs/modules/01-platform-access.md. Plan this module only.
> Write the cross-company database tests first, then migrations and policies, then actions and screens.
> Wait for my approval of the plan.
