import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Building2, Search, Users } from 'lucide-react';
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
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-6">
        <div>
          <span className="font-script text-xl text-[#6D28D9] block">Student Communities</span>
          <h1 className="text-3xl font-bold text-[#241F5D]">
            SSP{' '}
            <span className="font-editorial italic font-semibold text-[#4F46E5]">Clubs</span>{' '}
            Directory
          </h1>
          <p className="text-sm text-[#52525B] mt-1">
            Explore student clubs. Memberships require an official join code issued by the club or SSP Admin.
          </p>
        </div>

        {/* Search, Filter, Sort Bar */}
        <Panel glass className="p-4 ssp-fade-up">
          <div className="grid sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6 relative">
              <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-3.5 pointer-events-none" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search clubs by name or topic..."
                className="pl-10"
                aria-label="Search clubs"
              />
              {trieSuggestions.length > 0 && (
                <div className="ssp-popover-enter absolute z-20 left-0 right-0 mt-1.5 bg-white border border-[#E6E3EE] rounded-2xl shadow-xl divide-y divide-[#F0EEF6] overflow-hidden">
                  {trieSuggestions.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSearch(item.name);
                        setSelectedClub(item);
                      }}
                      className="w-full min-h-[44px] text-left px-3.5 py-2 text-sm hover:bg-[#F7F5FC] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="font-medium text-[#18181B] truncate">{item.name}</span>
                      <span className="text-xs text-[#71717A] shrink-0">{item.category}</span>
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
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6 ssp-fade-up">
              {clubsQuery.data.clubs.map((club) => (
                <button
                  key={club.id}
                  type="button"
                  onClick={() => setSelectedClub(club)}
                  className="text-left group cursor-pointer"
                >
                  <Panel className="h-full overflow-hidden flex flex-col justify-between transition-all duration-200 group-hover:-translate-y-0.5 group-hover:border-[#CFC9E2] group-hover:shadow-[0_12px_32px_rgba(49,46,129,0.08)]">
                    <div>
                      {club.coverMediaId ? (
                        <div className="overflow-hidden border-b border-[#E6E3EE]">
                          <MediaImage
                            mediaId={club.coverMediaId}
                            alt={`${club.name} cover`}
                            loading="lazy"
                            className="w-full h-36 object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                        </div>
                      ) : (
                        <div className="h-2 w-full bg-gradient-to-r from-[#312E81] via-[#4F46E5] to-[#6D28D9]" />
                      )}
                      <div className="p-5 space-y-2">
                        <div className="text-xs text-[#71717A] flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#4F46E5]">{club.category}</span>
                          <span className="tabular-nums inline-flex items-center gap-1 font-medium">
                            <Users className="w-3.5 h-3.5" />
                            {club.memberCount}/{club.capacity}
                          </span>
                        </div>
                        <h2 className="text-lg font-bold text-[#241F5D] group-hover:text-[#4F46E5] transition-colors">
                          {club.name}
                        </h2>
                        <p className="text-sm text-[#52525B] line-clamp-3 leading-relaxed">
                          {club.description}
                        </p>
                      </div>
                    </div>
                    <div className="px-5 py-3.5 bg-[#FAF8F5] border-t border-[#F1EFF6] text-xs text-[#52525B]">
                      Coordinator:{' '}
                      <span className="font-medium text-[#18181B]">
                        {club.facultyCoordinatorName || 'Pending assignment'}
                      </span>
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
            icon={<Building2 className="w-5 h-5" />}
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
          <div className="space-y-4 text-sm text-[#52525B]">
            {selectedClub.logoMediaId && (
              <MediaImage
                mediaId={selectedClub.logoMediaId}
                alt={`${selectedClub.name} emblem`}
                loading="lazy"
                className="w-16 h-16 rounded-2xl object-cover border border-[#E7E5EC]"
              />
            )}
            <p className="leading-relaxed text-[#18181B]">{selectedClub.description}</p>
            {selectedClub.rules && (
              <div className="border-t border-[#F1EFF6] pt-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#241F5D] mb-1.5">
                  Club Guidelines
                </h3>
                <p className="text-xs text-[#52525B] whitespace-pre-line leading-relaxed">
                  {selectedClub.rules}
                </p>
              </div>
            )}
            <div className="border-t border-[#F1EFF6] pt-4 grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
              <div>
                <p className="text-[#71717A]">Faculty Coordinator</p>
                <p className="font-semibold text-[#18181B] mt-0.5">
                  {selectedClub.facultyCoordinatorName || 'Unassigned'}
                </p>
              </div>
              <div>
                <p className="text-[#71717A]">Club President</p>
                <p className="font-semibold text-[#18181B] mt-0.5">
                  {selectedClub.presidentName || 'Unassigned'}
                </p>
              </div>
              <div className="lg:col-span-2">
                <p className="text-[#71717A]">Official Contact</p>
                <p className="font-semibold text-[#18181B] break-all mt-0.5">
                  {selectedClub.contactEmail}
                </p>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </PublicLayout>
  );
}
