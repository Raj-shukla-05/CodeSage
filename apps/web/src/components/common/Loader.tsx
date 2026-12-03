'use client';

import React from 'react';

export const Loader = ({ fullScreen = false, message = 'Loading…' }: { fullScreen?: boolean; message?: string }) => {
  const spinner = (
    <div role="status" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '14px', padding: '24px' }}>
      <span style={{
        width: '32px', height: '32px', borderRadius: '50%',
        border: '2.5px solid rgba(255, 255, 255, 0.1)', borderTopColor: '#f2d8b5',
        animation: 'spin 0.8s linear infinite',
      }} />
      <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>{message}</p>
    </div>
  );

  if (!fullScreen) return spinner;

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'grid', placeItems: 'center', background: '#101112' }}>
      {spinner}
    </div>
  );
};

export default Loader;
