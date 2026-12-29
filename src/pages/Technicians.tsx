import { useCallback, useEffect, useState } from 'react';
import { Plus, Search, Pencil, Wrench, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { logAction } from '@/services/audit';
import {
  Badge, EmptyState, Field, Modal, PageHeader, Select, Spinner, TextInput, TextArea,
} from '@/components/ui';
import { isValidEmail } from '@/lib/utils';
import type { Technician, Team } from '@/lib/types';
import { demoInsert, demoList, demoUpdate } from '@/lib/demoStore';
import { confirmDiscardChanges, hasFormDraft, useFormDraft } from '@/lib/useFormDraft';
import { useErrorSound } from '@/lib/useErrorSound';
import { FormDraftStatus } from '@/components/FormDraftStatus';

interface FormState {
  name: string;
  document: string;
  phone: string;
  email: string;
  specialty: string;
  current_team_id: string;
  notes: string;
  active: boolean;
}

const empty: FormState = { name: '', document: '', phone: '', email: '', specialty: '', current_team_id: '', notes: '', active: true };

export function TechniciansPage() {
  const { session, profile, notify, demoMode } = useApp();
  const [techs, setTechs] = useState<Technician[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useFormDraft('technicians:search', '');
  const [modalOpen, setModalOpen, modalOpenDraft] = useFormDraft('technicians:modalOpen', false);
  const [editing, setEditing, editingDraft] = useFormDraft<Technician | null>('technicians:editing', null);
  const draftKey = `technicians:${editing?.id ?? 'new'}:form`;
  const [form, setForm, formDraft] = useFormDraft<FormState>(draftKey, { ...empty });
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  useErrorSound(errors);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    if (demoMode) {
      setTechs(demoList<Technician>('technicians'));
      setTeams(demoList<Team>('teams'));
      setLoading(false);
      return;
    }
    const [t, tm] = await Promise.all([
      supabase.from('technicians').select('*').order('name'),
      supabase.from('teams').select('*').order('name'),
    ]);
    setTechs((t.data ?? []) as Technician[]);
    setTeams((tm.data ?? []) as Team[]);
    setLoading(false);
  }, [demoMode]);

  useEffect(() => { load(); }, [load]);

  const filtered = techs.filter((t) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return t.name.toLowerCase().includes(q) || t.specialty.toLowerCase().includes(q);
  });

  const userId = session?.user.id ?? '';
  const openNew = () => {
    const key = 'technicians:new:form';
    setEditing(null); setErrors({});
    if (!hasFormDraft(userId, key)) { setForm({ ...empty }); formDraft.setBaseline({ ...empty }); }
    setModalOpen(true);
  };
  const openEdit = (t: Technician) => {
    const key = `technicians:${t.id}:form`;
    const loaded: FormState = { name: t.name, document: t.document, phone: t.phone, email: t.email, specialty: t.specialty, current_team_id: t.current_team_id ?? '', notes: t.notes, active: t.active };
    setEditing(t); formDraft.setBaseline(loaded); setErrors({});
    if (!hasFormDraft(userId, key)) setForm(loaded);
    setModalOpen(true);
  };
  const requestClose = async () => {
    if (!(await confirmDiscardChanges(formDraft.isDirty))) return;
    formDraft.discardDraft(); editingDraft.clearDraft(); modalOpenDraft.clearDraft(); setErrors({}); setModalOpen(false);
  };

  const handleSave = async () => {
    const errs: Partial<Record<keyof FormState, string>> = {};
    if (!form.name.trim()) errs.name = 'Informe o nome do técnico.';
    if (form.email && !isValidEmail(form.email)) errs.email = 'E-mail inválido.';
    setErrors(errs);
    if (Object.values(errs).some(Boolean) || !profile) return;
    setSaving(true);
    const payload = { ...form, current_team_id: form.current_team_id || null };
    const finishSave = () => { formDraft.clearDraft(); editingDraft.clearDraft(); modalOpenDraft.clearDraft(); setModalOpen(false); };
    try {
      if (demoMode) {
        if (editing) demoUpdate<Technician>('technicians', editing.id, payload as Partial<Technician>);
        else demoInsert<Technician>('technicians', { ...payload, id: crypto.randomUUID(), created_at: new Date().toISOString() } as unknown as Technician);
        finishSave(); notify('info', (editing ? 'Técnico atualizado' : 'Técnico cadastrado') + ' localmente (modo demonstração).'); await load(); return;
      }
      if (editing) {
        const { data, error } = await supabase.from('technicians').update(payload).eq('id', editing.id).select('id').single();
        if (error || !data) { notify('error', 'Não foi possível salvar o técnico. O rascunho foi preservado.'); return; }
        await logAction('update', 'technician', editing.id, { name: form.name }, profile.email);
      } else {
        const { data, error } = await supabase.from('technicians').insert(payload).select('id').single();
        if (error || !data) { notify('error', 'Não foi possível criar o técnico. O rascunho foi preservado.'); return; }
        await logAction('create', 'technician', String((data as { id: string }).id), { name: form.name }, profile.email);
      }
      finishSave(); notify('success', editing ? 'Técnico atualizado.' : 'Técnico cadastrado.'); await load();
    } catch { notify('error', 'Não foi possível salvar o técnico. O rascunho foi preservado.'); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Técnicos"
        description={`${filtered.length} técnico(s) cadastrado(s) · especialidades, contato e equipe atual.`}
        actions={
          <button onClick={openNew} className="sigep-btn-primary">
            <Plus className="h-4 w-4" /> Novo técnico
          </button>
        }
      />

      <div className="sigep-panel p-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <TextInput placeholder="Buscar por nome ou especialidade..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </div>
      </div>

      {loading ? (
        <Spinner label="Carregando técnicos..." />
      ) : filtered.length === 0 ? (
        <div className="sigep-panel">
          <EmptyState icon={<Wrench className="h-6 w-6" />} title="Nenhum técnico encontrado" description="Cadastre técnicos para vincular às equipes e visitas." />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((t) => {
            const team = teams.find((tm) => tm.id === t.current_team_id);
            return (
              <div key={t.id} className="sigep-panel sigep-panel-hover p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-semibold text-slate-900 dark:text-white truncate">{t.name}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{t.specialty || 'Sem especialidade'}</p>
                  </div>
                  <Badge color={t.active ? 'green' : 'gray'}>{t.active ? 'Ativo' : 'Inativo'}</Badge>
                </div>
                <div className="mt-3 space-y-1 text-sm text-slate-600 dark:text-slate-300">
                  {t.phone && <p>Telefone: {t.phone}</p>}
                  {t.email && <p className="truncate">E-mail: {t.email}</p>}
                  <p>Equipe: {team?.name ?? 'Sem equipe'}</p>
                </div>
                <div className="mt-4 flex items-center gap-1 border-t border-slate-100 dark:border-white/[0.06] pt-3">
                  <button onClick={() => openEdit(t)} className="sigep-icon-btn" title="Editar">
                    <Pencil className="h-4 w-4" />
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
        title={editing ? 'Editar técnico' : 'Novo técnico'}
        size="lg"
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
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Nome" required error={errors.name}>
              <TextInput value={form.name} onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))} />
            </Field>
          </div>
          <Field label="Documento">
            <TextInput value={form.document} onChange={(e) => setForm((prev) => ({ ...prev, document: e.target.value }))} />
          </Field>
          <Field label="Telefone">
            <TextInput value={form.phone} onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))} />
          </Field>
          <Field label="E-mail" error={errors.email}>
            <TextInput type="email" value={form.email} onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))} />
          </Field>
          <Field label="Especialidade">
            <TextInput value={form.specialty} onChange={(e) => setForm((prev) => ({ ...prev, specialty: e.target.value }))} />
          </Field>
          <Field label="Equipe atual">
            <Select value={form.current_team_id} onChange={(e) => setForm((prev) => ({ ...prev, current_team_id: e.target.value }))}>
              <option value="">Sem equipe</option>
              {teams.filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </Field>
          <Field label="Status">
            <Select value={form.active ? '1' : '0'} onChange={(e) => setForm((prev) => ({ ...prev, active: e.target.value === '1' }))}>
              <option value="1">Ativo</option>
              <option value="0">Inativo</option>
            </Select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Observações">
              <TextArea value={form.notes} onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))} />
            </Field>
          </div>
        </div>
      </Modal>
    </div>
  );
}
