-- ============================================================================
-- Migration: Reference Photo Verification & Admin Approval Workflow
-- Target: LG Master Installation Club (Supabase PostgreSQL + Storage)
-- ============================================================================

-- 1. Extend public.installations table with verification columns
ALTER TABLE public.installations
  ADD COLUMN IF NOT EXISTS reference_image_url TEXT,
  ADD COLUMN IF NOT EXISTS pending_points INTEGER NOT NULL DEFAULT 150,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT;

-- Backfill pending_points for any existing rows
UPDATE public.installations
SET pending_points = COALESCE(NULLIF(total_points, 0), base_points + bonus_points, 150)
WHERE pending_points IS NULL OR pending_points = 0;

-- Update status CHECK constraint to support 'pending', 'successed', 'rejected' (plus legacy 'verified')
ALTER TABLE public.installations
  DROP CONSTRAINT IF EXISTS installations_status_check;

ALTER TABLE public.installations
  ADD CONSTRAINT installations_status_check
  CHECK (status IN ('pending', 'successed', 'verified', 'rejected'));

-- Set default status for new cleaning/installation submissions to 'pending'
ALTER TABLE public.installations
  ALTER COLUMN status SET DEFAULT 'pending';

-- Index for fast Admin Verification queue filtering & history sorting
CREATE INDEX IF NOT EXISTS idx_installations_status_created_at
  ON public.installations (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_installations_technician_created_at
  ON public.installations (technician_id, created_at DESC);

-- 2. Create atomic PostgreSQL function for Admin Approve / Reject transaction
CREATE OR REPLACE FUNCTION public.review_cleaning_submission(
  p_installation_id UUID,
  p_next_status TEXT,
  p_rejection_reason TEXT DEFAULT NULL
)
RETURNS TABLE (
  installation_id UUID,
  new_status TEXT,
  credited_points INTEGER,
  new_technician_balance INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_inst RECORD;
  v_points_delta INTEGER := 0;
  v_new_balance INTEGER := 0;
  v_reward_pts INTEGER := 150;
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

  v_reward_pts := COALESCE(NULLIF(v_inst.pending_points, 0), 150);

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
    GREATEST(0, v_points_delta),
    COALESCE(v_new_balance, 0);
END;
$$;

-- 3. Provision Public Storage Bucket 'cleaning-references' & Policies
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'cleaning-references',
  'cleaning-references',
  TRUE,
  5242880, -- 5MB limit per photo
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
)
ON CONFLICT (id) DO UPDATE
SET
  public = TRUE,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Storage RLS Policies for 'cleaning-references' bucket
DROP POLICY IF EXISTS "Public read cleaning-references" ON storage.objects;
CREATE POLICY "Public read cleaning-references"
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'cleaning-references');

DROP POLICY IF EXISTS "Allow upload cleaning-references" ON storage.objects;
CREATE POLICY "Allow upload cleaning-references"
  ON storage.objects
  FOR INSERT
  WITH CHECK (bucket_id = 'cleaning-references');

DROP POLICY IF EXISTS "Allow update cleaning-references" ON storage.objects;
CREATE POLICY "Allow update cleaning-references"
  ON storage.objects
  FOR UPDATE
  USING (bucket_id = 'cleaning-references')
  WITH CHECK (bucket_id = 'cleaning-references');

DROP POLICY IF EXISTS "Allow delete cleaning-references" ON storage.objects;
CREATE POLICY "Allow delete cleaning-references"
  ON storage.objects
  FOR DELETE
  USING (bucket_id = 'cleaning-references');
