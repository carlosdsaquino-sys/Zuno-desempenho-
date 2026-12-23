import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Clock, Play, Pause, CheckCircle2, AlertTriangle, Flame, HardHat,
  Trophy, LayoutGrid, List, Plus, Search, Ban, CircleAlert, ClipboardList,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import {
  ConfirmDialog, PageHeader, Select, TextInput,
} from '@/components/ui';
import { Reveal } from '@/components/Reveal';
import { ServicePrioritySelect, ServiceStatusSelect } from '@/components/ServiceQuickFields';
import { cn, formatDate, formatServiceCode } from '@/lib/utils';
import {
  SERVICE_PRIORITY_LABELS, SERVICE_STATUS_LABELS,
  type Category, type Client, type Service, type ServicePriority, type ServiceStatus, type Team,
} from '@/lib/types';
import { demoList } from '@/lib/demoStore';
import { CARD_FILTERS, type DashboardCardFilter } from '@/lib/dashboardFilters';
import {
  updateServiceField,
  type ServiceQuickField, type ServiceQuickValue,
} from '@/services/serviceFields';

interface DashboardData {
  services: Service[];
  teams: Team[];
  clients: Client[];
  categories: Category[];
  creditsTotal: number;
  occurrencesCount: number;
  deductedPoints: number;
  activeTeams: number;
}

interface DashboardCardDef {
  label: string;
  value: number;
  icon: typeof Clock;
  tone: StatTone;
  filter?: DashboardCardFilter;
  route?: string;
  hint?: string;
}

