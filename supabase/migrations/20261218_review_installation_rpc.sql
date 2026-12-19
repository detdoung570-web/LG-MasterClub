-- ============================================================================
-- Migration: Transactional Admin Installation Review RPC (Approve / Reject)
-- Target: LG Master Installation Club (Supabase PostgreSQL)
-- Purpose:
--   1. Adds points_awarded, reject_reason, reviewed_by columns (preserving
--      existing decimal NUMERIC precision and rejection_reason compatibility).
--   2. Replaces any global unique constraint on installations.serial_number
--      with a partial unique index blocking ONLY active claims
--      ('pending', 'approved', 'successed', 'verified') so rejected serials
--      can be re-scanned immediately.
--   3. Creates installation_point_ledger to record signed point adjustments
--      (+X on approve/re-approve, -X on rejection reversal).
--   4. Creates atomic RPC review_installation(p_installation_id, p_decision,
--      p_reason, p_admin_id) with FOR UPDATE row locking to prevent double
--      point deductions/credits and serial conflicts.
-- ============================================================================

-- 1. Extend public.installations columns safely
ALTER TABLE public.installations
  ADD COLUMN IF NOT EXISTS points_awarded NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS reject_reason TEXT,
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reviewed_by TEXT;

-- Backfill points_awarded from existing points columns (preserve exact earned points even on rejected rows)
UPDATE public.installations
SET points_awarded = COALESCE(
  NULLIF(points_awarded, 0),
  NULLIF(total_points, 0),
  NULLIF(pending_points, 0),
  COALESCE(base_points, 0) + COALESCE(bonus_points, 0),
  0
)
WHERE points_awarded IS NULL OR points_awarded = 0;

-- Keep reject_reason and rejection_reason synchronized on existing rows
UPDATE public.installations
SET reject_reason = COALESCE(NULLIF(BTRIM(reject_reason), ''), NULLIF(BTRIM(rejection_reason), ''))
WHERE reject_reason IS NULL AND rejection_reason IS NOT NULL;

UPDATE public.installations
SET rejection_reason = COALESCE(NULLIF(BTRIM(rejection_reason), ''), NULLIF(BTRIM(reject_reason), ''))
WHERE rejection_reason IS NULL AND reject_reason IS NOT NULL;

-- Expand status CHECK constraint to include 'approved' alongside legacy 'successed' / 'verified'
ALTER TABLE public.installations
  DROP CONSTRAINT IF EXISTS installations_status_check;

ALTER TABLE public.installations
  ADD CONSTRAINT installations_status_check
  CHECK (LOWER(BTRIM(status)) IN ('pending', 'approved', 'successed', 'verified', 'rejected'));

-- 2. Replace any global UNIQUE constraint/index on serial_number with a PARTIAL unique index
--    that only enforces uniqueness for active (non-rejected) claims.
DO $$
DECLARE
  v_con RECORD;
