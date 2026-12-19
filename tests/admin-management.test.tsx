import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { saved, keys } from '../src/api';
import { LoginPage } from '../src/manage/AuthPages';
import { StaffProvider } from '../src/manage/session';
import { PlatformAdminRoles, PlatformSessions } from '../src/super-admin/AdminSecurity';
import { PlatformProjectAdmins } from '../src/super-admin/ProjectAdmins';
import { ToastProvider } from '../src/components/ui';

/* Project Admin Management in the Super Admin console, and the two-factor step of the workspace sign-in. */
const FUTURE = { v7_startTransition: true, v7_relativeSplatPath: true };
const reply = (data: unknown, status = 200, message = 'OK') =>
  new Response(JSON.stringify({ message, data, meta: { page: 1, limit: 25, total: 1, totalPages: 1 } }), { status, headers: { 'Content-Type': 'application/json' } });
type Call = { url: string; method: string; body: unknown };
function stub(route: (url: string, method: string, body: unknown) => Response | undefined) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(init.body as string) : undefined;
      calls.push({ url: input, method, body });
      return route(input, method, body) ?? reply([]);
    }),
  );
  return calls;
}
const page = (ui: React.ReactNode, path = '/') => render(<ToastProvider><MemoryRouter future={FUTURE} initialEntries={[path]}>{ui}</MemoryRouter></ToastProvider>);

afterEach(() => {
  vi.unstubAllGlobals();
  saved.clear(keys.staff);
});

const CATALOGUE = {
  groups: [
    { key: 'project', title: 'Project management' },
    { key: 'users', title: 'User management' },
    { key: 'operations', title: 'Project operations' },
    { key: 'security', title: 'Security & administration' },
  ],
  permissions: [
    { key: 'forms.view', module: 'forms', action: 'view', description: 'See forms', group: 'project' },
    { key: 'forms.edit', module: 'forms', action: 'edit', description: 'Edit forms', group: 'project' },
    { key: 'users.view', module: 'users', action: 'view', description: 'See members', group: 'users' },
    { key: 'applications.export', module: 'applications', action: 'export', description: 'Export', group: 'operations' },
    { key: 'users.sessions', module: 'users', action: 'sessions', description: 'Sign members out', group: 'security' },
  ],
};
const FULL = { id: null, name: 'Full access', description: null, permissions: CATALOGUE.permissions.map((p) => p.key), admins: 3, system: true };

