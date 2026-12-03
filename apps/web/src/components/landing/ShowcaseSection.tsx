'use client';

import React from 'react';
import { Check } from 'lucide-react';
import { Reveal } from './Reveal';
import type { ReactNode } from 'react';

export const ShowcaseSection = ({ id, eyebrow, title, description, points, reverse = false, children }: { id: string; eyebrow: string; title: string; description: string; points: string[]; reverse?: boolean; children: ReactNode }) => (
  <section className={`lp-section lp-showcase ${reverse ? 'is-reverse' : ''}`} id={id}>
    <div className="lp-container lp-showcase__grid">
      <Reveal className="lp-showcase__visual">{children}</Reveal>
      <Reveal className="lp-showcase__copy" delay={120}>
        <p className="lp-eyebrow">{eyebrow}</p>
        <h2 className="lp-h2">{title}</h2>
        <p className="lp-body">{description}</p>
        <ul className="lp-checks">
          {points.map((p) => (
            <li key={p}><span className="lp-check"><Check size={12} strokeWidth={3} /></span>{p}</li>
          ))}
        </ul>
      </Reveal>
    </div>
  </section>
);

export default ShowcaseSection;
