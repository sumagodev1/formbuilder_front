import { useState } from 'react';
import { FAQ } from '../content';
import { Icon } from '../icons';

/* Questions and answers, each answer describing what the platform does today. */
export function FAQSection() {
  const [open, setOpen] = useState<number | null>(0);
  const half = Math.ceil(FAQ.length / 2);
  const col = (from: number, to: number) => (
    <div className="lp-faq-col">
      {FAQ.slice(from, to).map((f, k) => {
        const i = from + k;
        const on = open === i;
        return (
          <div className={`lp-faq-item ${on ? 'is-open' : ''}`} key={f.q}>
            <h3>
              <button type="button" aria-expanded={on} aria-controls={`lp-faq-a${i}`} id={`lp-faq-q${i}`} onClick={() => setOpen(on ? null : i)}>
                <span>{f.q}</span>
                <span className="lp-faq-pm" aria-hidden="true">
                  <i />
                  <i />
                </span>
              </button>
            </h3>
            <div className="lp-faq-a" id={`lp-faq-a${i}`} role="region" aria-labelledby={`lp-faq-q${i}`}>
              <div>
                <p>{f.a}</p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
  return (
    <section className="lp-sec lp-faq-sec" id="faq" aria-labelledby="lp-faq-title">
      <div className="lp-wrap">
        <header className="lp-head">
          <p className="lp-kicker">
            <Icon name="chat" size={15} /> FAQ
          </p>
          <h2 className="lp-h2" id="lp-faq-title">
            Questions, answered.
          </h2>
        </header>
        <div className="lp-faq">
          {col(0, half)}
          {col(half, FAQ.length)}
        </div>
      </div>
    </section>
  );
}
