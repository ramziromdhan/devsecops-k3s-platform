import React, { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { SessionBanner } from './SessionBanner';

export const AppLayout: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();

  // Dynamic header titles based on route
  const getPageTitle = (path: string) => {
    switch (path) {
      case '/':
        return 'Overview Dashboard';
      case '/workspace':
        return 'My Documents Workspace';
      case '/upload':
        return 'Secure Upload Workflow';
      case '/download':
        return 'Shared Documents Access';
      case '/profile':
        return 'Identity & Security Profile';
      case '/admin/users':
        return 'Administration: User Access';
      case '/admin/items':
        return 'Administration: Items Audit';
      default:
        return 'DocVault';
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Dark Sidebar */}
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      {/* Main Content Canvas */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <SessionBanner />
        <Header onOpenSidebar={() => setSidebarOpen(true)} title={getPageTitle(location.pathname)} />
        <main className="flex-1 p-6 sm:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
