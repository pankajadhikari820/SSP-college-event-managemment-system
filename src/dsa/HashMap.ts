/**
 * Hand-written HashMap using separate chaining with dynamic rehashing.
 * Used for O(1) average joining of membership/attendance rows with student records.
 *
 * Time Complexity:
 * - set / get / has / delete: O(1) average, O(n) worst-case if all keys collide.
 * - rehash: O(n) amortized to O(1) per insertion.
 *
 * Space Complexity:
 * - O(n + b) where n is number of stored entries and b is bucket array capacity.
 */

interface HashEntry<V> {
  key: string;
  value: V;
}

export class CustomHashMap<V> {
  private buckets: HashEntry<V>[][];
  private entryCount = 0;
  private static readonly MAX_LOAD_FACTOR = 0.75;

  constructor(initialCapacity = 32) {
    const capacity = Math.max(8, initialCapacity);
    this.buckets = Array.from({ length: capacity }, () => []);
  }

  get size(): number {
    return this.entryCount;
  }

  private hash(key: string, bucketCount: number): number {
    // FNV-1a 32-bit hash for uniform string key distribution
    let h = 2166136261;
    for (let i = 0; i < key.length; i += 1) {
      h ^= key.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) % bucketCount;
  }

  private resize(): void {
    const newCapacity = this.buckets.length * 2;
    const nextBuckets: HashEntry<V>[][] = Array.from({ length: newCapacity }, () => []);
    for (const bucket of this.buckets) {
      for (const entry of bucket) {
        const idx = this.hash(entry.key, newCapacity);
        nextBuckets[idx].push(entry);
      }
    }
    this.buckets = nextBuckets;
  }

  set(key: string, value: V): void {
    if ((this.entryCount + 1) / this.buckets.length > CustomHashMap.MAX_LOAD_FACTOR) {
      this.resize();
    }
    const idx = this.hash(key, this.buckets.length);
    const bucket = this.buckets[idx];
    for (let i = 0; i < bucket.length; i += 1) {
      if (bucket[i].key === key) {
        bucket[i].value = value;
        return;
      }
    }
    bucket.push({ key, value });
    this.entryCount += 1;
  }

  get(key: string): V | undefined {
    const idx = this.hash(key, this.buckets.length);
    const bucket = this.buckets[idx];
    for (let i = 0; i < bucket.length; i += 1) {
      if (bucket[i].key === key) {
        return bucket[i].value;
      }
    }
    return undefined;
  }

  has(key: string): boolean {
    return this.get(key) !== undefined;
  }

  delete(key: string): boolean {
    const idx = this.hash(key, this.buckets.length);
    const bucket = this.buckets[idx];
    for (let i = 0; i < bucket.length; i += 1) {
      if (bucket[i].key === key) {
        bucket.splice(i, 1);
        this.entryCount -= 1;
        return true;
      }
    }
    return false;
  }

  entries(): Array<[string, V]> {
    const out: Array<[string, V]> = [];
    for (const bucket of this.buckets) {
      for (const entry of bucket) {
        out.push([entry.key, entry.value]);
      }
    }
    return out;
  }
}
