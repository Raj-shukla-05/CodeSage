'use client';

import type { ButtonHTMLAttributes } from 'react';
import type { LucideIcon } from 'lucide-react';

type Variant = 'primary' | 'secondary' | 'danger';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  loading?: boolean;
  icon?: LucideIcon | null;
}

export function Button({
  children,
  type = 'button',
  variant = 'primary',
  disabled = false,
  loading = false,
  icon: Icon = null,
  className = '',
  ...props
}: ButtonProps) {
  return (
    <button type={type} disabled={disabled || loading} className={`btn btn-${variant} ${className}`} {...props}>
      {loading ? (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
          <span className="btn-spinner" aria-hidden="true" />
          Working…
        </span>
      ) : (
        <>
          {Icon && <Icon size={18} />}
          {children}
        </>
      )}
    </button>
  );
}

export default Button;
