-- ============================================================================
-- ReWear AI — Migration 005: Donation Submission, Staff Verification & Atomic Points
-- ============================================================================
-- Adds:
--   1. `role` column on `public.profiles` ('user' | 'staff' | 'admin'), locked
--      against client-side tampering via `protect_profile_sensitive_columns`.
--   2. Complete clothing item lifecycle statuses:
--      SCANNED ('pending'/'scanned') -> SUBMITTED ('submitted')
--      -> VERIFIED ('verified') -> PROCESSED ('processed')
--      (plus 'rejected' and 'needs_manual_review').
--   3. `submitted_at` and `processing_notes` columns on `public.clothing_items`.
--   4. Updated RLS + trigger allowing owners to transition their own scanned items
--      ONLY to 'submitted' when attaching a submission_id — NEVER to verified/processed.
--   5. Atomic server-only `public.staff_verify_clothing_item(...)` RPC:
--      - Blocks self-verification (`item.user_id = reviewer_id`).
--      - Validates legal status transitions.
--      - Awards points atomically & idempotently (once per verified item).
--      - Supports verification reversal with consistent negative point adjustment
--        and full immutable audit trail in `verification_records` & `point_transactions`.
--      - Syncs parent `submissions.status`.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Staff authorization role on public.profiles (strictly protected)
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'user';

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_role_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('user', 'staff', 'admin'));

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
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'User role can only be modified by an administrator';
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

-- ----------------------------------------------------------------------------
-- 2. Extend clothing_items lifecycle: scanned/pending -> submitted -> verified -> processed | rejected
-- ----------------------------------------------------------------------------
ALTER TABLE public.clothing_items
  ADD COLUMN IF NOT EXISTS submitted_at timestamptz;

ALTER TABLE public.clothing_items
  ADD COLUMN IF NOT EXISTS processing_notes text;

ALTER TABLE public.clothing_items
  DROP CONSTRAINT IF EXISTS clothing_items_verification_status_check;

ALTER TABLE public.clothing_items
  ADD CONSTRAINT clothing_items_verification_status_check
  CHECK (
    verification_status IN (
      'pending',
      'scanned',
      'submitted',
      'verified',
      'processed',
      'rejected',
      'needs_manual_review'
    )
  );

ALTER TABLE public.verification_records
  DROP CONSTRAINT IF EXISTS verification_records_previous_status_check;

ALTER TABLE public.verification_records
  ADD CONSTRAINT verification_records_previous_status_check
  CHECK (
    previous_status IN (
      'pending',
      'scanned',
      'submitted',
      'verified',
      'processed',
      'rejected',
      'needs_manual_review'
    )
  );

ALTER TABLE public.verification_records
  DROP CONSTRAINT IF EXISTS verification_records_new_status_check;

ALTER TABLE public.verification_records
  ADD CONSTRAINT verification_records_new_status_check
  CHECK (
    new_status IN (
      'pending',
      'scanned',
      'submitted',
      'verified',
      'processed',
      'rejected',
      'needs_manual_review'
    )
  );

-- Trigger: normal users can create scanned/pending items and submit them,
-- but can NEVER self-verify, reject, or mark items processed.
CREATE OR REPLACE FUNCTION public.protect_clothing_item_verification()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT public.is_server_role() THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.verification_status NOT IN ('pending', 'scanned')
         OR NEW.verified_at IS NOT NULL
         OR NEW.processed_at IS NOT NULL THEN
        RAISE EXCEPTION 'Users cannot mark clothing items as verified or processed';
      END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
        RAISE EXCEPTION 'Cannot reassign clothing item owner';
      END IF;
      IF NEW.verified_at IS DISTINCT FROM OLD.verified_at
         OR NEW.processed_at IS DISTINCT FROM OLD.processed_at THEN
        RAISE EXCEPTION 'Verification and processing timestamps can only be modified server-side';
      END IF;
      IF NEW.verification_status IS DISTINCT FROM OLD.verification_status THEN
        -- Only legal user transition: pending/scanned -> submitted (with a submission_id)
        IF NOT (
          OLD.verification_status IN ('pending', 'scanned')
          AND NEW.verification_status = 'submitted'
          AND NEW.submission_id IS NOT NULL
        ) THEN
          RAISE EXCEPTION 'Only authorized staff can change verification or processing status';
        END IF;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Update RLS policies on clothing_items so owners can submit their own pending/scanned items
