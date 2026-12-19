import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';

/*
 * The landing page's motion rules, in one place:
 *  - every loop runs only while its section is on screen, the tab is visible and the visitor has not paused motion;
 *  - "prefers-reduced-motion" starts the page paused and static (every demo shows a finished, readable state), and the
 *    visitor may still choose to play it;
 *  - loops advance in steps (a re-render per step, not per frame); the movement between steps is CSS transforms and
 *    opacity.
 */
interface MotionState {
  /* The visitor paused motion (or the system asks for reduced motion and they have not chosen to play it). */
  paused: boolean;
  reduced: boolean;
  /* Reduced motion and paused: demos show their finished state, CSS animations are off. */
  isStatic: boolean;
  /* Not paused and the tab is visible. */
  running: boolean;
  toggle: () => void;
}

const MotionCtx = createContext<MotionState>({ paused: false, reduced: false, isStatic: false, running: true, toggle: () => undefined });

const media = (q: string) => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(q) : null);

export function MotionProvider({ children }: { children: ReactNode }) {
  const [reduced, setReduced] = useState(() => media('(prefers-reduced-motion: reduce)')?.matches ?? false);
  const [paused, setPaused] = useState(reduced);
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || document.visibilityState !== 'hidden');

  useEffect(() => {
    const m = media('(prefers-reduced-motion: reduce)');
    if (!m) return undefined;
    const on = () => {
      setReduced(m.matches);
      if (m.matches) setPaused(true);
    };
    m.addEventListener?.('change', on);
    return () => m.removeEventListener?.('change', on);
  }, []);

  useEffect(() => {
    const on = () => setVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);

  const toggle = useCallback(() => setPaused((p) => !p), []);
  const value = useMemo<MotionState>(
    () => ({ paused, reduced, isStatic: paused && reduced, running: !paused && visible, toggle }),
    [paused, reduced, visible, toggle],
  );
  return <MotionCtx.Provider value={value}>{children}</MotionCtx.Provider>;
}

export const useMotion = () => useContext(MotionCtx);

/* Whether the element is on screen (or near it). Without IntersectionObserver (tests, very old browsers): always. */
export function useInView<T extends Element>(ref: RefObject<T>, rootMargin = '0px', threshold = 0): boolean {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return undefined;
    }
    const io = new IntersectionObserver(([e]) => setInView(!!e?.isIntersecting), { rootMargin, threshold });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, rootMargin, threshold]);
  return inView;
}

/* A section's loops run while it is on screen and motion is running. Put `data-run` on the section's root. */
export function useActive<T extends Element>(ref: RefObject<T>, rootMargin = '60px'): boolean {
  const { running } = useMotion();
  const inView = useInView(ref, rootMargin);
  return running && inView;
}

/*
 * A looping sequence of steps with their durations (ms). Re-renders once per step. Stops while `active` is false and
 * resumes the same step. Static (reduced) motion: always `staticStep`, the most explanatory finished state.
 * `durations` must be a stable (module-level) array.
 */
export function useSteps(durations: readonly number[], active: boolean, staticStep = 0): [number, (n: number) => void] {
  const { isStatic } = useMotion();
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!active || isStatic) return undefined;
    const t = window.setTimeout(() => setStep((s) => (s + 1) % durations.length), durations[step] ?? 1000);
    return () => window.clearTimeout(t);
  }, [active, isStatic, step, durations]);
  return [isStatic ? staticStep : step, setStep];
}

/* Text typed one character at a time while `play` is true; resets when `play` turns false. Static motion: all of it. */
export function useTyped(text: string, play: boolean, active: boolean, speed = 45): string {
  const { isStatic } = useMotion();
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!play) setN(0);
  }, [play, text]);
  useEffect(() => {
    if (!play || !active || isStatic || n >= text.length) return undefined;
    const t = window.setTimeout(() => setN((x) => x + 1), speed);
    return () => window.clearTimeout(t);
  }, [play, active, isStatic, n, text.length, speed]);
  if (isStatic) return text;
  return play ? text.slice(0, n) : '';
}

const en = (n: number) => Math.round(n).toLocaleString('en-IN');

/* A number that counts to its new value. Writes the text itself, so counting never re-renders React. */
export function Count({ value, format = en, duration = 900 }: { value: number; format?: (n: number) => string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  const { isStatic, running } = useMotion();
  useLayoutEffect(() => {
    if (ref.current) ref.current.textContent = format(shown.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const from = shown.current;
    if (isStatic || !running || from === value || typeof requestAnimationFrame === 'undefined') {
      shown.current = value;
      el.textContent = format(value);
      return undefined;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / duration);
      const v = from + (value - from) * (1 - Math.pow(1 - p, 3));
      shown.current = v;
      el.textContent = format(v);
      if (p < 1) raf = requestAnimationFrame(tick);
      else shown.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, isStatic, running, format, duration]);
  return <span ref={ref} className="lp-num" />;
}

/* True once the visitor has been idle (no pointer or key in `ref`) for `ms`; false while they interact. */
export function useIdle<T extends HTMLElement>(ref: RefObject<T>, ms: number): boolean {
  const [idle, setIdle] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    let t = 0;
    const busy = () => {
      setIdle(false);
      window.clearTimeout(t);
      t = window.setTimeout(() => setIdle(true), ms);
    };
    const events = ['pointerdown', 'pointermove', 'keydown', 'focusin', 'wheel'] as const;
    events.forEach((e) => el.addEventListener(e, busy, { passive: true }));
    return () => {
      window.clearTimeout(t);
      events.forEach((e) => el.removeEventListener(e, busy));
    };
  }, [ref, ms]);
  return idle;
}

/* Scrolls to a landing section (it may still be loading: waits up to 2 s for it). */
export function scrollToSection(id: string, reduced: boolean) {
  let tries = 0;
  const go = () => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
      const focusable = el.querySelector<HTMLElement>('h2');
      focusable?.setAttribute('tabindex', '-1');
      focusable?.focus({ preventScroll: true });
    } else if (tries++ < 40) window.setTimeout(go, 50);
  };
  go();
}

/* A pointer-following ("magnetic") pull on a desktop control. Off for touch and for reduced motion. */
export function useMagnetic<T extends HTMLElement>(ref: RefObject<T>, strength = 0.28) {
  const { reduced } = useMotion();
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced || !media('(pointer: fine)')?.matches) return undefined;
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const x = e.clientX - (r.left + r.width / 2);
      const y = e.clientY - (r.top + r.height / 2);
      el.style.transform = `translate(${x * strength}px, ${y * strength}px)`;
    };
    const leave = () => {
      el.style.transform = '';
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    return () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
    };
  }, [ref, reduced, strength]);
}

/* Seeded random numbers, so sample data is the same on every visit. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
