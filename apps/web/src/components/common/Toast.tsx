'use client';

import React, { useEffect } from 'react';
import { X, CheckCircle, AlertTriangle, AlertCircle, Info } from 'lucide-react';
import type { ToastType } from '@/types';

export const Toast = ({
  message,
  type = 'info',
  onClose,
  duration = 4000
}: { message: string; type?: ToastType; onClose: () => void; duration?: number }) => {
  useEffect(() => {
    if (!message) return;
    
    const timer = setTimeout(() => {
      onClose();
    }, duration);

    return () => clearTimeout(timer);
  }, [message, duration, onClose]);

  if (!message) return null;

  const getIcon = () => {
    switch (type) {
      case 'success':
        return <CheckCircle size={18} color="#7cc495" />;
      case 'warning':
        return <AlertTriangle size={18} color="#d9a441" />;
      case 'error':
        return <AlertCircle size={18} color="#e0705f" />;
      case 'info':
      default:
        return <Info size={18} color="#c99a4a" />;
    }
  };

  const getBorderColor = () => {
    switch (type) {
      case 'success':
        return 'rgba(124, 196, 149, 0.4)';
      case 'warning':
        return 'rgba(217, 164, 65, 0.4)';
      case 'error':
        return 'rgba(224, 112, 95, 0.4)';
      case 'info':
      default:
        return 'rgba(201, 154, 74, 0.4)';
    }
  };

  return (
    <div 
      className="glass-panel animate-slide-in-right"
      style={{
        position: 'fixed',
        bottom: '24px',
        right: '24px',
        zIndex: 9999,
        background: 'rgba(27, 28, 31, 0.9)',
        borderLeft: `4px solid ${getBorderColor()}`,
        borderRadius: '8px',
        padding: '14px 20px',
        boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.5), 0 0 16px rgba(242, 216, 181, 0.1)',
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        maxWidth: '380px'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center' }}>
        {getIcon()}
      </div>
      <div style={{
        flex: 1,
        fontSize: '0.9rem',
        fontWeight: '500',
        color: '#f5f3ef',
        lineHeight: '1.4'
      }}>
        {message}
      </div>
      <button
        onClick={onClose}
        style={{
          background: 'transparent',
          border: 'none',
          cursor: 'pointer',
          color: '#a5a5a5',
          display: 'flex',
          alignItems: 'center',
          transition: 'color 0.2s'
        }}
        onMouseOver={(e) => e.currentTarget.style.color = '#f5f3ef'}
        onMouseOut={(e) => e.currentTarget.style.color = '#a5a5a5'}
      >
        <X size={16} />
      </button>
    </div>
  );
};

export default Toast;
