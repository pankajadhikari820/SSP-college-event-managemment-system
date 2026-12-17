import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, MapPin, Search, Users } from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout';
import { EventCoverBanner, getEventCardSurfaceClass } from '../../components/EventCardVisual';
import {
  EmptyState,
  ErrorBanner,
  Input,
  LoadingRows,
  PaginationBar,
  Panel,
  SelectInput,
  StatusText,
} from '../../components/ui/primitives';
import { apiFetch } from '../../lib/api';
import { SearchTrie } from '../../dsa/Trie';
import { formatISTDateTime } from '../../shared/ist';
import { EVENT_CATEGORIES, type EventRecord } from '../../shared/types';

export function PublicEventsPage() {
  const navigate = useNavigate();
  const [timeframe, setTimeframe] = useState<'upcoming' | 'past' | 'all'>('upcoming');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [type, setType] = useState('all');
  const [sort, setSort] = useState('start_asc');
  const [page, setPage] = useState(1);

  const eventsQuery = useQuery({
    queryKey: ['public-events', timeframe, search, category, type, sort, page],
    queryFn: () => {
      const params = new URLSearchParams({
        timeframe,
        search,
        category,
        type,
        sort,
        page: String(page),
        pageSize: '9',
      });
      return apiFetch<{ events: EventRecord[]; total: number; page: number; pageSize: number }>(
        `/api/public/events?${params.toString()}`,
        { skipAuth: true },
      );
    },
  });

  const trieIndexQuery = useQuery({
    queryKey: ['public-events-trie-index'],
    queryFn: () =>
      apiFetch<{ events: EventRecord[] }>('/api/public/events?pageSize=50', { skipAuth: true }),
    staleTime: 60_000,
  });

  const suggestions = useMemo(() => {
    const items = trieIndexQuery.data?.events ?? [];
    if (!search.trim() || items.length === 0) return [];
    const trie = new SearchTrie<EventRecord>();
    for (const ev of items) {
      trie.insert(ev.title, ev, ev.id);
    }
    return trie.searchPrefix(search, 5);
  }, [trieIndexQuery.data, search]);

  return (
    <PublicLayout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="font-script text-xl text-[#6D28D9] block">Discover &amp; Participate</span>
            <h1 className="text-3xl font-bold text-[#241F5D]">
              Campus{' '}
              <span className="font-editorial italic font-semibold text-[#4F46E5]">Events</span>
            </h1>
            <p className="text-sm text-[#52525B] mt-1">
              Upcoming, live, and completed club &amp; college-wide events at SSP (IST).
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-[#EFEBF8] border border-[#E2DFEB] rounded-2xl">
            {(['upcoming', 'past', 'all'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setTimeframe(tab);
                  setPage(1);
                }}
                className={`min-h-[44px] px-4 text-sm font-medium rounded-xl capitalize cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] ${
                  timeframe === tab
                    ? 'bg-white text-[#241F5D] shadow-xs font-semibold'
                    : 'text-[#52525B] hover:text-[#18181B]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <Panel glass className="p-4 ssp-fade-up">
          <div className="grid sm:grid-cols-12 gap-3">
            <div className="sm:col-span-5 relative">
              <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-3.5 pointer-events-none" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search events by title..."
                className="pl-10"
                aria-label="Search events"
              />
              {suggestions.length > 0 && (
                <div className="ssp-popover-enter absolute z-20 left-0 right-0 mt-1.5 bg-white border border-[#E6E3EE] rounded-2xl shadow-xl divide-y divide-[#F0EEF6] overflow-hidden">
                  {suggestions.map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => navigate(`/events/${ev.id}`)}
                      className="w-full min-h-[44px] text-left px-3.5 py-2 text-sm hover:bg-[#F7F5FC] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="font-medium text-[#18181B] truncate">{ev.title}</span>
                      <span className="text-xs text-[#71717A] shrink-0">{ev.category}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="sm:col-span-3">
              <SelectInput
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setPage(1);
                }}
              >
                <option value="all">All Categories</option>
                {EVENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </SelectInput>
            </div>
            <div className="sm:col-span-2">
              <SelectInput
                value={type}
                onChange={(e) => {
                  setType(e.target.value);
                  setPage(1);
                }}
              >
                <option value="all">All Types</option>
                <option value="club">Club Event</option>
                <option value="college">College Event</option>
              </SelectInput>
            </div>
            <div className="sm:col-span-2">
              <SelectInput
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value);
                  setPage(1);
                }}
              >
                <option value="start_asc">Soonest</option>
                <option value="start_desc">Latest</option>
                <option value="popular">Most Registered</option>
              </SelectInput>
            </div>
          </div>
        </Panel>

        {eventsQuery.isLoading ? (
          <LoadingRows count={4} />
        ) : eventsQuery.isError ? (
          <ErrorBanner
            message={eventsQuery.error.message}
            onRetry={() => void eventsQuery.refetch()}
          />
        ) : eventsQuery.data && eventsQuery.data.events.length > 0 ? (
          <>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6 ssp-fade-up">
              {eventsQuery.data.events.map((ev) => {
                const fillPct = Math.min(
                  100,
                  Math.round((ev.registeredCount / Math.max(1, ev.capacity)) * 100),
                );
                return (
                  <Link key={ev.id} to={`/events/${ev.id}`} className="group block">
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
                        heightClass="h-44"
                      />
                      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2 text-xs text-[#71717A]">
                            <span className="font-semibold text-[#4F46E5] truncate">
                              {ev.type === 'college' ? 'College Event' : ev.clubName ?? 'Club'}
                            </span>
                            <StatusText status={ev.status} />
                          </div>
                          <h2 className="text-lg font-bold text-[#241F5D] group-hover:text-[#4F46E5] transition-colors line-clamp-2">
                            {ev.title}
                          </h2>
                          <p className="text-sm text-[#52525B] line-clamp-2 leading-relaxed">
                            {ev.description}
                          </p>
                        </div>
                        <div className="pt-3.5 border-t border-[#F0EEF6] text-xs text-[#52525B] space-y-2 tabular-nums">
                          <p className="flex items-center gap-1.5 truncate">
                            <CalendarDays className="w-3.5 h-3.5 text-[#4F46E5] shrink-0" />
                            <span className="truncate">{formatISTDateTime(ev.startAt)}</span>
                          </p>
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 truncate">
                              <MapPin className="w-3.5 h-3.5 text-[#71717A] shrink-0" />
                              <span className="truncate">{ev.venue.name}</span>
                            </span>
                            <span className="inline-flex items-center gap-1 font-semibold text-[#18181B] shrink-0">
                              <Users className="w-3.5 h-3.5 text-[#71717A]" />
                              {ev.registeredCount}/{ev.capacity}
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-[#F1EFF6] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#4F46E5] to-[#7C3AED] transition-all duration-300"
                              style={{ width: `${fillPct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
            <PaginationBar
              page={eventsQuery.data.page}
              pageSize={eventsQuery.data.pageSize}
              total={eventsQuery.data.total}
              onPageChange={setPage}
            />
          </>
        ) : (
          <EmptyState
            icon={<CalendarDays className="w-5 h-5" />}
            title="No events match your filter"
            description="Try switching between Upcoming, Past, and All events."
          />
        )}
      </div>
    </PublicLayout>
  );
}
