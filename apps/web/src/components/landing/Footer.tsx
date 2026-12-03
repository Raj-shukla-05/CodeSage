'use client';

import React from 'react';
import { Github, Twitter, Linkedin, Youtube } from 'lucide-react';
import { Logo } from './Logo';
import type { LucideIcon } from 'lucide-react';

const COLUMNS = [
  { title: 'Product', links: [['Features', '#features'], ['Code Review', '#showcase'], ['Workflow', '#workflow']] },
  { title: 'Solutions', links: [['Individuals', '#pricing'], ['Teams', '#pricing'], ['Enterprise', '#pricing']] },
  { title: 'Resources', links: [['Customer Stories', '#testimonials'], ['FAQ', '#faq'], ['Support', 'mailto:support@codereview.ai']] },
  { title: 'Pricing', links: [['Free', '#pricing'], ['Pro', '#pricing'], ['Contact Sales', 'mailto:sales@codereview.ai']] },
];

const SOCIAL: [LucideIcon, string][] = [
  [Github, 'GitHub'], [Twitter, 'X'], [Linkedin, 'LinkedIn'], [Youtube, 'YouTube'],
];

export const Footer = () => (
  <footer className="lp-footer">
    <div className="lp-container">
      <div className="lp-footer__top">
        <div className="lp-footer__brand">
          <Logo />
          <p className="lp-muted">Better Code. Faster.</p>
          <div className="lp-social">
            {SOCIAL.map(([Icon, label]) => (
              <a key={label} href="#top" aria-label={label}><Icon size={17} /></a>
            ))}
          </div>
        </div>
        {COLUMNS.map((c) => (
          <div key={c.title} className="lp-footer__col">
            <p>{c.title}</p>
            {c.links.map(([label, href]) => <a key={label} href={href}>{label}</a>)}
          </div>
        ))}
      </div>
      <div className="lp-footer__bottom">
        <span>© {new Date().getFullYear()} CodeSage. All rights reserved.</span>
        <span>
          <a href="#top">Privacy Policy</a>
          <a href="#top">Terms of Service</a>
        </span>
      </div>
    </div>
  </footer>
);

export default Footer;
