/*
# Auto-create profile on signup and seed default categories/segments

1. Functions
- `handle_new_user()`: SECURITY DEFINER trigger on auth.users insert — creates the matching
  `profiles` row (name from metadata or email prefix, email copied). The FIRST ever profile
  becomes 'admin'; everyone else starts as 'operator'. This prevents free administrative
  account creation while letting the first administrator bootstrap the system.

2. Seeds
- Default service categories: Instalação, Manutenção, Infraestrutura, Outros.
- Default work segments: Infraestrutura, Instalação, Configuração, Cabeamento, Equipamentos, Testes.
- Idempotent: only inserted when the table is empty (no ids hardcoded).

3. Security
- handle_new_user is SECURITY DEFINER owned by postgres, revoked from PUBLIC/anon.
  Insert into profiles is allowed by definition (no RLS enforcement for the owner in definer context);
  the INSERT policy on profiles for auth.uid()=id already covers normal paths.
*/

CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS trigger
SECURITY DEFINER
LANGUAGE plpgsql
AS $$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM profiles;
  INSERT INTO profiles (id, name, email, role, active)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    NEW.email,
    CASE WHEN v_count = 0 THEN 'admin' ELSE 'operator' END,
    true
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION handle_new_user();

REVOKE EXECUTE ON FUNCTION handle_new_user() FROM PUBLIC, anon;

INSERT INTO categories (name, description)
SELECT 'Instalação', 'Serviços de instalação'
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Instalação');
INSERT INTO categories (name, description)
SELECT 'Manutenção', 'Serviços de manutenção'
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Manutenção');
INSERT INTO categories (name, description)
SELECT 'Infraestrutura', 'Serviços de infraestrutura'
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Infraestrutura');
INSERT INTO categories (name, description)
SELECT 'Outros', 'Outros serviços'
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Outros');

INSERT INTO segments (name, description)
SELECT 'Infraestrutura', 'Trabalhos de infraestrutura'
WHERE NOT EXISTS (SELECT 1 FROM segments WHERE name = 'Infraestrutura');
INSERT INTO segments (name, description)
SELECT 'Instalação', 'Trabalhos de instalação'
WHERE NOT EXISTS (SELECT 1 FROM segments WHERE name = 'Instalação');
INSERT INTO segments (name, description)
SELECT 'Configuração', 'Trabalhos de configuração'
WHERE NOT EXISTS (SELECT 1 FROM segments WHERE name = 'Configuração');
INSERT INTO segments (name, description)
SELECT 'Cabeamento', 'Trabalhos de cabeamento'
WHERE NOT EXISTS (SELECT 1 FROM segments WHERE name = 'Cabeamento');
INSERT INTO segments (name, description)
SELECT 'Equipamentos', 'Trabalhos com equipamentos'
WHERE NOT EXISTS (SELECT 1 FROM segments WHERE name = 'Equipamentos');
INSERT INTO segments (name, description)
SELECT 'Testes', 'Trabalhos de testes'
WHERE NOT EXISTS (SELECT 1 FROM segments WHERE name = 'Testes');