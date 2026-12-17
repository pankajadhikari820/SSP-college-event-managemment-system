import { CustomHashMap } from './HashMap';

/**
 * Hand-written HashSet backed by CustomHashMap.
 * Used to detect duplicate emails and Student IDs inside CSV student import batches.
 *
 * Time Complexity:
 * - add / has / delete: O(1) average, O(n) worst-case.
 *
 * Space Complexity:
 * - O(n) for n distinct keys.
 */
export class CustomHashSet {
  private readonly map: CustomHashMap<true>;

  constructor(initialCapacity = 32) {
    this.map = new CustomHashMap<true>(initialCapacity);
  }

  get size(): number {
    return this.map.size;
  }

  add(value: string): boolean {
    if (this.map.has(value)) {
      return false;
    }
    this.map.set(value, true);
    return true;
  }

  has(value: string): boolean {
    return this.map.has(value);
  }

  delete(value: string): boolean {
    return this.map.delete(value);
  }

  values(): string[] {
    return this.map.entries().map(([key]) => key);
  }
}
