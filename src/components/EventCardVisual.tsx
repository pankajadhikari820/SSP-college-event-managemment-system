import React from 'react';
import { MediaImage } from './MediaImage';
import symposiumCover from '../assets/images/event_symposium_cover_1797503173737.jpg';
import culturalCover from '../assets/images/event_cultural_cover_1797503175680.jpg';
import workshopCover from '../assets/images/event_workshop_cover_1797503174038.jpg';

const CATEGORY_ART: Record<string, { src: string; gradient: string }> = {
  Technical: {
    src: symposiumCover,
    gradient: 'from-[#312E81] via-[#4F46E5] to-[#6D28D9]',
  },
  Academic: {
    src: symposiumCover,
    gradient: 'from-[#241F5D] via-[#4338CA] to-[#6366F1]',
  },
  Cultural: {
    src: culturalCover,
    gradient: 'from-[#4C1D95] via-[#6D28D9] to-[#B45309]',
  },
  Arts: {
    src: culturalCover,
    gradient: 'from-[#5B21B6] via-[#7C3AED] to-[#C9931A]',
  },
  Workshop: {
    src: workshopCover,
    gradient: 'from-[#3730A3] via-[#6366F1] to-[#8B5CF6]',
  },
  Sports: {
    src: workshopCover,
    gradient: 'from-[#1E1B4B] via-[#4338CA] to-[#0F766E]',
  },
  Social: {
    src: culturalCover,
    gradient: 'from-[#312E81] via-[#6D28D9] to-[#C9931A]',
  },
};

export function getEventDateBadge(iso: string): { month: string; day: string } {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return { month: 'TBD', day: '--' };
  const month = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    month: 'short',
  })
    .format(date)
    .toUpperCase();
  const day = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
  }).format(date);
  return { month, day };
}

export function getEventCardSurfaceClass(status: string): string {
  if (status === 'ongoing') {
    return 'bg-white border border-[#C7D2FE] ring-1 ring-[#4F46E5]/15 shadow-[0_8px_28px_rgba(79,70,229,0.08)] hover:-translate-y-0.5 hover:shadow-[0_14px_34px_rgba(79,70,229,0.12)]';
  }
  if (status === 'completed') {
    return 'bg-[#FCFBFA] border border-[#E6E3EE] shadow-[0_1px_2px_rgba(24,24,27,0.03)] opacity-95 hover:opacity-100';
  }
  return 'bg-white border border-[#E6E3EE] shadow-[0_2px_8px_rgba(24,24,27,0.035)] hover:border-[#CFC9E2] hover:shadow-[0_14px_32px_rgba(49,46,129,0.08)] hover:-translate-y-0.5';
}

export function EventCoverBanner({
  posterMediaId,
  category,
  title,
  status,
  startAt,
  heightClass = 'h-44',
}: {
  posterMediaId?: string | null;
  category: string;
  title: string;
  status: string;
  startAt: string;
  heightClass?: string;
}) {
  const fallback = CATEGORY_ART[category] ?? {
    src: symposiumCover,
    gradient: 'from-[#312E81] via-[#4F46E5] to-[#6D28D9]',
  };
  const dateBadge = getEventDateBadge(startAt);
  const isCompleted = status === 'completed';

  return (
    <div
      className={`relative w-full ${heightClass} overflow-hidden bg-gradient-to-br ${fallback.gradient}`}
    >
      {posterMediaId ? (
        <MediaImage
          mediaId={posterMediaId}
          alt={title}
          className={`w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.035] ${
            isCompleted ? 'saturate-[0.7]' : ''
          }`}
        />
      ) : (
        <img
          src={fallback.src}
          alt={title}
          loading="lazy"
          className={`w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.035] ${
            isCompleted ? 'saturate-[0.65] brightness-[0.94]' : ''
          }`}
        />
      )}

      {/* Subtle gradient scrim for crisp corner readability */}
      <div
        className="absolute inset-0 bg-gradient-to-t from-[#18181B]/65 via-[#18181B]/12 to-transparent pointer-events-none"
        aria-hidden="true"
      />

      {/* Top-left editorial calendar stamp */}
      <div className="absolute top-3 left-3 rounded-xl bg-white/95 backdrop-blur-xs border border-white/70 px-2.5 py-1.5 text-center shadow-sm min-w-[46px]">
        <span className="block text-[10px] font-bold tracking-wider text-[#4F46E5] leading-none">
          {dateBadge.month}
        </span>
        <span className="block text-base font-extrabold text-[#18181B] leading-tight mt-0.5 tabular-nums">
          {dateBadge.day}
        </span>
      </div>

      {/* Bottom-left subtle category line */}
      <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold tracking-wider uppercase text-white/95 drop-shadow-xs truncate">
          {category}
        </span>
      </div>
    </div>
  );
}
