import { memo, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Briefcase, Users, HardHat, Wrench, Tags,
  Trophy, AlertTriangle, BarChart3, Settings, LogOut, Menu,
  Sun, Moon, X, FlaskConical,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useApp } from '@/context/AppContext';
import { supabase } from '@/lib/supabase';
import { clearFormDraftsForUser } from '@/lib/useFormDraft';
import type { UserRole } from '@/lib/types';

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
      { to: '/configuracoes', label: 'Categorias e Segmentos', icon: Tags },
      { to: '/producao', label: 'Produção e Pontos', icon: Trophy },
      { to: '/ocorrencias', label: 'Ocorrências', icon: AlertTriangle },
      { to: '/relatorios', label: 'Relatórios', icon: BarChart3 },
    ],
  },
  {
    title: 'Configurações',
    items: [
      { to: '/admin', label: 'Administração', icon: Settings, roles: ['admin'] },
    ],
  },
];

function getGreeting(hour: number) {
  if (hour >= 5 && hour < 12) return 'Bom dia!';
  if (hour >= 12 && hour < 18) return 'Boa tarde!';
  return 'Boa noite!';
}

interface SidebarContentProps {
  variant: 'desktop' | 'mobile';
  collapsed: boolean;
  role?: UserRole;
  sessionActive: boolean;
  displayName: string;
  avatarLetter: string;
  roleLabel: string;
  onLogout: () => void;
  onToggleCollapse: () => void;
  onNavigate?: () => void;
}

