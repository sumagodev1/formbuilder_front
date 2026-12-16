import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActivityPage, describeProjectActivity, type ProjectActivityRow } from '../src/manage/Activity';

/* The signed-in team member: may view forms but not applications. */
vi.mock('../src/manage/session', () => ({ useStaff: () => ({ user: { id: 'me-1' }, can: (p: string) => p !== 'applications.view' }) }));

const FUTURE = { v7_startTransition: true, v7_relativeSplatPath: true };
const FORM = '11111111-2222-4333-8444-555555555555';
const APP = '22222222-2222-4333-8444-555555555555';
const MEMBER = '33333333-2222-4333-8444-555555555555';
const ROLE_A = '44444444-2222-4333-8444-555555555555';
const ROLE_B = '55555555-2222-4333-8444-555555555555';
const PERSON = '66666666-2222-4333-8444-555555555555';

const row = (over: Partial<ProjectActivityRow>): ProjectActivityRow => ({
  id: 1,
  actor_kind: 'STAFF',
  actor_id: 'me-1',
  actor_label: 'Asha Rao <asha@example.test>',
  action: 'staff.login',
  resource: 'user',
  resource_id: 'me-1',
  details: null,
  ip: '10.0.0.2',
  user_agent: null,
  created_at: '2026-12-15T10:53:00.000Z',
  refs: {},
  field_labels: {},
  ...over,
});

const ctx = { can: (p: string) => p !== 'applications.view' };
function words(r: ProjectActivityRow) {
  const d = describeProjectActivity(r, ctx);
  const { container } = render(<MemoryRouter future={FUTURE}><p>{d.text}</p>{d.notes.map((n, i) => <p key={i}>{n}</p>)}</MemoryRouter>);
  const ps = [...container.querySelectorAll('p')];
  return { tag: d.tag, tone: d.tone, text: ps[0]!.textContent, notes: ps.slice(1).map((p) => p.textContent), links: [...ps[0]!.querySelectorAll('a')].map((a) => a.getAttribute('href')) };
}

afterEach(() => vi.unstubAllGlobals());

describe('project activity in words', () => {
  it('names what a record is about, linking only what the viewer may open', () => {
    const app = { [APP]: { kind: 'application' as const, name: 'APP-0012', form: FORM, formName: 'Admissions 2027' } };
    expect(words(row({ action: 'application.status_changed', resource: 'application', resource_id: APP, details: { from: 'Pending', to: 'Shortlisted' }, refs: app }))).toEqual({
      tag: 'Review',
      tone: 'indigo',
      text: 'Changed the review status of application APP-0012 (Admissions 2027)',
      notes: ['Review status: Pending → Shortlisted'],
      links: [],
    });
    const settings = words(row({ action: 'form.settings_changed', resource: 'form', resource_id: FORM, details: { changed: ['name', 'closesLocal', 'allowMultiple'], closesAt: '2027-01-10T12:30:00.000Z' }, refs: { [FORM]: { kind: 'form', name: 'Admissions 2027' } } }));
    expect(settings.text).toBe('Changed the settings of Admissions 2027');
    expect(settings.links).toEqual([`/manage/forms/${FORM}`]);
    expect(settings.notes[0]).toBe('Changed: Name, Closing time, Several applications per person');
    expect(settings.notes[1]).toMatch(/^Closes: /);
  });

  it('words team changes with names and roles', () => {
    const refs = {
      [MEMBER]: { kind: 'member' as const, name: 'Ravi Kumar', email: 'ravi@example.test' },
      [ROLE_A]: { kind: 'role' as const, name: 'Reviewer' },
      [ROLE_B]: { kind: 'role' as const, name: 'Data entry' },
    };
    expect(words(row({ action: 'member.roles_changed', resource: 'membership', resource_id: MEMBER, details: { userId: PERSON, before: [ROLE_A], after: [ROLE_A, ROLE_B] }, refs }))).toMatchObject({
      text: 'Changed the roles of Ravi Kumar (ravi@example.test)',
      notes: ['Roles: Reviewer → Reviewer, Data entry'],
    });
    expect(words(row({ action: 'member.removed', resource: 'membership', resource_id: MEMBER, details: { userId: PERSON, email: 'gone@example.test' } })).text).toBe('Removed gone@example.test from the project');
    expect(words(row({ action: 'role.updated', resource: 'role', resource_id: ROLE_A, details: { name: 'Reviewer', added: ['applications.export'], removed: ['forms.edit'], recordScope: 'ASSIGNED' }, refs })).notes).toEqual([
      'Allowed: Applications: export',
      'No longer allowed: Forms: edit',
      'Sees only the applications assigned to its members',
    ]);
  });

  it('words form state changes, applicant actions and unknown actions without ids or JSON', () => {
    expect(words(row({ action: 'form.pause', resource: 'form', resource_id: FORM, details: { from: 'PUBLISHED', to: 'PAUSED' }, refs: { [FORM]: { kind: 'form', name: 'Admissions 2027' } } }))).toMatchObject({
      tag: 'Form',
      text: 'Paused Admissions 2027',
      notes: ['Status: published → paused'],
    });
    expect(words(row({ actor_kind: 'CANDIDATE', actor_label: null, action: 'application.submitted', resource: 'application', resource_id: APP, details: { formId: FORM, number: 'APP-0013', version: 2 }, refs: { [FORM]: { kind: 'form', name: 'Admissions 2027' } } })).text).toBe(
      'Submitted application APP-0013 on Admissions 2027',
    );
    expect(words(row({ action: 'application.edited', resource: 'application', resource_id: APP, details: { fields: ['dob', 'city'] }, field_labels: { dob: 'Date of birth' } })).notes).toEqual(['Changed: Date of birth, City']);
    expect(words(row({ action: 'project.settings_changed', details: { changed: [] } })).notes).toEqual(['Saved without changes']);
    expect(words(row({ action: 'report.generated', details: { formId: FORM, rows: 12, fieldIds: ['x'] } }))).toMatchObject({ tag: 'Report', text: 'Report generated', notes: ['Rows: 12'] });
  });
});

