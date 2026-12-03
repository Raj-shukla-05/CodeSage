'use client';

import React from 'react';
import { ArrowRight } from 'lucide-react';
import { Reveal } from './Reveal';
import { FEATURES } from './data';

export const Features = () => (
  <section className="lp-section lp-features" id="features">
    <div className="lp-container lp-features__grid">
      <Reveal className="lp-features__intro">
        <p className="lp-eyebrow">Why choose CodeSage</p>
        <h2 className="lp-h2">
          Build Better
          <br />
          with <span className="lp-gold">AI-Powered Insights</span>
        </h2>
        <p className="lp-body">
          From catching bugs to suggesting improvements, CodeSage helps you write
          cleaner, safer, and more efficient code.
        </p>
        <a href="#showcase" className="lp-btn lp-btn--primary">
          Explore Features <ArrowRight size={16} />
        </a>
      </Reveal>

      <div className="lp-cards">
        {FEATURES.map(({ icon: Icon, title, desc }, i) => (
          <Reveal key={title} className="lp-card lp-feature" delay={i * 70}>
            <span className="lp-feature__icon"><Icon size={26} strokeWidth={1.6} /></span>
            <h3>{title}</h3>
            <p>{desc}</p>
          </Reveal>
        ))}
      </div>
    </div>
  </section>
);

export default Features;
