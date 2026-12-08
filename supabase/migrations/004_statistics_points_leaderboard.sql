-- ============================================================================
-- ReWear AI — Migration 004: Statistics Lifecycle, Point Rules & Global Leaderboard
-- ============================================================================
-- Adds:
--   1. `processed` lifecycle state + `processed_at` on `public.clothing_items`
--      so Scanned / Submitted / Verified / Processed are cleanly separated.
--   2. Configurable `public.point_rules` table (default: 1 verified item = 10 pts).
--   3. `transaction_type` + partial UNIQUE index on `public.point_transactions`
--      guaranteeing points can be awarded AT MOST ONCE per verified clothing item.
--   4. Server-only `public.award_points_for_verified_item(...)` function.
--   5. Secure UTC-consistent Global Leaderboard RPCs (`monthly` & `all_time`)
--      ranked strictly by VERIFIED CLOTHING ITEM COUNT (never scans/photos/points).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Extend clothing_items lifecycle: pending | verified | processed | rejected | needs_manual_review
-- ----------------------------------------------------------------------------
ALTER TABLE public.clothing_items
  ADD COLUMN IF NOT EXISTS processed_at timestamptz;

ALTER TABLE public.clothing_items
  DROP CONSTRAINT IF EXISTS clothing_items_verification_status_check;

ALTER TABLE public.clothing_items
  ADD CONSTRAINT clothing_items_verification_status_check
  CHECK (verification_status IN ('pending', 'verified', 'processed', 'rejected', 'needs_manual_review'));

CREATE INDEX IF NOT EXISTS idx_clothing_items_verified_at
  ON public.clothing_items (verified_at DESC)
  WHERE verification_status IN ('verified', 'processed');

