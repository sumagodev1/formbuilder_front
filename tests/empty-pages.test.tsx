import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../src/components/ui';
import type { FormSchema } from '../src/engine';
import { Builder } from '../src/manage/Builder';
import type { FormDetail } from '../src/manage/Forms';

/* Publishing a form of several pages: every page needs a form field; an empty page is shown, never deleted. */
vi.mock('../src/manage/session', () => ({ useStaff: () => ({ can: () => true, inPlan: () => true }) }));

const reply = (data: unknown, status = 200) => new Response(JSON.stringify({ message: 'OK', data }), { status, headers: { 'Content-Type': 'application/json' } });

const schema: FormSchema = {
  schemaVersion: 1,
  pages: [
    { id: 'p1', title: 'Personal', sections: [{ id: 's1', fields: [{ id: 'f1', key: 'full_name', type: 'text', label: 'Full name' }] }] },
    { id: 'p2', title: 'Education', sections: [{ id: 's2', fields: [{ id: 'h1', key: 'edu_heading', type: 'heading', label: 'Your studies' }] }] },
    { id: 'p3', title: 'Documents', sections: [{ id: 's3', fields: [{ id: 'f3', key: 'old_marks', type: 'number', label: 'Marks', active: false }] }] },
  ],
};
const form = { id: 'form1', state: 'DRAFT', draft: { id: 'v1', version_no: 1, revision: 1, schema, updated_at: '' }, published: null, issues: [] } as unknown as FormDetail;

const calls: { url: string; method: string }[] = [];
function renderBuilder(f: FormDetail = form) {
  calls.length = 0;
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    calls.push({ url: input, method: init?.method ?? 'GET' });
    if (input.includes('/draft') && init?.method === 'PUT') return reply({ revision: 2, issues: [] });
    return reply([]);
  }));
  render(<ToastProvider><Builder form={f} onChanged={() => undefined} /></ToastProvider>);
}
const pageList = () => screen.getByText('PAGES').parentElement!;
const pageButton = (name: string) => within(pageList()).getByRole('button', { name: new RegExp(name) });
const publish = () => fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
/* The title of the page shown (the page settings beside it have headings of their own). */
const heading = () => screen.getAllByRole('heading', { level: 3 })[0]!;

afterEach(() => vi.unstubAllGlobals());

describe('publishing a form of several pages', () => {
  it('is refused while a page has no form field: the empty pages are named and marked, and none is deleted', () => {
    renderBuilder();
    expect(within(pageList()).queryByText('No fields')).toBeNull();

    publish();
    /* No publish dialog, nothing sent to the server. */
    expect(screen.queryByText('Publish this version')).toBeNull();
    expect(calls.filter((c) => c.method !== 'GET')).toEqual([]);

    const alert = screen.getAllByRole('alert').find((a) => a.textContent?.includes('cannot be published'))!;
    expect(alert).toHaveTextContent('The form cannot be published: 2 pages have no form fields.');
    expect(within(alert).getByRole('button', { name: 'Page 2 “Education”' })).toBeInTheDocument();
    expect(within(alert).getByRole('button', { name: 'Page 3 “Documents”' })).toBeInTheDocument();
    expect(alert).toHaveTextContent('Headings, paragraphs, dividers and inactive fields do not count');

    /* The first empty page is opened; both are marked in the list; all three pages are still there. */
    expect(heading()).toHaveTextContent('Education');
    expect(screen.getByText(/^This page has no form fields\./)).toBeInTheDocument();
    expect(pageButton('^1\\. Personal')).not.toHaveTextContent('No fields');
    expect(pageButton('^2\\. Education')).toHaveTextContent('No fields');
    expect(pageButton('^3\\. Documents')).toHaveTextContent('No fields');
    expect(within(pageList()).getAllByRole('button', { name: /^\d\. / })).toHaveLength(3);

    fireEvent.click(within(alert).getByRole('button', { name: 'Page 3 “Documents”' }));
    expect(heading()).toHaveTextContent('Documents');
  });

  it('names only the pages still empty as fields are added, and publishes once every page has one', async () => {
    renderBuilder();
    publish();
    const addTo = (page: string) => {
      fireEvent.click(pageButton(page));
      fireEvent.click(screen.getByRole('button', { name: '+ Add field' }));
      fireEvent.click(screen.getByRole('button', { name: 'Short text' }));
    };

    addTo('^2\\. Education');
    expect(screen.getByText('The form cannot be published: a page has no form fields.')).toBeInTheDocument();
    expect(pageButton('^2\\. Education')).not.toHaveTextContent('No fields');
    expect(pageButton('^3\\. Documents')).toHaveTextContent('No fields');

    addTo('^3\\. Documents');
    expect(screen.queryByText(/cannot be published/)).toBeNull();
    expect(within(pageList()).queryByText('No fields')).toBeNull();

    publish();
    expect(await screen.findByText('Publish this version')).toBeInTheDocument();
  });

  it('marks the empty pages the server reported when the draft is opened', () => {
    renderBuilder({ ...form, issues: [{ path: 'pages.1.fields', message: 'Page 2 "Education" has no form fields: add a field to it or delete the page' }] } as unknown as FormDetail);
    expect(pageButton('^2\\. Education')).toHaveTextContent('No fields');
    expect(screen.getByText('Page 2 "Education" has no form fields: add a field to it or delete the page')).toBeInTheDocument();
  });

  it('leaves a form of one page as it was: its own check stays with the server', async () => {
    const one: FormSchema = { schemaVersion: 1, pages: [schema.pages[1]!] };
    renderBuilder({ ...form, draft: { ...(form.draft as object), schema: one } } as unknown as FormDetail);
    publish();
    expect(screen.queryByText(/cannot be published/)).toBeNull();
    expect(await screen.findByText('Publish this version')).toBeInTheDocument();
  });
});
