import { useRef } from 'react';
import { useInView } from '../motion';

/*
 * The page's signature: a crimson line that runs between sections and ends in a shape from the product — an input,
 * a tick, a branch, a progress ring, an upload, a graph or a confirmation mark.
 */
export type Motif = 'input' | 'tick' | 'branch' | 'progress' | 'upload' | 'graph' | 'check';

const SHAPES: Record<Motif, JSX.Element> = {
  input: (
    <>
      <rect x="5" y="94" width="50" height="22" rx="7" pathLength={1} />
      <path d="M15 99v12" pathLength={1} />
    </>
  ),
  tick: (
    <>
      <rect x="18" y="93" width="24" height="24" rx="6" pathLength={1} />
      <path d="m23.5 105 5 5 8.5-9.5" pathLength={1} />
    </>
  ),
  branch: (
    <>
      <path d="M30 88c0 10-16 10-16 22" pathLength={1} />
      <path d="M30 88c0 10 16 10 16 22" pathLength={1} />
      <circle cx="14" cy="113" r="3.4" pathLength={1} />
      <circle cx="46" cy="113" r="3.4" pathLength={1} />
    </>
  ),
  progress: (
    <>
      <circle cx="30" cy="105" r="12" className="lp-thread-faint" />
      <path d="M30 93a12 12 0 1 1-11.4 15.7" pathLength={1} />
    </>
  ),
  upload: (
    <>
      <path d="M30 112V94m-7 7 7-7 7 7" pathLength={1} />
      <path d="M16 108v6a3 3 0 0 0 3 3h22a3 3 0 0 0 3-3v-6" pathLength={1} />
    </>
  ),
  graph: (
    <>
      <path d="M8 114h44" pathLength={1} />
      <path d="m10 109 10-8 9 5 9-12 12 7" pathLength={1} />
    </>
  ),
  check: (
    <>
      <circle cx="30" cy="105" r="13" pathLength={1} />
      <path d="m24 105.5 4.2 4.2 8-8.7" pathLength={1} />
    </>
  ),
};

export function Thread({ motif, tone = 'light' }: { motif: Motif; tone?: 'light' | 'dark' }) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, '0px 0px -12% 0px');
  return (
    <div className={`lp-thread lp-thread-${tone}`} ref={ref} data-on={seen} aria-hidden="true">
      <svg viewBox="0 0 60 120" width="60" height="120">
        <path className="lp-thread-line" d="M30 0v86" pathLength={1} />
        <g className="lp-thread-motif">{SHAPES[motif]}</g>
      </svg>
      <span className="lp-thread-spark" />
    </div>
  );
}