describe('project activity page', () => {
  function stubServer(activity: ProjectActivityRow[]) {
    const urls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
      urls.push(input);
      const data = input.includes('/manage/audit/people') ? [{ id: PERSON, label: 'Ravi Kumar <ravi@example.test>' }] : activity;
      return new Response(JSON.stringify({ message: 'OK', data, meta: { page: 1, limit: 50, total: activity.length, totalPages: 1 } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }));
    const audits = () => urls.filter((u) => /\/manage\/audit(\?|$)/.test(u)).map((u) => new URL(u, 'http://x').searchParams);
    return { last: () => audits()[audits().length - 1]! };
  }
  const Address = () => <output data-testid="address">{useLocation().search}</output>;
  const renderAt = (search: string) =>
    render(
      <MemoryRouter initialEntries={[`/manage/activity${search}`]} future={FUTURE}>
        <Routes><Route path="/manage/activity" element={<><ActivityPage /><Address /></>} /></Routes>
      </MemoryRouter>,
    );

  it('shows who did it, never naming an applicant', async () => {
    stubServer([
      row({ id: 3, action: 'staff.login' }),
      row({ id: 2, actor_kind: 'CANDIDATE', actor_id: 'cand-1', actor_label: null, action: 'application.started', resource: 'application', resource_id: APP, details: { formId: FORM }, refs: { [FORM]: { kind: 'form', name: 'Admissions 2027' } } }),
      row({ id: 1, actor_kind: 'PLATFORM', actor_id: 'pa-1', actor_label: 'Platform Admin <admin@example.test> (platform)', action: 'project.subscription_renewed', resource: 'project', details: { from: null, to: '2027-06-01T00:00:00.000Z' } }),
    ]);
    renderAt('');
    expect(await screen.findByText('Signed in')).toBeInTheDocument();
    expect(screen.getByText('Signed in').closest('tr')).toHaveTextContent('Asha Rao (you)asha@example.test');
    const started = screen.getByText(/Started an application on/).closest('tr')!;
    expect(within(started).getByText('An applicant')).toBeInTheDocument();
    const renewed = screen.getByText('Renewed the subscription').closest('tr')!;
    expect(renewed).toHaveTextContent('Platform AdminSuper Admin');
    expect(renewed).not.toHaveTextContent('admin@example.test');
    expect(document.body).not.toHaveTextContent('application.started');
  });

  it('filters by kind, person or kind of person, and dates, in the address', async () => {
    const server = stubServer([]);
    renderAt('?kind=forms&who=CANDIDATE&from=2026-12-01');
    expect(await screen.findByText('No activity matches these filters')).toBeInTheDocument();
    expect([server.last().get('kind'), server.last().get('actorKind'), server.last().get('actorId')]).toEqual(['forms', 'CANDIDATE', null]);
    expect(new Date(server.last().get('from')!).getTime()).toBe(new Date(2026, 11, 1).getTime());

    await waitFor(() => expect(screen.getByLabelText('Who')).toHaveTextContent('Ravi Kumar'));
    fireEvent.change(screen.getByLabelText('Who'), { target: { value: PERSON } });
    await waitFor(() => expect(server.last().get('actorId')).toBe(PERSON));
    expect(server.last().get('actorKind')).toBeNull();

    fireEvent.click(screen.getAllByRole('button', { name: 'Clear filters' })[0]!);
    await waitFor(() => expect(screen.getByTestId('address').textContent).toBe(''));
    expect(await screen.findByText('No activity yet')).toBeInTheDocument();
  });
});
