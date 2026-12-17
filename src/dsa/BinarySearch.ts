/**
 * Hand-written Binary Search over a sorted array.
 * Used for Student ID lookup in sorted student directories and rosters.
 *
 * Time Complexity:
 * - O(log n) comparisons on a pre-sorted array of length n.
 *
 * Space Complexity:
 * - O(1) iterative auxiliary space.
 */
export function binarySearchByKey<T>(
  sortedItems: readonly T[],
  targetKey: string,
  getKey: (item: T) => string,
): T | null {
  const normalizedTarget = targetKey.trim().toLowerCase();
  if (!normalizedTarget || sortedItems.length === 0) return null;

  let low = 0;
  let high = sortedItems.length - 1;

  while (low <= high) {
    const mid = low + ((high - low) >> 1);
    const midKey = getKey(sortedItems[mid]).trim().toLowerCase();
    if (midKey === normalizedTarget) {
      return sortedItems[mid];
    }
    if (midKey < normalizedTarget) {
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return null;
}

export function binarySearchStudentById<T extends { studentId?: string | null }>(
  sortedStudents: readonly T[],
  studentId: string,
): T | null {
  return binarySearchByKey(sortedStudents, studentId, (s) => s.studentId ?? '');
}
