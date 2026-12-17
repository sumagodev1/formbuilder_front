import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { usePlatformInfo } from '../platform';
import { Icon } from './icons';
import { MotionProvider, useMotion } from './motion';
import { Navbar } from './sections/Navbar';
import { Hero } from './sections/Hero';
import { UseCaseMarquee } from './sections/Marquee';
import './landing.css';

/*
 * The public homepage (/). Everything here is scoped under `.lp` and loads only on this page. The hero, navigation
 * and use-case strip come first; the rest of the page (the heavier interactive demonstrations) loads right after as
 * its own chunk. The demonstrations use local sample data only: nothing a visitor types is stored or sent.
 */
const BelowFold = lazy(() => import('./Below'));

const FONT_ID = 'lp-font-manrope';

export default function LandingPage() {
  return (
    <MotionProvider>
      <Landing />
    </MotionProvider>
  );
}

function Landing() {
  const info = usePlatformInfo();
  const motion = useMotion();
  /* A use case picked in the strip opens in the gallery (n makes a repeated pick count). */
  const [pick, setPick] = useState<{ id: string; n: number } | null>(null);
  const pickUseCase = useCallback((id: string) => setPick((p) => ({ id, n: (p?.n ?? 0) + 1 })), []);

  useEffect(() => {
    if (document.getElementById(FONT_ID)) return;
    const link = document.createElement('link');
    link.id = FONT_ID;
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Manrope:wght@400..800&display=swap';
    document.head.appendChild(link);
  }, []);

  const cls = ['lp', motion.paused ? 'is-paused' : '', motion.isStatic ? 'is-static' : ''].filter(Boolean).join(' ');
  return (
    <div className={cls}>
      <a className="lp-skip" href="#lp-main">Skip to content</a>
      <Navbar name={info.name} />
      <main id="lp-main">
        <Hero />
        <UseCaseMarquee onPick={pickUseCase} />
        <Suspense fallback={<div className="lp-below-wait" aria-hidden="true" />}>
          <BelowFold info={info} pick={pick} />
        </Suspense>
      </main>
      <FloatingControls />
    </div>
  );
}

/* Back to top, once the hero is out of sight. */
function FloatingControls() {
  const motion = useMotion();
  const [far, setFar] = useState(false);
  useEffect(() => {
    const on = () => setFar(window.scrollY > window.innerHeight * 0.9);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return (
    <div className="lp-float">
      <button
        type="button"
        className={`lp-float-btn lp-totop ${far ? 'is-on' : ''}`}
        onClick={() => window.scrollTo({ top: 0, behavior: motion.reduced ? 'auto' : 'smooth' })}
        aria-label="Back to top"
        tabIndex={far ? 0 : -1}
      >
        <Icon name="arrowUp" size={18} />
      </button>
    </div>
  );
}
