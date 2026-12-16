import { useEffect, useRef, type ReactNode } from 'react';
import { checkAnswers, isDecorative, isInput, type Answers, type Applicability, type EvalContext, type FormSchema, type PageDef, type SectionDef } from '../engine';

/*
 * The steps of a form filled in as a wizard: the candidate's form and the builder's preview use the same steps.
 *
 * Every section of a form is a step, on one page or on several: one section on the screen at a time. The steps follow
 * the form's design, never the answers, so they do not change shape while the candidate fills them in; a page or section
 * switched off by a condition is simply left out. The review is the last step of every form; it is not in this list.
 */
export interface WizardStep {
  id: string;
  title: string;
  pageId: string;
  /* The page's title: shown above the step's own on a form of several pages. */
  pageTitle: string;
  /* The section this step shows. */
  sectionIds: string[];
  /* The answer keys of the step. */
  keys: string[];
}

const keysOf = (sections: SectionDef[]) => sections.flatMap((s) => s.fields.filter(isInput).map((f) => f.key));

/* The number of steps as designed (before any condition): what the form's introduction announces. */
export const plannedSteps = (schema: FormSchema) => Math.max(1, schema.pages.reduce((n, p) => n + p.sections.length, 0));

/* A section without a title is named after its page: the page's title alone when it is the page's only section. */
const titleOf = (page: PageDef, s: SectionDef, i: number) => s.title?.trim() || (page.sections.length === 1 ? page.title : `${page.title} · Part ${i + 1}`);

export function wizardSteps(schema: FormSchema, app: Applicability): WizardStep[] {
  return schema.pages
    .filter((page) => app.pages.get(page.id))
    .flatMap((page) =>
      page.sections
        .map((s, i) => ({ s, i }))
        /* A section is a step when it is on and has something to show. */
        .filter(({ s }) => app.sections.get(s.id) && s.fields.some((f) => isDecorative(f) || app.fields.get(f.key)?.applies))
        .map(({ s, i }) => ({ id: `${page.id}/${s.id}`, title: titleOf(page, s, i), pageId: page.id, pageTitle: page.title, sectionIds: [s.id], keys: keysOf([s]) })),
    );
}

/* The open problems of each step (required answers missing, answers not valid): the check the Next button runs. */
export function stepProblems(schema: FormSchema, steps: WizardStep[], answers: Answers, ctx: EvalContext): number[] {
  const { errors } = checkAnswers(schema, {}, { ctx, stored: answers, scope: { kind: 'all' } });
  return steps.map((s) => s.keys.filter((k) => errors[k]).length);
}

const given = (v: Answers[string] | undefined) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0);
export const stepAnswered = (step: WizardStep, answers: Answers) => step.keys.some((k) => given(answers[k]));

/*
 * Where a returning candidate goes on. The server keeps the page they were on, not the section: on a form of several
 * pages, the first step of that page not in order yet (else its first step). On a form of one page, the first step not in
 * order yet (the last one when all are; the first when nothing is answered).
 */
export function resumeAt(steps: WizardStep[], currentPageId: string | null, problems: number[], answers: Answers): number {
  if (!steps.length) return 0;
  const onPage = steps.flatMap((s, i) => (s.pageId === currentPageId ? [i] : []));
  if (onPage.length && onPage.length < steps.length) return onPage.find((i) => (problems[i] ?? 0) > 0) ?? onPage[0]!;
  if (!Object.values(answers).some(given)) return 0;
  const open = problems.findIndex((n) => n > 0);
  return open === -1 ? steps.length - 1 : open;
}

/*
 * A step later than the current one can be opened when every step in between is in order; the current one is checked
 * on the way, as Next does. Earlier steps can always be opened again.
 */
export const canReach = (target: number, current: number, problems: number[]) => target <= current || problems.slice(current + 1, target).every((n) => n === 0);

export type StepState = 'current' | 'complete' | 'attention' | 'pending';

/*
 * complete: in order, and passed or answered. attention: passed (or shown with errors) but something in it is missing or
 * wrong now. pending: not reached yet.
 */
export function stepState(i: number, o: { current: number; furthest: number; problems: number[]; answered: boolean[]; flagged: boolean[] }): StepState {
  if (i === o.current) return 'current';
  if (o.flagged[i] || (i < o.furthest && (o.problems[i] ?? 0) > 0)) return 'attention';
  if ((o.problems[i] ?? 0) === 0 && (i < o.furthest || o.answered[i])) return 'complete';
  return 'pending';
}

const STATE_TEXT: Record<StepState, string> = { current: 'current step', complete: 'completed', attention: 'needs attention', pending: 'not started' };

export interface StepperItem {
  id: string;
  title: string;
  /* Shown in the circle instead of the number (the review). */
  mark?: ReactNode;
}

/* The step indicator: a numbered stepper (or chips, or nothing but the progress bar: the form's appearance decides). */
export function Stepper({ items, current, states, reachable, onPick, label = 'Steps', className = '' }: { items: StepperItem[]; current: number; states: StepState[]; reachable?: boolean[]; onPick?: (i: number) => void; label?: string; className?: string }) {
  const nav = useRef<HTMLElement>(null);
  /* On a narrow screen the stepper scrolls sideways: keep the current step in view. */
  useEffect(() => {
    const el = nav.current;
    const btn = el?.children[current] as HTMLElement | undefined;
    if (el && btn && el.scrollWidth > el.clientWidth) el.scrollLeft = btn.offsetLeft - (el.clientWidth - btn.offsetWidth) / 2;
  }, [current]);
  return (
    <nav ref={nav} className={`steps no-print ${className}`.trim()} aria-label={label}>
      {items.map((s, i) => {
        const state = states[i] ?? 'pending';
        const open = reachable?.[i] ?? true;
        return (
          <button
            key={s.id}
            type="button"
            className={state}
            disabled={!open}
            title={open ? undefined : 'Finish the steps before this one first'}
            aria-current={state === 'current' ? 'step' : undefined}
            onClick={() => onPick?.(i)}
          >
            <span className="n" aria-hidden="true">
              {state === 'complete' ? '✓' : state === 'attention' ? '!' : (s.mark ?? i + 1)}
            </span>
            <span className="lbl">
              <span className="sr-only">Step {i + 1}: </span>
              {s.title}
              <span className="sr-only"> ({STATE_TEXT[state]})</span>
            </span>
          </button>
        );
      })}
    </nav>
  );
}

/* The review's mark in the stepper. */
export const REVIEW_MARK = (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 11l3 3 8-8" />
    <path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9" />
  </svg>
);
