import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../src/components/ui';
import type { FormSchema } from '../src/engine';
import { Builder, INVALID_PATTERN, VALID_PATTERN } from '../src/manage/Builder';
import type { FormDetail } from '../src/manage/Forms';

/* Field settings → Checks: the pattern of a field, its Validate button, and a draft with an invalid pattern is not saved. */
vi.mock('../src/manage/session', () => ({ useStaff: () => ({ can: () => true, inPlan: () => true }) }));

const reply = (data: unknown, status = 200) => new Response(JSON.stringify({ message: 'OK', data }), { status, headers: { 'Content-Type': 'application/json' } });

const schema: FormSchema = {
  schemaVersion: 1,
  pages: [
    {
      id: 'p1',
      title: 'Page 1',
      sections: [
        {
          id: 's1',
          fields: [
            { id: 'f1', key: 'pan', type: 'text', label: 'PAN', validation: { pattern: '[A-Z]{5}[0-9]{4}[A-Z]', patternMessage: 'Enter a valid PAN', minLength: 10 } },
            { id: 'f2', key: 'pin', type: 'number', label: 'PIN code', validation: { min: 100000 } },
            { id: 'f3', key: 'family', type: 'repeater', label: 'Family', repeater: { fields: [{ id: 'c1', key: 'aadhaar', type: 'text', label: 'Aadhaar' }, { id: 'c2', key: 'dob', type: 'date', label: 'Date of birth' }] } },
            { id: 'f4', key: 'dept', type: 'select', label: 'Department', options: [{ value: 'a', label: 'A' }] },
          ],
        },
      ],
    },
  ],
};
const form = { id: 'form1', state: 'DRAFT', draft: { id: 'v1', version_no: 1, revision: 1, schema, updated_at: '' }, published: null, issues: [] } as unknown as FormDetail;

const saves: { schema: FormSchema }[] = [];
function renderBuilder() {
  saves.length = 0;
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    if (input.includes('/draft') && init?.method === 'PUT') {
      saves.push(JSON.parse(init.body as string));
      return reply({ revision: 2, issues: [] });
    }
    return reply([]);
  }));
  render(<ToastProvider><Builder form={form} onChanged={() => undefined} /></ToastProvider>);
}
const open = (label: string) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${label} \\(`) }));
const pattern = () => screen.getByLabelText('Pattern (regular expression)');
const validate = () => screen.getByRole('button', { name: 'Validate' });

afterEach(() => vi.unstubAllGlobals());

describe('pattern checks in the form builder', () => {
  it('keeps the one pattern input of a text field and adds Validate beside it', () => {
    renderBuilder();
    open('PAN');
    expect(screen.getAllByLabelText('Pattern (regular expression)')).toHaveLength(1);
    expect(pattern()).toHaveValue('[A-Z]{5}[0-9]{4}[A-Z]');
    expect(screen.getByLabelText('Pattern message')).toHaveValue('Enter a valid PAN');
    expect(pattern().parentElement).toContainElement(validate());

    fireEvent.click(validate());
    expect(screen.getByText(VALID_PATTERN)).toBeInTheDocument();

    /* A changed pattern needs validating again; the reason shows as it is typed, as before. */
    fireEvent.change(pattern(), { target: { value: '[A-Z' } });
    expect(screen.queryByText(VALID_PATTERN)).toBeNull();
    expect(screen.getByText('Pattern is not a valid regular expression')).toBeInTheDocument();
    fireEvent.click(validate());
    expect(screen.getByText(INVALID_PATTERN)).toBeInTheDocument();

    fireEvent.change(pattern(), { target: { value: '(a+)+' } });
    fireEvent.click(validate());
    expect(screen.getByText(INVALID_PATTERN)).toBeInTheDocument();

    fireEvent.change(pattern(), { target: { value: '' } });
    expect(validate()).toBeDisabled();
    expect(screen.queryByText(INVALID_PATTERN)).toBeNull();
    expect(screen.getByLabelText('Min length (characters)')).toHaveValue(10);
  });

  it('offers a pattern for number fields and the fields of a repeating group, not for dates or choices', () => {
    renderBuilder();
    open('PIN code');
    expect(validate()).toBeDisabled();
    fireEvent.change(pattern(), { target: { value: '[1-9][0-9]{5}' } });
    fireEvent.click(validate());
    expect(screen.getByText(VALID_PATTERN)).toBeInTheDocument();
    expect(screen.getByLabelText('Smallest value')).toHaveValue(100000);

    open('Department');
    expect(screen.queryByLabelText('Pattern (regular expression)')).toBeNull();

    /* Family: its text field has one, its date field none. */
    open('Family');
    expect(screen.getAllByLabelText('Pattern (regular expression)')).toHaveLength(1);
    fireEvent.change(pattern(), { target: { value: '[0-9]{12}' } });
    fireEvent.click(validate());
    expect(screen.getByText(VALID_PATTERN)).toBeInTheDocument();
    expect(screen.getByLabelText('Pattern message')).toBeInTheDocument();
  });

  it('does not save a draft with an invalid pattern, and saves the pattern and its message once it is valid', async () => {
    renderBuilder();
    open('PAN');
    fireEvent.change(pattern(), { target: { value: '(a+)+' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText('Invalid regular expression in “PAN”. Please check the syntax. The draft was not saved.')).toBeInTheDocument();
    expect(saves).toHaveLength(0);

    /* One in a repeating group is shown too: the group is selected. */
    fireEvent.change(pattern(), { target: { value: '[A-Z]{5}[0-9]{4}[A-Z]{1}' } });
    open('Family');
    fireEvent.change(pattern(), { target: { value: '\\d{12' } });
    open('PAN');
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText('Invalid regular expression in “Aadhaar” (in “Family”). Please check the syntax. The draft was not saved.')).toBeInTheDocument();
    expect(screen.getByDisplayValue('\\d{12')).toBeInTheDocument();
    expect(saves).toHaveLength(0);

    fireEvent.change(pattern(), { target: { value: '[0-9]{12}' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(saves).toHaveLength(1));
    const fields = saves[0]!.schema.pages[0]!.sections[0]!.fields;
    expect(fields[0]!.validation).toEqual({ pattern: '[A-Z]{5}[0-9]{4}[A-Z]{1}', patternMessage: 'Enter a valid PAN', minLength: 10 });
    expect(fields[2]!.repeater!.fields[0]!.validation).toEqual({ pattern: '[0-9]{12}' });
    expect(fields[2]!.repeater!.fields[1]!.validation).toBeUndefined();
  });
});
