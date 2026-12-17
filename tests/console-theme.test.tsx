import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { contrast, isLightColour, PALETTES, PlatformInfoProvider } from '../src/platform';
import { ConsoleLayout } from '../src/super-admin/console/Shell';
import { PlatformProvider, PlatformSettingsPage } from '../src/super-admin/SuperAdmin';

/* Platform settings choose the console's colours and theme: palettes, the main colour's contrast, light or coloured sidebar. */
const FUTURE = { v7_startTransition: true, v7_relativeSplatPath: true };
const reply = (data: unknown, status = 200) => new Response(JSON.stringify({ message: 'OK', data }), { status, headers: { 'Content-Type': 'application/json' } });
const PLATFORM = {
  name: 'Forms Platform',
  tagline: 'Forms',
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

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

function mountConsole(platform: Record<string, unknown>) {
  window.localStorage.setItem('forms.platform', 'token');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      if (input.includes('/public/platform')) return reply({ ...PLATFORM, ...platform });
      if (input.includes('/platform/auth/me')) return reply({ id: 'a1', name: 'Super Admin', email: 'admin@example.test' });
      return reply([]);
    }),
  );
  return render(
    <MemoryRouter initialEntries={['/super-admin']} future={FUTURE}>
      <PlatformInfoProvider>
        <PlatformProvider>
          <Routes>
            <Route path="/super-admin" element={<ConsoleLayout />}>
              <Route index element={<p>Overview</p>} />
            </Route>
          </Routes>
        </PlatformProvider>
      </PlatformInfoProvider>
    </MemoryRouter>,
  );
}

describe('console theme', () => {
  it('every ready-made palette keeps white text readable on its main colour and sidebar', () => {
    for (const p of PALETTES) {
      expect(contrast(p.primaryColor, '#ffffff'), p.name).toBeGreaterThanOrEqual(4.5);
      expect(isLightColour(p.sidebarColor), p.name).toBe(false);
    }
    expect(isLightColour('#f5f5f4')).toBe(true);
  });

  it('is light by default, and takes the sidebar colour when set to coloured (dark text on a light colour)', async () => {
    const light = mountConsole({});
    await screen.findByText('Overview');
    expect(light.container.querySelector('.sa')).not.toHaveClass('is-coloured');
    light.unmount();

    const dark = mountConsole({ consoleTheme: 'COLOURED' });
    await screen.findByText('Overview');
    await vi.waitFor(() => expect(dark.container.querySelector('.sa')).toHaveClass('is-coloured'));
    expect(dark.container.querySelector('.sa')).not.toHaveClass('is-ink-dark');
    expect(document.documentElement.style.getPropertyValue('--brand-900')).toBe('#1e1b4b');
    dark.unmount();

    const pale = mountConsole({ consoleTheme: 'COLOURED', sidebarColor: '#f5f5f4' });
    await screen.findByText('Overview');
    await vi.waitFor(() => expect(pale.container.querySelector('.sa')).toHaveClass('is-coloured', 'is-ink-dark'));
  });

  it('fills the colours from a palette, warns about a pale main colour, and saves the theme', async () => {
    const sent: Record<string, unknown>[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string, init?: RequestInit) => {
        if (input.includes('/platform/settings') && init?.method === 'PUT') {
          sent.push(JSON.parse(init.body as string));
          return reply({ ...PLATFORM, ...sent[sent.length - 1] });
        }
        if (input.includes('/public/platform')) return reply(sent.length ? { ...PLATFORM, ...sent[sent.length - 1] } : PLATFORM);
        return reply([]);
      }),
    );
    render(
      <MemoryRouter future={FUTURE}>
        <PlatformInfoProvider>
          <PlatformSettingsPage />
        </PlatformInfoProvider>
      </MemoryRouter>,
    );
    /* The saved settings have loaded (their tagline is not the default one) before anything is changed. */
    await screen.findByDisplayValue('Forms');
    const palettes = await screen.findByRole('group', { name: 'Ready-made palettes' });
    expect(within(palettes).getByRole('button', { name: 'Indigo' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(within(palettes).getByRole('button', { name: 'Crimson' }));
    expect(within(palettes).getByRole('button', { name: 'Crimson' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Main colour (buttons, active items)')).toHaveValue('#e50935');

    /* A pale main colour: white text on it would be hard to read. */
    fireEvent.change(screen.getByLabelText('Main colour (buttons, active items)'), { target: { value: '#fde68a' } });
    expect(screen.getByText(/White text on this main colour is hard to read/)).toBeInTheDocument();
    expect(within(palettes).queryByRole('button', { pressed: true })).not.toBeInTheDocument();
    fireEvent.click(within(palettes).getByRole('button', { name: 'Crimson' }));
    expect(screen.queryByText(/White text on this main colour is hard to read/)).not.toBeInTheDocument();

    const theme = screen.getByRole('group', { name: 'Super Admin console theme' });
    expect(within(theme).getByRole('radio', { name: /Light/ })).toBeChecked();
    fireEvent.click(within(theme).getByRole('radio', { name: /Coloured/ }));
    expect(within(theme).getByRole('radio', { name: /Coloured/ })).toBeChecked();
    /* The project workspace has its own choice, still light. */
    const workspace = screen.getByRole('group', { name: 'Project workspace theme' });
    expect(within(workspace).getByRole('radio', { name: /Light/ })).toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ primaryColor: '#e50935', accentColor: '#870d32', sidebarColor: '#0b1020', consoleTheme: 'COLOURED', workspaceTheme: 'LIGHT' });

    /* Once the first save has finished, the workspace gets the coloured theme as well. */
    const save = await screen.findByRole('button', { name: 'Save settings' });
    fireEvent.click(within(screen.getByRole('group', { name: 'Project workspace theme' })).getByRole('radio', { name: /Coloured/ }));
    fireEvent.click(save);
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).toMatchObject({ consoleTheme: 'COLOURED', workspaceTheme: 'COLOURED' });
  });
});
