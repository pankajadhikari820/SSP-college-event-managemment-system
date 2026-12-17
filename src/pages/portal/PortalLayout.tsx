import React, { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  BarChart3,
  Bell,
  Building2,
  Calendar,
  FileSearch,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  QrCode,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { SspLogo } from '../../components/SspLogo';
import { Button, Modal, SelectInput } from '../../components/ui/primitives';
import { useAuth } from '../../lib/authContext';
import { apiFetch } from '../../lib/api';
import { formatISTDateTime } from '../../shared/ist';
import type { NotificationItem } from '../../shared/types';

export function PortalLayout({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { me, activeWorkspace, setActiveWorkspaceId, refreshMe, signOut } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false,
  );
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const handleResize = (e: MediaQueryListEvent) => {
      setSidebarCollapsed(!e.matches);
    };
    mq.addEventListener('change', handleResize);
    return () => mq.removeEventListener('change', handleResize);
  }, []);

  const notificationsQuery = useQuery({
    queryKey: ['portal-notifications'],
    enabled: notifOpen && Boolean(me),
    queryFn: () => apiFetch<{ notifications: NotificationItem[] }>('/api/notifications'),
  });

  if (!me) return null;

  const { profile, workspaces, unreadNotifications } = me;
  const isStudent = profile.role === 'student';
  const canViewAnalytics =
    profile.role === 'admin' ||
    profile.role === 'teacher' ||
    workspaces.some((w) => w.permissions.includes('view_reports'));

  const navItems = [
    { to: '/portal', label: 'Dashboard', icon: LayoutDashboard, show: true },
    { to: '/portal/users', label: 'Users & CSV', icon: Users, show: profile.role === 'admin' },
    { to: '/portal/clubs', label: 'Clubs', icon: Building2, show: true },
    { to: '/portal/events', label: 'Events', icon: Calendar, show: true },
    { to: '/portal/attendance', label: 'Attendance', icon: QrCode, show: true },
    { to: '/portal/activity-profile', label: 'Activity Profile', icon: FileSearch, show: true },
    { to: '/portal/certificates', label: 'Certificates', icon: Award, show: true },
    { to: '/portal/announcements', label: 'Announcements', icon: Megaphone, show: true },
    { to: '/portal/analytics', label: 'Analytics', icon: BarChart3, show: canViewAnalytics },
    { to: '/portal/audit-logs', label: 'Audit Logs', icon: ShieldAlert, show: profile.role === 'admin' },
  ].filter((item) => item.show);

  const studentBottomNav = [
    { to: '/portal', label: 'Home', icon: LayoutDashboard },
    { to: '/portal/clubs', label: 'Clubs', icon: Building2 },
    { to: '/portal/events', label: 'Events', icon: Calendar },
    { to: '/portal/attendance', label: 'Check-In', icon: QrCode },
    { to: '/portal/certificates', label: 'Certs', icon: Award },
  ];

  const markAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['portal-notifications'] }),
      refreshMe(),
    ]);
  };

  const openNotification = async (item: NotificationItem) => {
    if (!item.read) {
      await apiFetch(`/api/notifications/${item.id}/read`, { method: 'PATCH' });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['portal-notifications'] }),
        refreshMe(),
      ]);
    }
    setNotifOpen(false);
    if (item.link) {
      navigate(item.link);
    }
  };

  const renderSidebar = (isMobileDrawer: boolean) => {
    const isCollapsed = !isMobileDrawer && sidebarCollapsed;
    return (
      <div className="flex flex-col h-full bg-[#312E81] text-indigo-100 border-r border-indigo-900/80">
        <div
          className={`h-16 flex items-center border-b border-indigo-900/80 ${
            isCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <Link to="/" className="flex items-center gap-2.5 min-w-0">
            <SspLogo className="w-8 h-8 shrink-0" />
            {!isCollapsed && (
              <div className="min-w-0">
                <span className="text-sm font-bold tracking-tight text-white block truncate">
                  SSP Portal
                </span>
                <span className="text-xs font-medium text-indigo-200/80 block truncate">
                  Campus ERP
                </span>
              </div>
            )}
          </Link>
          {isMobileDrawer ? (
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-indigo-200 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white cursor-pointer"
              aria-label="Close sidebar"
              title="Close sidebar"
            >
              <X className="w-5 h-5" />
            </button>
          ) : (
            !isCollapsed && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(true)}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-indigo-200 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white cursor-pointer"
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
              >
                <PanelLeftClose className="w-5 h-5" />
              </button>
            )
          )}
        </div>

        {/* Club Workspace Switcher for Student Officers */}
        {!isCollapsed && profile.role === 'student' && workspaces.length > 0 && (
          <div className="p-3 border-b border-indigo-900/80 bg-indigo-950/35">
            <label
              htmlFor={isMobileDrawer ? 'workspace-switcher-mobile' : 'workspace-switcher'}
              className="block text-xs font-medium text-[#D4A017] mb-1.5"
            >
              Club Workspace
            </label>
            <SelectInput
              id={isMobileDrawer ? 'workspace-switcher-mobile' : 'workspace-switcher'}
              value={activeWorkspace?.clubId ?? ''}
              onChange={(e) => setActiveWorkspaceId(e.target.value || null)}
              className="bg-indigo-950 text-white border-indigo-700"
            >
              <option value="">Student Personal View</option>
              {workspaces.map((w) => (
                <option key={w.clubId} value={w.clubId}>
                  {w.clubName} ({w.positionTitle})
                </option>
              ))}
            </SelectInput>
          </div>
        )}

        <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-1" aria-label="Portal navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/portal'}
                title={isCollapsed ? item.label : undefined}
                aria-label={item.label}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `min-h-[44px] flex items-center ${isCollapsed ? 'justify-center px-2' : 'gap-3 px-3'} py-2.5 rounded-xl text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                    isActive
                      ? 'bg-[#4F46E5] text-white shadow-xs'
                      : 'text-indigo-100/90 hover:bg-white/10 hover:text-white'
                  }`
                }
              >
                <Icon className="w-5 h-5 shrink-0" />
                {!isCollapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-indigo-900/80 space-y-2.5">
          {isCollapsed ? (
            <button
              type="button"
              onClick={() => void signOut().then(() => navigate('/login'))}
              title="Sign Out"
              aria-label="Sign Out"
              className="w-full min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-indigo-100 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white cursor-pointer"
            >
              <LogOut className="w-5 h-5" />
            </button>
          ) : (
            <>
              <div className="px-2">
                <p className="text-xs font-semibold text-white truncate">{profile.name}</p>
                <p className="text-xs text-indigo-200/85 capitalize truncate">
                  {profile.role}
                  {profile.studentId ? ` · ${profile.studentId}` : ''}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="w-full bg-transparent border-indigo-400/40 text-indigo-50 hover:bg-white/10"
                onClick={() => void signOut().then(() => navigate('/login'))}
              >
                <LogOut className="w-4 h-4 shrink-0" />
                Sign Out
              </Button>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A]">
      {/* Tablet (collapsible) & Laptop (full/collapsible) Sidebar */}
      <aside
        className={`hidden md:block shrink-0 sticky top-0 h-screen transition-all duration-200 ${
          sidebarCollapsed ? 'w-[76px]' : 'w-64'
        }`}
      >
        {renderSidebar(false)}
      </aside>

      {/* Mobile Drawer Sidebar Overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="w-72 max-w-[85vw] h-full shadow-xl">{renderSidebar(true)}</div>
          <div
            className="flex-1 bg-slate-950/50"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200/90 px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="md:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-[#0F172A] hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] shrink-0 cursor-pointer"
              aria-label="Open navigation menu"
              title="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            {sidebarCollapsed && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                className="hidden md:inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-[#64748B] hover:bg-slate-100 hover:text-[#312E81] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] shrink-0 cursor-pointer"
                aria-label="Expand sidebar"
                title="Expand sidebar"
              >
                <PanelLeftOpen className="w-5 h-5" />
              </button>
            )}
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-[#312E81] truncate">{title}</h1>
              {subtitle && (
                <p className="hidden sm:block text-xs text-[#64748B] truncate">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {actions && <div className="hidden sm:flex items-center gap-2.5">{actions}</div>}
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              className="relative inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] px-2.5 rounded-xl border border-slate-200 text-[#0F172A] hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
              aria-label="Open notifications"
              title="Notifications"
            >
              <Bell className="w-5 h-5 text-[#64748B]" />
              {unreadNotifications > 0 && (
                <span className="text-xs font-semibold text-[#4F46E5] tabular-nums">
                  {unreadNotifications}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Mobile Secondary Action Strip so 360px/390px headers stay uncrowded */}
        {actions && (
          <div className="sm:hidden bg-white border-b border-slate-200/80 px-4 py-2.5 flex flex-wrap items-center gap-2">
            {actions}
          </div>
        )}

        {activeWorkspace && (
          <div className="bg-indigo-50/70 border-b border-indigo-200/70 px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#312E81] font-medium">
              Active Club Workspace: <strong>{activeWorkspace.clubName}</strong> (
              {activeWorkspace.positionTitle})
            </span>
            <span className="text-[#64748B]">
              Permissions: {activeWorkspace.permissions.map((p) => p.replace('_', ' ')).join(', ')}
            </span>
          </div>
        )}

        <main
          className={`flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-6 ${
            isStudent ? 'pb-20 md:pb-6' : ''
          }`}
        >
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar for Students */}
      {isStudent && (
        <nav
          aria-label="Student mobile navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-40 h-14 bg-white/95 backdrop-blur border-t border-slate-200 px-1 grid grid-cols-5 items-center"
        >
          {studentBottomNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/portal'}
                className={({ isActive }) =>
                  `min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] ${
                    isActive ? 'text-[#4F46E5] font-semibold' : 'text-[#64748B] hover:text-[#0F172A]'
                  }`
                }
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="truncate max-w-full px-0.5">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      )}

      <Modal
        open={notifOpen}
        onOpenChange={setNotifOpen}
        title="Notifications"
        description="Server-issued alerts for approvals, registrations, waitlists, and certificates."
      >
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={() => void markAllRead()}>
              Mark all read
            </Button>
          </div>
          {notificationsQuery.isLoading ? (
            <p className="text-sm text-[#64748B]">Loading notifications...</p>
          ) : notificationsQuery.data && notificationsQuery.data.notifications.length > 0 ? (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {notificationsQuery.data.notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => void openNotification(n)}
                  className={`w-full min-h-[44px] text-left p-3.5 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#4F46E5] cursor-pointer ${
                    n.read ? 'bg-white' : 'bg-indigo-50/40'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#312E81]">{n.title}</span>
                    <span className="text-[#64748B] tabular-nums">{formatISTDateTime(n.createdAt)}</span>
                  </div>
                  <p className="text-xs text-[#64748B] mt-1">{n.body}</p>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[#64748B] text-center py-6">No notifications yet.</p>
          )}
        </div>
      </Modal>
    </div>
  );
}
