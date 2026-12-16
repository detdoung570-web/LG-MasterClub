-- ============================================================================
-- Migration: Technician Admin Management (password_updated_at & suspended)
-- Target: LG Master Installation Club (Supabase PostgreSQL)
-- ============================================================================

ALTER TABLE public.technicians
  ADD COLUMN IF NOT EXISTS password_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS department TEXT,
  ADD COLUMN IF NOT EXISTS photo_url TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.user_registrations
  ADD COLUMN IF NOT EXISTS password_updated_at TIMESTAMPTZ;

ALTER TABLE public.technicians
  DROP CONSTRAINT IF EXISTS technicians_status_check;

ALTER TABLE public.technicians
  ADD CONSTRAINT technicians_status_check
  CHECK (status IN ('pending', 'approved', 'rejected', 'active', 'suspended'));

ALTER TABLE public.user_registrations
  DROP CONSTRAINT IF EXISTS user_registrations_status_check;

ALTER TABLE public.user_registrations
  ADD CONSTRAINT user_registrations_status_check
  CHECK (status IN ('pending', 'approved', 'rejected', 'active', 'suspended'));

-- Ensure complete_user_password_setup also stamps password_updated_at
CREATE OR REPLACE FUNCTION public.complete_user_password_setup(
  p_email TEXT,
  p_password_hash TEXT,
  p_auth_user_id UUID DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  technician_id UUID,
  full_name TEXT,
  email TEXT,
  phone TEXT,
  status TEXT,
  password_set BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reg public.user_registrations%ROWTYPE;
BEGIN
  SELECT * INTO v_reg
  FROM public.user_registrations ur
  WHERE LOWER(ur.email) = LOWER(BTRIM(p_email))
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registration record not found.';
  END IF;

  IF v_reg.status <> 'approved' OR NOT v_reg.can_set_password THEN
    RAISE EXCEPTION 'Account is not approved for password setup (current status: %).', v_reg.status;
  END IF;

  UPDATE public.user_registrations
  SET
    status = 'active',
    password_set = TRUE,
    can_set_password = FALSE,
    password_hash = p_password_hash,
    password_updated_at = NOW(),
    auth_user_id = COALESCE(p_auth_user_id, auth_user_id),
    activation_token_hash = NULL,
    activation_token_expires_at = NULL
  WHERE user_registrations.id = v_reg.id;

  IF v_reg.technician_id IS NOT NULL THEN
    UPDATE public.technicians
    SET
      status = 'active',
      password_set = TRUE,
      can_set_password = FALSE,
      password_hash = p_password_hash,
      password_updated_at = NOW(),
      auth_user_id = COALESCE(p_auth_user_id, auth_user_id),
      activation_token_hash = NULL,
      activation_token_expires_at = NULL,
      updated_at = NOW()
    WHERE technicians.id = v_reg.technician_id;
  END IF;

  RETURN QUERY
  SELECT
    ur.id,
    ur.technician_id,
    ur.full_name,
    ur.email,
    ur.phone,
    ur.status,
    ur.password_set
  FROM public.user_registrations ur
  WHERE ur.id = v_reg.id;
END;
$$;
