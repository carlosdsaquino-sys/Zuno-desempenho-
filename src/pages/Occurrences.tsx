import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle, Plus, Search, Loader2, ShieldAlert, ShieldCheck, Info,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { logAction } from '@/services/audit';
import {
  Badge, ConfirmDialog, EmptyState, Field, Modal, PageHeader, Select, Spinner, TextArea, TextInput,
} from '@/components/ui';
import { formatDate, formatDateTime, formatServiceCode, todayISO, downloadCSV } from '@/lib/utils';
import {
  type Occurrence, type Segment, type Service, type Team, type ResponsibilityInfo,
} from '@/lib/types';
import { demoInsert, demoList } from '@/lib/demoStore';
import { confirmDiscardChanges, hasFormDraft, useFormDraft } from '@/lib/useFormDraft';
import { FormDraftStatus } from '@/components/FormDraftStatus';

interface OccForm {
  service_id: string;
  segment_id: string;
  occurred_date: string;
  description: string;
  justification: string;
  points_deducted: string;
}

export function OccurrencesPage() {
  const { session, profile, notify, demoMode } = useApp();
  const navigate = useNavigate();
  const [occurrences, setOccurrences] = useState<Occurrence[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useFormDraft('occurrences:search', '');
  const [fService, setFService] = useFormDraft('occurrences:fService', '');
  const [fSegment, setFSegment] = useFormDraft('occurrences:fSegment', '');
  const [fTeam, setFTeam] = useFormDraft('occurrences:fTeam', '');

  const [modalOpen, setModalOpen, modalOpenDraft] = useFormDraft('occurrences:new:modalOpen', false);
  const emptyForm: OccForm = { service_id: '', segment_id: '', occurred_date: todayISO(), description: '', justification: '', points_deducted: '' };
  const [form, setForm, formDraft] = useFormDraft<OccForm>('occurrences:new:form', emptyForm);
  const [errors, setErrors] = useState<Partial<Record<keyof OccForm, string>>>({});
  const [checking, setChecking] = useState(false);
  const [responsibility, setResponsibility] = useState<ResponsibilityInfo | null>(null);
  const [submitKey, , submitKeyDraft] = useFormDraft('occurrences:new:submitKey', crypto.randomUUID());
  const [confirmOpen, setConfirmOpen, confirmOpenDraft] = useFormDraft('occurrences:new:confirmOpen', false);

  const load = useCallback(async () => {
    setLoading(true);
    if (demoMode) {
      setOccurrences(demoList<Occurrence>('occurrences'));
      setServices(demoList<Service>('services'));
      setSegments(demoList<Segment>('segments'));
      setTeams(demoList<Team>('teams'));
      setLoading(false);
      return;
    }
    const [occ, svcs, segs, tms] = await Promise.all([
      supabase.from('occurrences').select('*').order('created_at', { ascending: false }),
      supabase.from('services').select('id, code, name, status').order('name'),
      supabase.from('segments').select('*').order('name'),
      supabase.from('teams').select('*').order('name'),
    ]);
    setOccurrences((occ.data ?? []) as Occurrence[]);
    setServices((svcs.data ?? []) as Service[]);
    setSegments((segs.data ?? []) as Segment[]);
    setTeams((tms.data ?? []) as Team[]);
    setLoading(false);
  }, [demoMode]);

  useEffect(() => {
    load();
  }, [load]);

  // Identify responsible team for the segment based on last execution before occurrence (30-day warranty rule).
  // In demo mode (no authenticated DB session) we mirror the rule locally using demo visits.
  const checkResponsibility = useCallback(async (serviceId: string, segmentId: string, date: string) => {
    if (!serviceId || !segmentId || !date) { setResponsibility(null); return; }
    if (demoMode) {
      const visits = demoList<{ id: string; service_id: string; segment_id: string | null; team_id: string; visit_date: string }>('visits')
        .filter((v) => v.service_id === serviceId && v.segment_id === segmentId && v.visit_date <= date)
        .sort((a, b) => b.visit_date.localeCompare(a.visit_date));
      const last = visits[0];
      if (!last) { setResponsibility({ found: false, reason: 'no_execution' }); return; }
      const days = Math.floor((new Date(date).getTime() - new Date(last.visit_date).getTime()) / 86400000);
      const warrantyEnd = new Date(new Date(last.visit_date).getTime() + 30 * 86400000).toISOString().slice(0, 10);
      setResponsibility({ found: true, visit_id: last.id, visit_date: last.visit_date, team_id: last.team_id, warranty_end: warrantyEnd, within_warranty: days <= 30, days_since_execution: days, other_teams_in_warranty: [] });
      return;
    }
    setChecking(true);
    const { data, error } = await supabase.rpc('identify_responsible_team', { p_service_id: serviceId, p_segment_id: segmentId, p_occurrence_date: date });
    setChecking(false);
    if (error) { setResponsibility(null); return; }
    setResponsibility((data as unknown as ResponsibilityInfo) ?? null);
  }, [demoMode]);

  const onFieldChange = (patch: Partial<OccForm>) => {
    const next = { ...form, ...patch };
    setForm(next);
    setResponsibility(null);
    if (next.service_id && next.segment_id && next.occurred_date) {
      checkResponsibility(next.service_id, next.segment_id, next.occurred_date);
    }
  };

  const filtered = useMemo(() => {
    return occurrences.filter((o) => {
      if (fService && o.service_id !== fService) return false;
      if (fSegment && o.segment_id !== fSegment) return false;
      if (fTeam && o.team_id !== fTeam) return false;
      if (search) {
        const svc = services.find((s) => s.id === o.service_id);
        const q = search.toLowerCase();
        const svcCode = formatServiceCode(svc?.code).toLowerCase(); if (!o.description.toLowerCase().includes(q) && !svc?.name.toLowerCase().includes(q) && !svc?.code.toLowerCase().includes(q) && !svcCode.includes(q))
          return false;
      }
      return true;
    });
  }, [occurrences, services, search, fService, fSegment, fTeam]);

  const teamName = (id: string | null) => teams.find((t) => t.id === id)?.name ?? '—';
  const segmentName = (id: string | null) => segments.find((s) => s.id === id)?.name ?? '—';
  const serviceName = (id: string) => {
    const s = services.find((x) => x.id === id);
    return s ? `${formatServiceCode(s.code)} — ${s.name}` : '—';
  };

  const userId = session?.user.id ?? '';
  const openNew = () => {
    const key = 'occurrences:new:form';
    if (!hasFormDraft(userId, key)) {
      const loaded: OccForm = { service_id: fService || '', segment_id: '', occurred_date: todayISO(), description: '', justification: '', points_deducted: '' };
      setForm(loaded); formDraft.setBaseline(loaded);
    }
    if (!hasFormDraft(userId, 'occurrences:new:submitKey')) submitKeyDraft.discardDraft(crypto.randomUUID());
    setResponsibility(null); setErrors({}); setModalOpen(true);
  };
  const requestClose = async () => {
    if (!(await confirmDiscardChanges(formDraft.isDirty))) return;
    formDraft.discardDraft(emptyForm); modalOpenDraft.clearDraft(); confirmOpenDraft.clearDraft(); submitKeyDraft.discardDraft(crypto.randomUUID()); setConfirmOpen(false); setModalOpen(false); setResponsibility(null); setErrors({});
  };

  const attemptSave = () => {
    const errs: Partial<Record<keyof OccForm, string>> = {};
    if (!form.service_id) errs.service_id = 'Selecione o serviço.';
    if (!form.segment_id) errs.segment_id = 'Selecione o segmento afetado.';
    if (!form.description.trim()) errs.description = 'Descreva o problema.';
    if (form.points_deducted === '' || Number(form.points_deducted) < 0 || Number.isNaN(Number(form.points_deducted)))
      errs.points_deducted = 'Informe os pontos a descontar (0 é permitido).';
    setErrors(errs);
    if (Object.values(errs).some(Boolean)) return;
    setConfirmOpen(true);
  };

  const saveOccurrence = async () => {
    if (!profile) return;
    const finishSave = () => { formDraft.clearDraft(); modalOpenDraft.clearDraft(); confirmOpenDraft.clearDraft(); submitKeyDraft.discardDraft(crypto.randomUUID()); setModalOpen(false); setConfirmOpen(false); };
    if (demoMode) {
      const exists = demoList<Occurrence>('occurrences').some((o) => o.idempotency_key === submitKey);
      if (exists) { notify('info', 'Esta ocorrência já foi registrada. Nada foi duplicado.'); finishSave(); return; }
      demoInsert<Occurrence>('occurrences', {
        id: crypto.randomUUID(),
        service_id: form.service_id,
        segment_id: form.segment_id,
        team_id: responsibility?.found ? (responsibility.team_id ?? null) : null,
        visit_id: responsibility?.found ? (responsibility.visit_id ?? null) : null,
        occurred_date: form.occurred_date,
        description: form.description.trim(),
        justification: form.justification.trim(),
        points_deducted: Number(form.points_deducted),
        within_warranty: responsibility?.found ? !!responsibility.within_warranty : true,
        idempotency_key: submitKey,
        created_by: null,
        created_at: new Date().toISOString(),
      } as unknown as Occurrence);
      finishSave();
      notify('info', 'Ocorrência registrada localmente (modo demonstração, não persistida no banco).');
      await load();
      return;
    }
    const { data, error } = await supabase
      .from('occurrences')
      .insert({
        service_id: form.service_id,
        segment_id: form.segment_id,
        team_id: responsibility?.found ? responsibility.team_id : null,
        visit_id: responsibility?.found ? responsibility.visit_id : null,
        occurred_date: form.occurred_date,
        description: form.description.trim(),
        justification: form.justification.trim(),
        points_deducted: Number(form.points_deducted),
        within_warranty: responsibility?.found ? !!responsibility.within_warranty : true,
        idempotency_key: submitKey,
      }).select('id').single();
    if (error) {
      if (error.code === '23505') { notify('info', 'Esta ocorrência já foi registrada. Nada foi duplicado.'); finishSave(); return; }
      notify('error', 'Não foi possível registrar a ocorrência. O rascunho foi preservado.'); return;
    }
    if (!data) { notify('error', 'Não foi possível registrar a ocorrência. O rascunho foi preservado.'); return; }
    await logAction('create', 'occurrence', String((data as { id: string }).id), {
      service_id: form.service_id,
      points: Number(form.points_deducted),
    }, profile.email);
    finishSave();
    notify('success', 'Ocorrência registrada com trilha de auditoria.');
    await load();
  };

  const handleSave = async () => {
    try { await saveOccurrence(); }
    catch { notify('error', 'Não foi possível registrar a ocorrência. O rascunho foi preservado.'); }
  };

  const exportCSV = () => {
    downloadCSV(
      'ocorrencias.csv',
      filtered.map((o) => ({
        Serviço: serviceName(o.service_id),
        Segmento: segmentName(o.segment_id),
        Equipe: teamName(o.team_id),
        Data: formatDate(o.occurred_date),
        Descrição: o.description,
        'Pontos descontados': o.points_deducted,
        'Dentro da garantia': o.within_warranty ? 'Sim' : 'Não',
        Registrada: formatDateTime(o.created_at),
      }))
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Ocorrências e Qualidade"
        description="Garantia de 30 dias por segmento — responsável identificado pelo histórico de execução."
        actions={
          <>
            <button onClick={exportCSV} className="sigep-btn-secondary">
              Exportar CSV
            </button>
            <button onClick={openNew} className="sigep-btn-primary">
              <Plus className="h-4 w-4" /> Nova ocorrência
            </button>
          </>
        }
      />

      <div className="sigep-panel p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <TextInput placeholder="Buscar..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </div>
        <Select value={fService} onChange={(e) => setFService(e.target.value)}>
          <option value="">Todos os serviços</option>
          {services.map((s) => <option key={s.id} value={s.id}>{formatServiceCode(s.code)} — {s.name}</option>)}
        </Select>
        <Select value={fSegment} onChange={(e) => setFSegment(e.target.value)}>
          <option value="">Todos os segmentos</option>
          {segments.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
        <Select value={fTeam} onChange={(e) => setFTeam(e.target.value)}>
          <option value="">Todas as equipes</option>
          {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </Select>
      </div>

      {loading ? (
        <Spinner label="Carregando ocorrências..." />
      ) : filtered.length === 0 ? (
        <div className="sigep-panel">
          <EmptyState icon={<AlertTriangle className="h-6 w-6" />} title="Nenhuma ocorrência encontrada" description="Registre problemas identificados após a execução dos serviços." />
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((o) => (
            <div key={o.id} className="sigep-panel p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button onClick={() => navigate(`/servicos/${o.service_id}`)} className="text-sm font-semibold text-brand-600 transition-colors hover:text-brand-700 hover:underline dark:text-brand-300 dark:hover:text-brand-200">
                      {serviceName(o.service_id)}
                    </button>
                    <Badge color="violet">{segmentName(o.segment_id)}</Badge>
                    <Badge color="red">{teamName(o.team_id)}</Badge>
                    {o.within_warranty ? (
                      <Badge color="amber"><ShieldAlert className="h-3 w-3 mr-1" /> Dentro da garantia</Badge>
                    ) : (
                      <Badge color="green"><ShieldCheck className="h-3 w-3 mr-1" /> Fora da garantia</Badge>
                    )}
                  </div>
                  <p className="mt-2 text-sm text-slate-700 dark:text-slate-200">{o.description}</p>
                  {o.justification && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Justificativa: {o.justification}</p>}
                </div>
                <div className="text-right shrink-0">
                  <p className="text-lg font-bold text-red-600 dark:text-red-400">−{o.points_deducted} pts</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{formatDate(o.occurred_date)}</p>
                </div>
              </div>
              <p className="mt-3 border-t border-slate-100 dark:border-white/[0.06] pt-2 text-xs text-slate-400">
                Registrada em {formatDateTime(o.created_at)} · registro permanente (não pode ser apagado)
              </p>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={requestClose}
        title="Nova ocorrência"
        size="xl"
        footer={
          <>
            <FormDraftStatus status={formDraft.status} className="mr-auto" />
            <button onClick={requestClose} className="sigep-btn-secondary">
              Cancelar
            </button>
            <button onClick={attemptSave} className="sigep-btn-primary">
              Registrar ocorrência
            </button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Serviço" required error={errors.service_id}>
              <Select value={form.service_id} onChange={(e) => onFieldChange({ service_id: e.target.value })}>
                <option value="">Selecione...</option>
                {services.map((s) => <option key={s.id} value={s.id}>{formatServiceCode(s.code)} — {s.name}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="Segmento afetado" required error={errors.segment_id}>
            <Select value={form.segment_id} onChange={(e) => onFieldChange({ segment_id: e.target.value })}>
              <option value="">Selecione...</option>
              {segments.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
          <Field label="Data da ocorrência" required>
            <TextInput type="date" value={form.occurred_date} onChange={(e) => onFieldChange({ occurred_date: e.target.value })} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Descrição detalhada do problema" required error={errors.description}>
              <TextArea value={form.description} onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Justificativa">
              <TextArea value={form.justification} onChange={(e) => setForm((prev) => ({ ...prev, justification: e.target.value }))} />
            </Field>
          </div>
          <Field label="Pontos a descontar" required error={errors.points_deducted}>
            <TextInput type="number" min={0} value={form.points_deducted} onChange={(e) => setForm((prev) => ({ ...prev, points_deducted: e.target.value }))} />
          </Field>

          {demoMode && (
            <div className="sm:col-span-2 rounded-xl border border-amber-200/80 bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300">
              Modo demonstração: identificação de responsabilidade usa visitas locais (quando houver). O registro não será persistido no banco.
            </div>
          )}
          <div className="sm:col-span-2">
            {checking ? (
              <p className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" /> Identificando equipe responsável pelo histórico do segmento...
              </p>
            ) : responsibility?.found ? (
              <div className={`rounded-xl border p-4 ${responsibility.within_warranty ? 'border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-900/20' : 'border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-900/20'}`}>
                <p className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  {responsibility.within_warranty ? <ShieldAlert className="h-4 w-4 text-amber-600" /> : <ShieldCheck className="h-4 w-4 text-emerald-600" />}
                  Última execução deste segmento: {teamName(responsibility.team_id ?? null)} em {formatDate(responsibility.visit_date ?? null)}
                </p>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  Garantia de 30 dias até {formatDate(responsibility.warranty_end ?? null)} ({responsibility.days_since_execution} dias decorridos).
                  {' '}{responsibility.within_warranty ? 'A ocorrência está DENTRO da garantia.' : 'A ocorrência está FORA da garantia.'}
                </p>
                {(responsibility.other_teams_in_warranty?.length ?? 0) > 0 && (
                  <p className="mt-2 flex items-start gap-1.5 rounded-lg border border-amber-200/60 bg-amber-50/70 p-2 text-xs text-amber-700 dark:border-amber-500/15 dark:bg-amber-500/[0.06] dark:text-amber-300">
                    <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                    Atenção: outras equipes também executaram este segmento dentro da janela de garantia —
                    {responsibility.other_teams_in_warranty!.map((t) => ` ${t.team_name ?? '—'} (${formatDate(t.visit_date)})`).join(';')}.
                    Confirme se a responsabilidade é da última equipe antes de confirmar.
                  </p>
                )}
              </div>
            ) : form.service_id && form.segment_id ? (
              <p className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 text-sm text-slate-500 dark:border-white/[0.06] dark:bg-white/[0.02] dark:text-slate-400">
                Nenhuma execução registrada para este segmento neste serviço antes da data informada.
                A ocorrência será salva sem equipe responsável — verifique se as visitas foram registradas.
              </p>
            ) : (
              <p className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 text-sm text-slate-400 dark:border-white/[0.06] dark:bg-white/[0.02]">
                Selecione serviço, segmento e data para identificar automaticamente a equipe responsável.
              </p>
            )}
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        title="Confirmar registro"
        message={
          responsibility?.found
            ? `Registrar a ocorrência com desconto de ${form.points_deducted} pontos para a equipe ${teamName(responsibility.team_id ?? null)}? O registro é permanente e não pode ser apagado.`
            : `Registrar a ocorrência sem equipe responsável identificada, com desconto de ${form.points_deducted} pontos? O registro é permanente.`
        }
        confirmLabel="Confirmar"
        danger
        onConfirm={handleSave}
        onCancel={() => { confirmOpenDraft.clearDraft(); setConfirmOpen(false); }}
      />
    </div>
  );
}
