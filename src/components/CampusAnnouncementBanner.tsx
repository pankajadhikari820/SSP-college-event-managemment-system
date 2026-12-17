import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Megaphone,
  Pin,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatISTDateTime } from '../shared/ist';
import type { AnnouncementItem } from '../shared/types';
import { Button } from './ui/primitives';

const DISMISSED_STORAGE_KEY = 'ssp_dismissed_campus_banners';
const URGENT_KEYWORD_PATTERN =
  /\b(urgent|alert|emergency|critical|deadline|suspended|cancelled|rescheduled|mandatory|action required)\b/i;

export function isUrgentAnnouncement(item: AnnouncementItem): boolean {
  return item.pinned || URGENT_KEYWORD_PATTERN.test(`${item.title} ${item.body}`);
}

export function selectCampusBannerNotices(
  announcements: AnnouncementItem[],
  dismissedIds: ReadonlySet<string>,
): AnnouncementItem[] {
  return announcements
    .filter(
      (item) =>
        item.scope === 'college' &&
        item.published !== false &&
        !dismissedIds.has(item.id),
    )
    .sort((a, b) => {
      const urgentDiff = Number(isUrgentAnnouncement(b)) - Number(isUrgentAnnouncement(a));
      if (urgentDiff !== 0) return urgentDiff;
      const pinDiff = Number(b.pinned) - Number(a.pinned);
      if (pinDiff !== 0) return pinDiff;
      return b.createdAt.localeCompare(a.createdAt);
    });
}

function loadDismissedIds(): Set<string> {
  try {
    const raw = localStorage.getItem(DISMISSED_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((v) => typeof v === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function saveDismissedIds(ids: Set<string>): void {
  try {
    localStorage.setItem(DISMISSED_STORAGE_KEY, JSON.stringify(Array.from(ids).slice(-50)));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function CampusAnnouncementBanner() {
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => loadDismissedIds());
  const [activeIndex, setActiveIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);

  const announcementsQuery = useQuery({
    queryKey: ['portal-announcements'],
    queryFn: () => apiFetch<{ announcements: AnnouncementItem[] }>('/api/announcements'),
    staleTime: 60_000,
  });

  const visibleItems = useMemo(
    () => selectCampusBannerNotices(announcementsQuery.data?.announcements ?? [], dismissedIds),
    [announcementsQuery.data?.announcements, dismissedIds],
  );

  if (announcementsQuery.isLoading || announcementsQuery.isError || visibleItems.length === 0) {
    return null;
  }

  const safeIndex = Math.min(activeIndex, visibleItems.length - 1);
  const current = visibleItems[safeIndex];
  const isUrgent = isUrgentAnnouncement(current);
  const hasUrgentKeywords = URGENT_KEYWORD_PATTERN.test(`${current.title} ${current.body}`);
  const isLongBody = current.body.length > 220;

  const handleDismiss = (id: string) => {
    const next = new Set(dismissedIds);
    next.add(id);
    setDismissedIds(next);
    saveDismissedIds(next);
    setExpanded(false);
    setActiveIndex(0);
  };

  return (
    <section
      role="region"
      aria-label="Campus-wide announcement banner"
      className={`ssp-fade-up rounded-2xl border p-4 sm:p-5 transition-all duration-200 ${
        isUrgent
          ? 'border-amber-300/90 bg-gradient-to-r from-[#FFF7ED]/95 via-[#FFFDF8]/95 to-[#FEF2F2]/80 backdrop-blur-md shadow-[0_8px_28px_rgba(180,83,9,0.08)]'
          : 'border-[#C7D2FE] bg-gradient-to-r from-[#EEF2FF]/90 via-[#FAF8FF]/92 to-white/95 backdrop-blur-md shadow-[0_8px_28px_rgba(79,70,229,0.065)]'
      }`}
    >
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-xs ${
              isUrgent
                ? 'bg-gradient-to-br from-[#D97706] to-[#DC2626] text-white'
                : 'bg-gradient-to-br from-[#4F46E5] to-[#6D28D9] text-white'
            }`}
          >
            {isUrgent ? <AlertTriangle className="w-5 h-5" /> : <Megaphone className="w-5 h-5" />}
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span
                className={`text-[11px] font-bold uppercase tracking-[0.14em] inline-flex items-center gap-1 ${
                  isUrgent ? 'text-[#B45309]' : 'text-[#4F46E5]'
                }`}
              >
                {hasUrgentKeywords
                  ? 'Urgent Campus Alert'
                  : current.pinned
                    ? 'Pinned Campus Notice'
                    : 'Campus-Wide Notice'}
              </span>
              {current.pinned && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B45309]">
                  <Pin className="w-3 h-3 shrink-0" />
                  Pinned
                </span>
              )}
              <span className="text-xs text-[#71717A] tabular-nums">
                {current.authorName} · {formatISTDateTime(current.createdAt)}
              </span>
            </div>

            <h2 className="text-base sm:text-lg font-bold text-[#18181B] leading-snug break-words">
              {current.title}
            </h2>

            <p
              className={`text-sm text-[#3F3F46] leading-relaxed whitespace-pre-line break-words ${
                !expanded && isLongBody ? 'line-clamp-2' : ''
              }`}
            >
              {current.body}
            </p>

            {isLongBody && (
              <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                className={`text-xs font-semibold cursor-pointer hover:underline ${
                  isUrgent ? 'text-[#B45309]' : 'text-[#4F46E5]'
                }`}
              >
                {expanded ? 'Show less' : 'Read full notice'}
              </button>
            )}
          </div>
        </div>

        {/* Actions & Multi-Notice Navigation */}
        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2 shrink-0">
          {visibleItems.length > 1 && (
            <div className="inline-flex items-center gap-1 rounded-xl border border-[#E2DFEB] bg-white/90 px-1 py-0.5">
              <button
                type="button"
                aria-label="Previous campus notice"
                title="Previous campus notice"
                onClick={() => {
                  setExpanded(false);
                  setActiveIndex((i) => (i - 1 + visibleItems.length) % visibleItems.length);
                }}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-[#52525B] hover:bg-[#F5F3FF] hover:text-[#241F5D] cursor-pointer transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-1.5 text-xs font-semibold text-[#18181B] tabular-nums">
                {safeIndex + 1} / {visibleItems.length}
              </span>
              <button
                type="button"
                aria-label="Next campus notice"
                title="Next campus notice"
                onClick={() => {
                  setExpanded(false);
                  setActiveIndex((i) => (i + 1) % visibleItems.length);
                }}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-[#52525B] hover:bg-[#F5F3FF] hover:text-[#241F5D] cursor-pointer transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          <Link to="/portal/announcements">
            <Button size="sm" variant="outline">
              All Notices
              <ArrowRight className="w-4 h-4 shrink-0" />
            </Button>
          </Link>

          <button
            type="button"
            aria-label="Dismiss campus announcement"
            title="Dismiss announcement"
            onClick={() => handleDismiss(current.id)}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-[#E2DFEB] bg-white/90 text-[#52525B] hover:bg-white hover:text-[#18181B] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </section>
  );
}
