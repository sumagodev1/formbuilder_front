import { useRef } from 'react';
import { MARQUEE } from '../content';
import { Icon } from '../icons';
import { scrollToSection, useActive, useMotion } from '../motion';

/* An endless strip of the programmes the platform runs; pauses on hover and keyboard focus. A pick opens that use case. */
export function UseCaseMarquee({ onPick }: { onPick: (tab: string) => void }) {
  const ref = useRef<HTMLElement>(null);
  const active = useActive(ref);
  const { reduced } = useMotion();
  const pick = (tab: string) => {
    onPick(tab);
    scrollToSection('use-cases', reduced);
  };
  const items = (copy: boolean) =>
    MARQUEE.map((m) => (
      <li key={`${copy ? 'b' : 'a'}-${m.label}`} aria-hidden={copy || undefined}>
        <button type="button" className="lp-mq-item" onClick={() => pick(m.tab)} tabIndex={copy ? -1 : 0}>
          <span className="lp-mq-ic">
            <Icon name={m.icon} size={18} />
          </span>
          {m.label}
        </button>
      </li>
    ));
  return (
    <section className="lp-mq" ref={ref} data-run={active} aria-label="What teams run on the platform">
      <div className="lp-mq-track">
        <ul className="lp-mq-row">
          {items(false)}
          {items(true)}
        </ul>
      </div>
    </section>
  );
}
