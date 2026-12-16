import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keys, saved } from '../src/api';
import { applicability, type Answers, type FormSchema } from '../src/engine';
import { canReach, plannedSteps, resumeAt, stepProblems, stepState, wizardSteps } from '../src/forms/wizard';
import FormPage from '../src/public/FormPage';

/*
 * Forms are filled in as a wizard: a step per page, or a step per section when the form has a single page. Next checks
 * the step first, Previous keeps the answers, the stepper shows what is done, and Submit is on the review only.
 */
const ctx = { today: '2026-06-01', masters: {} };
const steps = (schema: FormSchema, answers: Answers = {}) => wizardSteps(schema, applicability(schema, answers, ctx));

const multiPage: FormSchema = {
  schemaVersion: 1,
  pages: [
    { id: 'p1', title: 'About you', sections: [{ id: 's1', fields: [{ id: 'a', key: 'name', type: 'text', label: 'Your name', required: true }] }, { id: 's2', title: 'More', fields: [{ id: 'b', key: 'city', type: 'text', label: 'City' }] }] },
    { id: 'p2', title: 'Work', visibleWhen: { field: 'name', op: 'eq', value: 'worker' }, sections: [{ id: 's3', fields: [{ id: 'c', key: 'job', type: 'text', label: 'Job' }] }] },
    { id: 'p3', title: 'Documents', sections: [{ id: 's4', fields: [{ id: 'd', key: 'note', type: 'text', label: 'Note' }] }] },
  ],
};

const onePage: FormSchema = {
  schemaVersion: 1,
  pages: [
    {
      id: 'p1',
      title: 'Application',
      description: 'Please answer every part.',
      sections: [
        { id: 's1', title: 'Personal details', fields: [{ id: 'a', key: 'name', type: 'text', label: 'Your name', required: true }] },
        { id: 's2', title: 'Contact', fields: [{ id: 'b', key: 'email', type: 'email', label: 'E-mail', required: true }] },
        { id: 's3', title: 'Employer', visibleWhen: { field: 'name', op: 'eq', value: 'worker' }, fields: [{ id: 'c', key: 'employer', type: 'text', label: 'Employer' }] },
        { id: 's4', fields: [{ id: 'd', key: 'about', type: 'textarea', label: 'About you' }] },
      ],
    },
  ],
};

describe('the steps of a form', () => {
  it('a form of several pages has a step per section of every page; a page switched off is left out', () => {
    expect(steps(multiPage).map((s) => [s.title, s.pageTitle, s.sectionIds])).toEqual([
      ['About you · Part 1', 'About you', ['s1']],
      ['More', 'About you', ['s2']],
      ['Documents', 'Documents', ['s4']],
    ]);
    expect(steps(multiPage, { name: 'worker' }).map((s) => s.title)).toEqual(['About you · Part 1', 'More', 'Work', 'Documents']);
    expect(steps(multiPage)[0]!.keys).toEqual(['name']);
    expect(plannedSteps(multiPage)).toBe(4);
  });

  it('a form of one page has a step per section, and an untitled one is named after its page and place', () => {
    expect(steps(onePage).map((s) => [s.title, s.sectionIds])).toEqual([['Personal details', ['s1']], ['Contact', ['s2']], ['Application · Part 4', ['s4']]]);
    expect(steps(onePage, { name: 'worker' }).map((s) => s.title)).toEqual(['Personal details', 'Contact', 'Employer', 'Application · Part 4']);
    expect(plannedSteps(onePage)).toBe(4);
    const single: FormSchema = { schemaVersion: 1, pages: [{ id: 'p1', title: 'Apply', sections: [{ ...onePage.pages[0]!.sections[0]!, title: undefined }] }] };
    expect(steps(single).map((s) => [s.title, s.sectionIds])).toEqual([['Apply', ['s1']]]);
  });

  it('counts the problems of each step, and opens a later step only when the steps in between are in order', () => {
    const s = steps(onePage);
    const problems = stepProblems(onePage, s, { name: 'Asha' }, ctx);
    expect(problems).toEqual([0, 1, 0]);
    expect(canReach(1, 0, problems)).toBe(true);
    expect(canReach(2, 0, problems)).toBe(false);
    expect(canReach(3, 0, problems)).toBe(false);
    expect(canReach(3, 1, problems)).toBe(true);
    expect(canReach(0, 2, problems)).toBe(true);
  });

  it('marks steps current, complete, needing attention or not started', () => {
    const o = { current: 1, furthest: 2, problems: [0, 0, 1, 0], answered: [true, false, false, true], flagged: [false, false, false, false] };
    expect([0, 1, 2, 3].map((i) => stepState(i, o))).toEqual(['complete', 'current', 'pending', 'complete']);
    expect(stepState(0, { ...o, problems: [1, 0, 1, 0] })).toBe('attention');
    expect(stepState(3, { ...o, flagged: [false, false, false, true] })).toBe('attention');
    expect(stepState(2, { ...o, furthest: 3 })).toBe('attention');
  });

  it('a returning candidate goes on where they were', () => {
    /* Several pages: the page the server kept, at its first step not in order. */
    expect(resumeAt(steps(multiPage), 'p3', [0, 0, 0], { name: 'A' })).toBe(2);
    expect(resumeAt(steps(multiPage), 'p1', [0, 1, 0], { name: 'A' })).toBe(1);
    expect(resumeAt(steps(multiPage), 'p1', [0, 0, 0], { name: 'A' })).toBe(0);
    const s = steps(onePage);
    expect(resumeAt(s, 'p1', [1, 1, 0], {})).toBe(0);
    expect(resumeAt(s, 'p1', [0, 1, 0], { name: 'Asha' })).toBe(1);
    expect(resumeAt(s, 'p1', [0, 0, 0], { name: 'Asha', email: 'a@b.test' })).toBe(2);
  });
});

