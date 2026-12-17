import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConsoleDashboard } from '../src/super-admin/console/Dashboard';
import { ConsoleLayout, crumbsOf } from '../src/super-admin/console/Shell';
import { PlatformProvider } from '../src/super-admin/SuperAdmin';

/* The Super Admin console: its frame (sections, breadcrumbs, search, account) and the platform overview. */
const FUTURE = { v7_startTransition: true, v7_relativeSplatPath: true };
const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify({ message: 'OK', data, meta: { page: 1, limit: 25, total: 1, totalPages: 1 } }), { status, headers: { 'Content-Type': 'application/json' } });

const DASHBOARD = {
  totals: { projects: 7, active_projects: 5, inactive_projects: 2, published_forms: 3, draft_forms: 4, submissions: 7, drafts: 3, staff_users: 9, submissions_7d: 6, expiring_30d: 1, plans: 2 },
  topProjects: [
    { id: 'p1', name: 'Sarthee', code: 'SAR112', status: 'ACTIVE', expired: false, submissions: 3, drafts: 2, last_activity: '2026-12-15T13:39:00Z' },
    { id: 'p2', name: 'Seminar on AWS', code: 'AWS111', status: 'ACTIVE', expired: false, submissions: 4, drafts: 1, last_activity: '2026-12-15T13:40:00Z' },
    { id: 'p3', name: '1month Internship', code: 'INT1', status: 'ACTIVE', expired: true, submissions: 0, drafts: 0, last_activity: null },
  ],
};

