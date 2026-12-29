import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search, Pencil, Trash2, Users, Loader2, History } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { logAction } from '@/services/audit';
import {
  Badge, ConfirmDialog, EmptyState, Field, Modal, PageHeader, Select, Spinner, TextInput, TextArea,
} from '@/components/ui';
import { formatDate, isValidEmail } from '@/lib/utils';
import type { Client, Service } from '@/lib/types';
import { demoDelete, demoInsert, demoList, demoUpdate } from '@/lib/demoStore';
import { confirmDiscardChanges, hasFormDraft, useFormDraft } from '@/lib/useFormDraft';
import { useErrorSound } from '@/lib/useErrorSound';
import { FormDraftStatus } from '@/components/FormDraftStatus';

interface FormState {
  name: string;
  document: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  active: boolean;
}

const empty: FormState = { name: '', document: '', phone: '', email: '', address: '', notes: '', active: true };

export function ClientsPage() {
  const { session, profile, notify, demoMode } = useApp();
  const navigate = useNavigate();
  const [clients, setClients] = useState<Client[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useFormDraft('clients:search', '');
  const [modalOpen, setModalOpen, modalOpenDraft] = useFormDraft('clients:modalOpen', false);
  const [editing, setEditing, editingDraft] = useFormDraft<Client | null>('clients:editing', null);
  const draftKey = `clients:${editing?.id ?? 'new'}:form`;
  const [form, setForm, formDraft] = useFormDraft<FormState>(draftKey, { ...empty });
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  useErrorSound(errors);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Client | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Client | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    if (demoMode) {
      setClients(demoList<Client>('clients'));
      setServices(demoList<Service>('services'));
      setLoading(false);
      return;
    }
    const [cls, svcs] = await Promise.all([
      supabase.from('clients').select('*').order('name'),
      supabase.from('services').select('id, client_id, name'),
    ]);
    setClients((cls.data ?? []) as Client[]);
    setServices((svcs.data ?? []) as unknown as Service[]);
    setLoading(false);
  }, [demoMode]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = clients.filter((c) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return c.name.toLowerCase().includes(q) || c.document.toLowerCase().includes(q);
  });

  const userId = session?.user.id ?? '';
  const openNew = () => {
    const key = 'clients:new:form';
    setEditing(null); setErrors({});
    if (!hasFormDraft(userId, key)) { setForm({ ...empty }); formDraft.setBaseline({ ...empty }); }
    setModalOpen(true);
  };

  const openEdit = (c: Client) => {
    const key = `clients:${c.id}:form`;
    const loaded: FormState = { name: c.name, document: c.document, phone: c.phone, email: c.email, address: c.address, notes: c.notes, active: c.active };
    setEditing(c); setErrors({});
    formDraft.setBaseline(loaded);
    if (!hasFormDraft(userId, key)) setForm(loaded);
    setModalOpen(true);
  };

  const requestClose = async () => {
    if (!(await confirmDiscardChanges(formDraft.isDirty))) return;
    formDraft.discardDraft(); editingDraft.clearDraft(); modalOpenDraft.clearDraft(); setErrors({}); setModalOpen(false);
  };

  const handleSave = async () => {
    const errs: Partial<Record<keyof FormState, string>> = {};
    if (!form.name.trim()) errs.name = 'Informe o nome ou razão social.';
    if (form.email && !isValidEmail(form.email)) errs.email = 'E-mail inválido.';
    setErrors(errs);
    if (Object.values(errs).some(Boolean) || !profile) return;
    setSaving(true);

    const finishSave = () => { formDraft.clearDraft(); editingDraft.clearDraft(); modalOpenDraft.clearDraft(); setModalOpen(false); };

    try {
      if (demoMode) {
        if (editing) demoUpdate<Client>('clients', editing.id, { ...form, id: editing.id } as Partial<Client>);
        else demoInsert<Client>('clients', { ...form, id: crypto.randomUUID(), created_at: new Date().toISOString() } as unknown as Client);
        finishSave();
        notify('info', (editing ? 'Cliente atualizado' : 'Cliente cadastrado') + ' localmente (modo demonstração, não persistido no banco).');
        await load(); return;
      }
      if (editing) {
        const { data, error } = await supabase.from('clients').update(form).eq('id', editing.id).select('id').single();
        if (error || !data) { notify('error', 'Não foi possível salvar o cliente. O rascunho foi preservado.'); return; }
        await logAction('update', 'client', editing.id, { name: form.name }, profile.email);
      } else {
        const { data, error } = await supabase.from('clients').insert(form).select('id').single();
        if (error || !data) { notify('error', 'Não foi possível criar o cliente. O rascunho foi preservado.'); return; }
        await logAction('create', 'client', String((data as { id: string }).id), { name: form.name }, profile.email);
      }
      finishSave();
      notify('success', editing ? 'Cliente atualizado.' : 'Cliente cadastrado.');
      await load();
    } catch { notify('error', 'Não foi possível salvar o cliente. O rascunho foi preservado.'); }
    finally { setSaving(false); }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const hasServices = services.some((s) => s.client_id === deleteTarget.id);
    if (demoMode) {
      if (hasServices) {
        demoUpdate<Client>('clients', deleteTarget.id, { active: false } as Partial<Client>);
        notify('info', 'Cliente inativado localmente (modo demonstração, não persistido no banco).');
      } else {
        demoDelete<Client>('clients', deleteTarget.id);
        notify('info', 'Cliente excluído localmente (modo demonstração, não persistido no banco).');
      }
      setDeleteTarget(null);
      load();
      return;
    }
    if (hasServices) {
      const { error } = await supabase.from('clients').update({ active: false }).eq('id', deleteTarget.id);
      if (error) { notify('error', 'Não foi possível inativar o cliente.'); return; }
      notify('info', 'O cliente possui serviços vinculados e foi inativado em vez de excluído.');
    } else {
      const { error } = await supabase.from('clients').delete().eq('id', deleteTarget.id);
      if (error) { notify('error', 'Não foi possível excluir o cliente.'); return; }
      notify('success', 'Cliente excluído.');
    }
    setDeleteTarget(null);
    load();
  };

  const clientServices = historyTarget ? services.filter((s) => s.client_id === historyTarget.id) : [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Clientes"
        description={`${filtered.length} cliente(s) cadastrado(s) · histórico e serviços vinculados.`}
        actions={
          <button onClick={openNew} className="sigep-btn-primary">
            <Plus className="h-4 w-4" /> Novo cliente
          </button>
        }
      />

      <div className="sigep-panel p-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <TextInput placeholder="Buscar por nome ou CPF/CNPJ..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </div>
      </div>

      {loading ? (
        <Spinner label="Carregando clientes..." />
      ) : filtered.length === 0 ? (
        <div className="sigep-panel">
          <EmptyState icon={<Users className="h-6 w-6" />} title="Nenhum cliente encontrado" description="Cadastre o primeiro cliente para vincular serviços." />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((c) => (
            <div key={c.id} className="sigep-panel sigep-panel-hover p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-semibold text-slate-900 dark:text-white truncate">{c.name}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{c.document || 'Sem documento'}</p>
                </div>
                <Badge color={c.active ? 'green' : 'gray'}>{c.active ? 'Ativo' : 'Inativo'}</Badge>
              </div>
              <div className="mt-3 space-y-1 text-sm text-slate-600 dark:text-slate-300">
                {c.phone && <p>Telefone: {c.phone}</p>}
                {c.email && <p className="truncate">E-mail: {c.email}</p>}
                {c.address && <p className="truncate">Endereço: {c.address}</p>}
              </div>
              <div className="mt-4 flex items-center gap-1 border-t border-slate-100 dark:border-white/[0.06] pt-3">
                <button onClick={() => openEdit(c)} className="sigep-icon-btn" title="Editar">
                  <Pencil className="h-4 w-4" />
                </button>
                <button onClick={() => setHistoryTarget(c)} className="sigep-icon-btn hover:!bg-sky-50 hover:!text-sky-600 dark:hover:!bg-sky-500/10 dark:hover:!text-sky-300" title="Histórico de serviços">
                  <History className="h-4 w-4" />
                </button>
                <button onClick={() => setDeleteTarget(c)} className="sigep-icon-btn sigep-icon-btn-danger" title="Excluir">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={requestClose}
        title={editing ? 'Editar cliente' : 'Novo cliente'}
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
            <Field label="Nome ou razão social" required error={errors.name}>
              <TextInput value={form.name} onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))} />
            </Field>
          </div>
          <Field label="CPF/CNPJ">
            <TextInput value={form.document} onChange={(e) => setForm((prev) => ({ ...prev, document: e.target.value }))} />
          </Field>
          <Field label="Telefone">
            <TextInput value={form.phone} onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))} />
          </Field>
          <Field label="E-mail" error={errors.email}>
            <TextInput type="email" value={form.email} onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))} />
          </Field>
          <Field label="Status">
            <Select value={form.active ? '1' : '0'} onChange={(e) => setForm((prev) => ({ ...prev, active: e.target.value === '1' }))}>
              <option value="1">Ativo</option>
              <option value="0">Inativo</option>
            </Select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Endereço">
              <TextInput value={form.address} onChange={(e) => setForm((prev) => ({ ...prev, address: e.target.value }))} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Observações">
              <TextArea value={form.notes} onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))} />
            </Field>
          </div>
        </div>
      </Modal>

      <Modal open={!!historyTarget} onClose={() => setHistoryTarget(null)} title={`Histórico – ${historyTarget?.name ?? ''}`} size="lg">
        {clientServices.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">Nenhum serviço vinculado a este cliente.</p>
        ) : (
          <ul className="space-y-2">
            {clientServices.map((s) => (
              <li key={s.id}>
                <button
                  onClick={() => { setHistoryTarget(null); navigate(`/servicos/${s.id}`); }}
                  className="w-full text-left rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-left text-sm transition-colors hover:border-brand-300 hover:bg-white dark:border-white/[0.08] dark:bg-white/[0.03] dark:hover:border-brand-500/40 dark:hover:bg-white/[0.05]"
                >
                  <span className="font-medium text-slate-900 dark:text-white">{s.name}</span>
                  <span className="ml-2 text-xs text-slate-400">{formatDate(s.created_at)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Excluir cliente"
        message={`Tem certeza que deseja excluir "${deleteTarget?.name}"? Se houver serviços vinculados, o cliente será inativado em vez de excluído.`}
        confirmLabel="Excluir"
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
