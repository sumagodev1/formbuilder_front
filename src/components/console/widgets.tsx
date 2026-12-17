import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CIcon, type ConsoleIconName } from './icons';

/* The dashboard parts shared by the Super Admin console and the project workspace (styles in console.css). */

const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export const css = (v: Record<string, string | number>) => v as CSSProperties;
export const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

export type Tone = 'ok' | 'warn' | 'muted' | 'info' | 'brand';
export interface Note {
  tone: Tone;
  text: string;
  to?: string;
  title?: string;
}

/*
 * A total: its title (a link to what it counts, which the whole card opens), a tinted icon, the number and short notes.
 * A value that is not a number ("Not set", "—") is shown as it is.
 */
export function StatCard({ title, value, icon, tone, to, notes, hint }: { title: string; value: number | string; icon: ConsoleIconName; tone: Tone; to?: string | null; notes: Note[]; hint?: string }) {
  return (
    <article className="sa-stat" title={hint}>
      <div className="sa-stat-top">
        {to ? (
          <Link className="sa-stat-title" to={to}>
            {title}
          </Link>
        ) : (
          <h3 className="sa-stat-title">{title}</h3>
        )}
        <span className={`sa-stat-icon t-${tone}`} aria-hidden="true">
          <CIcon name={icon} size={21} />
        </span>
      </div>
      <p className={`sa-stat-value${typeof value === 'string' && !/^\d/.test(value) ? ' is-text' : ''}`}>{typeof value === 'number' ? <CountUp value={value} /> : value}</p>
      {notes.length ? (
        <ul className="sa-stat-notes">
          {notes.map((note) => (
            <li key={note.text} title={note.title}>
              <i className={`sa-dot t-${note.tone}`} aria-hidden="true" />
              {note.to ? <Link to={note.to}>{note.text}</Link> : note.text}
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}

/* Counts up to the number when it first appears (at once with reduced motion); screen readers get the number. */
export function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(() => (reducedMotion() ? value : 0));
  const from = useRef(reducedMotion() ? value : 0);
  useEffect(() => {
    if (reducedMotion() || typeof requestAnimationFrame !== 'function') {
      setShown(value);
      from.current = value;
      return undefined;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / 750);
      const eased = 1 - Math.pow(1 - k, 3);
      setShown(Math.round(a + (value - a) * eased));
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return (
    <>
      <span className="sr-only">{value.toLocaleString()}</span>
      <span aria-hidden="true">{shown.toLocaleString()}</span>
    </>
  );
}

/* ----------------------------------------------------------------------------------------- bar list */

export interface BarItem {
  key: string;
  label: string;
  value: number;
  /* The bar opens a page, or runs an action, or neither. */
  to?: string;
  onClick?: () => void;
  ariaLabel?: string;
  /* Lines under the name in the tooltip. */
  tip?: string[];
  /* Shown after the number, muted (a share, "32%"). */
  extra?: string;
}

/* Horizontal bars, longest = full track; each labelled with its value and a tooltip. */
export function BarList({ items, label }: { items: BarItem[]; label: string }) {
  const max = Math.max(1, ...items.map((r) => r.value));
  return (
    <ul className="sa-bars" aria-label={label}>
      {items.map((r, i) => {
        const w = `${Math.max(r.value ? 3 : 0, (r.value / max) * 100)}%`;
        const body = (
          <>
            <span className="sa-bar-name" title={r.label}>
              {r.label}
            </span>
            <span className="sa-bar-track">
              <span className="sa-bar-fill" style={css({ width: w, animationDelay: `${i * 70}ms` })} />
              {r.tip ? (
                <span className="sa-bar-tip" style={css({ left: `${Math.max(3, (r.value / max) * 100)}%` })} role="tooltip">
                  <b>{r.label}</b>
                  {r.tip.map((t) => (
                    <span key={t}>{t}</span>
                  ))}
                </span>
              ) : null}
            </span>
            <span className={`sa-bar-val${r.extra ? ' has-extra' : ''}`}>
              {r.value.toLocaleString()}
              {r.extra ? <small>{r.extra}</small> : null}
            </span>
          </>
        );
        return (
          <li key={r.key}>
            {r.to ? (
              <Link className="sa-bar" to={r.to} aria-label={r.ariaLabel}>
                {body}
              </Link>
            ) : r.onClick ? (
              <button type="button" className="sa-bar" onClick={r.onClick} aria-label={r.ariaLabel}>
                {body}
              </button>
            ) : (
              <div className="sa-bar is-static" aria-label={r.ariaLabel}>
                {body}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/* -------------------------------------------------------------------------------------------- donut */

export interface Segment {
  key: string;
  /* In the legend ("Inactive / expired"), in the middle while hovered ("Inactive"), in the arc's tooltip. */
  label: string;
  short: string;
  long: string;
  value: number;
  /* on (green), off (grey), brand, info, warn. */
  tone: 'on' | 'off' | 'brand' | 'info' | 'warn';
  to?: string;
}

/*
 * A ring of segments with the total (or the hovered segment) in the middle and a legend of links beside it. The first
 * segment starts at the top; a small gap separates segments when more than one has a value.
 */
export function Donut({ segments, ariaLabel, unit, extra, middle }: { segments: Segment[]; ariaLabel: string; unit: [string, string]; extra?: ReactNode; middle?: { value: string; label: string } }) {
  const [hover, setHover] = useState<string | null>(null);
  const total = segments.reduce((s, x) => s + x.value, 0);
  const r = 46;
  const c = 2 * Math.PI * r;
  const gap = segments.filter((x) => x.value > 0).length > 1 ? 3 : 0;
  const pct = (x: number) => (total ? Math.round((x / total) * 100) : 0);
  const leave = useCallback(() => setHover(null), []);
  const starts: number[] = [];
  segments.reduce((at, x) => (starts.push(at), at + (total ? (x.value / total) * c : 0)), 0);
  const hovered = segments.find((x) => x.key === hover);
  return (
    <div className="sa-donut-wrap">
      <div className="sa-donut" role="img" aria-label={ariaLabel}>
        <svg viewBox="0 0 120 120" width="100%" height="100%" aria-hidden="true">
          <circle className="sa-donut-base" cx="60" cy="60" r={r} />
          {segments
            .map((x, i) => ({ x, i, len: total ? (x.value / total) * c : 0 }))
            .reverse()
            .map(({ x, i, len }) =>
              len > 0 ? (
                <circle
                  key={x.key}
                  className={`sa-arc t-${x.tone}${hover && hover !== x.key ? ' is-dim' : ''}`}
                  cx="60"
                  cy="60"
                  r={r}
                  strokeDasharray={`${Math.max(0, len - gap)} ${c}`}
                  strokeDashoffset={-(starts[i]! + gap / 2)}
                  onMouseEnter={() => setHover(x.key)}
                  onMouseLeave={leave}
                >
                  <title>{`${x.long}: ${x.value} (${pct(x.value)}%)`}</title>
                </circle>
              ) : null,
            )}
        </svg>
        <span className="sa-donut-mid">
          <strong>{hovered ? hovered.value : middle ? middle.value : total}</strong>
          <small>{hovered ? hovered.short : middle ? middle.label : total === 1 ? unit[0] : unit[1]}</small>
        </span>
      </div>
      <ul className="sa-legend">
        {segments.map((x) => (
          <li key={x.key}>
            <LegendLink to={x.to} title={`${x.label}: ${x.value.toLocaleString()} (${pct(x.value)}%)`} onHover={(on) => setHover(on ? x.key : null)}>
              <i className={`sa-dot lg t-${x.tone}`} aria-hidden="true" />
              <span>{x.label}</span>
              <b>{x.value.toLocaleString()}</b>
            </LegendLink>
          </li>
        ))}
        {extra}
      </ul>
    </div>
  );
}

function LegendLink({ to, title, onHover, children }: { to?: string; title: string; onHover: (on: boolean) => void; children: ReactNode }) {
  const events = { onMouseEnter: () => onHover(true), onMouseLeave: () => onHover(false), onFocus: () => onHover(true), onBlur: () => onHover(false) };
  return to ? (
    <Link to={to} title={title} {...events}>
      {children}
    </Link>
  ) : (
    <span className="sa-legend-row" title={title} tabIndex={0} {...events}>
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------------------------------ empty */

export function PanelEmpty({ icon, title, children }: { icon: ConsoleIconName; title: string; children?: ReactNode }) {
  return (
    <div className="sa-empty">
      <CIcon name={icon} size={26} />
      <p>{title}</p>
      {children}
    </div>
  );
}