function mountConsole(path = '/super-admin') {
  return render(
    <MemoryRouter initialEntries={[path]} future={FUTURE}>
      <PlatformProvider>
        <Routes>
          <Route path="/super-admin" element={<ConsoleLayout />}>
            <Route index element={<ConsoleDashboard />} />
            <Route path="projects" element={<p>Projects page</p>} />
            <Route path="projects/:id" element={<p>Project page</p>} />
            <Route path="security" element={<p>Password page</p>} />
          </Route>
          <Route path="/super-admin/login" element={<p>Sign-in page</p>} />
        </Routes>
      </PlatformProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  window.localStorage.setItem('forms.platform', 'token');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      if (input.includes('/platform/auth/me')) return reply({ id: 'a1', name: 'Super Admin', email: 'admin@example.test' });
      if (input.includes('/platform/dashboard')) return reply(DASHBOARD);
      if (input.includes('/platform/projects')) return reply([{ id: 'p2', name: 'Seminar on AWS', code: 'AWS111' }]);
      if (input.includes('/platform/audit')) return reply([]);
      return reply([]);
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe('Super Admin console', () => {
  it('names every page in the breadcrumbs', () => {
    expect(crumbsOf('/super-admin')).toEqual([{ label: 'Platform', to: '/super-admin' }, { label: 'Dashboard' }]);
    expect(crumbsOf('/super-admin/security-log').map((c) => c.label)).toEqual(['Platform', 'Audit log']);
    expect(crumbsOf('/super-admin/projects/new').map((c) => c.label)).toEqual(['Platform', 'Projects', 'New project']);
    expect(crumbsOf('/super-admin/projects/abc')).toEqual([
      { label: 'Platform', to: '/super-admin' },
      { label: 'Projects', to: '/super-admin/projects' },
      { label: 'Project details' },
    ]);
  });

  it('groups the sections and shows the overview from the platform totals', async () => {
    mountConsole();
    const nav = await screen.findByRole('navigation', { name: 'Sections' });
    for (const label of ['Dashboard', 'Projects', 'Subscription plans', 'People', 'Project admins', 'Roles & permissions', 'Access management', 'Sessions', 'Security & 2FA', 'Audit log', 'Super admins', 'Platform activity', 'Platform settings'])
      expect(within(nav).getByRole('link', { name: label })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Dashboard' })).toHaveClass('active');

    expect(await screen.findByRole('heading', { name: 'Platform overview' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'New project' })).toHaveAttribute('href', '/super-admin/projects/new');

    /* Four grouped totals, each number from the API. */
    const card = (title: string) => screen.getByRole('link', { name: title }).closest('article')!;
    expect(within(card('Total projects')).getByText('5 active')).toHaveAttribute('href', '/super-admin/projects?scope=active');
    expect(within(card('Total projects')).getByText('2 inactive / expired')).toBeInTheDocument();
    expect(within(card('Published forms')).getByText('4 draft forms')).toBeInTheDocument();
    expect(within(card('Submissions')).getByText('6 in the last 7 days')).toBeInTheDocument();
    expect(within(card('Active plans')).getByText('1 expiring within 30 days')).toHaveAttribute('href', '/super-admin/projects?scope=expiring');
    expect(within(card('Submissions')).getAllByText('7')[0]).toBeInTheDocument();

    /* Bars only for projects with submissions, largest first as the API sends them; each opens its project. */
    const bars = screen.getByRole('list', { name: 'Submitted applications per project' });
    expect(within(bars).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/super-admin/projects/p1', '/super-admin/projects/p2']);
    expect(within(bars).getByRole('link', { name: 'Seminar on AWS: 4 submissions, 1 draft' })).toBeInTheDocument();

    /* The status of the projects, with the staff count beside it. */
    expect(screen.getByRole('img', { name: '7 projects: 5 active, 2 inactive or expired' })).toBeInTheDocument();
    expect(screen.getByText('Staff users').parentElement).toHaveTextContent('9');

    /* The table: every top project with its code, status, numbers and a menu. */
    const table = screen.getByRole('table');
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(3);
    expect(rows[2]).toHaveTextContent('1month Internship');
    expect(rows[2]).toHaveTextContent('INT1');
    /* The status has a column on wide screens and sits under the name on a phone (the stylesheet shows one of them). */
    expect(within(rows[2]!).getAllByText('Expired')).toHaveLength(2);
    fireEvent.click(within(rows[0]!).getByRole('button', { name: 'Actions: Sarthee' }));
    expect(within(rows[0]!).getByRole('menuitem', { name: 'View project' })).toHaveAttribute('href', '/super-admin/projects/p1');
  });

  it('shows a friendly empty state when no project has submissions', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        if (input.includes('/platform/auth/me')) return reply({ id: 'a1', name: 'Super Admin', email: 'admin@example.test' });
        if (input.includes('/platform/dashboard')) return reply({ totals: { ...DASHBOARD.totals, projects: 0, active_projects: 0, inactive_projects: 0 }, topProjects: [] });
        return reply([]);
      }),
    );
    mountConsole();
    expect(await screen.findByText('No submissions yet')).toBeInTheDocument();
    expect(screen.getByText('No projects yet')).toBeInTheDocument();
  });

  it('searches projects and pages with Ctrl K and opens the one chosen', async () => {
    mountConsole();
    await screen.findByRole('heading', { name: 'Platform overview' });
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const input = await screen.findByRole('combobox', { name: 'Search projects and pages' });
    fireEvent.change(input, { target: { value: 'aws' } });
    expect(await screen.findByRole('option', { name: /Seminar on AWS/ })).toBeInTheDocument();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(await screen.findByText('Project page')).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Search the console' }));
    fireEvent.change(await screen.findByRole('combobox'), { target: { value: 'password' } });
    fireEvent.click(await screen.findByRole('option', { name: /My password/ }));
    expect(await screen.findByText('Password page')).toBeInTheDocument();
  });

  it('folds the sidebar to icons and remembers it, and signs out after asking', async () => {
    const { container } = mountConsole();
    await screen.findByRole('heading', { name: 'Platform overview' });
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Collapse the sidebar' }));
    });
    expect(container.querySelector('.sa')).toHaveClass('is-rail');
    expect(window.localStorage.getItem('forms.console.rail')).toBe('1');
    expect(screen.getByRole('link', { name: 'Audit log' })).toHaveAttribute('title', 'Audit log');

    fireEvent.click(screen.getByRole('button', { name: 'Account: Super Admin' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }));
    expect(await screen.findByRole('dialog', { name: 'Sign out' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText('Sign-in page')).toBeInTheDocument();
  });
});
