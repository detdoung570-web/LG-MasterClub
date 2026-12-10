-- ============================================================================
-- Migration: Sync Approved/Active User Registrations into public.technicians
-- Target: LG Master Installation Club (Supabase PostgreSQL)
-- ============================================================================

-- 1. Ensure status constraint and columns on public.technicians support unified sync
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
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT;

ALTER TABLE public.technicians
  DROP CONSTRAINT IF EXISTS technicians_status_check;

ALTER TABLE public.technicians
  ADD CONSTRAINT technicians_status_check
  CHECK (status IN ('pending', 'approved', 'rejected', 'active'));

-- 2. Enhance check_registration_status to match email, phone, normalized digits, telegram_username, or full_name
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
  v_raw TEXT := BTRIM(COALESCE(p_identifier, ''));
  v_clean TEXT := LOWER(v_raw);
  v_digits TEXT := REGEXP_REPLACE(v_raw, '\D', '', 'g');
  v_user TEXT := LOWER(REGEXP_REPLACE(v_raw, '^@', ''));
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
  WHERE LOWER(ur.email) = v_clean
     OR ur.phone = v_raw
     OR (LENGTH(v_digits) >= 8 AND REGEXP_REPLACE(ur.phone, '\D', '', 'g') = v_digits)
     OR (v_user <> '' AND LOWER(COALESCE(ur.telegram_username, '')) = v_user)
     OR LOWER(BTRIM(ur.full_name)) = v_clean
  ORDER BY ur.created_at DESC
  LIMIT 1;
END;
$$;

-- 3. Helper RPC to ensure a single user_registration has a linked public.technicians row
CREATE OR REPLACE FUNCTION public.sync_approved_registrations_to_technicians()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reg RECORD;
  v_tech_id UUID;
  v_digits TEXT;
  v_target_status TEXT;
  v_synced_count INTEGER := 0;
BEGIN
  FOR v_reg IN
    SELECT *
    FROM public.user_registrations ur
    WHERE ur.status IN ('approved', 'active')
  LOOP
    v_digits := REGEXP_REPLACE(COALESCE(v_reg.phone, ''), '\D', '', 'g');
    v_target_status := CASE
      WHEN v_reg.status = 'active' OR v_reg.password_set THEN 'active'
      ELSE 'approved'
    END;

    v_tech_id := NULL;

    -- Try existing linked technician_id first
    IF v_reg.technician_id IS NOT NULL THEN
      SELECT t.id INTO v_tech_id
      FROM public.technicians t
      WHERE t.id = v_reg.technician_id
      LIMIT 1;
    END IF;

    -- Otherwise match existing technician by email, phone, normalized digits, or username
    IF v_tech_id IS NULL THEN
      SELECT t.id INTO v_tech_id
      FROM public.technicians t
      WHERE (v_reg.email IS NOT NULL AND LOWER(COALESCE(t.email, '')) = LOWER(v_reg.email))
         OR t.phone = v_reg.phone
         OR (LENGTH(v_digits) >= 8 AND REGEXP_REPLACE(COALESCE(t.phone, ''), '\D', '', 'g') = v_digits)
         OR (v_reg.telegram_username IS NOT NULL AND LOWER(COALESCE(t.username, '')) = LOWER(v_reg.telegram_username))
      LIMIT 1;
    END IF;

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
        can_set_password,
        password_hash,
        auth_user_id,
        approved_at,
        approved_by
      )
      VALUES (
        v_reg.full_name,
        v_reg.phone,
        v_reg.email,
        v_reg.department,
        v_reg.telegram_username,
        0,
        'ជាង',
        'Silver',
        'ជាងកម្រិតប្រាក់ · Silver',
        0,
        0,
        0,
        v_target_status,
        COALESCE(v_reg.password_set, FALSE),
        COALESCE(v_reg.can_set_password, FALSE),
        v_reg.password_hash,
        v_reg.auth_user_id,
        COALESCE(v_reg.approved_at, NOW()),
        COALESCE(v_reg.approved_by, 'Admin')
      )
      RETURNING id INTO v_tech_id;

      v_synced_count := v_synced_count + 1;
    ELSE
      UPDATE public.technicians t
      SET
        display_name = COALESCE(NULLIF(BTRIM(t.display_name), ''), v_reg.full_name),
        phone = COALESCE(NULLIF(BTRIM(t.phone), ''), v_reg.phone),
        email = COALESCE(NULLIF(BTRIM(t.email), ''), v_reg.email),
        department = COALESCE(t.department, v_reg.department),
        username = COALESCE(t.username, v_reg.telegram_username),
        status = CASE
          WHEN t.status = 'active' THEN 'active'
          WHEN v_target_status = 'active' THEN 'active'
          ELSE 'approved'
        END,
        password_set = CASE
          WHEN t.password_set THEN TRUE
          ELSE COALESCE(v_reg.password_set, FALSE)
        END,
        can_set_password = CASE
          WHEN t.password_set OR COALESCE(v_reg.password_set, FALSE) THEN FALSE
          ELSE COALESCE(v_reg.can_set_password, t.can_set_password)
        END,
        password_hash = COALESCE(t.password_hash, v_reg.password_hash),
        auth_user_id = COALESCE(t.auth_user_id, v_reg.auth_user_id),
        approved_at = COALESCE(t.approved_at, v_reg.approved_at, NOW()),
        approved_by = COALESCE(t.approved_by, v_reg.approved_by, 'Admin')
      WHERE t.id = v_tech_id
        AND (
          t.status IS DISTINCT FROM v_target_status
          OR (t.password_hash IS NULL AND v_reg.password_hash IS NOT NULL)
          OR (t.password_set IS FALSE AND COALESCE(v_reg.password_set, FALSE) IS TRUE)
          OR (t.email IS NULL AND v_reg.email IS NOT NULL)
        );

      IF FOUND THEN
        v_synced_count := v_synced_count + 1;
      END IF;
    END IF;

    IF v_reg.technician_id IS DISTINCT FROM v_tech_id AND v_tech_id IS NOT NULL THEN
      UPDATE public.user_registrations
      SET technician_id = v_tech_id
      WHERE id = v_reg.id;
    END IF;
  END LOOP;

  RETURN v_synced_count;
