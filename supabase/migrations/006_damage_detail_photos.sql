-- ============================================================================
-- ReWear AI — Migration 006: Optional Damage Detail Close-Up Photos
-- ============================================================================
-- Adds a jsonb array column `damage_image_paths` to `public.clothing_items`
-- so each clothing item always has 1 required full-size photo (`image_path`)
-- plus 0..N optional close-up photos documenting defects (holes, tears, stains).
-- Safe to run multiple times (idempotent).
-- ============================================================================

ALTER TABLE public.clothing_items
  ADD COLUMN IF NOT EXISTS damage_image_paths jsonb NOT NULL DEFAULT '[]'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'clothing_items_damage_image_paths_is_array'
  ) THEN
    ALTER TABLE public.clothing_items
      ADD CONSTRAINT clothing_items_damage_image_paths_is_array
      CHECK (jsonb_typeof(damage_image_paths) = 'array');
  END IF;
END
$$;
