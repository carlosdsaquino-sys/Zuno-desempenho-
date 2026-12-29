import { memo, useCallback, useEffect, useState } from 'react';
import { FlaskConical, History, Loader2, ScrollText, ShieldCheck, ShieldX, UserPlus, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { logAction } from '@/services/audit';
import { Badge, ConfirmDialog, EmptyState, Field, Modal, Select, Spinner, TextInput } from '@/components/ui';
import { FormDraftStatus } from '@/components/FormDraftStatus';
import { formatDateTime, isValidEmail } from '@/lib/utils';
import { ROLE_LABELS, type AuditLog, type Profile, type UserRole } from '@/lib/types';
import { confirmDiscardChanges, useFormDraft } from '@/lib/useFormDraft';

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

export const UsersSection = memo(function UsersSection() {
  const { profile, notify, refreshProfile, demoMode } = useApp();
  const [users, setUsers] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen, modalOpenDraft] = useFormDraft('settings:inviteModal', false);
  const [inviteEmail, setInviteEmail, inviteEmailDraft] = useFormDraft('settings:inviteEmail', '');
  const [inviteName, setInviteName, inviteNameDraft] = useFormDraft('settings:inviteName', '');
  const [inviteRole, setInviteRole, inviteRoleDraft] = useFormDraft<UserRole>('settings:inviteRole', 'operator');
  // Initial passwords are intentionally memory-only and are never written to a draft store.
  const [invitePassword, setInvitePassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [deactivateTarget, setDeactivateTarget] = useState<Profile | null>(null);

  const isAdmin = profile?.role === 'admin';

  const load = useCallback(async () => {
    setLoading(true);
    if (demoMode || !isAdmin) {
      setUsers(isAdmin ? [profile].filter(Boolean) as Profile[] : []);
      setLoading(false);
      return;
    }
    const { data } = await supabase.from('profiles').select('*').order('created_at');
    setUsers((data ?? []) as Profile[]);
    setLoading(false);
  }, [demoMode, isAdmin, profile]);

  useEffect(() => { void load(); }, [load]);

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

  const requestCloseInvite = async () => {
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
    await logAction(deactivateTarget.active ? 'deactivate' : 'activate', 'user', deactivateTarget.id, {}, profile.email);
    notify('success', deactivateTarget.active ? 'Usuário desativado.' : 'Usuário ativado.');
    if (deactivateTarget.id === profile.id) await refreshProfile();
    setDeactivateTarget(null);
    await load();
  };

  const changeRole = async (user: Profile, role: UserRole) => {
    if (!profile) return;
    if (demoMode) { notify('info', 'Alteração de perfil requer autenticação real.'); return; }
    if (profile.role !== 'admin') { notify('error', 'Somente administradores podem alterar permissões.'); return; }
    const { error } = await supabase.functions.invoke('create-user', { body: { action: 'set-role', userId: user.id, role } });
    if (error) { notify('error', await functionErrorMessage(error, 'Não foi possível alterar o perfil de acesso.')); await load(); return; }
    await logAction('change_role', 'user', user.id, { role }, profile.email);
    notify('success', 'Perfil de acesso atualizado.');
    await load();
  };

  if (!isAdmin) {
    return (
      <div className="sigep-panel">
        <EmptyState icon={<ShieldX className="h-6 w-6" />} title="Acesso restrito a administradores" description="Somente administradores podem consultar, criar ou alterar usuários e permissões." />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {demoMode && (
        <div className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
          <FlaskConical className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-medium">Modo demonstração ativo</p>
            <p className="mt-1 text-xs">Usuários reais do banco não são exibidos/alterados sem autenticação (RLS ativo).</p>
          </div>
        </div>
      )}

      <div className="sigep-panel">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-white/[0.06]">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-brand-600 dark:text-brand-300" />
            <h3 className="font-semibold text-slate-900 dark:text-white">Usuários e permissões</h3>
          </div>
          <button
            onClick={() => { if (demoMode) { notify('info', 'Criação de usuários requer autenticação real (desativada no modo demonstração).'); return; } setModalOpen(true); }}
            className="sigep-btn-primary"
          >
            <UserPlus className="h-4 w-4" /> Novo usuário
          </button>
        </div>
        {loading ? <Spinner label="Carregando..." /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-slate-400">
                  <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase">Nome</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase">E-mail</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase">Perfil de acesso</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase">Status</th>
                  <th className="px-4 py-2.5 text-right text-xs font-semibold uppercase">Ações</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="border-b border-slate-100 last:border-0 dark:border-white/[0.05]">
                    <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">{u.name}{demoMode && <span className="ml-2 text-[10px] text-amber-600 dark:text-amber-400">(local)</span>}</td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{u.email}</td>
                    <td className="px-4 py-2.5">
                      <Select value={u.role} onChange={(e) => changeRole(u, e.target.value as UserRole)} disabled={u.id === profile?.id || demoMode} className="!w-40 !py-1 text-xs">
                        {Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </Select>
                    </td>
                    <td className="px-4 py-2.5">
                      {u.active ? <Badge color="green"><ShieldCheck className="mr-1 h-3 w-3" /> Ativo</Badge> : <Badge color="red"><ShieldX className="mr-1 h-3 w-3" /> Inativo</Badge>}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {u.id !== profile?.id && !demoMode && (
                        <button onClick={() => setDeactivateTarget(u)} className="text-xs font-medium text-red-600 hover:underline dark:text-red-400">
                          {u.active ? 'Desativar' : 'Ativar'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={requestCloseInvite}
        title="Novo usuário"
        size="md"
        footer={
          <>
            <FormDraftStatus status={inviteEmailDraft.status} className="mr-auto" />
            <button onClick={requestCloseInvite} className="sigep-btn-secondary">Cancelar</button>
            <button onClick={handleInvite} disabled={saving} className="sigep-btn-primary disabled:opacity-60">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}Criar usuário
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Nome"><TextInput value={inviteName} onChange={(e) => setInviteName(e.target.value)} /></Field>
          <Field label="E-mail" required><TextInput type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} /></Field>
          <Field label="Senha inicial" required><TextInput type="password" value={invitePassword} onChange={(e) => setInvitePassword(e.target.value)} placeholder="Mínimo 6 caracteres" /></Field>
          <Field label="Perfil de acesso">
            <Select value={inviteRole} onChange={(e) => setInviteRole(e.target.value as UserRole)}>
              {Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">O usuário criado recebe acesso imediato com a senha definida aqui. Recomende a troca no primeiro acesso.</p>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deactivateTarget}
        title={deactivateTarget?.active ? 'Desativar usuário' : 'Ativar usuário'}
        message={`Deseja ${deactivateTarget?.active ? 'desativar' : 'ativar'} o usuário ${deactivateTarget?.name}? Usuários desativados não conseguem entrar no sistema.`}
        confirmLabel={deactivateTarget?.active ? 'Desativar' : 'Ativar'}
        danger={deactivateTarget?.active}
        onConfirm={toggleUserActive}
        onCancel={() => setDeactivateTarget(null)}
      />
    </div>
  );
});

export const ActivitySection = memo(function ActivitySection() {
  const { profile, demoMode } = useApp();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const isAdmin = profile?.role === 'admin';

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      if (demoMode || !isAdmin) {
        setLogs([]);
        setLoading(false);
        return;
      }
      const { data } = await supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(100);
      if (active) {
        setLogs((data ?? []) as AuditLog[]);
        setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [demoMode, isAdmin]);

  if (!isAdmin) {
    return (
      <div className="sigep-panel">
        <EmptyState icon={<ShieldX className="h-6 w-6" />} title="Acesso restrito a administradores" description="O histórico de atividades fica disponível apenas para administradores." />
      </div>
    );
  }

  return (
    <div className="sigep-panel">
      <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4 dark:border-white/[0.06]">
        <ScrollText className="h-5 w-5 text-brand-600 dark:text-brand-300" />
        <h3 className="font-semibold text-slate-900 dark:text-white">Logs de auditoria (últimos 100)</h3>
      </div>
      {loading ? <Spinner label="Carregando..." /> : logs.length === 0 ? (
        <EmptyState
          icon={<History className="h-5 w-5" />}
          title={demoMode ? 'Auditoria indisponível no modo demonstração' : 'Sem registros de auditoria'}
          description={demoMode ? 'Logs exigem sessão autenticada por causa das políticas RLS.' : undefined}
        />
      ) : (
        <ul className="sigep-scrollbar max-h-96 divide-y divide-slate-100 overflow-y-auto dark:divide-white/[0.06]">
          {logs.map((l) => (
            <li key={l.id} className="flex items-start justify-between gap-3 px-5 py-3 text-sm">
              <div className="min-w-0">
                <p className="text-slate-900 dark:text-white">
                  <span className="font-medium">{l.user_email || 'Sistema'}</span> {l.action} em <span className="font-medium">{l.entity}</span>
                </p>
                {Object.keys(l.details ?? {}).length > 0 && (
                  <p className="mt-0.5 break-all text-xs text-slate-500 dark:text-slate-400">{JSON.stringify(l.details)}</p>
                )}
              </div>
              <span className="shrink-0 text-xs text-slate-400">{formatDateTime(l.created_at)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
});
