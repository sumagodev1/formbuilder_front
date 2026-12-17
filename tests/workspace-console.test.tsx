import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { keys, saved } from '../src/api';
import type { DashboardData } from '../src/manage/Dashboard';
import type { ProjectContext } from '../src/manage/session';

/*
 * The project workspace in the console's frame: its project, grouped sidebar, breadcrumbs and account menu, the
 * dashboard's cards and charts from the real counts, and its own light or coloured theme (Platform settings).
 */
const user = { id: 'U1', name: 'Asha Rao', email: 'asha@example.test', mustChangePassword: false };
const ALL = ['dashboard.view', 'applications.view', 'forms.view', 'users.view', 'audit.view', 'settings.view'];
const contextWith = (permissions: string[]): ProjectContext => ({
  user,
  project: { id: 'P1', code: 'INT26', name: 'Internship Program', slug: 'intern', description: null, timezone: 'Asia/Kolkata', settings: {}, default_form_id: null, expires_at: null, plan_name: null },
  membershipId: 'M1',
  roles: [{ id: 'R1', name: 'Project Administrator' }],
  permissions,
  isProjectAdmin: true,
  assignedOnly: false,
  plan: null,
} as unknown as ProjectContext);
const today = new Date().toISOString().slice(0, 10);
const longAgo = new Date(Date.now() - 20 * 86_400_000).toISOString().slice(0, 10);
const DASHBOARD: DashboardData = {
  form: { id: 'F1', name: 'Registration 2026', state: 'OPEN', targetCount: null, hardCap: null, submittedCount: 3 },
  counts: { registered: 9, registeredWithoutApplication: 4, notStarted: 1, inProgress: 2, submitted: 3, applications: 6, target: null, remaining: null, achievement: null },
  cards: ['registered', 'not_started', 'in_progress', 'submitted', 'target', 'remaining', 'achievement'],
  charts: [{ key: 'technology', type: 'select', title: 'Technology', data: [{ value: 'java', label: 'Java', count: 2 }, { value: null, label: '(no answer)', count: 1 }] }],
  daily: [
    { day: today, n: 2 },
    { day: longAgo, n: 1 },
  ],
};
const FORM = { id: 'F1', name: 'Registration 2026', slug: 'reg', state: 'OPEN', lifecycle: 'OPEN', published_no: 1, public_url: 'http://localhost/intern/reg', form_url: 'http://localhost/intern/reg' };

let context: ProjectContext;
let platform: Record<string, unknown> | null;
let projects: { id: string; name: string; code: string }[];
const calls: { path: string; method: string; body?: unknown }[] = [];
const reply = (data: unknown, status = 200) => new Response(JSON.stringify(status < 400 ? { data, message: '' } : { message: 'No' }), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  calls.length = 0;
  platform = null;
  projects = [{ id: 'P1', name: 'Internship Program', code: 'INT26' }];
  context = contextWith(ALL);
  saved.set(keys.staff, 'token');
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const path = new URL(url, 'http://localhost').pathname.replace('/api/v1', '');
    calls.push({ path, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(init.body as string) : undefined });
    if (path === '/manage/auth/me') return reply({ user, projects, activeProjectId: 'P1' });
    if (path === '/manage/auth/select-project') return reply({ token: 'token2' });
    if (path === '/manage/context') return reply(context);
    if (path === '/public/platform') return platform ? reply(platform) : reply(null, 404);
    if (path === '/manage/forms') return reply([FORM]);
    if (path === '/manage/dashboard') return reply(DASHBOARD);
    return reply([]);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  saved.clear(keys.staff);
  window.localStorage.clear();
});

function Where() {
  const l = useLocation();
  return <output data-testid="where">{l.pathname + l.search}</output>;
}
const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <App />
      <Where />
    </MemoryRouter>,
  );

