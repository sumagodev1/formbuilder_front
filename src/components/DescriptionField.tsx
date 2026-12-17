import { lazy, Suspense, useId, type ReactNode } from 'react';
import { DESCRIPTION_TOOLS, richPlainText, RICH_FONTS } from '../engine';
import './description.css';

const RichEditor = lazy(() => import('./RichEditor'));

/*
 * A description field with the text editor: fonts and text size, bold, italic, underline, strike-through, text colour and
 * highlighting, links (typed addresses such as www.example.com become links; links to other sites open in a new tab),
 * bulleted and numbered lists, alignment and quotes. It produces HTML of the description vocabulary (engine
 * DESCRIPTION_TAGS), which the server cleans again before storing. `max` counts the characters of the text.
 */
export function DescriptionField({
  label,
  value,
  onChange,
  max,
  error,
  hint,
  required,
  disabled,
  placeholder,
  className,
  narrow,
}: {
  label: ReactNode;
  value: string;
  onChange: (html: string) => void;
  max: number;
  error?: string | null;
  hint?: ReactNode;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  /* A narrow column (the form builder's side panel): tools that do not fit go into a "more" menu. */
  narrow?: boolean;
}) {
  const id = useId();
  const length = richPlainText(value).length;
  const plainLabel = typeof label === 'string' ? label : 'Description';
  return (
    <div className={`field desc-field${error ? ' is-invalid' : ''}${className ? ` ${className}` : ''}`} role="group" aria-labelledby={`${id}-label`}>
      <span className="desc-label" id={`${id}-label`}>
        {label} {required ? <span className="req">*</span> : null}
      </span>
      <Suspense fallback={<div className="desc-loading">Loading the text editor…</div>}>
        <RichEditor
          label={plainLabel}
          value={value}
          onChange={onChange}
          level="short"
          tools={[...DESCRIPTION_TOOLS]}
          fonts={RICH_FONTS}
          disabled={disabled}
          placeholder={placeholder}
          groupToolbar={narrow}
        />
      </Suspense>
      <div className="desc-foot">
        {error ? (
          <span className="err" role="alert">
            {error}
          </span>
        ) : hint ? (
          <span className="hint">{hint}</span>
        ) : null}
        <span className={`desc-count${length > max ? ' is-over' : ''}`} aria-live="polite">
          {length.toLocaleString()} / {max.toLocaleString()}
        </span>
      </div>
    </div>
  );
}
