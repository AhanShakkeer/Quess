import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';
import { resetSocket } from './socket';
import { applyTheme, DEFAULT_SETTINGS, type UserSettings } from './themes';
import { setSoundEnabled } from './sound';

export interface Me {
  id: string;
  username: string;
  email: string;
  role: string;
  bio: string;
  country: string;
  settings: UserSettings;
  ratings: Record<string, { rating: number; rd: number; games: number; provisional: boolean }>;
}

interface AuthCtx {
  me: Me | null;
  loading: boolean;
  settings: UserSettings;
  login: (login: string, password: string) => Promise<void>;
  register: (username: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  updateSettings: (patch: Partial<UserSettings>) => Promise<void>;
}

const Ctx = createContext<AuthCtx>(null as any);
const LOCAL_KEY = 'quess_settings';

function localSettings(): UserSettings {
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}') }; } catch { return DEFAULT_SETTINGS; }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<UserSettings>(localSettings);

  useEffect(() => { applyTheme(settings.theme); setSoundEnabled(settings.sound); }, [settings.theme, settings.sound]);

  const adopt = useCallback((u: Me | null) => {
    setMe(u);
    if (u?.settings) {
      const s = { ...DEFAULT_SETTINGS, ...u.settings };
      setSettings(s);
      localStorage.setItem(LOCAL_KEY, JSON.stringify(s));
    }
  }, []);

  const refresh = useCallback(async () => {
    try { adopt(await api<Me | null>('/auth/me')); } catch { setMe(null); }
  }, [adopt]);

  useEffect(() => { refresh().finally(() => setLoading(false)); }, [refresh]);

  const login = async (login: string, password: string) => {
    adopt(await api<Me>('/auth/login', { body: { login, password } }));
    resetSocket();
  };
  const register = async (username: string, email: string, password: string) => {
    adopt(await api<Me>('/auth/register', { body: { username, email, password, theme: settings.theme } }));
    resetSocket();
  };
  const logout = async () => {
    await api('/auth/logout', { method: 'POST' });
    setMe(null);
    resetSocket();
  };
  const updateSettings = async (patch: Partial<UserSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
    if (me) await api('/auth/settings', { method: 'PUT', body: patch });
  };

  return <Ctx.Provider value={{ me, loading, settings, login, register, logout, refresh, updateSettings }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
