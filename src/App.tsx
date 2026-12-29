import { Suspense, lazy, useEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useApp } from '@/context/AppContext';
import { Spinner } from '@/components/ui';
import { AUTH_REQUIRED } from '@/lib/authMode';
import type { UserRole } from '@/lib/types';

const Login = lazy(async () => {
  const m = await import('@/pages/Login');
  return { default: m.Login };
});
const ResetPassword = lazy(async () => {
  const m = await import('@/pages/Login');
  return { default: m.ResetPassword };
});
const AppLayout = lazy(async () => {
  const m = await import('@/components/Layout');
  return { default: m.AppLayout };
});
const Dashboard = lazy(async () => {
  const m = await import('@/pages/Dashboard');
  return { default: m.Dashboard };
});
const ServicesPage = lazy(async () => {
  const m = await import('@/pages/Services');
  return { default: m.ServicesPage };
});
const ServiceDetails = lazy(async () => {
  const m = await import('@/pages/ServiceDetails');
  return { default: m.ServiceDetails };
});
const ClientsPage = lazy(async () => {
  const m = await import('@/pages/Clients');
  return { default: m.ClientsPage };
});
const TeamsPage = lazy(async () => {
  const m = await import('@/pages/Teams');
  return { default: m.TeamsPage };
});
const TechniciansPage = lazy(async () => {
  const m = await import('@/pages/Technicians');
  return { default: m.TechniciansPage };
});
const ConfigPage = lazy(async () => {
  const m = await import('@/pages/Config');
  return { default: m.ConfigPage };
});
const ProductionPage = lazy(async () => {
  const m = await import('@/pages/Production');
  return { default: m.ProductionPage };
});
const OccurrencesPage = lazy(async () => {
  const m = await import('@/pages/Occurrences');
  return { default: m.OccurrencesPage };
});
const ReportsPage = lazy(async () => {
  const m = await import('@/pages/Reports');
  return { default: m.ReportsPage };
});
const SettingsPage = lazy(async () => {
  const m = await import('@/pages/Settings');
  return { default: m.SettingsPage };
});
function RouteLoading() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <Spinner label="Carregando..." />
    </div>
  );
}

function RequireRole({ roles, children }: { roles: UserRole[]; children: ReactNode }) {
  const { profile } = useApp();
  if (!profile || !roles.includes(profile.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

/** Mantém links antigos para /atualizacoes apontando para "Sobre o Zuno". */
function LegacyUpdatesRedirect() {
  const { search } = useLocation();
  const highlight = new URLSearchParams(search).get('highlight');
  return (
    <Navigate
      to={highlight ? `/admin?category=about&highlight=${encodeURIComponent(highlight)}` : '/admin?category=about'}
      replace
    />
  );
}

export default function App() {
  const { session, profile, loading } = useApp();
  const authenticated = !!session && !!profile && profile.active !== false;

  useEffect(() => {
    document.title = 'Zuno Desempenho';
  }, []);

  if (loading) {
    return (
      <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-50 dark:bg-[#050506]">
        <div className="pointer-events-none absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand-500/10 dark:bg-brand-500/15" aria-hidden="true" />
        <Spinner label="Carregando..." />
      </div>
    );
  }

  // Central auth gate: a valid session AND an active profile linked to auth.users are required.
  if (AUTH_REQUIRED && !authenticated) {
    return (
      <Suspense fallback={<RouteLoading />}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<RouteLoading />}>
      <Routes>
        <Route path="/login" element={authenticated ? <Navigate to="/" replace /> : <Login />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route element={<AppLayout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/servicos" element={<ServicesPage />} />
          <Route path="/servicos/:id" element={<ServiceDetails />} />
          <Route path="/clientes" element={<ClientsPage />} />
          <Route path="/equipes" element={<TeamsPage />} />
          <Route path="/tecnicos" element={<TechniciansPage />} />
          <Route path="/configuracoes" element={<RequireRole roles={['admin']}><ConfigPage /></RequireRole>} />
          <Route path="/producao" element={<ProductionPage />} />
          <Route path="/ocorrencias" element={<OccurrencesPage />} />
          <Route path="/relatorios" element={<ReportsPage />} />
          <Route path="/atualizacoes" element={<LegacyUpdatesRedirect />} />
          <Route path="/admin" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
