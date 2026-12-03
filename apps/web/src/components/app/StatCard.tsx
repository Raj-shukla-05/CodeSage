'use client';

import React, { useId } from 'react';
import { ArrowUp, ArrowDown } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

const Sparkline = ({ points }: { points: number[] }) => {
  const id = useId().replace(/:/g, '');
  const w = 130; const h = 46;
  const max = Math.max(...points); const min = Math.min(...points);
  const xy: [number, number][] = points.map((p, i) => [
    (i / (points.length - 1)) * w,
    h - 4 - ((p - min) / (max - min || 1)) * (h - 10),
  ]);
  // Smooth curve through points (Catmull-Rom → Bézier)
  const d = xy.reduce((acc: string, [x, y], i, a) => {
    if (i === 0) return `M${x},${y}`;
    const [x0, y0] = a[i - 2] || a[i - 1];
    const [x1, y1] = a[i - 1];
    const [x3, y3] = a[i + 1] || [x, y];
    const c1 = [x1 + (x - x0) / 6, y1 + (y - y0) / 6];
    const c2 = [x - (x3 - x1) / 6, y - (y3 - y1) / 6];
    return `${acc} C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${x},${y}`;
  }, '');
  return (
    <svg className="ap-spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <defs>
        <linearGradient id={`f${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c99a4a" stopOpacity=".28" />
          <stop offset="1" stopColor="#c99a4a" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d} L${w},${h} L0,${h} Z`} fill={`url(#f${id})`} />
      <path d={d} fill="none" stroke="#d9ad66" strokeWidth="1.8" strokeLinecap="round" className="ap-spark__line" />
    </svg>
  );
};

export const StatCard = ({ label, value, change, good, icon: Icon, points }: { label: string; value: string; change: number; good: boolean; icon: LucideIcon; points: number[] }) => {
  const Arrow = change >= 0 ? ArrowUp : ArrowDown;
  return (
    <div className="ap-card ap-stat">
      <p className="ap-stat__label"><Icon size={26} strokeWidth={1.5} className="ap-gold" /> {label}</p>
      <p className="ap-stat__value">{value}</p>
      <p className="ap-stat__change">
        <span className={good ? 'ap-up' : 'ap-down'}><Arrow size={14} strokeWidth={2.5} /> {change > 0 ? '+' : ''}{change}%</span>
        vs last month
      </p>
      <Sparkline points={points} />
    </div>
  );
};

export default StatCard;