describe('Roles & Permissions', () => {
  it('shows Full access read-only, and builds a new role with Select all, Clear all and a whole group', async () => {
    const calls = stub((url, method) => {
      if (url.includes('/platform/admin-permissions')) return reply(CATALOGUE);
      if (url.includes('/platform/admin-roles') && method === 'POST') return reply({ id: 'r1' }, 201, 'Admin role created');
      if (url.includes('/platform/admin-roles')) return reply([FULL]);
      return undefined;
    });
    page(<PlatformAdminRoles />);

    expect(await screen.findByText(/It cannot be changed/)).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox').every((c) => (c as HTMLInputElement).checked && (c as HTMLInputElement).disabled)).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'New admin role' }));
    fireEvent.change(await screen.findByLabelText(/^Name/), { target: { value: 'Forms team' } });
    fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
    expect(screen.getByText(`(${CATALOGUE.permissions.length} of ${CATALOGUE.permissions.length})`)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(screen.getByText(`(0 of ${CATALOGUE.permissions.length})`)).toBeInTheDocument();
    /* A whole group at once. */
    fireEvent.click(screen.getByLabelText('All of Project management'));
    fireEvent.click(screen.getByRole('button', { name: 'Create role' }));

    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({ name: 'Forms team', permissions: ['forms.view', 'forms.edit'] });
  });
});

describe('Session Management', () => {
  const SESSION = {
    id: 's1', user_id: 'u1', name: 'Asha Rao', email: 'asha@example.test', project_id: 'p1', project_name: 'Internship', created_at: '2026-12-16T04:00:00Z', last_seen_at: '2026-12-16T05:00:00Z',
    expires_at: '2026-12-16T16:00:00Z', revoked_at: null, revoke_reason: null, ip: '203.0.113.7', user_agent: 'x', device: { browser: 'Chrome 131', os: 'Windows 10/11', type: 'Desktop' }, auth_method: 'TOTP', status: 'ACTIVE',
  };
  it('asks before Logout all, says how many it signs out, and only then asks the server', async () => {
    const calls = stub((url, method) => {
      if (url.includes('/platform/sessions/revoke-all') && method === 'POST') return reply({ sessions: 4, admins: 3 }, 200, '3 administrators signed out of 4 sessions');
      if (url.includes('/platform/sessions')) return reply({ sessions: [SESSION], summary: { sessions: 4, admins: 3 } });
      return undefined;
    });
    page(<PlatformSessions />);

    expect(await screen.findByText('Chrome 131 on Windows 10/11')).toBeInTheDocument();
    expect(screen.getByText(/203\.0\.113\.7/)).toBeInTheDocument();
    expect(screen.getByText('Password + authenticator')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Logout all Project Admins' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/3 administrators/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(calls.some((c) => c.url.includes('revoke-all'))).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Logout all Project Admins' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Logout all' }));
    await waitFor(() => expect(calls.some((c) => c.url.includes('revoke-all'))).toBe(true));
    expect(calls.find((c) => c.url.includes('revoke-all'))!.body).toEqual({ confirm: true });
  });
});

describe('Project Admins', () => {
  it('lists administrators with role, status and two-factor, and filters through the server', async () => {
    const admin = {
      id: 'u1', name: 'Asha Rao', email: 'asha@example.test', status: 'SUSPENDED', status_reason: 'Review', must_change_password: false, last_login_at: null, created_at: '2026-12-01T00:00:00Z', password_changed_at: null,
      locked: true, locked_until: '2026-12-17T00:00:00Z', lock_reason: 'x', failed_logins: 0, mfa_enabled: true, mfa_enabled_at: '2026-12-02T00:00:00Z', admin_role_id: 'r1', admin_role_name: 'Forms team', active_sessions: 0,
      projects: [{ id: 'p1', name: 'Internship', code: 'PRJ-0001', status: 'ACTIVE', projectStatus: 'ACTIVE', admin: true }],
    };
    const calls = stub((url) => {
      if (url.includes('/platform/project-admins')) return reply([admin]);
      if (url.includes('/platform/security-settings')) return reply({ accounts: { admins: 1, active: 0, invited: 0, inactive: 0, suspended: 1, locked: 1, mfa_enabled: 1, must_change_password: 0 } });
      if (url.includes('/platform/admin-roles')) return reply([FULL, { id: 'r1', name: 'Forms team', description: null, permissions: ['forms.view'], admins: 1, system: false }]);
      return undefined;
    });
    page(<Routes><Route path="/" element={<PlatformProjectAdmins />} /></Routes>);

    const row = (await screen.findByText('Asha Rao')).closest('tr')!;
    expect(within(row).getByText('Forms team')).toBeInTheDocument();
    expect(within(row).getByText('Suspended')).toBeInTheDocument();
    expect(within(row).getByText('Locked')).toBeInTheDocument();
    expect(within(row).getByText('2FA enabled')).toBeInTheDocument();
    expect(within(row).getByText('Internship')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'SUSPENDED' } });
    await waitFor(() => expect(calls.some((c) => c.url.includes('/platform/project-admins?') && c.url.includes('status=SUSPENDED'))).toBe(true));

    /* The row's actions are in a menu: a suspended, locked account offers Activate and Unlock, not Suspend. */
    fireEvent.click(within(row).getByRole('button', { name: 'Actions: Asha Rao' }));
    const menu = await screen.findByRole('menu');
    const items = within(menu).getAllByRole('menuitem').map((i) => i.textContent);
    expect(items).toEqual(expect.arrayContaining(['Activate', 'Unlock', 'Reset two-factor authentication', 'Sign out of all devices', 'Delete account']));
    expect(items).not.toContain('Suspend');
  });

  const ACTIVE = {
    id: 'u2', name: 'Ravi Shah', email: 'ravi@example.test', status: 'ACTIVE', status_reason: null, must_change_password: false, last_login_at: null, created_at: '2026-12-01T00:00:00Z', password_changed_at: null,
    locked: false, locked_until: null, lock_reason: null, failed_logins: 0, mfa_enabled: false, mfa_enabled_at: null, admin_role_id: null, admin_role_name: null, active_sessions: 1,
    projects: [{ id: 'p1', name: 'Internship', code: 'PRJ-0001', status: 'ACTIVE', projectStatus: 'ACTIVE', admin: true }],
  };
  const openActions = async () => {
    const row = (await screen.findByText('Ravi Shah')).closest('tr')!;
    fireEvent.click(within(row).getByRole('button', { name: 'Actions: Ravi Shah' }));
    return screen.findByRole('menu');
  };

  it('opens Change admin role while the admin roles are still loading (Full access alone until then)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        /* The roles never arrive: the dialog must still render. */
        if (input.includes('/platform/admin-roles')) return new Promise<Response>(() => undefined);
        if (input.includes('/platform/project-admins')) return reply([ACTIVE]);
        return reply([]);
      }),
    );
    page(<Routes><Route path="/" element={<PlatformProjectAdmins />} /></Routes>);

    fireEvent.click(within(await openActions()).getByRole('menuitem', { name: 'Change admin role' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('option', { name: 'Full access (built in: every permission)' })).toBeInTheDocument();
  });

  it('after deactivating the only administrator of a project, says which project is left without one until closed', async () => {
    const calls = stub((url, method) => {
      if (url.includes('/platform/project-admins/u2/status') && method === 'POST') return reply({ ...ACTIVE, status: 'INACTIVE', withoutAdmin: ['Internship'] }, 200, 'Account deactivated');
      if (url.includes('/platform/project-admins')) return reply([ACTIVE]);
      if (url.includes('/platform/admin-roles')) return reply([FULL]);
      return undefined;
    });
    page(<Routes><Route path="/" element={<PlatformProjectAdmins />} /></Routes>);

    fireEvent.click(within(await openActions()).getByRole('menuitem', { name: 'Deactivate' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Deactivate' }));

    expect(await screen.findByText(/These projects have no active Project Administrator now/)).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByText('Internship')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({ status: 'INACTIVE' });
    /* The × and the Close button both close it. */
    const closers = within(screen.getByRole('dialog')).getAllByRole('button', { name: 'Close' });
    fireEvent.click(closers[closers.length - 1]!);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('two-factor sign-in', () => {
  it('asks for the authenticator code after the password and signs in only with the server\'s session', async () => {
    const calls = stub((url, method, body) => {
      if (url.endsWith('/manage/auth/login') && method === 'POST') return reply({ mfa: 'verify', ticket: 'ticket-12345678901234567890', expiresAt: '2026-12-16T06:00:00Z' });
      if (url.endsWith('/manage/auth/mfa/verify')) {
        const code = (body as { code: string }).code;
        if (code !== '654321') return new Response(JSON.stringify({ message: 'The code is not correct.', data: null, error: { code: 'VALIDATION_ERROR', details: [{ field: 'body.code', message: 'The code is not correct.' }] } }), { status: 422, headers: { 'Content-Type': 'application/json' } });
        return reply({ token: 'session-token', user: { id: 'u1', name: 'Asha', email: 'asha@example.test', mustChangePassword: false }, projects: [], activeProjectId: null });
      }
      return undefined;
    });
    render(
      <StaffProvider>
        <MemoryRouter future={FUTURE} initialEntries={['/manage/login']}>
          <Routes>
            <Route path="/manage/login" element={<LoginPage />} />
            <Route path="/manage/select-project" element={<p>Choose a project</p>} />
          </Routes>
        </MemoryRouter>
      </StaffProvider>,
    );
    fireEvent.change(await screen.findByLabelText(/^Email/), { target: { value: 'asha@example.test' } });
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'Secret12345' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('heading', { name: 'Two-factor authentication' })).toBeInTheDocument();
    expect(saved.get(keys.staff)).toBeNull();
    const input = screen.getByLabelText(/^Authentication code/);
    fireEvent.change(input, { target: { value: '12 34 56' } });
    expect((input as HTMLInputElement).value).toBe('123456');
    fireEvent.click(screen.getByRole('button', { name: 'Verify and sign in' }));
    expect(await screen.findByText('The code is not correct.')).toBeInTheDocument();
    expect(saved.get(keys.staff)).toBeNull();

    fireEvent.change(input, { target: { value: '654321' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify and sign in' }));
    expect(await screen.findByText('Choose a project')).toBeInTheDocument();
    expect(saved.get(keys.staff)).toBe('session-token');
    expect(calls.filter((c) => c.url.endsWith('/manage/auth/mfa/verify')).map((c) => c.body)).toEqual([
      { ticket: 'ticket-12345678901234567890', code: '123456' },
      { ticket: 'ticket-12345678901234567890', code: '654321' },
    ]);
  });
});