/* ------------------------------------------------------------------------------------------- the candidate's form */

const reply = (data: unknown, status = 200) => new Response(JSON.stringify({ data, message: '' }), { status, headers: { 'Content-Type': 'application/json' } });
let calls: { method: string; path: string; body: unknown }[] = [];
let stored: Answers = {};
let formSchema: FormSchema = onePage;

beforeEach(() => {
  calls = [];
  stored = {};
  formSchema = onePage;
  saved.set(keys.resume('acme', 'apply'), 'resume-token-0123456789abcdef');
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const path = new URL(url, 'http://localhost').pathname.replace('/api/v1', '');
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
    calls.push({ method, path, body });
    const base = '/public/p/acme/apply';
    if (path === base)
      return reply({
        project: { name: 'Acme', slug: 'acme', contact: null },
        form: { slug: 'apply', name: 'Apply', description: null, authMode: 'ANONYMOUS', timezone: 'Asia/Kolkata', opensLocal: null, closesLocal: null, allowMultiple: false, messages: {} },
        branding: {},
        availability: { state: 'OPEN', message: null },
        redirectTo: null,
        schema: formSchema,
      });
    if (path === `${base}/application` && method === 'GET')
      return reply({
        application: { id: 'A1', status: 'DRAFT', number: null, answers: {}, progressPercent: 0, currentPageId: null, revision: 1, submittedAt: null, versionNo: 1, writable: true },
        schema: formSchema,
        masters: {},
        documents: [],
      });
    if (path === `${base}/application` && method === 'PATCH') {
      stored = { ...stored, ...(body as { answers: Answers }).answers };
      return reply({ revision: (body as { revision: number }).revision + 1, answers: stored, errors: {} });
    }
    if (path.startsWith(`${base}/application/pages/`)) return reply({ revision: (body as { revision: number }).revision + 1, answers: stored, errors: {} });
    if (path === `${base}/application/submit`) return reply({ number: 'APP-0001', submittedAt: '2026-06-01T10:00:00Z', message: null });
    return reply(null, 404);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  saved.clear(keys.resume('acme', 'apply'));
});

const open = () =>
  render(
    <MemoryRouter initialEntries={['/acme/apply']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/:projectSlug/:formSlug" element={<FormPage />} />
      </Routes>
    </MemoryRouter>,
  );
const stepper = () => within(screen.getAllByRole('navigation', { name: 'Steps' })[0]!);
const heading = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent).find((t) => t !== 'Apply');