const SidebarContent = memo(function SidebarContent({
  variant,
  collapsed,
  role,
  sessionActive,
  displayName,
  avatarLetter,
  roleLabel,
  onLogout,
  onToggleCollapse,
  onNavigate,
}: SidebarContentProps) {
  const isMobile = variant === 'mobile';
  const [tooltip, setTooltip] = useState<{ label: string; top: number; left: number } | null>(null);
  const navGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.roles || item.roles.includes(role ?? 'operator')),
  })).filter((group) => group.items.length > 0);

  const showTooltip = (label: string, element: HTMLElement) => {
    if (isMobile || !collapsed) return;
    const rect = element.getBoundingClientRect();
    setTooltip({ label, top: rect.top + rect.height / 2, left: rect.right + 12 });
  };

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
          'relative z-10 flex h-16 shrink-0 items-center border-b border-slate-200/80 dark:border-white/[0.06]',
          isMobile ? 'justify-between gap-3 px-4' : collapsed ? 'justify-between gap-1 px-1' : 'justify-between gap-3 px-4 md:justify-center md:px-0 lg:justify-between lg:px-4'
        )}
      >
        <div className={cn('flex min-w-0 items-center', isMobile ? 'gap-3' : collapsed ? 'gap-0' : 'gap-3 md:gap-0 lg:gap-3')}>
          <img
            src={collapsed && !isMobile ? '/branding/zuno-icon-512.png' : '/branding/zuno-desempenho-logo.png'}
            alt="Zuno"
            className={cn('shrink-0 object-contain', collapsed && !isMobile ? 'h-9 w-9' : 'h-9 w-auto max-w-[52px]')}
            draggable={false}
          />
          <div
            className={cn(
              'min-w-0 overflow-hidden transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
              isMobile ? 'max-w-[160px] opacity-100' : collapsed ? 'max-w-0 opacity-0' : 'max-w-0 opacity-0 md:max-w-0 md:opacity-0 lg:max-w-[160px] lg:opacity-100'
            )}
          >
            <p className="text-sm font-bold leading-tight tracking-tight text-slate-900 dark:text-white">Zuno</p>
            <p className="truncate text-[11px] leading-tight text-slate-500 dark:text-slate-400">Desempenho</p>
          </div>
        </div>

        {!isMobile && (
          <button
            onClick={onToggleCollapse}
            className={cn(
              'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-slate-50 text-slate-500 transition-all duration-200 hover:border-brand-300 hover:bg-brand-50 hover:text-brand-600 active:scale-[0.96] dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-400 dark:hover:border-brand-500/40 dark:hover:bg-brand-500/10 dark:hover:text-brand-300',
              !collapsed && 'md:hidden lg:inline-flex'
            )}
            aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}
            aria-expanded={!collapsed}
            title={collapsed ? 'Expandir menu' : 'Recolher menu'}
          >
            <Menu className="h-[18px] w-[18px]" />
          </button>
        )}
      </div>

      {/* Navegação */}
      <nav className="relative z-10 flex-1 overflow-y-auto px-3 py-4" onScroll={() => setTooltip(null)}>
        <div className="space-y-6">
          {navGroups.map((group) => (
            <div key={group.title}>
              <p
                className={cn(
                  'mb-2 overflow-hidden whitespace-nowrap px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400 transition-opacity duration-200 ease-out dark:text-slate-500',
                  isMobile ? 'max-h-5 opacity-100' : collapsed ? 'max-h-0 opacity-0 lg:max-h-0 lg:opacity-0' : 'max-h-0 opacity-0 lg:max-h-5 lg:opacity-100'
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
                    onMouseLeave={() => setTooltip(null)}
                    onFocus={(e) => showTooltip(item.label, e.currentTarget)}
                    onBlur={() => setTooltip(null)}
                    title={!isMobile && !collapsed ? item.label : undefined}
                    aria-label={item.label}
                    className={({ isActive }) =>
                      cn(
                        'group relative flex items-center overflow-hidden rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition-[background-color,color,box-shadow] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60',
                        isMobile ? 'gap-3' : collapsed ? 'gap-0' : 'gap-0 lg:gap-3',
                        !isMobile && 'md:justify-center md:px-0',
                        !isMobile && !collapsed && 'lg:justify-start lg:px-3',
                        !isMobile && collapsed && 'lg:justify-center lg:px-0',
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
                            'absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-brand-300 shadow-[0_0_12px_2px_rgba(192,132,252,0.55)] transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
                            isActive ? 'scale-y-100 opacity-100' : 'scale-y-0 opacity-0'
                          )}
                          aria-hidden="true"
                        />
                        <item.icon
                          className={cn(
                            'h-[18px] w-[18px] shrink-0 transition-colors duration-200',
                            isActive
                              ? 'text-white'
                              : 'text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-200'
                          )}
                        />
                        <span className={cn('truncate whitespace-nowrap transition-opacity duration-200 ease-out', isMobile ? 'max-w-[160px] opacity-100' : collapsed ? 'max-w-0 opacity-0' : 'max-w-0 opacity-0 lg:max-w-[160px] lg:opacity-100')}>
                          {item.label}
                        </span>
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
            isMobile ? 'gap-3' : collapsed ? 'gap-0' : 'gap-0 lg:gap-3',
            !isMobile && 'md:justify-center md:px-0',
            !isMobile && !collapsed && 'lg:justify-start lg:px-2.5',
            !isMobile && collapsed && 'lg:justify-center lg:px-0'
          )}
        >
          <div className="relative shrink-0" title={!isMobile ? displayName : undefined}>
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-sm font-semibold text-white shadow-[0_8px_20px_-10px_rgba(140,0,242,0.9)] ring-2 ring-white/80 dark:ring-white/10">
              {avatarLetter}
            </div>
            {sessionActive && (
              <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500 dark:border-[#0B0B0F]" aria-hidden="true" />
            )}
          </div>
          <div className={cn('min-w-0 flex-1 overflow-hidden transition-opacity duration-200 ease-out', isMobile ? 'max-w-[180px] opacity-100' : collapsed ? 'max-w-0 opacity-0' : 'max-w-0 opacity-0 lg:max-w-[180px] lg:opacity-100')}>
            <p className="truncate text-sm font-semibold leading-tight text-slate-900 dark:text-slate-100">{displayName}</p>
            <p className="truncate text-[11px] leading-tight text-slate-500 dark:text-slate-400">{roleLabel}</p>
          </div>
        </div>
        <button
          onClick={onLogout}
          title={sessionActive ? 'Sair do sistema' : 'Sair (modo demonstração)'}
          className={cn(
            'mt-2 flex w-full items-center rounded-xl px-3 py-2 text-xs font-medium text-slate-500 transition-[background-color,color] duration-200 hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-500/10 dark:hover:text-red-400',
            isMobile ? 'gap-3' : collapsed ? 'gap-0' : 'gap-0 lg:gap-3',
            !isMobile && 'md:justify-center md:px-0',
            !isMobile && !collapsed && 'lg:justify-start lg:px-3',
            !isMobile && collapsed && 'lg:justify-center lg:px-0'
          )}
        >
          <LogOut className="h-[17px] w-[17px] shrink-0" />
          <span className={cn('truncate whitespace-nowrap transition-opacity duration-200 ease-out', isMobile ? 'max-w-[140px] opacity-100' : collapsed ? 'max-w-0 opacity-0' : 'max-w-0 opacity-0 lg:max-w-[140px] lg:opacity-100')}>
            {sessionActive ? 'Sair' : 'Sair (demo)'}
          </span>
        </button>
      </div>

      {!isMobile && collapsed && tooltip && (
        <div
          role="tooltip"
          className="pointer-events-none fixed z-[80] -translate-y-1/2 whitespace-nowrap rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-xl animate-fade-in dark:border-brand-500/25 dark:bg-[#16161B]/95 dark:text-slate-200"
          style={{ top: tooltip.top, left: tooltip.left }}
        >
          {tooltip.label}
        </div>
      )}
    </div>
  );
});

const MemoOutlet = memo(function MemoOutlet() {
  return <Outlet />;
});

export function AppLayout() {
  const { profile, theme, toggleTheme, notify, session, authRequired, demoMode } = useApp();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [greeting, setGreeting] = useState(() => getGreeting(new Date().getHours()));
  const location = useLocation();
  const navigate = useNavigate();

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

  const handleLogout = async () => {
    if (session) {
      const { error } = await supabase.auth.signOut();
      if (error) { notify('error', 'Não foi possível encerrar a sessão.'); return; }
      if (session.user.id) clearFormDraftsForUser(session.user.id);
      notify('info', 'Sessão encerrada.');
      setMenuOpen(false);
      if (authRequired) navigate('/login', { replace: true });
      else navigate('/', { replace: true });
    } else {
      setMenuOpen(false);
    }
  };

  const roleLabel = (role?: UserRole) =>
    role === 'admin' ? 'Administrador' : role === 'manager' ? 'Gestor' : role === 'operator' ? 'Operador' : 'Demonstração';

  const displayName = demoMode ? 'Usuário de demonstração' : (profile?.name || 'Usuário');
  const displayEmail = demoMode ? 'Sem autenticação (modo demonstração)' : (profile?.email || '');
  const avatarLetter = (demoMode ? 'D' : (profile?.name || 'U')).slice(0, 1).toUpperCase();
  const greetingName = demoMode ? '' : (profile?.name?.trim() ?? '');
  const firstName = greetingName ? greetingName.split(/\s+/)[0] : '';
  const welcomeMessage = demoMode
    ? 'Sessão de demonstração ativa — os dados não são persistidos no banco.'
    : 'Que bom ter você de volta. Aqui está o resumo do seu dia.';

  const sidebarProps: Omit<SidebarContentProps, 'variant' | 'collapsed' | 'onToggleCollapse' | 'onNavigate'> = {
    role: profile?.role,
    sessionActive: !!session,
    displayName,
    avatarLetter,
    roleLabel: roleLabel(profile?.role),
    onLogout: handleLogout,
  };

  return (
    <div className="relative min-h-[100dvh] w-full overflow-x-hidden bg-slate-100 dark:bg-[#050506]">
      {/* Global brand background (CSS-only, static, no images/blur/animation) */}
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden="true">
        <div className="absolute inset-0 bg-slate-100 dark:bg-[#050506]" />
        <div className="absolute -top-40 -left-32 h-[38rem] w-[38rem] rounded-full bg-[radial-gradient(closest-side,rgba(140,0,242,0.10),rgba(140,0,242,0.03)_45%,transparent_72%)] dark:bg-[radial-gradient(closest-side,rgba(140,0,242,0.18),rgba(140,0,242,0.05)_45%,transparent_72%)]" />
        <div className="absolute -bottom-48 -right-24 h-[42rem] w-[42rem] rounded-full bg-[radial-gradient(closest-side,rgba(124,58,237,0.08),rgba(140,0,242,0.02)_45%,transparent_72%)] dark:bg-[radial-gradient(closest-side,rgba(124,58,237,0.16),rgba(140,0,242,0.04)_45%,transparent_74%)]" />
        <div className="absolute left-[55%] top-[-10rem] h-[28rem] w-[28rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(168,85,247,0.05),transparent_70%)] dark:bg-[radial-gradient(closest-side,rgba(168,85,247,0.10),transparent_72%)]" />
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
                onToggleCollapse={() => setCollapsed((c) => !c)}
                onNavigate={() => setMobileOpen(false)}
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

      {/* Sidebar desktop/tablet */}
      <aside
        className={cn(
          'fixed left-0 top-0 z-30 hidden h-[100dvh] w-20 transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] md:block',
          !collapsed && 'lg:w-64'
        )}
      >
        <SidebarContent
          {...sidebarProps}
          variant="desktop"
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((c) => !c)}
        />
      </aside>

      <div className={cn('flex min-h-[100dvh] min-w-0 flex-1 flex-col transition-[padding-left] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] md:pl-20', collapsed ? 'lg:pl-20' : 'lg:pl-64')}>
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
            <p className="truncate text-[13px] font-medium leading-tight text-slate-500 dark:text-slate-300">
              {greeting.replace('!', '')}
              {firstName && <>, <span className="text-sm font-semibold text-slate-900 dark:text-white">{firstName}</span></>}
            </p>
            <p className="mt-0.5 hidden truncate text-[11px] leading-tight text-slate-400 dark:text-slate-500 sm:block">
              {welcomeMessage}
            </p>
          </div>
          <button
            onClick={toggleTheme}
            className="sigep-icon-btn h-9 w-9 rounded-xl border border-slate-200/80 bg-white/70 transition-all duration-200 dark:border-white/10 dark:bg-white/[0.03]"
            aria-label="Alternar tema"
            title={theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'}
          >
            {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </button>
          <div className="relative">
            <button
              onClick={() => setMenuOpen((o) => !o)}
              className="flex items-center gap-3 rounded-xl border border-transparent px-1.5 py-1.5 transition-all duration-200 hover:border-slate-200 hover:bg-slate-50 dark:hover:border-white/[0.08] dark:hover:bg-white/[0.04]"
              aria-label="Menu do usuário"
              aria-expanded={menuOpen}
            >
              <div className="hidden text-right sm:block">
                <p className="max-w-[200px] truncate text-sm font-semibold leading-tight text-slate-900 dark:text-white">
                  {displayName}
                </p>
                <p className="text-[11px] leading-tight text-slate-500 dark:text-slate-400">
                  {demoMode ? 'Demonstração' : roleLabel(profile?.role)}
                </p>
              </div>
              <div className={cn(
                'flex h-9 w-9 items-center justify-center rounded-full text-sm font-semibold text-white shadow-[0_8px_20px_-10px_rgba(140,0,242,0.9)] ring-2 ring-white/90 dark:ring-white/10',
                demoMode ? 'bg-gradient-to-br from-amber-500 to-amber-700' : 'bg-gradient-to-br from-brand-500 to-brand-700'
              )}>
                {avatarLetter}
              </div>
            </button>
            {menuOpen && (
              <div className="absolute right-0 mt-2 w-64 overflow-hidden rounded-2xl border border-slate-200 bg-white/95 py-1.5 shadow-2xl animate-scale-in dark:border-white/10 dark:bg-[#101014]">
                <div className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-brand-500/70 to-transparent" />
                <div className="border-b border-slate-100 px-4 py-2.5 dark:border-white/[0.06]">
                  <p className="truncate text-sm font-medium text-slate-900 dark:text-white">{displayName}</p>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">{displayEmail}</p>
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
    </div>
  );
}
