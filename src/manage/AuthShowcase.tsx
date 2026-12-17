import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { BrandMark } from '../components/ui';
import { Icon, type IconName } from '../landing/icons';

/*
 * The brand side of the sign-in pages: the platform's name, what it is for, and a small product scene that moves on
 * its own (CSS only, still for reduced motion). It takes the platform's own colours (Super Admin → Platform settings).
 */
const EVENTS: { icon: IconName; title: string; meta: string }[] = [
  { icon: 'inbox', title: 'New application received', meta: 'Registration form · just now' },
  { icon: 'globe', title: 'Form published', meta: 'The new version is live' },
  { icon: 'download', title: 'Export ready', meta: 'Excel file prepared' },
  { icon: 'users', title: 'Reviewer invited', meta: 'Invitation sent' },
];

const POINTS: [IconName, string][] = [
  ['layers', 'One sign-in for every project you work on'],
  ['shieldCheck', 'Roles decide what each person can see and do'],
  ['activity', 'Sign-ins and changes are kept in the activity log'],
];

const css = (vars: Record<string, string | number>) => vars as CSSProperties;

export function AuthShowcase({ name }: { name: string }) {
  return (
    <aside className="sx-aside">
      <div className="sx-aside-bg" aria-hidden="true">
        <span className="sx-orb sx-orb-1" />
        <span className="sx-orb sx-orb-2" />
        <span className="sx-grid" />
      </div>
      <div className="sx-aside-in">
        <div className="sx-aside-top">
          <span className="sx-aside-brand">
            <BrandMark name={name} />
            <span>
              <strong>{name}</strong>
              <small>Dynamic Form Builder</small>
            </span>
          </span>
          <Link className="sx-home" to="/">
            <Icon name="arrowLeft" size={15} />
            <span>Home</span>
          </Link>
        </div>

        <div className="sx-pitch">
          <p className="sx-hero">
            Every programme.
            <br />
            <span>One workspace.</span>
          </p>
          <p className="sx-lead">Build forms, review applications and manage your team, all behind one sign-in.</p>
        </div>

        <div className="sx-visual" aria-hidden="true">
          <div className="sx-glass sx-form">
            <div className="sx-form-h">
              <i />
              <b />
            </div>
            {[0, 1, 2].map((i) => (
              <div className="sx-form-f" key={i} style={css({ '--i': i })}>
                <span />
                <i>
                  <em />
                </i>
              </div>
            ))}
            <div className="sx-form-btn">
              <Icon name="check" size={13} />
            </div>
          </div>
          <div className="sx-glass sx-chart">
            <div className="sx-chart-h">
              <span />
              <b />
            </div>
            <div className="sx-bars">
              {[38, 52, 46, 70, 62, 84, 76].map((h, i) => (
                <i key={i} style={css({ '--h': h / 100, '--i': i })} />
              ))}
            </div>
          </div>
          <div className="sx-toasts">
            {EVENTS.map((e, i) => (
              <div className="sx-toast" key={e.title} style={css({ '--i': i })}>
                <span className="sx-toast-ic">
                  <Icon name={e.icon} size={15} />
                </span>
                <span>
                  <b>{e.title}</b>
                  <small>{e.meta}</small>
                </span>
              </div>
            ))}
          </div>
        </div>

        <ul className="sx-points">
          {POINTS.map(([icon, text]) => (
            <li key={text}>
              <span>
                <Icon name={icon} size={16} />
              </span>
              {text}
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
