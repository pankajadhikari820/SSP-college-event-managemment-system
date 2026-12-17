import { describe, expect, it } from 'vitest';
import { SearchTrie } from '../src/dsa/Trie';
import { CustomHashMap } from '../src/dsa/HashMap';
import { CustomHashSet } from '../src/dsa/HashSet';
import { binarySearchStudentById } from '../src/dsa/BinarySearch';
import { FIFOQueue } from '../src/dsa/Queue';
import { MinPriorityQueue } from '../src/dsa/PriorityQueue';
import { UndoStack } from '../src/dsa/Stack';
import { DoublyLinkedList } from '../src/dsa/DoublyLinkedList';
import { DateRangeBST } from '../src/dsa/BinarySearchTree';
import { mergeSort } from '../src/dsa/MergeSort';
import { recommendClubsBFS } from '../src/dsa/GraphBFS';
import { findConnectedClubGroupsDFS } from '../src/dsa/GraphDFS';
import {
  findOverlappingIntervals,
  intervalsOverlap,
  minutesToTimeString,
  suggestFreeSlots,
  timeStringToMinutes,
} from '../src/dsa/IntervalOverlap';
import { haversineDistanceMeters } from '../src/dsa/Haversine';

describe('All 14 SSP Portal DSA Modules', () => {
  it('1. SearchTrie: returns prefix and word-token suggestions without duplicates', () => {
    const trie = new SearchTrie<{ id: string; name: string }>();
    trie.insert('Robotics & Automation Society', { id: 'c1', name: 'Robotics & Automation Society' }, 'c1');
    trie.insert('AI & Research Collective', { id: 'c2', name: 'AI & Research Collective' }, 'c2');
    trie.insert('Rotaract Service Club', { id: 'c3', name: 'Rotaract Service Club' }, 'c3');

    expect(trie.searchPrefix('ro').map((c) => c.id)).toEqual(['c1', 'c3']);
    expect(trie.searchPrefix('auto').map((c) => c.id)).toEqual(['c1']);
    expect(trie.searchPrefix('xyz')).toEqual([]);
    expect(trie.searchPrefix('')).toEqual([]);
  });

  it('2. CustomHashMap: joins student rows by UID and supports updates, deletes, and rehash', () => {
    const map = new CustomHashMap<{ name: string; studentId: string }>(8);
    for (let i = 0; i < 40; i += 1) {
      map.set(`uid_${i}`, { name: `Student ${i}`, studentId: `SSP2026${i}` });
    }
    expect(map.size).toBe(40);
    expect(map.get('uid_17')?.studentId).toBe('SSP202617');
    map.set('uid_17', { name: 'Updated', studentId: 'SSP202617' });
    expect(map.get('uid_17')?.name).toBe('Updated');
    expect(map.delete('uid_17')).toBe(true);
    expect(map.get('uid_17')).toBeUndefined();
  });

  it('3. CustomHashSet: detects duplicate emails and Student IDs in CSV batches', () => {
    const set = new CustomHashSet(8);
    expect(set.add('aarav@ssp.edu.in')).toBe(true);
    expect(set.add('diya@ssp.edu.in')).toBe(true);
    expect(set.add('aarav@ssp.edu.in')).toBe(false);
    expect(set.has('diya@ssp.edu.in')).toBe(true);
    expect(set.size).toBe(2);
  });

  it('4. FIFOQueue: promotes waitlisted students in strict FIFO order', () => {
    const q = new FIFOQueue<string>();
    q.enqueue('student_1');
    q.enqueue('student_2');
    q.enqueue('student_3');
    expect(q.size).toBe(3);
    expect(q.peek()).toBe('student_1');
    expect(q.dequeue()).toBe('student_1');
    expect(q.dequeue()).toBe('student_2');
    expect(q.toArray()).toEqual(['student_3']);
    expect(q.dequeue()).toBe('student_3');
    expect(q.dequeue()).toBeUndefined();
    expect(q.isEmpty()).toBe(true);
  });

  it('5. MinPriorityQueue: orders admin pending approvals by earliest urgency timestamp', () => {
    const pq = new MinPriorityQueue<string>();
    pq.push('ev_later', 3000);
    pq.push('ev_urgent', 1000);
    pq.push('ev_mid', 2000);
    expect(pq.peek()).toBe('ev_urgent');
    expect(pq.toSortedArray()).toEqual(['ev_urgent', 'ev_mid', 'ev_later']);
    expect(pq.pop()).toBe('ev_urgent');
    expect(pq.pop()).toBe('ev_mid');
    expect(pq.pop()).toBe('ev_later');
  });

  it('6. UndoStack: restores unsaved custom question edits in LIFO order', () => {
    const stack = new UndoStack<string[]>(3);
    stack.push(['Q1']);
    stack.push(['Q1', 'Q2']);
    stack.push(['Q1', 'Q2', 'Q3']);
    stack.push(['Q1', 'Q2', 'Q3', 'Q4']); // capacity 3 evicts oldest
    expect(stack.size).toBe(3);
    expect(stack.pop()).toEqual(['Q1', 'Q2', 'Q3', 'Q4']);
    expect(stack.pop()).toEqual(['Q1', 'Q2', 'Q3']);
    expect(stack.pop()).toEqual(['Q1', 'Q2']);
    expect(stack.isEmpty()).toBe(true);
  });

  it('7. DoublyLinkedList: supports forward and backward event gallery navigation', () => {
    const dll = new DoublyLinkedList<string>();
    dll.append('photo1');
    dll.append('photo2');
    dll.append('photo3');
    expect(dll.current()).toBe('photo1');
    expect(dll.hasPrev()).toBe(false);
    expect(dll.hasNext()).toBe(true);
    expect(dll.next()).toBe('photo2');
    expect(dll.next()).toBe('photo3');
    expect(dll.hasNext()).toBe(false);
    expect(dll.prev()).toBe('photo2');
    expect(dll.moveToIndex(0)).toBe('photo1');
  });

  it('8. DateRangeBST: returns records within inclusive timestamp window (including skewed input)', () => {
    const bst = new DateRangeBST<string>();
    // Insert chronologically (worst-case skewed tree behavior verified correct)
    const days = [1000, 2000, 3000, 4000, 5000];
    for (const ts of days) {
      bst.insert(ts, `rec_${ts}`);
    }
    bst.insert(3000, 'rec_3000_dup');
    expect(bst.size).toBe(6);
    expect(bst.rangeSearch(2000, 4000)).toEqual([
      'rec_2000',
      'rec_3000',
      'rec_3000_dup',
      'rec_4000',
    ]);
  });

  it('9. MergeSort: performs stable O(n log n) sort for participation reports', () => {
    const rows = [
      { id: 1, name: 'Diya', order: 1 },
      { id: 2, name: 'Aarav', order: 2 },
      { id: 3, name: 'Diya', order: 3 },
      { id: 4, name: 'Chirag', order: 4 },
    ];
    const sorted = mergeSort(rows, (a, b) => a.name.localeCompare(b.name));
    expect(sorted.map((r) => `${r.name}:${r.order}`)).toEqual([
      'Aarav:2',
      'Chirag:4',
      'Diya:1',
      'Diya:3',
    ]);
  });

  it('10. BinarySearch: looks up Student ID in O(log n) over sorted list', () => {
    const sortedRoster = [
      { uid: 'u1', studentId: 'SSP24001', name: 'Aarav' },
      { uid: 'u2', studentId: 'SSP24009', name: 'Bhavna' },
      { uid: 'u3', studentId: 'SSP24014', name: 'Chirag' },
      { uid: 'u4', studentId: 'SSP24032', name: 'Diya' },
    ];
    expect(binarySearchStudentById(sortedRoster, 'ssp24014')?.name).toBe('Chirag');
    expect(binarySearchStudentById(sortedRoster, 'SSP99999')).toBeNull();
  });

  it('11. GraphBFS: recommends related clubs by hop distance and co-participation weight', () => {
    const adj = new Map([
      ['c1', [{ targetClubId: 'c2', weight: 3 }, { targetClubId: 'c3', weight: 1 }]],
      ['c2', [{ targetClubId: 'c1', weight: 3 }, { targetClubId: 'c4', weight: 5 }]],
      ['c3', [{ targetClubId: 'c1', weight: 1 }]],
      ['c4', [{ targetClubId: 'c2', weight: 5 }]],
    ]);
    const recs = recommendClubsBFS(adj, ['c1'], 3);
    expect(recs.map((r) => r.clubId)).toEqual(['c2', 'c3', 'c4']);
    expect(recs[0].hopDistance).toBe(1);
    expect(recs[2].hopDistance).toBe(2);
  });

  it('12. GraphDFS: identifies connected club components in admin analytics', () => {
    const clubIds = ['c1', 'c2', 'c3', 'c4', 'c5'];
    const adj = new Map([
      ['c1', [{ targetClubId: 'c2', weight: 2 }]],
      ['c2', [{ targetClubId: 'c1', weight: 2 }, { targetClubId: 'c3', weight: 1 }]],
      ['c3', [{ targetClubId: 'c2', weight: 1 }]],
      ['c4', [{ targetClubId: 'c5', weight: 1 }]],
      ['c5', [{ targetClubId: 'c4', weight: 1 }]],
    ]);
    const groups = findConnectedClubGroupsDFS(clubIds, adj);
    expect(groups).toEqual([
      ['c1', 'c2', 'c3'],
      ['c4', 'c5'],
    ]);
  });

  it('13. IntervalOverlap (Greedy): detects venue clashes and suggests free slots', () => {
    const existing = [
      { id: 's1', startMinutes: timeStringToMinutes('10:00'), endMinutes: timeStringToMinutes('12:00') },
      { id: 's2', startMinutes: timeStringToMinutes('14:00'), endMinutes: timeStringToMinutes('16:00') },
    ];
    expect(
      intervalsOverlap(
        { startMinutes: timeStringToMinutes('11:30'), endMinutes: timeStringToMinutes('13:00') },
        existing[0],
      ),
    ).toBe(true);
    expect(
      findOverlappingIntervals(
        { startMinutes: timeStringToMinutes('12:00'), endMinutes: timeStringToMinutes('14:00') },
        existing,
      ),
    ).toHaveLength(0);

    const free = suggestFreeSlots(existing, 120);
    expect(free.map((f) => `${minutesToTimeString(f.startMinutes)}-${minutesToTimeString(f.endMinutes)}`)).toEqual([
      '08:00-10:00',
      '12:00-14:00',
      '16:00-18:00',
    ]);
  });

  it('14. Haversine: computes accurate distance inside and outside a 100m geofence', () => {
    const venueLat = 18.5204;
    const venueLng = 73.8567;
    expect(haversineDistanceMeters(venueLat, venueLng, venueLat, venueLng)).toBe(0);

    // ~45 meters north
    const insideDist = haversineDistanceMeters(venueLat, venueLng, venueLat + 0.0004, venueLng);
    expect(insideDist).toBeGreaterThan(35);
    expect(insideDist).toBeLessThan(60);

    // ~550 meters north
    const outsideDist = haversineDistanceMeters(venueLat, venueLng, venueLat + 0.005, venueLng);
    expect(outsideDist).toBeGreaterThan(500);
  });
});
