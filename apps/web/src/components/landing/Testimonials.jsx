'use client';

import React from 'react';
import { Quote, Star } from 'lucide-react';
import { Reveal } from './Reveal';
import { TESTIMONIALS } from './data';

export const Testimonials = () => (
  <section className="lp-section lp-testimonials" id="testimonials">
    <div className="lp-container">
      <Reveal className="lp-section__head">
        <p className="lp-eyebrow">Loved by developers</p>
        <h2 className="lp-h2">What Developers Say</h2>
      </Reveal>
      <div className="lp-tgrid">
        {TESTIMONIALS.map((t, i) => (
          <Reveal key={t.name} as="figure" className="lp-card lp-testimonial" delay={i * 90}>
            <Quote size={22} className="lp-gold" fill="currentColor" strokeWidth={0} />
            <blockquote>“{t.quote}”</blockquote>
            <figcaption>
              <span className={`lp-avatar lp-avatar--lg lp-avatar--${i}`}>{t.initials}</span>
              <span>
                <strong>{t.name}</strong>
                <span className="lp-muted">{t.role}, {t.company}</span>
                <span className="lp-stars" aria-label="5 stars">
                  {[0, 1, 2, 3, 4].map((s) => <Star key={s} size={13} fill="currentColor" />)}
                </span>
              </span>
            </figcaption>
          </Reveal>
        ))}
      </div>
    </div>
  </section>
);

export default Testimonials;
