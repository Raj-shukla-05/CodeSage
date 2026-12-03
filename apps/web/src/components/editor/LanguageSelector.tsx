'use client';

import React from 'react';
import { Terminal } from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '../../utils/constants';

export const LanguageSelector = ({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled?: boolean }) => {
  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: '10px'
    }}>
      <Terminal size={16} color="var(--primary)" style={{
        filter: 'drop-shadow(0 0 4px rgba(242, 216, 181, 0.4))'
      }} />
      
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className="custom-input"
        style={{
          width: '160px',
          padding: '8px 12px 8px 12px',
          fontSize: '0.85rem',
          fontWeight: '500',
          cursor: 'pointer',
          borderRadius: '6px',
          background: 'rgba(27, 28, 31, 0.7)'
        }}
      >
        {SUPPORTED_LANGUAGES.map((lang) => (
          <option key={lang.value} value={lang.value} style={{
            background: '#1b1c1f',
            color: '#f5f3ef'
          }}>
            {lang.label}
          </option>
        ))}
      </select>
    </div>
  );
};

export default LanguageSelector;
