import React, { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  Bell,
  Building2,
  CalendarDays,
  ChartNoAxesCombined,
  FileSearch,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ScanLine,
  ShieldAlert,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { SspLogo } from '../../components/SspLogo';
import { Button, Modal, SelectInput } from '../../components/ui/primitives';
import { useAuth } from '../../lib/authContext';
import { apiFetch } from '../../lib/api';
import { formatISTDateTime } from '../../shared/ist';
import type { NotificationItem } from '../../shared/types';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'S';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getCurrentISTDateLabel(): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date());
}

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
    { to: '/portal/events', label: 'Events', icon: CalendarDays, show: true },
    { to: '/portal/attendance', label: 'Attendance', icon: ScanLine, show: true },
    { to: '/portal/activity-profile', label: 'Activity Profile', icon: FileSearch, show: true },
    { to: '/portal/certificates', label: 'Certificates', icon: Award, show: true },
    { to: '/portal/announcements', label: 'Announcements', icon: Megaphone, show: true },
    { to: '/portal/analytics', label: 'Analytics', icon: ChartNoAxesCombined, show: canViewAnalytics },
    { to: '/portal/audit-logs', label: 'Audit Logs', icon: ShieldAlert, show: profile.role === 'admin' },
  ].filter((item) => item.show);

  const studentBottomNav = [
    { to: '/portal', label: 'Home', icon: LayoutDashboard },
    { to: '/portal/clubs', label: 'Clubs', icon: Building2 },
    { to: '/portal/events', label: 'Events', icon: CalendarDays },
    { to: '/portal/attendance', label: 'Check-In', icon: ScanLine },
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
      <div className="flex flex-col h-full bg-gradient-to-b from-[#241F5D] via-[#2A246D] to-[#1D194B] text-indigo-100 border-r border-indigo-950/50">
        <div
          className={`h-16 flex items-center border-b border-white/10 ${
            isCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <Link to="/" className="flex items-center gap-2.5 min-w-0 group">
            <SspLogo className="w-8 h-8 shrink-0 transition-transform duration-200 group-hover:scale-[1.04]" />
            {!isCollapsed && (
              <div className="min-w-0">
                <span className="text-sm font-bold tracking-tight text-white block truncate">
                  SSP Portal
                </span>
                <span className="text-[11px] font-medium text-indigo-200/75 block truncate">
                  Smart Campus
                </span>
              </div>
            )}
          </Link>
          {isMobileDrawer ? (
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-indigo-200 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white cursor-pointer"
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
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-indigo-200/80 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white cursor-pointer"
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
          <div className="p-3 border-b border-white/10 bg-black/15">
            <label
              htmlFor={isMobileDrawer ? 'workspace-switcher-mobile' : 'workspace-switcher'}
              className="block text-[11px] font-semibold uppercase tracking-wider text-[#E6B84D] mb-1.5"
            >
              Club Workspace
            </label>
            <SelectInput
              id={isMobileDrawer ? 'workspace-switcher-mobile' : 'workspace-switcher'}
              value={activeWorkspace?.clubId ?? ''}
              onChange={(e) => setActiveWorkspaceId(e.target.value || null)}
              className="bg-[#1B1745] text-white border-white/15 text-sm"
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

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Portal navigation">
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
                  `min-h-[44px] flex items-center ${isCollapsed ? 'justify-center px-2' : 'gap-3 px-3.5'} py-2.5 rounded-xl text-sm font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                    isActive
                      ? 'bg-gradient-to-r from-[#4F46E5] to-[#6366F1] text-white shadow-[0_4px_14px_rgba(79,70,229,0.35),inset_0_1px_0_rgba(255,255,255,0.2)]'
                      : 'text-indigo-100/80 hover:bg-white/10 hover:text-white'
                  }`
                }
              >
                <Icon className="w-[18px] h-[18px] shrink-0" />
                {!isCollapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-2.5 bg-black/10">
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
              <Link
                to="/portal/activity-profile"
                onClick={() => setSidebarOpen(false)}
                className="flex items-center gap-2.5 p-2 rounded-xl hover:bg-white/10 transition-colors"
              >
                <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 text-white font-semibold text-xs flex items-center justify-center shrink-0">
                  {getInitials(profile.name)}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white truncate">{profile.name}</p>
                  <p className="text-[11px] text-indigo-200/80 capitalize truncate">
                    {profile.role}
                    {profile.studentId ? ` · ${profile.studentId}` : ''}
                  </p>
                </div>
              </Link>
              <Button
                variant="outline"
                size="sm"
                className="w-full bg-white/5 border-white/15 text-indigo-50 hover:bg-white/12 hover:text-white hover:border-white/25"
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
    <div className="min-h-screen flex bg-[#FAF8F5] text-[#18181B]">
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
          <div className="w-72 max-w-[85vw] h-full shadow-2xl">{renderSidebar(true)}</div>
          <div
            className="flex-1 bg-[#18181B]/50 backdrop-blur-[1px]"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-[#FAF8F5]/90 backdrop-blur-md border-b border-[#E7E5EC] px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="md:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-[#18181B] hover:bg-[#EFECF6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] shrink-0 cursor-pointer"
              aria-label="Open navigation menu"
              title="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            {sidebarCollapsed && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                className="hidden md:inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#52525B] hover:bg-[#EFECF6] hover:text-[#241F5D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] shrink-0 cursor-pointer"
                aria-label="Expand sidebar"
                title="Expand sidebar"
              >
                <PanelLeftOpen className="w-5 h-5" />
              </button>
            )}
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-[#241F5D] truncate">{title}</h1>
              {subtitle && (
                <p className="hidden sm:block text-xs text-[#71717A] truncate">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <span className="hidden xl:inline-block text-xs font-medium text-[#71717A] pr-1 tabular-nums">
              {getCurrentISTDateLabel()} · IST
            </span>
            {actions && <div className="hidden sm:flex items-center gap-2.5">{actions}</div>}
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              className="relative inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] px-2.5 rounded-xl border border-[#E2DFEB] bg-white text-[#18181B] hover:bg-[#F5F3FA] hover:border-[#CFC9E2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer transition-colors"
              aria-label="Open notifications"
              title="Notifications"
            >
              <Bell className="w-[18px] h-[18px] text-[#52525B]" />
              {unreadNotifications > 0 && (
                <span className="rounded-md bg-[#EEF2FF] border border-[#C7D2FE] px-1.5 py-0.5 text-[11px] font-bold text-[#4F46E5] tabular-nums leading-none">
                  {unreadNotifications}
                </span>
              )}
            </button>
            <Link
              to="/portal/activity-profile"
              aria-label="Open profile"
              title={`${profile.name} (${profile.role})`}
              className="hidden sm:inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#EEF2FF] border border-[#DCE2FF] text-[#312E81] font-bold text-xs hover:bg-[#E0E7FF] transition-colors"
            >
              {profile.name ? getInitials(profile.name) : <UserRound className="w-4 h-4" />}
            </Link>
          </div>
        </header>

        {/* Mobile Secondary Action Strip so 360px/390px headers stay uncrowded */}
        {actions && (
          <div className="sm:hidden bg-white border-b border-[#E7E5EC] px-4 py-2.5 flex flex-wrap items-center gap-2">
            {actions}
          </div>
        )}

        {activeWorkspace && (
          <div className="bg-[#EEF2FF]/75 border-b border-[#DCE2FF] px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#241F5D] font-medium">
              Active Club Workspace: <strong>{activeWorkspace.clubName}</strong> (
              {activeWorkspace.positionTitle})
            </span>
            <span className="text-[#52525B]">
              Permissions: {activeWorkspace.permissions.map((p) => p.replace('_', ' ')).join(', ')}
            </span>
          </div>
        )}

        <main
          className={`flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6 ${
            isStudent ? 'pb-22 md:pb-8' : ''
          }`}
        >
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar for Students */}
      {isStudent && (
        <nav
          aria-label="Student mobile navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-white/95 backdrop-blur-md border-t border-[#E7E5EC] px-1.5 grid grid-cols-5 items-center shadow-[0_-4px_20px_rgba(24,24,27,0.06)]"
        >
          {studentBottomNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/portal'}
                className={({ isActive }) =>
                  `min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] ${
                    isActive ? 'text-[#4F46E5] font-semibold' : 'text-[#71717A] hover:text-[#18181B]'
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
            <p className="text-sm text-[#71717A]">Loading notifications...</p>
          ) : notificationsQuery.data && notificationsQuery.data.notifications.length > 0 ? (
            <div className="divide-y divide-[#F1EFF6] border border-[#E7E5EC] rounded-2xl overflow-hidden">
              {notificationsQuery.data.notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => void openNotification(n)}
                  className={`w-full min-h-[44px] text-left p-4 transition-colors hover:bg-[#F7F5FC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#4F46E5] cursor-pointer ${
                    n.read ? 'bg-white' : 'bg-[#EEF2FF]/45'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#241F5D]">{n.title}</span>
                    <span className="text-[#71717A] tabular-nums">{formatISTDateTime(n.createdAt)}</span>
                  </div>
                  <p className="text-xs text-[#52525B] mt-1 leading-relaxed">{n.body}</p>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[#71717A] text-center py-6">No notifications yet.</p>
          )}
        </div>
      </Modal>
    </div>
  );
}
