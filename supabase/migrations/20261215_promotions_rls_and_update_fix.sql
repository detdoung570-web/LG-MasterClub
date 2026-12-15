-- ============================================================================
-- Migration: Harden Explicit Admin RLS Policies for promotions & rac_models
-- File: 20261215_promotions_rls_and_update_fix.sql
-- Target: LG MasterClub MiniApp (Supabase PostgreSQL)
-- ============================================================================

-- Helper check: authenticated users with app_metadata.role = 'admin' (or service_role)
-- Note: If your Supabase Admin user does not yet have app_metadata.role = 'admin', run:
--   UPDATE auth.users
--   SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
--   WHERE LOWER(email) = LOWER('your-admin-email@example.com');

ALTER TABLE public.promotions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promotion_models ENABLE ROW LEVEL SECURITY;

-- Remove combined/legacy policies and define explicit SELECT, INSERT, UPDATE, DELETE policies
DROP POLICY IF EXISTS "Admins full access to promotions" ON public.promotions;
DROP POLICY IF EXISTS "Admins select all promotions" ON public.promotions;
DROP POLICY IF EXISTS "Admins insert promotions" ON public.promotions;
DROP POLICY IF EXISTS "Admins update promotions" ON public.promotions;
DROP POLICY IF EXISTS "Admins delete promotions" ON public.promotions;
DROP POLICY IF EXISTS "Technicians read active promotions" ON public.promotions;

CREATE POLICY "Admins select all promotions"
  ON public.promotions
  FOR SELECT
  TO authenticated
  USING (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin');

CREATE POLICY "Admins insert promotions"
  ON public.promotions
  FOR INSERT
  TO authenticated
  WITH CHECK (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin');

CREATE POLICY "Admins update promotions"
  ON public.promotions
  FOR UPDATE
  TO authenticated
  USING (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin')
  WITH CHECK (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin');

CREATE POLICY "Admins delete promotions"
  ON public.promotions
  FOR DELETE
  TO authenticated
  USING (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin');

CREATE POLICY "Technicians read active promotions"
  ON public.promotions
  FOR SELECT
  TO anon, authenticated
  USING (status IN ('active', 'scheduled'));

-- Explicit promotion_models admin policies
DROP POLICY IF EXISTS "Admins full access to promotion_models" ON public.promotion_models;
DROP POLICY IF EXISTS "Admins select promotion_models" ON public.promotion_models;
DROP POLICY IF EXISTS "Admins insert promotion_models" ON public.promotion_models;
DROP POLICY IF EXISTS "Admins update promotion_models" ON public.promotion_models;
DROP POLICY IF EXISTS "Admins delete promotion_models" ON public.promotion_models;

CREATE POLICY "Admins select promotion_models"
  ON public.promotion_models
  FOR SELECT
  TO authenticated
  USING (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin');

CREATE POLICY "Admins insert promotion_models"
  ON public.promotion_models
  FOR INSERT
  TO authenticated
  WITH CHECK (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin');

CREATE POLICY "Admins update promotion_models"
  ON public.promotion_models
  FOR UPDATE
  TO authenticated
  USING (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin')
  WITH CHECK (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin');

CREATE POLICY "Admins delete promotion_models"
  ON public.promotion_models
  FOR DELETE
  TO authenticated
  USING (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin');

-- If RLS is enabled on public.rac_models, ensure authenticated Admins can
-- SELECT and UPDATE bonus_points/is_double_promo across selected models,
-- while keeping read access for app users.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'rac_models'
      AND c.relrowsecurity = TRUE
  ) THEN
    DROP POLICY IF EXISTS "Admins full access to rac_models" ON public.rac_models;
    DROP POLICY IF EXISTS "Admins update rac_models" ON public.rac_models;
    CREATE POLICY "Admins full access to rac_models"
      ON public.rac_models
      FOR ALL
      TO authenticated
      USING (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin')
      WITH CHECK (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin');

    DROP POLICY IF EXISTS "Public read rac_models" ON public.rac_models;
    CREATE POLICY "Public read rac_models"
      ON public.rac_models
      FOR SELECT
      TO anon, authenticated
      USING (TRUE);
  END IF;
END;
$$;
