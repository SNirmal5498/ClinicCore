import {
  BarChart3,
  CalendarDays,
  ClipboardList,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  MoreHorizontal,
  Pill,
  Receipt,
  Stethoscope,
  Users,
  X,
} from 'lucide-react';
import React, { useState } from 'react';
import type { AuthUser, UserRole } from '../types';
import { getRoleLabel } from '../lib/api';
import { PersonAvatar } from './ui/StatusText';

export type NavSection =
  | 'overview'
  | 'appointments'
  | 'patients'
  | 'doctors'
  | 'medical-records'
  | 'prescriptions'
  | 'billing'
  | 'reports';

interface NavItem {
  id: NavSection;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', shortLabel: 'Home', icon: LayoutDashboard, roles: ['admin', 'doctor', 'receptionist'] },
  { id: 'appointments', label: 'Appointments', shortLabel: 'Schedule', icon: CalendarDays, roles: ['admin', 'doctor', 'receptionist'] },
  { id: 'patients', label: 'Patients', shortLabel: 'Patients', icon: Users, roles: ['admin', 'doctor', 'receptionist'] },
  { id: 'doctors', label: 'Doctors & Staff', shortLabel: 'Doctors', icon: Stethoscope, roles: ['admin'] },
  { id: 'medical-records', label: 'Medical Records', shortLabel: 'Records', icon: ClipboardList, roles: ['admin', 'doctor'] },
  { id: 'prescriptions', label: 'Prescriptions', shortLabel: 'Rx', icon: Pill, roles: ['admin', 'doctor'] },
  { id: 'billing', label: 'Billing & Invoices', shortLabel: 'Billing', icon: Receipt, roles: ['admin', 'receptionist'] },
  { id: 'reports', label: 'Reports & Analytics', shortLabel: 'Reports', icon: BarChart3, roles: ['admin'] },
];

export const SECTION_TITLES: Record<NavSection, string> = {
  overview: 'Dashboard Overview',
  appointments: 'Appointments & Schedule',
  patients: 'Patient Directory',
  doctors: 'Doctors & Staff Management',
  'medical-records': 'Medical Records',
  prescriptions: 'Prescriptions',
  billing: 'Billing & Invoices',
  reports: 'Reports & Clinic Analytics',
};

interface LayoutProps {
  user: AuthUser;
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  onSignOut: () => void;
  primaryAction?: {
    label: string;
    onClick: () => void;
  };
  children: React.ReactNode;
}

export function Layout({
  user,
  activeSection,
  onSelectSection,
  onSignOut,
  primaryAction,
  children,
}: LayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const permittedItems = NAV_ITEMS.filter((item) => item.roles.includes(user.role));

  // Role-tailored bottom tab bar for thumb-friendly mobile navigation (max 5 items)
  const mobilePrimaryIds: NavSection[] =
    user.role === 'admin'
      ? ['overview', 'appointments', 'patients', 'billing']
      : user.role === 'doctor'
      ? ['overview', 'appointments', 'patients', 'medical-records', 'prescriptions']
      : ['overview', 'appointments', 'patients', 'billing'];

  const mobileTabs = mobilePrimaryIds
    .map((id) => permittedItems.find((item) => item.id === id))
    .filter((item): item is NavItem => Boolean(item));

  const showMoreTab = user.role === 'admin';

  function handleNavClick(id: NavSection) {
    onSelectSection(id);
    setMobileMenuOpen(false);
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200 pb-safe">
      <div className="flex h-14 lg:h-16 items-center justify-between px-5 lg:px-6 border-b border-slate-200">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <FileText className="h-4 w-4" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            ClinicCore
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation menu"
          className="flex h-11 w-11 -mr-2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4 lg:py-5" aria-label="Primary navigation">
        {permittedItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-indigo-600' : 'text-slate-400'}`} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 p-4">
        <div className="flex items-center gap-3">
          <PersonAvatar name={user.name} avatarUrl={user.avatarUrl} size="md" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-900">{user.name}</p>
            <p className="truncate text-xs text-slate-500">
              {getRoleLabel(user.role)}
              {user.department ? ` · ${user.department}` : ''}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="mt-3 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900"
        >
          <LogOut className="h-3.5 w-3.5 text-slate-500" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64 no-print">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <div
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 h-[100dvh] w-72 max-w-[85vw]">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        {/* Compact Mobile / Desktop Top Bar */}
        <header className="sticky top-0 z-20 flex h-14 lg:h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 backdrop-blur-sm px-3.5 sm:px-6 lg:px-8 no-print">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="flex h-11 w-11 -ml-1.5 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden sm:inline text-slate-400 whitespace-nowrap">ClinicCore</span>
              <span className="hidden sm:inline text-slate-300">/</span>
              <span className="truncate font-display text-sm sm:text-base font-semibold text-slate-900">
                {SECTION_TITLES[activeSection]}
              </span>
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {primaryAction && (
              <button
                type="button"
                onClick={primaryAction.onClick}
                className="min-h-[38px] sm:min-h-[40px] rounded-lg bg-indigo-600 px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium text-white transition-colors hover:bg-indigo-700 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
              >
                {primaryAction.label}
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 px-3.5 pt-4 pb-20 sm:px-6 sm:py-6 lg:px-8 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (Thumb-Zone Navigation, <= 56px height) */}
      <nav
        aria-label="Mobile quick navigation"
        className="fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md lg:hidden pb-safe no-print"
      >
        <div
          className={`grid h-14 items-center ${
            mobileTabs.length + (showMoreTab ? 1 : 0) === 5 ? 'grid-cols-5' : 'grid-cols-4'
          }`}
        >
          {mobileTabs.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`flex h-full min-h-[48px] flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
                  isActive ? 'text-indigo-600' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" />
                <span className="text-[10px] font-medium leading-tight tracking-tight truncate max-w-full">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
          {showMoreTab && (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className={`flex h-full min-h-[48px] flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
                ['doctors', 'medical-records', 'prescriptions', 'reports'].includes(activeSection)
                  ? 'text-indigo-600'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <MoreHorizontal className="h-5 w-5 shrink-0" />
              <span className="text-[10px] font-medium leading-tight tracking-tight">More</span>
            </button>
          )}
        </div>
      </nav>
    </div>
  );
}