-- Also protect processed_at from client tampering
CREATE OR REPLACE FUNCTION public.protect_clothing_item_verification()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT public.is_server_role() THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.verification_status <> 'pending'
         OR NEW.verified_at IS NOT NULL
         OR NEW.processed_at IS NOT NULL THEN
        RAISE EXCEPTION 'Users cannot mark clothing items as verified or processed';
      END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
        RAISE EXCEPTION 'Cannot reassign clothing item owner';
      END IF;
      IF NEW.verification_status IS DISTINCT FROM OLD.verification_status
         OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
         OR NEW.processed_at IS DISTINCT FROM OLD.processed_at THEN
        RAISE EXCEPTION 'Verification and processing status can only be modified server-side';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Configurable Point Rules (read-only for clients, server-managed)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.point_rules (
  rule_key text PRIMARY KEY,
  points integer NOT NULL CHECK (points > 0),
  description text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.point_rules (rule_key, points, description)
VALUES (
  'verified_clothing_item',
  10,
  'Default points awarded once per physically verified clothing item.'
)
ON CONFLICT (rule_key) DO NOTHING;

ALTER TABLE public.point_rules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "point_rules_public_read" ON public.point_rules;
CREATE POLICY "point_rules_public_read"
  ON public.point_rules
  FOR SELECT
  TO anon, authenticated
  USING (true);

REVOKE INSERT, UPDATE, DELETE ON public.point_rules FROM anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Strengthen point_transactions: transaction_type + duplicate-award prevention
-- ----------------------------------------------------------------------------
ALTER TABLE public.point_transactions
  ADD COLUMN IF NOT EXISTS transaction_type text NOT NULL DEFAULT 'VERIFICATION_REWARD';

ALTER TABLE public.point_transactions
  DROP CONSTRAINT IF EXISTS point_transactions_transaction_type_check;

ALTER TABLE public.point_transactions
  ADD CONSTRAINT point_transactions_transaction_type_check
  CHECK (transaction_type IN ('VERIFICATION_REWARD', 'BONUS', 'ADJUSTMENT'));

-- Enforce AT MOST ONE verification reward transaction per clothing_item_id
CREATE UNIQUE INDEX IF NOT EXISTS uq_point_transactions_one_reward_per_item
  ON public.point_transactions (clothing_item_id)
  WHERE clothing_item_id IS NOT NULL AND transaction_type = 'VERIFICATION_REWARD';

-- ----------------------------------------------------------------------------
-- 4. Server-only idempotent point awarding function
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.award_points_for_verified_item(
  p_clothing_item_id uuid,
  p_verification_record_id uuid DEFAULT NULL,
  p_points_override integer DEFAULT NULL
)
RETURNS public.point_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item public.clothing_items%ROWTYPE;
  v_points integer;
  v_category text;
  v_reason text;
  v_tx public.point_transactions%ROWTYPE;
BEGIN
  IF NOT public.is_server_role() THEN
    RAISE EXCEPTION 'Only server-side verification processes can award points';
  END IF;

  SELECT * INTO v_item
  FROM public.clothing_items
  WHERE id = p_clothing_item_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Clothing item % not found', p_clothing_item_id;
  END IF;

  IF v_item.verification_status NOT IN ('verified', 'processed') THEN
    RAISE EXCEPTION 'Cannot award points for unverified clothing item (status=%)', v_item.verification_status;
  END IF;

  -- Return existing reward if already awarded (idempotent duplicate prevention)
  SELECT * INTO v_tx
  FROM public.point_transactions
  WHERE clothing_item_id = p_clothing_item_id
    AND transaction_type = 'VERIFICATION_REWARD'
  LIMIT 1;

  IF FOUND THEN
    RETURN v_tx;
  END IF;

  IF p_points_override IS NOT NULL AND p_points_override > 0 THEN
    v_points := p_points_override;
  ELSE
    SELECT points INTO v_points
    FROM public.point_rules
    WHERE rule_key = 'verified_clothing_item';
    v_points := COALESCE(v_points, 10);
  END IF;

  v_category := CASE
    WHEN v_item.recommended_action IN ('DONATE', 'REPAIR', 'RECYCLE') THEN v_item.recommended_action
    ELSE 'BONUS'
  END;

  v_reason := 'Verified clothing contribution (' || COALESCE(v_item.recommended_action, 'ASSESSED') || ')';

  INSERT INTO public.point_transactions (
    user_id,
    clothing_item_id,
    submission_id,
    verification_record_id,
    points,
    reason,
    category,
    transaction_type
  )
  VALUES (
    v_item.user_id,
    v_item.id,
    v_item.submission_id,
    p_verification_record_id,
    v_points,
    v_reason,
    v_category,
    'VERIFICATION_REWARD'
  )
  RETURNING * INTO v_tx;

  RETURN v_tx;
END;
$$;

REVOKE ALL ON FUNCTION public.award_points_for_verified_item(uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.award_points_for_verified_item(uuid, uuid, integer) TO service_role;

-- ----------------------------------------------------------------------------
-- 5. Update leaderboard_summary view (counts verified + processed items)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.leaderboard_summary AS
SELECT
  p.id AS user_id,
  p.username,
  p.avatar_url,
  p.country,
  p.total_points,
  COALESCE(
    COUNT(DISTINCT ci.id) FILTER (WHERE ci.verification_status IN ('verified', 'processed')),
    0
  )::integer AS verified_items_count,
  p.created_at
FROM public.profiles p
LEFT JOIN public.clothing_items ci ON ci.user_id = p.id
GROUP BY p.id, p.username, p.avatar_url, p.country, p.total_points, p.created_at;

-- ----------------------------------------------------------------------------
-- 6. Global Leaderboard RPCs (Monthly UTC & All-Time, ranked by verified count)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_global_leaderboard(
  p_scope text DEFAULT 'all_time',
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  rank bigint,
  user_id uuid,
  username text,
  avatar_url text,
  country text,
  verified_count integer,
  total_entries bigint,
  period_month_utc text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_scope text := lower(COALESCE(p_scope, 'all_time'));
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
  v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
  v_month_start timestamptz := date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  v_month_end timestamptz := (date_trunc('month', now() AT TIME ZONE 'UTC') + interval '1 month') AT TIME ZONE 'UTC';
  v_period_label text := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM');
BEGIN
  IF v_scope NOT IN ('monthly', 'all_time') THEN
    RAISE EXCEPTION 'Invalid leaderboard scope: %. Expected monthly or all_time.', p_scope;
  END IF;

  RETURN QUERY
  WITH verified_counts AS (
    SELECT
      ci.user_id,
      COUNT(DISTINCT ci.id)::integer AS verified_count,
      MIN(COALESCE(ci.verified_at, ci.updated_at, ci.created_at)) AS first_verified_at
    FROM public.clothing_items ci
    WHERE ci.verification_status IN ('verified', 'processed')
      AND (
        v_scope = 'all_time'
        OR (
          COALESCE(ci.verified_at, ci.updated_at) >= v_month_start
          AND COALESCE(ci.verified_at, ci.updated_at) < v_month_end
        )
      )
    GROUP BY ci.user_id
    HAVING COUNT(DISTINCT ci.id) > 0
  ),
  ranked AS (
    SELECT
      ROW_NUMBER() OVER (
        ORDER BY vc.verified_count DESC, vc.first_verified_at ASC, p.username ASC
      ) AS rank,
      p.id AS user_id,
      p.username,
      p.avatar_url,
      p.country,
      vc.verified_count,
      COUNT(*) OVER () AS total_entries
    FROM verified_counts vc
    INNER JOIN public.profiles p ON p.id = vc.user_id
  )
  SELECT
    r.rank,
    r.user_id,
    r.username,
    r.avatar_url,
    r.country,
    r.verified_count,
    r.total_entries,
    CASE WHEN v_scope = 'monthly' THEN v_period_label ELSE NULL END AS period_month_utc
  FROM ranked r
  ORDER BY r.rank ASC
  LIMIT v_limit
  OFFSET v_offset;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_global_leaderboard(text, integer, integer) TO anon, authenticated;

-- Returns the signed-in user's personal standing on the Monthly or All-Time leaderboard
CREATE OR REPLACE FUNCTION public.get_my_leaderboard_rank(
  p_scope text DEFAULT 'all_time'
)
RETURNS TABLE (
  rank bigint,
  user_id uuid,
  username text,
  avatar_url text,
  country text,
  verified_count integer,
  total_entries bigint,
  period_month_utc text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_scope text := lower(COALESCE(p_scope, 'all_time'));
  v_month_start timestamptz := date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  v_month_end timestamptz := (date_trunc('month', now() AT TIME ZONE 'UTC') + interval '1 month') AT TIME ZONE 'UTC';
  v_period_label text := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM');
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  IF v_scope NOT IN ('monthly', 'all_time') THEN
    RAISE EXCEPTION 'Invalid leaderboard scope: %. Expected monthly or all_time.', p_scope;
  END IF;

  RETURN QUERY
  WITH verified_counts AS (
    SELECT
      ci.user_id,
      COUNT(DISTINCT ci.id)::integer AS verified_count,
      MIN(COALESCE(ci.verified_at, ci.updated_at, ci.created_at)) AS first_verified_at
    FROM public.clothing_items ci
    WHERE ci.verification_status IN ('verified', 'processed')
      AND (
        v_scope = 'all_time'
        OR (
          COALESCE(ci.verified_at, ci.updated_at) >= v_month_start
          AND COALESCE(ci.verified_at, ci.updated_at) < v_month_end
        )
      )
    GROUP BY ci.user_id
    HAVING COUNT(DISTINCT ci.id) > 0
  ),
  ranked AS (
    SELECT
      ROW_NUMBER() OVER (
        ORDER BY vc.verified_count DESC, vc.first_verified_at ASC, p.username ASC
      ) AS rank,
      p.id AS user_id,
      vc.verified_count,
      COUNT(*) OVER () AS total_entries
    FROM verified_counts vc
    INNER JOIN public.profiles p ON p.id = vc.user_id
  ),
  totals AS (
    SELECT COALESCE(MAX(total_entries), 0)::bigint AS total_entries FROM ranked
  )
  SELECT
    r.rank,
    p.id AS user_id,
    p.username,
    p.avatar_url,
    p.country,
    COALESCE(r.verified_count, 0)::integer AS verified_count,
    t.total_entries,
    CASE WHEN v_scope = 'monthly' THEN v_period_label ELSE NULL END AS period_month_utc
  FROM public.profiles p
  CROSS JOIN totals t
  LEFT JOIN ranked r ON r.user_id = p.id
  WHERE p.id = v_uid;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_leaderboard_rank(text) TO authenticated;
