# ReWear AI — Supabase Database, RLS & Storage Setup

Run the three SQL migration files in order inside the **Supabase Dashboard → SQL Editor** (or via `supabase db push` if using the Supabase CLI):

1. `supabase/migrations/001_initial_schema.sql` — Creates normalized tables (`profiles`, `scan_sessions`, `submissions`, `clothing_items`, `verification_records`, `point_transactions`), indexes, constraints, anti-tampering triggers, auto-profile trigger, and `leaderboard_summary` view.
2. `supabase/migrations/002_rls_policies.sql` — Enables Row Level Security on all tables, enforces owner-only access, blocks client-side writes to `point_transactions` and `verification_records`, and creates the safe `is_username_available` RPC.
3. `supabase/migrations/003_storage_buckets.sql` — Creates `avatars` (public read, 2 MB) and `clothing-images` (private, 5 MB) buckets with per-user folder RLS policies.
4. `supabase/migrations/004_statistics_points_leaderboard.sql` — Adds `processed` lifecycle state, configurable `point_rules` (default `10` pts/verified item), duplicate-point unique constraint, server-only `award_points_for_verified_item`, and UTC-consistent Monthly & All-Time Global Leaderboard RPCs.
5. `supabase/migrations/005_submission_and_verification_workflow.sql` — Adds protected `profiles.role`, full clothing lifecycle (`scanned`/`pending` → `submitted` → `verified` → `processed` | `rejected`), owner submission RLS, and atomic server-only `staff_verify_clothing_item` RPC with self-verification prevention and audit-safe point reversal.

## Auth Redirect URLs

In **Supabase Dashboard → Authentication → URL Configuration**, add:

- Site URL: `http://localhost:5175`
- Additional Redirect URLs:
  - `http://localhost:5175/reset-password`
  - `http://localhost:5175/profile`
  - (and your production Vercel URLs when deployed)
