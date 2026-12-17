import { useEffect, useRef, useState } from 'react';
import { SECURITY_LOG, SECURITY_PERMS, SECURITY_RECORD, SECURITY_ROLES } from '../content';
import { Icon } from '../icons';
import { useActive, useIdle, useMotion, useSteps } from '../motion';

const ROLE_MS = [3800, 3800, 3800] as const;
const PILLARS = ['Project isolation', 'Custom roles', 'Field-level access', 'Sensitive data masking', 'Activity log', 'Two-factor sign-in for staff'];

/* Roles decide what a staff member sees: the same sample record, viewed through three roles. */
export function SecurityShowcase() {
  const ref = useRef<HTMLElement>(null);
  const active = useActive(ref);
  const idle = useIdle(ref, 9000);
  const { isStatic } = useMotion();
  const [auto, setAuto] = useSteps(ROLE_MS, active && idle, 1);
  const [picked, setPicked] = useState<number | null>(null);
  if (picked !== null && idle) setPicked(null);
  const ri = picked ?? auto;
  const role = SECURITY_ROLES[ri]!;
  const [log, setLog] = useState<{ n: number; text: string }[]>(() => [2, 1, 0].map((n) => ({ n, text: SECURITY_LOG[n]! })));
  useEffect(() => {
    if (!active || isStatic) return undefined;
    const t = window.setInterval(() => setLog((l) => [{ n: l[0]!.n + 1, text: SECURITY_LOG[(l[0]!.n + 1) % SECURITY_LOG.length]! }, ...l].slice(0, 4)), 2600);
    return () => window.clearInterval(t);
  }, [active, isStatic]);

  return (
    <section className="lp-sec lp-dark lp-secu-sec" ref={ref} data-run={active} aria-labelledby="lp-secu-title">
      <div className="lp-secu-glow" aria-hidden="true" />
      <div className="lp-wrap">
        <header className="lp-head">
          <p className="lp-kicker">
            <Icon name="shieldCheck" size={15} /> Security & access
          </p>
          <h2 className="lp-h2" id="lp-secu-title">
            Control who can see and manage your data.
          </h2>
          <p className="lp-sub">Each project is sealed off from the others, and inside it every role sees only what it should. Pick a role to see the same record through its eyes.</p>
        </header>
        <ul className="lp-pillars">
          {PILLARS.map((p, i) => (
            <li key={p} style={{ ['--i' as string]: i }}>
              <Icon name="check" size={13} /> {p}
            </li>
          ))}
        </ul>
        <div className="lp-secu">
          <div className="lp-perm">
            <div className="lp-shield" aria-hidden="true">
              <span className="lp-shield-ring" />
              <span className="lp-shield-ring lp-shield-ring-2" />
              <Icon name="shieldCheck" size={46} />
            </div>
            <div className="lp-roles" role="radiogroup" aria-label="Role">
              {SECURITY_ROLES.map((r, i) => (
                <button
                  key={r.id}
                  type="button"
                  role="radio"
                  aria-checked={i === ri}
                  className={i === ri ? 'is-on' : ''}
                  onClick={() => {
                    setPicked(i);
                    setAuto(i);
                  }}
                >
                  <Icon name={r.id === 'admin' ? 'key' : r.id === 'reviewer' ? 'eye' : 'text'} size={15} />
                  {r.name}
                </button>
              ))}
            </div>
            <p className="lp-role-text" key={role.id}>
              {role.text}
            </p>
            <ul className="lp-perms">
              {SECURITY_PERMS.map((p) => {
                const on = role.perms.includes(p.id);
                return (
                  <li key={p.id} className={on ? 'is-on' : ''}>
                    <span className="lp-perm-node">
                      <Icon name={on ? 'check' : 'x'} size={11} />
                    </span>
                    {p.label}
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="lp-rec">
            <div className="lp-rec-h">
              <span>
                <Icon name="doc" size={15} /> Application · sample record
              </span>
              <em>{role.name}</em>
            </div>
            <dl>
              {SECURITY_RECORD.map((f) => {
                const hidden = f.hiddenFor?.includes(role.id);
                const masked = f.sensitive && !role.perms.includes('sensitive');
                const editable = f.editableFor?.includes(role.id);
                return (
                  <div key={f.label} className={`lp-rec-row ${hidden ? 'is-hidden' : ''} ${masked ? 'is-masked' : ''}`}>
                    <dt>
                      {f.label}
                      {f.sensitive ? (
                        <span className="lp-rec-tag">
                          <Icon name="lock" size={10} /> Sensitive
                        </span>
                      ) : null}
                    </dt>
                    <dd>
                      <span className="lp-rec-val" key={`${role.id}-${f.label}`}>
                        {hidden ? (
                          <>
                            <Icon name="eyeOff" size={13} /> Hidden for this role
                          </>
                        ) : masked ? (
                          f.masked
                        ) : (
                          f.value
                        )}
                      </span>
                      {editable && !hidden && !masked ? <em className="lp-rec-edit">Editable</em> : null}
                    </dd>
                  </div>
                );
              })}
            </dl>
            <div className="lp-audit">
              <p>
                <Icon name="activity" size={13} /> Activity log
              </p>
              <ul>
                {log.map((l) => (
                  <li key={l.n}>
                    <span>{l.text}</span>
                    <small>just now</small>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
