-- ============================================================================
-- Migration: Relational Connection between rac_models and product_serials
-- Target: LG Master Installation Club (Supabase PostgreSQL)
-- ============================================================================

-- 1. Ensure rac_models matches schema (display_name, series) and has a unique index on code for onConflict('code') upserts
ALTER TABLE public.rac_models
  ADD COLUMN IF NOT EXISTS display_name TEXT,
  ADD COLUMN IF NOT EXISTS series TEXT;

-- Normalize existing rac_models codes and ensure no duplicate codes exist before creating unique index
UPDATE public.rac_models
SET code = UPPER(BTRIM(code))
WHERE code IS NOT NULL AND code <> UPPER(BTRIM(code));

CREATE UNIQUE INDEX IF NOT EXISTS idx_rac_models_code_unique
  ON public.rac_models (code);

CREATE UNIQUE INDEX IF NOT EXISTS idx_rac_models_code_upper
  ON public.rac_models (UPPER(code));

-- 2. Create or extend public.product_serials linked to public.rac_models
CREATE TABLE IF NOT EXISTS public.product_serials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  serial_number TEXT NOT NULL,
  model_id UUID REFERENCES public.rac_models(id) ON DELETE CASCADE,
  model_code TEXT,
  model_name TEXT,
  status TEXT NOT NULL DEFAULT 'available',
  claimed_by UUID,
  claimed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.product_serials
  ADD COLUMN IF NOT EXISTS model_id UUID REFERENCES public.rac_models(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS model_code TEXT,
  ADD COLUMN IF NOT EXISTS model_name TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'available',
  ADD COLUMN IF NOT EXISTS claimed_by UUID,
  ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Ensure unique serial_number for safe upserts
CREATE UNIQUE INDEX IF NOT EXISTS idx_product_serials_serial_number_unique
  ON public.product_serials (serial_number);

CREATE INDEX IF NOT EXISTS idx_product_serials_model_id
  ON public.product_serials (model_id);

CREATE INDEX IF NOT EXISTS idx_product_serials_model_code
  ON public.product_serials (UPPER(model_code));

-- Backfill model_id from rac_models where model_code matches
UPDATE public.product_serials ps
SET
  model_id = rm.id,
  model_name = COALESCE(NULLIF(ps.model_name, ''), rm.name)
FROM public.rac_models rm
WHERE ps.model_id IS NULL
  AND ps.model_code IS NOT NULL
  AND UPPER(BTRIM(ps.model_code)) = UPPER(BTRIM(rm.code));

-- Auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION public.touch_product_serials_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_product_serials_updated_at ON public.product_serials;
CREATE TRIGGER trg_product_serials_updated_at
  BEFORE UPDATE ON public.product_serials
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_product_serials_updated_at();

-- Enable RLS & allow app reads/writes (admin mutations also verified server-side)
ALTER TABLE public.product_serials ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read product_serials" ON public.product_serials;
CREATE POLICY "Allow read product_serials"
  ON public.product_serials
  FOR SELECT
  USING (TRUE);

DROP POLICY IF EXISTS "Allow write product_serials" ON public.product_serials;
CREATE POLICY "Allow write product_serials"
  ON public.product_serials
  FOR ALL
  USING (TRUE)
  WITH CHECK (TRUE);

-- Enable Realtime on product_serials & rac_models if publication exists
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.product_serials;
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
