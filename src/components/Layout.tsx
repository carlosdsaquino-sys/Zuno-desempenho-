import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Briefcase, Users, HardHat, Wrench, Tags,
  Trophy, AlertTriangle, BarChart3, Settings, LogOut, Menu,
  Sun, Moon, X, FlaskConical, Sparkles,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Avatar } from '@/components/Avatar';
import { useApp } from '@/context/AppContext';
import { supabase } from '@/lib/supabase';
import { clearFormDraftsForUser } from '@/lib/useFormDraft';
import type { SystemUpdate, UserRole } from '@/lib/types';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  roles?: UserRole[];
}

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Menu principal',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/servicos', label: 'Serviços', icon: Briefcase },
      { to: '/clientes', label: 'Clientes', icon: Users },
      { to: '/equipes', label: 'Equipes', icon: HardHat },
      { to: '/tecnicos', label: 'Técnicos', icon: Wrench },
    ],
  },
  {
    title: 'Gestão e desempenho',
    items: [
      { to: '/configuracoes', label: 'Categorias e Segmentos', icon: Tags, roles: ['admin'] },
      { to: '/producao', label: 'Produção e Pontos', icon: Trophy },
      { to: '/ocorrencias', label: 'Ocorrências', icon: AlertTriangle },
      { to: '/relatorios', label: 'Relatórios', icon: BarChart3 },
    ],
  },
  {
    title: 'Configurações',
    items: [
      { to: '/admin', label: 'Configurações', icon: Settings },
    ],
  },
];

function getGreeting(hour: number) {
  if (hour >= 5 && hour < 12) return 'Bom dia!';
  if (hour >= 12 && hour < 18) return 'Boa tarde!';
  return 'Boa noite!';
}

function roleLabel(role?: UserRole) {
  return role === 'admin' ? 'Administrador' : role === 'manager' ? 'Gestãor' : role === 'operator' ? 'Operador' : 'Demonstração';
}

interface SidebarContentProps {
  variant: 'desktop' | 'mobile';
  collapsed: boolean;
  role?: UserRole;
  sessionActive: boolean;
  displayName: string;
  avatarLetter: string;
  avatarUrl?: string | null;
  avatarVariant?: 'gradient' | 'demo';
  roleLabel: string;
  hasUnreadUpdate: boolean;
  onLogout: () => void;
  onNavigate?: () => void;
}