export function Dashboard() {
  const { viewMode, setViewMode, notify, demoMode, profile } = useApp();
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardData | null>(null);
  const [serviceTeams, setServiceTeams] = useState<Map<string, Set<string>>>(new Map());
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [fStatus, setFStatus] = useState('');
  const [fPriority, setFPriority] = useState('');
  const [fCategory, setFCategory] = useState('');
  const [fTeam, setFTeam] = useState('');
  const [updatingFields, setUpdatingFields] = useState<Set<string>>(new Set());
  const [confirmStatusTarget, setConfirmStatusTarget] = useState<{ service: Service; nextStatus: ServiceStatus } | null>(null);
  const [cardFilter, setCardFilter] = useState<DashboardCardFilter | null>(null);
  const servicesSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      if (demoMode) {
        const allServices = demoList<Service>('services');
        const allTeams = demoList<Team>('teams');
        const clientsList = demoList<Client>('clients');
        const catsList = demoList<Category>('categories');
        const creditsRows = demoList<{ points: number }>('point_credits');
        const occRows = demoList<{ points_deducted: number }>('occurrences');
        const visitRows = demoList<{ service_id: string; team_id: string }>('visits');
        const svcTeams = new Map<string, Set<string>>();
        for (const v of visitRows) {
          if (!svcTeams.has(v.service_id)) svcTeams.set(v.service_id, new Set());
          svcTeams.get(v.service_id)!.add(v.team_id);
        }
        setServiceTeams(svcTeams);
        setData({
          services: allServices,
          teams: allTeams,
          clients: clientsList,
          categories: catsList,
          creditsTotal: creditsRows.reduce((a, r) => a + (r.points || 0), 0),
          occurrencesCount: occRows.length,
          deductedPoints: occRows.reduce((a, r) => a + (r.points_deducted || 0), 0),
          activeTeams: allTeams.filter((t) => t.active).length,
        });
        setLoading(false);
        return;
      }
      const [svc, teams, clients, cats, credits, occ, visitsRes] = await Promise.all([
        supabase.from('services').select('*').order('created_at', { ascending: false }),
        supabase.from('teams').select('*'),
        supabase.from('clients').select('id, name'),
        supabase.from('categories').select('id, name, description, active, created_at'),
        supabase.from('point_credits').select('points'),
        supabase.from('occurrences').select('points_deducted'),
        supabase.from('visits').select('service_id, team_id'),
      ]);
      if (svc.error || teams.error) {
        notify('error', 'Falha ao carregar o painel. Tente recarregar a página.');
        setLoading(false);
        return;
      }
      const allServices = (svc.data ?? []) as Service[];
      const allTeams = (teams.data ?? []) as Team[];
      const clientsList = (clients.data ?? []) as Client[];
      const catsList = (cats.data ?? []) as Category[];
      const creditsRows = (credits.data ?? []) as { points: number }[];
      const occRows = (occ.data ?? []) as { points_deducted: number }[];

      const svcTeams = new Map<string, Set<string>>();
      for (const v of (visitsRes.data ?? []) as { service_id: string; team_id: string }[]) {
        if (!svcTeams.has(v.service_id)) svcTeams.set(v.service_id, new Set());
        svcTeams.get(v.service_id)!.add(v.team_id);
      }
      setServiceTeams(svcTeams);

      setData({
        services: allServices,
        teams: allTeams,
        clients: clientsList,
        categories: catsList,
        creditsTotal: creditsRows.reduce((a, r) => a + r.points, 0),
        occurrencesCount: occRows.length,
        deductedPoints: occRows.reduce((a, r) => a + r.points_deducted, 0),
        activeTeams: allTeams.filter((t) => t.active).length,
      });
      setLoading(false);
    })();
  }, [notify, demoMode]);

  const filtered = useMemo(() => {
    if (!data) return [];
    return data.services.filter((s) => {
      if (cardFilter && !CARD_FILTERS[cardFilter].matches(s)) return false;
      if (fStatus && s.status !== fStatus) return false;
      if (fPriority && s.priority !== fPriority) return false;
      if (fCategory && s.category_id !== fCategory) return false;
      if (fTeam) {
        const teams = serviceTeams.get(s.id);
        if (!teams || !teams.has(fTeam)) return false;
      }
      if (search) {
        const q = search.toLowerCase();
        const client = data.clients.find((c) => c.id === s.client_id);
        if (
          !s.name.toLowerCase().includes(q) &&
          !(s.code.toLowerCase().includes(q) || formatServiceCode(s.code).toLowerCase().includes(q)) &&
          !(client?.name.toLowerCase().includes(q))
        ) return false;
      }
      return true;
    });
  }, [data, search, fStatus, fPriority, fCategory, fTeam, serviceTeams, cardFilter]);

  const activeServices = useMemo(
    () => filtered.filter((s) => s.status !== 'concluido' && s.status !== 'cancelado'),
    [filtered],
  );
  const concludedServices = useMemo(
    () => filtered.filter((s) => s.status === 'concluido'),
    [filtered],
  );
  const canceledServices = useMemo(
    () => filtered.filter((s) => s.status === 'cancelado'),
    [filtered],
  );

  const counts = useMemo(() => {
    const list = data?.services ?? [];
    const by = (status: ServiceStatus) => list.filter((s) => s.status === status).length;
    return {
      aguardando: by('aguardando'),
      em_andamento: by('em_andamento'),
      pausado: by('pausado'),
      concluido: by('concluido'),
      cancelado: by('cancelado'),
      urgentes: list.filter((s) => s.priority === 'urgente' && s.status !== 'concluido' && s.status !== 'cancelado').length,
      alta: list.filter((s) => s.priority === 'alta' && s.status !== 'concluido' && s.status !== 'cancelado').length,
    };
  }, [data]);

  const applyServiceFieldChange = async (service: Service, field: ServiceQuickField, value: ServiceQuickValue) => {
    if (service[field] === value) return;
    if (!profile) { notify('error', 'É necessário um perfil ativo para alterar o serviço.'); return; }

    const key = `${service.id}:${field}`;
    if (updatingFields.has(key)) return;
    setUpdatingFields((prev) => new Set(prev).add(key));

    try {
      const currentService = data?.services.find((item) => item.id === service.id) ?? service;
      const updated = await updateServiceField(currentService, field, value, {
        demoMode,
        userId: profile.id,
        userEmail: profile.email,
      });
      setData((prev) => prev ? {
        ...prev,
        services: prev.services.map((item) => item.id === service.id ? { ...item, [field]: updated[field] } : item),
      } : prev);

      const fieldLabel = field === 'status' ? 'Status' : 'Prioridade';
      notify(demoMode ? 'info' : 'success', demoMode
        ? `${fieldLabel} atualizado localmente (modo demonstração, não persistido no banco).`
        : `${fieldLabel} atualizado.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Não foi possível atualizar o serviço.');
    } finally {
      setUpdatingFields((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  };

  const requestStatusChange = (service: Service, nextStatus: ServiceStatus) => {
    if (service.status === nextStatus) return;
    if (nextStatus === 'concluido' || nextStatus === 'cancelado') {
      setConfirmStatusTarget({ service, nextStatus });
      return;
    }
    void applyServiceFieldChange(service, 'status', nextStatus);
  };

  const requestPriorityChange = (service: Service, priority: ServicePriority) => {
    if (service.priority === priority) return;
    void applyServiceFieldChange(service, 'priority', priority);
  };

  const scrollTo = (ref: React.RefObject<HTMLElement | null>) => {
    window.requestAnimationFrame(() => {
      ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const handleCardActivate = (card: DashboardCardDef) => {
    if (card.filter) {
      // Substitui qualquer filtro de card anterior; clicar no mesmo remove.
      // Status/prioridade dos selects são limpos para não conflitar com o card;
      // busca, categoria e equipe continuam combináveis.
      setFStatus('');
      setFPriority('');
      setCardFilter((current) => current === card.filter ? null : card.filter!);
      scrollTo(servicesSectionRef);
      return;
    }
    if (card.route) {
      navigate(card.route);
    }
  };

  const clearAllFilters = () => {
    setCardFilter(null);
    setFStatus('');
    setFPriority('');
    setFCategory('');
    setFTeam('');
    setSearch('');
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="VISÃO GERAL"
          title="Dashboard"
          description="Serviços, operação e produção em tempo real."
          actions={
            <button onClick={() => navigate('/servicos?new=1')} className="sigep-btn-primary">
              <Plus className="h-4 w-4" /> Novo serviço
            </button>
          }
        />
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="sigep-stat-card sigep-panel min-h-[132px] p-4 sm:min-h-[152px] sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="h-11 w-11 rounded-lg bg-slate-200/80 dark:bg-white/[0.06]" />
                <div className="mt-2 h-2.5 w-2.5 rounded-full bg-slate-200/80 dark:bg-white/[0.08]" />
              </div>
              <div className="mt-5 space-y-2.5">
                <div className="h-8 w-20 rounded-md bg-slate-200/80 dark:bg-white/[0.07]" />
                <div className="h-3 w-28 rounded bg-slate-100 dark:bg-white/[0.05]" />
              </div>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="sigep-panel flex items-center gap-4 p-4 sm:p-5">
              <div className="h-11 w-11 rounded-xl bg-slate-200/80 dark:bg-white/[0.06]" />
              <div className="space-y-2">
                <div className="h-3 w-32 rounded bg-slate-100 dark:bg-white/[0.05]" />
                <div className="h-7 w-16 rounded bg-slate-200/80 dark:bg-white/[0.07]" />
              </div>
            </div>
          ))}
        </div>
        <div className="sigep-panel overflow-hidden">
          <div className="border-b border-slate-200/80 px-5 py-4 dark:border-white/[0.07]">
            <div className="h-5 w-28 rounded bg-slate-200/80 dark:bg-white/[0.07]" />
            <div className="mt-2 h-3 w-64 max-w-full rounded bg-slate-100 dark:bg-white/[0.05]" />
          </div>
          <div className="grid grid-cols-1 gap-3 border-b border-slate-100 bg-slate-50/60 p-4 dark:border-white/[0.06] dark:bg-white/[0.015] sm:grid-cols-2 lg:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-10 rounded-xl bg-slate-200/70 dark:bg-white/[0.05]" />
            ))}
          </div>
          <div className="p-5">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="sigep-panel h-40 rounded-2xl p-4" />
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const cards: DashboardCardDef[] = [
    { label: 'Aguardando', value: counts.aguardando, icon: Clock, tone: 'amber', filter: 'aguardando' },
    { label: 'Urgentes ativos', value: counts.urgentes, icon: Flame, tone: 'red', filter: 'urgentes-ativos' },
    { label: 'Alta prioridade', value: counts.alta, icon: AlertTriangle, tone: 'orange', filter: 'alta-prioridade' },
    { label: 'Em andamento', value: counts.em_andamento, icon: Play, tone: 'sky', filter: 'em-andamento' },
    { label: 'Pausados', value: counts.pausado, icon: Pause, tone: 'slate', filter: 'pausados' },
    { label: 'Concluídos', value: counts.concluido, icon: CheckCircle2, tone: 'emerald', filter: 'concluidos' },
    { label: 'Equipes ativas', value: data?.activeTeams ?? 0, icon: HardHat, tone: 'blue', route: '/equipes', hint: 'Abrir Equipes' },
    { label: 'Produção (pontos)', value: data?.creditsTotal ?? 0, icon: Trophy, tone: 'brand', route: '/producao', hint: 'Abrir Produção e Pontos' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="VISÃO GERAL"
        title="Dashboard"
        description="Serviços, operação e produção em tempo real."
        actions={
          <button onClick={() => navigate('/servicos?new=1')} className="sigep-btn-primary">
            <Plus className="h-4 w-4" /> Novo serviço
          </button>
        }
      />

      <Reveal className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {cards.map((c, i) => (
          <StatCard
            key={c.label}
            label={c.label}
            value={c.value}
            icon={c.icon}
            tone={c.tone}
            delay={i * 35}
            active={c.filter ? cardFilter === c.filter : false}
            hint={c.hint}
            onClick={() => handleCardActivate(c)}
          />
        ))}
      </Reveal>

      <Reveal className="grid grid-cols-1 gap-4 md:grid-cols-3" delay={45}>
        <SummaryMini label="Ocorrências registradas" value={data?.occurrencesCount ?? 0} tone="amber" />
        <SummaryMini label="Pontos descontados" value={data?.deductedPoints ?? 0} tone="red" />
        <SummaryMini label="Serviços cancelados" value={counts.cancelado} tone="slate" />
      </Reveal>

      <div ref={servicesSectionRef} className="sigep-panel scroll-mt-8 overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200/80 px-5 py-4 dark:border-white/[0.07]">
          <Reveal className="mr-auto min-w-0" delay={80}>
            <div className="flex items-center gap-2.5">
              <span className="h-4 w-1 rounded-full bg-brand-500 shadow-[0_0_10px_rgba(140,0,242,0.45)]" aria-hidden="true" />
              <h2 className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white">Serviços</h2>
              <span className="inline-flex items-center rounded-full border border-brand-200/70 bg-brand-50 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-brand-700 dark:border-brand-500/25 dark:bg-brand-500/10 dark:text-brand-300">
                {filtered.length}
              </span>
            </div>
            <p className="mt-0.5 truncate pl-3.5 text-xs text-slate-500 dark:text-slate-400">
              Acompanhe a operação e atualize prioridade e status
            </p>
            {cardFilter && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2 pl-3.5">
                <span className="inline-flex items-center rounded-full border border-brand-200/70 bg-brand-50 px-2.5 py-1 text-[11px] font-semibold text-brand-700 dark:border-brand-500/25 dark:bg-brand-500/10 dark:text-brand-300">
                  Exibindo serviços: {CARD_FILTERS[cardFilter].label}
                </span>
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:border-brand-300 hover:text-brand-700 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300 dark:hover:border-brand-500/40 dark:hover:text-brand-300"
                >
                  Limpar filtro
                </button>
              </div>
            )}
          </Reveal>
          <div className="flex items-center gap-1 rounded-xl bg-slate-100/90 p-1 dark:bg-white/[0.05]">
            <button
              onClick={() => setViewMode('cards')}
              className={cn(
                'rounded-lg p-1.5 transition-all',
                viewMode === 'cards'
                  ? 'bg-white text-brand-600 shadow-sm ring-1 ring-slate-200/70 dark:bg-brand-500/25 dark:text-brand-200 dark:ring-brand-500/30'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white'
              )}
              aria-label="Visualização em cards"
              aria-pressed={viewMode === 'cards'}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={cn(
                'rounded-lg p-1.5 transition-all',
                viewMode === 'list'
                  ? 'bg-white text-brand-600 shadow-sm ring-1 ring-slate-200/70 dark:bg-brand-500/25 dark:text-brand-200 dark:ring-brand-500/30'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white'
              )}
              aria-label="Visualização em lista"
              aria-pressed={viewMode === 'list'}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 border-b border-slate-100 bg-slate-50/60 p-4 dark:border-white/[0.06] dark:bg-white/[0.015] sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <TextInput placeholder="Buscar por nome, código, cliente..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
          </div>
          <Select value={fStatus} onChange={(e) => {
            setFStatus(e.target.value);
            if (e.target.value) setCardFilter(null);
          }}>
            <option value="">Todos os status</option>
            {Object.entries(SERVICE_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Select value={fPriority} onChange={(e) => {
            setFPriority(e.target.value);
            if (e.target.value) setCardFilter(null);
          }}>
            <option value="">Todas as prioridades</option>
            {Object.entries(SERVICE_PRIORITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Select value={fCategory} onChange={(e) => setFCategory(e.target.value)}>
            <option value="">Todas as categorias</option>
            {(data?.categories ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select value={fTeam} onChange={(e) => setFTeam(e.target.value)}>
            <option value="">Todas as equipes</option>
            {(data?.teams ?? []).filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
        </div>

        <div className="relative p-4 sm:p-5">
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-[radial-gradient(40%_60%_at_15%_100%,rgba(140,0,242,0.16),transparent_70%),radial-gradient(35%_55%_at_85%_100%,rgba(56,189,248,0.1),transparent_70%)]" aria-hidden="true" />
          {filtered.length === 0 ? (
            <div className="relative flex flex-col items-center justify-center py-12 text-center">
              <div className="relative mb-5">
                <div className="absolute -inset-4 rounded-full bg-brand-500/10" aria-hidden="true" />
                <div className="relative flex h-20 w-20 items-center justify-center rounded-2xl border border-brand-500/25 bg-gradient-to-b from-brand-500/20 to-brand-700/10 text-brand-300 shadow-[0_0_30px_rgba(140,0,242,0.18)]">
                  <ClipboardList className="h-10 w-10" />
                </div>
              </div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">Nenhum serviço encontrado</h3>
              <p className="mt-2 max-w-sm text-sm text-slate-500 dark:text-slate-400">
                {cardFilter
                  ? `Nenhum serviço foi encontrado para o filtro "${CARD_FILTERS[cardFilter].label}".`
                  : 'Ajuste os filtros ou cadastre um novo serviço para começar a acompanhar a operação.'}
              </p>
              <button onClick={() => navigate('/servicos?new=1')} className="sigep-btn-primary mt-5">
                <Plus className="h-4 w-4" /> Cadastrar serviço
              </button>
            </div>
          ) : (
            <div className="relative space-y-8">
              {activeServices.length > 0 && (
                <section aria-label="Serviços ativos">
                  <ServicesSectionHeader
                    title="Serviços ativos"
                    count={activeServices.length}
                    tone="active"
                  />
                  {viewMode === 'cards' ? (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                      {activeServices.map((s) => (
                        <ServiceCard
                          key={s.id}
                          service={s}
                          clients={data?.clients ?? []}
                          onOpen={() => navigate(`/servicos/${s.id}`)}
                          onStatusChange={(status) => requestStatusChange(s, status)}
                          onPriorityChange={(priority) => requestPriorityChange(s, priority)}
                          statusSaving={updatingFields.has(`${s.id}:status`)}
                          prioritySaving={updatingFields.has(`${s.id}:priority`)}
                        />
                      ))}
                    </div>
                  ) : (
                    <ServicesTable
                      services={activeServices}
                      clients={data?.clients ?? []}
                      updatingFields={updatingFields}
                      onOpen={(id) => navigate(`/servicos/${id}`)}
                      onStatusChange={requestStatusChange}
                      onPriorityChange={requestPriorityChange}
                    />
                  )}
                </section>
              )}

              {concludedServices.length > 0 && (
                <section aria-label="Serviços concluídos">
                  <ServicesSectionHeader
                    title="Serviços concluídos"
                    count={concludedServices.length}
                    tone="completed"
                  />
                  {viewMode === 'cards' ? (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                      {concludedServices.map((s) => (
                        <ServiceCard
                          key={s.id}
                          service={s}
                          clients={data?.clients ?? []}
                          onOpen={() => navigate(`/servicos/${s.id}`)}
                          onStatusChange={(status) => requestStatusChange(s, status)}
                          onPriorityChange={(priority) => requestPriorityChange(s, priority)}
                          statusSaving={updatingFields.has(`${s.id}:status`)}
                          prioritySaving={updatingFields.has(`${s.id}:priority`)}
                        />
                      ))}
                    </div>
                  ) : (
                    <ServicesTable
                      services={concludedServices}
                      clients={data?.clients ?? []}
                      updatingFields={updatingFields}
                      onOpen={(id) => navigate(`/servicos/${id}`)}
                      onStatusChange={requestStatusChange}
                      onPriorityChange={requestPriorityChange}
                    />
                  )}
                </section>
              )}

              {canceledServices.length > 0 && (
                <section aria-label="Serviços cancelados">
                  <ServicesSectionHeader
                    title="Serviços cancelados"
                    count={canceledServices.length}
                    tone="canceled"
                  />
                  {viewMode === 'cards' ? (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                      {canceledServices.map((s) => (
                        <ServiceCard
                          key={s.id}
                          service={s}
                          clients={data?.clients ?? []}
                          onOpen={() => navigate(`/servicos/${s.id}`)}
                          onStatusChange={(status) => requestStatusChange(s, status)}
                          onPriorityChange={(priority) => requestPriorityChange(s, priority)}
                          statusSaving={updatingFields.has(`${s.id}:status`)}
                          prioritySaving={updatingFields.has(`${s.id}:priority`)}
                        />
                      ))}
                    </div>
                  ) : (
                    <ServicesTable
                      services={canceledServices}
                      clients={data?.clients ?? []}
                      updatingFields={updatingFields}
                      onOpen={(id) => navigate(`/servicos/${id}`)}
                      onStatusChange={requestStatusChange}
                      onPriorityChange={requestPriorityChange}
                    />
                  )}
                </section>
              )}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={!!confirmStatusTarget}
        title={confirmStatusTarget?.nextStatus === 'cancelado' ? 'Confirmar cancelamento' : 'Confirmar conclusão'}
        message={confirmStatusTarget ? `O status de "${confirmStatusTarget.service.name}" será alterado de ${SERVICE_STATUS_LABELS[confirmStatusTarget.service.status]} para ${SERVICE_STATUS_LABELS[confirmStatusTarget.nextStatus]}. Prioridade, pontos, visitas e produção não serão alterados.${confirmStatusTarget.nextStatus === 'cancelado' ? ' Créditos de produção já registrados permanecem no histórico.' : ''}` : ''}
        confirmLabel={confirmStatusTarget?.nextStatus === 'cancelado' ? 'Cancelar serviço' : 'Concluir serviço'}
        danger={confirmStatusTarget?.nextStatus === 'cancelado'}
        onConfirm={() => {
          const target = confirmStatusTarget;
          if (!target) return;
          setConfirmStatusTarget(null);
          const current = data?.services.find((item) => item.id === target.service.id) ?? target.service;
          void applyServiceFieldChange(current, 'status', target.nextStatus);
        }}
        onCancel={() => setConfirmStatusTarget(null)}
      />
    </div>
  );
}

type StatTone = 'amber' | 'red' | 'orange' | 'sky' | 'slate' | 'emerald' | 'blue' | 'brand';

const STAT_TONES: Record<StatTone, { icon: string; dot: string; halo: string }> = {
  amber: {
    icon: 'border-amber-200/90 bg-amber-50 text-amber-600 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300',
    dot: 'bg-amber-500 dark:bg-amber-400',
    halo: 'bg-amber-400/20 dark:bg-amber-500/15',
  },
  red: {
    icon: 'border-red-200/90 bg-red-50 text-red-600 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-400',
    dot: 'bg-red-500 dark:bg-red-400',
    halo: 'bg-red-400/20 dark:bg-red-500/15',
  },
  orange: {
    icon: 'border-orange-200/90 bg-orange-50 text-orange-600 dark:border-orange-500/25 dark:bg-orange-500/10 dark:text-orange-300',
    dot: 'bg-orange-500 dark:bg-orange-400',
    halo: 'bg-orange-400/20 dark:bg-orange-500/15',
  },
  sky: {
    icon: 'border-sky-200/90 bg-sky-50 text-sky-600 dark:border-sky-500/25 dark:bg-sky-500/10 dark:text-sky-300',
    dot: 'bg-sky-500 dark:bg-sky-400',
    halo: 'bg-sky-400/20 dark:bg-sky-500/15',
  },
  slate: {
    icon: 'border-slate-200 bg-slate-100/80 text-slate-600 dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-300',
    dot: 'bg-slate-400 dark:bg-slate-500',
    halo: 'bg-slate-400/10 dark:bg-white/[0.04]',
  },
  emerald: {
    icon: 'border-emerald-200/90 bg-emerald-50 text-emerald-600 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300',
    dot: 'bg-emerald-500 dark:bg-emerald-400',
    halo: 'bg-emerald-400/20 dark:bg-emerald-500/15',
  },
  blue: {
    icon: 'border-blue-200/90 bg-blue-50 text-blue-600 dark:border-blue-500/25 dark:bg-blue-500/10 dark:text-blue-300',
    dot: 'bg-blue-500 dark:bg-blue-400',
    halo: 'bg-blue-400/20 dark:bg-blue-500/15',
  },
  brand: {
    icon: 'border-brand-200/90 bg-brand-50 text-brand-600 dark:border-brand-500/30 dark:bg-brand-500/15 dark:text-brand-300',
    dot: 'bg-brand-500 dark:bg-brand-400',
    halo: 'bg-brand-400/25 dark:bg-brand-500/20',
  },
};

const STAT_GLOW: Record<StatTone, string> = {
  amber: 'rgba(250, 204, 21, 0.22)',
  red: 'rgba(239, 68, 68, 0.22)',
  orange: 'rgba(249, 115, 22, 0.22)',
  sky: 'rgba(14, 165, 233, 0.22)',
  slate: 'rgba(148, 163, 184, 0.18)',
  emerald: 'rgba(16, 185, 129, 0.22)',
  blue: 'rgba(59, 130, 246, 0.22)',
  brand: 'rgba(140, 0, 242, 0.26)',
};

function StatCard({
  label, value, icon: Icon, tone, delay = 0, active = false, hint, onClick,
}: {
  label: string;
  value: number;
  icon: typeof Clock;
  tone: StatTone;
  delay?: number;
  active?: boolean;
  hint?: string;
  onClick: () => void;
}) {
  const t = STAT_TONES[tone];
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={hint ?? `Filtrar por ${label}`}
      className={cn(
        'sigep-panel sigep-stat-card sigep-panel-hover group relative flex min-h-[132px] w-full cursor-pointer flex-col justify-between overflow-hidden p-4 text-left animate-rise-in sm:min-h-[152px] sm:p-5',
        'transition-[transform,border-color,box-shadow,background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-1 active:translate-y-0',
        active && 'border-brand-400/90 ring-2 ring-brand-500/60 ring-offset-2 ring-offset-white dark:border-brand-400/60 dark:ring-brand-400/50 dark:ring-offset-[#0E0E12]'
      )}
      style={{ animationDelay: `${delay}ms`, '--sigep-stat-glow': STAT_GLOW[tone] } as React.CSSProperties}
    >
      <div
        className={cn('pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full opacity-60 transition-opacity duration-300 group-hover:opacity-90', t.halo, active && 'opacity-90')}
        aria-hidden="true"
      />
      <div className="relative flex items-start justify-between gap-3">
        <span data-card-icon className={cn('inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border shadow-sm', t.icon)}>
          <Icon className="h-5 w-5" />
        </span>
        <span className="relative mt-2 flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
          <span className={cn('absolute inset-0 rounded-full animate-pulse-dot', t.dot)} />
          <span className={cn('relative h-2.5 w-2.5 rounded-full ring-4 ring-white/70 dark:ring-black/30', t.dot)} />
        </span>
      </div>
      <div className="relative mt-5">
        <p className="text-[26px] font-semibold leading-none tracking-tight text-slate-900 tabular-nums dark:text-white sm:text-[32px]">
          {value.toLocaleString('pt-BR')}
        </p>
        <p className="mt-2.5 flex items-center gap-1.5 text-[13px] font-medium leading-snug text-slate-500 dark:text-slate-400">
          <span>{label}</span>
          {active && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500 dark:bg-brand-400" aria-hidden="true" />}
        </p>
      </div>
    </button>
  );
}

const PRIORITY_CARD_STYLES: Record<ServicePriority, {
  border: string;
  stripe: string;
  glow: string;
  hover: string;
  wash: string;
}> = {
  urgente: {
    border: 'border-red-300/80 dark:border-red-500/35',
    stripe: 'bg-red-500',
    glow: 'shadow-[0_0_0_1px_rgba(239,68,68,0.06),0_14px_30px_-22px_rgba(239,68,68,0.55)] dark:shadow-[0_0_0_1px_rgba(239,68,68,0.10),0_16px_34px_-22px_rgba(239,68,68,0.45)]',
    hover: 'hover:border-red-400/90 dark:hover:border-red-400/55',
    wash: 'bg-gradient-to-b from-red-500/[0.055] to-transparent dark:from-red-500/[0.10]',
  },
  alta: {
    border: 'border-orange-300/80 dark:border-orange-500/30',
    stripe: 'bg-orange-500',
    glow: 'shadow-[0_0_0_1px_rgba(249,115,22,0.05),0_12px_28px_-22px_rgba(249,115,22,0.40)] dark:shadow-[0_0_0_1px_rgba(249,115,22,0.08),0_14px_30px_-22px_rgba(249,115,22,0.32)]',
    hover: 'hover:border-orange-400/90 dark:hover:border-orange-400/50',
    wash: 'bg-gradient-to-b from-orange-500/[0.05] to-transparent dark:from-orange-500/[0.09]',
  },
  media: {
    border: 'border-yellow-300/80 dark:border-yellow-500/25',
    stripe: 'bg-yellow-400 dark:bg-yellow-500',
    glow: 'shadow-[0_0_0_1px_rgba(234,179,8,0.04),0_10px_24px_-22px_rgba(234,179,8,0.28)] dark:shadow-[0_0_0_1px_rgba(234,179,8,0.06),0_12px_26px_-22px_rgba(234,179,8,0.20)]',
    hover: 'hover:border-yellow-400/90 dark:hover:border-yellow-400/45',
    wash: 'bg-gradient-to-b from-yellow-400/[0.05] to-transparent dark:from-yellow-400/[0.08]',
  },
  baixa: {
    border: 'border-green-300/80 dark:border-green-500/25',
    stripe: 'bg-green-500',
    glow: 'shadow-[0_0_0_1px_rgba(34,197,94,0.03),0_10px_24px_-22px_rgba(34,197,94,0.22)] dark:shadow-[0_0_0_1px_rgba(34,197,94,0.05),0_12px_26px_-22px_rgba(34,197,94,0.16)]',
    hover: 'hover:border-green-400/90 dark:hover:border-green-400/45',
    wash: 'bg-gradient-to-b from-green-500/[0.04] to-transparent dark:from-green-500/[0.08]',
  },
};

function CompletedWatermark({ variant = 'card' }: { variant?: 'card' | 'row' }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
    >
      <svg
        viewBox="0 0 220 180"
        className={cn(
          'absolute top-1/2 -translate-y-1/2 -rotate-12 text-emerald-500/[0.12] dark:text-emerald-400/[0.11]',
          variant === 'card'
            ? '-right-[2%] h-[155%] w-full'
            : '-right-[4%] h-[220%] w-[64%]',
        )}
        fill="none"
      >
        <path
          d="M34 96 L86 146 L188 34"
          stroke="currentColor"
          strokeWidth="24"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

function ServicesSectionHeader({
  title,
  count,
  tone,
}: {
  title: string;
  count: number;
  tone: 'active' | 'completed' | 'canceled';
}) {
  const dot = {
    active: 'bg-brand-500 shadow-[0_0_0_4px_rgba(140,0,242,0.12)]',
    completed: 'bg-emerald-500 shadow-[0_0_0_4px_rgba(16,185,129,0.12)]',
    canceled: 'bg-slate-400 shadow-[0_0_0_4px_rgba(148,163,184,0.12)]',
  }[tone];
  const badge = {
    active: 'bg-slate-100 text-slate-600 ring-1 ring-slate-200/80 dark:bg-white/[0.05] dark:text-slate-300 dark:ring-white/10',
    completed: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/25',
    canceled: 'bg-slate-100 text-slate-500 ring-1 ring-slate-200/80 dark:bg-white/[0.04] dark:text-slate-400 dark:ring-white/10',
  }[tone];
  return (
    <div className="mb-4 flex items-center gap-3">
      <span className={cn('h-2 w-2 shrink-0 rounded-full', dot)} aria-hidden="true" />
      <h3 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-white">{title}</h3>
      <span className={cn('inline-flex min-w-6 items-center justify-center rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums', badge)}>
        {count}
      </span>
      <span className="h-px flex-1 bg-slate-200/80 dark:bg-white/[0.07]" aria-hidden="true" />
    </div>
  );
}

function ServicesTable({
  services,
  clients,
  updatingFields,
  onOpen,
  onStatusChange,
  onPriorityChange,
}: {
  services: Service[];
  clients: Client[];
  updatingFields: Set<string>;
  onOpen: (id: string) => void;
  onStatusChange: (service: Service, status: ServiceStatus) => void;
  onPriorityChange: (service: Service, priority: ServicePriority) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-white/[0.07]">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50/80 text-left text-slate-500 dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-slate-400">
            <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide">Código</th>
            <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide">Serviço</th>
            <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide">Cliente</th>
            <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide">Prioridade</th>
            <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide">Status</th>
            <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide">Pontos</th>
          </tr>
        </thead>
        <tbody>
          {services.map((s) => {
            const client = clients.find((c) => c.id === s.client_id);
            const concluded = s.status === 'concluido';
            return (
              <tr
                key={s.id}
                onClick={() => onOpen(s.id)}
                className={cn(
                  'cursor-pointer border-b border-slate-100 transition-colors last:border-0 dark:border-white/[0.05]',
                  concluded
                    ? 'bg-emerald-50/30 hover:bg-emerald-50/60 dark:bg-emerald-500/[0.03] dark:hover:bg-emerald-500/[0.06]'
                    : 'hover:bg-slate-50/80 dark:hover:bg-white/[0.04]',
                )}
              >
                <td className="px-4 py-3 font-mono text-xs text-slate-500 dark:text-slate-400">{formatServiceCode(s.code)}</td>
                <td className="relative overflow-hidden px-4 py-3">
                  {concluded && <CompletedWatermark variant="row" />}
                  <span className="relative z-[1] font-medium text-slate-900 dark:text-white">{s.name}</span>
                </td>
                <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{client?.name ?? '—'}</td>
                <td className="px-4 py-3">
                  <ServicePrioritySelect
                    value={s.priority}
                    onChange={(priority) => onPriorityChange(s, priority)}
                    saving={updatingFields.has(`${s.id}:priority`)}
                    ariaLabel={`Alterar prioridade de ${s.name}`}
                  />
                </td>
                <td className="px-4 py-3">
                  <ServiceStatusSelect
                    value={s.status}
                    onChange={(status) => onStatusChange(s, status)}
                    saving={updatingFields.has(`${s.id}:status`)}
                    ariaLabel={`Alterar status de ${s.name}`}
                  />
                </td>
                <td className="px-4 py-3 font-semibold tabular-nums text-slate-700 dark:text-slate-200">{s.points}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ServiceCard({
  service: s,
  clients,
  onOpen,
  onStatusChange,
  onPriorityChange,
  statusSaving,
  prioritySaving,
}: {
  service: Service;
  clients: Client[];
  onOpen: () => void;
  onStatusChange: (status: ServiceStatus) => void;
  onPriorityChange: (priority: ServicePriority) => void;
  statusSaving?: boolean;
  prioritySaving?: boolean;
}) {
  const client = clients.find((c) => c.id === s.client_id);
  const priorityStyle = PRIORITY_CARD_STYLES[s.priority];
  const concluded = s.status === 'concluido';
  return (
    <div
      onClick={onOpen}
      className={cn(
        'sigep-panel group relative cursor-pointer overflow-hidden rounded-2xl p-4 pl-5 text-left transition-[transform,border-color,box-shadow,background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
        'hover:-translate-y-1 active:translate-y-0',
        concluded
          ? 'border-emerald-400/70 shadow-[0_0_0_1px_rgba(16,185,129,0.08),0_14px_30px_-22px_rgba(16,185,129,0.35)] hover:border-emerald-400 dark:border-emerald-500/35 dark:shadow-[0_0_0_1px_rgba(16,185,129,0.10),0_16px_34px_-22px_rgba(16,185,129,0.28)] dark:hover:border-emerald-400/55'
          : cn(priorityStyle.border, priorityStyle.glow, priorityStyle.hover),
      )}
    >
      <span className={cn('absolute inset-y-0 left-0 w-1', concluded ? 'bg-emerald-500' : priorityStyle.stripe)} aria-hidden="true" />
      <span
        className={cn(
          'pointer-events-none absolute inset-x-0 top-0 h-16 opacity-60',
          concluded ? 'bg-gradient-to-b from-emerald-500/[0.08] to-transparent dark:from-emerald-500/[0.12]' : priorityStyle.wash,
        )}
        aria-hidden="true"
      />
      {concluded && <CompletedWatermark />}

      <div className="relative z-[1] flex items-start justify-between gap-3">
        <span className="min-w-0 truncate pt-1 font-mono text-[11px] text-slate-400 dark:text-slate-500">{formatServiceCode(s.code)}</span>
        <div className="shrink-0">
          <ServicePrioritySelect
            value={s.priority}
            onChange={onPriorityChange}
            saving={prioritySaving}
            ariaLabel={`Alterar prioridade de ${s.name}`}
          />
        </div>
      </div>

      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onOpen(); }}
        className="relative z-[1] mt-3 line-clamp-2 w-full text-left text-base font-semibold leading-snug text-slate-900 transition-colors hover:text-brand-600 dark:text-white dark:hover:text-brand-300"
      >
        {s.name}
      </button>

      <p className="relative z-[1] mt-2 line-clamp-2 min-h-[2.5rem] text-sm leading-relaxed text-slate-600 dark:text-slate-300">
        {s.description?.trim() ? s.description : <span className="text-slate-400 dark:text-slate-500">Sem descrição</span>}
      </p>
      <p className="relative z-[1] mt-2 truncate text-xs text-slate-500 dark:text-slate-400">{client?.name ?? 'Sem cliente'}</p>

      <div className="relative z-[1] mt-4 flex items-end justify-between gap-3 border-t border-slate-200/80 pt-3 dark:border-white/[0.07]">
        <div className="min-w-0">
          <ServiceStatusSelect
            value={s.status}
            onChange={onStatusChange}
            saving={statusSaving}
            ariaLabel={`Alterar status de ${s.name}`}
          />
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500">Pontuação</p>
          <p className="mt-0.5 text-sm font-semibold tabular-nums text-brand-700 dark:text-brand-300">{s.points} pts</p>
        </div>
      </div>

      <p className="relative z-[1] mt-3 text-[11px] text-slate-400 dark:text-slate-500">Criado em {formatDate(s.created_at)}</p>
    </div>
  );
}

function SummaryMini({ label, value, tone }: { label: string; value: number; tone: 'amber' | 'red' | 'slate' }) {
  const tones = {
    amber: {
      icon: 'border-amber-200/90 bg-amber-50 text-amber-600 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300',
      value: 'text-slate-900 dark:text-white',
      dot: 'bg-amber-500 dark:bg-amber-400',
    },
    red: {
      icon: 'border-red-200/90 bg-red-50 text-red-600 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-400',
      value: 'text-slate-900 dark:text-white',
      dot: 'bg-red-500 dark:bg-red-400',
    },
    slate: {
      icon: 'border-slate-200 bg-slate-100/80 text-slate-600 dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-300',
      value: 'text-slate-900 dark:text-white',
      dot: 'bg-slate-400 dark:bg-slate-500',
    },
  } as const;
  const t = tones[tone];
  const Icon = tone === 'amber' ? CircleAlert : tone === 'red' ? AlertTriangle : Ban;
  return (
    <div className="sigep-panel sigep-panel-hover flex items-center gap-4 p-4">
      <span className={cn('inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border', t.icon)}>
        <Icon className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn('text-2xl font-semibold leading-none tracking-tight tabular-nums', t.value)}>{value.toLocaleString('pt-BR')}</p>
        <p className="mt-1.5 line-clamp-2 text-xs font-medium leading-snug text-slate-500 dark:text-slate-400">{label}</p>
      </div>
      <span className={cn('h-2 w-2 shrink-0 rounded-full', t.dot)} aria-hidden="true" />
    </div>
  );
}
