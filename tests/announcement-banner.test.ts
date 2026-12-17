import { describe, expect, it } from 'vitest';
import {
  isUrgentAnnouncement,
  selectCampusBannerNotices,
} from '../src/components/CampusAnnouncementBanner';
import type { AnnouncementItem } from '../src/shared/types';

function makeAnnouncement(overrides: Partial<AnnouncementItem>): AnnouncementItem {
  return {
    id: 'a1',
    scope: 'college',
    clubId: null,
    clubName: null,
    title: 'General Campus Update',
    body: 'Standard bulletin for students.',
    pinned: false,
    published: true,
    authorName: 'SSP Admin',
    createdAt: '2026-12-17T08:00:00.000Z',
    updatedAt: '2026-12-17T08:00:00.000Z',
    createdBy: 'admin_1',
    ...overrides,
  };
}

describe('CampusAnnouncementBanner notice selection', () => {
  it('flags pinned or urgent-keyword announcements as urgent', () => {
    expect(isUrgentAnnouncement(makeAnnouncement({ pinned: true }))).toBe(true);
    expect(
      isUrgentAnnouncement(makeAnnouncement({ title: 'URGENT: Main Gate Maintenance' })),
    ).toBe(true);
    expect(
      isUrgentAnnouncement(
        makeAnnouncement({ body: 'Session rescheduled due to heavy rain alert.' }),
      ),
    ).toBe(true);
    expect(isUrgentAnnouncement(makeAnnouncement({}))).toBe(false);
  });

  it('includes only published college-wide notices, excludes dismissed IDs, and prioritizes urgent notices first', () => {
    const items: AnnouncementItem[] = [
      makeAnnouncement({
        id: 'club-1',
        scope: 'club',
        clubId: 'c1',
        pinned: true,
        title: 'Club Meeting Urgent',
      }),
      makeAnnouncement({
        id: 'college-old-regular',
        createdAt: '2026-12-16T08:00:00.000Z',
        title: 'Library Timings',
      }),
      makeAnnouncement({
        id: 'college-new-regular',
        createdAt: '2026-12-17T10:00:00.000Z',
        title: 'Annual Magazine Submissions',
      }),
      makeAnnouncement({
        id: 'college-urgent-older',
        createdAt: '2026-12-15T08:00:00.000Z',
        pinned: true,
        title: 'Exam Schedule Update',
      }),
      makeAnnouncement({
        id: 'college-dismissed',
        pinned: true,
        title: 'Dismissed Notice',
      }),
      makeAnnouncement({
        id: 'college-unpublished',
        published: false,
        pinned: true,
        title: 'Draft Notice',
      }),
    ];

    const selected = selectCampusBannerNotices(items, new Set(['college-dismissed']));
    expect(selected.map((s) => s.id)).toEqual([
      'college-urgent-older',
      'college-new-regular',
      'college-old-regular',
    ]);
  });
});
