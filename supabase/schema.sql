-- Hourly Tracker - Supabase Schema
-- Run this in the Supabase SQL Editor. Safe to re-run (idempotent).
-- NOTE: editing this file does not change the live database — someone with
-- Supabase access must run it. In particular the work_start column below is
-- required for log start times to persist.

-- 1. Profiles table (extends auth.users)
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT '',
  email TEXT,
  photo_url TEXT DEFAULT '',
  settings JSONB DEFAULT '{}',
  categories JSONB DEFAULT '[]',
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 2. Activities table
CREATE TABLE IF NOT EXISTS activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  duration INTEGER DEFAULT 60,
  notes TEXT DEFAULT '',
  date DATE NOT NULL,
  slot TEXT NOT NULL,
  is_break BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ
);

-- Existing deployments: add columns if missing (safe to re-run)
ALTER TABLE activities ADD COLUMN IF NOT EXISTS is_break BOOLEAN DEFAULT FALSE;
ALTER TABLE activities ADD COLUMN IF NOT EXISTS work_start TEXT;

-- Indexes
CREATE INDEX IF NOT EXISTS idx_activities_user_date ON activities(user_id, date);
CREATE INDEX IF NOT EXISTS idx_activities_user_id ON activities(user_id);
CREATE INDEX IF NOT EXISTS idx_activities_date ON activities(date);

-- 3. Enable Row Level Security
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE activities ENABLE ROW LEVEL SECURITY;

-- Helper: current user's team, SECURITY DEFINER so RLS policies do not
-- recursively query profiles from within a profiles policy.
CREATE OR REPLACE FUNCTION public.current_team()
RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT NULLIF(settings->>'team', '') FROM public.profiles WHERE id = auth.uid()
$$;

-- 4. Profiles policies
DROP POLICY IF EXISTS "Users can view own profile" ON profiles;
CREATE POLICY "Users can view own profile" ON profiles
  FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users can view teammate profiles" ON profiles;
CREATE POLICY "Users can view teammate profiles" ON profiles
  FOR SELECT USING (
    public.current_team() IS NOT NULL
    AND settings->>'team' = public.current_team()
  );

DROP POLICY IF EXISTS "Users can update own profile" ON profiles;
CREATE POLICY "Users can update own profile" ON profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users can insert own profile" ON profiles;
CREATE POLICY "Users can insert own profile" ON profiles
  FOR INSERT WITH CHECK (auth.uid() = id);

-- 5. Activities policies
DROP POLICY IF EXISTS "Users can view own activities" ON activities;
CREATE POLICY "Users can view own activities" ON activities
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view teammate activities" ON activities;
CREATE POLICY "Users can view teammate activities" ON activities
  FOR SELECT USING (
    public.current_team() IS NOT NULL
    AND user_id IN (
      SELECT id FROM profiles WHERE settings->>'team' = public.current_team()
    )
  );

DROP POLICY IF EXISTS "Users can insert own activities" ON activities;
CREATE POLICY "Users can insert own activities" ON activities
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own activities" ON activities;
CREATE POLICY "Users can update own activities" ON activities
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own activities" ON activities;
CREATE POLICY "Users can delete own activities" ON activities
  FOR DELETE USING (auth.uid() = user_id);

-- 6. Auto-create profile on signup
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, name, email, settings, categories)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    NEW.email,
    '{}',
    '[]'
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- 7. Data constraints (NOT VALID: enforce new/updated rows without failing
--    on any legacy rows; validate later once data is clean)
DO $$ BEGIN
  ALTER TABLE activities ADD CONSTRAINT activities_duration_range
    CHECK (duration IS NULL OR (duration >= 0 AND duration <= 1440)) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE activities ADD CONSTRAINT activities_name_len
    CHECK (char_length(name) BETWEEN 1 AND 200) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE activities ADD CONSTRAINT activities_work_start_format
    CHECK (work_start IS NULL OR work_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE profiles ADD CONSTRAINT profiles_settings_object
    CHECK (settings IS NULL OR jsonb_typeof(settings) = 'object') NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE profiles ADD CONSTRAINT profiles_categories_array
    CHECK (categories IS NULL OR jsonb_typeof(categories) = 'array') NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 8. Profile-photo storage. The client uploads to bucket "Avatar" with
--    file name "<user-id>.png" (see CropModal). Create that exact bucket
--    (not "avatars") and restrict writes to the owner's own file.
INSERT INTO storage.buckets (id, name, public)
VALUES ('Avatar', 'Avatar', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Avatar photos are publicly readable" ON storage.objects;
CREATE POLICY "Avatar photos are publicly readable" ON storage.objects
  FOR SELECT USING (bucket_id = 'Avatar');

DROP POLICY IF EXISTS "Users upload own avatar" ON storage.objects;
CREATE POLICY "Users upload own avatar" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'Avatar' AND name = auth.uid()::text || '.png');

DROP POLICY IF EXISTS "Users update own avatar" ON storage.objects;
CREATE POLICY "Users update own avatar" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'Avatar' AND name = auth.uid()::text || '.png')
  WITH CHECK (bucket_id = 'Avatar' AND name = auth.uid()::text || '.png');

DROP POLICY IF EXISTS "Users delete own avatar" ON storage.objects;
CREATE POLICY "Users delete own avatar" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'Avatar' AND name = auth.uid()::text || '.png');

-- 9. Optional, run manually after de-duplicating existing break rows:
--    prevents duplicate scheduled-break rows per user/day/slot.
-- DELETE FROM activities a USING activities b
--   WHERE a.is_break AND b.is_break AND a.user_id = b.user_id
--     AND a.date = b.date AND a.slot = b.slot AND a.ctid < b.ctid;
-- CREATE UNIQUE INDEX IF NOT EXISTS idx_activities_unique_break
--   ON activities (user_id, date, slot) WHERE is_break;
