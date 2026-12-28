-- Hourly Tracker - Supabase Schema
-- Run this in the Supabase SQL Editor. Safe to re-run (idempotent).
-- NOTE: editing this file does not change the live database — someone with
-- Supabase access must run it. In particular the work_start column below is
-- required for log start times to persist.
--
-- TEAM MEMBERSHIP MIGRATION — ROLLOUT ORDER MATTERS:
--   1. Deploy the dual-mode client FIRST (it detects whether the teams
--      tables exist and falls back to legacy settings.team matching).
--   2. Then run this whole file in the Supabase SQL Editor.
--   3. Verify with supabase/TEAM-MIGRATION.md (create/join/leave with
--      two accounts; changing settings.team must grant nothing).
-- After step 2, team access comes ONLY from team_members rows; the
-- settings.team string is display-only and grants nothing.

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

-- 3b. Team membership (replaces guessable settings.team string matching).
-- Access to teammates' profiles/activities comes only from team_members.
CREATE TABLE IF NOT EXISTS teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(btrim(name)) >= 1),
  join_code TEXT NOT NULL UNIQUE,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS team_members (
  team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (team_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_team_members_user ON team_members(user_id);
CREATE INDEX IF NOT EXISTS idx_team_members_team ON team_members(team_id);

ALTER TABLE teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_members ENABLE ROW LEVEL SECURITY;

-- Membership helpers. SECURITY DEFINER so policies on profiles /
-- activities / team_members can check membership without recursive RLS.
CREATE OR REPLACE FUNCTION public.is_team_member(tid UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.team_members
    WHERE team_id = tid AND user_id = auth.uid()
  )
$$;

CREATE OR REPLACE FUNCTION public.is_team_owner(tid UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.team_members
    WHERE team_id = tid AND user_id = auth.uid() AND role = 'owner'
  )
$$;

CREATE OR REPLACE FUNCTION public.shares_team_with(other UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT other = auth.uid() OR EXISTS (
    SELECT 1
    FROM public.team_members mine
    JOIN public.team_members theirs ON theirs.team_id = mine.team_id
    WHERE mine.user_id = auth.uid() AND theirs.user_id = other
  )
$$;

CREATE OR REPLACE FUNCTION public.my_team_ids()
RETURNS SETOF UUID
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT team_id FROM public.team_members WHERE user_id = auth.uid()
$$;

REVOKE ALL ON FUNCTION public.is_team_member(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_team_owner(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.shares_team_with(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.my_team_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_team_member(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_team_owner(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.shares_team_with(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_team_ids() TO authenticated;

-- Join-code generator: 10 chars (legacy 8-char codes remain valid),
-- unambiguous alphabet (no I/O/0/1), drawn from gen_random_uuid()
-- (CSPRNG) — NOT random(), which is predictable. 32^10 ≈ 1.1e15.
-- Internal only — called from SECURITY DEFINER RPCs and the backfill.
CREATE OR REPLACE FUNCTION public.gen_join_code()
RETURNS TEXT
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  alphabet CONSTANT TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code TEXT;
  raw BYTEA;
  i INT;
BEGIN
  LOOP
    -- 16 CSPRNG bytes; byte % 32 is unbiased (256 = 8 * 32).
    raw := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    code := '';
    FOR i IN 0..9 LOOP
      code := code || substr(alphabet, 1 + (get_byte(raw, i) % 32), 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.teams t WHERE t.join_code = code);
  END LOOP;
  RETURN code;
END;
$$;
REVOKE ALL ON FUNCTION public.gen_join_code() FROM PUBLIC;

-- Create a team and become its owner (one RPC avoids the RLS
-- chicken-and-egg of inserting a team you cannot yet SELECT).
CREATE OR REPLACE FUNCTION public.create_team(team_name TEXT)
RETURNS TABLE (id UUID, name TEXT, join_code TEXT, role TEXT)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_name TEXT := btrim(coalesce(team_name, ''));
  v_team_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;
  IF char_length(v_name) < 1 OR char_length(v_name) > 60 THEN
    RAISE EXCEPTION 'Team name must be 1-60 characters' USING ERRCODE = '22023';
  END IF;
  -- Anti-abuse cap: unbounded team creation is a spam/storage vector.
  IF (SELECT count(*) FROM public.team_members WHERE user_id = v_uid) >= 20 THEN
    RAISE EXCEPTION 'Too many teams: leave a team before creating another'
      USING ERRCODE = '54000';
  END IF;
  INSERT INTO public.teams (name, join_code, created_by)
  VALUES (v_name, public.gen_join_code(), v_uid)
  RETURNING teams.id INTO v_team_id;
  INSERT INTO public.team_members (team_id, user_id, role)
  VALUES (v_team_id, v_uid, 'owner');
  RETURN QUERY
    SELECT t.id, t.name, t.join_code, 'owner'::text
    FROM public.teams t WHERE t.id = v_team_id;
END;
$$;

-- Join by code. SECURITY DEFINER so teams cannot be enumerated: the
-- caller only ever learns about the one team whose code they presented.
CREATE OR REPLACE FUNCTION public.join_team_by_code(code TEXT)
RETURNS TABLE (id UUID, name TEXT, join_code TEXT, role TEXT)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_code TEXT := upper(regexp_replace(coalesce(code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_team_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;
  -- Brute-force throttle: max 10 failed attempts per user per hour.
  -- (join_attempts is created in §11; guard keeps this RPC working if
  -- an older partial schema is in place.)
  IF to_regclass('public.join_attempts') IS NOT NULL THEN
    DELETE FROM public.join_attempts
      WHERE user_id = v_uid AND attempted_at < now() - interval '1 day';
    IF (SELECT count(*) FROM public.join_attempts
          WHERE user_id = v_uid
            AND attempted_at > now() - interval '1 hour') >= 10 THEN
      RAISE EXCEPTION 'Too many join attempts. Try again in an hour.'
        USING ERRCODE = '54000';
    END IF;
  END IF;
  SELECT t.id INTO v_team_id FROM public.teams t WHERE t.join_code = v_code;
  IF v_team_id IS NULL THEN
    -- Record the failure and return ZERO ROWS instead of raising:
    -- an exception would roll back the attempt log. Client maps
    -- zero rows to "Invalid join code".
    IF to_regclass('public.join_attempts') IS NOT NULL THEN
      INSERT INTO public.join_attempts (user_id) VALUES (v_uid);
    END IF;
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.team_members
                   WHERE team_id = v_team_id AND user_id = v_uid)
     AND (SELECT count(*) FROM public.team_members WHERE user_id = v_uid) >= 20 THEN
    RAISE EXCEPTION 'Too many teams: leave a team before joining another'
      USING ERRCODE = '54000';
  END IF;
  INSERT INTO public.team_members (team_id, user_id, role)
  VALUES (v_team_id, v_uid, 'member')
  ON CONFLICT (team_id, user_id) DO NOTHING;
  IF to_regclass('public.join_attempts') IS NOT NULL THEN
    DELETE FROM public.join_attempts WHERE user_id = v_uid;
  END IF;
  RETURN QUERY
    SELECT t.id, t.name,
           CASE WHEN m.role = 'owner' THEN t.join_code ELSE NULL END,
           m.role
    FROM public.teams t
    JOIN public.team_members m ON m.team_id = t.id AND m.user_id = v_uid
    WHERE t.id = v_team_id;
END;
$$;

-- Owner-only join-code rotation (e.g. after a code leaks).
CREATE OR REPLACE FUNCTION public.regenerate_join_code(tid UUID)
RETURNS TEXT
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code TEXT;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_team_owner(tid) THEN
    RAISE EXCEPTION 'Only the team owner can regenerate the join code'
      USING ERRCODE = '42501';
  END IF;
  UPDATE public.teams t SET join_code = public.gen_join_code()
  WHERE t.id = tid
  RETURNING t.join_code INTO v_code;
  RETURN v_code;
END;
$$;

-- Leave a team. Last member out deletes the team; if the owner leaves
-- and members remain, the earliest-joined member is promoted to owner.
CREATE OR REPLACE FUNCTION public.leave_team(tid UUID)
RETURNS VOID
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_was_owner BOOLEAN;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;
  -- Serialize concurrent leaves/joins on this team so owner promotion
  -- cannot race into zero or two owners.
  PERFORM 1 FROM public.teams WHERE id = tid FOR UPDATE;
  SELECT (m.role = 'owner') INTO v_was_owner
  FROM public.team_members m
  WHERE m.team_id = tid AND m.user_id = v_uid;
  IF v_was_owner IS NULL THEN
    RAISE EXCEPTION 'Not a member of this team' USING ERRCODE = 'P0002';
  END IF;

  DELETE FROM public.team_members
  WHERE team_id = tid AND user_id = v_uid;

  IF NOT EXISTS (SELECT 1 FROM public.team_members WHERE team_id = tid) THEN
    DELETE FROM public.teams WHERE id = tid;
  ELSIF v_was_owner AND NOT EXISTS (
    SELECT 1 FROM public.team_members
    WHERE team_id = tid AND role = 'owner'
  ) THEN
    UPDATE public.team_members m SET role = 'owner'
    WHERE m.team_id = tid AND m.user_id = (
      SELECT user_id FROM public.team_members
      WHERE team_id = tid
      ORDER BY created_at ASC, user_id ASC
      LIMIT 1
    );
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.create_team(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.join_team_by_code(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.regenerate_join_code(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.leave_team(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_team(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_team_by_code(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.regenerate_join_code(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.leave_team(UUID) TO authenticated;

-- Teams / members RLS. Note there is deliberately NO INSERT policy on
-- team_members: membership is created only via create_team /
-- join_team_by_code (SECURITY DEFINER), so knowing a team id is not
-- enough to join it. No UPDATE policy either: role changes happen only
-- inside leave_team.
DROP POLICY IF EXISTS "Members can view their teams" ON teams;
CREATE POLICY "Members can view their teams" ON teams
  FOR SELECT TO authenticated USING (public.is_team_member(id));

DROP POLICY IF EXISTS "Users can create teams" ON teams;
CREATE POLICY "Users can create teams" ON teams
  FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "Owners can update their teams" ON teams;
CREATE POLICY "Owners can update their teams" ON teams
  FOR UPDATE TO authenticated
  USING (public.is_team_owner(id)) WITH CHECK (public.is_team_owner(id));

DROP POLICY IF EXISTS "Owners can delete their teams" ON teams;
CREATE POLICY "Owners can delete their teams" ON teams
  FOR DELETE TO authenticated USING (public.is_team_owner(id));

DROP POLICY IF EXISTS "Members can view co-members" ON team_members;
CREATE POLICY "Members can view co-members" ON team_members
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_team_member(team_id));

DROP POLICY IF EXISTS "Users can leave or owners remove members" ON team_members;
CREATE POLICY "Users can leave or owners remove members" ON team_members
  FOR DELETE TO authenticated
  USING (user_id = auth.uid() OR public.is_team_owner(team_id));

-- Backfill (runs once, only while no teams exist, so re-running this
-- file never duplicates teams/members): one team per distinct non-empty
-- settings.team string — including generated personal 'team-xxxxxx'
-- names, so nobody loses their current Team View. Earliest profile in
-- each string-team becomes owner.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.teams) THEN
    RETURN;
  END IF;

  INSERT INTO public.teams (name, join_code, created_by)
  SELECT
    names.team_name,
    public.gen_join_code(),
    (SELECT p.id FROM public.profiles p
      WHERE btrim(p.settings->>'team') = names.team_name
      ORDER BY p.created_at ASC NULLS LAST, p.id ASC
      LIMIT 1)
  FROM (
    SELECT DISTINCT btrim(settings->>'team') AS team_name
    FROM public.profiles
    WHERE settings->>'team' IS NOT NULL
      AND btrim(settings->>'team') <> ''
  ) names;

  INSERT INTO public.team_members (team_id, user_id, role, created_at)
  SELECT
    t.id,
    p.id,
    CASE WHEN p.id = (
      SELECT p2.id FROM public.profiles p2
      WHERE btrim(p2.settings->>'team') = t.name
      ORDER BY p2.created_at ASC NULLS LAST, p2.id ASC
      LIMIT 1
    ) THEN 'owner' ELSE 'member' END,
    coalesce(p.created_at, now())
  FROM public.profiles p
  JOIN public.teams t ON t.name = btrim(p.settings->>'team')
  WHERE p.settings->>'team' IS NOT NULL
    AND btrim(p.settings->>'team') <> ''
  ON CONFLICT (team_id, user_id) DO NOTHING;
END $$;

-- 4. Profiles policies
DROP POLICY IF EXISTS "Users can view own profile" ON profiles;
CREATE POLICY "Users can view own profile" ON profiles
  FOR SELECT USING (auth.uid() = id);

-- Co-member profiles only. NOTE: RLS is row-level, so co-members can
-- read every column of these rows (email, settings) via the API even
-- though the client selects only id/name/email/photo/role. Treat
-- profile fields as visible to your team.
DROP POLICY IF EXISTS "Users can view teammate profiles" ON profiles;
CREATE POLICY "Users can view teammate profiles" ON profiles
  FOR SELECT TO authenticated USING (public.shares_team_with(id));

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
  FOR SELECT TO authenticated USING (public.shares_team_with(user_id));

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
    left(COALESCE(NULLIF(btrim(NEW.raw_user_meta_data->>'name'), ''),
                  split_part(NEW.email, '@', 1), 'User'), 100),
    left(NEW.email, 254),
    '{}',
    '[]'
  )
  ON CONFLICT (id) DO NOTHING;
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

-- 10. Legacy cleanup: string-match helper is gone; settings.team is
--     display-only now and grants no access.
DROP FUNCTION IF EXISTS public.current_team();

-- ── 11. Backend hardening (2026-12-28 audit) ─────────────────────────
-- ROLLOUT: deploy the matching client FIRST (it is dual-mode: RPC-first
-- with table fallbacks), THEN re-run this whole file. Until this section
-- runs, the client behaves exactly as before. After it runs:
--   * co-members can no longer read profiles.settings/categories or
--     teams.join_code through the API (column privileges + RPCs);
--   * join-code guessing is throttled (10 failures/hour/user);
--   * duplicate scheduled-break rows are de-duplicated (keeping the
--     newest per user/day/slot) and prevented by a unique index;
--   * direct INSERT/UPDATE/DELETE on teams is revoked (RPCs only).

-- 11a. updated_at maintained by the database, not the client.
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC;
DROP TRIGGER IF EXISTS activities_set_updated_at ON activities;
CREATE TRIGGER activities_set_updated_at
  BEFORE UPDATE ON activities
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS profiles_set_updated_at ON profiles;
CREATE TRIGGER profiles_set_updated_at
  BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 11b. Backfill NULLs, then enforce NOT NULL where the app assumes it.
UPDATE profiles SET name = '' WHERE name IS NULL;
UPDATE profiles SET photo_url = '' WHERE photo_url IS NULL;
UPDATE profiles SET settings = '{}'::jsonb WHERE settings IS NULL;
UPDATE profiles SET categories = '[]'::jsonb WHERE categories IS NULL;
UPDATE activities SET duration = 60 WHERE duration IS NULL;
UPDATE activities SET notes = '' WHERE notes IS NULL;
UPDATE activities SET is_break = FALSE WHERE is_break IS NULL;
ALTER TABLE profiles ALTER COLUMN name SET NOT NULL;
ALTER TABLE profiles ALTER COLUMN photo_url SET NOT NULL;
ALTER TABLE profiles ALTER COLUMN settings SET NOT NULL;
ALTER TABLE profiles ALTER COLUMN categories SET NOT NULL;
ALTER TABLE activities ALTER COLUMN duration SET NOT NULL;
ALTER TABLE activities ALTER COLUMN notes SET NOT NULL;
ALTER TABLE activities ALTER COLUMN is_break SET NOT NULL;

-- 11c. Extra constraints (NOT VALID, then guarded VALIDATE so legacy
-- rows that violate a rule don't abort the whole migration — the
-- constraint still applies to all new/updated rows; fix legacy rows
-- and re-run to validate).
DO $$ BEGIN
  ALTER TABLE activities ADD CONSTRAINT activities_category_len
    CHECK (char_length(category) BETWEEN 1 AND 80) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE activities ADD CONSTRAINT activities_notes_len
    CHECK (char_length(notes) <= 2000) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE activities ADD CONSTRAINT activities_slot_format
    CHECK (slot ~ '^([01][0-9]|2[0-3]):[0-5][0-9] - ([01][0-9]|2[0-3]):[0-5][0-9]$'
           AND split_part(slot, ' - ', 2) > split_part(slot, ' - ', 1)) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE activities ADD CONSTRAINT activities_date_range
    CHECK (date BETWEEN DATE '2000-01-01' AND DATE '2100-01-01') NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE profiles ADD CONSTRAINT profiles_name_len
    CHECK (char_length(name) <= 100) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE profiles ADD CONSTRAINT profiles_email_shape
    CHECK (email IS NULL OR (char_length(email) <= 254 AND position('@' in email) > 1)) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE profiles ADD CONSTRAINT profiles_photo_url_shape
    CHECK (photo_url = '' OR (char_length(photo_url) <= 2048 AND photo_url LIKE 'https://%')) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE profiles ADD CONSTRAINT profiles_settings_size
    CHECK (pg_column_size(settings) <= 65536) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE profiles ADD CONSTRAINT profiles_categories_size
    CHECK (pg_column_size(categories) <= 32768
           AND CASE WHEN jsonb_typeof(categories) = 'array'
                    THEN jsonb_array_length(categories) <= 100 ELSE TRUE END) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE teams ADD CONSTRAINT teams_name_len
    CHECK (char_length(name) <= 60) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE teams ADD CONSTRAINT teams_join_code_format
    CHECK (join_code ~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$'
           OR join_code ~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{10}$') NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Guarded validation of every NOT VALID constraint above + §7.
DO $$
DECLARE c RECORD;
BEGIN
  FOR c IN
    SELECT conrelid::regclass AS tbl, conname
    FROM pg_constraint
    WHERE NOT convalidated AND connamespace = 'public'::regnamespace
  LOOP
    BEGIN
      EXECUTE format('ALTER TABLE %s VALIDATE CONSTRAINT %I', c.tbl, c.conname);
    EXCEPTION WHEN check_violation THEN
      RAISE NOTICE 'Constraint % on % not validated: legacy rows violate it. Fix rows and re-run.', c.conname, c.tbl;
    END;
  END LOOP;
END $$;

-- 11d. Duplicate scheduled breaks: de-duplicate (keep newest per
-- user/day/slot), then prevent recurrence. This is what makes
-- break-sync idempotent across tabs/devices.
DELETE FROM activities a
WHERE a.is_break AND EXISTS (
  SELECT 1 FROM activities b
  WHERE b.is_break AND b.user_id = a.user_id AND b.date = a.date AND b.slot = a.slot
    AND (coalesce(b.created_at, 'epoch'::timestamptz), b.id)
      > (coalesce(a.created_at, 'epoch'::timestamptz), a.id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_activities_unique_break
  ON activities (user_id, date, slot) WHERE is_break;

-- Redundant indexes (prefix of another index / never queried alone).
DROP INDEX IF EXISTS idx_activities_user_id;
DROP INDEX IF EXISTS idx_activities_date;
DROP INDEX IF EXISTS idx_team_members_team;

-- 11e. Join-attempt throttle table. No policies + no grants: only the
-- SECURITY DEFINER join RPC (table owner) can touch it.
CREATE TABLE IF NOT EXISTS join_attempts (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_join_attempts_user_time
  ON join_attempts (user_id, attempted_at DESC);
ALTER TABLE join_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE join_attempts FROM PUBLIC, anon, authenticated;

-- 11f. RPCs that replace direct column access.
CREATE OR REPLACE FUNCTION public.get_my_profile()
RETURNS SETOF public.profiles
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT * FROM public.profiles WHERE id = auth.uid()
$$;

CREATE OR REPLACE FUNCTION public.get_teammate_profiles(ids UUID[])
RETURNS TABLE (id UUID, name TEXT, email TEXT, photo_url TEXT, role TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.name, p.email, p.photo_url, left(p.settings->>'role', 60)
  FROM public.profiles p
  WHERE p.id = ANY (ids[1:500]) AND public.shares_team_with(p.id)
$$;

CREATE OR REPLACE FUNCTION public.get_my_teams()
RETURNS TABLE (id UUID, name TEXT, join_code TEXT, created_by UUID,
               created_at TIMESTAMPTZ, role TEXT, joined_at TIMESTAMPTZ)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT t.id, t.name,
         CASE WHEN m.role = 'owner' THEN t.join_code ELSE NULL END,
         t.created_by, t.created_at, m.role, m.created_at
  FROM public.team_members m
  JOIN public.teams t ON t.id = m.team_id
  WHERE m.user_id = auth.uid()
  ORDER BY m.created_at ASC, t.id ASC
$$;

REVOKE ALL ON FUNCTION public.get_my_profile() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_teammate_profiles(UUID[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_my_teams() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_profile() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_teammate_profiles(UUID[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_teams() TO authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- 11g. Column privileges: the actual fix for co-member over-read.
-- RLS decides WHICH rows; these decide WHICH columns. settings and
-- categories are only reachable via get_my_profile() (own row);
-- teams.join_code only via owner-scoped RPCs.
REVOKE ALL ON TABLE profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, name, email, photo_url, created_at, updated_at)
  ON profiles TO authenticated;
GRANT INSERT (id, name, email, photo_url, settings, categories)
  ON profiles TO authenticated;
GRANT UPDATE (name, email, photo_url, settings, categories)
  ON profiles TO authenticated;

REVOKE ALL ON TABLE activities FROM PUBLIC, anon, authenticated;
GRANT SELECT ON activities TO authenticated;
-- No INSERT/UPDATE on id/created_at/updated_at/user_id: timestamps and
-- ownership cannot be forged by the client.
GRANT INSERT (user_id, name, category, duration, notes, date, slot, is_break, work_start)
  ON activities TO authenticated;
GRANT UPDATE (name, category, duration, notes, date, slot, is_break, work_start)
  ON activities TO authenticated;
GRANT DELETE ON activities TO authenticated;

REVOKE ALL ON TABLE teams FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, name, created_by, created_at) ON teams TO authenticated;

REVOKE ALL ON TABLE team_members FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON team_members TO authenticated;

-- Direct team writes are gone: create/rename-by-owner/join/leave all go
-- through RPCs (a direct UPDATE could previously set a weak join_code).
DROP POLICY IF EXISTS "Users can create teams" ON teams;
DROP POLICY IF EXISTS "Owners can update their teams" ON teams;
DROP POLICY IF EXISTS "Owners can delete their teams" ON teams;

-- Leaving must go through leave_team() so owner promotion happens;
-- direct DELETE is now owner-removes-member only.
DROP POLICY IF EXISTS "Users can leave or owners remove members" ON team_members;
DROP POLICY IF EXISTS "Owners can remove members" ON team_members;
CREATE POLICY "Owners can remove members" ON team_members
  FOR DELETE TO authenticated
  USING (user_id <> auth.uid() AND public.is_team_owner(team_id));

-- Own-row policies explicitly authenticated-only (were PUBLIC; anon
-- has no grants now, this is defence in depth).
DROP POLICY IF EXISTS "Users can view own profile" ON profiles;
CREATE POLICY "Users can view own profile" ON profiles
  FOR SELECT TO authenticated USING (auth.uid() = id);
DROP POLICY IF EXISTS "Users can update own profile" ON profiles;
CREATE POLICY "Users can update own profile" ON profiles
  FOR UPDATE TO authenticated
  USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
DROP POLICY IF EXISTS "Users can insert own profile" ON profiles;
CREATE POLICY "Users can insert own profile" ON profiles
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);
DROP POLICY IF EXISTS "Users can view own activities" ON activities;
CREATE POLICY "Users can view own activities" ON activities
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can insert own activities" ON activities;
CREATE POLICY "Users can insert own activities" ON activities
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can update own activities" ON activities;
CREATE POLICY "Users can update own activities" ON activities
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can delete own activities" ON activities;
CREATE POLICY "Users can delete own activities" ON activities
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- 11h. Profile email cannot be spoofed: it must match auth.users.
-- (auth.uid() IS NULL = service-role/dashboard, allowed.)
CREATE OR REPLACE FUNCTION public.protect_profile_email()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL
     AND NEW.email IS DISTINCT FROM (SELECT email FROM auth.users WHERE id = NEW.id) THEN
    RAISE EXCEPTION 'Profile email must match your account email'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.protect_profile_email() FROM PUBLIC;
DROP TRIGGER IF EXISTS profiles_protect_email ON profiles;
CREATE TRIGGER profiles_protect_email
  BEFORE INSERT OR UPDATE OF email ON profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_email();

-- 11i. Avatar bucket: size/type limits; stop anonymous listing.
-- Public-bucket file URLs keep working without a SELECT policy; the
-- old public SELECT policy also allowed listing every object.
UPDATE storage.buckets
SET file_size_limit = 2097152,
    allowed_mime_types = ARRAY['image/png']
WHERE id = 'Avatar';
DROP POLICY IF EXISTS "Avatar photos are publicly readable" ON storage.objects;
DROP POLICY IF EXISTS "Users read own avatar" ON storage.objects;
CREATE POLICY "Users read own avatar" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'Avatar' AND name = auth.uid()::text || '.png');

-- 11j. Realtime: ensure activities is in the publication the client
-- subscribes to (RLS still filters events per user). Idempotent.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public' AND tablename = 'activities') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.activities;
  END IF;
END $$;