END;
$$;

-- 4. Update admin_review_user_registration so approving ALWAYS creates/links public.technicians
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
  v_tech_id UUID;
  v_digits TEXT;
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

  v_tech_id := v_reg.technician_id;
  v_digits := REGEXP_REPLACE(COALESCE(v_reg.phone, ''), '\D', '', 'g');

  IF v_tech_id IS NULL THEN
    SELECT t.id INTO v_tech_id
    FROM public.technicians t
    WHERE (v_reg.email IS NOT NULL AND LOWER(COALESCE(t.email, '')) = LOWER(v_reg.email))
       OR t.phone = v_reg.phone
       OR (LENGTH(v_digits) >= 8 AND REGEXP_REPLACE(COALESCE(t.phone, ''), '\D', '', 'g') = v_digits)
    LIMIT 1;
  END IF;

  IF p_next_status = 'approved' THEN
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
        can_set_password,
        approved_at,
        approved_by,
        activation_token_hash,
        activation_token_expires_at
      )
      VALUES (
        v_reg.full_name,
        v_reg.phone,
        v_reg.email,
        v_reg.department,
        v_reg.telegram_username,
        0,
        'ជាង',
        'Silver',
        'ជាងកម្រិតប្រាក់ · Silver',
        0,
        0,
        0,
        'approved',
        FALSE,
        TRUE,
        NOW(),
        COALESCE(NULLIF(BTRIM(p_admin_actor), ''), 'Admin'),
        p_activation_token_hash,
        COALESCE(p_activation_expires_at, NOW() + INTERVAL '7 days')
      )
      RETURNING technicians.id INTO v_tech_id;
    ELSE
      UPDATE public.technicians
      SET
        display_name = COALESCE(NULLIF(BTRIM(display_name), ''), v_reg.full_name),
        phone = COALESCE(NULLIF(BTRIM(phone), ''), v_reg.phone),
        email = COALESCE(NULLIF(BTRIM(email), ''), v_reg.email),
        department = COALESCE(department, v_reg.department),
        status = 'approved',
        can_set_password = TRUE,
        password_set = FALSE,
        approved_at = NOW(),
        approved_by = COALESCE(NULLIF(BTRIM(p_admin_actor), ''), 'Admin'),
        rejected_at = NULL,
        rejection_reason = NULL,
        activation_token_hash = p_activation_token_hash,
        activation_token_expires_at = COALESCE(p_activation_expires_at, NOW() + INTERVAL '7 days')
      WHERE technicians.id = v_tech_id;
    END IF;

    UPDATE public.user_registrations
    SET
      technician_id = v_tech_id,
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
  ELSE
    UPDATE public.user_registrations
    SET
      technician_id = v_tech_id,
      status = 'rejected',
      can_set_password = FALSE,
      password_set = FALSE,
      rejected_at = NOW(),
      rejection_reason = NULLIF(BTRIM(COALESCE(p_rejection_reason, '')), ''),
      activation_token_hash = NULL,
      activation_token_expires_at = NULL
    WHERE user_registrations.id = p_registration_id;

    IF v_tech_id IS NOT NULL THEN
      UPDATE public.technicians
      SET
        status = 'rejected',
        can_set_password = FALSE,
        password_set = FALSE,
        rejected_at = NOW(),
        rejection_reason = NULLIF(BTRIM(COALESCE(p_rejection_reason, '')), ''),
        activation_token_hash = NULL,
        activation_token_expires_at = NULL
      WHERE technicians.id = v_tech_id;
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

