import { useCallback, useEffect, useState } from 'react';
import { Users, ScrollText, Loader2, ShieldCheck, ShieldX, UserPlus, Sun, Moon, History, FlaskConical, Volume2, VolumeX, Play } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { logAction } from '@/services/audit';
import { Badge, ConfirmDialog, EmptyState, Field, Modal, PageHeader, Select, Spinner, TextInput } from '@/components/ui';
import { formatDateTime, isValidEmail } from '@/lib/utils';
import { ROLE_LABELS, type AuditLog, type Profile, type UserRole } from '@/lib/types';
import { confirmDiscardChanges, useFormDraft } from '@/lib/useFormDraft';
import { FormDraftStatus } from '@/components/FormDraftStatus';
import { getSoundEnabled, getSoundVolume, previewSound, setSoundEnabled, setSoundVolume } from '@/lib/sound';

async function functionErrorMessage(error: unknown, fallback: string): Promise<string> {
  if (!error) return fallback;
  const functionError = error as { message?: string; context?: Response };
  try {
    if (functionError.context instanceof Response) {
      const body = await functionError.context.clone().json() as { error?: string };
      if (body.error) return body.error;
    }
  } catch { /* fall back to Supabase error message */ }
  return functionError.message || fallback;
}

export function SettingsPage() {
  const { profile, theme, toggleTheme, notify, refreshProfile, demoMode } = useApp();
  const [users, setUsers] = useState<Profile[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen, modalOpenDraft] = useFormDraft('settings:inviteModal', false);
  const [inviteEmail, setInviteEmail, inviteEmailDraft] = useFormDraft('settings:inviteEmail', '');
  const [inviteName, setInviteName, inviteNameDraft] = useFormDraft('settings:inviteName', '');
  const [inviteRole, setInviteRole, inviteRoleDraft] = useFormDraft<UserRole>('settings:inviteRole', 'operator');
  // Initial passwords are intentionally memory-only and are never written to a draft store.
  const [invitePassword, setInvitePassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [deactivateTarget, setDeactivateTarget] = useState<Profile | null>(null);
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(() => getSoundEnabled());
  const [soundVolume, setSoundVolumeState] = useState<number>(() => Math.round(getSoundVolume() * 100));

  const isAdmin = profile?.role === 'admin';

  const load = useCallback(async () => {
    setLoading(true);
    if (demoMode) {
      // No authenticated Supabase session in demo mode: profile/audit tações are protected by RLS.
      setUsers([profile].filter(Boolean) as Profile[]);
      setLogs([]);
      setLoading(false);
      return;
    }
    const [usr, lgs] = await Promise.all([
      isAdmin ? supabase.from('profiles').select('*').order('created_at') : Promise.resolve({ data: [] as Profile[] }),
      supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(100),
    ]);
    setUsers((usr.data ?? []) as Profile[]);
    setLogs((lgs.data ?? []) as AuditLog[]);
    setLoading(false);
  }, [isAdmin, demoMode, profile]);

  useEffect(() => { load(); }, [load]);

  const handleInvite = async () => {
    if (demoMode) { notify('info', 'Criação de usuários requer autenticação real.'); return; }
    if (!profile || profile.role !== 'admin') { notify('error', 'Somente administradores podem criar usuários.'); return; }
    const email = inviteEmail.trim().toLowerCase();
    if (!isValidEmail(email)) { notify('error', 'Informe um e-mail válido.'); return; }
    if (!invitePassword || invitePassword.length < 6) { notify('error', 'A senha inicial deve ter no mínimo 6 caracteres.'); return; }
    setSaving(true);
    try {
      const { data, error } = await supabase.functions.invoke('create-user', { body: { action: 'create', email, password: invitePassword, name: inviteName.trim(), role: inviteRole } });
      if (error || !data) { notify('error', await functionErrorMessage(error, 'Não foi possível criar o usuário.')); return; }
      await logAction('create', 'user', String((data as { user?: { id: string } }).user?.id ?? ''), { email, role: inviteRole }, profile.email);
      inviteEmailDraft.discardDraft(''); inviteNameDraft.discardDraft(''); inviteRoleDraft.discardDraft('operator'); modalOpenDraft.clearDraft(); setInvitePassword(''); setModalOpen(false); notify('success', 'Usuário criado.'); await load();
    } catch (err) { notify('error', err instanceof Error ? err.message : 'Não foi possível criar o usuário.'); }
    finally { setSaving(false); }
  };
  const requestloseInvite = async () => {
    const hasChanges = inviteEmailDraft.isDirty || inviteNameDraft.isDirty || inviteRoleDraft.isDirty || !!invitePassword;
    if (!(await confirmDiscardChanges(hasChanges))) return;
    inviteEmailDraft.discardDraft(''); inviteNameDraft.discardDraft(''); inviteRoleDraft.discardDraft('operator'); modalOpenDraft.clearDraft(); setInvitePassword(''); setModalOpen(false);
  };

  const toggleUserActive = async () => {
    if (!deactivateTarget || !profile) return;
    if (demoMode) { notify('info', 'Gerenciamento de usuários requer autenticação real.'); setDeactivateTarget(null); return; }
    if (profile.role !== 'admin') { notify('error', 'Somente administradores podem gerenciar usuários.'); return; }
    const { error } = await supabase.functions.invoke('create-user', { body: { action: 'set-active', userId: deactivateTarget.id, active: !deactivateTarget.active } });
    if (error) { notify('error', await functionErrorMessage(error, 'Não foi possível alterar o status do usuário.')); setDeactivateTarget(null); await load(); return; }
    await logAction(deactivateTarget.active ? 'deactivate' : 'activate', 'user', deactivateTarget.id, {}, profile.email); notify('success', deactivateTarget.active ? 'Usuário desativado.' : 'Usuário ativado.'); if (deactivateTarget.id === profile.id) await refreshProfile();
    setDeactivateTarget(null); await load();
  };

  const changeRole = async (user: Profile, role: UserRole) => {
    if (!profile) return;
    if (demoMode) { notify('info', 'Alteração de perfil requer autenticação real.'); return; }
    if (profile.role !== 'admin') { notify('error', 'Somente administradores podem alterar permissões.'); return; }
    const { error } = await supabase.functions.invoke('create-user', { body: { action: 'set-role', userId: user.id, role } });
    if (error) { notify('error', await functionErrorMessage(error, 'Não foi possível alterar o perfil de acesso.')); await load(); return; }
    await logAction('change_role', 'user', user.id, { role }, profile.email); notify('success', 'Perfil de acesso atualizado.'); await load();
  };


  const handleSoundEnabled = (enabled: boolean) => {
    setSoundEnabledState(enabled);
    setSoundEnabled(enabled);
  };

  const handleSoundVolume = (value: number) => {
    const next = Math.min(100, Math.max(0, value));
    setSoundVolumeState(next);
    setSoundVolume(next / 100);
  };

  const preferencesCard = (
    <div className="sigep-panel">
      <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4 dark:border-white/[0.06]">
        {soundEnabled ? <Volume2 className="h-5 w-5 text-brand-600 dark:text-brand-300" /> : <VolumeX className="h-5 w-5 text-brand-600 dark:text-brand-300" />}
        <h2 className="font-semibold text-slate-900 dark:text-white">Preferências</h2>
      </div>
      <div className="space-y-5 p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-900 dark:text-white">Tema</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Escolha entre modo claro e escuro.</p>
          </div>
          <button onClick={toggleTheme} className="sigep-btn-secondary">
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            Tema {theme === 'dark' ? 'claro' : 'escuro'}
          </button>
        </div>

        <div className="border-t border-slate-100 pt-5 dark:border-white/[0.06]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-xl">
              <p className="text-sm font-medium text-slate-900 dark:text-white">Efeitos sonoros</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Toca um som curto ao concluir operações com sucesso ou quando ocorrer erro. Não toca em avisos informativos.</p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-3 text-sm text-slate-700 dark:text-slate-200">
              <span>{soundEnabled ? 'Ativados' : 'Desativados'}</span>
              <button
                type="button"
                role="switch"
                aria-checked={soundEnabled}
                onClick={() => handleSoundEnabled(!soundEnabled)}
                className={'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ' + (soundEnabled ? 'border-brand-500 bg-brand-500' : 'border-slate-300 bg-slate-200 dark:border-white/10 dark:bg-white/10')}
              >
                <span className={'inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ' + (soundEnabled ? 'translate-x-6' : 'translate-x-1')} />
              </button>
            </label>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">Volume ({soundVolume}%)</span>
              <input
                type="range"
                min={0}
                max={100}
                value={soundVolume}
                onChange={(e) => handleSoundVolume(Number(e.target.value))}
                className="w-full accent-brand-500"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => previewSound('success')} className="sigep-btn-secondary">
                <Play className="h-4 w-4" /> Testr sucesso
              </button>
              <button type="button" onClick={() => previewSound('error')} className="sigep-btn-secondary">
                <Play className="h-4 w-4" /> Testr erro
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  if (!isAdmin) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Configurações"
          description="Preferências da sua contaçõestá dispositivo."
        />
        {preferencesCard}
        <div className="sigep-panel"><EmptyState icon={<ShieldX className="h-6 w-6" />} title="ÁÁrea administrativaçõestita" description="Usuários, permissões e auditoria ficam disponíveis apenas para administradores." /></div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Administração"
        description="Usuários, permissões, preferências e auditoria."
        actions={
          <button onClick={() => { if (demoMode) { notify('info', 'Criação de usuários requer autenticação real (desativada no modo demonstração).'); return; } setModalOpen(true); }} className="sigep-btn-primary">
            <UserPlus className="h-4 w-4" /> Novo usuário
          </button>
        }
      />

      {demoMode && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 p-4 text-sm text-amber-800 dark:text-amber-200 flex gap-2">
          <FlaskConical className="h-5 w-5 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">Modo demonstração ativo</p>
            <p className="mt-1 text-xs">Usuários reais e logs de auditoria do banco não são exibidos/alterados sem autenticação (RLS ativo). Para gerenciar usuários, reative a autenticação obrigatória e faça login.</p>
          </div>
        </div>
      )}

      {preferencesCard}

      {loading ? <Spinner label="Carregando..." /> : (
        <>
          <div className="sigep-panel">
            <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4 dark:border-white/[0.06]"><Users className="h-5 w-5 text-brand-600 dark:text-brand-300" /><h2 className="font-semibold text-slate-900 dark:text-white">Usuários e permissões</h2></div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-slate-400"><th className="px-4 py-2.5 text-left text-xs font-semibold uppercase">Nome</th><th className="px-4 py-2.5 text-left text-xs font-semibold uppercase">E-mail</th><th className="px-4 py-2.5 text-left text-xs font-semibold uppercase">Perfil de acesso</th><th className="px-4 py-2.5 text-left text-xs font-semibold uppercase">Status</th><th className="px-4 py-2.5 text-right text-xs font-semibold uppercase">Ações</th></tr></thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id} className="border-b border-slate-100 last:border-0 dark:border-white/[0.05]">
                      <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">{u.name}{demoMode && <span className="ml-2 text-[10px] text-amber-600 dark:text-amber-400">(local)</span>}</td>
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{u.email}</td>
                      <td className="px-4 py-2.5"><Select value={u.role} onChange={(e) => changeRole(u, e.target.value as UserRole)} disabled={u.id === profile?.id || demoMode} className="!w-40 !py-1 text-xs">{Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></td>
                      <td className="px-4 py-2.5">{u.active ? <Badge color="green"><ShieldCheck className="h-3 w-3 mr-1" /> Ativo</Badge> : <Badge color="red"><ShieldX className="h-3 w-3 mr-1" /> Inativo</Badge>}</td>
                      <td className="px-4 py-2.5 text-right">{u.id !== profile?.id && !demoMode && <button onClick={() => setDeactivateTarget(u)} className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline">{u.active ? 'Desativar' : 'Ativar'}</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="sigep-panel">
            <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4 dark:border-white/[0.06]"><ScrollText className="h-5 w-5 text-brand-600 dark:text-brand-300" /><h2 className="font-semibold text-slate-900 dark:text-white">Logs de auditoria (úúltimos 100)</h2></div>
            {logs.length === 0 ? <EmptyState icon={<History className="h-5 w-5" />} title={demoMode ? 'Auditoria indisponível no modo demonstração' : 'Sem registros de auditoria'} description={demoMode ? 'Logs exigem sessão autenticada por causa das políticas RLS.' : undefined} /> : (
              <ul className="divide-y divide-slate-100 dark:divide-white/[0.06] max-h-96 overflow-y-auto">{logs.map((l) => (<li key={l.id} className="px-5 py-3 flex items-start justify-between gap-3 text-sm"><div><p className="text-slate-900 dark:text-white"><span className="font-medium">{l.user_email || 'Sistema'}</span> {l.action} em <span className="font-medium">{l.entity}</span></p>{Object.keys(l.details ?? {}).length > 0 && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 break-all">{JSON.stringify(l.details)}</p>}</div><span className="text-xs text-slate-400 shrink-0">{formatDateTime(l.created_at)}</span></li>))}</ul>
            )}
          </div>
        </>
      )}

      <Modal
        open={modalOpen}
        onClose={requestloseInvite}
        title="Novo usuário"
        size="md"
        footer={
          <>
            <FormDraftStatus status={inviteEmailDraft.status} className="mr-auto" />
            <button onClick={requestloseInvite} className="sigep-btn-secondary">Cancelar</button>
            <button onClick={handleInvite} disabled={saving} className="sigep-btn-primary disabled:opacity-60">{saving && <Loader2 className="h-4 w-4 animate-spin" />}Criar usuário</button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Nome"><TextInput value={inviteName} onChange={(e) => setInviteName(e.target.value)} /></Field>
          <Field label="E-mail" required><TextInput type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} /></Field>
          <Field label="Senha inicial" required><TextInput type="password" value={invitePassword} onChange={(e) => setInvitePassword(e.target.value)} placeholder="Mínimo 6 caracteres" /></Field>
          <Field label="Perfil de acesso"><Select value={inviteRole} onChange={(e) => setInviteRole(e.target.value as UserRole)}>{Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">O usuário criado recebe acesso imediato com a senha definida aqui. Recomende a troca no primeiro acesso.</p>
        </div>
      </Modal>

      <ConfirmDialog open={!!deactivateTarget} title={deactivateTarget?.active ? 'Desativar usuário' : 'Ativar usuário'} message={`Deseja ${deactivateTarget?.active ? 'desativar' : 'ativar'} o usuário ${deactivateTarget?.name}? Usuários desativados não conseguem entrar no sistema.`} confirmLabel={deactivateTarget?.active ? 'Desativar' : 'Ativar'} danger={deactivateTarget?.active} onConfirm={toggleUserActive} onCancel={() => setDeactivateTarget(null)} />
    </div>
  );
}
