/**
 * Greedy Interval Overlap detection and free-slot suggestion for practice session venue bookings.
 *
 * Time Complexity:
 * - hasIntervalOverlap / findOverlappingIntervals: O(n) scan over existing bookings on the same date/venue.
 * - suggestFreeSlots: O(n log n) sorting intervals + O(n) greedy gap scan.
 *
 * Space Complexity:
 * - O(n) for sorted interval array and suggested slot list.
 */

export interface TimeInterval {
  id?: string;
  startMinutes: number; // minutes from 00:00 (e.g., 09:30 -> 570)
  endMinutes: number;
  label?: string;
}

export function timeStringToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number.parseInt(hStr ?? '0', 10);
  const m = Number.parseInt(mStr ?? '0', 10);
  return h * 60 + m;
}

export function minutesToTimeString(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, totalMinutes));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function intervalsOverlap(a: TimeInterval, b: TimeInterval): boolean {
  return a.startMinutes < b.endMinutes && b.startMinutes < a.endMinutes;
}

export function findOverlappingIntervals(
  candidate: TimeInterval,
  existing: readonly TimeInterval[],
): TimeInterval[] {
  return existing.filter((slot) => slot.id !== candidate.id && intervalsOverlap(candidate, slot));
}

/**
 * Greedily scans sorted intervals within [dayStartMinutes, dayEndMinutes]
 * and returns non-overlapping free slots of at least `durationMinutes`.
 */
export function suggestFreeSlots(
  existing: readonly TimeInterval[],
  durationMinutes: number,
  dayStartMinutes = 8 * 60,
  dayEndMinutes = 20 * 60,
  maxSuggestions = 4,
): TimeInterval[] {
  if (durationMinutes <= 0) return [];
  const sorted = [...existing]
    .filter((i) => i.endMinutes > dayStartMinutes && i.startMinutes < dayEndMinutes)
    .sort((a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes);

  const suggestions: TimeInterval[] = [];
  let cursor = dayStartMinutes;

  for (const booking of sorted) {
    if (booking.startMinutes - cursor >= durationMinutes) {
      suggestions.push({
        startMinutes: cursor,
        endMinutes: cursor + durationMinutes,
      });
      if (suggestions.length >= maxSuggestions) return suggestions;
    }
    cursor = Math.max(cursor, booking.endMinutes);
  }

  if (dayEndMinutes - cursor >= durationMinutes && suggestions.length < maxSuggestions) {
    suggestions.push({
      startMinutes: cursor,
      endMinutes: cursor + durationMinutes,
    });
  }

  return suggestions;
}
