import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../icons';
import { scrollToSection, useActive, useMotion } from '../motion';

/* The closing call to action: a registration form assembles itself in the background. */
export function FinalCTA() {
  const ref = useRef<HTMLElement>(null);
  const active = useActive(ref);
  const { reduced } = useMotion();
  return (
    <section className="lp-cta" ref={ref} data-run={active} aria-labelledby="lp-cta-title">
      <div className="lp-cta-bg" aria-hidden="true">
        <span className="lp-cta-light" />
        <div className="lp-cta-form">
          <span className="lp-cta-fh" />
          <span className="lp-cta-f" style={{ ['--i' as string]: 0 }} />
          <span className="lp-cta-f" style={{ ['--i' as string]: 1 }} />
          <span className="lp-cta-f lp-cta-f-half" style={{ ['--i' as string]: 2 }} />
          <span className="lp-cta-chk" style={{ ['--i' as string]: 3 }}>
            <Icon name="check" size={12} />
          </span>
          <span className="lp-cta-btn" style={{ ['--i' as string]: 4 }} />
        </div>
        <div className="lp-cta-form lp-cta-form-2">
          <span className="lp-cta-fh" />
          <span className="lp-cta-f" style={{ ['--i' as string]: 0 }} />
          <span className="lp-cta-f lp-cta-f-half" style={{ ['--i' as string]: 1 }} />
          <span className="lp-cta-btn" style={{ ['--i' as string]: 2 }} />
        </div>
      </div>
      <div className="lp-wrap lp-cta-in">
        <h2 className="lp-cta-h" id="lp-cta-title">
          Your next programme starts here.
        </h2>
        <p>Build smarter forms, collect applications and manage every submission from one connected workspace.</p>
        <div className="lp-cta-row">
          <Link className="lp-btn lp-btn-light lp-btn-lg" to="/manage/login">
            Sign in to your workspace <Icon name="arrowRight" size={18} />
          </Link>
          <a
            className="lp-btn lp-btn-outline lp-btn-lg"
            href="#demo"
            onClick={(e) => {
              e.preventDefault();
              scrollToSection('demo', reduced);
            }}
          >
            <Icon name="wand" size={16} /> Explore the Demo
          </a>
        </div>
      </div>
    </section>
  );
}
