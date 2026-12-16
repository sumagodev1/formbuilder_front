import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { keys, saved } from '../src/api';
import type { ProjectContext } from '../src/manage/session';

/*
 * The project's subscription plan is never shown in the workspace: no plan page, no expiry banner, no "not in your plan".
 * A page the plan leaves out sends the member to the first page they may use, without a loop.
 */
const user = { id: 'U1', name: 'Asha Rao', email: 'asha@example.test', mustChangePassword: false };
const contextWith = (permissions: string[], features: Record<string, boolean>): ProjectContext => ({
  user,
  project: { id: 'P1', code: 'P1', name: 'Test project', slug: 'test', description: null, timezone: 'Asia/Kolkata', settings: {}, default_form_id: null, expires_at: new Date(Date.now() + 5 * 86_400_000).toISOString(), plan_name: 'Basic' },
  membershipId: 'M1',
  roles: [],
  permissions,
  isProjectAdmin: false,
  assignedOnly: false,
  plan: { id: 'PL1', name: 'Basic', features },
});

let context: ProjectContext;
const reply = (data: unknown, status = 200) => new Response(JSON.stringify(status < 400 ? { data, message: '' } : { message: 'No' }), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  saved.set(keys.staff, 'token');
  vi.stubGlobal('fetch', async (url: string) => {
    const path = new URL(url, 'http://localhost').pathname.replace('/api/v1', '');
    if (path === '/manage/auth/me') return reply({ user, projects: [{ id: 'P1', name: 'Test project', code: 'P1' }], activeProjectId: 'P1' });
    if (path === '/manage/context') return reply(context);
    if (path === '/public/platform') return reply(null, 404);
    return reply([]);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  saved.clear(keys.staff);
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

describe('the subscription plan is hidden from the project', () => {
  it('a page the plan leaves out opens the workspace home instead, with no word of the plan', async () => {
    context = contextWith(['dashboard.view', 'forms.view', 'branding.view', 'settings.view'], { website: false });
    open('/manage/website');
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/manage'));
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/not in your plan|subscription|expires on/i);
    expect(screen.queryByRole('link', { name: 'Website' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Subscription' })).toBeNull();
  });

  it('the old subscription page leads to the workspace home', async () => {
    context = contextWith(['dashboard.view', 'settings.view'], {});
    open('/manage/subscription');
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/manage'));
    expect(document.body.textContent).not.toMatch(/subscription/i);
  });

  it('when the plan leaves the member nothing to open, that is said once, without a loop', async () => {
    /* The role allows the dashboard and form progress; the plan includes neither. */
    context = contextWith(['dashboard.view', 'progress.view'], { dashboard: false, progress: false });
    open('/manage/progress');
    expect(await screen.findByRole('heading', { name: 'Not available' })).toBeInTheDocument();
    expect(screen.getByTestId('where').textContent).toBe('/manage');
    expect(document.body.textContent).not.toMatch(/plan|subscription/i);
  });
});
