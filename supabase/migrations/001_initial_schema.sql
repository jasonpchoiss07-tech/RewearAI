-- ============================================================================
-- ReWear AI — Migration 001: Core Normalized Database Schema & Integrity Triggers
-- ============================================================================
-- Tables:
--   1. public.profiles
--   2. public.scan_sessions
--   3. public.submissions
--   4. public.clothing_items
--   5. public.verification_records
--   6. public.point_transactions
-- Plus:
--   - public.leaderboard_summary (read-only public view exposing NO private PII)
--   - Automatic profile provisioning on auth.users signup
--   - Anti-tampering triggers protecting points, verification status, and totals
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- Helper: auto-update updated_at column
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- Helper: returns true only when executed by Supabase service_role or DB owner
CREATE OR REPLACE FUNCTION public.is_server_role()
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(current_setting('request.jwt.claim.role', true), '') = 'service_role'
      OR current_user IN ('postgres', 'supabase_admin', 'service_role');
$$;

-- ----------------------------------------------------------------------------
-- 1. PROFILES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text NOT NULL,
  email text NOT NULL,
  avatar_url text,
  country text NOT NULL DEFAULT 'Indonesia',
  total_points integer NOT NULL DEFAULT 0 CHECK (total_points >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profiles_username_length CHECK (char_length(username) BETWEEN 3 AND 30),
  CONSTRAINT profiles_username_format CHECK (username ~ '^[A-Za-z0-9_.-]+$'),
  CONSTRAINT profiles_country_length CHECK (char_length(country) BETWEEN 2 AND 100)
);

-- Case-insensitive unique username constraint
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_username_lower
  ON public.profiles (lower(username));

CREATE INDEX IF NOT EXISTS idx_profiles_country
  ON public.profiles (country);

CREATE INDEX IF NOT EXISTS idx_profiles_total_points_desc
  ON public.profiles (total_points DESC, created_at ASC);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Prevent authenticated users from giving themselves points or mutating immutable fields
CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT public.is_server_role() THEN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Cannot modify profile id';
    END IF;
    IF NEW.total_points IS DISTINCT FROM OLD.total_points THEN
      RAISE EXCEPTION 'Points can only be modified by server-side verification processes';
    END IF;
    IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Cannot modify account creation timestamp';
    END IF;
    IF NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'Email must be updated through Supabase Authentication';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_protect_sensitive ON public.profiles;
CREATE TRIGGER trg_profiles_protect_sensitive
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_sensitive_columns();

-- Auto-create profile row whenever a new user signs up in auth.users
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  raw_name text;
  sanitized text;
  candidate text;
  user_country text;
