'use client';

import React from 'react';
import Link from 'next/link';
import { Plus, ArrowRight } from 'lucide-react';

const greeting = () => {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
};

export const WelcomeSection = ({ name }: { name: string }) => (
  <section className="ap-welcome">
    <h1>{greeting()}, {name}</h1>
    <p>Here’s what’s happening with your code today.</p>
    <Link href="/app/review" className="ap-btn ap-btn--primary ap-btn--lg">
      <Plus size={18} /> New Code Review <ArrowRight size={17} />
    </Link>
  </section>
);

export default WelcomeSection;
