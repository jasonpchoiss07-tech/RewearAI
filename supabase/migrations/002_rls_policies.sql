-- ============================================================================
-- ReWear AI — Migration 002: Row Level Security (RLS) Policies & Safe RPCs
-- ============================================================================
-- Security guarantees:
--   - Users can ONLY view/edit their own private records.
--   - Users CANNOT insert/update/delete point_transactions or verification_records.
--   - Users CANNOT grant themselves points or self-verify clothing items
--     (enforced by BOTH RLS policies AND database triggers from 001).
--   - Username availability check runs via a minimal SECURITY DEFINER RPC
--     so clients never need read access to other users' profile rows.
-- ============================================================================

-- Enable RLS on all application tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scan_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clothing_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verification_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.point_transactions ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 1. PROFILES policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own"
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = id
    AND total_points = 0
  );

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- ----------------------------------------------------------------------------
-- 2. SCAN SESSIONS policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "scan_sessions_select_own" ON public.scan_sessions;
CREATE POLICY "scan_sessions_select_own"
  ON public.scan_sessions
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "scan_sessions_insert_own" ON public.scan_sessions;
CREATE POLICY "scan_sessions_insert_own"
  ON public.scan_sessions
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "scan_sessions_update_own" ON public.scan_sessions;
CREATE POLICY "scan_sessions_update_own"
  ON public.scan_sessions
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "scan_sessions_delete_own" ON public.scan_sessions;
CREATE POLICY "scan_sessions_delete_own"
  ON public.scan_sessions
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 3. SUBMISSIONS policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "submissions_select_own" ON public.submissions;
CREATE POLICY "submissions_select_own"
  ON public.submissions
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "submissions_insert_own" ON public.submissions;
CREATE POLICY "submissions_insert_own"
  ON public.submissions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND status = 'submitted'
  );

DROP POLICY IF EXISTS "submissions_update_own" ON public.submissions;
CREATE POLICY "submissions_update_own"
  ON public.submissions
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND status IN ('submitted', 'cancelled')
  );

-- ----------------------------------------------------------------------------
-- 4. CLOTHING ITEMS policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "clothing_items_select_own" ON public.clothing_items;
CREATE POLICY "clothing_items_select_own"
  ON public.clothing_items
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "clothing_items_insert_own" ON public.clothing_items;
CREATE POLICY "clothing_items_insert_own"
  ON public.clothing_items
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND verification_status = 'pending'
    AND verified_at IS NULL
  );

DROP POLICY IF EXISTS "clothing_items_update_own" ON public.clothing_items;
CREATE POLICY "clothing_items_update_own"
  ON public.clothing_items
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id AND verification_status = 'pending')
  WITH CHECK (
    auth.uid() = user_id
    AND verification_status = 'pending'
    AND verified_at IS NULL
  );

DROP POLICY IF EXISTS "clothing_items_delete_own_pending" ON public.clothing_items;
CREATE POLICY "clothing_items_delete_own_pending"
  ON public.clothing_items
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id AND verification_status = 'pending');

-- ----------------------------------------------------------------------------
-- 5. VERIFICATION RECORDS policies (READ-ONLY for owner; writes are server-only)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "verification_records_select_own" ON public.verification_records;
CREATE POLICY "verification_records_select_own"
  ON public.verification_records
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- Explicitly revoke direct client writes on verification_records
REVOKE INSERT, UPDATE, DELETE ON public.verification_records FROM anon, authenticated;

-- ----------------------------------------------------------------------------
-- 6. POINT TRANSACTIONS policies (READ-ONLY for owner; writes are server-only)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "point_transactions_select_own" ON public.point_transactions;
CREATE POLICY "point_transactions_select_own"
  ON public.point_transactions
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- Explicitly revoke direct client writes on point_transactions
REVOKE INSERT, UPDATE, DELETE ON public.point_transactions FROM anon, authenticated;

-- ----------------------------------------------------------------------------
-- Safe RPC: check username availability without exposing other profiles
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_username_available(candidate text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE lower(username) = lower(trim(candidate))
      AND (auth.uid() IS NULL OR id <> auth.uid())
  );
$$;

GRANT EXECUTE ON FUNCTION public.is_username_available(text) TO anon, authenticated;
