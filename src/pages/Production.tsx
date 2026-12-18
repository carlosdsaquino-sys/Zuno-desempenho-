import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { Trophy, TrendingUp, Minus, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { logAction } from '@/services/audit';
import { Field, Modal, PageHeader, Select, Spinner, TextInput } from '@/components/ui';
import { Reveal } from '@/components/Reveal';
import { formatDate, formatServiceCode } from '@/lib/utils';
import { SIGEP_CHART_PALETTE, SIGEP_PURPLE } from '@/lib/theme';
import type { PointCredit, Occurrence, Service, Team } from '@/lib/types';
import { demoInsert, demoList } from '@/lib/demoStore';
import { confirmDiscardChanges, useFormDraft } from '@/lib/useFormDraft';
import { FormDraftStatus } from '@/components/FormDraftStatus';

interface TeamBalance { team: Team; credits: number; deductions: number; balance: number; }

export function ProductionPage() {
  const { profile, notify, demoMode } = useApp();
  const [teams, setTeams] = useState<Team[]>([]);
  const [credits, setCredits] = useState<PointCredit[]>([]);
  const [occurrences, setOccurrences] = useState<Occurrence[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [periodFrom, setPeriodFrom, periodFromDraft] = useFormDraft('production:periodFrom', '');
  const [periodTo, setPeriodTo, periodToDraft] = useFormDraft('production:periodTo', '');
  const [adjustModal, setAdjustModal, adjustModalDraft] = useFormDraft('production:adjustModal', false);
  const [adjustTeamId, setAdjustTeamId, adjustTeamIdDraft] = useFormDraft('production:adjustTeamId', '');
  const [adjustPoints, setAdjustPoints, adjustPointsDraft] = useFormDraft('production:adjustPoints', '');
  const [adjustReason, setAdjustReason, adjustReasonDraft] = useFormDraft('production:adjustReason', '');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    if (demoMode) {
      setTeams(demoList<Team>('teams'));
      setCredits(demoList<PointCredit>('point_credits'));
      setOccurrences(demoList<Occurrence>('occurrences'));
      setServices(demoList<Service>('services'));
      setLoading(false); return;
    }
    const [tms, crs, occ, svcs] = await Promise.all([
      supabase.from('teams').select('*').order('name'),
      supabase.from('point_credits').select('*').order('credit_date', { ascending: false }),
      supabase.from('occurrences').select('*').order('occurred_date', { ascending: false }),
      supabase.from('services').select('id, code, name, points'),
    ]);
    setTeams((tms.data ?? []) as Team[]);
    setCredits((crs.data ?? []) as PointCredit[]);
    setOccurrences((occ.data ?? []) as Occurrence[]);
    setServices((svcs.data ?? []) as unknown as Service[]);
    setLoading(false);
  }, [demoMode]);

  useEffect(() => { load(); }, [load]);

  const inPeriod = useCallback((date: string) => {
    if (periodFrom && date < periodFrom) return false;
    if (periodTo && date > periodTo) return false;
    return true;
  }, [periodFrom, periodTo]);

  const balances = useMemo<TeamBalance[]>(() => teams.map((team) => {
    const c = credits.filter((x) => x.team_id === team.id && inPeriod(x.credit_date)).reduce((a, x) => a + x.points, 0);
    const d = occurrences.filter((x) => x.team_id === team.id && inPeriod(x.occurred_date)).reduce((a, x) => a + x.points_deducted, 0);
    return { team, credits: c, deductions: d, balance: c - d };
  }).sort((a, b) => b.balance - a.balance), [teams, credits, occurrences, inPeriod]);

  const filteredCredits = credits.filter((c) => inPeriod(c.credit_date));
  const filteredOccurrences = occurrences.filter((o) => inPeriod(o.occurred_date));
  const rankingChart = balances.slice(0, 8).map((b) => ({ name: b.team.name, Créditos: b.credits, Descontos: -b.deductions, Saldo: b.balance }));
  const serviceName = (id: string) => { const s = services.find((x) => x.id === id); return s ? `${formatServiceCode(s.code)} — ${s.name}` : '—'; };

  const saveAdjust = async () => {
    if (!adjustTeamId || !adjustReason.trim() || adjustPoints === '' || !profile) { notify('error', 'Preencha equipe, pontos e justificativa.'); return; }
    const pts = Number(adjustPoints);
    if (!Number.isFinite(pts) || pts <= 0) { notify('error', 'Informe uma quantidade de pontos válida.'); return; }
    setSaving(true);
    const finishSave = () => { adjustModalDraft.clearDraft(); adjustTeamIdDraft.discardDraft(''); adjustPointsDraft.discardDraft(''); adjustReasonDraft.discardDraft(''); setAdjustModal(false); };
    if (demoMode) {
      const anyService = services[0];
      if (!anyService) { setSaving(false); notify('error', 'Cadastre pelo menos um serviço (local) antes de lançar descontos.'); return; }
      demoInsert<Occurrence>('occurrences', { id: crypto.randomUUID(), service_id: anyService.id, segment_id: null, team_id: adjustTeamId, visit_id: null, occurred_date: new Date().toISOString().slice(0, 10), description: 'Ajuste manual de pontuação', justification: adjustReason.trim(), points_deducted: pts, idempotency_key: crypto.randomUUID(), within_warranty: false, created_by: null, created_at: new Date().toISOString() } as unknown as Occurrence);
      setSaving(false); finishSave(); notify('info', 'Desconto registrado localmente (modo demonstração).'); await load(); return;
    }
    const { data: anyService } = await supabase.from('services').select('id').limit(1).maybeSingle();
    if (!anyService) { setSaving(false); notify('error', 'Cadastre pelo menos um serviço antes de lançar descontos.'); return; }
    const { data, error } = await supabase.from('occurrences').insert({ service_id: (anyService as { id: string }).id, team_id: adjustTeamId, occurred_date: new Date().toISOString().slice(0, 10), description: 'Ajuste manual de pontuação', justification: adjustReason.trim(), points_deducted: pts, within_warranty: false }).select('id').single();
    if (error || !data) { setSaving(false); notify('error', 'Não foi possível registrar o desconto. O rascunho foi preservado.'); return; }
    await logAction('deduct', 'points', adjustTeamId, { points: pts, reason: adjustReason }, profile.email);
    setSaving(false); finishSave(); notify('success', 'Desconto registrado no histórico.'); await load();
  };
  const handleAdjust = async () => {
    try { await saveAdjust(); }
    catch { notify('error', 'Não foi possível registrar o desconto. O rascunho foi preservado.'); }
    finally { setSaving(false); }
  };
  const requestCloseAdjust = async () => {
    const hasChanges = adjustTeamIdDraft.isDirty || adjustPointsDraft.isDirty || adjustReasonDraft.isDirty;
    if (!(await confirmDiscardChanges(hasChanges))) return;
    adjustTeamIdDraft.discardDraft(''); adjustPointsDraft.discardDraft(''); adjustReasonDraft.discardDraft(''); adjustModalDraft.clearDraft(); setAdjustModal(false);
  };

  if (loading) return <Spinner label="Carregando produção..." />;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Produção e Pontuação"
        description="Créditos por equipe e serviço, descontos e saldo final."
        actions={
          <button onClick={() => setAdjustModal(true)} className="sigep-btn-danger">
            <Minus className="h-4 w-4" /> Lançar desconto
          </button>
        }
      />
      <div className="sigep-panel p-4 flex flex-wrap items-end gap-3">
        <Field label="Período — de"><TextInput type="date" value={periodFrom} onChange={(e) => setPeriodFrom(e.target.value)} /></Field>
        <Field label="Período — até"><TextInput type="date" value={periodTo} onChange={(e) => setPeriodTo(e.target.value)} /></Field>
        {(periodFrom || periodTo) && <button onClick={() => { periodFromDraft.discardDraft(''); periodToDraft.discardDraft(''); }} className="px-3 py-2 text-sm font-medium text-slate-500 transition-colors hover:text-brand-600 dark:text-slate-400 dark:hover:text-brand-300">Limpar período</button>}
      </div>
      <Reveal className="grid grid-cols-2 lg:grid-cols-4 gap-3" delay={45}>
        <Metric label="Total de créditos" value={filteredCredits.reduce((a, c) => a + c.points, 0)} icon={Trophy} tone="emerald" />
        <Metric label="Total de descontos" value={filteredOccurrences.reduce((a, o) => a + o.points_deducted, 0)} icon={Minus} tone="red" />
        <Metric label="Saldo geral" value={filteredCredits.reduce((a, c) => a + c.points, 0) - filteredOccurrences.reduce((a, o) => a + o.points_deducted, 0)} icon={TrendingUp} tone="teal" />
        <Metric label="Equipes com pontuação" value={balances.filter((b) => b.credits > 0).length} icon={Trophy} tone="sky" />
      </Reveal>
      <Reveal className="sigep-panel p-5" delay={90}>
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400 mb-4">Ranking de equipes</h2>
        {rankingChart.every((r) => r.Créditos === 0 && r.Descontos === 0) ? <p className="text-sm text-slate-500 dark:text-slate-400">Sem pontuação no período selecionado.</p> : (
          <div className="h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={rankingChart}><CartesianGrid strokeDasharray="3 3" stroke="currentColor" opacity={0.1} /><XAxis dataKey="name" tick={{ fontSize: 12 }} stroke="currentColor" opacity={0.6} /><YAxis tick={{ fontSize: 12 }} stroke="currentColor" opacity={0.6} /><Tooltip /><Legend /><Bar dataKey="Créditos" fill={SIGEP_PURPLE} radius={[4, 4, 0, 0]} /><Bar dataKey="Saldo" fill={SIGEP_CHART_PALETTE[1]} radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>
        )}
      </Reveal>
      <Reveal className="sigep-panel p-5" delay={130}>
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400 mb-4">Saldo por equipe</h2>
        {balances.length === 0 ? <p className="text-sm text-slate-500 dark:text-slate-400">Nenhuma equipe cadastrada.</p> : (
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-slate-400"><th className="px-4 py-2 text-left text-xs font-semibold uppercase">Posição</th><th className="px-4 py-2 text-left text-xs font-semibold uppercase">Equipe</th><th className="px-4 py-2 text-right text-xs font-semibold uppercase">Créditos</th><th className="px-4 py-2 text-right text-xs font-semibold uppercase">Descontos</th><th className="px-4 py-2 text-right text-xs font-semibold uppercase">Saldo</th></tr></thead><tbody>{balances.map((b, i) => (<tr key={b.team.id} className="border-b border-slate-100 last:border-0 dark:border-white/[0.05]"><td className="px-4 py-2.5 text-slate-500">{i + 1}º</td><td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">{b.team.name}</td><td className={`px-4 py-2.5 text-right tabular-nums ${b.credits > 0 ? 'font-semibold text-emerald-600 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}`}>{b.credits > 0 ? `+${b.credits}` : '0'}</td><td className={`px-4 py-2.5 text-right tabular-nums ${b.deductions > 0 ? 'font-semibold text-red-600 dark:text-red-400' : 'text-slate-400 dark:text-slate-500'}`}>{b.deductions > 0 ? `-${b.deductions}` : '0'}</td><td className="px-4 py-2.5 text-right font-bold tabular-nums text-slate-900 dark:text-white">{b.balance}</td></tr>))}</tbody></table></div>
        )}
      </Reveal>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="sigep-panel p-5">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400 mb-4">Histórico de créditos ({filteredCredits.length})</h2>
          {filteredCredits.length === 0 ? <p className="text-sm text-slate-500 dark:text-slate-400">Nenhum crédito no período.</p> : <ul className="space-y-2 max-h-96 overflow-y-auto">{filteredCredits.map((c) => (<li key={c.id} className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-white/[0.08] px-3 py-2 text-sm"><div className="min-w-0"><p className="font-medium text-slate-900 dark:text-white truncate">{serviceName(c.service_id)}</p><p className="text-xs text-slate-500 dark:text-slate-400">{teams.find((t) => t.id === c.team_id)?.name ?? '—'} — {formatDate(c.credit_date)}</p></div><span className="font-semibold text-emerald-600 dark:text-emerald-400 shrink-0 ml-2">+{c.points}</span></li>))}</ul>}
        </div>
        <div className="sigep-panel p-5">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400 mb-4">Histórico de descontos ({filteredOccurrences.length})</h2>
          {filteredOccurrences.length === 0 ? <p className="text-sm text-slate-500 dark:text-slate-400">Nenhum desconto no período.</p> : <ul className="space-y-2 max-h-96 overflow-y-auto">{filteredOccurrences.map((o) => (<li key={o.id} className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-white/[0.08] px-3 py-2 text-sm"><div className="min-w-0"><p className="font-medium text-slate-900 dark:text-white truncate">{o.description}</p><p className="text-xs text-slate-500 dark:text-slate-400">{teams.find((t) => t.id === o.team_id)?.name ?? '—'} — {formatDate(o.occurred_date)}</p></div><span className="font-semibold text-red-600 dark:text-red-400 shrink-0 ml-2">-{o.points_deducted}</span></li>))}</ul>}
        </div>
      </div>

      <Modal
        open={adjustModal}
        onClose={requestCloseAdjust}
        title="Lançar desconto de pontos"
        size="md"
        footer={
          <>
            <FormDraftStatus status={adjustPointsDraft.status} className="mr-auto" />
            <button onClick={requestCloseAdjust} className="sigep-btn-secondary">Cancelar</button>
            <button onClick={handleAdjust} disabled={saving} className="sigep-btn-danger disabled:opacity-60">{saving && <Loader2 className="h-4 w-4 animate-spin" />}Confirmar desconto</button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Equipe" required><Select searchable searchPlaceholder="Pesquisar equipe..." value={adjustTeamId} onChange={(e) => setAdjustTeamId(e.target.value)} placeholder="Selecione..."><option value="">Selecione...</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
          <Field label="Pontos a descontar" required><TextInput type="number" min={1} value={adjustPoints} onChange={(e) => setAdjustPoints(e.target.value)} /></Field>
          <Field label="Justificativa" required><TextInput value={adjustReason} onChange={(e) => setAdjustReason(e.target.value)} placeholder="Motivo do ajuste" /></Field>
          <p className="rounded-xl border border-amber-200/80 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-700 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300">{demoMode ? 'Modo demonstração: o desconto será salvo apenas localmente no navegador.' : 'O desconto fica registrado permanentemente no histórico, com autoria e data. Registros originais nunca são apagados.'}</p>
        </div>
      </Modal>
    </div>
  );
}

const TONE: Record<string, string> = { emerald: 'border-emerald-200/80 bg-emerald-50 text-emerald-600 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300', red: 'border-red-200/80 bg-red-50 text-red-600 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-400', teal: 'border-brand-200/80 bg-brand-50 text-brand-600 dark:border-brand-500/25 dark:bg-brand-500/10 dark:text-brand-300', sky: 'border-sky-200/80 bg-sky-50 text-sky-600 dark:border-sky-500/25 dark:bg-sky-500/10 dark:text-sky-300' };
function Metric({ label, value, icon: Icon, tone }: { label: string; value: number; icon: typeof Trophy; tone: string }) { return (<div className="sigep-panel p-4"><div className="flex items-center gap-3"><div className={`rounded-xl p-2.5 ${TONE[tone]}`}><Icon className="h-5 w-5" /></div><div><p className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</p><p className="text-xl font-bold text-slate-900 dark:text-white">{value}</p></div></div></div>); }
