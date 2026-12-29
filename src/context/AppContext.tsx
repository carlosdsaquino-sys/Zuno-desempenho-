import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { Profile, UserPreferences } from '@/lib/types';
import { AUTH_REQUIRED, DEMO_PROFILE } from '@/lib/authMode';
import { clearFormDraftsForUser } from '@/lib/useFormDraft';
import { initSoundUnlock, playErrorSound, playSuccessSound } from '@/lib/sound';
import { ToastContext, type Toast, type ToastKind } from '@/context/ToastContext';
import {
  APP_VERSION,
  DAILY_LOGOUT_MESSAGE,
  DAILY_WARNING_MESSAGE,
  UPDATE_MESSAGE,
  FORCE_SIGNOUT_STORAGE_KEY,
  clearNotice,
  clearSessionDay,
  fetchPublishedVersion,
  hasReloadGuard,
  localDateKey,
  markReloadGuard,
  parseForceSignout,
  publishForceSignoutLocally,
  readNotice,
  readSessionDay,
  writeNotice,
  writeSessionDay,
  type SessionControlMessage,
} from '@/lib/sessionControl';

export type { Toast, ToastKind };

interface AppContextValue {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  profileLoading: boolean;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  viewMode: 'cards' | 'list';
  setViewMode: (mode: 'cards' | 'list') => void;
  notify: (kind: ToastKind, message: string) => void;
  dismiss: (id: number) => void;
  refreshProfile: () => Promise<void>;
  authRequired: boolean;
  demoMode: boolean;
  sessionNotice: string | null;
  clearSessionNotice: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}

const THEME_KEY = 'sigep_demo_theme';
const VIEW_KEY = 'sigep_demo_view';