describe('the candidate fills in a form of one page and several sections as a wizard', () => {
  it('goes step by step, checks each step, keeps the answers and submits from the review only', async () => {
    open();
    expect(await screen.findByRole('heading', { name: 'Personal details', level: 2 })).toBeInTheDocument();
    expect(screen.getByText('Step 1 of 3')).toBeInTheDocument();
    expect(screen.getByText('Please answer every part.')).toBeInTheDocument();
    expect(stepper().getByRole('button', { name: /Step 1: Personal details \(current step\)/ })).toHaveAttribute('aria-current', 'step');
    /* Only the first section is on the screen, no Previous on the first step, no Submit before the review. */
    expect(screen.queryByLabelText(/E-mail/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Previous/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Submit application' })).toBeNull();
    /* Later steps open only when the steps in between are in order. */
    expect(stepper().getByRole('button', { name: /Step 2: Contact/ })).toBeEnabled();
    expect(stepper().getByRole('button', { name: /Step 3: Application · Part 4/ })).toBeDisabled();
    expect(stepper().getByRole('button', { name: /Step 4: Review/ })).toBeDisabled();

    /* Next with a required answer missing: the step stays, with the error. */
    fireEvent.click(screen.getByRole('button', { name: 'Next →' }));
    expect(await screen.findByText('Your name is required')).toBeInTheDocument();
    expect(heading()).toBe('Personal details');

    fireEvent.change(screen.getByLabelText(/Your name/), { target: { value: 'Asha' } });
    fireEvent.click(screen.getByRole('button', { name: 'Next →' }));
    await waitFor(() => expect(heading()).toBe('Contact'));
    expect(stepper().getByRole('button', { name: /Step 1: Personal details \(completed\)/ })).toBeInTheDocument();
    /* Within the page no page check is asked of the server yet. */
    expect(calls.some((c) => c.path.includes('/application/pages/'))).toBe(false);

    /* Previous keeps what was typed. */
    fireEvent.click(screen.getByRole('button', { name: '← Previous' }));
    await waitFor(() => expect(heading()).toBe('Personal details'));
    expect(screen.getByLabelText(/Your name/)).toHaveValue('Asha');
    fireEvent.click(stepper().getByRole('button', { name: /Step 2: Contact/ }));
    await waitFor(() => expect(heading()).toBe('Contact'));

    fireEvent.change(screen.getByLabelText(/E-mail/), { target: { value: 'asha@example.test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Next →' }));
    await waitFor(() => expect(heading()).toBe('Application · Part 4'));
    /* The last step leads to the review; the server checks the page on the way. */
    fireEvent.click(screen.getByRole('button', { name: 'Review answers →' }));
    expect(await screen.findByRole('heading', { name: 'Review your application' })).toBeInTheDocument();
    expect(calls.filter((c) => c.path.includes('/application/pages/')).map((c) => c.path)).toEqual(['/public/p/acme/apply/application/pages/p1']);
    expect(screen.getByText('Final step · Review')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Edit' })).toHaveLength(3);
    expect(screen.getByDisplayValue('Asha')).toBeDisabled();

    /* Edit leads back to that step. */
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[1]!);
    await waitFor(() => expect(heading()).toBe('Contact'));
    fireEvent.click(stepper().getByRole('button', { name: /Step 4: Review/ }));
    expect(await screen.findByRole('heading', { name: 'Review your application' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Submit application' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Submit application' }));
    expect(await screen.findByText('APP-0001')).toBeInTheDocument();
    expect(stored).toEqual({ name: 'Asha', email: 'asha@example.test' });
  });
});

describe('a form of several pages', () => {
  it('has a step per section of every page; the server checks a page when its last section is left', async () => {
    formSchema = multiPage;
    open();
    expect(await screen.findByRole('heading', { name: 'About you · Part 1', level: 2 })).toBeInTheDocument();
    expect(screen.getByText('Step 1 of 3')).toBeInTheDocument();
    /* One section on the screen: the second section of the page is the next step. */
    expect(screen.queryByLabelText(/City/)).toBeNull();
    fireEvent.change(screen.getByLabelText(/Your name/), { target: { value: 'Asha' } });
    fireEvent.click(screen.getByRole('button', { name: 'Next →' }));
    await waitFor(() => expect(heading()).toBe('More'));
    /* The page the step belongs to is named above its heading. */
    expect(screen.getByText('About you', { selector: '.pub-step-page' })).toBeInTheDocument();
    expect(calls.some((c) => c.path.includes('/application/pages/'))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Next →' }));
    await waitFor(() => expect(heading()).toBe('Documents'));
    expect(calls.filter((c) => c.path.includes('/application/pages/')).map((c) => [c.path, (c.body as { currentPageId: string }).currentPageId])).toEqual([
      ['/public/p/acme/apply/application/pages/p1', 'p3'],
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Review answers →' }));
    expect(await screen.findByRole('heading', { name: 'Review your application' })).toBeInTheDocument();
    expect(calls.filter((c) => c.path.includes('/application/pages/')).map((c) => c.path)).toEqual([
      '/public/p/acme/apply/application/pages/p1',
      '/public/p/acme/apply/application/pages/p3',
    ]);
    /* An Edit button per section; the single untitled section of Documents has it beside the page's title. */
    expect(screen.getAllByRole('button', { name: 'Edit' })).toHaveLength(3);
    expect(screen.getAllByRole('heading', { name: 'Documents' })).toHaveLength(1);
  });
});
