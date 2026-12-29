/*
 * PREPARED ONLY — NOT APPLIED TO THE REMOTE SUPABASE PROJECT.
 *
 * Enables profile photos in "Configurações > Meu Perfil":
 * - adds public.profiles.avatar_url (stores the Storage object path, never Base64);
 * - creates a PRIVATE "avatars" bucket (2 MB, JPG/PNG/WEBP only);
 * - Storage RLS: any authenticated user may read avatars (so signed URLs can be
 *   generated for display to other users); insert/update/delete are restricted
 *   to the caller's own folder (<auth.uid()>/...);
 * - a BEFORE INSERT/UPDATE trigger on storage.objects validates folder ownership,
 *   path depth, file extension, MIME type and size even if the client is bypassed;
 * - extends the column-level UPDATE grant on public.profiles to include avatar_url.
 *
 * No service-role key or Edge Function is required: users sign their own avatar
 * URLs with the anon/authenticated client using the SELECT policy below.
 */

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS avatar_url text;

-- Preserve the existing column-level authorization model (name, phone, avatar_url only).
REVOKE UPDATE ON TABLE public.profiles FROM authenticated;
GRANT UPDATE (name, phone, avatar_url) ON TABLE public.profiles TO authenticated;

-- Private bucket: images are not reachable via a public URL.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  false,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = 2097152,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']::text[];

-- Authenticated users can resolve avatars (signed URLs) for display in the app,
-- without exposing images publicly on the internet.
DROP POLICY IF EXISTS "authenticated read avatars" ON storage.objects;
CREATE POLICY "authenticated read avatars"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "users upload own avatar" ON storage.objects;
CREATE POLICY "users upload own avatar"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "users update own avatar" ON storage.objects;
CREATE POLICY "users update own avatar"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "users delete own avatar" ON storage.objects;
CREATE POLICY "users delete own avatar"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Server-side validation so restrictions do not rely only on the frontend.
CREATE OR REPLACE FUNCTION public.validate_avatar_object()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_parts text[];
  v_ext text;
  v_mime text;
  v_size_text text;
BEGIN
  IF NEW.bucket_id <> 'avatars' THEN
    RETURN NEW;
  END IF;

  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação necessária para enviar avatares';
  END IF;

  v_parts := storage.foldername(NEW.name);
  IF array_length(v_parts, 1) IS DISTINCT FROM 1
     OR v_parts[1] IS DISTINCT FROM auth.uid()::text THEN
    RAISE EXCEPTION 'Cada usuário só pode gravar em sua própria pasta de avatares';
  END IF;

  v_ext := lower(substring(storage.filename(NEW.name) FROM '\.([^.]+)$'));
  v_mime := NEW.metadata ->> 'mimetype';
  IF NOT (
    (v_ext IN ('jpg', 'jpeg') AND v_mime = 'image/jpeg')
    OR (v_ext = 'png' AND v_mime = 'image/png')
    OR (v_ext = 'webp' AND v_mime = 'image/webp')
  ) THEN
    RAISE EXCEPTION 'Formato de imagem não permitido';
  END IF;

  v_size_text := NEW.metadata ->> 'size';
  IF v_size_text IS NULL
     OR v_size_text !~ '^[0-9]+$'
     OR v_size_text::bigint > 2097152
     OR v_size_text::bigint <= 0 THEN
    RAISE EXCEPTION 'Imagem deve ter no máximo 2 MB';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_avatar_object() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS validate_avatar_object ON storage.objects;
CREATE TRIGGER validate_avatar_object
BEFORE INSERT OR UPDATE ON storage.objects
FOR EACH ROW
WHEN (NEW.bucket_id = 'avatars')
EXECUTE FUNCTION public.validate_avatar_object();
