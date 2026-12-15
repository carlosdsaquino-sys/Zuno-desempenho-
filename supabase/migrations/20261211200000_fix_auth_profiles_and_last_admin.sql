/*
SIGEP authentication hardening.

Fix `handle_new_user()` (used by Supabase Auth on auth.users INSERT):
- explicitly target public.profiles;
- safe search_path for SECURITY DEFINER;
- non-null profile fields;
- deterministic first-admin bootstrap;
- schema-qualified auth trigger.

Add a database-side last-active-admin guard. Administrative user creation remains in
supabase/functions/create-user using SUPABASE_SERVICE_ROLE_KEY only on the server.
RLS remains enabled; no public policies or service-role credentials are added.
*/

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_count integer;
  v_metadata jsonb;
  v_email text;
  v_name text;
BEGIN
  -- Serialize only first-admin bootstrap; normal account creation does not block on this lock.
  PERFORM pg_advisory_xact_lock(731904215);
  SELECT count(*) INTO v_count FROM public.profiles;

  v_metadata := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  v_email := COALESCE(NEW.email, v_metadata->>'email', '');
  v_name := COALESCE(
    NULLIF(v_metadata->>'name', ''),
    NULLIF(split_part(v_email, '@', 1), ''),
    'Usuário'
  );

  INSERT INTO public.profiles (id, name, email, role, active)
  VALUES (
    NEW.id,
    v_name,
    v_email,
    CASE WHEN v_count = 0 THEN 'admin' ELSE 'operator' END,
    true
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    -- Preserve Supabase's auth.users insertion error, but retain the real cause in Postgres logs.
    RAISE LOG 'SIGEP handle_new_user failed for auth user %: % (%)', NEW.id, SQLERRM, SQLSTATE;
    RAISE;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
-- Supabase Auth uses supabase_auth_admin. Trigger execution itself relies on the
-- function owner, but explicit trigger-function access keeps restricted installs working.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_auth_admin') THEN
    GRANT EXECUTE ON FUNCTION public.handle_new_user() TO supabase_auth_admin;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.protect_last_active_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Serialize admin changes to avoid two concurrent operations removing both admins.
  PERFORM pg_advisory_xact_lock(731904216);

  IF TG_OP = 'DELETE' THEN
    IF OLD.role = 'admin' AND OLD.active IS TRUE THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id <> OLD.id AND role = 'admin' AND active IS TRUE
      ) THEN
        RAISE EXCEPTION 'Cannot remove the last active administrator';
      END IF;
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.role = 'admin'
       AND OLD.active IS TRUE
       AND (NEW.role <> 'admin' OR NEW.active IS NOT TRUE) THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id <> OLD.id AND role = 'admin' AND active IS TRUE
      ) THEN
        RAISE EXCEPTION 'Cannot remove or deactivate the last active administrator';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_last_active_admin() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS protect_last_active_admin ON public.profiles;
CREATE TRIGGER protect_last_active_admin
BEFORE UPDATE OR DELETE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.protect_last_active_admin();

-- Keep profile identity, e-mail and authorization fields protected from client writes.
-- Role/active changes are performed by the server-only create-user Edge Function.
REVOKE UPDATE ON TABLE public.profiles FROM authenticated;
GRANT UPDATE (name, phone) ON TABLE public.profiles TO authenticated;

-- Admin access policy is additive; ordinary users can only update their own name/phone.
DROP POLICY IF EXISTS "admins update profiles" ON public.profiles;
CREATE POLICY "admins update profiles"
ON public.profiles FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.profiles AS admin
    WHERE admin.id = auth.uid() AND admin.role = 'admin' AND admin.active IS TRUE
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.profiles AS admin
    WHERE admin.id = auth.uid() AND admin.role = 'admin' AND admin.active IS TRUE
  )
);

COMMENT ON FUNCTION public.handle_new_user() IS 'Creates the matching SIGEP profile for each Supabase Auth user; first profile becomes admin.';
COMMENT ON FUNCTION public.protect_last_active_admin() IS 'Prevents removing, demoting, deactivating or deleting the last active administrator.';
