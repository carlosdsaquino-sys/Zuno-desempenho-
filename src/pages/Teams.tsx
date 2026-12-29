import { useCallback, useEffect, useState } from 'react';
import { Plus, Search, Pencil, Trash2, HardHat, Loader2, Users, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { logAction } from '@/services/audit';
import {
  Badge, ConfirmDialog, EmptyState, Field, Modal, PageHeader, Select, Spinner, TextInput, TextArea,
} from '@/components/ui';
import { formatDate } from '@/lib/utils';
import type { Team, TeamMember, Technician } from '@/lib/types';
import { demoInsert, demoList, demoUpdate } from '@/lib/demoStore';
import { confirmDiscardChanges, hasFormDraft, useFormDraft } from '@/lib/useFormDraft';
import { useErrorSound } from '@/lib/useErrorSound';
import { FormDraftStatus } from '@/components/FormDraftStatus';

interface FormState {
  name: string;
  identifier: string;
  description: string;
  active: boolean;
}

const empty: FormState = { name: '', identifier: '', description: '', active: true };

export function TeamsPage() {
  const { session, profile, notify, demoMode } = useApp();
  const [teams, setTeams] = useState<Team[]>([]);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useFormDraft('teams:search', '');
  const [modalOpen, setModalOpen, modalOpenDraft] = useFormDraft('teams:modalOpen', false);
  const [editing, setEditing, editingDraft] = useFormDraft<Team | null>('teams:editing', null);
  const draftKey = `teams:${editing?.id ?? 'new'}:form`;
  const [form, setForm, formDraft] = useFormDraft<FormState>(draftKey, { ...empty });
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  useErrorSound(errors);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Team | null>(null);
  const [membersTarget, setMembersTarget, membersTargetDraft] = useFormDraft<Team | null>('teams:membersTarget', null);
  const [addTechId, setAddTechId, addTechIdDraft] = useFormDraft(`teams:${membersTarget?.id ?? 'none'}:members:addTechId`, '');

  const load = useCallback(async () => {
    setLoading(true);
    if (demoMode) {
      setTeams(demoList<Team>('teams'));
      setTechnicians(demoList<Technician>('technicians'));
      setMembers(demoList<TeamMember>('team_members').filter((m) => !m.left_at));
      setLoading(false);
      return;
    }
    const [tms, tcs, mem] = await Promise.all([
      supabase.from('teams').select('*').order('name'),
      supabase.from('technicians').select('*').order('name'),
      supabase.from('team_members').select('*').is('left_at', null),
    ]);
    setTeams((tms.data ?? []) as Team[]);
    setTechnicians((tcs.data ?? []) as Technician[]);
    setMembers((mem.data ?? []) as TeamMember[]);
    setLoading(false);
  }, [demoMode]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = teams.filter((t) => !search || t.name.toLowerCase().includes(search.toLowerCase()) || t.identifier.toLowerCase().includes(search.toLowerCase()));

  const userId = session?.user.id ?? '';
  const openNew = () => {
    const key = 'teams:new:form';
    setEditing(null); setErrors({});
    if (!hasFormDraft(userId, key)) { setForm({ ...empty }); formDraft.setBaseline({ ...empty }); }
    setModalOpen(true);
  };
  const openEdit = (t: Team) => {
    const key = `teams:${t.id}:form`;
    const loaded: FormState = { name: t.name, identifier: t.identifier, description: t.description, active: t.active };
    setEditing(t); setErrors({}); formDraft.setBaseline(loaded);
    if (!hasFormDraft(userId, key)) setForm(loaded);
    setModalOpen(true);
  };
  const requestClose = async () => {
    if (!(await confirmDiscardChanges(formDraft.isDirty))) return;
    formDraft.discardDraft(); editingDraft.clearDraft(); modalOpenDraft.clearDraft(); setErrors({}); setModalOpen(false);
  };

  const handleSave = async () => {
    const errs: Partial<Record<keyof FormState, string>> = {};
    if (!form.name.trim()) errs.name = 'Informe o nome da equipe.';
    setErrors(errs);
    if (Object.values(errs).some(Boolean) || !profile) return;
    setSaving(true);
    const finishSave = () => { formDraft.clearDraft(); editingDraft.clearDraft(); modalOpenDraft.clearDraft(); setModalOpen(false); };
    try {
      if (demoMode) {
        if (editing) demoUpdate<Team>('teams', editing.id, { ...form } as Partial<Team>);
        else demoInsert<Team>('teams', { ...form, id: crypto.randomUUID(), created_at: new Date().toISOString() } as unknown as Team);
        finishSave(); notify('info', (editing ? 'Equipe atualizada' : 'Equipe criada') + ' localmente (modo demonstração).'); await load(); return;
      }
      if (editing) {
        const { data, error } = await supabase.from('teams').update(form).eq('id', editing.id).select('id').single();
        if (error || !data) { notify('error', 'Não foi possível salvar a equipe. O rascunho foi preservado.'); return; }
        await logAction('update', 'team', editing.id, { name: form.name }, profile.email);
      } else {
        const { data, error } = await supabase.from('teams').insert(form).select('id').single();
        if (error || !data) { notify('error', 'Não foi possível criar a equipe. O rascunho foi preservado.'); return; }
        await logAction('create', 'team', String((data as { id: string }).id), { name: form.name }, profile.email);
      }
      finishSave(); notify('success', editing ? 'Equipe atualizada.' : 'Equipe criada.'); await load();
    } catch { notify('error', 'Não foi possível salvar a equipe. O rascunho foi preservado.'); }
    finally { setSaving(false); }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    if (demoMode) {
      demoUpdate<Team>('teams', deleteTarget.id, { active: false } as Partial<Team>);
      notify('info', 'Equipe inativada localmente (modo demonstração).');
      setDeleteTarget(null); load(); return;
    }
    const { error } = await supabase.from('teams').update({ active: false }).eq('id', deleteTarget.id);
    if (error) {
      notify('error', 'Não foi possível inativar a equipe. Ela pode estar vinculada a visitas ou créditos.');
    } else {
      notify('success', 'Equipe inativada.');
      if (profile) await logAction('deactivate', 'team', deleteTarget.id, {}, profile.email);
    }
    setDeleteTarget(null);
    load();
  };

  const requestCloseMembers = async () => {
    if (!(await confirmDiscardChanges(addTechIdDraft.isDirty))) return;
    addTechIdDraft.discardDraft(''); membersTargetDraft.clearDraft(); setAddTechId(''); setMembersTarget(null);
  };

  const teamMembers = membersTarget ? members.filter((m) => m.team_id === membersTarget.id) : [];
  const availableTechs = technicians.filter((t) => t.active && !teamMembers.some((m) => m.technician_id === t.id));

  const handleAddMember = async () => {
    if (!membersTarget || !addTechId || !profile) return;
    if (demoMode) {
      demoInsert<TeamMember>('team_members', { id: crypto.randomUUID(), team_id: membersTarget.id, technician_id: addTechId, joined_at: new Date().toISOString().slice(0, 10), left_at: null } as unknown as TeamMember);
      demoUpdate<Technician>('technicians', addTechId, { current_team_id: membersTarget.id } as Partial<Technician>);
      addTechIdDraft.clearDraft(); setAddTechId(''); notify('info', 'Técnico adicionado localmente (modo demonstração).'); await load(); return;
    }
    const { error } = await supabase
      .from('team_members')
      .insert({ team_id: membersTarget.id, technician_id: addTechId, joined_at: new Date().toISOString().slice(0, 10) });
    if (error) { notify('error', 'Não foi possível adicionar o técnico à equipe.'); return; }
    await supabase.from('technicians').update({ current_team_id: membersTarget.id }).eq('id', addTechId);
    await logAction('add_member', 'team', membersTarget.id, { technician_id: addTechId }, profile.email);
    addTechIdDraft.clearDraft(); setAddTechId('');
    notify('success', 'Técnico adicionado à equipe.');
    await load();
  };

  const handleRemoveMember = async (member: TeamMember) => {
    if (demoMode) {
      demoUpdate<TeamMember>('team_members', member.id, { left_at: new Date().toISOString().slice(0, 10) } as Partial<TeamMember>);
      demoUpdate<Technician>('technicians', member.technician_id, { current_team_id: null } as Partial<Technician>);
      notify('info', 'Técnico removido localmente (modo demonstração).'); load(); return;
    }
    const { error } = await supabase.from('team_members').update({ left_at: new Date().toISOString().slice(0, 10) }).eq('id', member.id);
    if (error) { notify('error', 'Não foi possível remover o técnico da equipe.'); return; }
    await supabase.from('technicians').update({ current_team_id: null }).eq('id', member.technician_id);
    notify('success', 'Técnico removido da equipe (histórico de participação preservado).');
    load();
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Equipes"
        description={`${filtered.length} equipe(s) cadastrada(s) · integrantes, liderança e histórico.`}
        actions={
          <button onClick={openNew} className="sigep-btn-primary">
            <Plus className="h-4 w-4" /> Nova equipe
          </button>
        }
      />

      <div className="sigep-panel p-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <TextInput placeholder="Buscar por nome ou identificação..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </div>
      </div>

      {loading ? (
        <Spinner label="Carregando equipes..." />
      ) : filtered.length === 0 ? (
        <div className="sigep-panel">
          <EmptyState icon={<HardHat className="h-6 w-6" />} title="Nenhuma equipe encontrada" description="Cadastre equipes para registrar visitas e pontuação." />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((t) => {
            const count = members.filter((m) => m.team_id === t.id).length;
            return (
              <div key={t.id} className="sigep-panel sigep-panel-hover p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-semibold text-slate-900 dark:text-white truncate">{t.name}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{t.identifier || 'Sem identificação'}</p>
                  </div>
                  <Badge color={t.active ? 'green' : 'gray'}>{t.active ? 'Ativa' : 'Inativa'}</Badge>
                </div>
                {t.description && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 line-clamp-2">{t.description}</p>}
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{count} integrante(s) ativo(s) — criada em {formatDate(t.created_at)}</p>
                <div className="mt-4 flex items-center gap-1 border-t border-slate-100 dark:border-white/[0.06] pt-3">
                  <button onClick={() => { const key = `teams:${t.id}:members:addTechId`; setMembersTarget(t); if (!hasFormDraft(userId, key)) setAddTechId(''); }} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-white/[0.06]" title="Gerenciar integrantes">
                    <Users className="h-4 w-4" /> Integrantes
                  </button>
                  <button onClick={() => openEdit(t)} className="sigep-icon-btn ml-auto" title="Editar">
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button onClick={() => setDeleteTarget(t)} className="sigep-icon-btn sigep-icon-btn-danger" title="Inativar">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={requestClose}
        title={editing ? 'Editar equipe' : 'Nova equipe'}
        size="md"
        footer={
          <>
            <FormDraftStatus status={formDraft.status} className="mr-auto" />
            <button onClick={requestClose} className="sigep-btn-secondary">Cancelar</button>
            <button onClick={handleSave} disabled={saving} className="sigep-btn-primary disabled:opacity-60">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Salvar
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Nome" required error={errors.name}>
            <TextInput value={form.name} onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))} placeholder="Ex.: Equipe Alfa" />
          </Field>
          <Field label="Identificação">
            <TextInput value={form.identifier} onChange={(e) => setForm((prev) => ({ ...prev, identifier: e.target.value }))} placeholder="Ex.: EQP-001" />
          </Field>
          <Field label="Descrição">
            <TextArea value={form.description} onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))} />
          </Field>
          <Field label="Status">
            <Select value={form.active ? '1' : '0'} onChange={(e) => setForm((prev) => ({ ...prev, active: e.target.value === '1' }))}>
              <option value="1">Ativa</option>
              <option value="0">Inativa</option>
            </Select>
          </Field>
        </div>
      </Modal>

      <Modal open={!!membersTarget} onClose={requestCloseMembers} title={`Integrantes – ${membersTarget?.name ?? ''}`}>
        <div className="space-y-4">
          <div className="flex gap-2">
            <Select value={addTechId} onChange={(e) => setAddTechId(e.target.value)}>
              <option value="">Selecione um técnico...</option>
              {availableTechs.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
            <button onClick={handleAddMember} disabled={!addTechId} className="sigep-btn-primary shrink-0 !px-3 disabled:opacity-50">
              <Plus className="h-4 w-4" />
            </button>
          </div>
          {teamMembers.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">Nenhum integrante ativo.</p>
          ) : (
            <ul className="space-y-2">
              {teamMembers.map((m) => {
                const tech = technicians.find((t) => t.id === m.technician_id);
                return (
                  <li key={m.id} className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-white/[0.08] px-3 py-2">
                    <div>
                      <p className="text-sm font-medium text-slate-900 dark:text-white">{tech?.name ?? '—'}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{tech?.specialty || 'Sem especialidade'} — desde {formatDate(m.joined_at)}</p>
                    </div>
                    <button onClick={() => handleRemoveMember(m)} className="sigep-icon-btn sigep-icon-btn-danger" title="Remover da equipe">
                      <X className="h-4 w-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="text-xs text-slate-500 dark:text-slate-400">Ao remover um técnico, o histórico de participação dele em visitas e créditos é preservado.</p>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Inativar equipe"
        message={`Deseja inativar a equipe "${deleteTarget?.name}"? Equipes inativas não aparecem para novas visitas, mas o histórico é mantido.`}
        confirmLabel="Inativar"
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
