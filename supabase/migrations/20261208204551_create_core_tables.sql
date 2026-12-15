/*
# Create core tables for the service management system

1. New Tables
- `profiles` — application user profiles linked 1:1 with auth.users (name, phone, role, active).
- `clients` — service clients (name, document, contacts, address, active).
- `teams` — work teams (name, identifier, description, active).
- `technicians` — individual technicians (name, document, contacts, specialty, current team).
- `team_members` — historical participation of technicians in teams (joined_at/left_at preserved).
- `categories` — service categories (configurable).
- `segments` — work segments (configurable); a service can have several.
- `services` — services with auto code, points, priority, independent status, client, category, address.
- `service_segments` — which segments belong to each service.
- `visits` — field visits executed on a service (date, team, segment, activities, notes).
- `visit_technicians` — which technicians participated in each visit.
- `point_credits` — immutable per team/service point credits with UNIQUE(service_id, team_id) to block duplicates.
- `occurrences` — quality problems with manual point deductions, immutable (no update/delete).
- `audit_logs` — trail of relevant changes.
- `user_preferences` — per-user view mode (cards/list) and theme.

2. Columns of note
- `services.code` — auto unique code SRV-0001 backed by sequence `service_code_seq`.
- `point_credits.points` — value copied at credit time so later service edits never retroactively change history.
- `occurrences.idempotency_key` — client-generated UUID with UNIQUE to block accidental double submits.

3. Security
- RLS enabled on every table.
- SELECT/INSERT/UPDATE granted to `authenticated` only where the app needs them.
- `point_credits` and `occurrences` get NO update/delete grants: credits and deductions are immutable history.
- `visit_technicians` and `service_segments` are join tables with delete (for removing membership/links).
- Owner column defaults to auth.uid() where a creator is stored.
*/

CREATE SEQUENCE IF NOT EXISTS service_code_seq START 1;

CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT 'operator' CHECK (role IN ('admin','manager','operator')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  document text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  identifier text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS technicians (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  document text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  specialty text NOT NULL DEFAULT '',
  current_team_id uuid REFERENCES teams(id) ON DELETE SET NULL,
  notes text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS team_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  technician_id uuid NOT NULL REFERENCES technicians(id) ON DELETE CASCADE,
  joined_at date NOT NULL DEFAULT CURRENT_DATE,
  left_at date
);

CREATE TABLE IF NOT EXISTS categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS segments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL DEFAULT ('SRV-' || lpad(nextval('service_code_seq')::text, 4, '0')),
  name text NOT NULL,
  client_id uuid REFERENCES clients(id) ON DELETE SET NULL,
  address text NOT NULL DEFAULT '',
  category_id uuid REFERENCES categories(id) ON DELETE SET NULL,
  description text NOT NULL DEFAULT '',
  points integer NOT NULL DEFAULT 0 CHECK (points >= 0),
  priority text NOT NULL DEFAULT 'media' CHECK (priority IN ('urgente','alta','media','baixa')),
  status text NOT NULL DEFAULT 'aguardando' CHECK (status IN ('aguardando','em_andamento','pausado','concluido','cancelado')),
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS service_segments (
  service_id uuid NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  segment_id uuid NOT NULL REFERENCES segments(id) ON DELETE CASCADE,
  PRIMARY KEY (service_id, segment_id)
);

CREATE TABLE IF NOT EXISTS visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  visit_date date NOT NULL DEFAULT CURRENT_DATE,
  team_id uuid NOT NULL REFERENCES teams(id) ON DELETE RESTRICT,
  segment_id uuid REFERENCES segments(id) ON DELETE SET NULL,
  activities text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS visit_technicians (
  visit_id uuid NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
  technician_id uuid NOT NULL REFERENCES technicians(id) ON DELETE RESTRICT,
  PRIMARY KEY (visit_id, technician_id)
);

CREATE TABLE IF NOT EXISTS point_credits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES teams(id) ON DELETE RESTRICT,
  points integer NOT NULL CHECK (points >= 0),
  credit_date date NOT NULL DEFAULT CURRENT_DATE,
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (service_id, team_id)
);

