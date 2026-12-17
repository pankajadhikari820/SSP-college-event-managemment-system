import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout';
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
import { MediaImage } from '../../components/MediaImage';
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
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-[#312E81]">Campus Events</h1>
            <p className="text-sm text-[#64748B] mt-1">
              Upcoming and completed club &amp; college-wide events at SSP (IST).
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
            {(['upcoming', 'past', 'all'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setTimeframe(tab);
                  setPage(1);
                }}
                className={`min-h-[44px] px-3.5 text-sm font-medium rounded-lg capitalize cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] ${
                  timeframe === tab
                    ? 'bg-white text-[#312E81] shadow-xs font-semibold'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <Panel className="p-4">
          <div className="grid sm:grid-cols-12 gap-3">
            <div className="sm:col-span-5 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3.5 pointer-events-none" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search events by title..."
                className="pl-9"
                aria-label="Search events"
              />
              {suggestions.length > 0 && (
                <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg divide-y divide-slate-100">
                  {suggestions.map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => navigate(`/events/${ev.id}`)}
                      className="w-full min-h-[44px] text-left px-3 py-2 text-sm hover:bg-slate-50 flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="font-medium text-slate-900 truncate">{ev.title}</span>
                      <span className="text-xs text-slate-500 shrink-0">{ev.category}</span>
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
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {eventsQuery.data.events.map((ev) => (
                <Link key={ev.id} to={`/events/${ev.id}`} className="group block">
                  <Panel className="h-full overflow-hidden transition-colors group-hover:border-[#4F46E5]">
                    {ev.posterMediaId && (
                      <MediaImage
                        mediaId={ev.posterMediaId}
                        alt={`${ev.title} poster`}
                        loading="lazy"
                        className="w-full h-40 object-cover border-b border-slate-200"
                      />
                    )}
                    <div className="p-5 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs text-[#64748B]">
                        <span>{ev.type === 'college' ? 'College Event' : ev.clubName ?? 'Club'}</span>
                        <StatusText status={ev.status} />
                      </div>
                      <h2 className="text-lg font-semibold text-[#312E81] group-hover:text-[#4F46E5]">
                        {ev.title}
                      </h2>
                      <p className="text-sm text-[#64748B] line-clamp-2">{ev.description}</p>
                      <div className="pt-3 border-t border-slate-100 text-xs text-[#64748B] space-y-1 tabular-nums">
                        <p>{formatISTDateTime(ev.startAt)}</p>
                        <p>
                          {ev.venue.name} · {ev.registeredCount}/{ev.capacity} seats
                        </p>
                      </div>
                    </div>
                  </Panel>
                </Link>
              ))}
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
            title="No events match your filter"
            description="Try switching between Upcoming, Past, and All events."
          />
        )}
      </div>
    </PublicLayout>
  );
}
