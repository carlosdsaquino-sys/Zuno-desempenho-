import { useCallback, useEffect, useMemo, useState } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  BarChart3, FileDown, FileSpreadsheet,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { Badge, EmptyState, Field, PageHeader, Select, Spinner, TextInput } from '@/components/ui';
import { downloadCSV, formatDate, formatServiceCode } from '@/lib/utils';
import {
  SERVICE_PRIORITY_LABELS, SERVICE_STATUS_LABELS,
  type Category, type Occurrence, type PointCredit, type Segment, type Service, type Team, type TeamMember, type Technician, type Visit,
} from '@/lib/types';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import { demoList } from '@/lib/demoStore';
import { SIGEP_PURPLE } from '@/lib/theme';
import { useFormDraft } from '@/lib/useFormDraft';

type ReportKind =
  | 'production_by_team'
  | 'ranking'
  | 'credits'
  | 'deductions'
  | 'balance'
  | 'services_executed'
  | 'visit_history'
  | 'occurrences'
  | 'recurrences';

const REPORT_LABELS: Record<ReportKind, string> = {
  production_by_team: 'Produção por equipe',
  ranking: 'Ranking de equipes',
  credits: 'Créditos de pontos',
  deductions: 'Descontos de pontos',
  balance: 'Saldo por equipe',
  services_executed: 'Serviços executados',
  visit_history: 'Histórico de visitas',
  occurrences: 'Ocorrências registradas',
  recurrences: 'Reincidências por serviço/segmento',
};