BEGIN
  raw_name := COALESCE(
    NEW.raw_user_meta_data ->> 'username',
    split_part(COALESCE(NEW.email, ''), '@', 1),
    'rewear_user'
  );
  sanitized := regexp_replace(raw_name, '[^A-Za-z0-9_.-]', '', 'g');
  IF char_length(sanitized) < 3 THEN
    sanitized := 'user_' || left(replace(NEW.id::text, '-', ''), 8);
  END IF;
  candidate := left(sanitized, 24);

  -- Ensure uniqueness if another user already claimed the same username (case-insensitive)
  IF EXISTS (SELECT 1 FROM public.profiles WHERE lower(username) = lower(candidate)) THEN
    candidate := left(sanitized, 21) || '_' || left(replace(NEW.id::text, '-', ''), 6);
  END IF;

  user_country := COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'country'), ''), 'Indonesia');

  INSERT INTO public.profiles (id, username, email, avatar_url, country, total_points)
  VALUES (
    NEW.id,
    candidate,
    COALESCE(NEW.email, ''),
    NEW.raw_user_meta_data ->> 'avatar_url',
    left(user_country, 100),
    0
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 2. SCAN SESSIONS (supports single & future batch scans)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.scan_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text,
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'completed', 'cancelled')),
  item_count integer NOT NULL DEFAULT 0 CHECK (item_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_scan_sessions_user_created
  ON public.scan_sessions (user_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_scan_sessions_updated_at ON public.scan_sessions;
CREATE TRIGGER trg_scan_sessions_updated_at
  BEFORE UPDATE ON public.scan_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. SUBMISSIONS (clothing collection requests)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  scan_session_id uuid REFERENCES public.scan_sessions(id) ON DELETE SET NULL,
  pickup_full_name text NOT NULL CHECK (char_length(trim(pickup_full_name)) BETWEEN 2 AND 120),
  pickup_email text NOT NULL CHECK (char_length(trim(pickup_email)) BETWEEN 5 AND 254),
  pickup_whatsapp text NOT NULL CHECK (char_length(trim(pickup_whatsapp)) BETWEEN 8 AND 30),
  pickup_address text NOT NULL CHECK (char_length(trim(pickup_address)) BETWEEN 10 AND 500),
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'in_review', 'verified', 'collected', 'cancelled')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_submissions_user_created
  ON public.submissions (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_submissions_status
  ON public.submissions (status);

DROP TRIGGER IF EXISTS trg_submissions_updated_at ON public.submissions;
CREATE TRIGGER trg_submissions_updated_at
  BEFORE UPDATE ON public.submissions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Prevent users from self-verifying or marking submissions as collected
CREATE OR REPLACE FUNCTION public.protect_submission_status()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT public.is_server_role() THEN
    IF TG_OP = 'INSERT' AND NEW.status <> 'submitted' THEN
      RAISE EXCEPTION 'New submissions must start with status = submitted';
    END IF;
    IF TG_OP = 'UPDATE' THEN
      IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
        RAISE EXCEPTION 'Cannot reassign submission owner';
      END IF;
      IF NEW.status IS DISTINCT FROM OLD.status AND NOT (OLD.status = 'submitted' AND NEW.status = 'cancelled') THEN
        RAISE EXCEPTION 'Submission verification status can only be changed server-side';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_submissions_protect_status ON public.submissions;
CREATE TRIGGER trg_submissions_protect_status
  BEFORE INSERT OR UPDATE ON public.submissions
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_submission_status();

-- ----------------------------------------------------------------------------
-- 4. CLOTHING ITEMS (individual scanned/submitted garments)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.clothing_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  scan_session_id uuid REFERENCES public.scan_sessions(id) ON DELETE SET NULL,
  submission_id uuid REFERENCES public.submissions(id) ON DELETE SET NULL,
  image_path text NOT NULL,
  image_url text,
  predicted_condition text
    CHECK (predicted_condition IS NULL OR predicted_condition IN ('GOOD', 'MINOR_DAMAGE', 'SEVERE_DAMAGE', 'UNCERTAIN')),
  recommended_action text
    CHECK (recommended_action IS NULL OR recommended_action IN ('DONATE', 'REPAIR', 'RECYCLE', 'NEEDS_MANUAL_REVIEW')),
  confidence numeric(5, 4)
    CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  probabilities jsonb,
  model_version text,
  explanation text,
  verification_status text NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending', 'verified', 'rejected', 'needs_manual_review')),
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_clothing_items_user_created
  ON public.clothing_items (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_clothing_items_submission
  ON public.clothing_items (submission_id);

CREATE INDEX IF NOT EXISTS idx_clothing_items_scan_session
  ON public.clothing_items (scan_session_id);

CREATE INDEX IF NOT EXISTS idx_clothing_items_verification_status
  ON public.clothing_items (verification_status);

DROP TRIGGER IF EXISTS trg_clothing_items_updated_at ON public.clothing_items;
CREATE TRIGGER trg_clothing_items_updated_at
  BEFORE UPDATE ON public.clothing_items
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Prevent users from self-verifying clothing items
CREATE OR REPLACE FUNCTION public.protect_clothing_item_verification()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT public.is_server_role() THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.verification_status <> 'pending' OR NEW.verified_at IS NOT NULL THEN
        RAISE EXCEPTION 'Users cannot mark clothing items as verified';
      END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
        RAISE EXCEPTION 'Cannot reassign clothing item owner';
      END IF;
      IF NEW.verification_status IS DISTINCT FROM OLD.verification_status
         OR NEW.verified_at IS DISTINCT FROM OLD.verified_at THEN
        RAISE EXCEPTION 'Verification status can only be modified server-side';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_clothing_items_protect_verification ON public.clothing_items;
CREATE TRIGGER trg_clothing_items_protect_verification
  BEFORE INSERT OR UPDATE ON public.clothing_items
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_clothing_item_verification();

-- ----------------------------------------------------------------------------
-- 5. VERIFICATION RECORDS (server-side audit log of garment verification)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.verification_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clothing_item_id uuid NOT NULL REFERENCES public.clothing_items(id) ON DELETE CASCADE,
  submission_id uuid REFERENCES public.submissions(id) ON DELETE SET NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reviewer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  previous_status text NOT NULL
    CHECK (previous_status IN ('pending', 'verified', 'rejected', 'needs_manual_review')),
  new_status text NOT NULL
    CHECK (new_status IN ('pending', 'verified', 'rejected', 'needs_manual_review')),
  verified_condition text
    CHECK (verified_condition IS NULL OR verified_condition IN ('GOOD', 'MINOR_DAMAGE', 'SEVERE_DAMAGE', 'UNCERTAIN')),
  verified_action text
    CHECK (verified_action IS NULL OR verified_action IN ('DONATE', 'REPAIR', 'RECYCLE', 'NEEDS_MANUAL_REVIEW')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_verification_records_user_created
  ON public.verification_records (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_verification_records_item
  ON public.verification_records (clothing_item_id);

-- ----------------------------------------------------------------------------
-- 6. POINT TRANSACTIONS (immutable server-managed ledger)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.point_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  clothing_item_id uuid REFERENCES public.clothing_items(id) ON DELETE SET NULL,
  submission_id uuid REFERENCES public.submissions(id) ON DELETE SET NULL,
  verification_record_id uuid REFERENCES public.verification_records(id) ON DELETE SET NULL,
  points integer NOT NULL CHECK (points <> 0),
  reason text NOT NULL CHECK (char_length(trim(reason)) BETWEEN 3 AND 255),
  category text
    CHECK (category IS NULL OR category IN ('DONATE', 'REPAIR', 'RECYCLE', 'BONUS', 'ADJUSTMENT')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_point_transactions_user_created
  ON public.point_transactions (user_id, created_at DESC);

-- Atomically recalculate profiles.total_points whenever point_transactions change
CREATE OR REPLACE FUNCTION public.sync_profile_total_points()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_user uuid;
BEGIN
  target_user := COALESCE(NEW.user_id, OLD.user_id);
  UPDATE public.profiles
  SET total_points = GREATEST(
    0,
    COALESCE((SELECT SUM(points)::integer FROM public.point_transactions WHERE user_id = target_user), 0)
  )
  WHERE id = target_user;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_point_transactions_sync_total ON public.point_transactions;
CREATE TRIGGER trg_point_transactions_sync_total
  AFTER INSERT OR UPDATE OR DELETE ON public.point_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_profile_total_points();

-- ----------------------------------------------------------------------------
-- Safe Leaderboard View (public-safe fields ONLY — never exposes PII)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.leaderboard_summary AS
SELECT
  p.id AS user_id,
  p.username,
  p.avatar_url,
  p.country,
  p.total_points,
  COALESCE(COUNT(ci.id) FILTER (WHERE ci.verification_status = 'verified'), 0)::integer AS verified_items_count,
  p.created_at
FROM public.profiles p
LEFT JOIN public.clothing_items ci ON ci.user_id = p.id
GROUP BY p.id, p.username, p.avatar_url, p.country, p.total_points, p.created_at;