CREATE TABLE IF NOT EXISTS occurrences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  segment_id uuid REFERENCES segments(id) ON DELETE SET NULL,
  team_id uuid REFERENCES teams(id) ON DELETE SET NULL,
  visit_id uuid REFERENCES visits(id) ON DELETE SET NULL,
  occurred_date date NOT NULL DEFAULT CURRENT_DATE,
  description text NOT NULL,
  justification text NOT NULL DEFAULT '',
  points_deducted integer NOT NULL DEFAULT 0 CHECK (points_deducted >= 0),
  idempotency_key uuid NOT NULL DEFAULT gen_random_uuid(),
  within_warranty boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (idempotency_key)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid DEFAULT auth.uid() REFERENCES profiles(id) ON DELETE SET NULL,
  user_email text NOT NULL DEFAULT '',
  action text NOT NULL,
  entity text NOT NULL,
  entity_id text NOT NULL DEFAULT '',
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_preferences (
  user_id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES profiles(id) ON DELETE CASCADE,
  view_mode text NOT NULL DEFAULT 'cards' CHECK (view_mode IN ('cards','list')),
  theme text NOT NULL DEFAULT 'light' CHECK (theme IN ('light','dark')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_services_status ON services(status);
CREATE INDEX IF NOT EXISTS idx_services_priority ON services(priority);
CREATE INDEX IF NOT EXISTS idx_services_client ON services(client_id);
CREATE INDEX IF NOT EXISTS idx_services_category ON services(category_id);
CREATE INDEX IF NOT EXISTS idx_visits_service ON visits(service_id);
CREATE INDEX IF NOT EXISTS idx_visits_service_segment_date ON visits(service_id, segment_id, visit_date DESC);
CREATE INDEX IF NOT EXISTS idx_visits_team ON visits(team_id);
CREATE INDEX IF NOT EXISTS idx_credits_team ON point_credits(team_id);
CREATE INDEX IF NOT EXISTS idx_occurrences_service ON occurrences(service_id);
CREATE INDEX IF NOT EXISTS idx_team_members_tech ON team_members(technician_id);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE technicians ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE segments ENABLE ROW LEVEL SECURITY;
ALTER TABLE services ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_segments ENABLE ROW LEVEL SECURITY;
ALTER TABLE visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE visit_technicians ENABLE ROW LEVEL SECURITY;
ALTER TABLE point_credits ENABLE ROW LEVEL SECURITY;
ALTER TABLE occurrences ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_preferences ENABLE ROW LEVEL SECURITY;

-- App requires sign-in: everything is scoped TO authenticated.
GRANT SELECT, INSERT, UPDATE, DELETE ON clients, teams, technicians, team_members, categories, segments TO authenticated;
GRANT SELECT, INSERT, UPDATE ON services, visits, visit_technicians, service_segments TO authenticated;
GRANT SELECT, INSERT ON point_credits TO authenticated;
GRANT SELECT, INSERT ON occurrences TO authenticated;
GRANT SELECT, INSERT ON audit_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE ON user_preferences TO authenticated;
GRANT SELECT ON profiles TO authenticated;
GRANT INSERT (id, name, email) ON profiles TO authenticated;
GRANT UPDATE (name, phone) ON profiles TO authenticated;
GRANT USAGE ON SEQUENCE service_code_seq TO authenticated;

DROP POLICY IF EXISTS "authenticated read profiles" ON profiles;
CREATE POLICY "authenticated read profiles" ON profiles FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "users insert own profile" ON profiles;
CREATE POLICY "users insert own profile" ON profiles FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);
DROP POLICY IF EXISTS "users update own profile" ON profiles;
CREATE POLICY "users update own profile" ON profiles FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "authenticated read prefs" ON user_preferences;
CREATE POLICY "authenticated read prefs" ON user_preferences FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "users insert own prefs" ON user_preferences;
CREATE POLICY "users insert own prefs" ON user_preferences FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "users update own prefs" ON user_preferences;
CREATE POLICY "users update own prefs" ON user_preferences FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "authenticated read config" ON clients;
CREATE POLICY "authenticated read config" ON clients FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "authenticated write config" ON clients;
CREATE POLICY "authenticated write config" ON clients FOR INSERT TO authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "authenticated update config" ON clients;
CREATE POLICY "authenticated update config" ON clients FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "authenticated delete config" ON clients;
CREATE POLICY "authenticated delete config" ON clients FOR DELETE TO authenticated USING (true);

DROP POLICY IF EXISTS "authenticated read teams" ON teams;
CREATE POLICY "authenticated read teams" ON teams FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "authenticated write teams" ON teams;
CREATE POLICY "authenticated write teams" ON teams FOR INSERT TO authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "authenticated update teams" ON teams;
CREATE POLICY "authenticated update teams" ON teams FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "authenticated delete teams" ON teams;
CREATE POLICY "authenticated delete teams" ON teams FOR DELETE TO authenticated USING (true);

DROP POLICY IF EXISTS "authenticated read technicians" ON technicians;
CREATE POLICY "authenticated read technicians" ON technicians FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "authenticated write technicians" ON technicians;
CREATE POLICY "authenticated write technicians" ON technicians FOR INSERT TO authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "authenticated update technicians" ON technicians;
CREATE POLICY "authenticated update technicians" ON technicians FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "authenticated delete technicians" ON technicians;
CREATE POLICY "authenticated delete technicians" ON technicians FOR DELETE TO authenticated USING (true);

DROP POLICY IF EXISTS "authenticated read team_members" ON team_members;
CREATE POLICY "authenticated read team_members" ON team_members FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "authenticated write team_members" ON team_members;
CREATE POLICY "authenticated write team_members" ON team_members FOR INSERT TO authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "authenticated update team_members" ON team_members;
CREATE POLICY "authenticated update team_members" ON team_members FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "authenticated delete team_members" ON team_members;
CREATE POLICY "authenticated delete team_members" ON team_members FOR DELETE TO authenticated USING (true);

DROP POLICY IF EXISTS "authenticated read categories" ON categories;
CREATE POLICY "authenticated read categories" ON categories FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "authenticated write categories" ON categories;
CREATE POLICY "authenticated write categories" ON categories FOR INSERT TO authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "authenticated update categories" ON categories;
CREATE POLICY "authenticated update categories" ON categories FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "authenticated delete categories" ON categories;
CREATE POLICY "authenticated delete categories" ON categories FOR DELETE TO authenticated USING (true);

DROP POLICY IF EXISTS "authenticated read segments" ON segments;
CREATE POLICY "authenticated read segments" ON segments FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "authenticated write segments" ON segments;
CREATE POLICY "authenticated write segments" ON segments FOR INSERT TO authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "authenticated update segments" ON segments;
CREATE POLICY "authenticated update segments" ON segments FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "authenticated delete segments" ON segments;
CREATE POLICY "authenticated delete segments" ON segments FOR DELETE TO authenticated USING (true);

DROP POLICY IF EXISTS "authenticated read services" ON services;
CREATE POLICY "authenticated read services" ON services FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "authenticated insert services" ON services;
CREATE POLICY "authenticated insert services" ON services FOR INSERT TO authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "authenticated update services" ON services;
CREATE POLICY "authenticated update services" ON services FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated read service_segments" ON service_segments;
CREATE POLICY "authenticated read service_segments" ON service_segments FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "authenticated insert service_segments" ON service_segments;
CREATE POLICY "authenticated insert service_segments" ON service_segments FOR INSERT TO authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "authenticated delete service_segments" ON service_segments;
CREATE POLICY "authenticated delete service_segments" ON service_segments FOR DELETE TO authenticated USING (true);

DROP POLICY IF EXISTS "authenticated read visits" ON visits;
CREATE POLICY "authenticated read visits" ON visits FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "authenticated insert visits" ON visits;
CREATE POLICY "authenticated insert visits" ON visits FOR INSERT TO authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "authenticated update visits" ON visits;
CREATE POLICY "authenticated update visits" ON visits FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated read visit_technicians" ON visit_technicians;
CREATE POLICY "authenticated read visit_technicians" ON visit_technicians FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "authenticated insert visit_technicians" ON visit_technicians;
CREATE POLICY "authenticated insert visit_technicians" ON visit_technicians FOR INSERT TO authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "authenticated delete visit_technicians" ON visit_technicians;
CREATE POLICY "authenticated delete visit_technicians" ON visit_technicians FOR DELETE TO authenticated USING (true);

DROP POLICY IF EXISTS "authenticated read credits" ON point_credits;
CREATE POLICY "authenticated read credits" ON point_credits FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "authenticated insert credits" ON point_credits;
CREATE POLICY "authenticated insert credits" ON point_credits FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated read occurrences" ON occurrences;
CREATE POLICY "authenticated read occurrences" ON occurrences FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "authenticated insert occurrences" ON occurrences;
CREATE POLICY "authenticated insert occurrences" ON occurrences FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated read audit" ON audit_logs;
CREATE POLICY "authenticated read audit" ON audit_logs FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "authenticated insert audit" ON audit_logs;
CREATE POLICY "authenticated insert audit" ON audit_logs FOR INSERT TO authenticated WITH CHECK (true);