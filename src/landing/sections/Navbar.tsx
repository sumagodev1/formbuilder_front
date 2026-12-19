import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { NAV } from '../content';
import { BrandGlyph, Icon } from '../icons';
import { scrollToSection, useMagnetic, useMotion } from '../motion';

/* Sticky navigation: transparent over the hero, blurred once scrolled; a sliding active-section pill; reading progress. */
export function Navbar({ name }: { name: string }) {
  const { reduced } = useMotion();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const progress = useRef<HTMLDivElement>(null);
  const links = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const cta = useRef<HTMLAnchorElement>(null);
  useMagnetic(cta, 0.22);

  useEffect(() => {
    let raf = 0;
    const measure = () => {
      raf = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const p = max > 0 ? Math.min(1, window.scrollY / max) : 0;
      if (progress.current) progress.current.style.transform = `scaleX(${p})`;
      setScrolled(window.scrollY > 12);
    };
    const on = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', on);
      window.removeEventListener('resize', on);
    };
  }, []);

  /* The section in the middle band of the viewport is the active one; sections below the fold arrive a moment later. */
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const ids = NAV.map((n) => n.id) as string[];
    const shown = new Map<string, boolean>();
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => shown.set(e.target.id, e.isIntersecting));
        setActive(ids.find((id) => shown.get(id)) ?? null);
      },
      { rootMargin: '-42% 0px -52% 0px' },
    );
    const watched = new Set<string>();
    let timer = 0;
    const attach = () => {
      ids.forEach((id) => {
        const el = document.getElementById(id);
        if (el && !watched.has(id)) {
          io.observe(el);
          watched.add(id);
        }
      });
      if (watched.size < ids.length) timer = window.setTimeout(attach, 400);
    };
    attach();
    return () => {
      window.clearTimeout(timer);
      io.disconnect();
    };
  }, []);

  useLayoutEffect(() => {
    const place = () => {
      const p = pill.current;
      const box = links.current;
      if (!p || !box) return;
      const a = active ? box.querySelector<HTMLElement>(`[data-nav="${active}"]`) : null;
      if (!a) {
        p.style.opacity = '0';
        return;
      }
      p.style.opacity = '1';
      p.style.width = `${a.offsetWidth}px`;
      p.style.transform = `translateX(${a.offsetLeft}px)`;
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [active]);

  useEffect(() => {
    if (!open) return undefined;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open]);

  const go = (id: string) => (e: MouseEvent) => {
    e.preventDefault();
    setOpen(false);
    scrollToSection(id, reduced);
  };

  return (
    <header className={`lp-nav ${scrolled ? 'is-scrolled' : ''} ${open ? 'is-open' : ''}`}>
      <div className="lp-nav-in lp-wrap">
        <a
          className="lp-logo"
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setOpen(false);
            window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
          }}
        >
          <BrandGlyph size={34} />
          <span className="lp-logo-txt">
            <strong>{name}</strong>
            <small>Dynamic Form Builder</small>
          </span>
        </a>
        <nav className="lp-nav-links" aria-label="Homepage sections">
          <div className="lp-nav-track" ref={links}>
            <span className="lp-nav-pill" ref={pill} aria-hidden="true" />
            {NAV.map((n) => (
              <a key={n.id} href={`#${n.id}`} data-nav={n.id} className={active === n.id ? 'is-active' : ''} aria-current={active === n.id ? 'true' : undefined} onClick={go(n.id)}>
                {n.label}
              </a>
            ))}
          </div>
        </nav>
        <div className="lp-nav-end">
          <Link ref={cta} className="lp-btn lp-btn-dark lp-btn-sm lp-magnet" to="/manage/login">
            Staff Sign In <Icon name="arrowRight" size={15} />
          </Link>
          <button type="button" className="lp-burger" aria-expanded={open} aria-controls="lp-mobile-menu" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen((o) => !o)}>
            <span />
            <span />
            <span />
          </button>
        </div>
      </div>
      <div id="lp-mobile-menu" className="lp-sheet">
        <nav aria-label="Homepage sections" className="lp-wrap">
          {NAV.map((n, i) => (
            <a key={n.id} href={`#${n.id}`} onClick={go(n.id)} style={{ ['--i' as string]: i }}>
              {n.label}
              <Icon name="arrowRight" size={16} />
            </a>
          ))}
          <Link className="lp-btn lp-btn-primary" to="/manage/login" style={{ ['--i' as string]: NAV.length }}>
            Staff Sign In
          </Link>
        </nav>
      </div>
      <div className="lp-progress" aria-hidden="true">
        <div ref={progress} />
      </div>
    </header>
  );
}