export function AppProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(AUTH_REQUIRED ? null : DEMO_PROFILE);
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const previousUserIdRef = useRef<string | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [viewMode, setViewModeState] = useState<'cards' | 'list'>(() => {
    if (AUTH_REQUIRED) return 'cards';
    try {
      return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'cards';
    } catch {
      return 'cards';
    }
  });
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [sessionNotice, setSessionNotice] = useState<string | null>(() => readNotice());
  const signOutLockRef = useRef(false);
  const controlChannelRef = useRef<BroadcastChannel | null>(null);
  const warnedDayRef = useRef<string | null>(null);

  const demoMode = !AUTH_REQUIRED && !session;

  useEffect(() => {
    // Desbloqueia o áudio na primeira interação legítima, para operações assíncronas.
    initSoundUnlock();
  }, []);

  const notify = useCallback((kind: ToastKind, message: string) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, kind, message }]);
    if (kind === 'success') playSuccessSound();
    else if (kind === 'error') playErrorSound();
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const clearSessionNotice = useCallback(() => {
    clearNotice();
    setSessionNotice(null);
  }, []);

  /**
   * Encerramento automático único (bloqueia chamadas concorrentes/duplicadas).
   * Sempre usa o fluxo oficial do Supabase; o gate de App.tsx redireciona para /login.
   */
  const performAutoSignOut = useCallback(async (message: string, reload = false) => {
    if (signOutLockRef.current) return;
    signOutLockRef.current = true;
    try {
      writeNotice(message);
      setSessionNotice(message);
      notify('warning', message);

      const userId = previousUserIdRef.current;
      if (userId) clearSessionDay(userId);

      const controlMessage: SessionControlMessage = { type: 'force-signout', message, reload };
      try {
        controlChannelRef.current?.postMessage(controlMessage);
      } catch {
        /* canal indisponível */
      }
      publishForceSignoutLocally(controlMessage);

      try {
        await supabase.auth.signOut();
      } catch {
        /* falha de rede não impede o bloqueio local */
      }

      // Uma versão antiga não pode continuar em uso: recarrega no login para
      // buscar o bundle atual. Guard impede loop se a versão publicada ainda divergir.
      if (reload && !hasReloadGuard()) {
        markReloadGuard();
        window.location.replace('/login');
      }
    } finally {
      signOutLockRef.current = false;
    }
  }, [notify]);

  const loadPreferences = useCallback(async (userId: string) => {
    const { data } = await supabase
      .from('user_preferences')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();
    if (data) {
      const prefs = data as UserPreferences;
      setTheme(prefs.theme === 'dark' ? 'dark' : 'light');
      setViewModeState(prefs.view_mode === 'list' ? 'list' : 'cards');
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    const { data: sessionData } = await supabase.auth.getSession();
    const current = sessionData.session;
    if (!current?.user) {
      setProfile(AUTH_REQUIRED ? null : DEMO_PROFILE);
      return;
    }

    setProfileLoading(true);
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', current.user.id)
        .maybeSingle();
      if (error || !data) {
        setProfile(null);
        return;
      }

      const loadedProfile = data as Profile;
      if (loadedProfile.active === false) {
        setProfile(null);
        await supabase.auth.signOut();
        return;
      }
      if (loadedProfile.id !== current.user.id) {
        setProfile(null);
        return;
      }
      setProfile(loadedProfile);
    } catch {
      setProfile(null);
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    const handleSession = async (newSession: Session | null) => {
      if (!mounted) return;
      setSession(newSession);
      if (newSession) {
        previousUserIdRef.current = newSession.user.id;
        setProfileLoading(true);
        try {
          // refreshProfile verifies profiles.id === auth.users.id and active === true.
          await refreshProfile();
          if (!mounted) return;
          await loadPreferences(newSession.user.id);
        } catch {
          if (mounted) setProfile(null);
        } finally {
          if (mounted) {
            setProfileLoading(false);
            setLoading(false);
          }
        }
      } else {
        if (previousUserIdRef.current) {
          clearFormDraftsForUser(previousUserIdRef.current);
          previousUserIdRef.current = null;
        }
        setProfile(AUTH_REQUIRED ? null : DEMO_PROFILE);
        if (AUTH_REQUIRED) {
          setViewModeState('cards');
        }
        setProfileLoading(false);
        setLoading(false);
      }
    };

    supabase.auth.getSession().then(({ data }) => handleSession(data.session)).catch(() => {
      if (mounted) { setProfile(null); setLoading(false); }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, newSession) => {
      // Um login real registra o dia local de início da sessão.
      if (event === 'SIGNED_IN' && newSession?.user) writeSessionDay(newSession.user.id);
      void handleSession(newSession);
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [loadPreferences, refreshProfile]);

  useEffect(() => {
    if (session) refreshProfile();
  }, [session, refreshProfile]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  // Sincronização entre abas do mesmo navegador (BroadcastChannel + fallback storage).
  useEffect(() => {
    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('zuno-session-control');
      channel.onmessage = (event: MessageEvent<SessionControlMessage>) => {
        const data = event.data;
        if (data?.type === 'force-signout' && typeof data.message === 'string') {
          void performAutoSignOut(data.message, !!data.reload);
        }
      };
      controlChannelRef.current = channel;
    }

    const onStorage = (event: StorageEvent) => {
      if (event.key !== FORCE_SIGNOUT_STORAGE_KEY || !event.newValue) return;
      const message = parseForceSignout(event.newValue);
      if (message) void performAutoSignOut(message.message, !!message.reload);
    };
    window.addEventListener('storage', onStorage);

    return () => {
      window.removeEventListener('storage', onStorage);
      try {
        channel?.close();
      } catch {
        /* canal indisponível */
      }
      if (controlChannelRef.current === channel) controlChannelRef.current = null;
    };
  }, [performAutoSignOut]);

  // Expiração diária + detecção de nova versão. Global: roda em qualquer rota.
  const sessionUserId = session?.user.id ?? null;
  useEffect(() => {
    if (!AUTH_REQUIRED) return;

    const checkDay = () => {
      if (!sessionUserId) return;
      const today = localDateKey();
      const stored = readSessionDay(sessionUserId);
      if (!stored) {
        // Sessão restaurada sem marcação anterior: registra o dia atual.
        writeSessionDay(sessionUserId, today);
        return;
      }
      if (stored !== today) {
        void performAutoSignOut(DAILY_LOGOUT_MESSAGE);
        return;
      }
      // Aviso com 1 minuto de antecedência permite salvar rascunhos.
      const now = new Date();
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
      const remaining = midnight.getTime() - now.getTime();
      if (remaining > 0 && remaining <= 60_000 && warnedDayRef.current !== today) {
        warnedDayRef.current = today;
        notify('warning', DAILY_WARNING_MESSAGE);
      }
    };

    const checkVersion = async () => {
      const published = await fetchPublishedVersion();
      if (!published || published === APP_VERSION) return;
      void performAutoSignOut(UPDATE_MESSAGE, true);
    };

    // Verificação imediata cobre sessão restaurada no dia seguinte.
    checkDay();
    void checkVersion();

    const poll = window.setInterval(() => {
      checkDay();
      void checkVersion();
    }, 60_000);

    // Timer de meia-noite é complementar; foco/visibilidade cobrem abas suspensas.
    const scheduleMidnight = (): number => {
      const now = new Date();
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 2, 0);
      return window.setTimeout(() => {
        checkDay();
        window.clearTimeout(midnightTimer);
        midnightTimer = scheduleMidnight();
      }, Math.max(1_000, next.getTime() - now.getTime()));
    };
    let midnightTimer = scheduleMidnight();

    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      checkDay();
      void checkVersion();
      window.clearTimeout(midnightTimer);
      midnightTimer = scheduleMidnight();
    };
    const onFocus = () => {
      checkDay();
      void checkVersion();
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);

    return () => {
      window.clearInterval(poll);
      window.clearTimeout(midnightTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
    };
  }, [sessionUserId, performAutoSignOut, notify]);

  const persistPreference = useCallback(
    async (patch: Partial<UserPreferences>) => {
      try {
        if (patch.theme) localStorage.setItem(THEME_KEY, patch.theme);
        if (patch.view_mode) localStorage.setItem(VIEW_KEY, patch.view_mode);
      } catch {
        // ignore storage errors
      }
      if (!session) return;
      await supabase
        .from('user_preferences')
        .upsert({ user_id: session.user.id, ...patch, updated_at: new Date().toISOString() });
    },
    [session]
  );

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      persistPreference({ theme: next });
      return next;
    });
  }, [persistPreference]);

  const setViewMode = useCallback(
    (mode: 'cards' | 'list') => {
      setViewModeState(mode);
      persistPreference({ view_mode: mode });
    },
    [persistPreference]
  );

  const value = useMemo(
    () => ({
      session,
      profile,
      loading,
      profileLoading,
      theme,
      toggleTheme,
      viewMode,
      setViewMode,
      notify,
      dismiss,
      refreshProfile,
      authRequired: AUTH_REQUIRED,
      demoMode,
      sessionNotice,
      clearSessionNotice,
    }),
    [session, profile, loading, profileLoading, theme, toggleTheme, viewMode, setViewMode, notify, dismiss, refreshProfile, demoMode, sessionNotice, clearSessionNotice]
  );

  return (
    <AppContext.Provider value={value}>
      <ToastContext.Provider value={toasts}>{children}</ToastContext.Provider>
    </AppContext.Provider>
  );
}
