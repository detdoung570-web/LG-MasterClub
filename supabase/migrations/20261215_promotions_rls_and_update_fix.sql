-- ============================================================================
-- Migration: Harden Admin RLS Policies for promotions & rac_models
-- File: 20261215_promotions_rls_and_update_fix.sql
-- Target: LG MasterClub MiniApp (Supabase PostgreSQL)
-- ============================================================================

-- 1. Ensure authenticated Admins (app_metadata.role = 'admin') have full
--    SELECT, INSERT, UPDATE, DELETE access on public.promotions and public.promotion_models
ALTER TABLE public.promotions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promotion_models ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins full access to promotions" ON public.promotions;
CREATE POLICY "Admins full access to promotions"
  ON public.promotions
  FOR ALL
  TO authenticated
  USING (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin')
  WITH CHECK (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin');

DROP POLICY IF EXISTS "Admins full access to promotion_models" ON public.promotion_models;
CREATE POLICY "Admins full access to promotion_models"
  ON public.promotion_models
  FOR ALL
  TO authenticated
  USING (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin')
  WITH CHECK (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin');

-- 2. If RLS is enabled on public.rac_models, ensure authenticated Admins can
--    SELECT and UPDATE bonus_points/is_double_promo across selected models,
--    while keeping read access for app users.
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
