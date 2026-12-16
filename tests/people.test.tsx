import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keys, saved } from '../src/api';
import { ToastProvider } from '../src/components/ui';
import { PlatformPeople } from '../src/super-admin/People';
import { PlatformPeopleSettings } from '../src/super-admin/PeopleSettings';
import { PlatformPerson } from '../src/super-admin/PersonProfile';

/* People (Super Admin): the list asks the server for every filter, view and export; the profile and settings act through it. */
const FUTURE = { v7_startTransition: true, v7_relativeSplatPath: true };
const META = { page: 1, limit: 25, total: 1, totalPages: 1 };
const LIST_META = { ...META, counts: { people: 1, applications: 2, projects: 2 }, totals: { people: 3, applications: 4, projects: 2, duplicates: 2 }, pending: 0 };
const reply = (data: unknown, status = 200, message = 'OK', meta: unknown = META) =>
  new Response(JSON.stringify({ message, data, meta }), { status, headers: { 'Content-Type': 'application/json' } });
type Call = { url: string; method: string; body: Record<string, unknown> };
function stub(route: (url: string, method: string, body: Record<string, unknown>) => Response | undefined) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const body = init?.body ? (JSON.parse(init.body as string) as Record<string, unknown>) : {};
      calls.push({ url: input, method, body });
      return route(input, method, body) ?? reply([]);
    }),
  );
  return calls;
}
const page = (ui: React.ReactNode, path = '/') => render(<ToastProvider><MemoryRouter future={FUTURE} initialEntries={[path]}>{ui}</MemoryRouter></ToastProvider>);

const OPERATORS = {
  text: ['contains', 'notContains', 'equals', 'startsWith', 'empty', 'notEmpty', 'anyOf'],
  number: ['eq', 'gt', 'lt', 'between', 'empty', 'notEmpty'],
  date: ['on', 'before', 'after', 'between', 'empty', 'notEmpty'],
  choice: ['is', 'isNot', 'anyOf', 'empty', 'notEmpty'],
  boolean: ['yes', 'no'],
};
const field = (id: string, label: string, type: string, extra: Record<string, unknown> = {}) => ({ id, label, type, filter: true, quick: false, column: false, core: null, auto: false, sensitive: false, ...extra });
const INFO = {
  fields: [
    field('name', 'Full name', 'text', { column: true, core: 'name' }),
    field('mobile', 'Mobile number', 'text', { column: true, core: 'mobile' }),
    field('email', 'Email address', 'text', { column: true, core: 'email' }),
    field('city', 'City', 'text', { column: true, quick: true, core: 'city' }),
    field('state', 'State', 'text', { column: true, core: 'state' }),
    field('f_qualification', 'Qualification', 'choice', { auto: true }),
    field('f_age', 'Age', 'number', { auto: true }),
  ],
  system: [
    { id: '@project', label: 'Project', type: 'choice' },
    { id: '@status', label: 'Application status', type: 'choice' },
    { id: '@date', label: 'Application date', type: 'date' },
  ],
  operators: OPERATORS,
  projects: [
    { id: 'p1', name: 'Alpha Admissions', code: 'PRJ-0001', status: 'ACTIVE' },
    { id: 'p2', name: 'Beta Scholarships', code: 'PRJ-0002', status: 'ACTIVE' },
  ],
  pending: 0,
};
const ROW = {
  personId: 'pe1',
  code: 'P-000001',
  applicationId: 'a1',
  applicationNumber: 'PRJ-0001-000001',
  submittedAt: '2026-12-10T05:00:00Z',
  status: null,
  project: INFO.projects[0],
  form: { id: 'f1', name: 'Admissions 2026' },
  applications: 2,
  matched: 2,
  values: { name: 'Asha Patil', mobile: '9876543210', email: 'asha@example.test', city: 'Nashik', state: 'Maharashtra' },
};
const VIEW = {
  id: 'v1',
  name: 'Nashik applicants',
  description: null,
  state: { projects: ['p1'], quick: [{ field: '@status', op: 'is', value: 'Shortlisted' }], conditions: [{ field: 'city', op: 'equals', value: 'Nashik' }], match: 'all', sortBy: 'name', sortOrder: 'ASC' },
  createdBy: 'Root',
  updatedBy: 'Root',
  updatedAt: '2026-12-15T10:00:00Z',
};

