import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Plus, Search, Pencil, XCircle, Loader2, ChevronLeft, ChevronRight, ClipboardList,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { logAction } from '@/services/audit';
import { createCategoryRecord, createClientRecord, createSegmentRecord, DuplicateNameError } from '@/services/records';
import {
  Badge, ConfirmDialog, Field, Modal, PageHeader, Select, SortHeader, Spinner, TextInput, TextArea,
} from '@/components/ui';
import { cn, formatDate, formatServiceCode, isValidEmail } from '@/lib/utils';
import {
  SERVICE_PRIORITY_LABELS, SERVICE_STATUS_LABELS,
  type Category, type Client, type Service, type ServicePriority, type ServiceStatus,
} from '@/lib/types';
import { demoInsert, demoList, demoNextCode, demoUpdate } from '@/lib/demoStore';
import { confirmDiscardChanges, hasFormDraft, readFormDraft, useFormDraft } from '@/lib/useFormDraft';
import { useErrorSound } from '@/lib/useErrorSound';
import { FormDraftStatus } from '@/components/FormDraftStatus';

interface FormState {
  name: string;
  client_id: string;
  address: string;
  category_id: string;
  description: string;
  points: string;
  priority: ServicePriority;
  status: ServiceStatus;
  segment_ids: string[];
}

const emptyForm: FormState = { name: '', client_id: '', address: '', category_id: '', description: '', points: '0', priority: 'media', status: 'aguardando', segment_ids: [] };

interface QuickClientForm {
  name: string;
  phone: string;
  email: string;
}

const emptyQuickClient: QuickClientForm = { name: '', phone: '', email: '' };

const STATUS_BADGE: Record<ServiceStatus, 'gray' | 'blue' | 'amber' | 'green' | 'red'> = { aguardando: 'gray', em_andamento: 'blue', pausado: 'amber', concluido: 'green', cancelado: 'red' };
const PRIORITY_BADGE: Record<ServicePriority, 'red' | 'orange' | 'yellow' | 'green'> = { urgente: 'red', alta: 'orange', media: 'yellow', baixa: 'green' };
const PRIORITY_CARD: Record<ServicePriority, { border: string; stripe: string }> = {
  urgente: { border: 'border-red-300/80 dark:border-red-500/35', stripe: 'bg-red-500' },
  alta: { border: 'border-orange-300/80 dark:border-orange-500/30', stripe: 'bg-orange-500' },
  media: { border: 'border-yellow-300/80 dark:border-yellow-500/25', stripe: 'bg-yellow-400 dark:bg-yellow-500' },
  baixa: { border: 'border-green-300/80 dark:border-green-500/25', stripe: 'bg-green-500' },
};

