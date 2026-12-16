import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserOf, dayOf, personOf } from '../src/components/activity';
import { describeActivity, PlatformActivity, type ActivityRow } from '../src/super-admin/Activity';

const FUTURE = { v7_startTransition: true, v7_relativeSplatPath: true };
const PROJECT = '11111111-2222-4333-8444-555555555555';

const row = (over: Partial<ActivityRow>): ActivityRow => ({
  id: 1,
  project_id: null,
  project_name: null,
  actor_id: 'a1',
  actor_label: 'Platform Admin <admin@example.test> (platform)',
  action: 'platform.login',
  resource: 'platform_admin',
  resource_id: 'a1',
  details: null,
  ip: '10.0.0.1',
  user_agent: null,
  created_at: '2026-12-15T10:53:00.000Z',
  target_name: null,
  target_email: null,
  admin_name: null,
  admin_email: null,
  plan_before_name: null,
  ...over,
});

/* The sentence and notes of a record, as text. */
function words(r: ActivityRow) {
  const d = describeActivity(r);
  const { container } = render(<MemoryRouter future={FUTURE}><p>{d.text}</p>{d.notes.map((n, i) => <p key={i}>{n}</p>)}</MemoryRouter>);
  const text = [...container.querySelectorAll('p')].map((p) => p.textContent);
  return { tag: d.tag, tone: d.tone, text: text[0], notes: text.slice(1) };
}

afterEach(() => vi.unstubAllGlobals());

