-- ============================================================================
-- Migration: Promotion Setup CMS, Multi-Model Bonus Sync & Auto-Expiration
-- File: 20261212_promotions_management.sql
-- Target: LG MasterClub MiniApp (Supabase PostgreSQL)
-- ============================================================================

-- 1. Create public.promotions table for scheduled / active / expired / ended campaigns
CREATE TABLE IF NOT EXISTS public.promotions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  badge_km TEXT NOT NULL DEFAULT '',
  title_km TEXT NOT NULL DEFAULT '',
  subtitle_km TEXT NOT NULL DEFAULT '',
  multiplier_badge_km TEXT NOT NULL DEFAULT '',
  bonus_points NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (bonus_points >= 0),
  model_codes TEXT[] NOT NULL DEFAULT '{}',
  model_ids UUID[] NOT NULL DEFAULT '{}',
  start_date TIMESTAMPTZ NOT NULL,
  end_date TIMESTAMPTZ NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'Asia/Phnom_Penh',
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('scheduled', 'active', 'expired', 'ended')),
  summary_km TEXT,
  created_by TEXT,
  ended_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT promotions_date_order_check CHECK (end_date > start_date)
);

-- Ensure columns exist if an older draft of public.promotions was present
ALTER TABLE public.promotions
  ADD COLUMN IF NOT EXISTS badge_km TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS title_km TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS subtitle_km TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS multiplier_badge_km TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS bonus_points NUMERIC(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS model_codes TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS model_ids UUID[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS timezone TEXT NOT NULL DEFAULT 'Asia/Phnom_Penh',
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS summary_km TEXT,
  ADD COLUMN IF NOT EXISTS created_by TEXT,
  ADD COLUMN IF NOT EXISTS ended_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_promotions_status_dates
  ON public.promotions (status, start_date, end_date DESC);

CREATE INDEX IF NOT EXISTS idx_promotions_model_codes_gin
  ON public.promotions USING GIN (model_codes);

-- 2. Ensure public.rac_models has bonus_points (NUMERIC(10, 2) DEFAULT 0),
--    is_double_promo, and active_promotion_id linking back to active promotions
ALTER TABLE public.rac_models
  ADD COLUMN IF NOT EXISTS bonus_points NUMERIC(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_double_promo BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS active_promotion_id UUID REFERENCES public.promotions(id) ON DELETE SET NULL;

UPDATE public.rac_models
SET bonus_points = 0
WHERE bonus_points IS NULL;

ALTER TABLE public.rac_models
  ALTER COLUMN bonus_points SET DEFAULT 0,
  ALTER COLUMN bonus_points SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_rac_models_active_promotion_id
  ON public.rac_models (active_promotion_id);

-- 3. Relational junction table public.promotion_models linking promotions <-> rac_models
CREATE TABLE IF NOT EXISTS public.promotion_models (
  promotion_id UUID NOT NULL REFERENCES public.promotions(id) ON DELETE CASCADE,
  model_id UUID REFERENCES public.rac_models(id) ON DELETE CASCADE,
  model_code TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (promotion_id, model_code)
);

CREATE INDEX IF NOT EXISTS idx_promotion_models_model_id
  ON public.promotion_models (model_id);

CREATE INDEX IF NOT EXISTS idx_promotion_models_model_code
  ON public.promotion_models (UPPER(model_code));

-- Keep promotion_models automatically synchronized whenever promotions are inserted/updated
CREATE OR REPLACE FUNCTION public.sync_promotion_models_junction()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.promotion_models
  WHERE promotion_id = NEW.id;

  INSERT INTO public.promotion_models (promotion_id, model_id, model_code)
  SELECT DISTINCT
    NEW.id,
    rm.id,
    UPPER(BTRIM(mc.code))
  FROM UNNEST(COALESCE(NEW.model_codes, '{}')) AS mc(code)
  LEFT JOIN public.rac_models rm
    ON UPPER(BTRIM(rm.code)) = UPPER(BTRIM(mc.code))
  WHERE NULLIF(BTRIM(mc.code), '') IS NOT NULL
  ON CONFLICT (promotion_id, model_code) DO UPDATE
    SET model_id = EXCLUDED.model_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_promotions_sync_models ON public.promotions;
CREATE TRIGGER trg_promotions_sync_models
  AFTER INSERT OR UPDATE OF model_codes ON public.promotions
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_promotion_models_junction();

-- Backfill promotion_models for any existing promotions rows
INSERT INTO public.promotion_models (promotion_id, model_id, model_code)
SELECT DISTINCT
  p.id,
  rm.id,
  UPPER(BTRIM(mc.code))
FROM public.promotions p
CROSS JOIN LATERAL UNNEST(COALESCE(p.model_codes, '{}')) AS mc(code)
LEFT JOIN public.rac_models rm
  ON UPPER(BTRIM(rm.code)) = UPPER(BTRIM(mc.code))
WHERE NULLIF(BTRIM(mc.code), '') IS NOT NULL
ON CONFLICT (promotion_id, model_code) DO UPDATE
  SET model_id = EXCLUDED.model_id;

-- 4. Auto-update updated_at timestamp on public.promotions
CREATE OR REPLACE FUNCTION public.touch_promotions_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_promotions_updated_at ON public.promotions;
CREATE TRIGGER trg_promotions_updated_at
  BEFORE UPDATE ON public.promotions
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_promotions_updated_at();

-- 5. Database Sync & Expiration Reset RPC:
--    - Marks promotions as 'expired' when NOW() >= end_date
--    - Activates 'scheduled' promotions when start_date <= NOW() < end_date
--    - Updates rac_models.bonus_points, is_double_promo & active_promotion_id for active promos
--    - Resets rac_models.bonus_points = 0, is_double_promo = FALSE & active_promotion_id = NULL
--      for expired/ended/deleted promo models unless covered by another active promotion
CREATE OR REPLACE FUNCTION public.sync_promotions_and_bonus_points()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_expired_count INTEGER := 0;
  v_activated_count INTEGER := 0;
  v_updated_models_count INTEGER := 0;
  v_reset_models_count INTEGER := 0;
  v_expired_codes TEXT[] := '{}';
  v_active_codes TEXT[] := '{}';
BEGIN
  -- A. Expire any active/scheduled promotions whose end_date has passed
  WITH expired_rows AS (
    UPDATE public.promotions
    SET status = 'expired'
    WHERE status IN ('active', 'scheduled')
      AND end_date <= v_now
    RETURNING model_codes
  )
  SELECT
    COUNT(*)::INTEGER,
    COALESCE(ARRAY(SELECT DISTINCT UPPER(BTRIM(c)) FROM expired_rows, UNNEST(model_codes) AS c), '{}')
  INTO v_expired_count, v_expired_codes;

  -- B. Activate scheduled promotions whose start_date has arrived
  WITH activated_rows AS (
    UPDATE public.promotions
    SET status = 'active'
    WHERE status = 'scheduled'
      AND start_date <= v_now
      AND end_date > v_now
    RETURNING id
  )
  SELECT COUNT(*)::INTEGER INTO v_activated_count FROM activated_rows;

  -- C. Sync bonus_points & active_promotion_id for models in currently active promotions
  WITH active_model_bonuses AS (
    SELECT DISTINCT ON (UPPER(BTRIM(mc.code)))
      UPPER(BTRIM(mc.code)) AS model_code,
      p.id AS promotion_id,
      p.bonus_points
    FROM public.promotions p
    CROSS JOIN LATERAL UNNEST(p.model_codes) AS mc(code)
    WHERE p.status = 'active'
      AND v_now >= p.start_date
      AND v_now < p.end_date
    ORDER BY UPPER(BTRIM(mc.code)), p.updated_at DESC, p.created_at DESC
  ),
  updated_models AS (
    UPDATE public.rac_models rm
    SET
      bonus_points = amb.bonus_points,
      is_double_promo = (amb.bonus_points > 0),
      active_promotion_id = amb.promotion_id
    FROM active_model_bonuses amb
    WHERE UPPER(BTRIM(rm.code)) = amb.model_code
      AND (
        rm.bonus_points IS DISTINCT FROM amb.bonus_points
        OR rm.is_double_promo IS DISTINCT FROM (amb.bonus_points > 0)
        OR rm.active_promotion_id IS DISTINCT FROM amb.promotion_id
      )
    RETURNING rm.id
  )
  SELECT COUNT(*)::INTEGER INTO v_updated_models_count FROM updated_models;

  -- D. Collect all model codes still covered by at least one active promotion
  SELECT COALESCE(ARRAY(
    SELECT DISTINCT UPPER(BTRIM(mc.code))
    FROM public.promotions p
    CROSS JOIN LATERAL UNNEST(p.model_codes) AS mc(code)
    WHERE p.status = 'active'
      AND v_now >= p.start_date
      AND v_now < p.end_date
  ), '{}')
  INTO v_active_codes;

  -- E. Reset bonus_points = 0 on models from expired/ended/deleted promotions
  --    not covered by any other currently active promotion
  WITH reset_rows AS (
    UPDATE public.rac_models rm
    SET
      bonus_points = 0,
      is_double_promo = FALSE,
      active_promotion_id = NULL
    WHERE (
        UPPER(BTRIM(rm.code)) = ANY(v_expired_codes)
        OR (
          (COALESCE(rm.bonus_points, 0) <> 0 OR rm.is_double_promo = TRUE OR rm.active_promotion_id IS NOT NULL)
          AND NOT (UPPER(BTRIM(rm.code)) = ANY(v_active_codes))
        )
      )
      AND (
        COALESCE(rm.bonus_points, 0) <> 0
        OR rm.is_double_promo = TRUE
        OR rm.active_promotion_id IS NOT NULL
      )
    RETURNING rm.id
  )
  SELECT COUNT(*)::INTEGER INTO v_reset_models_count FROM reset_rows;

  RETURN jsonb_build_object(
    'expired_count', v_expired_count,
    'activated_count', v_activated_count,
    'updated_models_count', v_updated_models_count,
    'reset_models_count', v_reset_models_count,
    'synced_at', v_now
  );
END;
$$;

REVOKE ALL ON FUNCTION public.sync_promotions_and_bonus_points() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_promotions_and_bonus_points() TO anon, authenticated, service_role;

-- 6. Optional pg_cron Schedule (runs every minute if pg_cron extension is enabled)
--    If pg_cron is not enabled on your Supabase plan, this block safely skips without error;
--    the Next.js Admin CMS, Scan/Claim API (/api/installations/claim), and /api/promotions/sync
--    also execute sync_promotions_and_bonus_points() and validate NOW() BETWEEN start_date AND end_date.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    BEGIN
      PERFORM cron.unschedule('lg_sync_promotions_bonus_points');
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;

    BEGIN
      PERFORM cron.schedule(
        'lg_sync_promotions_bonus_points',
        '* * * * *',
        $cron$SELECT public.sync_promotions_and_bonus_points();$cron$
      );
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'pg_cron job registration skipped: %', SQLERRM;
    END;
  END IF;
END;
$$;

-- Manual fallback if you enable pg_cron later in Supabase Dashboard -> Database -> Extensions:
-- SELECT cron.schedule(
--   'lg_sync_promotions_bonus_points',
--   '* * * * *',
--   $$SELECT public.sync_promotions_and_bonus_points();$$
-- );

-- 7. Row Level Security (RLS) Policies for public.promotions & public.promotion_models
ALTER TABLE public.promotions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promotion_models ENABLE ROW LEVEL SECURITY;

-- Remove any legacy permissive policies
DROP POLICY IF EXISTS "Allow read promotions" ON public.promotions;
DROP POLICY IF EXISTS "Allow write promotions" ON public.promotions;
DROP POLICY IF EXISTS "Admins full access to promotions" ON public.promotions;
DROP POLICY IF EXISTS "Technicians read active promotions" ON public.promotions;

-- Authenticated Admins (app_metadata.role = 'admin') have full CRUD access
CREATE POLICY "Admins full access to promotions"
  ON public.promotions
  FOR ALL
  TO authenticated
  USING (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin')
  WITH CHECK (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin');

-- Mini App / Technicians can read only active or scheduled promotion windows
-- (expired/ended history remains visible only to admins/service_role)
CREATE POLICY "Technicians read active promotions"
  ON public.promotions
  FOR SELECT
  TO anon, authenticated
  USING (status IN ('active', 'scheduled'));

DROP POLICY IF EXISTS "Admins full access to promotion_models" ON public.promotion_models;
DROP POLICY IF EXISTS "Read active promotion_models" ON public.promotion_models;

CREATE POLICY "Admins full access to promotion_models"
  ON public.promotion_models
  FOR ALL
  TO authenticated
  USING (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin')
  WITH CHECK (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin');

CREATE POLICY "Read active promotion_models"
  ON public.promotion_models
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.promotions p
      WHERE p.id = promotion_models.promotion_id
        AND (
          p.status IN ('active', 'scheduled')
          OR COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin'
        )
    )
  );

-- 8. Enable Realtime on promotions, promotion_models & rac_models
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.promotions;
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.promotion_models;
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.rac_models;
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
  END IF;
END;
$$;
