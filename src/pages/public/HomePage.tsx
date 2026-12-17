import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Award, Building2, Calendar, QrCode, ShieldCheck, Users } from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout';
import { Button, EmptyState, LoadingRows, Panel } from '../../components/ui/primitives';
import { apiFetch } from '../../lib/api';
import { formatISTDateTime } from '../../shared/ist';
import type { AnnouncementItem, Club, EventRecord } from '../../shared/types';

export function HomePage() {
  const clubsQuery = useQuery({
    queryKey: ['public-home-clubs'],
    queryFn: () =>
      apiFetch<{ clubs: Club[]; total: number }>('/api/public/clubs?pageSize=4', { skipAuth: true }),
  });

  const eventsQuery = useQuery({
    queryKey: ['public-home-events'],
    queryFn: () =>
      apiFetch<{ events: EventRecord[]; total: number }>(
        '/api/public/events?timeframe=upcoming&pageSize=4',
        { skipAuth: true },
      ),
  });

  const announcementsQuery = useQuery({
    queryKey: ['public-home-announcements'],
    queryFn: () =>
      apiFetch<{ announcements: AnnouncementItem[] }>('/api/public/announcements', {
        skipAuth: true,
      }),
  });

  return (
    <PublicLayout>
      {/* Clean SaaS College ERP Hero */}
      <section className="bg-white border-b border-slate-200/90">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-20 grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#4F46E5]">
              <span className="w-2 h-2 rounded-full bg-[#D4A017]" aria-hidden="true" />
              SSP Official Campus ERP
            </div>
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-[#312E81] text-balance leading-[1.12]">
              Clubs, campus events, and verified participation in one unified portal.
            </h1>
            <p className="text-base sm:text-lg text-[#64748B] max-w-2xl leading-relaxed">
              Manage student organizations, approve events and practice venues, record rotating QR
              and GPS attendance, and issue publicly verifiable certificates across SSP.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link to="/events">
                <Button size="lg">
                  Explore Campus Events
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </Link>
              <Link to="/verify">
                <Button variant="outline" size="lg">
                  Verify a Certificate
                </Button>
              </Link>
              <Link to="/login">
                <Button variant="ghost" size="lg">
                  Portal Sign In
                </Button>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <Panel className="p-6 space-y-5 bg-[#312E81] text-white border-indigo-900">
              <div className="flex items-center justify-between border-b border-indigo-800/80 pb-3">
                <h2 className="text-sm font-semibold text-white">Campus Governance Pillars</h2>
                <span className="text-[11px] font-medium text-[#D4A017] uppercase tracking-wider">
                  Role-Verified
                </span>
              </div>
              <div className="space-y-4 text-sm">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-indigo-900/80 border border-indigo-700/60 flex items-center justify-center shrink-0">
                    <Users className="w-4 h-4 text-[#D4A017]" />
                  </div>
                  <div>
                    <p className="font-semibold text-white">Club Join Codes &amp; Officer Workspaces</p>
                    <p className="text-indigo-200/85 text-xs mt-0.5 leading-relaxed">
                      Invite-only join codes, faculty oversight, and scoped officer permissions.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3 pt-3 border-t border-indigo-800/70">
                  <div className="w-8 h-8 rounded-lg bg-indigo-900/80 border border-indigo-700/60 flex items-center justify-center shrink-0">
                    <QrCode className="w-4 h-4 text-[#D4A017]" />
                  </div>
                  <div>
                    <p className="font-semibold text-white">Rotating QR &amp; Geofence Attendance</p>
                    <p className="text-indigo-200/85 text-xs mt-0.5 leading-relaxed">
                      30-second HMAC-signed QR windows paired with Haversine venue boundary checks.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3 pt-3 border-t border-indigo-800/70">
                  <div className="w-8 h-8 rounded-lg bg-indigo-900/80 border border-indigo-700/60 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-4 h-4 text-[#D4A017]" />
                  </div>
                  <div>
                    <p className="font-semibold text-white">Three-Step Verified Certificates</p>
                    <p className="text-indigo-200/85 text-xs mt-0.5 leading-relaxed">
                      Organizer submission, coordinator verification, admin issuance, and QR lookup.
                    </p>
                  </div>
                </div>
              </div>
            </Panel>
          </div>
        </div>
      </section>

      {/* Upcoming Events */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-[#312E81]">Upcoming Campus Events</h2>
            <p className="text-sm text-[#64748B] mt-1">
              Published club and college-wide events scheduled at SSP (all times in IST).
            </p>
          </div>
          <Link
            to="/events"
            className="min-h-[44px] text-sm font-semibold text-[#4F46E5] hover:text-[#312E81] inline-flex items-center gap-1.5"
          >
            View all events
            <ArrowRight className="w-4 h-4 shrink-0" />
          </Link>
        </div>

        {eventsQuery.isLoading ? (
          <LoadingRows count={3} />
        ) : eventsQuery.data && eventsQuery.data.events.length > 0 ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {eventsQuery.data.events.map((ev) => (
              <Link key={ev.id} to={`/events/${ev.id}`} className="block group">
                <Panel className="h-full p-5 transition-colors group-hover:border-[#4F46E5]">
                  <div className="text-xs text-[#64748B] flex items-center gap-1.5 flex-wrap">
                    <span className="font-medium text-[#4F46E5]">
                      {ev.type === 'college' ? 'College Event' : ev.clubName ?? 'Club Event'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{ev.category}</span>
                  </div>
                  <h3 className="text-base font-semibold text-[#0F172A] mt-2 group-hover:text-[#4F46E5] transition-colors">
                    {ev.title}
                  </h3>
                  <p className="text-xs text-[#64748B] mt-2 line-clamp-2">{ev.description}</p>
                  <div className="mt-4 pt-3 border-t border-slate-100 text-xs text-[#64748B] space-y-1 tabular-nums">
                    <p>{formatISTDateTime(ev.startAt)}</p>
                    <p>{ev.venue.name}</p>
                  </div>
                </Panel>
              </Link>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Calendar className="w-5 h-5" />}
            title="No upcoming published events yet"
            description="Events approved by Faculty Coordinators and SSP Administration will appear here automatically."
          />
        )}
      </section>

      {/* Published Clubs & College Announcements */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-16 grid lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 space-y-5">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold text-[#312E81]">Active Student Clubs</h2>
              <p className="text-sm text-[#64748B] mt-1">
                Verified campus organizations overseen by SSP faculty coordinators.
              </p>
            </div>
            <Link
              to="/clubs"
              className="min-h-[44px] text-sm font-semibold text-[#4F46E5] hover:text-[#312E81] inline-flex items-center gap-1.5 shrink-0"
            >
              Browse directory
              <ArrowRight className="w-4 h-4 shrink-0" />
            </Link>
          </div>

          {clubsQuery.isLoading ? (
            <LoadingRows count={3} />
          ) : clubsQuery.data && clubsQuery.data.clubs.length > 0 ? (
            <div className="grid sm:grid-cols-2 gap-4">
              {clubsQuery.data.clubs.map((club) => (
                <Panel key={club.id} className="p-5 hover:border-slate-300 transition-colors">
                  <div className="text-xs text-[#64748B] flex items-center justify-between gap-2">
                    <span className="font-medium text-[#4F46E5]">{club.category}</span>
                    <span className="tabular-nums">
                      {club.memberCount}/{club.capacity} members
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-[#0F172A] mt-1.5">{club.name}</h3>
                  <p className="text-xs text-[#64748B] mt-2 line-clamp-2">{club.description}</p>
                  {club.facultyCoordinatorName && (
                    <p className="text-xs text-[#64748B] mt-3 pt-2.5 border-t border-slate-100">
                      Coordinator: <span className="text-[#0F172A]">{club.facultyCoordinatorName}</span>
                    </p>
                  )}
                </Panel>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<Building2 className="w-5 h-5" />}
              title="No public clubs listed yet"
              description="Clubs created by the SSP Head with public visibility will appear here."
            />
          )}
        </div>

        <div className="lg:col-span-5 space-y-5">
          <div>
            <h2 className="text-2xl font-bold text-[#312E81]">Campus Announcements</h2>
            <p className="text-sm text-[#64748B] mt-1">Official college notices from SSP.</p>
          </div>

          {announcementsQuery.isLoading ? (
            <LoadingRows count={3} />
          ) : announcementsQuery.data && announcementsQuery.data.announcements.length > 0 ? (
            <Panel className="divide-y divide-slate-100">
              {announcementsQuery.data.announcements.slice(0, 5).map((item) => (
                <div key={item.id} className="p-4">
                  <div className="text-xs text-[#64748B] flex items-center gap-1.5">
                    <span className={item.pinned ? 'text-[#D4A017] font-semibold' : 'font-medium text-[#4F46E5]'}>
                      {item.pinned ? 'Pinned Notice' : 'College Notice'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatISTDateTime(item.createdAt)}</span>
                  </div>
                  <h3 className="text-sm font-semibold text-[#0F172A] mt-1">{item.title}</h3>
                  <p className="text-xs text-[#64748B] mt-1 line-clamp-2">{item.body}</p>
                </div>
              ))}
            </Panel>
          ) : (
            <EmptyState
              icon={<Award className="w-5 h-5" />}
              title="No campus notices"
              description="Official college announcements posted by SSP Admin will appear here."
            />
          )}
        </div>
      </section>
    </PublicLayout>
  );
}
