import { ReactNode, useState } from 'react';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { ThemeProvider } from 'next-themes';
import { useLocation, useSearch } from 'wouter';
import { GlobalClinicalAI } from '@/components/GlobalClinicalAI';
import { useStaffAccess } from '@/lib/staff-access';

export function MainLayout({ children, clinicalContextKey = '' }: { children: ReactNode; clinicalContextKey?: string }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [location] = useLocation();
  const search = useSearch();
  const { staff } = useStaffAccess();

  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
      <div className="flex min-h-[100dvh] h-[100dvh] overflow-hidden bg-background">
        <Sidebar open={sidebarOpen} setOpen={setSidebarOpen} />
        <div className="flex flex-1 flex-col overflow-hidden">
          <Header toggleSidebar={() => setSidebarOpen(true)} />
          <main className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8">
            <div className="mx-auto max-w-7xl">
              {children}
            </div>
          </main>
          {!staff.isDemo && <GlobalClinicalAI
            location={location}
            // Shared screens use verified staff home context, not the last
            // specialty visited. This is not an authorization override.
            homeDepartment={staff.department}
            contextKey={JSON.stringify([search, clinicalContextKey, staff.id, staff.role, staff.permissions, staff.activeDepartments])}
          />}
        </div>
      </div>
    </ThemeProvider>
  );
}
