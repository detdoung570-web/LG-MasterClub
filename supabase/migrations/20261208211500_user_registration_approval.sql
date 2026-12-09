-- ============================================================================
-- Migration: New User Registration Approval & Set Password Flow
-- Target: LG Master Installation Club (Supabase PostgreSQL + Auth + RLS)
-- ============================================================================

-- 1. Extend public.technicians for unified technician & registration lifecycle
ALTER TABLE public.technicians
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS department TEXT,
  ADD COLUMN IF NOT EXISTS auth_user_id UUID,
  ADD COLUMN IF NOT EXISTS password_hash TEXT,
  ADD COLUMN IF NOT EXISTS password_set BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS can_set_password BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS approved_by TEXT,
  ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS activation_token_hash TEXT,
  ADD COLUMN IF NOT EXISTS activation_token_expires_at TIMESTAMPTZ;

ALTER TABLE public.technicians
  DROP CONSTRAINT IF EXISTS technicians_status_check;

ALTER TABLE public.technicians
  ADD CONSTRAINT technicians_status_check
  CHECK (status IN ('pending', 'approved', 'rejected', 'active'));

-- Existing pre-seeded approved technicians remain usable
UPDATE public.technicians
SET
  password_set = TRUE,
  can_set_password = FALSE,
  approved_at = COALESCE(approved_at, created_at, NOW())
WHERE status = 'approved'
  AND password_set = FALSE
  AND activation_token_hash IS NULL;

-- 2. Create dedicated public.user_registrations table
CREATE TABLE IF NOT EXISTS public.user_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  technician_id UUID REFERENCES public.technicians(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL,
  department TEXT,
  telegram_username TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'active')),
  password_set BOOLEAN NOT NULL DEFAULT FALSE,
  can_set_password BOOLEAN NOT NULL DEFAULT FALSE,
  approved_at TIMESTAMPTZ,
  approved_by TEXT,
  rejected_at TIMESTAMPTZ,
  rejection_reason TEXT,
  password_hash TEXT,
  activation_token_hash TEXT,
  activation_token_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_registrations_email
  ON public.user_registrations (LOWER(email));

CREATE INDEX IF NOT EXISTS idx_user_registrations_phone
  ON public.user_registrations (phone);

CREATE INDEX IF NOT EXISTS idx_user_registrations_status_created
  ON public.user_registrations (status, created_at DESC);

-- 3. Auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION public.touch_user_registration_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_user_registrations_updated_at ON public.user_registrations;
CREATE TRIGGER trg_user_registrations_updated_at
  BEFORE UPDATE ON public.user_registrations
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_user_registration_updated_at();

-- 4. Defense-in-depth trigger: block untrusted client-side privilege/status escalation
CREATE OR REPLACE FUNCTION public.prevent_untrusted_registration_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', TRUE), '');
  v_app_role TEXT := COALESCE(
    (current_setting('request.jwt.claims', TRUE)::jsonb -> 'app_metadata' ->> 'role'),
    ''
  );
BEGIN
  -- Allow server service_role, postgres superuser, or verified Supabase admin JWT
  IF v_jwt_role = 'service_role' OR v_app_role = 'admin' OR current_user = 'postgres' THEN
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     OR NEW.can_set_password IS DISTINCT FROM OLD.can_set_password
     OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
     OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
     OR NEW.rejected_at IS DISTINCT FROM OLD.rejected_at
     OR NEW.activation_token_hash IS DISTINCT FROM OLD.activation_token_hash THEN
    RAISE EXCEPTION 'Unauthorized modification of approval state.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_registration_escalation ON public.user_registrations;
CREATE TRIGGER trg_prevent_registration_escalation
  BEFORE UPDATE ON public.user_registrations
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_untrusted_registration_escalation();

-- 5. Enable Row Level Security (RLS) on public.user_registrations
ALTER TABLE public.user_registrations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own registration" ON public.user_registrations;
CREATE POLICY "Users can read own registration"
  ON public.user_registrations
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() = auth_user_id
    OR LOWER(email) = LOWER(COALESCE(auth.jwt() ->> 'email', ''))
    OR COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin'
  );

