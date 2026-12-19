import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { keys, saved } from '../src/api';

/* Pages about one form, for members who may not see the form builder: the forms they get by name, and why there are none. */
const user = { id: 'U2', name: 'Amit', email: 'amit@example.test', mustChangePassword: false };
const PERMISSIONS = ['dashboard.view', 'applications.view', 'applications.restore', 'progress.view', 'reports.view'];
const context = {
  user,
  project: { id: 'P1', code: 'INT27', name: 'Internship Program', slug: 'intern', description: null, timezone: 'Asia/Kolkata', settings: {}, default_form_id: null, expires_at: null, plan_name: null },
  membershipId: 'M2',
  roles: [{ id: 'R2', name: 'Reviewer' }],
  permissions: PERMISSIONS,
  isProjectAdmin: false,
  assignedOnly: false,
  plan: null,
};
const FORM = { id: 'F1', name: 'Internship 2027', slug: 'internship-2027', state: 'PUBLISHED', lifecycle: 'OPEN', published_no: 1, is_default: true };
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

let forms: () => Response;
beforeEach(() => {
  saved.set(keys.staff, 'token');
  vi.stubGlobal('fetch', async (url: string) => {
    const path = new URL(url, 'http://localhost').pathname.replace('/api/v1', '');
    if (path === '/manage/auth/me') return answer({ message: '', data: { user, projects: [{ id: 'P1', name: 'Internship Program', code: 'INT27' }], activeProjectId: 'P1' } });
    if (path === '/manage/context') return answer({ message: '', data: context });
    if (path === '/manage/forms') return forms();
    if (path === '/public/platform') return answer({ message: 'No' }, 404);
    /* What the pages show of the form itself is not looked at here. */
    return new Promise<Response>(() => undefined);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  saved.clear(keys.staff);
  window.localStorage.clear();
});

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <App />
    </MemoryRouter>,
  );
const PAGES = ['/manage', '/manage/applications', '/manage/trash', '/manage/progress', '/manage/reports', '/manage/dashboard-settings'];

describe('pages about one form', () => {
  it('offer the forms a reviewer gets by name only', async () => {
    forms = () => answer({ message: '', data: [FORM] });
    open('/manage');
    expect(await screen.findByRole('combobox', { name: 'Form' })).toHaveDisplayValue('Internship 2027');
    expect(screen.queryByText('No forms yet')).toBeNull();
  });

  it.each(PAGES)('%s says that the role shows no forms, not that there are none', async (path) => {
    forms = () => answer({ message: 'You do not have permission to perform this action', error: { code: 'FORBIDDEN' } }, 403);
    open(path);
    expect(await screen.findByText('Your role does not show any forms')).toBeInTheDocument();
    expect(screen.getByText(/“Applications: view”/)).toBeInTheDocument();
    expect(screen.queryByText('No forms yet')).toBeNull();
  });

  it('show an error of the list as an error, and an empty list as empty', async () => {
    forms = () => answer({ message: 'The server is busy', error: { code: 'INTERNAL' } }, 500);
    const failed = open('/manage/applications');
    expect(await screen.findByText('The server is busy')).toBeInTheDocument();
    expect(screen.queryByText('No forms yet')).toBeNull();
    failed.unmount();

    forms = () => answer({ message: '', data: [] });
    open('/manage/applications');
    expect(await screen.findByText('No forms yet')).toBeInTheDocument();
  });
});
