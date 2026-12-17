import { Link } from 'react-router-dom';
import type { PlatformInfo } from '../../platform';
import { BrandGlyph } from '../icons';
import { scrollToSection, useMotion } from '../motion';

const LINKS = [
  ['features', 'Features'],
  ['how-it-works', 'How It Works'],
  ['use-cases', 'Use Cases'],
  ['demo', 'Interactive Demo'],
  ['faq', 'FAQ'],
] as const;

/* Product, sections and the platform's own support contact (Super Admin → Platform settings), when it has one. */
export function LandingFooter({ info }: { info: PlatformInfo }) {
  const { reduced } = useMotion();
  return (
    <footer className="lp-foot">
      <div className="lp-wrap lp-foot-in">
        <div className="lp-foot-brand">
          <span className="lp-logo">
            <BrandGlyph size={36} />
            <span className="lp-logo-txt">
              <strong>{info.name}</strong>
              <small>Dynamic Form Builder</small>
            </span>
          </span>
          <p>{info.tagline}. Forms, applications, schedules, roles and dashboards for every programme — in one platform.</p>
        </div>
        <nav className="lp-foot-col" aria-label="Footer">
          <b>Explore</b>
          {LINKS.map(([id, l]) => (
            <a
              key={id}
              href={`#${id}`}
              onClick={(e) => {
                e.preventDefault();
                scrollToSection(id, reduced);
              }}
            >
              {l}
            </a>
          ))}
        </nav>
        <div className="lp-foot-col">
          <b>Workspace</b>
          <Link to="/manage/login">Staff Sign In</Link>
          {info.supportEmail ? <a href={`mailto:${info.supportEmail}`}>{info.supportEmail}</a> : null}
          {info.supportPhone ? <a href={`tel:${info.supportPhone.replace(/[^\d+]/g, '')}`}>{info.supportPhone}</a> : null}
        </div>
      </div>
      <div className="lp-wrap lp-foot-base">
        <span>
          © {new Date().getFullYear()} {info.name}. All rights reserved.
        </span>
        <span>Product demonstrations on this page use sample data.</span>
      </div>
    </footer>
  );
}
