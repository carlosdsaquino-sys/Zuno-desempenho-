import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, CalendarDays, HardHat, Pencil, Plus, Users, MapPin, Building2,
  AlertTriangle, CheckCircle2, Trophy, History, Loader2, ShieldAlert, ShieldCheck,
} from 'lucide-react';import { supabase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { logAction } from '@/services/audit';
import { updateServiceField } from '@/services/serviceFields';
import {
  Badge, ConfirmDialog, EmptyState, Field, Modal, Select, Spinner, TextArea, TextInput,
} from '@/components/ui';
import { Reveal } from '@/components/Reveal';
import { formatDate, formatDateTime, formatServiceCode, todayISO } from '@/lib/utils';
import {
  SERVICE_PRIORITY_LABELS, SERVICE_STATUS_LABELS,
  type Category, type Client, type Occurrence, type PointCredit, type Segment,
  type Service, type ServiceStatus, type Team, type Technician, type Visit, type VisitTechnician,
} from '@/lib/types';
import { demoInsert, demoList, demoUpdate } from '@/lib/demoStore';
import { confirmDiscardChanges, hasFormDraft, useFormDraft } from '@/lib/useFormDraft';
import { FormDraftStatus } from '@/components/FormDraftStatus';

const STATUS_BADGE: Record<ServiceStatus, 'gray' | 'blue' | 'amber' | 'green' | 'red'> = {
  aguardando: 'gray',
  em_andamento: 'blue',
  pausado: 'amber',
  concluido: 'green',
  cancelado: 'red',
};

interface VisitForm {
  visit_date: string;
  team_id: string;
  segment_id: string;
  activities: string;
  notes: string;
  technician_ids: string[];
}

export function ServiceDetails() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { session, profile, notify, demoMode } = useApp();

  const [service, setService] = useState<Service | null>(null);
  const [client, setClient] = useState<Client | null>(null);
  const [category, setCategory] = useState<Category | null>(null);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [serviceSegmentIds, setServiceSegmentIds] = useState<string[]>([]);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [visitTechs, setVisitTechs] = useState<Record<string, string[]>>({});
  const [credits, setCredits] = useState<PointCredit[]>([]);
  const [occurrences, setOccurrences] = useState<Occurrence[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [creator, setCreator] = useState<string>('');
  const [statusHistory, setStatusHistory] = useState<{ created_at: string; details: Record<string, unknown> }[]>([]);
  const [loading, setLoading] = useState(true);

  const emptyVisit: VisitForm = { visit_date: todayISO(), team_id: '', segment_id: '', activities: '', notes: '', technician_ids: [] };
  const recordId = id ?? 'unknown';
  const [visitModal, setVisitModal, visitModalDraft] = useFormDraft(`service-details:${recordId}:visitModal`, false);
  const [visitForm, setVisitForm, visitFormDraft] = useFormDraft<VisitForm>(`service-details:${recordId}:visit`, emptyVisit);
  const [visitErrors, setVisitErrors] = useState<Partial<Record<keyof VisitForm, string>>>({});
  const [savingVisit, setSavingVisit] = useState(false);
  const [editModal, setEditModal, editModalDraft] = useFormDraft(`service-details:${recordId}:editModal`, false);
  const [editStatus, setEditStatus, editStatusDraft] = useFormDraft<ServiceStatus>(`service-details:${recordId}:editStatus`, 'aguardando');
  const [editPoints, setEditPoints, editPointsDraft] = useFormDraft(`service-details:${recordId}:editPoints`, '0');
  const [creditWarn, setCreditWarn] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [finishModalOpen, setFinishModalOpen] = useState(false);
  const [finishing, setFinishing] = useState(false);

  const loadStatusHistory = useCallback(async (serviceId: string) => {
    if (demoMode) { setStatusHistory([]); return; }
    const { data: hist } = await supabase
      .from('audit_logs')
      .select('created_at, details')
      .eq('entity', 'service')
      .eq('entity_id', serviceId)
      .order('created_at', { ascending: false })
      .limit(10);
    setStatusHistory((hist ?? []) as { created_at: string; details: Record<string, unknown> }[]);
  }, [demoMode]);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    if (demoMode) {
      const svc = demoList<Service>('services').find((x) => x.id === id) || null;
      if (!svc) { setLoading(false); notify('error', 'Serviço não encontrado.'); return; }
      setService(svc);
      const clients = demoList<Client>('clients');
      const cats = demoList<Category>('categories');
      const segs = demoList<Segment>('segments');
      const allVisits = demoList<Visit>('visits').filter((v) => v.service_id === id).sort((a,b)=> b.visit_date.localeCompare(a.visit_date));
      const allCredits = demoList<PointCredit>('point_credits').filter((c) => c.service_id === id);
      const allOcc = demoList<Occurrence>('occurrences').filter((o) => o.service_id === id && !o.deleted_at).sort((a,b)=> (b.created_at||'').localeCompare(a.created_at||''));
      const tms = demoList<Team>('teams');
      const techs = demoList<Technician>('technicians');
      const ss = demoList<{service_id:string;segment_id:string}>('service_segments').filter((r)=>r.service_id===id);
      setClient(clients.find((c)=>c.id===svc.client_id) ?? null);
      setCategory(cats.find((c)=>c.id===svc.category_id) ?? null);
      setCreator('');
      setSegments(segs);
      setServiceSegmentIds(ss.map((r)=>r.segment_id));
      setVisits(allVisits);
      const vtRows = demoList<VisitTechnician & {visit_id:string;technician_id:string}>('visit_technicians').filter((r)=> allVisits.some(v=>v.id===r.visit_id));
      const map: Record<string,string[]> = {};
      for (const row of vtRows) (map[row.visit_id] ??= []).push(row.technician_id);
      setVisitTechs(map);
      setCredits(allCredits);
      setOccurrences(allOcc);
      setTeams(tms);
      setTechnicians(techs);
      setStatusHistory([]);
      setLoading(false);
      return;
    }
    const [svcRes, segRes, visitRes, creditRes, occRes, teações, techRes, ssRes] = await Promise.all([
      supabase.from('services').select('*').eq('id', id).maybeSingle(),
      supabase.from('segments').select('*').order('name'),
      supabase.from('visits').select('*').eq('service_id', id).order('visit_date', { ascending: false }),
      supabase.from('point_credits').select('*').eq('service_id', id),
      supabase.from('occurrences').select('*').eq('service_id', id).is('deleted_at', null).order('created_at', { ascending: false }),
      supabase.from('teams').select('*').order('name'),
      supabase.from('technicians').select('*').order('name'),
      supabase.from('service_segments').select('segment_id').eq('service_id', id),
    ]);
    if (!svcRes.data) {
      setLoading(false);
      notify('error', 'Serviço não encontrado.');
      return;
    }
    const svc = svcRes.data as Service;
    setService(svc);
    if (svc.client_id) {
      const { data: c } = await supabase.from('clients').select('*').eq('id', svc.client_id).maybeSingle();
      setClient((c as Client) ?? null);
    } else setClient(null);
    if (svc.category_id) {
      const { data: c } = await supabase.from('categories').select('*').eq('id', svc.category_id).maybeSingle();
      setCategory((c as Category) ?? null);
    } else setCategory(null);
    if (svc.created_by) {
      const { data: p } = await supabase.from('profiles').select('name').eq('id', svc.created_by).maybeSingle();
      setCreator((p as { name: string } | null)?.name ?? '');
    }
    setSegments((segRes.data ?? []) as Segment[]);
    setServiceSegmentIds(((ssRes.data ?? []) as { segment_id: string }[]).map((x) => x.segment_id));
    const visitList = (visitRes.data ?? []) as Visit[];
    setVisits(visitList);
    if (visitList.length > 0) {
      const { data: vt } = await supabase
        .from('visit_technicians')
        .select('visit_id, technician_id')
        .in('visit_id', visitList.map((v) => v.id));
      const map: Record<string, string[]> = {};
      for (const row of (vt ?? []) as VisitTechnician[]) {
        (map[row.visit_id] ??= []).push(row.technician_id);
      }
      setVisitTechs(map);
    } else setVisitTechs({});
    setCredits((creditRes.data ?? []) as PointCredit[]);
    setOccurrences((occRes.data ?? []) as Occurrence[]);
    setTeams((teações.data ?? []) as Team[]);
    setTechnicians((techRes.data ?? []) as Technician[]);
    await loadStatusHistory(id);
    setLoading(false);
  }, [id, notify, demoMode, loadStatusHistory]);

  useEffect(() => {
    load();
  }, [load]);

  const teamName = (teamId: string | null) => teams.find((t) => t.id === teamId)?.name ?? '—';
  const techName = (techId: string) => technicians.find((t) => t.id === techId)?.name ?? '—';
  const segmentName = (segId: string | null) => segments.find((s) => s.id === segId)?.name ?? '—';

  const userId = session?.user.id ?? '';
  const openVisitModal = () => {
    const key = `service-details:${recordId}:visit`;
    if (!hasFormDraft(userId, key)) {
      const loaded: VisitForm = { visit_date: todayISO(), team_id: '', segment_id: serviceSegmentIds[0] ?? '', activities: '', notes: '', technician_ids: [] };
      setVisitForm(loaded); visitFormDraft.setBaseline(loaded);
    }
    setVisitErrors({}); setVisitModal(true);
  };
  const requestloseVisit = async () => {
    if (!(await confirmDiscardChanges(visitFormDraft.isDirty))) return;
    visitFormDraft.discardDraft(emptyVisit); visitModalDraft.clearDraft(); setVisitErrors({}); setVisitModal(false);
  };

  const saveVisit = async () => {
    const errs: Partial<Record<keyof VisitForm, string>> = {};
    if (!visitForm.team_id) errs.team_id = 'Selecione aà equipe responsável.';
    if (!visitForm.segment_id) errs.segment_id = 'Selecione o segmento trabalhado.';
    if (!visitForm.activities.trim()) errs.activities = 'Descreva as atividades realizadas.';
    setVisitErrors(errs);
    if (Object.values(errs).some(Boolean) || !profile || !service) return;

    setSavingVisit(true);
    const finishSave = () => { visitFormDraft.clearDraft(); visitModalDraft.clearDraft(); setVisitModal(false); };
    if (demoMode) {
      const visitId = crypto.randomUUID();
      demoInsert<Visit>('visits', { id: visitId, service_id: service.id, visit_date: visitForm.visit_date, team_id: visitForm.team_id, segment_id: visitForm.segment_id, activities: visitForm.activities.trim(), notes: visitForm.notes.trim(), created_by: null, created_at: new Date().toISOString() } as unknown as Visit);
      for (const techId of visitForm.technician_ids) demoInsert<{id?:string;visit_id:string;technician_id:string}>('visit_technicians', { id: crypto.randomUUID(), visit_id: visitId, technician_id: techId });
      const existing = demoList<PointCredit>('point_credits').find((c)=>c.service_id===service.id && c.team_id===visitForm.team_id);
      if (!existing) demoInsert<PointCredit>('point_credits', { id: crypto.randomUUID(), service_id: service.id, team_id: visitForm.team_id, points: service.points, credit_date: visitForm.visit_date, created_by: null, created_at: new Date().toISOString() } as unknown as PointCredit);
      if (service.status === 'aguardando') demoUpdate<Service>('services', service.id, { status: 'em_andamento' } as Partial<Service>);
      setSavingVisit(false); finishSave();
      notify('info', 'Visita registrada localmente (modo demonstração). Crédito aplicado uma única vez porà equipe/serviço, conforme regra.');
      load();
      return;
    }
    const { data: visitId, error } = await supabase.rpc('register_visit', {
      p_service_id: service.id,
      p_team_id: visitForm.team_id,
      p_segment_id: visitForm.segment_id,
      p_visit_date: visitForm.visit_date,
      p_activities: visitForm.activities.trim(),
      p_notes: visitForm.notes.trim(),
      p_technician_ids: visitForm.technician_ids,
    });
    if (error || !visitId) {
      setSavingVisit(false);
      notify('error', 'Não foi possível registrar a visita. Verifique os dados e tente novamente.');
      return;
    }
    await logAction('create', 'visit', String(visitId), { service_id: service.id }, profile.email);
    setSavingVisit(false); finishSave();
    notify('success', 'Visita registrada. Pontos creditados casão fosse a primeira visita da equipe nesta serviço.');
    load();
  };

  const handleSaveVisit = async () => {
    try { await saveVisit(); }
    catch { notify('error', 'Não foi possível registrar a visita. O rascunão foi preservado.'); }
    finally { setSavingVisit(false); }
  };

  const openEdit = () => {
    if (!service) return;
    if (!hasFormDraft(userId, `service-details:${recordId}:editStatus`)) setEditStatus(service.status);
    if (!hasFormDraft(userId, `service-details:${recordId}:editPoints`)) setEditPoints(String(service.points));
    setCreditWarn(false); setEditModal(true);
  };
  const requestloseEdit = async () => {
    const hasChanges = editStatusDraft.isDirty || editPointsDraft.isDirty;
    if (!(await confirmDiscardChanges(hasChanges))) return;
    editStatusDraft.discardDraft(service?.status ?? 'aguardando'); editPointsDraft.discardDraft(String(service?.points ?? 0)); editModalDraft.clearDraft(); setEditModal(false);
  };

  const saveEdit = async () => {
    if (!service || !profile) return;
    setSavingEdit(true);
    const finishSave = () => { editStatusDraft.clearDraft(); editPointsDraft.clearDraft(); editModalDraft.clearDraft(); setEditModal(false); };
    if (demoMode) {
      demoUpdate<Service>('services', service.id, { status: editStatus, points: Number(editPoints) || 0 } as Partial<Service>);
      setSavingEdit(false); finishSave(); notify('info', 'Serviço atualizado localmente (modo demonstração). Créditos históricos não são alterados.'); await load(); return;
    }
    const { data, error } = await supabase
      .from('services')
      .update({ status: editStatus, points: Number(editPoints) || 0 })
      .eq('id', service.id).select('id').single();
    if (error || !data) { setSavingEdit(false); notify('error', 'Não foi possível atualizar o serviço. O rascunão foi preservado.'); return; }
    await logAction('update', 'service', service.id, { status: editStatus, points: Number(editPoints) }, profile.email);
    setSavingEdit(false); finishSave(); notify('success', 'Serviço atualizado.'); await load();
  };
  const handleSaveEdit = async () => {
    try { await saveEdit(); }
    catch { notify('error', 'Não foi possível atualizar o serviço. O rascunão foi preservado.'); }
    finally { setSavingEdit(false); }
  };

  /** Reutiliza a mesma atualização de status usada no painel; não altera pontos, visitas nem créditos. */
  const handleFinishService = async () => {
    if (!service || !profile || finishing || service.status === 'concluido') return;
    setFinishing(true);
    try {
      const updated = await updateServiceField(service, 'status', 'concluido', {
        demoMode,
        userId: profile.id,
        userEmail: profile.email,
      });
      setService(updated);
      setFinishModalOpen(false);
      notify('success', demoMode
        ? 'Serviço marcado como concluído localmente (modo demonstração).'
        : 'Serviço concluído com sucesso.');
      void loadStatusHistory(service.id);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Não foi possível concluir o serviço.');
    } finally {
      setFinishing(false);
    }
  };

  if (loading) return <Spinner label="Carregando serviço..." />;
  if (!service) {
    return (
      <div className="sigep-panel">
        <EmptyState icon={<AlertTriangle className="h-6 w-6" />} title="Serviço não encontrado" />
      </div>
    );
  }

  const totalCredits = credits.reduce((a, c) => a + c.points, 0);
  const totalDeducted = occurrences.reduce((a, o) => a + o.points_deducted, 0);
  const balance = totalCredits - totalDeducted;
  const participatingTeams = [...new Set(credits.map((c) => c.team_id))];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <button
            onClick={() => navigate('/servicos')}
            className="sigep-btn-secondary !h-9 !w-9 shrink-0 !rounded-xl !p-0"
            aria-label="Voltar para serviços"
            title="Voltar para serviços"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <Reveal className="min-w-0">
            <p className="sigep-eyebrow">Serviço {formatServiceCode(service.code)}</p>
            <h1 className="mt-1 truncaté text-2xl font-semibold tracking-tight text-slate-900 dark:text-white sm:text-[28px]">{service.name}</h1>
            <p className="mt-1 truncaté text-xs text-slate-500 dark:text-slate-400">
              {client?.name ?? 'Sem cliente'}
              {category?.name ? ` · ${category.name}` : ''}
              {` · criado em ${formatDate(service.created_at)}`}
            </p>
          </Reveal>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge color={STATUS_BADGE[service.status]}>
            {service.status === 'concluido' && <CheckCircle2 className="mr-1 h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />}
            {SERVICE_STATUS_LABELS[service.status]}
          </Badge>
          <Badge color={service.priority === 'urgente' ? 'red' : service.priority === 'alta' ? 'orange' : service.priority === 'media' ? 'yellow' : 'green'}>
            {SERVICE_PRIORITY_LABELS[service.priority]}
          </Badge>
          {!!profile && service.status !== 'concluido' && (
            <button type="button" onClick={() => setFinishModalOpen(true)} className="sigep-btn-success" title="Finalizar ordem de serviço">
              <CheckCircle2 className="h-4 w-4" /> Finalizar serviço
            </button>
          )}
          <button onClick={openEdit} className="sigep-btn-secondary">
            <Pencil className="h-4 w-4" /> Editar
          </button>
        </div>
      </div>

      {/* Summary cards */}
      <Reveal className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" delay={45}>
        <SummaryCard icon={Trophy} label="Pontos do serviço" value={`${service.points} pts`} tone="teal" />
        <SummaryCard icon={Trophy} label="Créditos registrados" value={`${totalCredits} pts`} tone="emerald" />
        <SummaryCard icon={AlertTriangle} label="Descontos" value={`${totalDeducted} pts`} tone="red" />
        <SummaryCard icon={Trophy} label="Saldo" value={`${balance} pts`} tone="sky" />
      </Reveal>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Left: info + teams */}
        <Reveal className="space-y-6 xl:col-span-1" delay={80}>
          <Section title="Informações gerais">
            <dl className="space-y-2.5 text-sm">
              <InfoRow icon={Building2} label="Cliente" value={client?.name ?? '—'} />
              <InfoRow icon={MapPin} label="Endereço" value={service.address || '—'} />
              <InfoRow icon={History} label="Categoria" value={category?.name ?? '—'} />
              <InfoRow icon={CalendarDays} label="Criado em" value={formatDateTime(service.created_at)} />
              <InfoRow icon={Users} label="Responsável pelo cadastro" value={creator || '—'} />
            </dl>
            {service.description && (
              <p className="mt-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-sm leading-relaxed text-slate-600 dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-slate-300">
                {service.description}
              </p>
            )}
            {serviceSegmentIds.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {serviceSegmentIds.map((sid) => (
                  <Badge key={sid} color="violet">{segmentName(sid)}</Badge>
                ))}
              </div>
            )}
          </Section>

          <Section title={`Equipes participações (${participatingTeams.length})`}>
            {participatingTeams.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">Nenhuma equipe trabalhou nesta serviço ainda.</p>
            ) : (
              <ul className="space-y-2">
                {participatingTeams.map((tid) => {
                  const credit = credits.find((c) => c.team_id === tid);
                  return (
                    <li key={tid} className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/50 px-3 py-2 dark:border-white/[0.06] dark:bg-white/[0.02]">
                      <span className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-white">
                        <HardHat className="h-4 w-4 text-brand-600 dark:text-brand-300" /> {teamName(tid)}
                      </span>
                      <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                        +{credit?.points ?? 0} pts
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>

          <Section title="Histórico de alterações">
            {statusHistory.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">Sem alterações registradas.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {statusHistory.map((h, i) => (
                  <li key={i} className="flex gap-2 text-slate-600 dark:text-slate-300">
                    <span className="text-slate-400 whitespace-nowrap">{formatDateTime(h.created_at)}</span>
                    <span>
                      {typeof h.details.status === 'string' ? `Status alterado para ${SERVICE_STATUS_LABELS[h.details.status as ServiceStatus] ?? h.details.status}` : 'Registro atualizado'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </Reveal>

        {/* Right: visits + occurrences */}
        <Reveal className="space-y-6 xl:col-span-2" delay={120}>
          <Section
            title={`Visitas (${visits.length})`}
            action={
              service.status !== 'cancelado' ? (
                <button
                  onClick={openVisitModal}
                  className="sigep-btn-primary !px-3 !py-1.5 !text-xs"
                >
                  <Plus className="h-3.5 w-3.5" /> Registrar visita
                </button>
              ) : undefined
            }
          >
            {visits.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Nenhuma visita registrada. A primeira visita move o serviço de "Aguardando" para "Em andamento" e credita os pontos à equipe.
              </p>
            ) : (
              <ul className="space-y-3">
                {visits.map((v) => (
                  <li key={v.id} className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-4 transition-colors hover:border-brand-200/80 dark:border-white/[0.07] dark:bg-white/[0.02] dark:hover:border-brand-500/25">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-900 dark:text-white">
                        <CalendarDays className="h-4 w-4 text-brand-600 dark:text-brand-300" /> {formatDate(v.visit_date)}
                        <span className="text-slate-300 dark:text-slate-600">|</span>
                        <HardHat className="h-4 w-4 text-brand-600 dark:text-brand-300" /> {teamName(v.team_id)}
                        <span className="text-slate-300 dark:text-slate-600">|</span>
                        <Badge color="violet">{segmentName(v.segment_id)}</Badge>
                      </div>
                    </div>
                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{v.activities}</p>
                    {v.notes && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Obs.: {v.notes}</p>}
                    {(visitTechs[v.id]?.length ?? 0) > 0 && (
                      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                        Técnicos: {visitTechs[v.id].map(techName).join(', ')}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title={`Ocorrências (${occurrences.length})`}>
            {occurrences.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Nenhuma ocorrência registrada para está serviço.
              </p>
            ) : (
              <ul className="space-y-3">
                {occurrences.map((o) => (
                  <li key={o.id} className="rounded-xl border border-red-200/80 bg-red-50/50 p-4 dark:border-red-500/20 dark:bg-red-500/[0.06]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-white">
                        <AlertTriangle className="h-4 w-4 text-red-500" />
                        {formatDate(o.occurred_date)}
                        <Badge color="violet">{segmentName(o.segment_id)}</Badge>
                        <Badge color="red">{teamName(o.team_id)}</Badge>
                      </div>
                      <span className="text-sm font-bold text-red-600 dark:text-red-400">−{o.points_deducted} pts</span>
                    </div>
                    <p className="mt-2 text-sm text-slate-700 dark:text-slate-200">{o.description}</p>
                    {o.justification && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Justificativa: {o.justification}</p>}
                    <p className="mt-2 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                      {o.within_warranty ? <ShieldAlert className="h-3.5 w-3.5 text-amber-500" /> : <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />}
                      {o.within_warranty ? 'Dentro da garantia de 30 dias' : 'Fora da garantia de 30 dias'}
                      {' · '}
                      Registrada em {formatDateTime(o.created_at)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </Reveal>
      </div>

      {/* Visit modal */}
      <Modal open={visitModal} onClose={requestloseVisit} title="Registrar visita" wide>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Data da visita" required>
            <TextInput type="date" value={visitForm.visit_date} onChange={(e) => setVisitForm((prev) => ({ ...prev, visit_date: e.target.value }))} />
          </Field>
          <Field label="Equipe responsável" required error={visitErrors.team_id}>
            <Select searchable searchPlaceholder="Pesquisar equipe..." value={visitForm.team_id} onChange={(e) => setVisitForm((prev) => ({ ...prev, team_id: e.target.value }))} placeholder="Selecione...">
              <option value="">Selecione...</option>
              {teams.filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </Field>
          <Field label="Segmento trabalhado" required error={visitErrors.segment_id}>
            <Select value={visitForm.segment_id} onChange={(e) => setVisitForm((prev) => ({ ...prev, segment_id: e.target.value }))}>
              <option value="">Selecione...</option>
              {segments.filter((s) => s.active || serviceSegmentIds.includes(s.id)).map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Técnicos participações">
            <div className="max-h-32 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-2 dark:border-white/10">
              {technicians.filter((t) => t.active).length === 0 && (
                <p className="px-1 text-xs text-slate-400">Nenhum técnico ativo cadastrado.</p>
              )}
              {technicians.filter((t) => t.active).map((t) => (
                <label key={t.id} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={visitForm.technician_ids.includes(t.id)}
                    onChange={() =>
                      setVisitForm((prev) => ({
                        ...prev,
                        technician_ids: prev.technician_ids.includes(t.id)
                          ? prev.technician_ids.filter((x) => x !== t.id)
                          : [...prev.technician_ids, t.id],
                      }))
                    }
                    className="rounded accent-brand-500"
                  />
                  {t.name}
                </label>
              ))}
            </div>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Descrição das atividades realizadas" required error={visitErrors.activities}>
              <TextArea value={visitForm.activities} onChange={(e) => setVisitForm((prev) => ({ ...prev, activities: e.target.value }))} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Observações">
              <TextArea value={visitForm.notes} onChange={(e) => setVisitForm((prev) => ({ ...prev, notes: e.target.value }))} />
            </Field>
          </div>
          <div className="sm:col-span-2 rounded-xl border border-brand-200/70 bg-brand-50/80 p-3 text-xs leading-relaxed text-brand-800 dark:border-brand-500/20 dark:bg-brand-500/[0.08] dark:text-brand-200">
            A primeira visitaçõestá equipe nesta serviço credita integralmente a pontuação do serviço ({service.points} pts).
            Visitas posteriores daçõesmaà equipe não geram pontos adicionais. A visita não credencia pontuação por si só —
            o crédito é porà equipe/serviço.
          </div>
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
          <FormDraftStatus status={visitFormDraft.status} className="mr-auto" />
          <button onClick={requestloseVisit} className="sigep-btn-secondary">
            Cancelar
          </button>
          <button
            onClick={handleSaveVisit}
            disabled={savingVisit}
            className="sigep-btn-primary disabled:opacity-60"
          >
            {savingVisit && <Loader2 className="h-4 w-4 animate-spin" />}
            Registrar visita
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={finishModalOpen}
        kind="success"
        title="Finalizar esta ordem de serviço?"
        message="Tem certeza de que deseja marcar esta ordem de serviço como concluída? Essa ação atualizará o status da OS."
        confirmLabel="Confirmar finalização"
        cancelLabel="Cancelar"
        busy={finishing}
        onConfirm={() => { void handleFinishService(); }}
        onCancel={() => { if (!finishing) setFinishModalOpen(false); }}
      />

      {/* Edit modal */}
      <Modal open={editModal} onClose={requestloseEdit} title={`Editar ${formatServiceCode(service.code)}`}>
        <div className="space-y-4">
          <Field label="Status">
            <Select value={editStatus} onChange={(e) => setEditStatus(e.target.value as ServiceStatus)}>
              {Object.entries(SERVICE_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <Field label="Pontuação do serviço">
            <TextInput
              type="number"
              min={0}
              value={editPoints}
              onChange={(e) => {
                setEditPoints(e.target.value);
                setCreditWarn(Number(e.target.value) !== service.points);
              }}
            />
          </Field>
          {creditWarn && (
            <p className="rounded-xl border border-amber-200/80 bg-amber-50/80 px-3 py-2 text-xs leading-relaxed text-amber-700 dark:border-amber-500/20 dark:bg-amber-500/[0.08] dark:text-amber-300">
              Alterar a pontuação não altera créditos já registrados. Os créditos existentes mantêm o valor histórico de quando foram lançados.
            </p>
          )}
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Para alterar nome, cliente, categoria, descrição, prioridade e segmentos, use "Editar" na lista de serviços.
          </p>
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
          <FormDraftStatus status={editPointsDraft.status} className="mr-auto" />
          <button onClick={requestloseEdit} className="sigep-btn-secondary">
            Cancelar
          </button>
          <button
            onClick={handleSaveEdit}
            disabled={savingEdit}
            className="sigep-btn-primary disabled:opacity-60"
          >
            {savingEdit && <Loader2 className="h-4 w-4 animate-spin" />}
            Salvar
          </button>
        </div>
      </Modal>
    </div>
  );
}

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="sigep-panel p-5">
      <div className="flex items-center justify-between gap-2 mb-4">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">{title}</h2>
        {action}
      </div>
      {children}
    </div>
  );
}

function InfoRow({ icon: Icon, label, value }: { icon: typeof Building2; label: string; value: string }) {
  return (
    <div className="flex items-start gap-2">
      <Icon className="h-4 w-4 mt-0.5 text-slate-400 shrink-0" />
      <div className="min-w-0">
        <dt className="text-xs text-slate-400">{label}</dt>
        <dd className="text-sm text-slate-900 dark:text-white break-words">{value}</dd>
      </div>
    </div>
  );
}

const TONE: Record<string, string> = {
  teal: 'border-brand-200/80 bg-brand-50 text-brand-600 dark:border-brand-500/25 dark:bg-brand-500/10 dark:text-brand-300',
  emerald: 'border-emerald-200/80 bg-emerald-50 text-emerald-600 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300',
  red: 'border-red-200/80 bg-red-50 text-red-600 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-400',
  sky: 'border-sky-200/80 bg-sky-50 text-sky-600 dark:border-sky-500/25 dark:bg-sky-500/10 dark:text-sky-300',
};

function SummaryCard({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: typeof Trophy;
  label: string;
  value: string;
  tone: string;
}) {
  return (
    <div className="sigep-panel sigep-panel-hover flex items-center gap-3 p-4">
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${TONE[tone]}`}>
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <p className="truncaté text-[10px] font-medium uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500">{label}</p>
        <p className="mt-0.5 text-lg font-semibold tabular-nums text-slate-900 dark:text-white">{value}</p>
      </div>
    </div>
  );
}
