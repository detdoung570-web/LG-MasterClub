-- ============================================================================
-- Migration: Support Decimal Points (e.g., 0.5) Across Models, Installations & Technicians
-- Target: LG Master Installation Club (Supabase PostgreSQL)
-- ============================================================================

-- 1. Convert rac_models points columns to NUMERIC(10, 2)
ALTER TABLE public.rac_models
  ALTER COLUMN base_points TYPE NUMERIC(10, 2) USING base_points::NUMERIC(10, 2),
  ALTER COLUMN bonus_points TYPE NUMERIC(10, 2) USING bonus_points::NUMERIC(10, 2);

ALTER TABLE public.rac_models
  ALTER COLUMN base_points SET DEFAULT 0,
  ALTER COLUMN bonus_points SET DEFAULT 0;

-- 2. Convert installations points columns to NUMERIC(10, 2)
ALTER TABLE public.installations
  ALTER COLUMN base_points TYPE NUMERIC(10, 2) USING base_points::NUMERIC(10, 2),
  ALTER COLUMN bonus_points TYPE NUMERIC(10, 2) USING bonus_points::NUMERIC(10, 2),
  ALTER COLUMN total_points TYPE NUMERIC(10, 2) USING total_points::NUMERIC(10, 2),
  ALTER COLUMN pending_points TYPE NUMERIC(10, 2) USING pending_points::NUMERIC(10, 2);

ALTER TABLE public.installations
  ALTER COLUMN base_points SET DEFAULT 0,
  ALTER COLUMN bonus_points SET DEFAULT 0,
  ALTER COLUMN total_points SET DEFAULT 0,
  ALTER COLUMN pending_points SET DEFAULT 0;

-- 3. Convert technicians.points to NUMERIC(12, 2)
ALTER TABLE public.technicians
  ALTER COLUMN points TYPE NUMERIC(12, 2) USING points::NUMERIC(12, 2);

ALTER TABLE public.technicians
  ALTER COLUMN points SET DEFAULT 0;

-- 4. Update atomic Admin Approve / Reject RPC to preserve decimal points
DROP FUNCTION IF EXISTS public.review_cleaning_submission(UUID, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.review_cleaning_submission(
  p_installation_id UUID,
  p_next_status TEXT,
  p_rejection_reason TEXT DEFAULT NULL
)
RETURNS TABLE (
  installation_id UUID,
  new_status TEXT,
  credited_points NUMERIC,
  new_technician_balance NUMERIC
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_inst RECORD;
  v_points_delta NUMERIC := 0;
  v_new_balance NUMERIC := 0;
  v_reward_pts NUMERIC := 0;
BEGIN
  IF p_next_status NOT IN ('successed', 'rejected') THEN
    RAISE EXCEPTION 'Invalid status: %. Must be successed or rejected.', p_next_status;
  END IF;

  SELECT * INTO v_inst
  FROM public.installations
  WHERE id = p_installation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Submission % not found.', p_installation_id;
  END IF;

  v_reward_pts := COALESCE(
    v_inst.pending_points,
    COALESCE(v_inst.base_points, 0) + COALESCE(v_inst.bonus_points, 0),
    0
  );

  IF p_next_status = 'successed' AND v_inst.status NOT IN ('successed', 'verified') THEN
    v_points_delta := v_reward_pts;

    UPDATE public.installations
    SET
      status = 'successed',
      total_points = v_reward_pts,
      reviewed_at = NOW(),
      rejection_reason = NULL
    WHERE id = p_installation_id;

    UPDATE public.technicians
    SET
      points = GREATEST(0, COALESCE(points, 0) + v_points_delta),
      total_installations = GREATEST(0, COALESCE(total_installations, 0) + 1)
    WHERE id = v_inst.technician_id
    RETURNING points INTO v_new_balance;

  ELSIF p_next_status = 'rejected' AND v_inst.status <> 'rejected' THEN
    IF v_inst.status IN ('successed', 'verified') THEN
      v_points_delta := -COALESCE(NULLIF(v_inst.total_points, 0), v_reward_pts);
    ELSE
      v_points_delta := 0;
    END IF;

    UPDATE public.installations
    SET
      status = 'rejected',
      total_points = 0,
      reviewed_at = NOW(),
      rejection_reason = NULLIF(BTRIM(COALESCE(p_rejection_reason, '')), '')
    WHERE id = p_installation_id;

    IF v_points_delta <> 0 THEN
      UPDATE public.technicians
      SET
        points = GREATEST(0, COALESCE(points, 0) + v_points_delta),
        total_installations = GREATEST(0, COALESCE(total_installations, 0) - 1)
      WHERE id = v_inst.technician_id
      RETURNING points INTO v_new_balance;
    ELSE
      SELECT COALESCE(points, 0) INTO v_new_balance
      FROM public.technicians
      WHERE id = v_inst.technician_id;
    END IF;
  ELSE
    SELECT COALESCE(points, 0) INTO v_new_balance
    FROM public.technicians
    WHERE id = v_inst.technician_id;
  END IF;

  RETURN QUERY SELECT
    p_installation_id,
    p_next_status,
    GREATEST(0::NUMERIC, v_points_delta),
    COALESCE(v_new_balance, 0::NUMERIC);
END;
$$;