-- 5. Update complete_user_password_setup so it also creates/links public.technicians if missing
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
  v_tech_id UUID;
  v_digits TEXT;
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

  v_tech_id := v_reg.technician_id;
  v_digits := REGEXP_REPLACE(COALESCE(v_reg.phone, ''), '\D', '', 'g');

  IF v_tech_id IS NULL THEN
    SELECT t.id INTO v_tech_id
    FROM public.technicians t
    WHERE (v_reg.email IS NOT NULL AND LOWER(COALESCE(t.email, '')) = LOWER(v_reg.email))
       OR t.phone = v_reg.phone
       OR (LENGTH(v_digits) >= 8 AND REGEXP_REPLACE(COALESCE(t.phone, ''), '\D', '', 'g') = v_digits)
    LIMIT 1;
  END IF;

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
      can_set_password,
      password_hash,
      auth_user_id,
      approved_at,
      approved_by
    )
    VALUES (
      v_reg.full_name,
      v_reg.phone,
      v_reg.email,
      v_reg.department,
      v_reg.telegram_username,
      0,
      'ជាង',
      'Silver',
      'ជាងកម្រិតប្រាក់ · Silver',
      0,
      0,
      0,
      'active',
      TRUE,
      FALSE,
      p_password_hash,
      p_auth_user_id,
      COALESCE(v_reg.approved_at, NOW()),
      COALESCE(v_reg.approved_by, 'Admin')
    )
    RETURNING technicians.id INTO v_tech_id;
  ELSE
    UPDATE public.technicians
    SET
      display_name = COALESCE(NULLIF(BTRIM(display_name), ''), v_reg.full_name),
      phone = COALESCE(NULLIF(BTRIM(phone), ''), v_reg.phone),
      email = COALESCE(NULLIF(BTRIM(email), ''), v_reg.email),
      department = COALESCE(department, v_reg.department),
      status = 'active',
      password_set = TRUE,
      can_set_password = FALSE,
      password_hash = p_password_hash,
      auth_user_id = COALESCE(p_auth_user_id, auth_user_id),
      activation_token_hash = NULL,
      activation_token_expires_at = NULL
    WHERE technicians.id = v_tech_id;
  END IF;

  UPDATE public.user_registrations
  SET
    technician_id = v_tech_id,
    status = 'active',
    password_set = TRUE,
    can_set_password = FALSE,
    password_hash = p_password_hash,
    auth_user_id = COALESCE(p_auth_user_id, auth_user_id),
    activation_token_hash = NULL,
    activation_token_expires_at = NULL
  WHERE user_registrations.id = v_reg.id;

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

-- 6. Backfill any existing approved/active registrations (e.g., Dara Aircon) immediately
SELECT public.sync_approved_registrations_to_technicians();
