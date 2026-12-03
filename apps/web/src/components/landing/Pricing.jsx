'use client';

import React from 'react';
import Link from 'next/link';
import { Check } from 'lucide-react';
import { Reveal } from './Reveal';
import { PLANS } from './data';

export const Pricing = () => (
  <section className="lp-section lp-pricing" id="pricing">
    <div className="lp-container">
      <Reveal className="lp-section__head">
        <p className="lp-eyebrow">Simple, transparent pricing</p>
        <h2 className="lp-h2">Plans for Every Developer</h2>
      </Reveal>
      <div className="lp-plans">
        {PLANS.map((p, i) => (
          <Reveal key={p.name} className={`lp-card lp-plan ${p.featured ? 'is-featured' : ''}`} delay={i * 90}>
            {p.featured && <span className="lp-plan__badge">Most Popular</span>}
            <h3>{p.name}</h3>
            <p className="lp-muted">{p.tagline}</p>
            <p className="lp-plan__price">
              {p.price}{p.period && <span>{p.period}</span>}
            </p>
            <ul>
              {p.features.map((f) => <li key={f}><Check size={15} /> {f}</li>)}
            </ul>
            {p.name === 'Enterprise' ? (
              <a href="mailto:sales@codereview.ai" className="lp-btn lp-btn--outline lp-btn--block">{p.cta}</a>
            ) : (
              <Link href="/register" className="lp-btn lp-btn--primary lp-btn--block">{p.cta}</Link>
            )}
          </Reveal>
        ))}
      </div>
    </div>
  </section>
);

export default Pricing;