const SidebarContent = memo(function SidebarContent({
  variant,
  collapsed,
  role,
  sessionActive,
  displayName,
  avatarLetter,
  avatarUrl,
  avatarVariant,
  roleLabel,
  hasUnreadUpdate,
  onLogout,
  onNavigate,
}: SidebarContentProps) {
  const isMobile = variant === 'mobile';
  const [tooltip, setTooltip] = useState<{ label: string; top: number; left: number } | null>(null);
  const navGroups = useMemo(
    () => NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.roles || item.roles.includes(role ?? 'operator')),
    })).filter((group) => group.items.length > 0),
    [role]
  );

  const showTooltip = useCallback((label: string, element: HTMLElement) => {
    if (isMobile || !collapsed) return;
    const rect = element.getBoundingClientRect();
    const top = rect.top + rect.height / 2;
    // The collapsed rail is always 80px wide, so tooltips sit just outside it.
    const left = 92;
    setTooltip((prev) =>
      prev && prev.label === label && prev.top === top && prev.left === left
        ? prev
        : { label, top, left }
    );
  }, [collapsed, isMobile]);

  const clearTooltip = useCallback(() => setTooltip(null), []);

  useEffect(() => {
    if (!collapsed) setTooltip(null);
  }, [collapsed]);

  return (
    <div className="relative flex h-full flex-col border-r border-slate-200/80 bg-white text-slate-600 transition-colors dark:border-white/[0.08] dark:bg-black dark:text-slate-300">
      {/* Ambient identity */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute inset-x-0 top-0 h-64 bg-[radial-gradient(18rem_10rem_at_30%_0%,rgba(140,0,242,0.10),transparent_70%)] dark:bg-[radial-gradient(20rem_12rem_at_30%_0%,rgba(140,0,242,0.22),transparent_70%)]" />
        <div className="absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-brand-600/[0.07] via-brand-600/[0.02] to-transparent dark:from-brand-600/[0.14] dark:via-brand-600/[0.03]" />
        <div className="absolute bottom-24 left-1/2 h-40 w-40 -translate-x-1/2 rounded-full bg-brand-500/[0.06]" />
      </div>

      {/* Marca */}
      <div
        className={cn(
          'relative z-10 flex h-16 shrink-0 items-center border-b border-slate-200/80 px-3 dark:border-white/[0.06]',
          isMobile ? 'justify-between gap-3 px-4' : collapsed ? 'justify-start' : 'justify-start gap-3'
        )}
      >
        <div
          className={cn(
            'flex min-w-0 items-center transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
            isMobile ? 'gap-3' : collapsed ? 'gap-0 translate-x-[186px]' : 'gap-3 translate-x-0'
          )}
        >
          <img
            src={collapsed && !isMobile ? '/branding/zuno-icon-512.png' : '/branding/zuno-desempenho-logo.png'}
            alt="Zuno"
            className={cn('shrink-0 object-contain', collapsed && !isMobile ? 'h-9 w-9' : 'h-9 w-auto max-w-[52px]')}
            draggable={false}
          />
          <div
            className={cn(
              'min-w-0 overflow-hidden transition-opacity duration-200 ease-out',
              isMobile || !collapsed ? 'max-w-[160px] opacity-100' : 'max-w-0 opacity-0'
            )}
          >
            <p className="text-sm font-bold leading-tight tracking-tight text-slate-900 dark:text-white">Zuno</p>
            <p className="truncaté text-[11px] leading-tight text-slate-500 dark:text-slate-400">Desempenho</p>
          </div>
        </div>
      </div>

      {/* Navegação */}
      <nav className="relative z-10 flex-1 overflow-y-auto px-3 py-4" onScroll={clearTooltip}>
        <div className="space-y-6">
          {navGroups.map((group) => (
            <div key={group.title}>
              <p
                className={cn(
                  'mb-2 overflow-hidden whitespace-nowrap px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400 transition-opacity duration-200 ease-out dark:text-slate-500',
                  isMobile || !collapsed ? 'max-h-5 opacity-100' : 'max-h-0 opacity-0'
                )}
              >
                {group.title}
              </p>
              <div className="space-y-1">
                {group.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    onClick={onNavigate}
                    onMouseEnter={(e) => showTooltip(item.label, e.currentTarget)}
                    onMouseLeave={clearTooltip}
                    onFocus={(e) => showTooltip(item.label, e.currentTarget)}
                    onBlur={clearTooltip}
                    title={!isMobile && !collapsed ? item.label : undefined}
                    aria-label={item.label}
                    className={({ isActive }) =>
                      cn(
                        'group relative flex items-center gap-3 overflow-hidden rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition-[background-color,color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60',
                        isMobile || !collapsed ? 'gap-3' : 'gap-0',
                        isActive
                          ? 'bg-gradient-to-r from-brand-600 via-brand-600/80 to-brand-600/25 text-white shadow-[0_12px_30px_-18px_rgba(140,0,242,0.95)] ring-1 ring-inset ring-brand-400/30'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.05] dark:hover:text-slate-100'
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span
                          className={cn(
                            'absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-brand-300 shadow-[0_0_12px_2px_rgba(192,132,252,0.55)] transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
                            isActive ? 'scale-y-100 opacity-100' : 'scale-y-0 opacity-0'
                          )}
                          aria-hidden="true"
                        />
                        <item.icon
                          className={cn(
                            'h-[18px] w-[18px] shrink-0 transition-[transform,color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
                            !isMobile && collapsed && 'translate-x-[183px]',
                            isActive
                              ? 'text-white'
                              : 'text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-200'
                          )}
                        />
                        <span className={cn('truncaté whitespace-nowrap transition-opacity duration-200 ease-out', isMobile || !collapsed ? 'max-w-[160px] opacity-100' : 'max-w-0 opacity-0')}>
                          {item.label}
                        </span>
                        {item.to === '/admin' && hasUnreadUpdate && (
                          <span
                            className={cn(
                              'h-2 w-2 shrink-0 rounded-full bg-brand-400 shadow-[0_0_0_3px_rgba(140,0,242,0.12)]',
                              !isMobile && collapsed ? 'absolute right-2 top-2' : 'ml-auto'
                            )}
                            aria-label="Nova atualização"
                            title="Nova atualização"
                          />
                        )}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </div>
      </nav>

      {/* Rodapé */}
      <div className="relative z-10 shrink-0 border-t border-slate-200/80 p-3 dark:border-white/[0.08]">
        <div
          className={cn(
            'flex items-center rounded-xl border border-slate-200/80 bg-slate-50/90 p-2.5 dark:border-white/[0.08] dark:bg-white/[0.03]',
            isMobile || !collapsed ? 'gap-3' : 'gap-0'
          )}
        >
          <div
            className={cn(
              'relative shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
              !isMobile && collapsed && 'translate-x-[176px]'
            )}
            title={!isMobile ? displayName : undefined}
          >
            <Avatar
              name={displayName}
              avatarUrl={avatarUrl}
              initial={avatarLetter}
              variant={avatarVariant}
              className="h-9 w-9 rounded-full text-sm shadow-[0_8px_20px_-10px_rgba(140,0,242,0.9)] ring-2 ring-white/80 dark:ring-white/10"
            />
            {sessionActive && (
              <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500 dark:border-[#0B0B0F]" aria-hidden="true" />
            )}
          </div>
          <div className={cn('min-w-0 flex-1 overflow-hidden transition-opacity duration-200 ease-out', isMobile || !collapsed ? 'max-w-[180px] opacity-100' : 'max-w-0 opacity-0')}>
            <p className="truncaté text-sm font-semibold leading-tight text-slate-900 dark:text-slate-100">{displayName}</p>
            <p className="truncaté text-[11px] leading-tight text-slate-500 dark:text-slate-400">{roleLabel}</p>
          </div>
        </div>
        <button
          onClick={onLogout}
          title={sessionActive ? 'Sair do sistema' : 'Sair (modo demonstração)'}
          className={cn(
            'mt-2 flex w-full items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium text-slate-500 transition-[background-color,color] duration-200 hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-500/10 dark:hover:text-red-400',
            isMobile || !collapsed ? 'gap-3' : 'gap-0'
          )}
        >
          <LogOut
            className={cn(
              'h-[17px] w-[17px] shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
              !isMobile && collapsed && 'translate-x-[183px]'
            )}
          />
          <span className={cn('truncaté whitespace-nowrap transition-opacity duration-200 ease-out', isMobile || !collapsed ? 'max-w-[140px] opacity-100' : 'max-w-0 opacity-0')}>
            {sessionActive ? 'Sair' : 'Sair (demo)'}
          </span>
        </button>
      </div>

      {!isMobile && collapsed && tooltip && createPortal(
        <div
          role="tooltip"
          className="pointer-events-none fixed z-[80] -translate-y-1/2 whitespace-nowrap rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-xl animate-fade-in dark:border-brand-500/25 dark:bg-[#16161B]/95 dark:text-slate-200"
          style={{ top: tooltip.top, left: tooltip.left }}
        >
          {tooltip.label}
        </div>,
        document.body
      )}
    </div>
  );
});

const MemoOutlet = memo(function MemoOutlet() {
  return <Outlet />;
});

export function AppLayout() {
  const { profile, theme, toggleTheme, notify, session, authRequired, demoMode } = useApp();
  // Desktop starts collapsed and expands on hover; touch devices use an explicit toggle.
  const [hoverExpanded, setHoverExpanded] = useState(false);
  const [touchExpanded, setTouchExpanded] = useState(false);
  const expanded = hoverExpanded || touchExpanded;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [greeting, setGreeting] = useState(() => getGreeting(new Date().getHours()));
  const location = useLocation();
  const navigate = useNavigate();
  const collapseTimerRef = useRef<number | null>(null);
  const asideElementRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const updateGreeting = () => setGreeting(getGreeting(new Date().getHours()));
    updateGreeting();
    const timer = window.setInterval(updateGreeting, 60_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') updateGreeting();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  useEffect(() => {
    setMobileOpen(false);
    setMenuOpen(false);
  }, [location.pathname]);

  const cancelCollapse = useCallback(() => {
    if (collapseTimerRef.current !== null) {
      window.clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }
  }, []);

  useEffect(() => cancelCollapse, [cancelCollapse]);

  const handleSidebarEnter = useCallback(() => {
    cancelCollapse();
    if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      setHoverExpanded(true);
    }
  }, [cancelCollapse]);

  const handleSidebarLeave = useCallback(() => {
    cancelCollapse();
    // Small grace delay prevents flicker when the pointer brushes the edge.
    collapseTimerRef.current = window.setTimeout(() => {
      collapseTimerRef.current = null;
      setHoverExpanded(false);
    }, 220);
  }, [cancelCollapse]);

  const [latestUnreadUpdate, setLatestUnreadUpdate] = useState<SystemUpdate | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const dismissedUpdateIdsRef = useRef<Set<string>>(new Set());
  const autoShownUpdateIdsRef = useRef<Set<string>>(new Set());

  const fetchUnreadUpdate = useCallback(async (opts?: { autoShow?: boolean }) => {
    if (demoMode || !session?.user.id) {
      setLatestUnreadUpdate(null);
      return;
    }
    const { data: updates, error } = await supabase
      .from('system_updates')
      .select('*')
      .eq('status', 'published')
      .order('published_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(1);
    if (error || !updates || updates.length === 0) {
      if (!error) setLatestUnreadUpdate(null);
      return;
    }
    const latest = updates[0] as SystemUpdate;
    const { data: reads } = await supabase
      .from('system_update_reads')
      .select('update_id')
      .eq('user_id', session.user.id)
      .eq('update_id', latest.id)
      .limit(1);
    const isRead = !!(reads && reads.length > 0);
    if (isRead) {
      setLatestUnreadUpdate(null);
      return;
    }
    setLatestUnreadUpdate(latest);

    const canAutoShow = !!opts?.autoShow
      && !dismissedUpdateIdsRef.current.has(latest.id)
      && !autoShownUpdateIdsRef.current.has(latest.id)
      && !updateModalOpen
      && !document.querySelector('[role="dialog"]');
    if (canAutoShow) {
      autoShownUpdateIdsRef.current.add(latest.id);
      setUpdateModalOpen(true);
    }
  }, [demoMode, session?.user.id, updateModalOpen]);

  useEffect(() => {
    void fetchUnreadUpdate({ autoShow: true });
    const timer = window.setInterval(() => { void fetchUnreadUpdate({ autoShow: true }); }, 60_000);
    const onVis = () => { if (document.visibilityState === 'visible') void fetchUnreadUpdate({ autoShow: true }); };
    const onRead = () => { void fetchUnreadUpdate({ autoShow: false }); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('system-update-read', onRead as EventListener);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('system-update-read', onRead as EventListener);
    };
  }, [fetchUnreadUpdate]);

  // Atualiza o indicador ao abrir "Sobre o Zuno" (inclusive via "Ver novidades").
  useEffect(() => {
    if (location.pathname === '/admin' && (location.search.includes('category=about') || location.search.includes('highlight='))) {
      void fetchUnreadUpdate({ autoShow: false });
    }
  }, [location.pathname, location.search, fetchUnreadUpdate]);

  const dismissUpdateModal = useCallback(() => {
    if (latestUnreadUpdate) dismissedUpdateIdsRef.current.add(latestUnreadUpdate.id);
    setUpdateModalOpen(false);
  }, [latestUnreadUpdate]);

  const markUpdateRead = useCallback(async (update: SystemUpdate) => {
    if (!session?.user.id) return;
    await supabase
      .from('system_update_reads')
      .upsert({ update_id: update.id, user_id: session.user.id }, { onConflict: 'update_id,user_id' });
    setLatestUnreadUpdate((curr) => (curr?.id === update.id ? null : curr));
  }, [session?.user.id]);

  const openUpdateDetails = useCallback(async () => {
    if (!latestUnreadUpdate) return;
    const target = latestUnreadUpdate;
    setUpdateModalOpen(false);
    await markUpdateRead(target);
    navigate(`/admin?category=about&highlight=${encodeURIComponent(target.id)}`);
  }, [latestUnreadUpdate, markUpdateRead, navigate]);

  const handleSidebarClickCapture = useCallback((event: React.MouseEvent<HTMLElement>) => {
    if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    if (!touchExpanded) {
      event.preventDefault();
      event.stopPropagation();
      cancelCollapse();
      setHoverExpanded(false);
      setTouchExpanded(true);
    }
  }, [cancelCollapse, touchExpanded]);

  useEffect(() => {
    if (!touchExpanded) return;
    const handlePointerDownOutside = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && asideElementRef.current?.contains(target)) return;
      setTouchExpanded(false);
    };
    document.addEventListener('pointerdown', handlePointerDownOutside);
    return () => document.removeEventListener('pointerdown', handlePointerDownOutside);
  }, [touchExpanded]);

  const handleLogout = useCallback(async () => {
    if (session) {
      const { error } = await supabase.auth.signOut();
      if (error) { notify('error', 'Não foi possível encerrar açõessão.'); return; }
      if (session.user.id) clearFormDraftsForUser(session.user.id);
      notify('info', 'Sessão encerrada.');
      setMenuOpen(false);
      if (authRequired) navigate('/login', { replace: true });
      else navigate('/', { replace: true });
    } else {
      setMenuOpen(false);
    }
  }, [authRequired, navigate, notify, session]);

  const closeMobile = useCallback(() => {
    setMobileOpen(false);
    setTouchExpanded(false);
  }, []);

  const displayName = demoMode ? 'Usuário de demonstração' : (profile?.name || 'Usuário');
  const displayEmail = demoMode ? 'Sem autenticação (modo demonstração)' : (profile?.email || '');
  const avatarLetter = (demoMode ? 'D' : (profile?.name || 'U')).slice(0, 1).toUpperCase();
  const greetingName = demoMode ? '' : (profile?.name?.trim() ?? '');
  const firstName = greetingName ? greetingName.split(/\s+/)[0] : '';
  const welcomeMessage = demoMode
    ? 'Sessão de demonstração ativa — os dados não são persistidos no banco.'
    : 'Que bom ter você de volta. Aqui está o resumo do seu dia.';

  const sidebarProps: Omit<SidebarContentProps, 'variant' | 'collapsed' | 'onNavigate'> = useMemo(() => ({
    role: profile?.role,
    sessionActive: !!session,
    displayName,
    avatarLetter,
    avatarUrl: demoMode ? null : profile?.avatar_url,
    avatarVariant: demoMode ? 'demo' : 'gradient',
    roleLabel: roleLabel(profile?.role),
    hasUnreadUpdate: !!latestUnreadUpdate,
    onLogout: handleLogout,
  }), [avatarLetter, demoMode, displayName, handleLogout, latestUnreadUpdate, profile?.avatar_url, profile?.role, session]);

  return (
    <div className="relative min-h-[100dvh] w-full overflow-x-hidden bg-slate-100 dark:bg-[#050506]">
      {/* Global brand background (CSS-only, static, no images/blur/animation) */}
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden="true">
        <div className="absolute inset-0 bg-slate-100 dark:bg-[#050506]" />
        <div className="absolute -top-40 -left-32 h-[38rem] w-[38rem] rounded-full bg-[radial-gradient(closestside,rgba(140,0,242,0.10),rgba(140,0,242,0.03)_45%,transparent_72%)] dark:bg-[radial-gradient(closestside,rgba(140,0,242,0.18),rgba(140,0,242,0.05)_45%,transparent_72%)]" />
        <div className="absolute -bottom-48 -right-24 h-[42rem] w-[42rem] rounded-full bg-[radial-gradient(closestside,rgba(124,58,237,0.08),rgba(140,0,242,0.02)_45%,transparent_72%)] dark:bg-[radial-gradient(closestside,rgba(124,58,237,0.16),rgba(140,0,242,0.04)_45%,transparent_74%)]" />
        <div className="absolute left-[55%] top-[-10rem] h-[28rem] w-[28rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closestside,rgba(168,85,247,0.05),transparent_70%)] dark:bg-[radial-gradient(closestside,rgba(168,85,247,0.10),transparent_72%)]" />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand-500/20 to-transparent dark:via-brand-500/25" />
        <svg className="absolute inset-0 h-full w-full opacity-[0.035] dark:opacity-[0.07]" viewBox="0 0 1440 900" preserveAspectRatio="none">
          <defs>
            <linearGradient id="zuno-wave" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#8C00F2" stopOpacity="0" />
              <stop offset="50%" stopColor="#A855F7" stopOpacity="1" />
              <stop offset="100%" stopColor="#8C00F2" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d="M-50 620 C 180 560, 320 760, 560 700 S 980 520, 1200 620 S 1400 820, 1520 760" fill="none" stroke="url(#zuno-wave)" strokeWidth="1.2" />
          <path d="M-50 700 C 220 640, 360 840, 620 760 S 980 600, 1220 700 S 1420 860, 1520 820" fill="none" stroke="url(#zuno-wave)" strokeWidth="0.9" />
          <path d="M-50 220 C 240 160, 420 320, 700 240 S 1080 120, 1300 220 S 1460 340, 1520 300" fill="none" stroke="url(#zuno-wave)" strokeWidth="0.8" />
        </svg>
      </div>
      <div className="relative z-[1] flex min-h-[100dvh] w-full bg-transparent">
      {/* Drawer mobile */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-slate-950/70 animate-fade-in" onClick={() => setMobileOpen(false)} />
          <div className="absolute left-0 top-0 h-full w-72 animate-slide-in-left">
            <div className="relative h-full shadow-2xl">
              <SidebarContent
                {...sidebarProps}
                variant="mobile"
                collapsed={false}
                onNavigate={closeMobile}
              />
              <button
                onClick={() => setMobileOpen(false)}
                className="absolute -right-11 top-3 flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-slate-900/90 text-white shadow-xl transition-colors hover:bg-slate-800"
                aria-label="Fechar menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sidebar desktop/tablet — expands as an overlay without moving the page */}
      <aside
        ref={asideElementRef}
        onMouseEnter={handleSidebarEnter}
        onMouseLeave={handleSidebarLeave}
        onClickCapture={handleSidebarClickCapture}
        className={cn(
          'fixed left-0 top-0 z-30 hidden h-[100dvh] w-64 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] md:block',
          expanded ? 'translate-x-0' : '-translate-x-[176px]'
        )}
      >
        <SidebarContent
          {...sidebarProps}
          variant="desktop"
          collapsed={!expanded}
          onNavigate={closeMobile}
        />
      </aside>

      <div className="flex min-h-[100dvh] min-w-0 flex-1 flex-col md:pl-20">
        {demoMode && (
          <div className="flex items-center gap-2 border-b border-amber-200/80 bg-amber-50/90 px-4 py-2 text-xs text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/[0.07] dark:text-amber-200 sm:text-sm">
            <FlaskConical className="h-4 w-4 shrink-0" />
            <span>
              <span className="font-semibold">Modo de demonstração</span> — autenticação desativada temporariamente. Operações que dependem do banco podem exigir login/Supabase e não serão persistidas sem sessão.
            </span>
          </div>
        )}
        <header className="relative z-20 flex h-16 items-center gap-2 border-b border-slate-200/80 bg-white/95 px-4 dark:border-white/[0.07] dark:bg-black/95 sm:gap-3 sm:px-6">
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-brand-500/30 to-transparent dark:via-brand-500/40" aria-hidden="true" />
          <button
            onClick={() => setMobileOpen(true)}
            className="sigep-icon-btn h-9 w-9 md:hidden"
            aria-label="Abrir menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1 pr-2">
            <p className="truncaté text-[13px] font-medium leading-tight text-slate-500 dark:text-slate-300">
              {greeting.replace('!', '')}
              {firstName && <>, <span className="text-sm font-semibold text-slate-900 dark:text-white">{firstName}</span></>}
            </p>
            <p className="mt-0.5 hidden truncaté text-[11px] leading-tight text-slate-400 dark:text-slate-500 sm:block">
              {welcomeMessage}
            </p>
          </div>
          <button
            onClick={toggleTheme}
            className="sigep-icon-btn h-9 w-9 rounded-xl border border-slate-200/80 bg-white/70 transition-[background-color,border-color,color] duration-200 dark:border-white/10 dark:bg-white/[0.03]"
            aria-label="Alternar tema"
            title={theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'}
          >
            {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </button>
          <div className="relative">
            <button
              onClick={() => setMenuOpen((o) => !o)}
              className="flex items-center gap-3 rounded-xl border border-transparent px-1.5 py-1.5 transition-[background-color,border-color] duration-200 hover:border-slate-200 hover:bg-slate-50 dark:hover:border-white/[0.08] dark:hover:bg-white/[0.04]"
              aria-label="Menu do usuário"
              aria-expanded={menuOpen}
            >
              <div className="hidden text-right sm:block">
                <p className="max-w-[200px] truncaté text-sm font-semibold leading-tight text-slate-900 dark:text-white">
                  {displayName}
                </p>
                <p className="text-[11px] leading-tight text-slate-500 dark:text-slate-400">
                  {demoMode ? 'Demonstração' : roleLabel(profile?.role)}
                </p>
              </div>
              <Avatar
                name={displayName}
                avatarUrl={demoMode ? null : profile?.avatar_url}
                initial={avatarLetter}
                variant={demoMode ? 'demo' : 'gradient'}
                className="h-9 w-9 rounded-full text-sm shadow-[0_8px_20px_-10px_rgba(140,0,242,0.9)] ring-2 ring-white/90 dark:ring-white/10"
              />
            </button>
            {menuOpen && (
              <div className="absolute right-0 mt-2 w-64 overflow-hidden rounded-2xl border border-slate-200 bg-white/95 py-1.5 shadow-2xl animate-scale-in dark:border-white/10 dark:bg-[#101014]">
                <div className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-brand-500/70 to-transparent" />
                <div className="border-b border-slate-100 px-4 py-2.5 dark:border-white/[0.06]">
                  <p className="truncaté text-sm font-medium text-slate-900 dark:text-white">{displayName}</p>
                  <p className="truncaté text-xs text-slate-500 dark:text-slate-400">{displayEmail}</p>
                  {demoMode && (
                    <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">Sem usuário autenticado. Dados do banco não são gravados neste modo.</p>
                  )}
                </div>
                <button
                  onClick={handleLogout}
                  className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
                >
                  <LogOut className="h-4 w-4" /> {session ? 'Sair do sistema' : 'Entender modo demonstração'}
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
          <div className="animate-page-enter">
            <MemoOutlet />
          </div>
        </main>
      </div>
      </div>

      {updateModalOpen && latestUnreadUpdate && createPortal(
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-950/70 backdrop-blur-[2px]" onClick={dismissUpdateModal} />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Nova atualização disponível"
            className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-white/10 bg-[#121217] text-slate-100 shadow-2xl animate-scale-in"
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand-500/80 to-transparent" />
            <div className="pointer-events-none absolute -right-16 -top-16 h-40 w-40 rounded-full bg-brand-600/20 blur-3xl" />
            <div className="pointer-events-none absolute -left-10 bottom-0 h-32 w-32 rounded-full bg-violet-500/10 blur-3xl" />

            <div className="relative p-6 sm:p-7">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-brand-500/30 bg-brand-500/10 text-brand-300 shadow-[0_0_24px_rgba(140,0,242,0.18)]">
                    <Sparkles className="h-6 w-6" />
                  </div>
                  <span className="inline-flex items-center rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                    Nova versão
                  </span>
                </div>
                <button
                  onClick={dismissUpdateModal}
                  className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white"
                  aria-label="Fechar aviso"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-300/90">
                Zuno atualizado
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight text-white">
                {latestUnreadUpdate.title}
              </h2>
              <p className="mt-3 text-sm leading-6 text-slate-300">
                {latestUnreadUpdate.description || 'O Zuno recebeu novidades. Veja o que mudou nesta versão.'}
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 font-medium text-slate-300">
                  Versão {latestUnreadUpdate.version}
                </span>
                {latestUnreadUpdate.published_at && (
                  <span>Publicada em {new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' }).format(new Date(latestUnreadUpdate.published_at))}</span>
                )}
              </div>

              <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={dismissUpdateModal}
                  className="inline-flex items-center justify-center rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:bg-white/[0.07]"
                >
                  Agora não
                </button>
                <button
                  type="button"
                  onClick={() => { void openUpdateDetails(); }}
                  className="sigep-btn-primary justify-center"
                >
                  <Sparkles className="h-4 w-4" />
                  Ver novidades
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