describe('the workspace in the console frame', () => {
  it('shows the project, grouped sections the member may open, and breadcrumbs', async () => {
    context = contextWith(['dashboard.view', 'forms.view']);
    const { container } = open('/manage/forms');
    const side = await screen.findByRole('complementary', { name: 'Workspace' });
    expect(within(side).getByText('Internship Program')).toBeInTheDocument();
    expect(within(side).getByText('INT26')).toBeInTheDocument();
    const sections = within(side).getByRole('navigation', { name: 'Sections' });
    expect(within(sections).getByRole('link', { name: 'Dashboard' })).toBeInTheDocument();
    expect(within(sections).getByRole('link', { name: 'Forms' })).toHaveClass('active');
    expect(within(sections).queryByRole('link', { name: 'Applications' })).toBeNull();
    expect(within(sections).queryByRole('link', { name: 'Users' })).toBeNull();
    const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(crumbs).getByRole('link', { name: 'Internship Program' })).toHaveAttribute('href', '/manage');
    expect(within(crumbs).getByText('Forms')).toBeInTheDocument();
    /* No activity log permission: no bell. */
    expect(screen.queryByRole('button', { name: 'Recent project activity' })).toBeNull();
    expect(container.querySelector('.sa')).not.toHaveClass('is-coloured');
    /* One project: nothing to switch. */
    expect(screen.queryByRole('combobox', { name: 'Switch project' })).toBeNull();
  });

  it('a member of several projects switches from the project card', async () => {
    projects = [
      { id: 'P1', name: 'Internship Program', code: 'INT26' },
      { id: 'P2', name: 'Scholarships', code: 'SCH' },
    ];
    open('/manage/forms');
    const select = await screen.findByRole('combobox', { name: 'Switch project' });
    fireEvent.change(select, { target: { value: 'P2' } });
    await waitFor(() => expect(calls.some((c) => c.path === '/manage/auth/select-project' && (c.body as { projectId: string }).projectId === 'P2')).toBe(true));
    await waitFor(() => expect(screen.getByTestId('where').textContent).toMatch(/^\/manage(\?|$)/));
  });

  it('signs out from the account menu after a confirmation', async () => {
    open('/manage/forms');
    await screen.findByRole('complementary', { name: 'Workspace' });
    fireEvent.click(screen.getAllByRole('button', { name: /Asha Rao/ })[0]!);
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
    expect(await screen.findByText(/You will need to sign in again to use the workspace/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/manage/login'));
  });

  it('takes the coloured theme from the workspace setting, not from the console one', async () => {
    platform = { name: 'Forms Platform', tagline: '', primaryColor: '#4f46e5', accentColor: '#0284c7', sidebarColor: '#1e1b4b', consoleTheme: 'COLOURED', workspaceTheme: 'LIGHT' };
    const first = open('/manage/forms');
    await screen.findByRole('complementary', { name: 'Workspace' });
    await new Promise((r) => setTimeout(r, 30));
    expect(first.container.querySelector('.sa')).not.toHaveClass('is-coloured');
    first.unmount();

    platform = { ...platform, consoleTheme: 'LIGHT', workspaceTheme: 'COLOURED' };
    const second = open('/manage/forms');
    await screen.findByRole('complementary', { name: 'Workspace' });
    await waitFor(() => expect(second.container.querySelector('.sa')).toHaveClass('is-coloured'));
  });
});

describe('the workspace dashboard', () => {
  it('shows the stage counts as cards, the last 30 days, the stages, the target and the field charts', async () => {
    open('/manage');
    const registered = await screen.findByRole('heading', { name: 'Registered candidates' });
    const card = registered.closest('.sa-stat') as HTMLElement;
    expect(within(card).getByText('4 without an application')).toBeInTheDocument();
    /* Submitted: the link opens the submitted applications; 2 of the 3 came in the last 7 days. */
    const submitted = screen.getByRole('link', { name: 'Submitted' }).closest('.sa-stat') as HTMLElement;
    expect(within(submitted).getByText('2 in the last 7 days')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Submitted' }).getAttribute('href')).toContain('stage=SUBMITTED');

    expect(screen.getByRole('img', { name: '3 submissions in the last 30 days' })).toBeInTheDocument();
    const stages = screen.getByRole('heading', { name: 'Applications by stage' }).closest('.sa-panel') as HTMLElement;
    expect(within(stages).getByRole('link', { name: /In progress\s*2/ }).getAttribute('href')).toContain('stage=IN_PROGRESS');

    /* No target: said so, with the way to set one. */
    const target = screen.getByRole('heading', { name: 'Target' }).closest('.sa-panel') as HTMLElement;
    expect(within(target).getByText('No target set')).toBeInTheDocument();
    expect(within(target).getByRole('link', { name: /Form settings/ })).toHaveAttribute('href', '/manage/forms/F1/settings');

    /* A field chart: a bar opens the applications with that answer. */
    fireEvent.click(screen.getByRole('button', { name: /^Java: 2 \(67%\)/ }));
    await waitFor(() => expect(screen.getByTestId('where').textContent).toContain('/manage/applications'));
    expect(decodeURIComponent(screen.getByTestId('where').textContent!)).toContain('"key":"technology"');
  });

  it('shows the target as progress when the form has one', async () => {
    DASHBOARD.counts = { ...DASHBOARD.counts, target: 10, remaining: 7, achievement: 30 };
    try {
      open('/manage');
      const bar = await screen.findByRole('progressbar', { name: 'Submissions towards the target' });
      expect(bar).toHaveAttribute('aria-valuetext', '3 of 10 submissions');
      const target = bar.closest('.sa-panel') as HTMLElement;
      expect(within(target).getByText('30%')).toBeInTheDocument();
      expect(within(target).getByText('Remaining').nextElementSibling).toHaveTextContent('7');
    } finally {
      DASHBOARD.counts = { ...DASHBOARD.counts, target: null, remaining: null, achievement: null };
    }
  });
});
