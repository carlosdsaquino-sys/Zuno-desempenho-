import { memo, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle, CheckCircle2, ImagePlus, Info, Loader2, Mail,
  ShieldCheck, Trash2, Upload, UserRound,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { Avatar } from '@/components/Avatar';
import { Badge, ConfirmDialog, Field, TextInput } from '@/components/ui';
import { FormDraftStatus } from '@/components/FormDraftStatus';
import { ROLE_LABELS } from '@/lib/types';
import {
  avatarErrorMessage, removeOwnAvatar, saveOwnAvatar, validateAvatarFile,
} from '@/lib/avatarStorage';
import { confirmDiscardChanges, useFormDraft } from '@/lib/useFormDraft';
import { playErrorSound } from '@/lib/sound';
import { cn } from '@/lib/utils';
import { SettingsSectionHeader } from './SectionHeader';

interface ProfileForm {
  name: string;
  phone: string;
}

type FeedbackKind = 'error' | 'success' | 'info';

function StatusMessage({ kind, children }: { kind: FeedbackKind; children: string }) {
  const Icon = kind === 'error' ? AlertCircle : kind === 'success' ? CheckCircle2 : Info;
  return (
    <p
      role={kind === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-sm leading-relaxed animate-fade-in',
        kind === 'error' && 'border-red-200 bg-red-50 text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300',
        kind === 'success' && 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300',
        kind === 'info' && 'border-brand-200 bg-brand-50 text-brand-700 dark:border-brand-500/25 dark:bg-brand-500/10 dark:text-brand-200'
      )}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ProfileSection = memo(function ProfileSection() {
  const { profile, refreshProfile, notify, demoMode } = useApp();
  const initial: ProfileForm = { name: profile?.name ?? '', phone: profile?.phone ?? '' };
  const [form, setForm, draft] = useFormDraft<ProfileForm>('settings:profileForm', initial);
  const { setBaseline, recovered } = draft;
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: FeedbackKind; text: string } | null>(null);
  const lastProfileRef = useRef<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoFeedback, setPhotoFeedback] = useState<{ kind: FeedbackKind; text: string } | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  // Feedback inline: o som de erro acompanha a confirmação da falha (sem duplicar o toast).
  useEffect(() => {
    if (feedback?.kind === 'error' || photoFeedback?.kind === 'error') playErrorSound();
  }, [feedback, photoFeedback]);

  // Sync baseline when the authenticated profile loads or is refreshed, preserving drafts.
  useEffect(() => {
    if (!profile) return;
    const stamp = `${profile.id}:${profile.name}:${profile.phone}`;
    if (lastProfileRef.current === stamp) return;
    lastProfileRef.current = stamp;
    const loaded = { name: profile.name ?? '', phone: profile.phone ?? '' };
    setBaseline(loaded);
    if (!recovered) setForm(loaded);
  }, [profile, recovered, setBaseline, setForm]);

  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    setFeedback(null);
    if (!profile) { setFeedback({ kind: 'error', text: 'Carregue sua conta antes de salvar.' }); return; }
    const name = form.name.trim();
    const phone = form.phone.trim();
    if (!name) { setFeedback({ kind: 'error', text: 'Informe seu nome completo.' }); return; }
    if (demoMode) {
      setFeedback({ kind: 'info', text: 'A atualização de perfil requer autenticação real no Supabase.' });
      return;
    }

    setSaving(true);
    try {
      // RLS restricts column-level UPDATE on profiles to (name, phone, avatar_url) for the own row.
      const { error } = await supabase
        .from('profiles')
        .update({ name, phone })
        .eq('id', profile.id)
        .select('id')
        .single();
      if (error) {
        setFeedback({ kind: 'error', text: 'Não foi possível salvar seus dados. Tente novamente.' });
        return;
      }
      const next = { name, phone };
      draft.discardDraft(next);
      await refreshProfile();
      setFeedback({ kind: 'success', text: 'Dados do perfil atualizados com sucesso.' });
      notify('success', 'Perfil atualizado.');
    } catch {
      setFeedback({ kind: 'error', text: 'Não foi possível conectar ao Supabase. Verifique sua conexão.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = async () => {
    setFeedback(null);
    if (!(await confirmDiscardChanges(draft.isDirty))) return;
    draft.discardDraft({ name: profile?.name ?? '', phone: profile?.phone ?? '' });
  };

  const cancelPhotoSelection = () => {
    setSelectedFile(null);
    setPreviewUrl(null);
    setPhotoFeedback(null);
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setPhotoFeedback(null);
    const error = await validateAvatarFile(file);
    if (error) {
      setSelectedFile(null);
      setPreviewUrl(null);
      setPhotoFeedback({ kind: 'error', text: error });
      return;
    }
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleSavePhoto = async () => {
    if (!profile || !selectedFile || demoMode) return;
    setUploadingPhoto(true);
    setPhotoFeedback(null);
    try {
      await saveOwnAvatar(selectedFile, profile);
      setSelectedFile(null);
      setPreviewUrl(null);
      await refreshProfile();
      setPhotoFeedback({ kind: 'success', text: 'Foto de perfil atualizada com sucesso.' });
      notify('success', 'Foto de perfil atualizada.');
    } catch (error) {
      setPhotoFeedback({ kind: 'error', text: avatarErrorMessage(error) });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRemovePhoto = async () => {
    if (!profile || demoMode) return;
    setUploadingPhoto(true);
    setPhotoFeedback(null);
    try {
      await removeOwnAvatar(profile);
      cancelPhotoSelection();
      await refreshProfile();
      setPhotoFeedback({ kind: 'success', text: 'Foto de perfil removida. As iniciais voltaram a ser exibidas.' });
      notify('success', 'Foto de perfil removida.');
    } catch (error) {
      setPhotoFeedback({ kind: 'error', text: avatarErrorMessage(error) });
    } finally {
      setUploadingPhoto(false);
      setConfirmRemove(false);
    }
  };

  const isAdmin = profile?.role === 'admin';
  const hasStoredPhoto = !!profile?.avatar_url && !demoMode;

  return (
    <div className="space-y-5">
      <div className="sigep-panel p-5 sm:p-6">
        <SettingsSectionHeader
          title="Foto de perfil"
          description="JPG, PNG ou WEBP de até 2 MB. A imagem aparece em todo o Zuno para usuários autenticados."
        />
        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/[0.07] dark:bg-white/[0.025]">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt="Prévia da nova foto de perfil"
              className="h-16 w-16 shrink-0 rounded-2xl border border-brand-500/30 object-cover"
            />
          ) : (
            <Avatar
              name={profile?.name}
              email={profile?.email}
              avatarUrl={demoMode ? null : profile?.avatar_url}
              variant="soft"
              className="h-16 w-16 rounded-2xl text-xl"
            />
          )}

          <div className="min-w-0 flex-1 space-y-2.5">
            {photoFeedback && <StatusMessage kind={photoFeedback.kind}>{photoFeedback.text}</StatusMessage>}

            {selectedFile && (
              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <Badge color="violet">Prévia</Badge>
                <span className="min-w-0 truncate font-medium">{selectedFile.name}</span>
                <span className="shrink-0 text-slate-400">· {formatBytes(selectedFile.size)}</span>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              className="hidden"
              aria-label="Selecionar imagem de perfil"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingPhoto || demoMode}
                className="sigep-btn-secondary disabled:opacity-60"
              >
                <ImagePlus className="h-4 w-4" /> Selecionar imagem
              </button>
              {selectedFile && (
                <>
                  <button
                    type="button"
                    onClick={handleSavePhoto}
                    disabled={uploadingPhoto}
                    className="sigep-btn-primary disabled:opacity-60"
                  >
                    {uploadingPhoto ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                    {uploadingPhoto ? 'Salvando foto...' : 'Salvar foto'}
                  </button>
                  <button
                    type="button"
                    onClick={cancelPhotoSelection}
                    disabled={uploadingPhoto}
                    className="sigep-btn-secondary disabled:opacity-60"
                  >
                    Cancelar
                  </button>
                </>
              )}
              {hasStoredPhoto && (
                <button
                  type="button"
                  onClick={() => setConfirmRemove(true)}
                  disabled={uploadingPhoto}
                  className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10 disabled:opacity-60"
                >
                  <Trash2 className="h-4 w-4" /> Remover foto
                </button>
              )}
            </div>
            {demoMode && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                A foto de perfil requer autenticação real no Supabase.
              </p>
            )}
          </div>
        </div>

        <ConfirmDialog
          open={confirmRemove}
          title="Remover foto de perfil"
          message="Sua foto será removida do armazenamento e as iniciais do seu nome voltarão a ser exibidas. Deseja continuar?"
          confirmLabel="Remover foto"
          danger
          busy={uploadingPhoto}
          onConfirm={handleRemovePhoto}
          onCancel={() => setConfirmRemove(false)}
        />
      </div>

      <form onSubmit={handleSave} className="sigep-panel p-5 sm:p-6" noValidate>
        <SettingsSectionHeader
          title="Informações pessoais"
          description="Os campos abaixo são salvos diretamente no seu perfil do Zuno."
        />

        {feedback && <div className="mb-5"><StatusMessage kind={feedback.kind}>{feedback.text}</StatusMessage></div>}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome completo" required>
            <TextInput
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="Seu nome completo"
              autoComplete="name"
              disabled={saving}
            />
          </Field>
          <Field label="Telefone">
            <TextInput
              value={form.phone}
              onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
              placeholder="(00) 00000-0000"
              autoComplete="tel"
              disabled={saving}
            />
          </Field>
          <Field label="E-mail da conta">
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <TextInput value={profile?.email ?? ''} readOnly disabled className="pl-10" />
            </div>
            <span className="mt-1 block text-[11px] text-slate-500 dark:text-slate-400">
              Gerenciado pelo Supabase Auth; não pode ser alterado por este formulário.
            </span>
          </Field>
          {isAdmin && (
            <Field label="Cargo ou função">
              <div className="flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 dark:border-white/10 dark:bg-white/[0.03]">
                <ShieldCheck className="h-4 w-4 shrink-0 text-brand-600 dark:text-brand-300" />
                <Badge color="violet">{profile ? ROLE_LABELS[profile.role] : '—'}</Badge>
              </div>
              <span className="mt-1 block text-[11px] text-slate-500 dark:text-slate-400">
                Perfil de acesso definido em Usuários e Permissões.
              </span>
            </Field>
          )}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 pt-5 dark:border-white/[0.06]">
          <FormDraftStatus status={draft.status} className="mr-auto" />
          <button type="button" onClick={handleDiscard} disabled={saving} className="sigep-btn-secondary">
            Descartar alterações
          </button>
          <button type="submit" disabled={saving || !draft.isDirty} className="sigep-btn-primary disabled:opacity-60">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserRound className="h-4 w-4" />}
            Salvar alterações
          </button>
        </div>
      </form>
    </div>
  );
});
