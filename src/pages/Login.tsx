import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useErrorSound } from '@/lib/useErrorSound';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle, ArrowLeft, BarChart3, Briefcase, CheckCircle2, Eye, EyeOff,
  KeyRound, Loader2, Lock, Mail, Moon, ShieldCheck, Sun, Users,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Field, TextInput } from '@/components/ui';
import { useApp } from '@/context/AppContext';
import { playSuccessSound } from '@/lib/sound';
import { cn, isValidEmail } from '@/lib/utils';

function authErrorMessage(message: string): string {
  const normalized = message.toLowerCase();
  if (normalized.includes('invalid login credentials') || normalized.includes('invalid credentials') || normalized.includes('user not found')) {
    return 'E-mail ou senha incorretos. Verifique e tente novamente.';
  }
  if (normalized.includes('email not confirmed')) return 'Confirme seu e-mail antes de entrar no Zuno Desempenho.';
  if (normalized.includes('too many requests') || normalized.includes('rate limit')) return 'Muitas tentativas. Aguarde alguns minutos e tente novamente.';
  if (normalized.includes('network') || normalized.includes('fetch')) return 'Não foi possível conectar ao Supabase. Verifique sua conexão.';
  return message || 'Não foi possível entrar. Tente novamente.';
}

function AuthMessage({ kind, children }: { kind: 'error' | 'success'; children: ReactNode }) {
  const Icon = kind === 'error' ? AlertCircle : CheckCircle2;
  return (
    <p
      role={kind === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-sm leading-relaxed',
        kind === 'error'
          ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300'
          : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300'
      )}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

function AuthThemeToggle() {
  const { theme, toggleTheme } = useApp();
  return (
    <button
      onClick={toggleTheme}
      className="sigep-icon-btn absolute right-4 top-4 z-20 h-9 w-9 rounded-xl border border-slate-200/80 bg-white/70 shadow-sm dark:border-white/10 dark:bg-white/[0.04] sm:right-6 sm:top-6"
      aria-label="Alternar tema"
      title={theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'}
    >
      {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}

function BrandMark({ compact }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <img
        src="/branding/zuno-desempenho-logo.png"
        alt="Zuno Desempenho"
        className={cn('w-auto object-contain', compact ? 'h-10 max-w-[180px]' : 'h-12 max-w-[220px]')}
        draggable={false}
      />
    </div>
  );
}

export function Login() {
  const navigate = useNavigate();
  const { sessionNotice, clearSessionNotice } = useApp();
  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useErrorSound(error);
  useEffect(() => { if (success) playSuccessSound(); }, [success]);

  const resetMessages = () => { setError(null); setSuccess(null); };

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    resetMessages();
    const normalizedEmail = email.trim().toLowerCase();
    if (!isValidEmail(normalizedEmail)) { setError('Informe um e-mail válido.'); return; }
    if (!password) { setError('Informe a senha.'); return; }

    setLoading(true);
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({ email: normalizedEmail, password });
      if (authError) { setError(authErrorMessage(authError.message)); return; }
      clearSessionNotice();
      setSuccess('Login realizado com sucesso. Abrindo o Dashboard...');
      navigate('/', { replace: true });
    } catch (err) {
      setError(authErrorMessage(err instanceof Error ? err.message : 'Erro inesperado.'));
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (event: FormEvent) => {
    event.preventDefault();
    resetMessages();
    const normalizedEmail = email.trim().toLowerCase();
    if (!isValidEmail(normalizedEmail)) { setError('Informe um e-mail válido.'); return; }

    setLoading(true);
    try {
      const redirectTo = `${window.location.origin}/reset-password`;
      const { error: authError } = await supabase.auth.resetPasswordForEmail(normalizedEmail, { redirectTo });
      if (authError) { setError(authErrorMessage(authError.message)); return; }
      // Do not reveal whether an e-mail address exists.
      setSuccess('Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha.');
    } catch (err) {
      setError(authErrorMessage(err instanceof Error ? err.message : 'Erro inesperado.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="sigep-auth-shell relative flex min-h-screen items-center justify-center p-4 sm:p-6">
      <div className="sigep-glow-orb -left-24 top-8 h-64 w-64 bg-brand-500/20 dark:bg-brand-500/25" aria-hidden="true" />
      <div className="sigep-glow-orb -right-20 bottom-0 h-72 w-72 bg-brand-700/15 dark:bg-brand-700/25" aria-hidden="true" />
      <AuthThemeToggle />

      <div className="relative z-10 w-full max-w-[980px] animate-scale-in">
        <div className="sigep-auth-panel overflow-hidden !rounded-3xl">
          <div className="relative overflow-hidden border-b border-white/[0.06] bg-[#070709] px-6 py-5 lg:hidden">
            <div className="pointer-events-none absolute -right-10 -top-16 h-40 w-40 rounded-full bg-brand-600/25 blur-[70px]" aria-hidden="true" />
            <BrandMark compact />
          </div>
          <div className="grid lg:grid-cols-[1.04fr_1fr]">
            {/* Brand panel */}
            <div className="relative hidden overflow-hidden bg-[#070709] p-10 lg:flex lg:flex-col lg:justify-between">
              <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                <div className="absolute -left-16 top-4 h-64 w-64 rounded-full bg-brand-600/30 blur-[90px]" />
                <div className="absolute -right-20 bottom-0 h-72 w-72 rounded-full bg-brand-700/25 blur-[100px]" />
                <div className="absolute inset-0 bg-[radial-gradient(46rem_28rem_at_18%_0%,rgba(140,0,242,0.2),transparent_65%)]" />
                <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-brand-950/40 to-transparent" />
              </div>

              <div className="relative">
                <BrandMark />
                <p className="sigep-eyebrow mt-14 text-brand-300">Plataforma operacional</p>
                <div className="mt-3 max-w-sm text-[30px] font-semibold leading-[1.18] tracking-tight text-white">
                  Gestão de serviços com clareza e performance.
                </div>
                <p className="mt-4 max-w-sm text-sm leading-relaxed text-slate-400">
                  Centralize serviços, equipes, qualidade e produção em uma experiência única.
                </p>

                <ul className="mt-10 space-y-3.5">
                  {[
                    { icon: Briefcase, text: 'Serviços, visitas e garantias' },
                    { icon: Users, text: 'Equipes, técnicos e responsabilidades' },
                    { icon: BarChart3, text: 'Produção, ocorrências e relatórios' },
                  ].map((item) => (
                    <li key={item.text} className="flex items-center gap-3 text-sm text-slate-300">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] text-brand-300">
                        <item.icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      {item.text}
                    </li>
                  ))}
                </ul>
              </div>

              <p className="relative mt-12 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-600">
                Zuno Desempenho
              </p>
            </div>

            {/* Form panel */}
            <div className="relative px-6 py-8 sm:px-10 sm:py-11">
              {mode === 'login' ? (
                <form onSubmit={handleLogin} className="space-y-4" noValidate>
                  <div className="mb-6">
                    <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">Bem-vindo de volta</h1>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Entre com suas credenciais para acessar o Zuno Desempenho.</p>
                  </div>

                  {error && <AuthMessage kind="error">{error}</AuthMessage>}
                  {success && <AuthMessage kind="success">{success}</AuthMessage>}
                  {sessionNotice && (
                    <p role="alert" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm leading-relaxed text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{sessionNotice}</span>
                    </p>
                  )}

                  <Field label="E-mail" required>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@empresa.com" className="pl-10" autoComplete="email" disabled={loading} />
                    </div>
                  </Field>

                  <Field label="Senha" required>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <TextInput type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Sua senha" className="pl-10 pr-11" autoComplete="current-password" disabled={loading} />
                      <button type="button" onClick={() => setShowPassword((value) => !value)} disabled={loading} className="sigep-icon-btn absolute right-2 top-1/2 -translate-y-1/2" aria-label={showPassword ? 'Ocultar senha' : 'Visualizar senha'} title={showPassword ? 'Ocultar senha' : 'Visualizar senha'}>
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </Field>

                  <div className="flex items-center justify-end">
                    <button type="button" onClick={() => { setMode('forgot'); resetMessages(); }} className="text-sm font-medium text-brand-600 transition-colors hover:text-brand-700 hover:underline dark:text-brand-300 dark:hover:text-brand-200">
                      Esqueceu sua senha?
                    </button>
                  </div>

                  <button type="submit" disabled={loading} className="sigep-btn-primary w-full !rounded-xl !py-2.5">
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                    {loading ? 'Entrando...' : 'Entrar no Zuno Desempenho'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleForgot} className="space-y-4" noValidate>
                  <button type="button" onClick={() => { setMode('login'); resetMessages(); }} className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition-colors hover:text-brand-600 dark:text-slate-400 dark:hover:text-brand-300">
                    <ArrowLeft className="h-4 w-4" /> Voltar ao login
                  </button>
                  <div>
                    <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">Recuperar senha</h1>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Informe seu e-mail e enviaremos um link de recuperação.</p>
                  </div>
                  {error && <AuthMessage kind="error">{error}</AuthMessage>}
                  {success && <AuthMessage kind="success">{success}</AuthMessage>}
                  <Field label="E-mail cadastrado" required>
                    <div className="relative">
                      <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@empresa.com" className="pl-10" autoComplete="email" disabled={loading} />
                    </div>
                  </Field>
                  <button type="submit" disabled={loading} className="sigep-btn-primary w-full !rounded-xl !py-2.5">
                    {loading && <Loader2 className="h-4 w-4 animate-spin" />}{loading ? 'Enviando...' : 'Enviar link de recuperação'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
        <p className="mt-5 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
          Acesso restrito. Novas contas são criadas e administradas por um administrador.
        </p>
      </div>
    </div>
  );
}

export function ResetPassword() {
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useErrorSound(error);
  useEffect(() => { if (success) playSuccessSound(); }, [success]);

  const handleReset = async (event: FormEvent) => {
    event.preventDefault();
    setError(null); setSuccess(null);
    if (password.length < 6) { setError('A senha deve ter pelo menos 6 caracteres.'); return; }
    if (password !== confirm) { setError('As senhas não coincidem.'); return; }

    setLoading(true);
    try {
      const { error: authError } = await supabase.auth.updateUser({ password });
      if (authError) { setError('Não foi possível redefinir a senha. O link pode ter expirado. ' + authErrorMessage(authError.message)); return; }
      setSuccess('Senha redefinida com sucesso. Você já pode acessar o Zuno Desempenho.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível redefinir a senha.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="sigep-auth-shell relative flex min-h-screen items-center justify-center p-4 sm:p-6">
      <div className="sigep-glow-orb -left-20 top-10 h-64 w-64 bg-brand-500/20 dark:bg-brand-500/25" aria-hidden="true" />
      <div className="sigep-glow-orb -right-16 bottom-0 h-72 w-72 bg-brand-700/15 dark:bg-brand-700/25" aria-hidden="true" />
      <AuthThemeToggle />

      <div className="sigep-auth-panel relative z-10 w-full max-w-md animate-scale-in overflow-hidden !rounded-3xl">
        <div className="relative overflow-hidden border-b border-white/[0.06] bg-[#070709] px-6 py-5">
          <div className="pointer-events-none absolute -right-10 -top-16 h-40 w-40 rounded-full bg-brand-600/25 blur-[70px]" aria-hidden="true" />
          <BrandMark compact />
        </div>
        <div className="p-7 sm:p-9">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Recuperação de senha</p>

          {success ? (
            <div className="mt-6 space-y-5">
              <AuthMessage kind="success">{success}</AuthMessage>
              <button type="button" onClick={() => navigate('/', { replace: true })} className="sigep-btn-primary w-full !rounded-xl !py-2.5">
                Continuar para o Dashboard
              </button>
            </div>
          ) : (
            <form onSubmit={handleReset} className="mt-4 space-y-4" noValidate>
              <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">Definir nova senha</h1>
              {error && <AuthMessage kind="error">{error}</AuthMessage>}
              <Field label="Nova senha" required>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <TextInput type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} className="pl-10 pr-11" autoComplete="new-password" />
                  <button type="button" onClick={() => setShowPassword((v) => !v)} className="sigep-icon-btn absolute right-2 top-1/2 -translate-y-1/2" aria-label={showPassword ? 'Ocultar senha' : 'Visualizar senha'}>
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </Field>
              <Field label="Confirmar nova senha" required>
                <TextInput type={showPassword ? 'text' : 'password'} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
              </Field>
              <button type="submit" disabled={loading} className="sigep-btn-primary w-full !rounded-xl !py-2.5">
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}{loading ? 'Salvando...' : 'Redefinir senha'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
