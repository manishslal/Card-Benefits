import React from 'react';
import { createRoot } from 'react-dom/client';
import DashboardPage from '../../../src/app/dashboard/page';
import DashboardLayout from '../../../src/app/dashboard/layout';
import { ThemeProvider } from '../../../src/shared/components/providers/ThemeProvider';
import { Toaster } from '../../../src/shared/components/ui/toaster';
import '../../../src/styles/globals.css';

// The dashboard is the actual application component. API calls are intercepted
// by Playwright in each test; this server never connects to the app/database.
createRoot(document.getElementById('root')!).render(
  <ThemeProvider defaultTheme="system"><DashboardLayout><DashboardPage /></DashboardLayout><Toaster /></ThemeProvider>,
);
