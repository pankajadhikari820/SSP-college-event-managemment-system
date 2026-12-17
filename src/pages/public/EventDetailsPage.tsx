import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CalendarDays, ChevronLeft, ChevronRight, Clock, ShieldCheck, Star, Users } from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout';
import { EventCoverBanner } from '../../components/EventCardVisual';
import { VenueMap } from '../../components/VenueMap';
import { Button, ErrorBanner, LoadingRows, Panel, StatusText } from '../../components/ui/primitives';
import { apiFetch } from '../../lib/api';
import { MediaImage } from '../../components/MediaImage';
import { DoublyLinkedList } from '../../dsa/DoublyLinkedList';
import { formatISTDateTime } from '../../shared/ist';
import type { EventRecord, FeedbackItem, GalleryPhoto } from '../../shared/types';

export function EventDetailsPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const [galleryIndex, setGalleryIndex] = useState(0);

  const query = useQuery({
    queryKey: ['public-event-detail', eventId],
    enabled: Boolean(eventId),
    queryFn: () =>
      apiFetch<{ event: EventRecord; feedbacks: FeedbackItem[]; gallery: GalleryPhoto[] }>(
        `/api/public/events/${eventId}`,
        { skipAuth: true },
      ),
  });

  // Doubly Linked List (src/dsa/DoublyLinkedList.ts) for gallery previous/next navigation
  const galleryNavigation = useMemo(() => {
    const photos = query.data?.gallery ?? [];
    const dll = new DoublyLinkedList<GalleryPhoto>();
    for (const p of photos) dll.append(p);
    if (photos.length > 0) {
      dll.moveToIndex(Math.min(galleryIndex, photos.length - 1));
    }
    return {
      total: dll.size,
      current: dll.current(),
      hasPrev: dll.hasPrev(),
      hasNext: dll.hasNext(),
    };
  }, [query.data?.gallery, galleryIndex]);

  return (
    <PublicLayout>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <Link
          to="/events"
          className="min-h-[44px] inline-flex items-center gap-2 text-sm font-medium text-[#52525B] hover:text-[#241F5D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] rounded-xl px-1 transition-colors"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          Back to Campus Events
        </Link>

        {query.isLoading ? (
          <LoadingRows count={4} />
        ) : query.isError ? (
          <ErrorBanner message={query.error.message} onRetry={() => void query.refetch()} />
        ) : query.data ? (
          <div className="space-y-6 ssp-fade-up">
            <Panel className="overflow-hidden">
              <EventCoverBanner
                posterMediaId={query.data.event.posterMediaId}
                category={query.data.event.category}
                title={query.data.event.title}
                status={query.data.event.status}
                startAt={query.data.event.startAt}
                heightClass="h-56 sm:h-72"
              />
              <div className="p-6 sm:p-8 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-[#71717A] flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-[#4F46E5]">
                      {query.data.event.type === 'college'
                        ? 'College Event'
                        : query.data.event.clubName ?? 'Club Event'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{query.data.event.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{query.data.event.participationMode}</span>
                  </div>
                  <StatusText status={query.data.event.status} />
                </div>

                <h1 className="text-2xl sm:text-4xl font-bold text-[#241F5D] leading-tight">
                  {query.data.event.title}
                </h1>
                <p className="text-sm sm:text-base text-[#52525B] leading-relaxed whitespace-pre-line">
                  {query.data.event.description}
                </p>

                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 p-4 rounded-2xl bg-[#FAF8F5] border border-[#E6E3EE] text-xs">
                  <div className="space-y-1">
                    <p className="text-[#71717A] inline-flex items-center gap-1.5">
                      <CalendarDays className="w-3.5 h-3.5 text-[#4F46E5]" />
                      Event Schedule
                    </p>
                    <p className="font-semibold text-[#18181B] tabular-nums">
                      {formatISTDateTime(query.data.event.startAt)}
                    </p>
                    <p className="text-[#52525B] tabular-nums">
                      to {formatISTDateTime(query.data.event.endAt)}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[#71717A] inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#4F46E5]" />
                      Registration Window
                    </p>
                    <p className="font-semibold text-[#18181B] tabular-nums">
                      Closes {formatISTDateTime(query.data.event.registrationCloseAt)}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[#71717A] inline-flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-[#4F46E5]" />
                      Capacity
                    </p>
                    <p className="font-semibold text-[#18181B] tabular-nums">
                      {query.data.event.registeredCount} / {query.data.event.capacity} registered
                      {query.data.event.waitlistCount > 0
                        ? ` (${query.data.event.waitlistCount} waitlisted)`
                        : ''}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[#71717A] inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#4F46E5]" />
                      Eligibility
                    </p>
                    <p className="font-semibold text-[#18181B]">{query.data.event.eligibility}</p>
                  </div>
                </div>

                {query.data.event.instructions && (
                  <div className="pt-4 border-t border-[#F1EFF6] text-sm">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-[#241F5D] mb-1.5">
                      Participant Instructions
                    </h2>
                    <p className="text-[#52525B] whitespace-pre-line leading-relaxed">
                      {query.data.event.instructions}
                    </p>
                  </div>
                )}

                {query.data.event.status === 'published' && (
                  <div className="pt-2">
                    <Link to={`/portal/events?eventId=${query.data.event.id}`}>
                      <Button size="lg">Register in Student Portal</Button>
                    </Link>
                  </div>
                )}
              </div>
            </Panel>

            <Panel className="p-6 space-y-3">
              <h2 className="text-base font-bold text-[#241F5D]">
                Event Venue ({query.data.event.venue.name})
              </h2>
              <VenueMap
                lat={query.data.event.venue.lat}
                lng={query.data.event.venue.lng}
                venueLabel={query.data.event.venue.name}
                interactive={false}
                showUserLocation={false}
                showGeofence={false}
                autoLocateOnMount={false}
                heightClass="h-64"
              />
            </Panel>

            {/* Photo Gallery (Doubly Linked List navigation) */}
            {galleryNavigation.total > 0 && galleryNavigation.current && (
              <Panel className="p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-base font-bold text-[#241F5D]">
                    Event Photo Gallery ({galleryIndex + 1} of {galleryNavigation.total})
                  </h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!galleryNavigation.hasPrev}
                      onClick={() => setGalleryIndex((i) => Math.max(0, i - 1))}
                    >
                      <ChevronLeft className="w-4 h-4 shrink-0" />
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!galleryNavigation.hasNext}
                      onClick={() =>
                        setGalleryIndex((i) => Math.min(galleryNavigation.total - 1, i + 1))
                      }
                    >
                      Next
                      <ChevronRight className="w-4 h-4 shrink-0" />
                    </Button>
                  </div>
                </div>
                <div className="rounded-2xl overflow-hidden border border-[#E7E5EC] bg-[#FAF8F5]">
                  <MediaImage
                    mediaId={galleryNavigation.current.mediaId}
                    alt={galleryNavigation.current.caption || 'Event gallery photo'}
                    className="w-full max-h-96 object-contain mx-auto"
                  />
                  {galleryNavigation.current.caption && (
                    <p className="px-4 py-2.5 text-xs text-[#52525B] border-t border-[#E7E5EC] bg-white">
                      {galleryNavigation.current.caption}
                    </p>
                  )}
                </div>
              </Panel>
            )}

            {/* Attendee Feedback */}
            {query.data.feedbacks.length > 0 && (
              <Panel className="p-5 sm:p-6 space-y-4">
                <h2 className="text-base font-bold text-[#241F5D]">
                  Attendee Ratings &amp; Feedback ({query.data.feedbacks.length})
                </h2>
                <div className="divide-y divide-[#F1EFF6]">
                  {query.data.feedbacks.map((fb) => (
                    <div key={fb.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#18181B]">{fb.authorName}</span>
                        <span className="inline-flex items-center gap-1 text-[#B45309] font-semibold tabular-nums shrink-0">
                          <Star className="w-4 h-4 fill-current shrink-0" />
                          {fb.rating} / 5
                        </span>
                      </div>
                      <p className="text-sm text-[#52525B] leading-relaxed">{fb.comment}</p>
                    </div>
                  ))}
                </div>
              </Panel>
            )}
          </div>
        ) : null}
      </div>
    </PublicLayout>
  );
}
