import React from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import Loader from '../components/common/Loader';
import ProtectedRoute from './ProtectedRoute';

// Import pages
import Login from '../pages/Login';
import Register from '../pages/Register';
import Dashboard from '../pages/Dashboard';
import ReviewDetail from '../pages/ReviewDetail';
import NotFound from '../pages/NotFound';
import Landing from '../pages/Landing';
import Overview from '../pages/Overview';

export const AppRoutes = () => {
  const { user, loading } = useAuth();
  const { pathname } = useLocation();

  // The public landing page never waits on the session check.
  if (loading && pathname !== '/') {
    return <Loader fullScreen message="Loading…" />;
  }

  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route
        path="/login"
        element={user ? <Navigate to="/app" replace /> : <Login />}
      />
      <Route
        path="/register"
        element={user ? <Navigate to="/app" replace /> : <Register />}
      />
      <Route element={<ProtectedRoute />}>
        <Route path="/app" element={<Overview />} />
        <Route path="/app/review" element={<Dashboard />} />
        <Route path="/review/:id" element={<ReviewDetail />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
};

export default AppRoutes;