DROP POLICY IF EXISTS "clothing_items_insert_own" ON public.clothing_items;
CREATE POLICY "clothing_items_insert_own"
  ON public.clothing_items
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND verification_status IN ('pending', 'scanned')
    AND verified_at IS NULL
    AND processed_at IS NULL
  );

DROP POLICY IF EXISTS "clothing_items_update_own" ON public.clothing_items;
CREATE POLICY "clothing_items_update_own"
  ON public.clothing_items
  FOR UPDATE
  TO authenticated
  USING (
    auth.uid() = user_id
    AND verification_status IN ('pending', 'scanned')
  )
  WITH CHECK (
    auth.uid() = user_id
    AND verification_status IN ('pending', 'scanned', 'submitted')
    AND verified_at IS NULL
    AND processed_at IS NULL
  );

DROP POLICY IF EXISTS "clothing_items_delete_own_pending" ON public.clothing_items;
CREATE POLICY "clothing_items_delete_own_pending"
  ON public.clothing_items
  FOR DELETE
  TO authenticated
  USING (
    auth.uid() = user_id
    AND verification_status IN ('pending', 'scanned')
  );

-- ----------------------------------------------------------------------------
-- 3. Atomic Server-Side Staff Verification, Processing & Reversal RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.staff_verify_clothing_item(
  p_clothing_item_id uuid,
  p_reviewer_id uuid,
  p_decision text,
  p_verified_condition text DEFAULT NULL,
  p_verified_action text DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_points_override integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item public.clothing_items%ROWTYPE;
  v_decision text := lower(trim(COALESCE(p_decision, '')));
  v_prev_status text;
  v_new_status text;
  v_final_condition text;
  v_final_action text;
  v_ver_record public.verification_records%ROWTYPE;
  v_point_tx public.point_transactions%ROWTYPE;
  v_existing_reward public.point_transactions%ROWTYPE;
  v_points_delta integer := 0;
  v_already_rewarded boolean := false;
  v_sub_total integer := 0;
  v_sub_unreviewed integer := 0;
  v_sub_verified integer := 0;
  v_sub_processed integer := 0;
BEGIN
  IF NOT public.is_server_role() THEN
    RAISE EXCEPTION 'Only authorized server-side staff endpoints may verify clothing items';
  END IF;

  IF v_decision NOT IN ('verified', 'rejected', 'processed', 'reversed') THEN
    RAISE EXCEPTION 'Invalid decision "%". Expected verified, rejected, processed, or reversed.', p_decision;
  END IF;

  -- Lock the clothing item row for atomic update
  SELECT * INTO v_item
  FROM public.clothing_items
  WHERE id = p_clothing_item_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Clothing item % not found', p_clothing_item_id;
  END IF;

  -- Prevent users from verifying their own clothing
  IF p_reviewer_id IS NOT NULL AND v_item.user_id = p_reviewer_id THEN
    RAISE EXCEPTION 'Staff members cannot verify or modify their own clothing submissions';
  END IF;

  v_prev_status := v_item.verification_status;
  v_final_condition := COALESCE(NULLIF(trim(p_verified_condition), ''), v_item.predicted_condition);
  v_final_action := COALESCE(NULLIF(trim(p_verified_action), ''), v_item.recommended_action);

  -- Enforce legal status transitions
  IF v_decision = 'verified' THEN
    IF v_prev_status NOT IN ('submitted', 'pending', 'scanned', 'needs_manual_review', 'rejected') THEN
      RAISE EXCEPTION 'Cannot verify item from status "%"', v_prev_status;
    END IF;
    v_new_status := 'verified';

    UPDATE public.clothing_items
    SET
      verification_status = 'verified',
      verified_at = COALESCE(verified_at, now()),
      predicted_condition = v_final_condition,
      recommended_action = v_final_action
    WHERE id = v_item.id
    RETURNING * INTO v_item;

  ELSIF v_decision = 'rejected' THEN
    IF v_prev_status NOT IN ('submitted', 'pending', 'scanned', 'needs_manual_review') THEN
      RAISE EXCEPTION 'Cannot reject item directly from status "%"; use reversed if already verified', v_prev_status;
    END IF;
    v_new_status := 'rejected';

    UPDATE public.clothing_items
    SET
      verification_status = 'rejected',
      verified_at = NULL,
      processed_at = NULL
    WHERE id = v_item.id
    RETURNING * INTO v_item;

  ELSIF v_decision = 'processed' THEN
    IF v_prev_status <> 'verified' THEN
      RAISE EXCEPTION 'Item must be verified before marking as processed (current status: "%")', v_prev_status;
    END IF;
    v_new_status := 'processed';

    UPDATE public.clothing_items
    SET
      verification_status = 'processed',
      processed_at = now(),
      processing_notes = COALESCE(NULLIF(trim(p_notes), ''), processing_notes),
      recommended_action = v_final_action
    WHERE id = v_item.id
    RETURNING * INTO v_item;

  ELSIF v_decision = 'reversed' THEN
    IF v_prev_status NOT IN ('verified', 'processed') THEN
      RAISE EXCEPTION 'Only verified or processed items can be reversed (current status: "%")', v_prev_status;
    END IF;
    v_new_status := 'rejected';

    UPDATE public.clothing_items
    SET
      verification_status = 'rejected',
      verified_at = NULL,
      processed_at = NULL
    WHERE id = v_item.id
    RETURNING * INTO v_item;
  END IF;

  -- Record immutable verification audit trail
  INSERT INTO public.verification_records (
    clothing_item_id,
    submission_id,
    user_id,
    reviewer_id,
    previous_status,
    new_status,
    verified_condition,
    verified_action,
    notes
  )
  VALUES (
    v_item.id,
    v_item.submission_id,
    v_item.user_id,
    p_reviewer_id,
    v_prev_status,
    v_new_status,
    v_final_condition,
    v_final_action,
    NULLIF(trim(COALESCE(p_notes, '')), '')
  )
  RETURNING * INTO v_ver_record;

  -- Atomic point awarding / reversal
  IF v_decision = 'verified' THEN
    SELECT * INTO v_existing_reward
    FROM public.point_transactions
    WHERE clothing_item_id = v_item.id
      AND transaction_type = 'VERIFICATION_REWARD'
    LIMIT 1;

    IF FOUND THEN
      v_already_rewarded := true;
      v_points_delta := 0;
    ELSE
      SELECT * INTO v_point_tx
      FROM public.award_points_for_verified_item(
        v_item.id,
        v_ver_record.id,
        p_points_override
      );
      v_points_delta := COALESCE(v_point_tx.points, 0);
    END IF;

  ELSIF v_decision = 'reversed' THEN
    -- Reverse net positive points previously granted for this item while retaining audit trail
    SELECT COALESCE(SUM(points), 0)::integer INTO v_points_delta
    FROM public.point_transactions
    WHERE clothing_item_id = v_item.id;

    IF v_points_delta > 0 THEN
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
        v_ver_record.id,
        -v_points_delta,
        'Verification reversed: ' || COALESCE(NULLIF(trim(p_notes), ''), 'Correction by authorized staff'),
        'ADJUSTMENT',
        'ADJUSTMENT'
      )
      RETURNING * INTO v_point_tx;
      v_points_delta := -v_points_delta;
    ELSE
      v_points_delta := 0;
    END IF;
  END IF;

  -- Sync parent submission status if item belongs to a submission
  IF v_item.submission_id IS NOT NULL THEN
    SELECT
      COUNT(*)::integer,
      COUNT(*) FILTER (WHERE verification_status IN ('pending', 'scanned', 'submitted', 'needs_manual_review'))::integer,
      COUNT(*) FILTER (WHERE verification_status IN ('verified', 'processed'))::integer,
      COUNT(*) FILTER (WHERE verification_status = 'processed')::integer
    INTO v_sub_total, v_sub_unreviewed, v_sub_verified, v_sub_processed
    FROM public.clothing_items
    WHERE submission_id = v_item.submission_id;

    IF v_sub_total > 0 THEN
      IF v_sub_unreviewed > 0 THEN
        UPDATE public.submissions
        SET status = 'in_review'
        WHERE id = v_item.submission_id AND status <> 'cancelled';
      ELSIF v_sub_verified > 0 AND v_sub_processed = v_sub_verified THEN
        UPDATE public.submissions
        SET status = 'collected'
        WHERE id = v_item.submission_id AND status <> 'cancelled';
      ELSE
        UPDATE public.submissions
        SET status = 'verified'
        WHERE id = v_item.submission_id AND status <> 'cancelled';
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'item_id', v_item.id,
    'previous_status', v_prev_status,
    'new_status', v_item.verification_status,
    'verified_at', v_item.verified_at,
    'processed_at', v_item.processed_at,
    'verification_record_id', v_ver_record.id,
    'points_delta', v_points_delta,
    'already_rewarded', v_already_rewarded
  );
END;
$$;

REVOKE ALL ON FUNCTION public.staff_verify_clothing_item(uuid, uuid, text, text, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_verify_clothing_item(uuid, uuid, text, text, text, text, integer) TO service_role;
