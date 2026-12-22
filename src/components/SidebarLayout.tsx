import { useState, type ReactNode } from 'react';
import { GraduationCap, LogOut, Menu, X } from 'lucide-react';
import type { AuthUser } from '../types';

export interface NavItem {
  id: string;
  label: string;
  icon: typeof GraduationCap;
  group?: string;
}

interface SidebarLayoutProps {
  user: AuthUser;
  navItems: NavItem[];
  activePage: string;
  pageTitle: string;
  onNavigate: (pageId: string) => void;
  onLogout: () => void;
  headerAction?: ReactNode;
  children: ReactNode;
}

export function SidebarLayout({
  user,
  navItems,
  activePage,
  pageTitle,
  onNavigate,
  onLogout,
  headerAction,
  children,
}: SidebarLayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const roleLabel =
    user.role === 'admin' ? 'Administrator' : user.role === 'teacher' ? 'Faculty' : 'Student';

  const todayFormatted = new Date().toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  // Group nav items cleanly while preserving order
  const groups: Array<{ title: string; items: NavItem[] }> = [];
  for (const item of navItems) {
    const groupTitle = item.group || '';
    const last = groups[groups.length - 1];
    if (last && last.title === groupTitle) {
      last.items.push(item);
    } else {
      groups.push({ title: groupTitle, items: [item] });
    }
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white">
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 px-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-700 text-white">
            <GraduationCap className="h-5 w-5" />
          </div>
          <span className="font-display text-sm font-bold text-slate-900 whitespace-nowrap">
            Attendance System
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-4" aria-label="Main navigation">
        {groups.map((grp, gIdx) => (
          <div key={grp.title || gIdx} className="space-y-0.5">
            {grp.title && (
              <div className="px-3 pb-1 text-[11px] font-semibold tracking-wide text-slate-400">
                {grp.title}
              </div>
            )}
            {grp.items.map((item) => {
              const Icon = item.icon;
              const active = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onNavigate(item.id);
                    setMobileOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-[13px] font-medium transition-colors ${
                    active
                      ? 'bg-blue-50 text-blue-700'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? 'text-blue-700' : 'text-slate-400'}`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-slate-200 p-4">
        <div className="mb-3 px-1">
          <div className="truncate text-sm font-semibold text-slate-900">{user.fullName}</div>
          <div className="truncate text-xs text-slate-500">
            {roleLabel}
            {user.usn ? ` · ${user.usn}` : user.facultyId ? ` · ${user.facultyId}` : ''}
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      <aside className="no-print hidden w-64 shrink-0 border-r border-slate-200 lg:sticky lg:top-0 lg:block lg:h-screen">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="no-print fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-64 max-w-[80vw] border-r border-slate-200 shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="print-full flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="truncate font-display text-lg font-bold text-slate-900">{pageTitle}</h1>
          </div>

          <div className="flex shrink-0 items-center gap-4">
            <span className="hidden text-xs text-slate-500 sm:inline whitespace-nowrap">
              {todayFormatted}
            </span>
            {headerAction}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto w-full max-w-[1200px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