describe('platform activity in words', () => {
  it('says what happened, with names, never action codes or JSON', () => {
    expect(words(row({ action: 'project.admin_deactivated', resource: 'membership', project_id: PROJECT, project_name: 'Seminar on AWS', target_name: 'Asha Rao', target_email: 'asha@example.test', details: { userId: 'u1' } }))).toEqual({
      tag: 'Project admin',
      tone: 'red',
      text: 'Deactivated the administrator Asha Rao (asha@example.test) in Seminar on AWS',
      notes: [],
    });
    const created = words(row({ action: 'project.created', project_id: PROJECT, project_name: 'Sarthee', admin_name: 'Owner', admin_email: 'owner@example.test', details: { code: 'SAR112', plan: null, slug: 'sarthee', adminMode: 'password', adminUserId: 'u2', existingUser: false } }));
    expect(created.text).toBe('Created the project Sarthee');
    expect(created.notes).toEqual(['Code SAR112 · Public path /sarthee · Plan: none', 'Administrator: Owner (owner@example.test), a new account with a temporary password']);
    expect(words(row({ action: 'platform.settings_changed', details: { fields: ['name', 'primaryColor', 'loginNote'] } })).notes).toEqual(['Changed: Platform name, Main colour, Note on the sign-in pages']);
    expect(words(row({ action: 'platform.settings_changed', details: { fields: [] } })).notes).toEqual(['Saved without changes']);
    expect(words(row({ action: 'project.plan_changed', project_id: PROJECT, project_name: 'Sarthee', plan_before_name: 'Basic', details: { changed: ['planId', 'name'], planBefore: 'p0', plan: 'Gold' } })).notes).toEqual(['Plan: Basic → Gold', 'Also changed: Name']);
    expect(words(row({ action: 'plan.deleted', resource: 'subscription_plan', details: { name: 'Old' } })).text).toBe('Deleted the plan Old');
    expect(words(row({ action: 'project.deleted', details: { name: 'Gone', code: 'G1' } }))).toMatchObject({ text: 'Deleted the project Gone', notes: ['Code G1'] });
  });

  it('tells a failed sign-in apart by its account and reason', () => {
    expect(words(row({ action: 'platform.login_failed', actor_label: null, target_name: 'Platform Admin', target_email: 'admin@example.test', details: { reason: 'WRONG_PASSWORD' } }))).toEqual({
      tag: 'Failed sign-in',
      tone: 'red',
      text: 'Failed sign-in to the account of Platform Admin (admin@example.test)',
      notes: ['Wrong password'],
    });
    expect(words(row({ action: 'platform.login_failed', actor_label: null, resource_id: null, details: { reason: 'UNKNOWN_ACCOUNT' } })).text).toBe('Failed sign-in with an e-mail address that has no account');
  });

  it('words an action it does not know from its name and details', () => {
    expect(words(row({ action: 'project.something_new', project_id: PROJECT, project_name: 'Sarthee', details: { fieldNames: ['a', 'b'], count: 2 } }))).toEqual({
      tag: 'Project',
      tone: undefined,
      text: 'Project something new in Sarthee',
      notes: ['Field names: a, b', 'Count: 2'],
    });
  });

  it('reads the person, the browser and the day', () => {
    expect(personOf('Platform Admin <admin@example.test> (platform)')).toEqual({ name: 'Platform Admin', email: 'admin@example.test' });
    expect(personOf(null)).toBeNull();
    expect(browserOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36')).toBe('Chrome on Windows');
    expect(browserOf('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36')).toBe('Chrome on Android');
    expect(browserOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1')).toBe('Safari on iOS');
    expect(browserOf(null)).toBeNull();
    const now = new Date(2026, 11, 15, 18, 0);
    expect(dayOf(new Date(2026, 11, 15, 9, 0).toISOString(), now)).toMatch(/^Today · /);
    expect(dayOf(new Date(2026, 11, 14, 23, 0).toISOString(), now)).toMatch(/^Yesterday · /);
    expect(dayOf(new Date(2026, 11, 10, 9, 0).toISOString(), now)).not.toMatch(/Today|Yesterday/);
  });
});

describe('platform activity page', () => {
  function stubServer(activity: ActivityRow[]) {
    const urls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
      urls.push(input);
      const data = input.includes('/platform/admins') ? [{ id: '99999999-2222-4333-8444-555555555555', name: 'Second Admin', email: 'two@example.test', status: 'INACTIVE' }] : activity;
      return new Response(JSON.stringify({ message: 'OK', data, meta: { page: 1, limit: 50, total: activity.length, totalPages: 1 } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }));
    const audits = () => urls.filter((u) => u.includes('/platform/audit')).map((u) => new URL(u, 'http://x').searchParams);
    return { audits, last: () => audits()[audits().length - 1]! };
  }
  const Address = () => <output data-testid="address">{useLocation().search}</output>;
  const renderAt = (search: string) =>
    render(
      <MemoryRouter initialEntries={[`/super-admin/activity${search}`]} future={FUTURE}>
        <Routes><Route path="/super-admin/activity" element={<><PlatformActivity /><Address /></>} /></Routes>
      </MemoryRouter>,
    );

  it('lists the records by day, as sentences', async () => {
    stubServer([
      row({ id: 2, action: 'platform.login', user_agent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36', created_at: '2026-12-15T10:53:00.000Z' }),
      row({ id: 1, action: 'plan.created', resource: 'subscription_plan', target_name: 'Gold', created_at: '2026-12-10T08:00:00.000Z' }),
    ]);
    renderAt('');
    expect(await screen.findByText('Signed in')).toBeInTheDocument();
    expect(screen.getByText('10.0.0.1 · Chrome on Windows')).toBeInTheDocument();
    const groups = screen.getAllByRole('columnheader').filter((h) => h.getAttribute('scope') === 'colgroup');
    expect(groups).toHaveLength(2);
    const planRow = screen.getByText('Gold').closest('tr')!;
    expect(within(planRow).getByText('Plan')).toBeInTheDocument();
    expect(planRow).toHaveTextContent('Created the plan Gold');
    expect(document.body).not.toHaveTextContent('plan.created');
  });

  it('sends the filters, keeps them in the address and clears them', async () => {
    const server = stubServer([]);
    renderAt('?kind=failed&from=2026-12-01&to=2026-12-15&kind2=x');
    expect(await screen.findByText('No activity matches these filters')).toBeInTheDocument();
    const q = server.last();
    expect(q.get('kind')).toBe('failed');
    expect(new Date(q.get('from')!).getTime()).toBe(new Date(2026, 11, 1).getTime());
    /* "To" includes its whole day. */
    expect(new Date(q.get('to')!).getTime()).toBe(new Date(2026, 11, 16).getTime());

    await waitFor(() => expect(screen.getByLabelText('Super Admin')).toHaveTextContent('Second Admin (deactivated)'));
    fireEvent.change(screen.getByLabelText('Super Admin'), { target: { value: '99999999-2222-4333-8444-555555555555' } });
    await waitFor(() => expect(server.last().get('adminId')).toBe('99999999-2222-4333-8444-555555555555'));

    fireEvent.click(screen.getAllByRole('button', { name: 'Clear filters' })[0]!);
    await waitFor(() => expect(screen.getByTestId('address').textContent).toBe(''));
    expect([server.last().get('kind'), server.last().get('from'), server.last().get('adminId')]).toEqual([null, null, null]);
    expect(await screen.findByText('No activity yet')).toBeInTheDocument();
  });

  it('ignores values it does not know', async () => {
    const server = stubServer([]);
    renderAt('?kind=everything&adminId=me&from=yesterday');
    await screen.findByText('No activity yet');
    expect([server.last().get('kind'), server.last().get('adminId'), server.last().get('from')]).toEqual([null, null, null]);
  });
});
