import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { ProtectedRoute } from './components/security/ProtectedRoute';
import { RoleGuard } from './components/security/RoleGuard';
import { AppLayout } from './components/layout/AppLayout';

import { Login } from './pages/Login';
import { Signup } from './pages/Signup';
import { Dashboard } from './pages/Dashboard';
import { MyDocuments } from './pages/MyDocuments';
import { UploadWorkflow } from './pages/UploadWorkflow';
import { SharedDocuments } from './pages/SharedDocuments';
import { Profile } from './pages/Profile';
import { UserManagement } from './pages/admin/UserManagement';
import { AuditItems } from './pages/admin/AuditItems';
import { NotFound } from './pages/NotFound';

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            {/* Public authentication routes */}
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<Signup />} />

            {/* Authenticated workspace routes */}
            <Route element={<ProtectedRoute />}>
              <Route element={<AppLayout />}>
                <Route path="/" element={<Dashboard />} />
                <Route path="/workspace" element={<MyDocuments />} />
                <Route path="/upload" element={<UploadWorkflow />} />
                <Route path="/download" element={<SharedDocuments />} />
                <Route path="/profile" element={<Profile />} />

                {/* Conditional Administrator routes */}
                <Route element={<RoleGuard requiredRole="admin" />}>
                  <Route path="/admin/users" element={<UserManagement />} />
                  <Route path="/admin/items" element={<AuditItems />} />
                </Route>
              </Route>
            </Route>

            {/* Catch-all */}
            <Route path="/404" element={<NotFound />} />
            <Route path="*" element={<Navigate to="/404" replace />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
};

export default App;
