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
  /* The Super Admin console's sidebar: white (LIGHT) or in the sidebar colour (COLOURED). */
  consoleTheme: 'LIGHT' | 'COLOURED';
  /* The project workspace's sidebar, the same way. */
  workspaceTheme: 'LIGHT' | 'COLOURED';
  supportEmail: string | null;
  supportPhone: string | null;
  landingHeadline: string | null;
  landingText: string | null;
  loginNote: string | null;
}

export const PLATFORM_DEFAULTS: PlatformInfo = {
  name: 'Forms Platform',
  tagline: 'Registrations, admissions and applications — configured, not coded',
  primaryColor: '#4f46e5',
  accentColor: '#0284c7',
  sidebarColor: '#1e1b4b',
  consoleTheme: 'LIGHT',
  workspaceTheme: 'LIGHT',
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

/* Relative luminance (WCAG) and the contrast of two colours: 1 (none) to 21 (black on white). */
export const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
export const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x! + 0.05) / (y! + 0.05);
};
/* A light colour needs dark text on it; a dark one, white text. */
export const isLightColour = (hex: string) => contrast(hex, '#ffffff') < contrast(hex, '#111827');

/* Ready-made palettes for Platform settings: main, accent and sidebar colours (white text reads on each main colour). */
export const PALETTES: { name: string; primaryColor: string; accentColor: string; sidebarColor: string }[] = [
  { name: 'Indigo', primaryColor: '#4f46e5', accentColor: '#0284c7', sidebarColor: '#1e1b4b' },
  { name: 'Crimson', primaryColor: '#e50935', accentColor: '#870d32', sidebarColor: '#0b1020' },
  { name: 'Ocean', primaryColor: '#0369a1', accentColor: '#0891b2', sidebarColor: '#0c1e3a' },
  { name: 'Emerald', primaryColor: '#047857', accentColor: '#0d9488', sidebarColor: '#052e2b' },
  { name: 'Teal', primaryColor: '#0f766e', accentColor: '#14b8a6', sidebarColor: '#042f2e' },
  { name: 'Violet', primaryColor: '#7c3aed', accentColor: '#db2777', sidebarColor: '#2e1065' },
  { name: 'Sunset', primaryColor: '#c2410c', accentColor: '#f59e0b', sidebarColor: '#3f1b06' },
  { name: 'Slate', primaryColor: '#334155', accentColor: '#0ea5e9', sidebarColor: '#0f172a' },
];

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
