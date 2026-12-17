import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Award,
  Building2,
  CalendarDays,
  MapPin,
  QrCode,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout';
import { EventCoverBanner, getEventCardSurfaceClass } from '../../components/EventCardVisual';
import { Button, EmptyState, LoadingRows, Panel, StatusText } from '../../components/ui/primitives';
import { apiFetch } from '../../lib/api';
import { formatISTDateTime } from '../../shared/ist';
import heroCampusImg from '../../assets/images/hero_campus_courtyard_1797503173768.jpg';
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
      {/* Contemporary University Editorial Hero */}
      <section className="relative overflow-hidden bg-gradient-to-b from-[#FAF8F5] via-[#F6F3FC] to-[#FAF8F5] border-b border-[#E7E5EC]">
        <div
          className="absolute -top-24 right-0 w-[420px] h-[420px] rounded-full bg-[#EDE9FE]/60 blur-3xl pointer-events-none"
          aria-hidden="true"
        />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 lg:py-20 grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="space-y-2">
              <span className="font-script text-2xl sm:text-[28px] text-[#6D28D9] block leading-none">
                Welcome to SSP Campus Life
              </span>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#52525B]">
                Clubs · Curated Events · Verified Credentials
              </p>
            </div>
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[#18181B] text-balance leading-[1.1]">
              Campus events and student leadership,{' '}
              <span className="font-editorial italic font-semibold text-[#4F46E5] tracking-normal">
                thoughtfully unified.
              </span>
            </h1>
            <p className="text-base sm:text-lg text-[#52525B] max-w-xl leading-relaxed">
              Discover active student organizations, register for workshops and symposiums, check in
              with rotating QR and venue geofencing, and verify participation certificates online.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link to="/events">
                <Button size="lg">
                  Explore Campus Events
                  <ArrowRight className="w-4 h-4 shrink-0" />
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

            <div className="grid grid-cols-3 gap-4 pt-4 border-t border-[#E7E5EC] max-w-lg text-xs">
              <div>
                <p className="font-semibold text-[#241F5D]">Club Workspaces</p>
                <p className="text-[#71717A] mt-0.5">Invite codes &amp; faculty oversight</p>
              </div>
              <div>
                <p className="font-semibold text-[#241F5D]">Rotating QR + GPS</p>
                <p className="text-[#71717A] mt-0.5">30s signed venue check-in</p>
              </div>
              <div>
                <p className="font-semibold text-[#241F5D]">Public Verification</p>
                <p className="text-[#71717A] mt-0.5">Instant certificate lookup</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative rounded-3xl overflow-hidden border border-[#E2DFEB] bg-white shadow-[0_20px_50px_rgba(49,46,129,0.1)]">
              <img
                src={heroCampusImg}
                alt="SSP University courtyard and innovation pavilion"
                className="w-full h-64 sm:h-80 lg:h-[400px] object-cover"
              />
              <div
                className="absolute inset-0 bg-gradient-to-t from-[#1E1B4B]/85 via-[#1E1B4B]/20 to-transparent pointer-events-none"
                aria-hidden="true"
              />
              <div className="absolute bottom-0 inset-x-0 p-5 sm:p-6 text-white space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#F3D27A]">
                    Role-Verified Campus Governance
                  </span>
                </div>
                <div className="grid sm:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-xl bg-white/12 backdrop-blur-md border border-white/15 p-3">
                    <Users className="w-4 h-4 text-[#F3D27A] mb-1.5" />
                    <p className="font-semibold">Scoped Officers</p>
                    <p className="text-indigo-100/80 mt-0.5 leading-snug">
                      Coordinator-reviewed club leadership
                    </p>
                  </div>
                  <div className="rounded-xl bg-white/12 backdrop-blur-md border border-white/15 p-3">
                    <QrCode className="w-4 h-4 text-[#F3D27A] mb-1.5" />
                    <p className="font-semibold">Venue Geofences</p>
                    <p className="text-indigo-100/80 mt-0.5 leading-snug">
                      High-accuracy GPS attendance
                    </p>
                  </div>
                  <div className="rounded-xl bg-white/12 backdrop-blur-md border border-white/15 p-3">
                    <ShieldCheck className="w-4 h-4 text-[#F3D27A] mb-1.5" />
                    <p className="font-semibold">3-Step Certificates</p>
                    <p className="text-indigo-100/80 mt-0.5 leading-snug">
                      Audited issuance &amp; QR PDF
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Upcoming & Live Campus Events */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-14 space-y-7">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="font-script text-xl text-[#6D28D9] block">Curated Schedule</span>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#241F5D]">
              Upcoming Campus Events
            </h2>
            <p className="text-sm text-[#52525B] mt-1">
              Published club and college-wide events scheduled at SSP (all times in IST).
            </p>
          </div>
          <Link
            to="/events"
            className="min-h-[44px] text-sm font-semibold text-[#4F46E5] hover:text-[#241F5D] inline-flex items-center gap-1.5 transition-colors"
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
                <div
                  className={`h-full rounded-2xl overflow-hidden flex flex-col transition-all duration-200 ${getEventCardSurfaceClass(
                    ev.status,
                  )}`}
                >
                  <EventCoverBanner
                    posterMediaId={ev.posterMediaId}
                    category={ev.category}
                    title={ev.title}
                    status={ev.status}
                    startAt={ev.startAt}
                    heightClass="h-40"
                  />
                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs text-[#71717A]">
                        <span className="font-medium text-[#4F46E5] truncate">
                          {ev.type === 'college' ? 'College Event' : ev.clubName ?? 'Club Event'}
                        </span>
                        <StatusText status={ev.status} />
                      </div>
                      <h3 className="text-base font-bold text-[#18181B] group-hover:text-[#4F46E5] transition-colors line-clamp-2">
                        {ev.title}
                      </h3>
                      <p className="text-xs text-[#52525B] line-clamp-2 leading-relaxed">
                        {ev.description}
                      </p>
                    </div>
                    <div className="pt-3 border-t border-[#F1EFF6] text-xs text-[#52525B] space-y-1.5 tabular-nums">
                      <p className="flex items-center gap-1.5 truncate">
                        <CalendarDays className="w-3.5 h-3.5 text-[#4F46E5] shrink-0" />
                        <span className="truncate">{formatISTDateTime(ev.startAt)}</span>
                      </p>
                      <p className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 truncate">
                          <MapPin className="w-3.5 h-3.5 text-[#71717A] shrink-0" />
                          <span className="truncate">{ev.venue.name}</span>
                        </span>
                        <span className="font-semibold text-[#241F5D] shrink-0">
                          {ev.registeredCount}/{ev.capacity}
                        </span>
                      </p>
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<CalendarDays className="w-5 h-5" />}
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
              <h2 className="text-2xl font-bold text-[#241F5D]">Active Student Clubs</h2>
              <p className="text-sm text-[#52525B] mt-1">
                Verified campus organizations overseen by SSP faculty coordinators.
              </p>
            </div>
            <Link
              to="/clubs"
              className="min-h-[44px] text-sm font-semibold text-[#4F46E5] hover:text-[#241F5D] inline-flex items-center gap-1.5 shrink-0 transition-colors"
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
                <Panel
                  key={club.id}
                  className="p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#CFC9E2] hover:shadow-[0_10px_28px_rgba(49,46,129,0.06)]"
                >
                  <div className="text-xs text-[#71717A] flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#4F46E5]">{club.category}</span>
                    <span className="tabular-nums font-medium">
                      {club.memberCount}/{club.capacity} members
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-[#18181B] mt-2">{club.name}</h3>
                  <p className="text-xs text-[#52525B] mt-1.5 line-clamp-2 leading-relaxed">
                    {club.description}
                  </p>
                  {club.facultyCoordinatorName && (
                    <p className="text-xs text-[#71717A] mt-3.5 pt-3 border-t border-[#F1EFF6]">
                      Coordinator:{' '}
                      <span className="font-medium text-[#18181B]">{club.facultyCoordinatorName}</span>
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
            <h2 className="text-2xl font-bold text-[#241F5D]">Campus Announcements</h2>
            <p className="text-sm text-[#52525B] mt-1">Official college notices from SSP.</p>
          </div>

          {announcementsQuery.isLoading ? (
            <LoadingRows count={3} />
          ) : announcementsQuery.data && announcementsQuery.data.announcements.length > 0 ? (
            <Panel className="divide-y divide-[#F1EFF6] overflow-hidden">
              {announcementsQuery.data.announcements.slice(0, 5).map((item) => (
                <div key={item.id} className="p-4 sm:p-5 hover:bg-[#FAF8FC] transition-colors">
                  <div className="text-xs text-[#71717A] flex items-center gap-1.5">
                    <span
                      className={
                        item.pinned ? 'text-[#B45309] font-semibold' : 'font-semibold text-[#4F46E5]'
                      }
                    >
                      {item.pinned ? 'Pinned Notice' : 'College Notice'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatISTDateTime(item.createdAt)}</span>
                  </div>
                  <h3 className="text-sm font-bold text-[#18181B] mt-1.5">{item.title}</h3>
                  <p className="text-xs text-[#52525B] mt-1 line-clamp-2 leading-relaxed">
                    {item.body}
                  </p>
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
