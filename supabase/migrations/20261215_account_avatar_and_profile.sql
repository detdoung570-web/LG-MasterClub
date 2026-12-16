-- ============================================================================
-- Migration: Account Profile Columns & Avatars Storage Bucket (Max 5MB)
-- Target: LG Master Installation Club (Supabase PostgreSQL + Storage)
-- ============================================================================

ALTER TABLE public.technicians
  ADD COLUMN IF NOT EXISTS photo_url TEXT,
  ADD COLUMN IF NOT EXISTS department TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  TRUE,
  5242880, -- 5MB limit per avatar photo
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE
SET
  public = TRUE,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Public read avatars" ON storage.objects;
CREATE POLICY "Public read avatars"
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "Allow upload avatars" ON storage.objects;
CREATE POLICY "Allow upload avatars"
  ON storage.objects
  FOR INSERT
  WITH CHECK (bucket_id = 'avatars');

DROP POLICY IF EXISTS "Allow update avatars" ON storage.objects;
CREATE POLICY "Allow update avatars"
  ON storage.objects
  FOR UPDATE
  USING (bucket_id = 'avatars')
  WITH CHECK (bucket_id = 'avatars');

DROP POLICY IF EXISTS "Allow delete avatars" ON storage.objects;
CREATE POLICY "Allow delete avatars"
  ON storage.objects
  FOR DELETE
  USING (bucket_id = 'avatars');