DROP POLICY IF EXISTS "Admins can manage all registrations" ON public.user_registrations;
CREATE POLICY "Admins can manage all registrations"
  ON public.user_registrations
  FOR ALL
  TO authenticated
  USING (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin')
  WITH CHECK (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin');

-- 6. SECURITY DEFINER RPCs (enforce server-side invariants without exposing secrets)

CREATE OR REPLACE FUNCTION public.register_pending_user(
  p_full_name TEXT,
  p_email TEXT,
  p_phone TEXT,
  p_department TEXT DEFAULT NULL,
  p_telegram_username TEXT DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  technician_id UUID,
  full_name TEXT,
  email TEXT,
  phone TEXT,
  department TEXT,
  status TEXT,
  password_set BOOLEAN,
  can_set_password BOOLEAN,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email TEXT := LOWER(BTRIM(p_email));
  v_phone TEXT := BTRIM(p_phone);
  v_name TEXT := BTRIM(p_full_name);
  v_existing public.user_registrations%ROWTYPE;
  v_tech_id UUID;
  v_reg_id UUID;
BEGIN
  IF v_name = '' OR LENGTH(v_name) < 2 THEN
    RAISE EXCEPTION 'Full name is required.';
  END IF;
  IF v_email = '' OR POSITION('@' IN v_email) = 0 THEN
    RAISE EXCEPTION 'Valid email address is required.';
  END IF;
  IF LENGTH(REGEXP_REPLACE(v_phone, '\D', '', 'g')) < 8 THEN
    RAISE EXCEPTION 'Valid phone number is required.';
  END IF;

  SELECT * INTO v_existing
  FROM public.user_registrations ur
  WHERE LOWER(ur.email) = v_email OR ur.phone = v_phone
  LIMIT 1;

  IF FOUND THEN
    IF v_existing.status = 'active' THEN
      RAISE EXCEPTION 'Account already exists and is active. Please sign in.';
    END IF;
    IF v_existing.status = 'pending' THEN
      RAISE EXCEPTION 'Registration already submitted and pending Admin approval.';
    END IF;
    IF v_existing.status = 'approved' THEN
      RAISE EXCEPTION 'Account is already approved. Please complete Set Password.';
    END IF;
  END IF;

  -- Create linked technician record in 'pending' state (cannot log in until active)
  SELECT t.id INTO v_tech_id
  FROM public.technicians t
  WHERE t.phone = v_phone OR LOWER(COALESCE(t.email, '')) = v_email
  LIMIT 1;

  IF v_tech_id IS NULL THEN
    INSERT INTO public.technicians (
      display_name,
      phone,
      email,
      department,
      username,
      telegram_id,
      role_badge_km,
      tier_name,
      tier_label_km,
      points,
      total_installations,
      total_redeemed,
      status,
      password_set,
      can_set_password
    )
    VALUES (
      v_name,
      v_phone,
      v_email,
      NULLIF(BTRIM(COALESCE(p_department, '')), ''),
      NULLIF(BTRIM(COALESCE(p_telegram_username, '')), ''),
      0,
      'ជាង',
      'Silver',
      'ជាងកម្រិតប្រាក់ · Silver',
      0,
      0,
      0,
      'pending',
      FALSE,
      FALSE
    )
    RETURNING technicians.id INTO v_tech_id;
  ELSE
    UPDATE public.technicians
    SET
      display_name = v_name,
      email = v_email,
      department = NULLIF(BTRIM(COALESCE(p_department, '')), ''),
      status = 'pending',
      password_set = FALSE,
      can_set_password = FALSE
    WHERE technicians.id = v_tech_id;
  END IF;

  IF v_existing.id IS NOT NULL THEN
    UPDATE public.user_registrations
    SET
      technician_id = v_tech_id,
      full_name = v_name,
      email = v_email,
      phone = v_phone,
      department = NULLIF(BTRIM(COALESCE(p_department, '')), ''),
      telegram_username = NULLIF(BTRIM(COALESCE(p_telegram_username, '')), ''),
      status = 'pending',
      password_set = FALSE,
      can_set_password = FALSE,
      approved_at = NULL,
      approved_by = NULL,
      rejected_at = NULL,
      rejection_reason = NULL,
      activation_token_hash = NULL,
      activation_token_expires_at = NULL
    WHERE user_registrations.id = v_existing.id
    RETURNING user_registrations.id INTO v_reg_id;
  ELSE
    INSERT INTO public.user_registrations (
      technician_id,
      full_name,
      email,
      phone,
      department,
      telegram_username,
      status,
      password_set,
      can_set_password
    )
    VALUES (
      v_tech_id,
      v_name,
      v_email,
      v_phone,
      NULLIF(BTRIM(COALESCE(p_department, '')), ''),
      NULLIF(BTRIM(COALESCE(p_telegram_username, '')), ''),
      'pending',
      FALSE,
      FALSE
    )
    RETURNING user_registrations.id INTO v_reg_id;
  END IF;

  RETURN QUERY
  SELECT
    ur.id,
    ur.technician_id,
    ur.full_name,
    ur.email,
    ur.phone,
    ur.department,
    ur.status,
    ur.password_set,
    ur.can_set_password,
    ur.created_at
  FROM public.user_registrations ur
  WHERE ur.id = v_reg_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_registration_status(p_identifier TEXT)
RETURNS TABLE (
  id UUID,
  technician_id UUID,
  full_name TEXT,
  email TEXT,
  phone TEXT,
  department TEXT,
  status TEXT,
  password_set BOOLEAN,
  can_set_password BOOLEAN,
  approved_at TIMESTAMPTZ,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean TEXT := LOWER(BTRIM(COALESCE(p_identifier, '')));
BEGIN
  RETURN QUERY
  SELECT
    ur.id,
    ur.technician_id,
    ur.full_name,
    ur.email,
    ur.phone,
    ur.department,
    ur.status,
    ur.password_set,
    ur.can_set_password,
    ur.approved_at,
    ur.rejection_reason,
    ur.created_at
  FROM public.user_registrations ur
  WHERE LOWER(ur.email) = v_clean OR ur.phone = BTRIM(COALESCE(p_identifier, ''))
  LIMIT 1;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_review_user_registration(
  p_registration_id UUID,
  p_next_status TEXT,
  p_admin_actor TEXT,
  p_rejection_reason TEXT DEFAULT NULL,
  p_activation_token_hash TEXT DEFAULT NULL,
  p_activation_expires_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  technician_id UUID,
  full_name TEXT,
  email TEXT,
  phone TEXT,
  department TEXT,
  status TEXT,
  password_set BOOLEAN,
  can_set_password BOOLEAN,
  approved_at TIMESTAMPTZ,
  approved_by TEXT,
  rejected_at TIMESTAMPTZ,
  rejection_reason TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reg public.user_registrations%ROWTYPE;
BEGIN
  IF p_next_status NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Invalid status: %. Must be approved or rejected.', p_next_status;
  END IF;

  SELECT * INTO v_reg
  FROM public.user_registrations ur
  WHERE ur.id = p_registration_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registration % not found.', p_registration_id;
  END IF;

  IF p_next_status = 'approved' THEN
    UPDATE public.user_registrations
    SET
      status = 'approved',
      can_set_password = TRUE,
      password_set = FALSE,
      approved_at = NOW(),
      approved_by = COALESCE(NULLIF(BTRIM(p_admin_actor), ''), 'Admin'),
      rejected_at = NULL,
      rejection_reason = NULL,
      activation_token_hash = p_activation_token_hash,
      activation_token_expires_at = COALESCE(p_activation_expires_at, NOW() + INTERVAL '7 days')
    WHERE user_registrations.id = p_registration_id;

    IF v_reg.technician_id IS NOT NULL THEN
      UPDATE public.technicians
      SET
        status = 'approved',
        can_set_password = TRUE,
        password_set = FALSE,
        approved_at = NOW(),
        approved_by = COALESCE(NULLIF(BTRIM(p_admin_actor), ''), 'Admin'),
        rejected_at = NULL,
        rejection_reason = NULL,
        activation_token_hash = p_activation_token_hash,
        activation_token_expires_at = COALESCE(p_activation_expires_at, NOW() + INTERVAL '7 days')
      WHERE technicians.id = v_reg.technician_id;
    END IF;
  ELSE
    UPDATE public.user_registrations
    SET
      status = 'rejected',
      can_set_password = FALSE,
      password_set = FALSE,
      rejected_at = NOW(),
      rejection_reason = NULLIF(BTRIM(COALESCE(p_rejection_reason, '')), ''),
      activation_token_hash = NULL,
      activation_token_expires_at = NULL
    WHERE user_registrations.id = p_registration_id;

    IF v_reg.technician_id IS NOT NULL THEN
      UPDATE public.technicians
      SET
        status = 'rejected',
        can_set_password = FALSE,
        password_set = FALSE,
        rejected_at = NOW(),
        rejection_reason = NULLIF(BTRIM(COALESCE(p_rejection_reason, '')), ''),
        activation_token_hash = NULL,
        activation_token_expires_at = NULL
      WHERE technicians.id = v_reg.technician_id;
    END IF;
  END IF;

  RETURN QUERY
  SELECT
    ur.id,
    ur.technician_id,
    ur.full_name,
    ur.email,
    ur.phone,
    ur.department,
    ur.status,
    ur.password_set,
    ur.can_set_password,
    ur.approved_at,
    ur.approved_by,
    ur.rejected_at,
    ur.rejection_reason
  FROM public.user_registrations ur
  WHERE ur.id = p_registration_id;
END;
$$;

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
      auth_user_id = COALESCE(p_auth_user_id, auth_user_id),
      activation_token_hash = NULL,
      activation_token_expires_at = NULL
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

CREATE OR REPLACE FUNCTION public.verify_registration_activation_token(
  p_email TEXT,
  p_token_hash TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_match BOOLEAN := FALSE;
BEGIN
  SELECT TRUE INTO v_match
  FROM public.user_registrations ur
  WHERE LOWER(ur.email) = LOWER(BTRIM(p_email))
    AND ur.status = 'approved'
    AND ur.can_set_password = TRUE
    AND ur.password_set = FALSE
    AND ur.activation_token_hash IS NOT NULL
    AND ur.activation_token_hash = p_token_hash
    AND (ur.activation_token_expires_at IS NULL OR ur.activation_token_expires_at > NOW())
  LIMIT 1;

  RETURN COALESCE(v_match, FALSE);
END;
$$;

-- Enable Realtime on user_registrations if publication exists
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.user_registrations;
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
  END IF;
END;
$$;
