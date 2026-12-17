import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { HERO } from '../content';
import { Icon } from '../icons';
import { scrollToSection, useActive, useMotion } from '../motion';
import { FormBuilderAnimation } from './HeroDemo';

export function Hero() {
  const ref = useRef<HTMLElement>(null);
  const active = useActive(ref, '0px');
  const { reduced } = useMotion();
  return (
    <section className="lp-hero" id="top" ref={ref} data-run={active} aria-labelledby="lp-hero-title">
      <div className="lp-hero-bg" aria-hidden="true">
        <div className="lp-aurora lp-aurora-1" />
        <div className="lp-aurora lp-aurora-2" />
        <div className="lp-aurora lp-aurora-3" />
        <div className="lp-gridbg" />
      </div>
      <div className="lp-wrap lp-hero-in">
        <div className="lp-hero-copy">
          <p className="lp-eyebrow">
            <span className="lp-eyebrow-dot" />
            {HERO.eyebrow}
          </p>
          <h1 className="lp-h1" id="lp-hero-title">
            {HERO.lines.map((l, i) => (
              <span className="lp-h1-line" key={l.key} style={{ ['--i' as string]: i }}>
                {l.lead}
                <span className={`lp-kw lp-kw-${i}`}>
                  {l.key}
                  <svg className="lp-kw-line" viewBox="0 0 200 14" preserveAspectRatio="none" aria-hidden="true">
                    <path d="M3 10C48 3 132 2 197 7" />
                  </svg>
                </span>
              </span>
            ))}
          </h1>
          <p className="lp-lead">{HERO.text}</p>
          <div className="lp-cta-row">
            <Link className="lp-btn lp-btn-primary lp-btn-lg" to="/manage/login">
              Sign in to your workspace <Icon name="arrowRight" size={18} />
            </Link>
            <a
              className="lp-btn lp-btn-ghost lp-btn-lg"
              href="#how-it-works"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('how-it-works', reduced);
              }}
            >
              <Icon name="play" size={14} /> See How It Works
            </a>
          </div>
          <ul className="lp-caps" aria-label="Highlights">
            {HERO.capabilities.map((c) => (
              <li key={c}>
                <Icon name="checkCircle" size={17} />
                {c}
              </li>
            ))}
          </ul>
        </div>
        <div className="lp-hero-demo">
          <FormBuilderAnimation />
        </div>
      </div>
    </section>
  );
}
