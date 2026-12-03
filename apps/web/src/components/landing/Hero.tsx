'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, Play, Star, Trophy, ChevronRight } from 'lucide-react';
import { HeroMockup } from './HeroMockup';

const AVATARS = ['AM', 'PS', 'RK', 'NV'];

export const Hero = () => (
  <section className="lp-hero" id="top">
    <div className="lp-container lp-hero__grid">
      <div className="lp-hero__copy lp-enter">
        <a href="#testimonials" className="lp-badge">
          <Trophy size={15} />
          <span className="lp-badge__muted">Product Hunt</span>
          <span className="lp-badge__sep" />
          <strong>#1 Product of the Day</strong>
          <ChevronRight size={15} />
        </a>

        <h1 className="lp-hero__title">
          AI-Powered
          <br />
          <span className="lp-gold">Code</span> Reviews
        </h1>

        <p className="lp-hero__lead">
          Get instant, intelligent feedback on your code.{' '}
          <br className="lp-br" />
          Find bugs, improve quality, and write better code — faster.
        </p>

        <div className="lp-hero__ctas">
          <Link href="/register" className="lp-btn lp-btn--primary lp-btn--lg">
            Start Reviewing Free <ArrowRight size={17} />
          </Link>
          <a href="#showcase" className="lp-btn lp-btn--outline lp-btn--lg">
            <span className="lp-play"><Play size={11} fill="currentColor" /></span> Watch Demo
          </a>
        </div>

        <div className="lp-proof">
          <div className="lp-avatars">
            {AVATARS.map((a, i) => (
              <span key={a} className={`lp-avatar lp-avatar--${i}`}>{a}</span>
            ))}
          </div>
          <div className="lp-stars" aria-label="Rated 5 out of 5">
            {[0, 1, 2, 3, 4].map((i) => <Star key={i} size={15} fill="currentColor" />)}
          </div>
          <span className="lp-proof__text">Trusted by 500,000+ developers worldwide</span>
        </div>
      </div>

      <div className="lp-hero__visual lp-enter lp-enter--delay">
        <div className="lp-hero__glow" aria-hidden="true" />
        <HeroMockup />
      </div>
    </div>
  </section>
);

export default Hero;
