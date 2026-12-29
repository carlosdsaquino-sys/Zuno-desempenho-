import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/types';

export const AVATAR_BUCKET = 'avatars';
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const AVATAR_SIGN_TTL_SECONDS = 24 * 60 * 60; // acompanha a sessão diária
const AVATAR_CACHE_TTL_MS = 60 * 60 * 1000;

const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

function extensionOf(filename: string): string | null {
  const match = /\.([^.]+)$/.exec(filename.trim().toLowerCase());
  return match ? match[1] : null;
}

function hasValidImageSignature(bytes: Uint8Array, mime: string): boolean {
  if (mime === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mime === 'image/png') {
    return (
      bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
      bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
    );
  }
  if (mime === 'image/webp') {
    return (
      bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
    );
  }
  return false;
}

/** Valida tipo, extensão, assinatura binária e tamanho antes de qualquer envio. */
export async function validateAvatarFile(file: File): Promise<string | null> {
  if (file.size <= 0) return 'A imagem selecionada está vazia.';
  if (file.size > MAX_AVATAR_BYTES) return 'A imagem deve ter no máximo 2 MB.';

  const ext = extensionOf(file.name);
  if (!ext || MIME_BY_EXT[ext] !== file.type) {
    return 'Formato não permitido. Selecione uma imagem JPG, PNG ou WEBP.';
  }

  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (!hasValidImageSignature(header, file.type)) {
    return 'O conteúdo do arquivo não corresponde a uma imagem JPG, PNG ou WEBP válida.';
  }
  return null;
}

export function avatarErrorMessage(error: unknown): string {
  const raw = (error instanceof Error ? error.message : String(error ?? '')).toLowerCase();
  if (
    raw.includes('bucket not found') ||
    raw.includes('bucket does not exist') ||
    raw.includes('could not find bucket') ||
    raw.includes('avatar_url')
  ) {
    return 'O armazenamento de avatares ainda não está configurado no Supabase. Aplique a migration preparada no projeto de teste antes de enviar imagens.';
  }
  if (raw.includes('row-level security') || raw.includes('not authorized') || raw.includes('unauthorized') || raw.includes('403')) {
    return 'Você não tem permissão para alterar esta imagem.';
  }
  if (raw.includes('exceed') || raw.includes('size limit') || raw.includes('2097152') || raw.includes('larger than')) {
    return 'A imagem deve ter no máximo 2 MB.';
  }
  if (raw.includes('mimetype') || raw.includes('content-type') || raw.includes('invalid format') || raw.includes('file type')) {
    return 'Formato não permitido. Envie uma imagem JPG, PNG ou WEBP.';
  }
  if (raw.includes('jwt') || raw.includes('expired') || raw.includes('session')) {
    return 'Sua sessão expirou. Entre novamente para alterar a foto.';
  }
  if (raw.includes('network') || raw.includes('fetch')) {
    return 'Não foi possível conectar ao Supabase. Verifique sua conexão.';
  }
  return error instanceof Error && error.message ? error.message : 'Não foi possível concluir a operação. Tente novamente.';
}

async function requireAuthenticatedUser(expectedUserId: string): Promise<void> {
  // getUser() revalida o token no servidor; não confiar apenas no estado local.
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    throw new Error('Sua sessão expirou. Entre novamente para alterar a foto.');
  }
  if (data.user.id !== expectedUserId) {
    throw new Error('Você só pode alterar a própria foto de perfil.');
  }
}

async function uploadOwnFile(file: File, expectedUserId: string): Promise<string> {
  await requireAuthenticatedUser(expectedUserId);
  const validationError = await validateAvatarFile(file);
  if (validationError) throw new Error(validationError);

  const ext = extensionOf(file.name)!;
  const path = `${expectedUserId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from(AVATAR_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false, cacheControl: '3600' });
  if (error) throw error;
  return path;
}

async function updateProfileAvatar(userId: string, path: string | null): Promise<void> {
  // RLS + column-level grant restringem a atualização à própria linha e à coluna avatar_url.
  const { error } = await supabase
    .from('profiles')
    .update({ avatar_url: path })
    .eq('id', userId)
    .select('id')
    .single();
  if (error) throw error;
}

async function removeObjectBestEffort(path: string): Promise<void> {
  try {
    await supabase.storage.from(AVATAR_BUCKET).remove([path]);
  } catch {
    // A referência no perfil já foi atualizada; não bloquear o fluxo do usuário.
  }
}

export function invalidateAvatarUrl(path: string | null | undefined): void {
  if (path) signedUrlCache.delete(path);
}

export function getCachedAvatarUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  const cached = signedUrlCache.get(path);
  if (!cached) return null;
  if (cached.expiresAt <= Date.now()) {
    signedUrlCache.delete(path);
    return null;
  }
  return cached.url;
}

/** Bucket privado: gera URL assinada para exibição sem expor a imagem publicamente. */
export async function resolveAvatarUrl(path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  const cached = getCachedAvatarUrl(path);
  if (cached) return cached;
  const { data, error } = await supabase.storage
    .from(AVATAR_BUCKET)
    .createSignedUrl(path, AVATAR_SIGN_TTL_SECONDS);
  if (error || !data?.signedUrl) return null;
  signedUrlCache.set(path, { url: data.signedUrl, expiresAt: Date.now() + AVATAR_CACHE_TTL_MS });
  return data.signedUrl;
}

/** Upload + referência no perfil + limpeza da foto anterior (evita arquivos órfãos). */
export async function saveOwnAvatar(file: File, profile: Profile): Promise<string> {
  const previousPath = profile.avatar_url;
  const newPath = await uploadOwnFile(file, profile.id);
  try {
    await updateProfileAvatar(profile.id, newPath);
  } catch (error) {
    await removeObjectBestEffort(newPath);
    throw error;
  }
  invalidateAvatarUrl(newPath);
  invalidateAvatarUrl(previousPath);
  if (previousPath && previousPath !== newPath) {
    await removeObjectBestEffort(previousPath);
  }
  return newPath;
}

/** Limpa a referência no perfil e remove o objeto do Storage do próprio usuário. */
export async function removeOwnAvatar(profile: Profile): Promise<void> {
  const previousPath = profile.avatar_url;
  if (!previousPath) return;
  await requireAuthenticatedUser(profile.id);
  await updateProfileAvatar(profile.id, null);
  invalidateAvatarUrl(previousPath);
  await removeObjectBestEffort(previousPath);
}
