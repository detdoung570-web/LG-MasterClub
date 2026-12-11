-- ============================================================================
-- Migration: Align Admin Auth, RLS & Registration Listing RPC
-- Target: LG Master Installation Club (Supabase PostgreSQL + Auth + RLS)
-- ============================================================================

-- 1. Ensure authenticated Admin RLS policies on public.user_registrations are present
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

-- 2. Protected RPC for listing registrations when authenticated as Supabase Admin or service_role
CREATE OR REPLACE FUNCTION public.admin_list_user_registrations()
RETURNS TABLE (
  id UUID,
  technician_id UUID,
  auth_user_id UUID,
  full_name TEXT,
  email TEXT,
  phone TEXT,
  department TEXT,
  telegram_username TEXT,
  status TEXT,
  password_set BOOLEAN,
  can_set_password BOOLEAN,
  approved_at TIMESTAMPTZ,
  approved_by TEXT,
  rejected_at TIMESTAMPTZ,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', TRUE), '');
  v_app_role TEXT := COALESCE(
    (current_setting('request.jwt.claims', TRUE)::jsonb -> 'app_metadata' ->> 'role'),
    ''
  );
BEGIN
  IF NOT (v_jwt_role = 'service_role' OR v_app_role = 'admin' OR current_user = 'postgres') THEN
    RAISE EXCEPTION 'Admin privileges required.';
  END IF;

  RETURN QUERY
  SELECT
    ur.id,
    ur.technician_id,
    ur.auth_user_id,
    ur.full_name,
    ur.email,
    ur.phone,
    ur.department,
    ur.telegram_username,
    ur.status,
    ur.password_set,
    ur.can_set_password,
    ur.approved_at,
    ur.approved_by,
    ur.rejected_at,
    ur.rejection_reason,
    ur.created_at
  FROM public.user_registrations ur
  ORDER BY ur.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_user_registrations() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_user_registrations() TO authenticated, service_role;

-- Optional helper: ensure your Supabase Admin auth account has app_metadata.role = 'admin'
-- UPDATE auth.users
-- SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
-- WHERE LOWER(email) = 'admin@your-domain.com';
