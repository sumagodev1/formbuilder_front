import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';

/*
 * How the platform presents itself (Super Admin → Platform settings): its name, the colours of the
 * workspace and the console, the support contact and the landing page texts. Loaded once for every page; the colours
 * become the CSS variables of the whole app (public forms and websites still use their project's own colours).
 */
export interface PlatformInfo {
  name: string;
  tagline: string;
  primaryColor: string;
  accentColor: string;
  sidebarColor: string;
  supportEmail: string | null;
  supportPhone: string | null;
  landingHeadline: string | null;
  landingText: string | null;
  loginNote: string | null;
}

export const PLATFORM_DEFAULTS: PlatformInfo = {
  name: 'Forms Platform',
  tagline: 'Registrations, admissions and applications — configured, not coded',
  primaryColor: '#b5551c',
  accentColor: '#e88c2c',
  sidebarColor: '#3f1b06',
  supportEmail: null,
  supportPhone: null,
  landingHeadline: null,
  landingText: null,
  loginNote: null,
};

const rgb = (hex: string) => {
  const h = /^#([0-9a-f]{6})$/i.exec(hex)?.[1] ?? '000000';
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
/* `a` mixed with `b`: t = share of b. */
export const mixColour = (a: string, b: string, t: number) => {
  const x = rgb(a);
  const y = rgb(b);
  return `#${x.map((v, i) => Math.round(v * (1 - t) + y[i]! * t).toString(16).padStart(2, '0')).join('')}`;
};

export function applyPlatformColours(info: Pick<PlatformInfo, 'primaryColor' | 'accentColor' | 'sidebarColor'>, el: HTMLElement = document.documentElement) {
  const set = (k: string, v: string) => el.style.setProperty(k, v);
  set('--primary', info.primaryColor);
  set('--primary-600', mixColour(info.primaryColor, '#000000', 0.24));
  set('--primary-050', mixColour(info.primaryColor, '#ffffff', 0.94));
  set('--primary-100', mixColour(info.primaryColor, '#ffffff', 0.82));
  set('--secondary', info.accentColor);
  set('--brand-900', info.sidebarColor);
  set('--brand-800', mixColour(info.sidebarColor, info.primaryColor, 0.25));
  set('--brand-700', mixColour(info.sidebarColor, info.primaryColor, 0.55));
}

const Ctx = createContext<{ info: PlatformInfo; reload: () => Promise<void> }>({ info: PLATFORM_DEFAULTS, reload: async () => undefined });
export const usePlatformInfo = () => useContext(Ctx).info;
export const useReloadPlatformInfo = () => useContext(Ctx).reload;

export function PlatformInfoProvider({ children }: { children: ReactNode }) {
  const [info, setInfo] = useState<PlatformInfo>(PLATFORM_DEFAULTS);
  const reload = useCallback(async () => {
    try {
      const r = await api<PlatformInfo>('/public/platform');
      const next = { ...PLATFORM_DEFAULTS, ...r.data };
      setInfo(next);
      applyPlatformColours(next);
      if (document.title === PLATFORM_DEFAULTS.name) document.title = next.name;
    } catch {
      /* the defaults stay */
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  return <Ctx.Provider value={{ info, reload }}>{children}</Ctx.Provider>;
}
