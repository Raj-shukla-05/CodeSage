'use client';

import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import Button from './Button';
import type { ReactNode } from 'react';

export const Modal = ({
  isOpen,
  onClose,
  title,
  children,
  confirmText = 'Confirm',
  onConfirm = null,
  confirmVariant = 'primary',
  loading = false
}: { isOpen: boolean; onClose: () => void; title: string; children: ReactNode; confirmText?: string; onConfirm?: (() => void) | null; confirmVariant?: 'primary' | 'secondary' | 'danger'; loading?: boolean }) => {
  // Prevent background scroll when open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      width: '100vw',
      height: '100vh',
      zIndex: 999,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '16px'
    }}>
      <div 
        onClick={onClose}
        style={{
          position: 'absolute',
          width: '100%',
          height: '100%',
          background: 'rgba(10, 10, 11, 0.7)',
          backdropFilter: 'blur(8px)',
          transition: 'all 0.3s'
        }}
      />
      <div 
        className="glass-panel animate-fade-in"
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: '500px',
          background: 'rgba(27, 28, 31, 0.85)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.6), 0 0 24px rgba(242, 216, 181, 0.1)',
          borderRadius: '12px',
          zIndex: 1000,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column'
        }}
      >
        <div style={{
          padding: '16px 20px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}>
          <h3 style={{
            fontSize: '1.2rem',
            fontWeight: '600',
            fontFamily: 'var(--font-sans)',
            color: '#f5f3ef'
          }}>{title}</h3>
          
          <button 
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--text-secondary)',
              transition: 'color 0.2s'
            }}
            onMouseOver={(e) => e.currentTarget.style.color = '#f5f3ef'}
            onMouseOut={(e) => e.currentTarget.style.color = 'var(--text-secondary)'}
          >
            <X size={20} />
          </button>
        </div>
        <div style={{
          padding: '20px',
          fontSize: '0.95rem',
          color: 'var(--text-secondary)',
          lineHeight: '1.5'
        }}>
          {children}
        </div>
        <div style={{
          padding: '16px 20px',
          borderTop: '1px solid rgba(255, 255, 255, 0.06)',
          background: 'rgba(20, 21, 23, 0.3)',
          display: 'flex',
          justifyContent: 'flex-end',
          gap: '12px'
        }}>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          {onConfirm && (
            <Button 
              variant={confirmVariant} 
              onClick={onConfirm} 
              loading={loading}
            >
              {confirmText}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};

export default Modal;
