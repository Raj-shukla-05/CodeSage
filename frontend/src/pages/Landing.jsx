import React, { useEffect } from 'react';
import '../styles/landing.css';
import { Navbar } from '../components/landing/Navbar';
import { Hero } from '../components/landing/Hero';
import { LogoStrip } from '../components/landing/LogoStrip';
import { Features } from '../components/landing/Features';
import { ShowcaseSection } from '../components/landing/ShowcaseSection';
import { ReviewMockup } from '../components/landing/ReviewMockup';
import { PullRequestMockup } from '../components/landing/PullRequestMockup';
import { Testimonials } from '../components/landing/Testimonials';
import { Pricing } from '../components/landing/Pricing';
import { FAQ } from '../components/landing/FAQ';
import { Footer } from '../components/landing/Footer';
import { SHOWCASE_POINTS, WORKFLOW_POINTS } from '../components/landing/data';

export const Landing = () => {
  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'CodeReviewAI — AI-Powered Code Reviews';
    document.documentElement.classList.add('lp-smooth');
    return () => {
      document.title = prevTitle;
      document.documentElement.classList.remove('lp-smooth');
    };
  }, []);

  return (
    <div className="lp">
      <div className="lp-bg" aria-hidden="true">
        <span className="lp-arc lp-arc--1" />
        <span className="lp-arc lp-arc--2" />
        <span className="lp-arc lp-arc--3" />
      </div>
      <Navbar />
      <main>
        <Hero />
        <LogoStrip />
        <Features />
        <ShowcaseSection
          id="showcase"
          eyebrow="Smarter reviews"
          title="Understand. Fix. Ship."
          description="Get clear, actionable feedback with context-aware suggestions, code examples, and severity levels — so you can fix issues with confidence."
          points={SHOWCASE_POINTS}
        >
          <ReviewMockup />
        </ShowcaseSection>
        <ShowcaseSection
          id="workflow"
          eyebrow="Built for pull requests"
          title="Review. Apply. Merge."
          description="CodeReviewAI lives where your team already works — reviewing every pull request, flagging risky changes, and turning suggestions into one-click fixes."
          points={WORKFLOW_POINTS}
          reverse
        >
          <PullRequestMockup />
        </ShowcaseSection>
        <Testimonials />
        <Pricing />
        <FAQ />
      </main>
      <Footer />
    </div>
  );
};

export default Landing;
