'use client';

import React, { useState } from 'react';
import { Plus, ArrowRight } from 'lucide-react';
import { Reveal } from './Reveal';
import { FAQS } from './data';

export const FAQ = () => {
  const [open, setOpen] = useState<number | null>(0);

  return (
    <section className="lp-section lp-faq" id="faq">
      <div className="lp-container lp-faq__grid">
        <Reveal className="lp-faq__intro">
          <p className="lp-eyebrow">FAQ</p>
          <h2 className="lp-h2">Frequently Asked<br />Questions</h2>
          <p className="lp-body">Everything you need to know about CodeSage.</p>
          <a href="mailto:support@codereview.ai" className="lp-btn lp-btn--primary lp-btn--sm">
            Contact Support <ArrowRight size={15} />
          </a>
        </Reveal>

        <Reveal className="lp-accordion" delay={100}>
          {FAQS.map((f, i) => {
            const isOpen = open === i;
            return (
              <div key={f.q} className={`lp-acc ${isOpen ? 'is-open' : ''}`}>
                <h3>
                  <button
                    type="button"
                    id={`faq-q-${i}`}
                    aria-expanded={isOpen}
                    aria-controls={`faq-a-${i}`}
                    onClick={() => setOpen(isOpen ? null : i)}
                  >
                    {f.q}
                    <Plus size={18} className="lp-acc__icon" />
                  </button>
                </h3>
                <div id={`faq-a-${i}`} role="region" aria-labelledby={`faq-q-${i}`} className="lp-acc__panel">
                  <div><p>{f.a}</p></div>
                </div>
              </div>
            );
          })}
        </Reveal>
      </div>
    </section>
  );
};

export default FAQ;
