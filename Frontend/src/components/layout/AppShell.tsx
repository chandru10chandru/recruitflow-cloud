import { UserButton } from '@clerk/react';
import {
  Briefcase,
  Building2,
  ClipboardList,
  ExternalLink,
  FileCheck2,
  LayoutDashboard,
  Menu,
  Settings,
  ShieldCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import * as React from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useOrg } from '../../context/OrgContext.js';
import { cn } from '../../lib/utils.js';
import { Badge } from '../ui/Badge.js';

export function RecruitFlowMark({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="11" fill="#5b7cf0" />
      <path
        d="M5.5 10.2c2.2-1.5 4.4-1.5 6.5 0s4.3 1.5 6.5 0M5.5 14.2c2.2-1.5 4.4-1.5 6.5 0s4.3 1.5 6.5 0"
        stroke="#fff"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function AppShell() {
  const { activeOrg, activeRole, me, switchOrganization } = useOrg();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const location = useLocation();

  React.useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const navItems = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, show: true },
    { to: '/jobs', label: 'Jobs', icon: Briefcase, show: true },
    { to: '/applications', label: 'Applications', icon: FileCheck2, show: true },
    { to: '/candidates', label: 'Candidates', icon: Users, show: true },
    {
      to: '/team',
      label: 'Team',
      icon: UserCog,
      show: activeRole === 'OWNER' || activeRole === 'ADMIN' || activeRole === 'RECRUITER',
    },
    {
      to: '/settings/organization',
      label: 'Organization',
      icon: Building2,
      show: activeRole === 'OWNER' || activeRole === 'ADMIN',
    },
    {
      to: '/audit-logs',
      label: 'Audit Logs',
      icon: ShieldCheck,
      show: activeRole === 'OWNER',
    },
    { to: '/settings/account', label: 'Account', icon: Settings, show: true },
  ].filter((item) => item.show);

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-6">
        <div className="flex items-center justify-between px-2 pt-1">
          <Link to="/dashboard" className="flex items-center gap-2.5 font-semibold text-slate-900">
            <RecruitFlowMark className="h-6 w-6" />
            <span className="text-lg tracking-tight">RecruitFlow</span>
          </Link>
        </div>

        {me && me.memberships.length > 1 ? (
          <div className="px-1">
            <label className="block text-[11px] font-medium uppercase tracking-wider text-slate-400 mb-1">
              Workspace
            </label>
            <select
              value={activeOrg?._id ?? ''}
              onChange={(e) => switchOrganization(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800"
            >
              {me.memberships.map((m) => (
                <option key={m._id} value={m.organizationId}>
                  {m.organization?.name ?? m.organizationId} ({m.role})
                </option>
              ))}
            </select>
          </div>
        ) : (
          activeOrg && (
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5">
              <div className="text-xs font-semibold text-slate-900 truncate">{activeOrg.name}</div>
              <div className="mt-1 flex items-center gap-2">
                <Badge tone="indigo">{activeRole ?? 'MEMBER'}</Badge>
              </div>
            </div>
          )
        )}

        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-[#0b1d3a] text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      <div className="space-y-2 border-t border-slate-200 pt-4">
        <Link
          to="/careers"
          className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <span className="flex items-center gap-2">
            <ClipboardList className="h-3.5 w-3.5 text-indigo-600" />
            Public Careers Portal
          </span>
          <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
        </Link>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50/60 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 bg-white">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-64 bg-white h-full shadow-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white/90 px-4 sm:px-6 backdrop-blur-sm">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:block text-sm text-slate-500">
              {activeOrg ? (
                <span>
                  Organization: <strong className="text-slate-900">{activeOrg.name}</strong>
                </span>
              ) : (
                'Workspace'
              )}
            </div>
          </div>

          <div className="flex items-center gap-3">
            {activeRole && <Badge tone="slate">{activeRole}</Badge>}
            <UserButton />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
