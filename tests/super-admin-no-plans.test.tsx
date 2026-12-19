import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { keys, saved } from '../src/api';

/*
 * Subscriptions switched off on the server (/platform/auth/me says so): the Super Admin console shows no plans, expiry
 * or limits anywhere, and sends none when it saves a project.
 */
const PROJECT_ID = '11111111-2222-4333-8444-555555555555';
const project = {
  id: PROJECT_ID, code: 'PRJ-0001', name: 'Keshav', slug: 'keshav', status: 'ACTIVE', expired: false, expires_at: '2026-01-01T00:00:00Z',
  plan_id: 'PL1', plan_name: 'Gold', plan_status: 'ACTIVE', stats: { forms: 2, published_forms: 1, members: 3, submitted: 5, drafts: 1 },
};
const detail = {
  ...project, description: null, timezone: 'Asia/Kolkata', expires_local: '2026-01-01T05:30', max_submissions: 10, max_users: 2, max_storage_mb: null, max_forms: 1,
  storage_bytes: 0, created_at: '2025-01-01T00:00:00Z', stats: { ...project.stats, candidates: 4 }, admins: [], aliases: [{ slug: 'keshav', is_primary: true }],
  subscription: { plan: { id: 'PL1', name: 'Gold', features: {} }, startedAt: null, expiresAt: '2026-01-01T00:00:00Z', expired: false, daysLeft: null, limits: [], reminders: [] },
};

let subscriptions: boolean;
let requests: { method: string; path: string; body: Record<string, unknown> | null }[];
const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(status < 400 ? { data, message: 'OK', meta: { page: 1, limit: 25, total: 1, totalPages: 1 } } : { message: 'No' }), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  subscriptions = false;
  requests = [];
  saved.set(keys.platform, 'token');
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const path = new URL(url, 'http://localhost').pathname.replace('/api/v1', '');
    const method = init.method ?? 'GET';
    requests.push({ method, path, body: typeof init.body === 'string' ? JSON.parse(init.body) : null });
    if (path === '/platform/auth/me') return reply({ id: 'A1', name: 'Root', email: 'root@example.test', subscriptions });
    if (path === '/public/platform') return reply(null, 404);
    if (path === '/platform/dashboard')
      return reply({ totals: { projects: 3, active_projects: 2, inactive_projects: 1, published_forms: 4, submissions: 9, submissions_7d: 2, drafts: 1, staff_users: 5, plans: 2, expiring_30d: 1 }, topProjects: [project] });
    if (path === '/platform/projects' && method === 'POST') return reply({ id: PROJECT_ID, code: 'PRJ-0002', slug: 'new-one', admin: { existingUser: false, inviteUrl: null } }, 201);
    if (path === '/platform/projects') return reply([project]);
    if (path === `/platform/projects/${PROJECT_ID}`) return reply(detail);
    return reply([]);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  saved.clear(keys.platform);
});

function Where() {
  return <output data-testid="where">{useLocation().pathname}</output>;
}
const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <App />
      <Where />
    </MemoryRouter>,
  );
const PLAN_WORDS = /\bplans?\b|subscription|expir/i;
const page = () => document.querySelector('.sa-content')!.textContent ?? '';

describe('Super Admin without subscriptions', () => {
  it('dashboard: no plan menu or card, and inactive projects instead of "inactive / expired"', async () => {
    open('/super-admin');
    expect(await screen.findByRole('link', { name: '1 inactive' })).toHaveAttribute('href', '/super-admin/projects?scope=inactive');
    expect(screen.getByRole('img', { name: '3 projects: 2 active, 1 inactive' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Subscription plans' })).toBeNull();
    expect(screen.queryByText('Active plans')).toBeNull();
    expect(page()).not.toMatch(PLAN_WORDS);
    /* Not in the tooltips either. */
    expect([...document.querySelectorAll('.sa-content [title]')].map((x) => x.getAttribute('title')).join(' ')).not.toMatch(PLAN_WORDS);
  });

  it('the search of the console does not offer the plans', async () => {
    open('/super-admin');
    await screen.findByRole('link', { name: '1 inactive' });
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const input = await screen.findByRole('combobox', { name: 'Search projects and pages' });
    fireEvent.change(input, { target: { value: 'pl' } });
    expect(await screen.findByRole('option', { name: /Platform settings/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Subscription plans/ })).toBeNull();
  });

  it('the plan pages open the dashboard instead', async () => {
    open('/super-admin/plans');
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/super-admin'));
    open('/super-admin/plans/PL1');
    await waitFor(() => expect(screen.getAllByTestId('where').slice(-1)[0]!.textContent).toBe('/super-admin'));
  });

  it('projects list: no expired status, plan filter or plan column; the plans are not even fetched', async () => {
    open('/super-admin/projects?planId=none&status=EXPIRED');
    expect(await screen.findByText('Keshav')).toBeInTheDocument();
    const status = screen.getByLabelText('Status') as HTMLSelectElement;
    expect([...status.options].map((o) => o.text)).toEqual(['Any status', 'Active', 'Inactive', 'Archived']);
    expect(screen.queryByLabelText('Plan')).toBeNull();
    expect(screen.queryByText('Plan / expiry')).toBeNull();
    const query = requests.filter((r) => r.path === '/platform/projects').slice(-1)[0]!;
    expect(query).toBeTruthy();
    expect(requests.some((r) => r.path === '/platform/plans')).toBe(false);
    expect(page()).not.toMatch(PLAN_WORDS);
  });

  it('a project: no plan, expiry or subscription card; editing it sends no plan or limits', async () => {
    open(`/super-admin/projects/${PROJECT_ID}`);
    expect(await screen.findByText('Project administrators')).toBeInTheDocument();
    expect(page()).not.toMatch(PLAN_WORDS);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).not.toMatch(PLAN_WORDS);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(requests.some((r) => r.method === 'PATCH')).toBe(true));
    expect(Object.keys(requests.find((r) => r.method === 'PATCH')!.body!).sort()).toEqual(['description', 'name', 'slug']);
  });

  it('a new project: no subscription section, and none sent', async () => {
    open('/super-admin/projects/new');
    expect(await screen.findByText('First administrator')).toBeInTheDocument();
    expect(page()).not.toMatch(PLAN_WORDS);
    fireEvent.change(screen.getByLabelText(/Project name/), { target: { value: 'New one' } });
    fireEvent.change(screen.getAllByLabelText(/^Name/)[0]!, { target: { value: 'Asha Rao' } });
    fireEvent.change(screen.getByLabelText(/^E-mail/, { selector: 'input[type="email"]' }), { target: { value: 'asha@example.test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create project' }));
    expect(await screen.findByText('Project created')).toBeInTheDocument();
    const body = requests.find((r) => r.method === 'POST' && r.path === '/platform/projects')!.body!;
    for (const key of ['planId', 'maxForms', 'maxSubmissions', 'maxUsers', 'maxStorageMb', 'expiresLocal']) expect(body).not.toHaveProperty(key);
  });

  it('switched on, the plans are back', async () => {
    subscriptions = true;
    open('/super-admin');
    expect(await screen.findByRole('link', { name: 'Active plans' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '1 expiring within 30 days' })).toHaveAttribute('href', '/super-admin/projects?scope=expiring');
    expect(screen.getByRole('link', { name: '1 inactive / expired' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Subscription plans' })).toBeInTheDocument();
  });
});