export function ReportsPage() {
  const { notify, demoMode } = useApp();
  const [teams, setTeams] = useState<Team[]>([]);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [credits, setCredits] = useState<PointCredit[]>([]);
  const [occurrences, setOccurrences] = useState<Occurrence[]>([]);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);

  const [kind, setKind] = useFormDraft<ReportKind>('reports:kind', 'production_by_team');
  const [from, setFrom] = useFormDraft('reports:from', '');
  const [to, setTo] = useFormDraft('reports:to', '');
  const [fTeam, setFTeam] = useFormDraft('reports:fTeam', '');
  const [fTech, setFTech] = useFormDraft('reports:fTech', '');
  const [fService, setFService] = useFormDraft('reports:fService', '');
  const [fCategory, setFCategory] = useFormDraft('reports:fCategory', '');
  const [fSegment, setFSegment] = useFormDraft('reports:fSegment', '');

  const load = useCallback(async () => {
    setLoading(true);
    if (demoMode) {
      setTeams(demoList<Team>('teams'));
      setTechnicians(demoList<Technician>('technicians'));
      setServices(demoList<Service>('services'));
      setCategories(demoList<Category>('categories'));
      setSegments(demoList<Segment>('segments'));
      setCredits(demoList<PointCredit>('point_credits'));
      setOccurrences(demoList<Occurrence>('occurrences'));
      setVisits(demoList<Visit>('visits'));
      setMembers(demoList<TeamMember>('team_members'));
      setLoading(false);
      return;
    }
    const [tms, tcs, svcs, cats, segs, crs, occ, vis, mem] = await Promise.all([
      supabase.from('teams').select('*').order('name'),
      supabase.from('technicians').select('*').order('name'),
      supabase.from('services').select('*').order('created_at', { ascending: false }),
      supabase.from('categories').select('*').order('name'),
      supabase.from('segments').select('*').order('name'),
      supabase.from('point_credits').select('*').order('credit_date', { ascending: false }),
      supabase.from('occurrences').select('*').order('occurred_date', { ascending: false }),
      supabase.from('visits').select('*').order('visit_date', { ascending: false }),
      supabase.from('team_members').select('*'),
    ]);
    setTeams((tms.data ?? []) as Team[]);
    setTechnicians((tcs.data ?? []) as Technician[]);
    setServices((svcs.data ?? []) as Service[]);
    setCategories((cats.data ?? []) as Category[]);
    setSegments((segs.data ?? []) as Segment[]);
    setCredits((crs.data ?? []) as PointCredit[]);
    setOccurrences((occ.data ?? []) as Occurrence[]);
    setVisits((vis.data ?? []) as Visit[]);
    setMembers((mem.data ?? []) as TeamMember[]);
    setLoading(false);
  }, [demoMode]);

  useEffect(() => {
    load();
  }, [load]);

  const inPeriod = useCallback(
    (date: string) => (!from || date >= from) && (!to || date <= to),
    [from, to]
  );

  const teamName = (id: string | null) => teams.find((t) => t.id === id)?.name ?? '—';
  const segName = (id: string | null) => segments.find((s) => s.id === id)?.name ?? '—';
  const catName = (id: string | null) => categories.find((c) => c.id === id)?.name ?? '—';
  const svcLabel = (id: string) => {
    const s = services.find((x) => x.id === id);
    return s ? `${formatServiceCode(s.code)} — ${s.name}` : '—';
  };

  // Services touched by the selected team via visits (for team/service filters)
  const teamServiceIds = useMemo(() => {
    if (!fTeam) return null;
    return new Set(visits.filter((v) => v.team_id === fTeam).map((v) => v.service_id));
  }, [visits, fTeam]);

  const filteredServices = useMemo(() => services.filter((s) => {
    if (fService && s.id !== fService) return false;
    if (fCategory && s.category_id !== fCategory) return false;
    if (teamServiceIds && !teamServiceIds.has(s.id)) return false;
    if (!inPeriod(s.created_at.slice(0, 10))) return false;
    return true;
  }), [services, fService, fCategory, teamServiceIds, inPeriod]);

  const filteredCredits = useMemo(() => credits.filter((c) => {
    if (fTeam && c.team_id !== fTeam) return false;
    if (fService && c.service_id !== fService) return false;
    return inPeriod(c.credit_date);
  }), [credits, fTeam, fService, inPeriod]);

  const filteredOccurrences = useMemo(() => occurrences.filter((o) => {
    if (fTeam && o.team_id !== fTeam) return false;
    if (fService && o.service_id !== fService) return false;
    if (fSegment && o.segment_id !== fSegment) return false;
    return inPeriod(o.occurred_date);
  }), [occurrences, fTeam, fService, fSegment, inPeriod]);

  const filteredVisits = useMemo(() => {
    let list = visits.filter((v) => {
      if (fTeam && v.team_id !== fTeam) return false;
      if (fService && v.service_id !== fService) return false;
      if (fSegment && v.segment_id !== fSegment) return false;
      return inPeriod(v.visit_date);
    });
    if (fTech) {
      // technician qualifies if he was an active member of the visit's team on the visit date
      list = list.filter((v) =>
        members.some(
          (m) => m.technician_id === fTech && m.team_id === v.team_id && m.joined_at <= v.visit_date && (!m.left_at || v.visit_date <= m.left_at)
        )
      );
    }
    return list;
  }, [visits, members, fTeam, fService, fSegment, fTech, inPeriod]);

  const report = useMemo(() => {
    switch (kind) {
      case 'production_by_team':
      case 'ranking':
      case 'balance': {
        const rows = teams.map((t) => {
          const c = filteredCredits.filter((x) => x.team_id === t.id).reduce((a, x) => a + x.points, 0);
          const d = filteredOccurrences.filter((x) => x.team_id === t.id).reduce((a, x) => a + x.points_deducted, 0);
          return { Equipe: t.name, 'Créditos': c, 'Descontos': d, 'Saldo': c - d };
        }).sort((a, b) => (b['Saldo'] as number) - (a['Saldo'] as number));
        return { columns: ['Equipe', 'Créditos', 'Descontos', 'Saldo'], rows };
      }
      case 'credits':
        return {
          columns: ['Data', 'Equipe', 'Serviço', 'Pontos'],
          rows: filteredCredits.map((c) => ({
            Data: formatDate(c.credit_date),
            Equipe: teamName(c.team_id),
            Serviço: svcLabel(c.service_id),
            Pontos: c.points,
          })),
        };
      case 'deductions':
        return {
          columns: ['Data', 'Equipe', 'Serviço', 'Segmento', 'Descrição', 'Pontos'],
          rows: filteredOccurrences.map((o) => ({
            Data: formatDate(o.occurred_date),
            Equipe: teamName(o.team_id),
            Serviço: svcLabel(o.service_id),
            Segmento: segName(o.segment_id),
            Descrição: o.description,
            Pontos: o.points_deducted,
          })),
        };
      case 'services_executed':
        return {
          columns: ['Código', 'Serviço', 'Cliente/Categoria', 'Status', 'Prioridade', 'Pontos', 'Criado em'],
          rows: filteredServices.map((s) => ({
            Código: formatServiceCode(s.code),
            Serviço: s.name,
            'Cliente/Categoria': catName(s.category_id),
            Status: SERVICE_STATUS_LABELS[s.status],
            Prioridade: SERVICE_PRIORITY_LABELS[s.priority],
            Pontos: s.points,
            'Criado em': formatDate(s.created_at),
          })),
        };
      case 'visit_history':
        return {
          columns: ['Data', 'Serviço', 'Equipe', 'Segmento', 'Atividades'],
          rows: filteredVisits.map((v) => ({
            Data: formatDate(v.visit_date),
            Serviço: svcLabel(v.service_id),
            Equipe: teamName(v.team_id),
            Segmento: segName(v.segment_id),
            Atividades: v.activities,
          })),
        };
      case 'occurrences':
        return {
          columns: ['Data', 'Serviço', 'Segmento', 'Equipe', 'Descrição', 'Pontos', 'Garantia'],
          rows: filteredOccurrences.map((o) => ({
            Data: formatDate(o.occurred_date),
            Serviço: svcLabel(o.service_id),
            Segmento: segName(o.segment_id),
            Equipe: teamName(o.team_id),
            Descrição: o.description,
            Pontos: o.points_deducted,
            Garantia: o.within_warranty ? 'Dentro' : 'Fora',
          })),
        };
      case 'recurrences': {
        const map = new Map<string, { service: string; segment: string; count: number; teams: Set<string> }>();
        for (const o of filteredOccurrences) {
          const key = `${o.service_id}|${o.segment_id}`;
          if (!map.has(key)) map.set(key, { service: svcLabel(o.service_id), segment: segName(o.segment_id), count: 0, teams: new Set() });
          const item = map.get(key)!;
          item.count += 1;
          if (o.team_id) item.teams.add(teamName(o.team_id));
        }
        return {
          columns: ['Serviço', 'Segmento', 'Ocorrências', 'Equipes envolvidas'],
          rows: [...map.values()]
            .filter((r) => r.count > 1)
            .map((r) => ({ Serviço: r.service, Segmento: r.segment, Ocorrências: r.count, 'Equipes envolvidas': [...r.teams].join(', ') })),
        };
      }
    }
  }, [kind, teams, filteredCredits, filteredOccurrences, filteredServices, filteredVisits, catName, segName, svcLabel, teamName]);

  const exportPDF = () => {
    if (!report || report.rows.length === 0) {
      notify('info', 'Nada a exportar com os filtros atuais.');
      return;
    }
    const doc = new jsPDF();
    doc.setFontSize(14);
    doc.text(REPORT_LABELS[kind], 14, 16);
    doc.setFontSize(9);
    doc.text(`Período: ${from ? formatDate(from) : 'início'} a ${to ? formatDate(to) : 'hoje'}`, 14, 22);
    autoTable(doc, {
      startY: 26,
      head: [report.columns],
      body: report.rows.map((r) => report.columns.map((c) => String((r as Record<string, unknown>)[c] ?? ''))),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [13, 148, 136] },
    });
    doc.save(`${kind}.pdf`);
  };

  const exportExcel = () => {
    if (!report || report.rows.length === 0) {
      notify('info', 'Nada a exportar com os filtros atuais.');
      return;
    }
    downloadCSV(`${kind}.csv`, report.rows);
  };

  if (loading) return <Spinner label="Carregando relatórios..." />;

  const chartData = teams.map((t) => ({
    name: t.name,
    Saldo: filteredCredits.filter((x) => x.team_id === t.id).reduce((a, x) => a + x.points, 0) -
      filteredOccurrences.filter((x) => x.team_id === t.id).reduce((a, x) => a + x.points_deducted, 0),
  })).filter((r) => r.Saldo !== 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Relatórios"
        description="Dados reais do banco com filtros por período, equipe, serviço, categoria e segmento."
      />

      <div className="sigep-panel p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Field label="Relatório">
          <Select value={kind} onChange={(e) => setKind(e.target.value as ReportKind)}>
            {Object.entries(REPORT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Field label="De">
          <TextInput type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="Até">
          <TextInput type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <Field label="Equipe">
          <Select value={fTeam} onChange={(e) => setFTeam(e.target.value)}>
            <option value="">Todas</option>
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
        </Field>
        <Field label="Serviço">
          <Select value={fService} onChange={(e) => setFService(e.target.value)}>
            <option value="">Todos</option>
            {services.map((s) => <option key={s.id} value={s.id}>{formatServiceCode(s.code)} — {s.name}</option>)}
          </Select>
        </Field>
        <Field label="Categoria">
          <Select value={fCategory} onChange={(e) => setFCategory(e.target.value)}>
            <option value="">Todas</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        <Field label="Segmento">
          <Select value={fSegment} onChange={(e) => setFSegment(e.target.value)}>
            <option value="">Todos</option>
            {segments.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
        <Field label="Técnico">
          <Select value={fTech} onChange={(e) => setFTech(e.target.value)}>
            <option value="">Todos</option>
            {technicians.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
        </Field>
      </div>

      {report && report.rows.length === 0 ? (
        <div className="sigep-panel">
          <EmptyState icon={<BarChart3 className="h-6 w-6" />} title="Nenhum dado para o relatório" description="Ajuste os filtros ou registre movimentações no período." />
        </div>
      ) : (
        <>
          {chartData.length > 0 && (kind === 'production_by_team' || kind === 'ranking' || kind === 'balance') && (
            <div className="sigep-panel p-5">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400 mb-4">Visualização</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="currentColor" opacity={0.1} />
                    <XAxis dataKey="name" tick={{ fontSize: 12 }} stroke="currentColor" opacity={0.6} />
                    <YAxis tick={{ fontSize: 12 }} stroke="currentColor" opacity={0.6} />
                    <Tooltip />
                    <Bar dataKey="Saldo" fill={SIGEP_PURPLE} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          <div className="sigep-panel overflow-x-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-white/[0.06]">
              <h2 className="font-semibold text-slate-900 dark:text-white">
                {REPORT_LABELS[kind]} <Badge color="teal">{report!.rows.length} linha(s)</Badge>
              </h2>
              <div className="flex gap-2">
                <button onClick={exportPDF} className="sigep-btn-secondary !px-3 !py-1.5 !text-xs">
                  <FileDown className="h-4 w-4" /> PDF
                </button>
                <button onClick={exportExcel} className="sigep-btn-secondary !px-3 !py-1.5 !text-xs">
                  <FileSpreadsheet className="h-4 w-4" /> Excel/CSV
                </button>
              </div>
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-slate-400">
                  {report!.columns.map((c) => (
                    <th key={c} className="px-4 py-2.5 text-left text-xs font-semibold uppercase">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report!.rows.slice(0, 100).map((r, i) => (
                  <tr key={i} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/80 dark:border-white/[0.05] dark:hover:bg-white/[0.04]">
                    {report!.columns.map((c) => (
                      <td key={c} className="px-4 py-2.5 text-slate-700 dark:text-slate-200">{String((r as Record<string, unknown>)[c] ?? '')}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {report!.rows.length > 100 && (
              <p className="px-5 py-3 text-xs text-slate-500">Exibindo 100 de {report!.rows.length} linhas — exporte para ver todas.</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
