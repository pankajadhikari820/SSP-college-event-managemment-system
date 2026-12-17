import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout';
import {
  EmptyState,
  ErrorBanner,
  Input,
  LoadingRows,
  Modal,
  PaginationBar,
  Panel,
  SelectInput,
} from '../../components/ui/primitives';
import { apiFetch } from '../../lib/api';
import { MediaImage } from '../../components/MediaImage';
import { SearchTrie } from '../../dsa/Trie';
import { CLUB_CATEGORIES, type Club } from '../../shared/types';

export function PublicClubsPage() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [sort, setSort] = useState('name_asc');
  const [page, setPage] = useState(1);
  const [selectedClub, setSelectedClub] = useState<Club | null>(null);

  const clubsQuery = useQuery({
    queryKey: ['public-clubs', search, category, sort, page],
    queryFn: () => {
      const params = new URLSearchParams({
        search,
        category,
        sort,
        page: String(page),
        pageSize: '9',
      });
      return apiFetch<{ clubs: Club[]; total: number; page: number; pageSize: number }>(
        `/api/public/clubs?${params.toString()}`,
        { skipAuth: true },
      );
    },
  });

  // Load index for Trie autocomplete suggestions
  const allPublicQuery = useQuery({
    queryKey: ['public-clubs-trie-index'],
    queryFn: () =>
      apiFetch<{ clubs: Club[] }>('/api/public/clubs?pageSize=50', { skipAuth: true }),
    staleTime: 60_000,
  });

  const trieSuggestions = useMemo(() => {
    const list = allPublicQuery.data?.clubs ?? [];
    if (!search.trim() || list.length === 0) return [];
    const trie = new SearchTrie<Club>();
    for (const c of list) {
      trie.insert(c.name, c, c.id);
    }
    return trie.searchPrefix(search, 5);
  }, [allPublicQuery.data, search]);

  return (
    <PublicLayout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-[#312E81]">SSP Clubs Directory</h1>
          <p className="text-sm text-[#64748B] mt-1">
            Explore student clubs. Memberships require an official join code issued by the club or SSP Admin.
          </p>
        </div>

        {/* Search, Filter, Sort Bar */}
        <Panel className="p-4">
          <div className="grid sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3.5 pointer-events-none" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search clubs by name or topic..."
                className="pl-9"
                aria-label="Search clubs"
              />
              {trieSuggestions.length > 0 && (
                <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg divide-y divide-slate-100">
                  {trieSuggestions.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSearch(item.name);
                        setSelectedClub(item);
                      }}
                      className="w-full min-h-[44px] text-left px-3 py-2 text-sm hover:bg-slate-50 flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="font-medium text-slate-900 truncate">{item.name}</span>
                      <span className="text-xs text-slate-500 shrink-0">{item.category}</span>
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
                aria-label="Filter by category"
              >
                <option value="all">All Categories</option>
                {CLUB_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </SelectInput>
            </div>
            <div className="sm:col-span-3">
              <SelectInput
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value);
                  setPage(1);
                }}
                aria-label="Sort clubs"
              >
                <option value="name_asc">Name (A–Z)</option>
                <option value="members_desc">Most Members</option>
                <option value="newest">Newest First</option>
              </SelectInput>
            </div>
          </div>
        </Panel>

        {clubsQuery.isLoading ? (
          <LoadingRows count={4} />
        ) : clubsQuery.isError ? (
          <ErrorBanner
            message={clubsQuery.error.message}
            onRetry={() => void clubsQuery.refetch()}
          />
        ) : clubsQuery.data && clubsQuery.data.clubs.length > 0 ? (
          <>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {clubsQuery.data.clubs.map((club) => (
                <button
                  key={club.id}
                  type="button"
                  onClick={() => setSelectedClub(club)}
                  className="text-left group cursor-pointer"
                >
                  <Panel className="h-full overflow-hidden transition-colors group-hover:border-[#4F46E5]">
                    {club.coverMediaId && (
                      <MediaImage
                        mediaId={club.coverMediaId}
                        alt={`${club.name} cover`}
                        loading="lazy"
                        className="w-full h-36 object-cover border-b border-slate-200"
                      />
                    )}
                    <div className="p-5">
                      <div className="text-xs text-[#64748B] flex items-center gap-1.5">
                        <span>{club.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {club.memberCount}/{club.capacity} members
                        </span>
                      </div>
                      <h2 className="text-lg font-semibold text-[#312E81] mt-1.5 group-hover:text-[#4F46E5]">
                        {club.name}
                      </h2>
                      <p className="text-sm text-[#64748B] mt-2 line-clamp-3">{club.description}</p>
                      <div className="mt-4 pt-3 border-t border-slate-100 text-xs text-[#64748B]">
                        Coordinator: {club.facultyCoordinatorName || 'Pending assignment'}
                      </div>
                    </div>
                  </Panel>
                </button>
              ))}
            </div>
            <PaginationBar
              page={clubsQuery.data.page}
              pageSize={clubsQuery.data.pageSize}
              total={clubsQuery.data.total}
              onPageChange={setPage}
            />
          </>
        ) : (
          <EmptyState
            title="No matching clubs found"
            description="Try adjusting your search query or category filter."
          />
        )}
      </div>

      <Modal
        open={Boolean(selectedClub)}
        onOpenChange={(open) => !open && setSelectedClub(null)}
        title={selectedClub?.name ?? ''}
        description={
          selectedClub
            ? `${selectedClub.category} · ${selectedClub.memberCount}/${selectedClub.capacity} members`
            : ''
        }
      >
        {selectedClub && (
          <div className="space-y-4 text-sm text-slate-700">
            {selectedClub.logoMediaId && (
              <MediaImage
                mediaId={selectedClub.logoMediaId}
                alt={`${selectedClub.name} emblem`}
                loading="lazy"
                className="w-16 h-16 rounded-lg object-cover border border-slate-200"
              />
            )}
            <p className="leading-relaxed">{selectedClub.description}</p>
            {selectedClub.rules && (
              <div className="border-t border-slate-200 pt-3">
                <h3 className="text-xs font-semibold text-slate-900 mb-1">Club Guidelines</h3>
                <p className="text-xs text-slate-600 whitespace-pre-line">{selectedClub.rules}</p>
              </div>
            )}
            <div className="border-t border-slate-200 pt-3 grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
              <div>
                <p className="text-slate-500">Faculty Coordinator</p>
                <p className="font-medium text-slate-900">
                  {selectedClub.facultyCoordinatorName || 'Unassigned'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Club President</p>
                <p className="font-medium text-slate-900">
                  {selectedClub.presidentName || 'Unassigned'}
                </p>
              </div>
              <div className="lg:col-span-2">
                <p className="text-slate-500">Official Contact</p>
                <p className="font-medium text-slate-900 break-all">{selectedClub.contactEmail}</p>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </PublicLayout>
  );
}
