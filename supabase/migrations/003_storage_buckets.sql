-- ============================================================================
-- ReWear AI — Migration 003: Supabase Storage Buckets & Object Policies
-- ============================================================================
-- Buckets:
--   1. avatars         (public read, 2 MB limit, JPG/PNG/WEBP)
--      Users may upload/update/delete ONLY inside `<auth.uid()>/...`.
--   2. clothing-images (private bucket, 5 MB limit, JPG/PNG/WEBP)
--      Users may read/upload/update/delete ONLY inside `<auth.uid()>/...`.
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  true,
  2097152, -- 2 MB
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'clothing-images',
  'clothing-images',
  false,
  5242880, -- 5 MB
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ----------------------------------------------------------------------------
-- Storage RLS: avatars bucket
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "avatars_public_read" ON storage.objects;
CREATE POLICY "avatars_public_read"
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "avatars_user_upload_own_folder" ON storage.objects;
CREATE POLICY "avatars_user_upload_own_folder"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "avatars_user_update_own_folder" ON storage.objects;
CREATE POLICY "avatars_user_update_own_folder"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "avatars_user_delete_own_folder" ON storage.objects;
CREATE POLICY "avatars_user_delete_own_folder"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ----------------------------------------------------------------------------
-- Storage RLS: clothing-images bucket (strictly private per user)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "clothing_images_user_select_own_folder" ON storage.objects;
CREATE POLICY "clothing_images_user_select_own_folder"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'clothing-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "clothing_images_user_upload_own_folder" ON storage.objects;
CREATE POLICY "clothing_images_user_upload_own_folder"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'clothing-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "clothing_images_user_update_own_folder" ON storage.objects;
CREATE POLICY "clothing_images_user_update_own_folder"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'clothing-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'clothing-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "clothing_images_user_delete_own_folder" ON storage.objects;
CREATE POLICY "clothing_images_user_delete_own_folder"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'clothing-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
