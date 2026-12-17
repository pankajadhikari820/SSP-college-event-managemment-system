import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronLeft, ChevronRight, Star } from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout';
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
          className="min-h-[44px] inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-[#312E81] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] rounded-lg px-1"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          Back to Campus Events
        </Link>

        {query.isLoading ? (
          <LoadingRows count={4} />
        ) : query.isError ? (
          <ErrorBanner message={query.error.message} onRetry={() => void query.refetch()} />
        ) : query.data ? (
          <>
            <Panel className="overflow-hidden">
              {query.data.event.posterMediaId && (
                <MediaImage
                  mediaId={query.data.event.posterMediaId}
                  alt={`${query.data.event.title} poster`}
                  className="w-full max-h-80 object-cover border-b border-slate-200"
                />
              )}
              <div className="p-6 sm:p-8 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-slate-500 flex items-center gap-2">
                    <span>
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

                <h1 className="text-2xl sm:text-3xl font-bold text-[#312E81]">
                  {query.data.event.title}
                </h1>
                <p className="text-sm sm:text-base text-slate-700 leading-relaxed whitespace-pre-line">
                  {query.data.event.description}
                </p>

                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-slate-200 text-xs">
                  <div>
                    <p className="text-slate-500">Event Schedule</p>
                    <p className="font-medium text-slate-900 mt-0.5 tabular-nums">
                      {formatISTDateTime(query.data.event.startAt)}
                    </p>
                    <p className="text-slate-600 tabular-nums">
                      to {formatISTDateTime(query.data.event.endAt)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Registration Window</p>
                    <p className="font-medium text-slate-900 mt-0.5 tabular-nums">
                      Closes {formatISTDateTime(query.data.event.registrationCloseAt)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Capacity</p>
                    <p className="font-medium text-slate-900 mt-0.5 tabular-nums">
                      {query.data.event.registeredCount} / {query.data.event.capacity} registered
                      {query.data.event.waitlistCount > 0
                        ? ` (${query.data.event.waitlistCount} waitlisted)`
                        : ''}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Eligibility</p>
                    <p className="font-medium text-slate-900 mt-0.5">{query.data.event.eligibility}</p>
                  </div>
                </div>

                {query.data.event.instructions && (
                  <div className="pt-4 border-t border-slate-200 text-sm">
                    <h2 className="text-xs font-semibold text-slate-900 mb-1">Instructions</h2>
                    <p className="text-slate-600 whitespace-pre-line">{query.data.event.instructions}</p>
                  </div>
                )}

                {query.data.event.status === 'published' && (
                  <div className="pt-2">
                    <Link to={`/portal/events?eventId=${query.data.event.id}`}>
                      <Button>Register in Student Portal</Button>
                    </Link>
                  </div>
                )}
              </div>
            </Panel>

            <Panel className="p-6 space-y-3">
              <h2 className="text-base font-semibold text-[#312E81]">
                Venue &amp; Geofence ({query.data.event.venue.name})
              </h2>
              <VenueMap
                lat={query.data.event.venue.lat}
                lng={query.data.event.venue.lng}
                radiusMeters={query.data.event.venue.radiusMeters}
                venueLabel={query.data.event.venue.name}
                heightClass="h-64"
              />
            </Panel>

            {/* Photo Gallery (Doubly Linked List navigation) */}
            {galleryNavigation.total > 0 && galleryNavigation.current && (
              <Panel className="p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-base font-semibold text-[#312E81]">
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
                <div className="rounded-lg overflow-hidden border border-slate-200 bg-slate-50">
                  <MediaImage
                    mediaId={galleryNavigation.current.mediaId}
                    alt={galleryNavigation.current.caption || 'Event gallery photo'}
                    className="w-full max-h-96 object-contain mx-auto"
                  />
                  {galleryNavigation.current.caption && (
                    <p className="px-4 py-2.5 text-xs text-slate-600 border-t border-slate-200 bg-white">
                      {galleryNavigation.current.caption}
                    </p>
                  )}
                </div>
              </Panel>
            )}

            {/* Attendee Feedback */}
            {query.data.feedbacks.length > 0 && (
              <Panel className="p-5 sm:p-6 space-y-4">
                <h2 className="text-base font-semibold text-[#312E81]">
                  Attendee Ratings &amp; Feedback ({query.data.feedbacks.length})
                </h2>
                <div className="divide-y divide-slate-100">
                  {query.data.feedbacks.map((fb) => (
                    <div key={fb.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900">{fb.authorName}</span>
                        <span className="inline-flex items-center gap-1 text-[#B88912] font-medium tabular-nums shrink-0">
                          <Star className="w-4 h-4 fill-current shrink-0" />
                          {fb.rating} / 5
                        </span>
                      </div>
                      <p className="text-sm text-slate-600">{fb.comment}</p>
                    </div>
                  ))}
                </div>
              </Panel>
            )}
          </>
        ) : null}
      </div>
    </PublicLayout>
  );
}