function listServer(views: unknown[] = []) {
  return stub((url, method) => {
    if (url.includes('/platform/people/fields/city/values')) return reply([{ value: 'Nashik', label: 'Nashik', count: 2 }, { value: 'Pune', label: 'Pune', count: 1 }]);
    if (url.includes('/platform/people/fields/%40status/values')) return reply([{ value: 'New', label: 'New', count: 3 }, { value: 'Shortlisted', label: 'Shortlisted', count: 1 }]);
    if (url.includes('/values')) return reply([]);
    if (url.includes('/platform/people/fields')) return reply(INFO);
    if (url.includes('/platform/people/search')) return reply([ROW], 200, 'People retrieved', LIST_META);
    if (url.includes('/platform/people/views') && method === 'POST') return reply({ ...VIEW, id: 'v2', name: 'Graduates' }, 201, 'View saved');
    if (url.includes('/platform/people/views')) return reply(views);
    if (url.includes('/platform/people/export')) return new Response('Person ID\r\nP-000001\r\n', { status: 200, headers: { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="people-2026-12-16.csv"' } });
    return undefined;
  });
}
const searches = (calls: Call[]) => calls.filter((c) => c.url.includes('/platform/people/search'));
const lastSearch = (calls: Call[]) => searches(calls)[searches(calls).length - 1]!.body;

beforeEach(() => {
  saved.set(keys.platform, 'token');
  sessionStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  saved.clear(keys.platform);
});

describe('People list', () => {
  it('shows the people the server finds, with the columns of People settings, and filters on the server', async () => {
    const calls = listServer();
    page(<PlatformPeople />);
    expect(await screen.findByRole('link', { name: 'Asha Patil' })).toHaveAttribute('href', '/super-admin/people/pe1');
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent?.replace(/[▲▼]/g, '').trim());
    expect(headers).toEqual(['Person ID', 'Full name', 'Mobile number', 'Email address', 'City', 'State', 'Applied project', 'Application date', 'Application status', 'Actions']);
    expect(screen.getByText('2 applications in all')).toBeInTheDocument();
    expect(lastSearch(calls)).toMatchObject({ projects: [], quick: [], conditions: [], match: 'all', rows: 'people', page: 1, limit: 25, sortBy: '@date', sortOrder: 'DESC', columns: ['name', 'mobile', 'email', 'city', 'state'] });

    /* A quick filter from People settings, with the values the applicants gave. */
    fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Nashik' } });
    await waitFor(() => expect(lastSearch(calls).quick).toEqual([{ field: 'city', op: 'anyOf', value: ['Nashik'] }]));

    /* Several projects at once. */
    fireEvent.click(screen.getByRole('button', { name: /^Projects: All projects/ }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Projects' })).getByLabelText(/Beta Scholarships/));
    await waitFor(() => expect(lastSearch(calls).projects).toEqual(['p2']));

    /* A condition of the filter builder, by field type; an empty value is not sent. */
    fireEvent.click(screen.getByRole('button', { name: 'Advanced filters' }));
    const dialog = await screen.findByRole('dialog', { name: 'Advanced filters' });
    fireEvent.change(within(dialog).getByLabelText('Condition 1: field'), { target: { value: 'f_age' } });
    fireEvent.change(within(dialog).getByLabelText('Condition 1: condition'), { target: { value: 'gt' } });
    const before = searches(calls).length;
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply filters' }));
    expect(within(dialog).getByText('Enter a value')).toBeInTheDocument();
    expect(searches(calls).length).toBe(before);
    fireEvent.change(within(dialog).getByLabelText('Age value'), { target: { value: '21' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '+ Add condition' }));
    fireEvent.change(within(dialog).getByLabelText('Condition 2: field'), { target: { value: 'mobile' } });
    fireEvent.change(within(dialog).getByLabelText('Condition 2: condition'), { target: { value: 'notEmpty' } });
    fireEvent.change(within(dialog).getByLabelText('Match'), { target: { value: 'any' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply filters' }));
    await waitFor(() =>
      expect(lastSearch(calls)).toMatchObject({ match: 'any', conditions: [{ field: 'f_age', op: 'gt', value: '21' }, { field: 'mobile', op: 'notEmpty' }], projects: ['p2'] }),
    );
    expect(screen.getByText('Age is greater than 21')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove filter: Age is greater than 21' }));
    await waitFor(() => expect(lastSearch(calls).conditions).toEqual([{ field: 'mobile', op: 'notEmpty' }]));

    /* Sorting and one row per application. */
    fireEvent.click(screen.getByRole('button', { name: 'Full name' }));
    await waitFor(() => expect(lastSearch(calls)).toMatchObject({ sortBy: 'name', sortOrder: 'DESC' }));
    fireEvent.click(screen.getByRole('button', { name: 'Every application' }));
    await waitFor(() => expect(lastSearch(calls).rows).toBe('applications'));

    fireEvent.click(screen.getAllByRole('button', { name: 'Clear all filters' })[0]!);
    await waitFor(() => expect(lastSearch(calls)).toMatchObject({ projects: [], quick: [], conditions: [] }));
  });

  it('exports what matches, in the chosen format and columns', async () => {
    const calls = listServer();
    URL.createObjectURL = vi.fn(() => 'blob:people');
    URL.revokeObjectURL = vi.fn();
    /* The download link is clicked, not followed (jsdom does not navigate). */
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    page(<PlatformPeople />);
    await screen.findByRole('link', { name: 'Asha Patil' });
    fireEvent.change(screen.getByLabelText('Application status'), { target: { value: 'Shortlisted' } });
    await waitFor(() => expect(lastSearch(calls).quick).toEqual([{ field: '@status', op: 'is', value: 'Shortlisted' }]));
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    const dialog = await screen.findByRole('dialog', { name: 'Export people' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'CSV' }));
    fireEvent.click(within(dialog).getByLabelText('Email address'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Export 1 person' }));
    await waitFor(() => expect(calls.some((c) => c.url.includes('/platform/people/export'))).toBe(true));
    const sent = calls.find((c) => c.url.includes('/platform/people/export'))!;
    expect(sent.method).toBe('POST');
    expect(sent.body).toMatchObject({ format: 'CSV', quick: [{ field: '@status', op: 'is', value: 'Shortlisted' }], rows: 'people', sortBy: '@date' });
    expect(sent.body.columns).toEqual(['@code', 'name', 'mobile', 'city', 'state', '@project', '@date', '@status']);
    expect(URL.createObjectURL).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
  });

  it('applies a saved view, and saves the current one', async () => {
    const calls = listServer([VIEW]);
    page(<PlatformPeople />);
    await screen.findByRole('link', { name: 'Asha Patil' });
    fireEvent.click(screen.getByRole('button', { name: 'Saved views' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Nashik applicants' }));
    await waitFor(() =>
      expect(lastSearch(calls)).toMatchObject({
        projects: ['p1'],
        quick: [{ field: '@status', op: 'is', value: 'Shortlisted' }],
        conditions: [{ field: 'city', op: 'equals', value: 'Nashik' }],
        sortBy: 'name',
        sortOrder: 'ASC',
      }),
    );
    expect(screen.getByRole('button', { name: 'View: Nashik applicants' })).toBeInTheDocument();
    expect(screen.getByLabelText('Application status')).toHaveValue('Shortlisted');

    fireEvent.click(screen.getByRole('button', { name: 'View: Nashik applicants' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Save current view as new…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Save this view' });
    fireEvent.change(within(dialog).getByLabelText(/^Name/), { target: { value: 'Graduates' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save view' }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/platform/people/views') && c.method === 'POST')).toBe(true));
    expect(calls.find((c) => c.method === 'POST' && c.url.endsWith('/platform/people/views'))!.body).toMatchObject({
      name: 'Graduates',
      description: null,
      state: { projects: ['p1'], quick: [{ field: '@status', op: 'is', value: 'Shortlisted' }], conditions: [{ field: 'city', op: 'equals', value: 'Nashik' }], sortBy: 'name' },
    });
  });
});

describe('A person', () => {
  const PROFILE = {
    person: { id: 'pe1', code: 'P-000001', name: 'Asha Patil', email: 'asha@example.test', mobile: '9876543210', firstAppliedAt: '2026-11-01T05:00:00Z', lastAppliedAt: '2026-12-10T05:00:00Z', createdAt: '2026-11-01T05:00:00Z', projects: 2 },
    details: [
      { id: 'city', label: 'City', type: 'text', core: 'city', value: 'Nashik', applicationId: 'a1' },
      { id: 'f_qualification', label: 'Qualification', type: 'choice', core: null, value: 'Graduate', applicationId: 'a1' },
    ],
    applications: [
      {
        id: 'a1',
        number: 'PRJ-0001-000001',
        submittedAt: '2026-12-10T05:00:00Z',
        status: 'Shortlisted',
        matchedBy: 'EMAIL',
        linkedAt: '2026-12-10T05:00:00Z',
        project: { id: 'p1', name: 'Alpha Admissions', code: 'PRJ-0001', status: 'ACTIVE' },
        form: { id: 'f1', name: 'Admissions 2026', version: 1 },
        pages: [{ title: 'Personal details', sections: [{ title: null, fields: [{ key: 'full_name', label: 'Full name', type: 'text', value: 'Asha Patil', sensitive: false, documents: [] }, { key: 'pan', label: 'PAN', type: 'text', value: 'ABCDE1234F', sensitive: true, documents: [] }] }] }],
        documents: [],
        history: [{ kind: 'SUBMITTED', changes: [], actorKind: 'CANDIDATE', actor: 'Anonymous', at: '2026-12-10T05:00:00Z' }],
      },
      {
        id: 'a2',
        number: 'PRJ-0002-000004',
        submittedAt: '2026-11-01T05:00:00Z',
        status: null,
        matchedBy: 'NEW',
        linkedAt: '2026-11-01T05:00:00Z',
        project: { id: 'p2', name: 'Beta Scholarships', code: 'PRJ-0002', status: 'ARCHIVED' },
        form: { id: 'f2', name: 'Scholarship', version: 2 },
        pages: [],
        documents: [],
        history: [],
      },
    ],
    duplicates: [{ id: 'pe2', code: 'P-000007', name: 'Asha P', email: 'asha@example.test', mobile: '9000000002', applications: 1, lastAppliedAt: '2026-12-01T05:00:00Z', reasons: ['email'] }],
  };

  it('shows every application with its answers, and merges a possible duplicate after asking', async () => {
    const calls = stub((url, method) => {
      if (url.includes('/platform/people/pe1/merge') && method === 'POST') return reply({ id: 'pe1', moved: 1 }, 200, 'P-000007 was merged into P-000001');
      if (url.includes('/platform/people/pe1')) return reply(PROFILE);
      return undefined;
    });
    page(<Routes><Route path="/super-admin/people/:id" element={<PlatformPerson />} /></Routes>, '/super-admin/people/pe1');
    expect(await screen.findByRole('heading', { name: /Asha Patil/ })).toBeInTheDocument();
    expect(screen.getByText('Graduate')).toBeInTheDocument();
    expect(screen.getByText(/Another person shares/)).toBeInTheDocument();
    expect(screen.getByText('Project archived')).toBeInTheDocument();
    const first = screen.getByRole('region', { name: 'Application PRJ-0001-000001' });
    fireEvent.click(within(first).getByRole('button', { name: /Show the 2 answers/ }));
    expect(within(first).getByText('ABCDE1234F')).toBeInTheDocument();
    expect(within(first).getByText('Submitted')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Actions: P-000007' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Merge into this person' }));
    const dialog = await screen.findByRole('dialog', { name: 'Merge people' });
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Merge' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ personId: 'pe2' }));
  });
});

describe('People settings', () => {
  it('saves the People fields: quick filters, columns, and form fields read together', async () => {
    const SETTINGS = {
      fields: [
        { ...field('name', 'Full name', 'text', { column: true, core: 'name' }), sources: ['full_name'] },
        { ...field('city', 'City', 'text', { column: true, quick: true, core: 'city' }), sources: ['city'] },
        { ...field('f_qualification', 'Qualification', 'choice', { auto: true }), sources: ['qualification'] },
      ],
      autoFields: true,
      saved: false,
      updatedAt: null,
      updatedBy: null,
      formFields: [
        { key: 'full_name', label: 'Full name', labels: ['Full name'], types: ['text'], type: 'text', sensitive: false, forms: 2, projects: [{ id: 'p1', name: 'Alpha' }] },
        { key: 'city', label: 'City', labels: ['City'], types: ['select'], type: 'choice', sensitive: false, forms: 1, projects: [{ id: 'p1', name: 'Alpha' }] },
        { key: 'current_city', label: 'Current city', labels: ['Current city'], types: ['text'], type: 'text', sensitive: false, forms: 1, projects: [{ id: 'p2', name: 'Beta' }] },
        { key: 'qualification', label: 'Qualification', labels: ['Qualification'], types: ['select'], type: 'choice', sensitive: false, forms: 2, projects: [{ id: 'p1', name: 'Alpha' }, { id: 'p2', name: 'Beta' }] },
      ],
    };
    const calls = stub((url, method, body) => {
      if (url.includes('/platform/people/settings') && method === 'PUT') return reply({ ...SETTINGS, ...body, saved: true }, 200, 'People settings saved');
      if (url.includes('/platform/people/settings')) return reply(SETTINGS);
      return undefined;
    });
    page(<PlatformPeopleSettings />);
    expect(await screen.findByText(/Nothing is saved yet/)).toBeInTheDocument();
    /* City also reads "current_city" of another project; Qualification becomes a quick filter and a column. */
    fireEvent.change(screen.getByLabelText('Add a form field to City'), { target: { value: 'current_city' } });
    fireEvent.click(screen.getByLabelText('Qualification is a quick filter'));
    fireEvent.click(screen.getByLabelText('Qualification is a column'));
    fireEvent.change(screen.getByLabelText('Label of Qualification'), { target: { value: 'Education' } });
    expect(screen.getByText('You have unsaved changes.')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Save settings' })[0]!);
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    expect(calls.find((c) => c.method === 'PUT')!.body).toEqual({
      autoFields: true,
      fields: [
        { id: 'name', label: 'Full name', type: 'text', sources: ['full_name'], filter: true, quick: false, column: true },
        { id: 'city', label: 'City', type: 'text', sources: ['city', 'current_city'], filter: true, quick: true, column: true },
        { id: 'f_qualification', label: 'Education', type: 'choice', sources: ['qualification'], filter: true, quick: true, column: true },
      ],
    });
  });
});