export function ServicesPage() {
  const { session, profile, notify, demoMode } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [services, setServices] = useState<Service[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [segments, setSegments] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useFormDraft('services:search', '');
  const [fStatus, setFStatus] = useFormDraft('services:fStatus', '');
  const [fPriority, setFPriority] = useFormDraft('services:fPriority', '');
  const [fCategory, setFCategory] = useFormDraft('services:fCategory', '');
  const [sort, setSort] = useState<{ field: string; dir: 'asc' | 'desc' }>({ field: 'created_at', dir: 'desc' });
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  const [modalOpen, setModalOpen, modalOpenDraft] = useFormDraft('services:modalOpen', false);
  const [editing, setEditing, editingDraft] = useFormDraft<Service | null>('services:editing', null);
  const draftKey = `services:${editing?.id ?? 'new'}:form`;
  const [form, setForm, formDraft] = useFormDraft<FormState>(draftKey, { ...emptyForm, segment_ids: [] });
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [saving, setSaving] = useState(false);
  const [cancelTarget, setCancelTarget, cancelTargetDraft] = useFormDraft<Service | null>('services:cancelTarget', null);
  const [cancelConfirmText, setCancelConfirmText, cancelConfirmTextDraft] = useFormDraft('services:cancelConfirmText', '');
  const [quickClientOpen, setQuickClientOpen, quickClientOpenDraft] = useFormDraft('services:quickClientOpen', false);
  const [quickClient, setQuickClient, quickClientDraft] = useFormDraft<QuickClientForm>('services:quickClient', { ...emptyQuickClient });
  const [quickClientErrors, setQuickClientErrors] = useState<Partial<Record<keyof QuickClientForm, string>>>({});
  const [quickClientSaving, setQuickClientSaving] = useState(false);
  const [quickCategoryOpen, setQuickCategoryOpen, quickCategoryOpenDraft] = useFormDraft('services:quickCategoryOpen', false);
  const [quickCategoryName, setQuickCategoryName, quickCategoryDraft] = useFormDraft('services:quickCategoryName', '');
  const [quickCategoryError, setQuickCategoryError] = useState('');
  const [quickCategorySaving, setQuickCategorySaving] = useState(false);
  const [quickSegmentOpen, setQuickSegmentOpen, quickSegmentOpenDraft] = useFormDraft('services:quickSegmentOpen', false);
  const [quickSegmentName, setQuickSegmentName, quickSegmentDraft] = useFormDraft('services:quickSegmentName', '');
  const [quickSegmentError, setQuickSegmentError] = useState('');
  const [quickSegmentSaving, setQuickSegmentSaving] = useState(false);
  useErrorSound(errors);
  useErrorSound(quickClientErrors);
  useErrorSound(quickCategoryError);
  useErrorSound(quickSegmentError);

  useEffect(() => {
    setPage(1);
  }, [search, fStatus, fPriority, fCategory, perPage]);

  const load = useCallback(async () => {
    setLoading(true);
    if (demoMode) {
      setServices(demoList<Service>('services'));
      setClients(demoList<Client>('clients'));
      setCategories(demoList<Category>('categories'));
      setSegments(demoList<{ id: string; name: string }>('segments'));
      setLoading(false);
      return;
    }
    const [svc, cls, cats, segs] = await Promise.all([
      supabase.from('services').select('*').order('created_at', { ascending: false }),
      supabase.from('clients').select('*').order('name'),
      supabase.from('categories').select('*').order('name'),
      supabase.from('segments').select('*').order('name'),
    ]);
    if (svc.error) notify('error', 'Falha ao carregar serviços.');
    else setServices((svc.data ?? []) as Service[]);
    setClients((cls.data ?? []) as Client[]);
    setCategories((cats.data ?? []) as Category[]);
    setSegments((segs.data ?? []) as { id: string; name: string }[]);
    setLoading(false);
  }, [notify, demoMode]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (params.get('new') === '1') { setModalOpen(true); }
  }, [params, setModalOpen]);

  const filtered = useMemo(() => {
    let list = services.filter((s) => {
      if (fStatus && s.status !== fStatus) return false;
      if (fPriority && s.priority !== fPriority) return false;
      if (fCategory && s.category_id !== fCategory) return false;
      if (search) {
        const q = search.toLowerCase();
        const client = clients.find((c) => c.id === s.client_id);
        const code = formatServiceCode(s.code).toLowerCase();
        if (!s.name.toLowerCase().includes(q) && !s.code.toLowerCase().includes(q) && !code.includes(q) && !client?.name.toLowerCase().includes(q)) return false;
      }
      return true;
    });
    const dir = sort.dir === 'asc' ? 1 : -1;
    list = [...list].sort((a, b) => {
      const get = (s: Service): string | number => {
        switch (sort.field) {
          case 'name': return s.name.toLowerCase();
          case 'points': return s.points;
          case 'priority': return ['baixa', 'media', 'alta', 'urgente'].indexOf(s.priority);
          case 'status': return s.status;
          default: return s.created_at;
        }
      };
      return get(a) > get(b) ? dir : get(a) < get(b) ? -dir : 0;
    });
    // Active services first; completed always last. Sort applies within each group.
    const active = list.filter((s) => s.status !== 'concluido');
    const completed = list.filter((s) => s.status === 'concluido');
    return [...active, ...completed];
  }, [services, clients, search, fStatus, fPriority, fCategory, sort]);

  const pages = Math.max(1, Math.ceil(filtered.length / perPage));
  const clampedPage = Math.min(page, pages);
  const slice = filtered.slice((clampedPage - 1) * perPage, clampedPage * perPage);
  const activeSlice = slice.filter((s) => s.status !== 'concluido');
  const completedSlice = slice.filter((s) => s.status === 'concluido');

  const userId = session?.user.id ?? '';
  const empty: FormState = { ...emptyForm, segment_ids: [] };
  const openNew = () => {
    const key = 'services:new:form';
    setEditing(null); setErrors({});
    if (!hasFormDraft(userId, key)) { setForm(empty); formDraft.setBaseline(empty); }
    setModalOpen(true);
  };
  const openEdit = async (svc: Service) => {
    const key = `services:${svc.id}:form`;
    const savedDraft = readFormDraft<FormState>(userId, key);
    setEditing(svc); setErrors({});
    if (savedDraft) { setModalOpen(true); return; }

    let segment_ids: string[] = [];
    if (demoMode) segment_ids = demoList<{ service_id: string; segment_id: string }>('service_segments').filter((s) => s.service_id === svc.id).map((s) => s.segment_id);
    else {
      const { data: segs } = await supabase.from('service_segments').select('segment_id').eq('service_id', svc.id);
      segment_ids = ((segs ?? []) as { segment_id: string }[]).map((s) => s.segment_id);
    }
    const loaded: FormState = { name: svc.name, client_id: svc.client_id ?? '', address: svc.address, category_id: svc.category_id ?? '', description: svc.description, points: String(svc.points), priority: svc.priority, status: svc.status, segment_ids };
    formDraft.setBaseline(loaded); setForm(loaded); setModalOpen(true);
  };
  const requestClose = async () => {
    if (!(await confirmDiscardChanges(formDraft.isDirty))) return;
    formDraft.discardDraft(empty); editingDraft.clearDraft(); modalOpenDraft.clearDraft(); setErrors({}); setModalOpen(false);
  };
  const requestCloseQuickClient = async () => {
    if (!(await confirmDiscardChanges(quickClientDraft.isDirty))) return;
    quickClientDraft.discardDraft(); quickClientOpenDraft.clearDraft(); setQuickClientErrors({}); setQuickClientOpen(false);
  };
  const requestCloseQuickCategory = async () => {
    if (!(await confirmDiscardChanges(quickCategoryDraft.isDirty))) return;
    quickCategoryDraft.discardDraft(''); quickCategoryOpenDraft.clearDraft(); setQuickCategoryError(''); setQuickCategoryOpen(false);
  };

  const requestCloseQuickSegment = async () => {
    if (quickSegmentSaving) return;
    if (!(await confirmDiscardChanges(quickSegmentDraft.isDirty))) return;
    quickSegmentDraft.discardDraft(''); quickSegmentOpenDraft.clearDraft(); setQuickSegmentError(''); setQuickSegmentOpen(false);
  };

  const validate = (): boolean => {
    const errs: Partial<Record<keyof FormState, string>> = {};
    if (!form.name.trim()) errs.name = 'Informe o nome do serviço.';
    if (!form.points || Number.isNaN(Number(form.points)) || Number(form.points) < 0) errs.points = 'Informe uma pontuação válida (0 ou mais).';
    setErrors(errs);
    return Object.values(errs).every((v) => !v);
  };

  const handleQuickCreateClient = async () => {
    if (!profile) { notify('error', 'É necessário um perfil ativo para cadastrar clientes.'); return; }
    const errs: Partial<Record<keyof QuickClientForm, string>> = {};
    const name = quickClient.name.trim();
    const email = quickClient.email.trim();
    if (!name) errs.name = 'Informe o nome do cliente.';
    if (email && !isValidEmail(email)) errs.email = 'E-mail inválido.';
    setQuickClientErrors(errs);
    if (Object.values(errs).some(Boolean)) return;

    setQuickClientSaving(true);
    try {
      const created = await createClientRecord(
        { name, phone: quickClient.phone, email },
        { demoMode, userEmail: profile.email, existingNames: clients.map((c) => c.name) },
      );
      setClients((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')));
      setForm((prev) => ({ ...prev, client_id: created.id }));
      quickClientDraft.discardDraft();
      setQuickClientErrors({});
      quickClientOpenDraft.clearDraft(); setQuickClientOpen(false);
      notify(demoMode ? 'info' : 'success', demoMode
        ? 'Cliente cadastrado localmente (modo demonstração, não persistido no banco) e selecionado.'
        : 'Cliente cadastrado e selecionado.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Não foi possível cadastrar o cliente.';
      if (err instanceof DuplicateNameError) setQuickClientErrors((prev) => ({ ...prev, name: message }));
      notify('error', message);
    } finally {
      setQuickClientSaving(false);
    }
  };

  const handleQuickCreateCategory = async () => {
    if (!profile) { notify('error', 'É necessário um perfil ativo para cadastrar categorias.'); return; }
    const name = quickCategoryName.trim();
    setQuickCategoryError('');
    if (!name) { setQuickCategoryError('Informe o nome da categoria.'); return; }

    setQuickCategorySaving(true);
    try {
      const created = await createCategoryRecord(
        name,
        { demoMode, userEmail: profile.email, existingNames: categories.map((c) => c.name) },
      );
      setCategories((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')));
      setForm((prev) => ({ ...prev, category_id: created.id }));
      quickCategoryDraft.discardDraft();
      setQuickCategoryError('');
      quickCategoryOpenDraft.clearDraft(); setQuickCategoryOpen(false);
      notify(demoMode ? 'info' : 'success', demoMode
        ? 'Categoria cadastrada localmente (modo demonstração, não persistida no banco) e selecionada.'
        : 'Categoria cadastrada e selecionada.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Não foi possível cadastrar a categoria.';
      setQuickCategoryError(message);
      notify('error', message);
    } finally {
      setQuickCategorySaving(false);
    }
  };

  const saveService = async () => {
    if (!validate() || !profile) return;
    setSaving(true);
    const finishSave = () => { formDraft.clearDraft(); editingDraft.clearDraft(); modalOpenDraft.clearDraft(); setModalOpen(false); };
    const payload = { name: form.name.trim(), client_id: form.client_id || null, address: form.address.trim(), category_id: form.category_id || null, description: form.description.trim(), points: Number(form.points), priority: form.priority, status: form.status };
    if (demoMode) {
      let serviceId = editing?.id;
      if (editing) {
        demoUpdate<Service>('services', editing.id, payload as Partial<Service>);
        serviceId = editing.id;
      } else {
        const created = demoInsert<Service>('services', { ...payload, id: crypto.randomUUID(), code: demoNextCode('services', 'SRV'), created_by: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() } as unknown as Service);
        serviceId = created.id;
      }
      // replace segment links locally
      const all = demoList<{ service_id: string; segment_id: string }>('service_segments').filter((r) => r.service_id !== serviceId);
      for (const segment_id of form.segment_ids) all.push({ service_id: serviceId!, segment_id });
      localStorage.setItem('sigep_demo_service_segments', JSON.stringify(all));
      setSaving(false); finishSave();
      notify('info', (editing ? 'Serviço atualizado' : 'Serviço criado') + ' localmente (modo demonstração, não persistido no banco).');
      await load(); return;
    }
    let serviceId = editing?.id;
    if (editing) {
      const { data, error } = await supabase.from('services').update(payload).eq('id', editing.id).select('id').single();
      if (error || !data) { setSaving(false); notify('error', 'Não foi possível salvar o serviço. O rascunho foi preservado.'); return; }
      await logAction('update', 'service', editing.id, payload, profile.email);
    } else {
      const { data, error } = await supabase.from('services').insert({ ...payload, created_by: profile.id }).select('id').single();
      if (error || !data) { setSaving(false); notify('error', 'Não foi possível criar o serviço.'); return; }
      serviceId = (data as { id: string }).id;
      await logAction('create', 'service', serviceId, payload, profile.email);
    }
    const { error: deleteSegmentsError } = await supabase.from('service_segments').delete().eq('service_id', serviceId);
    if (deleteSegmentsError) { setSaving(false); notify('error', 'Serviço salvo, mas não foi possível atualizar os segmentos. O rascunho foi preservado.'); return; }
    if (form.segment_ids.length > 0) {
      const { error: insertSegmentsError } = await supabase.from('service_segments').insert(form.segment_ids.map((segment_id) => ({ service_id: serviceId, segment_id })));
      if (insertSegmentsError) { setSaving(false); notify('error', 'Serviço salvo, mas não foi possível atualizar os segmentos. O rascunho foi preservado.'); return; }
    }
    setSaving(false); finishSave();
    notify('success', editing ? 'Serviço atualizado.' : 'Serviço criado com sucesso.');
    await load();
  };


  const handleQuickCreateSegment = async () => {
    if (!profile) { notify('error', 'É necessário um perfil ativo para cadastrar segmentos.'); return; }
    const name = quickSegmentName.trim();
    setQuickSegmentError('');
    if (!name) { setQuickSegmentError('Informe o nome do segmento.'); return; }

    setQuickSegmentSaving(true);
    try {
      const created = await createSegmentRecord(name, {
        demoMode,
        userEmail: profile.email,
        existingNames: segments.map((segment) => segment.name),
      });

      setSegments((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')));
      setForm((prev) => ({ ...prev, segment_ids: prev.segment_ids.includes(created.id) ? prev.segment_ids : [...prev.segment_ids, created.id] }));
      quickSegmentDraft.discardDraft();
      setQuickSegmentError('');
      quickSegmentOpenDraft.clearDraft(); setQuickSegmentOpen(false);
      notify('success', demoMode ? 'Segmento cadastrado localmente (modo demonstração).' : 'Segmento cadastrado com sucesso.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Não foi possível cadastrar o segmento.';
      setQuickSegmentError(err instanceof DuplicateNameError ? message : '');
      notify('error', message);
    } finally {
      setQuickSegmentSaving(false);
    }
  };
  const handleSave = async () => {
    try { await saveService(); }
    catch (err) { notify('error', err instanceof Error ? `${err.message} O rascunho foi preservado.` : 'Não foi possível salvar o serviço. O rascunho foi preservado.'); }
    finally { setSaving(false); }
  };

  const handleCancelService = async () => {
    if (!cancelTarget || cancelConfirmText.trim().toUpperCase() !== 'CANCELAR') return;
    const finishSave = () => { cancelTargetDraft.clearDraft(); cancelConfirmTextDraft.discardDraft(''); setCancelTarget(null); };
    try {
      if (demoMode) { demoUpdate<Service>('services', cancelTarget.id, { status: 'cancelado' } as Partial<Service>); finishSave(); notify('info', 'Serviço cancelado localmente (modo demonstração).'); await load(); return; }
      const { data, error } = await supabase.from('services').update({ status: 'cancelado' }).eq('id', cancelTarget.id).select('id').single();
      if (error || !data) { notify('error', 'Não foi possível cancelar o serviço. O rascunho foi preservado.'); return; }
      if (profile) await logAction('cancel', 'service', cancelTarget.id, { status: 'cancelado' }, profile.email); notify('success', 'Serviço cancelado.'); finishSave(); await load();
    } catch { notify('error', 'Não foi possível cancelar o serviço. O rascunho foi preservado.'); }
  };
  const requestCloseCancel = () => { cancelTargetDraft.clearDraft(); cancelConfirmTextDraft.discardDraft(''); setCancelTarget(null); setCancelConfirmText(''); };

  const onSort = (field: string) => setSort((prev) => prev.field === field ? { field, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { field, dir: 'asc' });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Serviços"
        description={`${slice.length} serviço(s) cadastrado(s) · acompanhe prazos, prioridades e execução.`}
        actions={
          <button onClick={openNew} className="sigep-btn-primary">
            <Plus className="h-4 w-4" /> Novo serviço
          </button>
        }
      />

      <div className="sigep-panel p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <TextInput placeholder="Buscar..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </div>
        <Select value={fStatus} onChange={(e) => setFStatus(e.target.value)}>
          <option value="">Todos os status</option>
          {Object.entries(SERVICE_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <Select value={fPriority} onChange={(e) => setFPriority(e.target.value)}>
          <option value="">Todas as prioridades</option>
          {Object.entries(SERVICE_PRIORITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <Select value={fCategory} onChange={(e) => setFCategory(e.target.value)}>
          <option value="">Todas as categorias</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      </div>

      {loading ? (
        <Spinner label="Carregando serviços..." />
      ) : slice.length === 0 ? (
        <div className="sigep-panel relative overflow-hidden">
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-[radial-gradient(40%_60%_at_15%_100%,rgba(140,0,242,0.14),transparent_70%),radial-gradient(35%_55%_at_85%_100%,rgba(56,189,248,0.08),transparent_70%)]" aria-hidden="true" />
          <div className="relative flex flex-col items-center justify-center px-6 py-14 text-center">
            <div className="relative mb-5">
              <div className="absolute -inset-4 rounded-full bg-brand-500/10" aria-hidden="true" />
              <div className="relative flex h-20 w-20 items-center justify-center rounded-2xl border border-brand-500/25 bg-gradient-to-b from-brand-500/20 to-brand-700/10 text-brand-300 shadow-[0_0_30px_rgba(140,0,242,0.18)]">
                <ClipboardList className="h-10 w-10" />
              </div>
            </div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">Nenhum serviço encontrado</h3>
            <p className="mt-2 max-w-sm text-sm text-slate-500 dark:text-slate-400">Ajuste os filtros ou cadastre um novo serviço para começar a acompanhar a operação.</p>
            <button onClick={openNew} className="sigep-btn-primary mt-5">
              <Plus className="h-4 w-4" /> Cadastrar serviço
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="space-y-3 md:hidden">
            {activeSlice.map((s) => (
              <div key={s.id} className={cn('sigep-panel sigep-panel-hover relative overflow-hidden p-4', PRIORITY_CARD[s.priority].border)}>
                <span className={cn('absolute inset-y-0 left-0 w-1', PRIORITY_CARD[s.priority].stripe)} aria-hidden="true" />
                <div className="relative">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{formatServiceCode(s.code)}</span>
                    <Badge color={PRIORITY_BADGE[s.priority]}>{SERVICE_PRIORITY_LABELS[s.priority]}</Badge>
                  </div>
                  <button onClick={() => navigate(`/servicos/${s.id}`)} className="mt-1 text-left font-semibold text-slate-900 transition-colors hover:text-brand-600 dark:text-white dark:hover:text-brand-300">{s.name}</button>
                  <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">{clients.find((c) => c.id === s.client_id)?.name ?? '—'}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Badge color={STATUS_BADGE[s.status]}>{SERVICE_STATUS_LABELS[s.status]}</Badge>
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">{s.points} pts</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">{formatDate(s.created_at)}</span>
                  </div>
                  <div className="mt-4 flex items-center gap-1 border-t border-slate-100 pt-3 dark:border-white/[0.06]">
                    <button onClick={() => openEdit(s)} className="sigep-icon-btn" title="Editar"><Pencil className="h-4 w-4" /></button>
                    {s.status !== 'cancelado' && (
                      <button onClick={() => setCancelTarget(s)} className="sigep-icon-btn sigep-icon-btn-danger" title="Cancelar serviço"><XCircle className="h-4 w-4" /></button>
                    )}
                  </div>
                </div>
              </div>
            ))}
            {completedSlice.length > 0 && (
              <div className="pt-2">
                <div className="flex items-center gap-3 px-1 py-2">
                  <span className="h-px flex-1 bg-slate-200/80 dark:bg-white/[0.08]" aria-hidden="true" />
                  <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500/80" aria-hidden="true" />
                    Serviços concluídos
                  </span>
                  <span className="h-px flex-1 bg-slate-200/80 dark:bg-white/[0.08]" aria-hidden="true" />
                </div>
                <div className="space-y-3">
                  {completedSlice.map((s) => (
                    <div key={s.id} className={cn('sigep-panel sigep-panel-hover relative overflow-hidden p-4', PRIORITY_CARD[s.priority].border)}>
                      <span className="absolute inset-y-0 left-0 w-1 bg-emerald-500/60" aria-hidden="true" />
                      <div className="relative">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{formatServiceCode(s.code)}</span>
                          <Badge color={PRIORITY_BADGE[s.priority]}>{SERVICE_PRIORITY_LABELS[s.priority]}</Badge>
                        </div>
                        <button onClick={() => navigate(`/servicos/${s.id}`)} className="mt-1 text-left font-semibold text-slate-900 transition-colors hover:text-brand-600 dark:text-white dark:hover:text-brand-300">{s.name}</button>
                        <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">{clients.find((c) => c.id === s.client_id)?.name ?? '—'}</p>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500/80" aria-hidden="true" />
                            <Badge color={STATUS_BADGE[s.status]}>{SERVICE_STATUS_LABELS[s.status]}</Badge>
                          </span>
                          <span className="text-xs font-semibold text-slate-900 dark:text-white">{s.points} pts</span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">{formatDate(s.created_at)}</span>
                        </div>
                        <div className="mt-4 flex items-center gap-1 border-t border-slate-100 pt-3 dark:border-white/[0.06]">
                          <button onClick={() => openEdit(s)} className="sigep-icon-btn" title="Editar"><Pencil className="h-4 w-4" /></button>
                          {s.status !== 'cancelado' && (
                            <button onClick={() => setCancelTarget(s)} className="sigep-icon-btn sigep-icon-btn-danger" title="Cancelar serviço"><XCircle className="h-4 w-4" /></button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div className="hidden overflow-x-auto rounded-2xl md:block">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-slate-400">
                <SortHeader label="Código" field="code" sort={sort} onSort={() => {}} />
                <SortHeader label="Serviço" field="name" sort={sort} onSort={onSort} />
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase">Cliente</th>
                <SortHeader label="Prioridade" field="priority" sort={sort} onSort={onSort} />
                <SortHeader label="Status" field="status" sort={sort} onSort={onSort} />
                <SortHeader label="Pontos" field="points" sort={sort} onSort={onSort} />
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase">Criado em</th>
                <th className="px-4 py-3 text-right text-xs font-semibold uppercase">Ações</th>
              </tr>
            </thead>
            <tbody>
              {activeSlice.map((s) => (
                <tr key={s.id} className="border-b border-slate-100 transition-colors last:border-0 hover:bg-slate-50/80 dark:border-white/[0.05] dark:hover:bg-white/[0.04]">
                  <td className="px-4 py-3"><button onClick={() => navigate(`/servicos/${s.id}`)} className="font-mono text-xs font-medium text-brand-600 transition-colors hover:text-brand-700 hover:underline dark:text-brand-300 dark:hover:text-brand-200">{formatServiceCode(s.code)}</button></td>
                  <td className="px-4 py-3"><button onClick={() => navigate(`/servicos/${s.id}`)} className="text-left font-medium text-slate-900 transition-colors hover:text-brand-600 dark:text-white dark:hover:text-brand-300">{s.name}</button></td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{clients.find((c) => c.id === s.client_id)?.name ?? '—'}</td>
                  <td className="px-4 py-3"><Badge color={PRIORITY_BADGE[s.priority]}>{SERVICE_PRIORITY_LABELS[s.priority]}</Badge></td>
                  <td className="px-4 py-3"><Badge color={STATUS_BADGE[s.status]}>{SERVICE_STATUS_LABELS[s.status]}</Badge></td>
                  <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">{s.points}</td>
                  <td className="px-4 py-3 text-slate-500">{formatDate(s.created_at)}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => openEdit(s)} className="sigep-icon-btn" title="Editar"><Pencil className="h-4 w-4" /></button>
                      {s.status !== 'cancelado' && (
                        <button onClick={() => setCancelTarget(s)} className="sigep-icon-btn sigep-icon-btn-danger" title="Cancelar serviço"><XCircle className="h-4 w-4" /></button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {completedSlice.length > 0 && (
                <tr className="border-b border-slate-200/80 bg-slate-50/40 dark:border-white/[0.06] dark:bg-white/[0.02]">
                  <td colSpan={8} className="px-4 py-2.5">
                    <div className="flex items-center gap-3">
                      <span className="h-px flex-1 bg-slate-200/80 dark:bg-white/[0.08]" aria-hidden="true" />
                      <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500/80" aria-hidden="true" />
                        Serviços concluídos
                      </span>
                      <span className="h-px flex-1 bg-slate-200/80 dark:bg-white/[0.08]" aria-hidden="true" />
                    </div>
                  </td>
                </tr>
              )}
              {completedSlice.map((s) => (
                <tr key={s.id} className="border-b border-slate-100 transition-colors last:border-0 hover:bg-slate-50/80 dark:border-white/[0.05] dark:hover:bg-white/[0.04]">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500/70" aria-hidden="true" />
                      <button onClick={() => navigate(`/servicos/${s.id}`)} className="font-mono text-xs font-medium text-brand-600 transition-colors hover:text-brand-700 hover:underline dark:text-brand-300 dark:hover:text-brand-200">{formatServiceCode(s.code)}</button>
                    </div>
                  </td>
                  <td className="px-4 py-3"><button onClick={() => navigate(`/servicos/${s.id}`)} className="text-left font-medium text-slate-900 transition-colors hover:text-brand-600 dark:text-white dark:hover:text-brand-300">{s.name}</button></td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{clients.find((c) => c.id === s.client_id)?.name ?? '—'}</td>
                  <td className="px-4 py-3"><Badge color={PRIORITY_BADGE[s.priority]}>{SERVICE_PRIORITY_LABELS[s.priority]}</Badge></td>
                  <td className="px-4 py-3"><Badge color={STATUS_BADGE[s.status]}>{SERVICE_STATUS_LABELS[s.status]}</Badge></td>
                  <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">{s.points}</td>
                  <td className="px-4 py-3 text-slate-500">{formatDate(s.created_at)}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => openEdit(s)} className="sigep-icon-btn" title="Editar"><Pencil className="h-4 w-4" /></button>
                      {s.status !== 'cancelado' && (
                        <button onClick={() => setCancelTarget(s)} className="sigep-icon-btn sigep-icon-btn-danger" title="Cancelar serviço"><XCircle className="h-4 w-4" /></button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filtered.length > 0 && (
          <div className="flex flex-col gap-3 border-t border-slate-200/80 px-4 py-3 dark:border-white/[0.07] sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Mostrando <span className="font-medium text-slate-700 dark:text-slate-200">{slice.length}</span> de <span className="font-medium text-slate-700 dark:text-slate-200">{filtered.length}</span> registros</span>
              <label className="flex items-center gap-2">
                <span>Por página</span>
                <select
                  value={perPage}
                  onChange={(e) => setPerPage(Number(e.target.value))}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none transition-[border-color,box-shadow] duration-200 focus:border-brand-400 focus:ring-2 focus:ring-brand-500/20 dark:border-white/[0.08] dark:bg-[#0B0B0F] dark:text-slate-200"
                >
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                </select>
              </label>
            </div>
            <div className="flex items-center gap-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">Página {clampedPage} de {pages}</p>
              <div className="flex gap-1">
                <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={clampedPage <= 1} className="sigep-icon-btn disabled:opacity-40" aria-label="Página anterior"><ChevronLeft className="h-4 w-4" /></button>
                <button onClick={() => setPage((p) => Math.min(pages, p + 1))} disabled={clampedPage >= pages} className="sigep-icon-btn disabled:opacity-40" aria-label="Próxima página"><ChevronRight className="h-4 w-4" /></button>
              </div>
            </div>
          </div>
        )}
      </>
      )}

      <Modal
        open={modalOpen}
        onClose={() => {
          if (quickClientOpen || quickCategoryOpen || quickSegmentOpen) return;
          requestClose();
        }}
        title={editing ? `Editar serviço ${formatServiceCode(editing.code)}` : 'Novo serviço'}
        size="xl"
        footer={
          <>
            <FormDraftStatus status={formDraft.status} className="mr-auto" />
            <button onClick={requestClose} className="sigep-btn-secondary">Cancelar</button>
            <button onClick={handleSave} disabled={saving} className="sigep-btn-primary disabled:opacity-60">{saving && <Loader2 className="h-4 w-4 animate-spin" />}{editing ? 'Salvar alterações' : 'Criar serviço'}</button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2"><Field label="Nome do serviço" required error={errors.name}><TextInput value={form.name} onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))} placeholder="Ex.: Instalação de rede no prédio A" /></Field></div>
          <Field label="Cliente">
            <div className="flex items-center gap-2">
              <Select searchable searchPlaceholder="Pesquisar cliente..." value={form.client_id} onChange={(e) => setForm((prev) => ({ ...prev, client_id: e.target.value }))} className="min-w-0 flex-1" placeholder="Selecione...">
                <option value="">Selecione...</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
              <button type="button" onClick={() => { if (!hasFormDraft(userId, 'services:quickClient')) quickClientDraft.setBaseline({ ...emptyQuickClient }); setQuickClientErrors({}); setQuickClientOpen(true); }} className="sigep-icon-btn h-9 w-9 shrink-0 rounded-xl border border-slate-200 bg-white text-slate-500 dark:border-white/10 dark:bg-white/[0.04]" aria-label="Cadastrar novo cliente" title="Cadastrar novo cliente"><Plus className="h-4 w-4" /></button>
            </div>
          </Field>
          <Field label="Categoria">
            <div className="flex items-center gap-2">
              <Select searchable searchPlaceholder="Pesquisar categoria..." value={form.category_id} onChange={(e) => setForm((prev) => ({ ...prev, category_id: e.target.value }))} className="min-w-0 flex-1" placeholder="Selecione...">
                <option value="">Selecione...</option>
                {categories.filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
              <button type="button" onClick={() => { setQuickCategoryError(''); setQuickCategoryOpen(true); }} className="sigep-icon-btn h-9 w-9 shrink-0 rounded-xl border border-slate-200 bg-white text-slate-500 dark:border-white/10 dark:bg-white/[0.04]" aria-label="Cadastrar nova categoria" title="Cadastrar nova categoria"><Plus className="h-4 w-4" /></button>
            </div>
          </Field>
          <div className="sm:col-span-2"><Field label="Localização / endereço"><TextInput value={form.address} onChange={(e) => setForm((prev) => ({ ...prev, address: e.target.value }))} placeholder="Endereço de execução do serviço" /></Field></div>
          <Field label="Pontuação" required error={errors.points}><TextInput type="number" min={0} value={form.points} onChange={(e) => setForm((prev) => ({ ...prev, points: e.target.value }))} /></Field>
          <Field label="Prioridade"><Select value={form.priority} onChange={(e) => setForm((prev) => ({ ...prev, priority: e.target.value as ServicePriority }))}>{Object.entries(SERVICE_PRIORITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Status"><Select value={form.status} onChange={(e) => setForm((prev) => ({ ...prev, status: e.target.value as ServiceStatus }))}>{Object.entries(SERVICE_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <div className="sm:col-span-2"><Field label="Descrição"><TextArea value={form.description} onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))} placeholder="Detalhe o escopo do serviço" /></Field></div>
          <div className="sm:col-span-2">
            <div className="mb-2 flex items-center justify-between gap-3">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Segmentos de trabalho</p>
              <button type="button" onClick={() => { setQuickSegmentError(''); setQuickSegmentOpen(true); }} className="sigep-icon-btn h-8 w-8 shrink-0 rounded-xl border border-slate-200 bg-white text-slate-500 dark:border-white/10 dark:bg-white/[0.04]" aria-label="Cadastrar novo segmento" title="Cadastrar novo segmento"><Plus className="h-4 w-4" /></button>
            </div>
            <div className="flex flex-wrap gap-2">
              {segments.map((sg) => {
                const selected = form.segment_ids.includes(sg.id);
                return (<button key={sg.id} type="button" onClick={() => setForm((prev) => ({ ...prev, segment_ids: prev.segment_ids.includes(sg.id) ? prev.segment_ids.filter((id) => id !== sg.id) : [...prev.segment_ids, sg.id] }))} className={cn('rounded-full border px-3 py-1.5 text-xs font-medium transition-all', selected ? 'border-brand-600 bg-brand-600 text-white shadow-[0_6px_16px_-8px_rgba(140,0,242,0.9)] dark:border-brand-500 dark:bg-brand-500' : 'border-slate-200 text-slate-600 hover:border-brand-300 hover:bg-brand-50/60 hover:text-brand-700 dark:border-white/10 dark:text-slate-300 dark:hover:border-brand-500/40 dark:hover:bg-brand-500/10 dark:hover:text-brand-200')}>{sg.name}</button>);
              })}
            </div>
            {demoMode && <p className="mt-3 rounded-xl border border-amber-200/80 bg-amber-50/80 px-3 py-2 text-xs text-amber-700 dark:border-amber-500/20 dark:bg-amber-500/[0.08] dark:text-amber-300">Modo demonstração: este registro será salvo apenas localmente no navegador, não no banco Supabase.</p>}
            {editing && form.points !== String(editing.points) && !demoMode && <p className="mt-3 rounded-xl border border-amber-200/80 bg-amber-50/80 px-3 py-2 text-xs text-amber-700 dark:border-amber-500/20 dark:bg-amber-500/[0.08] dark:text-amber-300">Atenção: alterar a pontuação não altera créditos já registrados. Os créditos existentes permanecem com o valor histórico.</p>}
          </div>
        </div>
      </Modal>

      <Modal
        open={quickClientOpen}
        onClose={requestCloseQuickClient}
        title="Cadastro rápido de cliente"
        size="lg"
      >
        <div className="space-y-4">
          <Field label="Nome do cliente" required error={quickClientErrors.name}>
            <TextInput
              autoFocus
              value={quickClient.name}
              onChange={(e) => setQuickClient((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="Nome ou razão social"
            />
          </Field>
          <Field label="Telefone (opcional)">
            <TextInput
              type="tel"
              value={quickClient.phone}
              onChange={(e) => setQuickClient((prev) => ({ ...prev, phone: e.target.value }))}
            />
          </Field>
          <Field label="E-mail (opcional)" error={quickClientErrors.email}>
            <TextInput
              type="email"
              value={quickClient.email}
              onChange={(e) => setQuickClient((prev) => ({ ...prev, email: e.target.value }))}
            />
          </Field>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
          <FormDraftStatus status={quickClientDraft.status} className="mr-auto" />
          <button type="button" onClick={requestCloseQuickClient} className="sigep-btn-secondary">Cancelar</button>
          <button type="button" onClick={handleQuickCreateClient} disabled={quickClientSaving} className="sigep-btn-primary !px-3 disabled:opacity-60">
            {quickClientSaving && <Loader2 className="h-4 w-4 animate-spin" />}Cadastrar cliente
          </button>
        </div>
      </Modal>

      <Modal
        open={quickCategoryOpen}
        onClose={requestCloseQuickCategory}
        title="Cadastro rápido de categoria"
        size="sm"
      >
        <div className="space-y-4">
          <Field label="Nome da categoria" required error={quickCategoryError}>
            <TextInput
              autoFocus
              value={quickCategoryName}
              onChange={(e) => setQuickCategoryName(e.target.value)}
              placeholder="Ex.: Instalação, Manutenção, Infraestrutura"
            />
          </Field>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
          <FormDraftStatus status={quickCategoryDraft.status} className="mr-auto" />
          <button type="button" onClick={requestCloseQuickCategory} className="sigep-btn-secondary">Cancelar</button>
          <button type="button" onClick={handleQuickCreateCategory} disabled={quickCategorySaving} className="sigep-btn-primary !px-3 disabled:opacity-60">
            {quickCategorySaving && <Loader2 className="h-4 w-4 animate-spin" />}Cadastrar categoria
          </button>
        </div>
      </Modal>

      <Modal
        open={quickSegmentOpen}
        onClose={requestCloseQuickSegment}
        title="Cadastro rápido de segmento"
        size="sm"
      >
        <div className="space-y-4">
          <Field label="Nome do segmento" required error={quickSegmentError}>
            <TextInput
              autoFocus
              value={quickSegmentName}
              onChange={(e) => setQuickSegmentName(e.target.value)}
              placeholder="Ex.: Elétrica, Hidráulica, Acabamento"
            />
          </Field>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
          <FormDraftStatus status={quickSegmentDraft.status} className="mr-auto" />
          <button type="button" onClick={requestCloseQuickSegment} className="sigep-btn-secondary">Cancelar</button>
          <button type="button" onClick={handleQuickCreateSegment} disabled={quickSegmentSaving} className="sigep-btn-primary !px-3 disabled:opacity-60">
            {quickSegmentSaving && <Loader2 className="h-4 w-4 animate-spin" />}Cadastrar segmento
          </button>
        </div>
      </Modal>

      <ConfirmDialog open={!!cancelTarget} title="Cancelar serviço" message={`Para confirmar o cancelamento do serviço "${cancelTarget?.name}", digite CANCELAR abaixo. Os créditos de pontos já registrados não são removidos.`} confirmLabel="Confirmar cancelamento" danger onConfirm={handleCancelService} onCancel={requestCloseCancel}>
        <Field label="Digite CANCELAR para confirmar"><TextInput value={cancelConfirmText} onChange={(e) => setCancelConfirmText(e.target.value)} placeholder="CANCELAR" /></Field>
      </ConfirmDialog>
    </div>
  );
}
