-- Module 08: a membership state for people who have accepted their invitation but have not joined yet.
-- Kept in its own migration: a new enum value cannot be used in the transaction that adds it.
-- my_role() and every "status = 'active'" check ignore this state, so a pre-joiner reaches nothing
-- except what module 08 grants them explicitly (their own onboarding).
alter type public.membership_status add value if not exists 'pre_joining';
