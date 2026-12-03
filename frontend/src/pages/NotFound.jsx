import React from 'react';
import { Link } from 'react-router-dom';
import { Home, LayoutDashboard } from 'lucide-react';
import { LogoMark } from '../components/landing/Logo';

const wrap = {
  position: 'relative', minHeight: '100vh', display: 'flex', flexDirection: 'column',
  alignItems: 'center', justifyContent: 'center', gap: '28px', padding: '24px',
  background: 'radial-gradient(700px 420px at 50% 30%, rgba(201, 154, 74, 0.1), transparent 70%), #101112',
  overflow: 'hidden',
};

const card = {
  padding: '44px 40px', maxWidth: '460px', width: '100%', textAlign: 'center',
  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '14px',
};

export const NotFound = () => (
  <div style={wrap}>
    <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: '10px', color: '#f5f3ef', textDecoration: 'none', fontFamily: "'Manrope', 'Inter', sans-serif", fontWeight: 700, fontSize: '18px' }}>
      <LogoMark size={26} /> CodeReviewAI
    </Link>

    <div className="glass-panel" style={card}>
      <p style={{ fontSize: '13px', fontWeight: 600, letterSpacing: '0.16em', textTransform: 'uppercase', color: '#c99a4a' }}>Error 404</p>
      <h1 style={{ fontFamily: "'Manrope', 'Inter', sans-serif", fontSize: '4.5rem', fontWeight: 800, lineHeight: 1, letterSpacing: '-0.04em', color: '#f2d8b5' }}>404</h1>
      <h2 style={{ fontFamily: "'Manrope', 'Inter', sans-serif", fontSize: '1.4rem', fontWeight: 700, color: '#f5f3ef' }}>Page not found</h2>
      <p style={{ fontSize: '0.95rem', color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: '12px' }}>
        The page you tried to open might have moved, expired, or was entered incorrectly.
      </p>
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' }}>
        <Link to="/app" className="btn btn-primary"><LayoutDashboard size={17} /> Go to dashboard</Link>
        <Link to="/" className="btn btn-secondary"><Home size={17} /> Home</Link>
      </div>
    </div>
  </div>
);

export default NotFound;
