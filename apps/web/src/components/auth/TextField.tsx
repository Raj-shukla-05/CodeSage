'use client';

import { useId, type InputHTMLAttributes } from 'react';
import type { LucideIcon } from 'lucide-react';

interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  icon: LucideIcon;
}

/**
 * Icon + input laid out with flexbox inside a bordered box, so the icon can't
 * overlap the text even if a browser extension rewrites the input's padding.
 */
export function TextField({ label, icon: Icon, id, ...inputProps }: TextFieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <div className="field">
      <label htmlFor={inputId} className="field__label">{label}</label>
      <div className="field__box">
        <Icon size={18} className="field__icon" aria-hidden="true" />
        <input id={inputId} className="field__input" {...inputProps} />
      </div>
    </div>
  );
}
