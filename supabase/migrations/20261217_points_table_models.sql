-- ============================================================================
-- Migration: Dynamic Points Table Models & Admin CMS Management
-- File: 20261217_points_table_models.sql
-- Target: LG MasterClub MiniApp (Supabase PostgreSQL)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.points_table_models (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sort_order INTEGER NOT NULL DEFAULT 1,
  model_code TEXT NOT NULL,
  hp_label TEXT NOT NULL DEFAULT '1HP',
  points NUMERIC(10, 2) NOT NULL DEFAULT 5 CHECK (points > 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  rac_model_id UUID REFERENCES public.rac_models(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_points_table_models_code_upper
  ON public.points_table_models (UPPER(BTRIM(model_code)));

CREATE INDEX IF NOT EXISTS idx_points_table_models_active_order
  ON public.points_table_models (is_active, sort_order ASC, created_at ASC);

ALTER TABLE public.rac_models
  ADD COLUMN IF NOT EXISTS sort_order INTEGER;

-- Auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION public.touch_points_table_models_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_points_table_models_updated_at ON public.points_table_models;
CREATE TRIGGER trg_points_table_models_updated_at
  BEFORE UPDATE ON public.points_table_models
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_points_table_models_updated_at();

-- Backfill initial points_table_models from existing rac_models
INSERT INTO public.points_table_models (
  sort_order,
  model_code,
  hp_label,
  points,
  is_active,
  rac_model_id
)
SELECT
  ROW_NUMBER() OVER (ORDER BY rm.created_at ASC, rm.code ASC)::INTEGER,
  UPPER(BTRIM(rm.code)),
  CASE
    WHEN NULLIF(BTRIM(rm.capacity), '') IS NOT NULL AND UPPER(BTRIM(rm.capacity)) <> '1.0 HP'
      THEN BTRIM(rm.capacity)
    WHEN rm.name ~* '2\.5\s*HP' THEN '2.5HP'
    WHEN rm.name ~* '2(?:\.0)?\s*HP' THEN '2HP'
    WHEN rm.name ~* '1\.5\s*HP' THEN '1.5HP'
    WHEN rm.name ~* '1(?:\.0)?\s*HP' THEN '1HP'
    ELSE COALESCE(NULLIF(BTRIM(rm.capacity), ''), '1HP')
  END,
  GREATEST(COALESCE(rm.base_points, 5), 1),
  COALESCE(rm.is_active, TRUE),
  rm.id
FROM public.rac_models rm
WHERE NULLIF(BTRIM(rm.code), '') IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM public.points_table_models ptm
    WHERE UPPER(BTRIM(ptm.model_code)) = UPPER(BTRIM(rm.code))
  );

-- Enable Row Level Security (RLS)
ALTER TABLE public.points_table_models ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active points_table_models" ON public.points_table_models;
CREATE POLICY "Public read active points_table_models"
  ON public.points_table_models
  FOR SELECT
  TO anon, authenticated
  USING (is_active = TRUE);

DROP POLICY IF EXISTS "Admins select all points_table_models" ON public.points_table_models;
CREATE POLICY "Admins select all points_table_models"
  ON public.points_table_models
  FOR SELECT
  TO authenticated
  USING (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin');

DROP POLICY IF EXISTS "Admins insert points_table_models" ON public.points_table_models;
CREATE POLICY "Admins insert points_table_models"
  ON public.points_table_models
  FOR INSERT
  TO authenticated
  WITH CHECK (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin');

DROP POLICY IF EXISTS "Admins update points_table_models" ON public.points_table_models;
CREATE POLICY "Admins update points_table_models"
  ON public.points_table_models
  FOR UPDATE
  TO authenticated
  USING (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin')
  WITH CHECK (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin');

DROP POLICY IF EXISTS "Admins delete points_table_models" ON public.points_table_models;
CREATE POLICY "Admins delete points_table_models"
  ON public.points_table_models
  FOR DELETE
  TO authenticated
  USING (COALESCE((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin');

-- Enable Realtime on points_table_models if publication exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_publication
    WHERE pubname = 'supabase_realtime'
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'points_table_models'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.points_table_models;
    END IF;
  END IF;
END;
$$;
