import { useCallback, useEffect, useState } from 'react';
import { Plus, Search, Pencil, Trash2, Tags, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { logAction } from '@/services/audit';
import { Badge, ConfirmDialog, EmptyState, Field, Modal, PageHeader, Spinner, TextInput } from '@/components/ui';
import type { Category, Segment } from '@/lib/types';
import { demoInsert, demoList, demoUpdate, demoDelete } from '@/lib/demoStore';
import { confirmDiscardChanges, hasFormDraft, useFormDraft } from '@/lib/useFormDraft';
import { FormDraftStatus } from '@/components/FormDraftStatus';

interface ConfigForm { name: string; description: string; active: boolean; }
const empty: ConfigForm = { name: '', description: '', active: true };

function ConfigTable({ title, rows, onNew, onEdit, onDelete }: { title: string; rows: (Category | Segment)[]; onNew: () => void; onEdit: (row: Category | Segment) => void; onDelete: (row: Category | Segment) => void; }) {
  return (
    <div className="sigep-panel flex flex-col">
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-white/[0.06]">
        <h2 className="font-semibold text-slate-900 dark:text-white">{title}</h2>
        <button onClick={onNew} className="sigep-btn-primary !px-3 !py-1.5 !text-xs"><Plus className="h-3.5 w-3.5" /> Novo</button>
      </div>
      {rows.length === 0 ? <EmptyState icon={<Tags className="h-5 w-5" />} title="Nenhum registro" /> : (
        <ul className="divide-y divide-slate-100 dark:divide-white/[0.06]">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center justify-between px-5 py-3">
              <div className="min-w-0"><p className="text-sm font-medium text-slate-900 dark:text-white">{r.name}</p>{r.description && <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{r.description}</p>}</div>
              <div className="flex items-center gap-2 shrink-0 ml-3">
                <Badge color={r.active ? 'green' : 'gray'}>{r.active ? 'Ativo' : 'Inativo'}</Badge>
                <button onClick={() => onEdit(r)} className="sigep-icon-btn" title="Editar"><Pencil className="h-4 w-4" /></button>
                <button onClick={() => onDelete(r)} className="sigep-icon-btn sigep-icon-btn-danger" title="Excluir"><Trash2 className="h-4 w-4" /></button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ConfigPage() {
  const { session, profile, notify, demoMode } = useApp();
  const [categories, setCategories] = useState<Category[]>([]);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [servicesUse, setServicesUse] = useState<{ category_id: string | null }[]>([]);
  const [visitsUse, setVisitsUse] = useState<{ segment_id: string | null }[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useFormDraft('config:search', '');
  const [modalOpen, setModalOpen, modalOpenDraft] = useFormDraft('config:modalOpen', false);
  const [editing, setEditing, editingDraft] = useFormDraft<{ kind: 'category' | 'segment'; row: Category | Segment | null } | null>('config:editing', null);
  const draftKey = `config:${editing?.kind ?? 'category'}:${editing?.row?.id ?? 'new'}:form`;
  const [form, setForm, formDraft] = useFormDraft<ConfigForm>(draftKey, { ...empty });
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'category' | 'segment'; row: Category | Segment } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    if (demoMode) {
      setCategories(demoList<Category>('categories'));
      setSegments(demoList<Segment>('segments'));
      setServicesUse(demoList<{ category_id: string | null }>('services'));
      setVisitsUse(demoList<{ segment_id: string | null }>('visits'));
      setLoading(false); return;
    }
    const [cats, segs, svcs, vis] = await Promise.all([
      supabase.from('categories').select('*').order('name'),
      supabase.from('segments').select('*').order('name'),
      supabase.from('services').select('category_id'),
      supabase.from('visits').select('segment_id'),
    ]);
    setCategories((cats.data ?? []) as Category[]);
    setSegments((segs.data ?? []) as Segment[]);
    setServicesUse((svcs.data ?? []) as { category_id: string | null }[]);
    setVisitsUse((vis.data ?? []) as { segment_id: string | null }[]);
    setLoading(false);
  }, [demoMode]);

  useEffect(() => { load(); }, [load]);

  const fCategories = categories.filter((c) => !search || c.name.toLowerCase().includes(search.toLowerCase()));
  const fSegments = segments.filter((s) => !search || s.name.toLowerCase().includes(search.toLowerCase()));
  const userId = session?.user.id ?? '';
  const openNew = (kind: 'category' | 'segment') => {
    const key = `config:${kind}:new:form`;
    setEditing({ kind, row: null });
    if (!hasFormDraft(userId, key)) { setForm({ ...empty }); formDraft.setBaseline({ ...empty }); }
    setModalOpen(true);
  };
  const openEdit = (kind: 'category' | 'segment', row: Category | Segment) => {
    const key = `config:${kind}:${row.id}:form`;
    const loaded: ConfigForm = { name: row.name, description: row.description, active: row.active };
    setEditing({ kind, row }); formDraft.setBaseline(loaded);
    if (!hasFormDraft(userId, key)) setForm(loaded);
    setModalOpen(true);
  };
  const requestClose = async () => {
    if (!(await confirmDiscardChanges(formDraft.isDirty))) return;
    formDraft.discardDraft(); editingDraft.clearDraft(); modalOpenDraft.clearDraft(); setModalOpen(false);
  };

  const handleSave = async () => {
    if (!form.name.trim() || !editing || !profile) { notify('error', 'Informe o nome.'); return; }
    setSaving(true);
    const table = editing.kind === 'category' ? 'categories' : 'segments';
    const finishSave = () => { formDraft.clearDraft(); editingDraft.clearDraft(); modalOpenDraft.clearDraft(); setModalOpen(false); };
    try {
      if (demoMode) {
        if (editing.row) demoUpdate<Category>(table, editing.row.id, form as Partial<Category>);
        else demoInsert<Category>(table, { ...form, id: crypto.randomUUID(), created_at: new Date().toISOString() } as unknown as Category);
        finishSave(); notify('info', 'Registro salvo localmente (modo demonstração).'); await load(); return;
      }
      if (editing.row) {
        const { data, error } = await supabase.from(table).update(form).eq('id', editing.row.id).select('id').single();
        if (error || !data) { notify('error', 'Não foi possível salvar. O rascunho foi preservado.'); return; }
        await logAction('update', editing.kind, editing.row.id, { name: form.name }, profile.email);
      } else {
        const { data, error } = await supabase.from(table).insert(form).select('id').single();
        if (error || !data) { notify('error', 'Não foi possível criar. O rascunho foi preservado.'); return; }
        await logAction('create', editing.kind, String((data as { id: string }).id), { name: form.name }, profile.email);
      }
      finishSave(); notify('success', 'Registro salvo.'); await load();
    } catch { notify('error', 'Não foi possível salvar. O rascunho foi preservado.'); }
    finally { setSaving(false); }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const table = deleteTarget.kind === 'category' ? 'categories' : 'segments';
    const inUse = deleteTarget.kind === 'category' ? servicesUse.some((s) => s.category_id === deleteTarget.row.id) : visitsUse.some((v) => v.segment_id === deleteTarget.row.id);
    if (demoMode) {
      if (inUse) demoUpdate<Category>(table, deleteTarget.row.id, { active: false } as Partial<Category>);
      else demoDelete<Category>(table, deleteTarget.row.id);
      notify('info', (inUse ? 'Registro desativado' : 'Registro excluído') + ' localmente (modo demonstração).');
      setDeleteTarget(null); load(); return;
    }
    if (inUse) {
      const { error } = await supabase.from(table).update({ active: false }).eq('id', deleteTarget.row.id);
      if (error) { notify('error', 'Não foi possível inativar.'); return; }
      notify('info', 'O registro está em uso e foi desativado em vez de excluído.');
    } else {
      const { error } = await supabase.from(table).delete().eq('id', deleteTarget.row.id);
      if (error) { notify('error', 'Não foi possível excluir.'); return; }
      notify('success', 'Registro excluído.');
    }
    setDeleteTarget(null); load();
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Categorias e Segmentos"
        description="Organize categorias de serviço e segmentos de execução de forma independente."
      />
      <div className="sigep-panel p-4">
        <div className="relative max-w-md"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" /><TextInput placeholder="Buscar em ambas as listas..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" /></div>
      </div>
      {loading ? <Spinner label="Carregando configurações..." /> : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <ConfigTable title="Categorias de serviços" rows={fCategories} onNew={() => openNew('category')} onEdit={(row) => openEdit('category', row)} onDelete={(row) => setDeleteTarget({ kind: 'category', row })} />
          <ConfigTable title="Segmentos de trabalho" rows={fSegments} onNew={() => openNew('segment')} onEdit={(row) => openEdit('segment', row)} onDelete={(row) => setDeleteTarget({ kind: 'segment', row })} />
        </div>
      )}
      <Modal
        open={modalOpen}
        onClose={requestClose}
        title={editing?.row ? 'Editar registro' : 'Novo registro'}
        size="sm"
        footer={
          <>
            <FormDraftStatus status={formDraft.status} className="mr-auto" />
            <button onClick={requestClose} className="sigep-btn-secondary">Cancelar</button>
            <button onClick={handleSave} disabled={saving} className="sigep-btn-primary disabled:opacity-60">{saving && <Loader2 className="h-4 w-4 animate-spin" />}Salvar</button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Nome" required><TextInput value={form.name} onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))} /></Field>
          <Field label="Descrição"><TextInput value={form.description} onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))} /></Field>
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200"><input type="checkbox" checked={form.active} onChange={(e) => setForm((prev) => ({ ...prev, active: e.target.checked }))} className="h-4 w-4 rounded border-slate-300 accent-brand-500" />Ativo</label>
          {demoMode && <p className="rounded-xl border border-amber-200/80 bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300">Modo demonstração: salvo apenas localmente.</p>}
        </div>
      </Modal>
      <ConfirmDialog open={!!deleteTarget} title="Excluir registro" message={`Deseja excluir "${deleteTarget?.row.name}"? Se estiver em uso, será desativado em vez de excluído.`} confirmLabel="Excluir" danger onConfirm={handleDelete} onCancel={() => setDeleteTarget(null)} />
    </div>
  );
}
