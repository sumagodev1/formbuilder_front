import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlatformProjects } from '../src/super-admin/SuperAdmin';
import { ProjectStatusBadge } from '../src/super-admin/Plans';

const PLAN_ID = '11111111-2222-4333-8444-555555555555';

/* Answers the two requests the projects list makes; every request's address is kept. */
function stubServer() {
  const urls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: string) => {
    urls.push(input);
    const data = input.includes('/platform/plans')
      ? [{ id: PLAN_ID, name: 'Gold', status: 'ACTIVE' }, { id: '99999999-2222-4333-8444-555555555555', name: 'Old', status: 'CANCELLED' }]
      : [];
    return new Response(JSON.stringify({ message: 'OK', data, meta: { page: 1, limit: 25, total: 0, totalPages: 0 } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }));
  const projectQueries = () => urls.filter((u) => u.includes('/platform/projects')).map((u) => new URL(u, 'http://x').searchParams);
  return { projectQueries, last: () => projectQueries()[projectQueries().length - 1]! };
}

function Address() {
  return <output data-testid="address">{useLocation().search}</output>;
}

const renderAt = (search: string) =>
  render(
    <MemoryRouter initialEntries={[`/super-admin/projects${search}`]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes><Route path="/super-admin/projects" element={<><PlatformProjects /><Address /></>} /></Routes>
    </MemoryRouter>,
  );

afterEach(() => vi.unstubAllGlobals());

describe('project status badge', () => {
  it('shows an active project past its expiry as expired, and a status set by hand as it is', () => {
    const { rerender } = render(<ProjectStatusBadge status="ACTIVE" expired />);
    expect(screen.getByText('Expired')).toBeInTheDocument();
    rerender(<ProjectStatusBadge status="INACTIVE" expired />);
    expect(screen.getByText('Inactive')).toBeInTheDocument();
    rerender(<ProjectStatusBadge status="ARCHIVED" expired />);
    expect(screen.getByText('Archived')).toBeInTheDocument();
    rerender(<ProjectStatusBadge status="ACTIVE" />);
    expect(screen.getByText('Active')).toBeInTheDocument();
  });
});

describe('projects list filters', () => {
  it('offers expired and the plans, and sends the filters in the address', async () => {
    const server = stubServer();
    renderAt('?status=EXPIRED&planId=none&scope=inactive');
    await waitFor(() => expect(server.projectQueries().length).toBeGreaterThan(0));
    const q = server.last();
    expect([q.get('status'), q.get('planId'), q.get('scope')]).toEqual(['EXPIRED', 'none', 'inactive']);

    const status = screen.getByLabelText('Status') as HTMLSelectElement;
    expect(status.value).toBe('EXPIRED');
    expect([...status.options].map((o) => o.text)).toEqual(['Any status', 'Active', 'Expired', 'Inactive', 'Archived']);
    const plan = screen.getByLabelText('Plan') as HTMLSelectElement;
    await waitFor(() => expect([...plan.options].map((o) => o.text)).toEqual(['Any plan', 'No plan', 'Gold', 'Old (cancelled)']));
    expect(plan.value).toBe('none');
    expect(await screen.findByText('No projects match these filters')).toBeInTheDocument();
  });

  it('changes a filter in the address, back to the first page, and clears them all', async () => {
    const server = stubServer();
    renderAt('?status=ACTIVE&page=3');
    await screen.findByText('No projects match these filters');
    await waitFor(() => expect(screen.getByLabelText('Plan')).toHaveTextContent('Gold'));
    fireEvent.change(screen.getByLabelText('Plan'), { target: { value: PLAN_ID } });
    await waitFor(() => expect(server.last().get('planId')).toBe(PLAN_ID));
    const address = new URLSearchParams(screen.getByTestId('address').textContent!);
    expect([address.get('status'), address.get('planId'), address.get('page')]).toEqual(['ACTIVE', PLAN_ID, null]);

    fireEvent.click(screen.getAllByRole('button', { name: 'Clear filters' })[0]!);
    await waitFor(() => expect(screen.getByTestId('address').textContent).toBe(''));
    const q = server.last();
    expect([q.get('status'), q.get('planId'), q.get('scope')]).toEqual([null, null, null]);
    expect(await screen.findByText('No projects')).toBeInTheDocument();
  });

  it('ignores values it does not know instead of sending them', async () => {
    const server = stubServer();
    renderAt('?status=EXPIRING&planId=nope&scope=constructor&page=-2');
    await waitFor(() => expect(server.projectQueries().length).toBeGreaterThan(0));
    const q = server.last();
    expect([q.get('status'), q.get('planId'), q.get('scope'), q.get('page')]).toEqual([null, null, null, '1']);
  });
});