BEGIN
  FOR v_con IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'installations'
      AND con.contype = 'u'
      AND (
        SELECT array_agg(att.attname::text ORDER BY att.attnum)
        FROM unnest(con.conkey) AS cols(attnum)
        JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = cols.attnum
      ) = ARRAY['serial_number']
  LOOP
    EXECUTE format('ALTER TABLE public.installations DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_installations_active_serial_unique
  ON public.installations (UPPER(BTRIM(serial_number)))
  WHERE LOWER(BTRIM(status)) IN ('pending', 'approved', 'successed', 'verified');

CREATE INDEX IF NOT EXISTS idx_installations_serial_upper
  ON public.installations (UPPER(BTRIM(serial_number)));

-- 3. Create lightweight audit ledger for signed installation point adjustments
CREATE TABLE IF NOT EXISTS public.installation_point_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  installation_id UUID NOT NULL REFERENCES public.installations(id) ON DELETE CASCADE,
  technician_id UUID NOT NULL REFERENCES public.technicians(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('approve_credit', 'reapprove_credit', 'reject_reversal')),
  points_delta NUMERIC(12, 2) NOT NULL,
  balance_before NUMERIC(12, 2) NOT NULL DEFAULT 0,
  balance_after NUMERIC(12, 2) NOT NULL DEFAULT 0,
  reason TEXT,
  admin_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_installation_point_ledger_tech
  ON public.installation_point_ledger (technician_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_installation_point_ledger_inst
  ON public.installation_point_ledger (installation_id, created_at DESC);

ALTER TABLE public.installation_point_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read installation_point_ledger" ON public.installation_point_ledger;
CREATE POLICY "Allow read installation_point_ledger"
  ON public.installation_point_ledger
  FOR SELECT
  USING (TRUE);

DROP POLICY IF EXISTS "Allow insert installation_point_ledger" ON public.installation_point_ledger;
CREATE POLICY "Allow insert installation_point_ledger"
  ON public.installation_point_ledger
  FOR INSERT
  WITH CHECK (TRUE);

-- 4. Atomic Transactional RPC: review_installation
DROP FUNCTION IF EXISTS public.review_installation(UUID, TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.review_installation(
  p_installation_id UUID,
  p_decision TEXT,
  p_reason TEXT DEFAULT NULL,
  p_admin_id TEXT DEFAULT NULL
)
RETURNS TABLE (
  installation_id UUID,
  previous_status TEXT,
  new_status TEXT,
  points_awarded NUMERIC,
  points_delta NUMERIC,
  new_technician_balance NUMERIC,
  serial_number TEXT,
  reject_reason TEXT,
  reviewed_at TIMESTAMPTZ,
  reviewed_by TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inst RECORD;
  v_tech RECORD;
  v_prev_status TEXT;
  v_prev_is_approved BOOLEAN;
  v_target_status TEXT;
  v_clean_reason TEXT;
  v_clean_admin TEXT;
  v_serial_upper TEXT;
  v_awarded_pts NUMERIC(12, 2) := 0;
  v_delta NUMERIC(12, 2) := 0;
  v_balance_before NUMERIC(12, 2) := 0;
  v_balance_after NUMERIC(12, 2) := 0;
  v_count_before INTEGER := 0;
  v_count_after INTEGER := 0;
  v_conflict_id UUID;
  v_ps_claimed_by UUID;
  v_ps_status TEXT;
  v_ps_is_claimed BOOLEAN;
  v_now TIMESTAMPTZ := NOW();
  v_event_type TEXT;
BEGIN
  -- Normalize and validate decision
  v_target_status := LOWER(BTRIM(COALESCE(p_decision, '')));
  IF v_target_status IN ('approved', 'successed', 'succeeded', 'verified') THEN
    v_target_status := 'approved';
  ELSIF v_target_status = 'rejected' THEN
    v_target_status := 'rejected';
  ELSE
    RAISE EXCEPTION 'INVALID_DECISION: Must be approved or rejected (got "%").', p_decision;
  END IF;

  v_clean_reason := NULLIF(LEFT(BTRIM(COALESCE(p_reason, '')), 500), '');
  v_clean_admin := NULLIF(LEFT(BTRIM(COALESCE(p_admin_id, '')), 200), '');

  -- 1. Lock the installation row to prevent concurrent review races / double deductions
  SELECT *
  INTO v_inst
  FROM public.installations i
  WHERE i.id = p_installation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Installation % not found.', p_installation_id;
  END IF;

  v_prev_status := LOWER(BTRIM(COALESCE(v_inst.status, 'pending')));
  v_prev_is_approved := v_prev_status IN ('approved', 'successed', 'succeeded', 'verified');
  v_serial_upper := UPPER(BTRIM(COALESCE(v_inst.serial_number, '')));

  -- Authoritative awarded points preserved across transitions
  v_awarded_pts := COALESCE(
    NULLIF(v_inst.points_awarded, 0),
    NULLIF(v_inst.total_points, 0),
    NULLIF(v_inst.pending_points, 0),
    COALESCE(v_inst.base_points, 0) + COALESCE(v_inst.bonus_points, 0),
    0
  );

  -- 2. Lock the technician row so balance updates are strictly serialized
  SELECT t.id, COALESCE(t.points, 0) AS points, GREATEST(0, COALESCE(t.total_installations, 0)) AS total_installations
  INTO v_tech
  FROM public.technicians t
  WHERE t.id = v_inst.technician_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TECHNICIAN_NOT_FOUND: Technician % not found.', v_inst.technician_id;
  END IF;

  v_balance_before := v_tech.points;
  v_balance_after := v_balance_before;
  v_count_before := v_tech.total_installations;
  v_count_after := v_count_before;

  -- 3. Idempotent guard if already in the requested logical state
  IF (v_target_status = 'approved' AND v_prev_is_approved)
     OR (v_target_status = 'rejected' AND v_prev_status = 'rejected') THEN
    RETURN QUERY SELECT
      v_inst.id,
      v_prev_status,
      CASE WHEN v_target_status = 'approved' THEN 'approved' ELSE 'rejected' END,
      v_awarded_pts,
      0::NUMERIC(12, 2),
      v_balance_after,
      v_inst.serial_number,
      CASE WHEN v_target_status = 'rejected' THEN COALESCE(v_inst.reject_reason, v_inst.rejection_reason) ELSE NULL END,
      COALESCE(v_inst.reviewed_at, v_now),
      COALESCE(v_inst.reviewed_by, v_clean_admin);
    RETURN;
  END IF;

  -- 4. Execute state transition atomically
  IF v_target_status = 'rejected' THEN
    -- Only deduct points if transitioning from an approved/credited state
    IF v_prev_is_approved THEN
      v_delta := -v_awarded_pts;
      v_balance_after := GREATEST(0::NUMERIC(12, 2), v_balance_before - v_awarded_pts);
      v_count_after := GREATEST(0, v_count_before - 1);
      v_event_type := 'reject_reversal';

      UPDATE public.technicians
      SET
        points = v_balance_after,
        total_installations = v_count_after
      WHERE id = v_inst.technician_id;
    ELSE
      v_delta := 0;
    END IF;

    UPDATE public.installations
    SET
      status = 'rejected',
      points_awarded = v_awarded_pts,
      total_points = 0,
      reject_reason = v_clean_reason,
      rejection_reason = v_clean_reason,
      reviewed_at = v_now,
      reviewed_by = v_clean_admin
    WHERE id = p_installation_id;

    -- Release serial number in product_serials so it can be scanned again
    IF v_serial_upper <> '' AND to_regclass('public.product_serials') IS NOT NULL THEN
      UPDATE public.product_serials
      SET
        status = 'available',
        is_claimed = FALSE,
        claimed_by = NULL,
        claimed_at = NULL
      WHERE UPPER(BTRIM(serial_number)) = v_serial_upper;
    END IF;

    IF v_prev_is_approved AND v_awarded_pts > 0 THEN
      INSERT INTO public.installation_point_ledger (
        installation_id,
        technician_id,
        event_type,
        points_delta,
        balance_before,
        balance_after,
        reason,
        admin_id
      ) VALUES (
        v_inst.id,
        v_inst.technician_id,
        v_event_type,
        v_delta,
        v_balance_before,
        v_balance_after,
        v_clean_reason,
        v_clean_admin
      );
    END IF;

  ELSE
    -- Transitioning to 'approved' (from 'rejected' or 'pending')
    -- Check for active serial conflict in installations first
    IF v_serial_upper <> '' THEN
      SELECT i.id
      INTO v_conflict_id
      FROM public.installations i
      WHERE i.id <> p_installation_id
        AND UPPER(BTRIM(i.serial_number)) = v_serial_upper
        AND LOWER(BTRIM(i.status)) IN ('pending', 'approved', 'successed', 'verified')
      LIMIT 1
      FOR UPDATE;

      IF FOUND THEN
        RAISE EXCEPTION 'SERIAL_CONFLICT: លេខស៊េរី % ត្រូវបានអនុម័តដោយកំណត់ត្រាផ្សេងរួចហើយ។', v_inst.serial_number;
      END IF;

      -- Check product_serials lock ownership if table exists
      IF to_regclass('public.product_serials') IS NOT NULL THEN
        SELECT ps.claimed_by, LOWER(BTRIM(COALESCE(ps.status, ''))), COALESCE(ps.is_claimed, FALSE)
        INTO v_ps_claimed_by, v_ps_status, v_ps_is_claimed
        FROM public.product_serials ps
        WHERE UPPER(BTRIM(ps.serial_number)) = v_serial_upper
        LIMIT 1
        FOR UPDATE;

        IF FOUND AND (v_ps_is_claimed OR v_ps_status = 'claimed')
           AND v_ps_claimed_by IS NOT NULL
           AND v_ps_claimed_by <> v_inst.technician_id THEN
          RAISE EXCEPTION 'SERIAL_CONFLICT: លេខស៊េរី % ត្រូវបានប្រើប្រាស់ដោយជាងផ្សេងរួចហើយ។', v_inst.serial_number;
        END IF;
      END IF;
    END IF;

    v_delta := v_awarded_pts;
    v_balance_after := GREATEST(0::NUMERIC(12, 2), v_balance_before + v_awarded_pts);
    v_count_after := v_count_before + 1;
    v_event_type := CASE WHEN v_prev_status = 'rejected' THEN 'reapprove_credit' ELSE 'approve_credit' END;

    UPDATE public.technicians
    SET
      points = v_balance_after,
      total_installations = v_count_after
    WHERE id = v_inst.technician_id;

    UPDATE public.installations
    SET
      status = 'approved',
      points_awarded = v_awarded_pts,
      total_points = v_awarded_pts,
      reject_reason = NULL,
      rejection_reason = NULL,
      reviewed_at = v_now,
      reviewed_by = v_clean_admin
    WHERE id = p_installation_id;

    -- Mark serial as used/claimed in product_serials
    IF v_serial_upper <> '' AND to_regclass('public.product_serials') IS NOT NULL THEN
      UPDATE public.product_serials
      SET
        status = 'claimed',
        is_claimed = TRUE,
        claimed_by = v_inst.technician_id,
        claimed_at = v_now
      WHERE UPPER(BTRIM(serial_number)) = v_serial_upper;
    END IF;

    IF v_awarded_pts > 0 THEN
      INSERT INTO public.installation_point_ledger (
        installation_id,
        technician_id,
        event_type,
        points_delta,
        balance_before,
        balance_after,
        reason,
        admin_id
      ) VALUES (
        v_inst.id,
        v_inst.technician_id,
        v_event_type,
        v_delta,
        v_balance_before,
        v_balance_after,
        v_clean_reason,
        v_clean_admin
      );
    END IF;
  END IF;

  RETURN QUERY SELECT
    v_inst.id,
    v_prev_status,
    v_target_status,
    v_awarded_pts,
    v_delta,
    v_balance_after,
    v_inst.serial_number,
    CASE WHEN v_target_status = 'rejected' THEN v_clean_reason ELSE NULL END,
    v_now,
    v_clean_admin;
END;
$$;

REVOKE ALL ON FUNCTION public.review_installation(UUID, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.review_installation(UUID, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- Notify PostgREST to reload schema cache
NOTIFY pgrst, 'reload schema';
