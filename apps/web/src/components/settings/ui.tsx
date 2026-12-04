'use client';

import type { ReactNode } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';

/** One settings block: title + explanation on the left, controls on the right. */
export function Section({ title, description, danger, children }: { title: string; description?: ReactNode; danger?: boolean; children: ReactNode }) {
  return (
    <section className={`ap-card ap-set ${danger ? 'ap-set--danger' : ''}`}>
      <div className="ap-set__intro">
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      <div className="ap-set__body">{children}</div>
    </section>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="ap-set__field">
      <span className="ap-set__label">{label}</span>
      {children}
      {hint && <small className="ap-set__hint">{hint}</small>}
    </label>
  );
}

export type Notice = { kind: 'ok' | 'err'; text: string } | null;

export function NoticeLine({ notice }: { notice: Notice }) {
  if (!notice) return null;
  const Icon = notice.kind === 'ok' ? CheckCircle2 : AlertCircle;
  return (
    <p className={`ap-set__notice ap-set__notice--${notice.kind}`} role={notice.kind === 'err' ? 'alert' : 'status'}>
      <Icon size={15} /> {notice.text}
    </p>
  );
}

export const errText = (e: { message?: string } | null | undefined, fallback: string) => e?.message || fallback;
