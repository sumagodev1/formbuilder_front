import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { checkAnswers, type AnswerValue, type Answers, type FormSchema, type MasterData } from '../src/engine';
import { FormRenderer } from '../src/forms/FormRenderer';

/*
 * Master data on a public form, as a candidate meets it: options from master lists, a dropdown that depends on another
 * (State → District), a cascading location, and items switched off later. The same engine checks every answer on the
 * server.
 */
const masters: MasterData = {
  STATES: [
    { code: 'MH', label: 'Maharashtra', parentCode: null, active: true },
    { code: 'GJ', label: 'Gujarat', parentCode: null, active: true },
  ],
  DISTRICTS: [
    { code: 'NSK', label: 'Nashik', parentCode: 'MH', active: true },
    { code: 'PUN', label: 'Pune City', parentCode: 'MH', active: true },
    { code: 'AHD', label: 'Ahmedabad', parentCode: 'GJ', active: true },
    { code: 'SRT', label: 'Surat', parentCode: 'GJ', active: false },
  ],
  QUALS: [
    { code: 'MBA', label: 'MBA', parentCode: null, active: true },
    { code: 'BE', label: 'B.E.', parentCode: null, active: true },
    { code: 'DIP', label: 'Diploma', parentCode: null, active: false },
  ],
};

const schema: FormSchema = {
  schemaVersion: 1,
  pages: [
    {
      id: 'p1',
      title: 'Where you live',
      sections: [
        {
          id: 's1',
          fields: [
            { id: 'a', key: 'state', type: 'select', label: 'State', optionsSource: { type: 'master', listId: 'STATES' } },
            { id: 'b', key: 'district', type: 'select', label: 'District', optionsSource: { type: 'master', listId: 'DISTRICTS', parentField: 'state' } },
            { id: 'c', key: 'qualification', type: 'radio', label: 'Qualification', optionsSource: { type: 'master', listId: 'QUALS' } },
            { id: 'd', key: 'home', type: 'location', label: 'Home', location: { levels: [{ label: 'Home state', listId: 'STATES' }, { label: 'Home district', listId: 'DISTRICTS' }] } },
          ],
        },
      ],
    },
  ],
};

const ctx = { today: '2026-12-15', masters };
const optionsOf = (label: string) => within(screen.getByLabelText(label)).getAllByRole('option').map((o) => o.textContent).slice(1);

function Candidate({ start = {} }: { start?: Answers }) {
  const [answers, setAnswers] = useState<Answers>(start);
  return (
    <>
      <FormRenderer schema={schema} masters={masters} answers={answers} errors={{}} today={ctx.today} pageId="p1" onChange={(k: string, v: AnswerValue) => setAnswers((a) => ({ ...a, [k]: v }))} />
      <output data-testid="answers">{JSON.stringify(answers)}</output>
    </>
  );
}
const answers = () => JSON.parse(screen.getByTestId('answers').textContent!) as Answers;

describe('master data on a public form', () => {
  it('offers the active items of a list, in the list order, and stores the code', () => {
    render(<Candidate />);
    const radios = within(screen.getByRole('radiogroup', { name: /Qualification/ })).getAllByRole('radio');
    expect(radios.map((r) => (r.closest('label') as HTMLElement).textContent?.trim())).toEqual(['MBA', 'B.E.']);
    fireEvent.click(screen.getByLabelText('B.E.'));
    expect(answers().qualification).toBe('BE');
  });

  it('a dependent dropdown offers only the items of the parent answer', () => {
    render(<Candidate />);
    expect(optionsOf('District')).toEqual([]);
    fireEvent.change(screen.getByLabelText('State'), { target: { value: 'MH' } });
    expect(optionsOf('District')).toEqual(['Nashik', 'Pune City']);
    fireEvent.change(screen.getByLabelText('State'), { target: { value: 'GJ' } });
    /* Surat is switched off: not offered to a new answer. */
    expect(optionsOf('District')).toEqual(['Ahmedabad']);
  });

  it('a district that does not belong to the state, or an item switched off, is refused', () => {
    const check = (input: Record<string, unknown>, stored?: Answers) => checkAnswers(schema, input, { ctx, stored, scope: { kind: 'all' } }).errors;
    expect(check({ state: 'MH', district: 'PUN', qualification: 'BE' })).toEqual({});
    expect(check({ state: 'GJ', district: 'NSK' }).district).toBe('Select a valid District');
    expect(check({ state: 'GJ', district: 'SRT' }).district).toBe('Select a valid District');
    expect(check({ qualification: 'DIP' }).qualification).toBe('Select a valid Qualification');
    expect(check({ qualification: 'XYZ' }).qualification).toBe('Select a valid Qualification');
  });

  it('an answer given before an item was switched off stays valid and readable', () => {
    const before: Answers = { state: 'GJ', district: 'SRT', qualification: 'DIP' };
    const patch = checkAnswers(schema, { state: 'GJ', district: 'SRT', qualification: 'DIP' }, { ctx, stored: before, scope: { kind: 'patch' } });
    expect(patch.errors).toEqual({});
    expect(patch.answers).toMatchObject(before);
    render(<Candidate start={before} />);
    expect(optionsOf('District')).toEqual(['Ahmedabad', 'Surat (no longer offered)']);
    expect(screen.getByLabelText('Diploma')).toBeChecked();
  });

  it('a cascading location opens level by level, and a new state clears the district', () => {
    render(<Candidate />);
    const district = screen.getByLabelText('Home district') as HTMLSelectElement;
    expect(district).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Home state'), { target: { value: 'MH' } });
    expect(district).toBeEnabled();
    expect(optionsOf('Home district')).toEqual(['Nashik', 'Pune City']);
    fireEvent.change(district, { target: { value: 'PUN' } });
    expect(answers().home).toEqual(['MH', 'PUN']);
    fireEvent.change(screen.getByLabelText('Home state'), { target: { value: 'GJ' } });
    expect(answers().home).toEqual(['GJ']);
    expect(optionsOf('Home district')).toEqual(['Ahmedabad']);
    const errors = (home: string[]) => checkAnswers(schema, { home }, { ctx, scope: { kind: 'all' } }).errors.home;
    expect(errors(['MH', 'PUN'])).toBeUndefined();
    expect(errors(['GJ', 'NSK'])).toBe('Select a valid Home district');
  });
});
