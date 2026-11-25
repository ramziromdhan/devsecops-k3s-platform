import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { UserRole } from '../../types/auth';

export interface RoleGuardProps {
  requiredRole: UserRole;
}

export const RoleGuard: React.FC<RoleGuardProps> = ({ requiredRole }) => {
  const { user } = useAuth();

  if (user?.role !== requiredRole) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
};
