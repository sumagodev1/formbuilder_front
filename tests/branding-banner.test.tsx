import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { keys, saved } from '../src/api';
import type { ProjectContext } from '../src/manage/session';

/*
 * A banner is drawn only by the "Banner picture" header. A banner kept with another header says so, with a way to show
 * it; uploading one switches the default header to it.
 */
const user = { id: 'U1', name: 'Asha Rao', email: 'asha@example.test', mustChangePassword: false };
const context: ProjectContext = {
  user,
  project: { id: 'P1', code: 'P1', name: 'Test project', slug: 'test', description: null, timezone: 'Asia/Kolkata', settings: {}, default_form_id: null, expires_at: null, plan_name: 'Basic' },
  membershipId: 'M1',
  roles: [],
  permissions: ['dashboard.view', 'branding.view', 'branding.edit'],
  isProjectAdmin: true,
  assignedOnly: false,
  plan: { id: 'PL1', name: 'Basic', features: {} },
};
let branding: Record<string, string> = {};
const reply = (data: unknown, status = 200) => new Response(JSON.stringify({ data, message: '' }), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  saved.set(keys.staff, 'token');
  /* The live preview measures itself. */
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const path = new URL(url, 'http://localhost').pathname.replace('/api/v1', '');
    if (path === '/manage/auth/me') return reply({ user, projects: [{ id: 'P1', name: 'Test project', code: 'P1' }], activeProjectId: 'P1' });
    if (path === '/manage/context') return reply(context);
    if (path === '/manage/settings')
      return reply({ id: 'P1', code: 'P1', name: 'Test project', slug: 'test', description: null, timezone: 'Asia/Kolkata', default_form_id: null, settings: { branding } });
    if (path === '/manage/branding/assets' && init?.method === 'POST') return reply({ id: 'NEWBANNER' });
    if (path === '/public/platform') return reply(null, 404);
    return reply([]);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  saved.clear(keys.staff);
});

const open = () =>
  render(
    <MemoryRouter initialEntries={['/manage/branding']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <App />
    </MemoryRouter>,
  );
const headerSelect = () => screen.getByLabelText('Header') as HTMLSelectElement;
const note = () => screen.queryByRole('note');

describe('the banner of the form branding', () => {
  it('a banner kept with the default header says it is not shown, and one click shows it', async () => {
    branding = { bannerAssetId: 'BANNER1' };
    open();
    expect((await screen.findByRole('note')).textContent).toMatch(/^Not shown: the banner appears only when Header \(below\) is “Banner picture”/);
    fireEvent.click(screen.getByRole('button', { name: 'Show it in the header' }));
    expect(note()).toBeNull();
    expect(headerSelect().value).toBe('image');
  });

  it('uploading a banner switches the default header to the banner picture', async () => {
    branding = {};
    open();
    await screen.findByRole('heading', { name: 'Form branding' });
    expect(headerSelect().value).not.toBe('image');
    const inputs = document.querySelectorAll<HTMLInputElement>('input[type="file"]');
    fireEvent.change(inputs[2]!, { target: { files: [new File(['x'], 'banner.png', { type: 'image/png' })] } });
    expect(await screen.findByText(/Banner uploaded and shown in the header/)).toBeInTheDocument();
    expect(headerSelect().value).toBe('image');
    expect(note()).toBeNull();
  });

  it('a header chosen on purpose is kept; the note explains why the banner is not shown', async () => {
    branding = { headerStyle: 'solid' };
    open();
    await screen.findByRole('heading', { name: 'Form branding' });
    const inputs = document.querySelectorAll<HTMLInputElement>('input[type="file"]');
    fireEvent.change(inputs[2]!, { target: { files: [new File(['x'], 'banner.png', { type: 'image/png' })] } });
    expect((await screen.findByRole('note')).textContent).toMatch(/^Not shown/);
    expect(headerSelect().value).toBe('solid');
  });
});
