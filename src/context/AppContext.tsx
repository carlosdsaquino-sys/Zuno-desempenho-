import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { Profile, UserPreferences } from '@/lib/types';
import { AUTH_REQUIRED, DEMO_PROFILE } from '@/lib/authMode';
import { clearFormDraftsForUser } from '@/lib/useFormDraft';

export type ToastKind = 'success' | 'error' | 'info' | 'warning';
export interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

interface AppContextValue {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  profileLoading: boolean;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  viewMode: 'cards' | 'list';
  setViewMode: (mode: 'cards' | 'list') => void;
  toasts: Toast[];
  notify: (kind: ToastKind, message: string) => void;
  dismiss: (id: number) => void;
  refreshProfile: () => Promise<void>;
  authRequired: boolean;
  demoMode: boolean;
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

  const demoMode = !AUTH_REQUIRED && !session;

  const notify = useCallback((kind: ToastKind, message: string) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, kind, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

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

    const { data: sub } = supabase.auth.onAuthStateChange((_event, newSession) => {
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
      toasts,
      notify,
      dismiss,
      refreshProfile,
      authRequired: AUTH_REQUIRED,
      demoMode,
    }),
    [session, profile, loading, profileLoading, theme, toggleTheme, viewMode, setViewMode, toasts, notify, dismiss, refreshProfile, demoMode]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
