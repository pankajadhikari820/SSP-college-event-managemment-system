/**
 * Hand-written Binary Min-Heap Priority Queue.
 * Used for ordering the admin's pending approvals (events and certificates) by urgency.
 * Lower urgency score (e.g., earlier event start time or older submission) pops first.
 *
 * Time Complexity:
 * - push(item, priority): O(log n)
 * - pop(): O(log n)
 * - peek(): O(1)
 *
 * Space Complexity:
 * - O(n) for storing n heap entries.
 */

export interface PriorityEntry<T> {
  priority: number;
  item: T;
}

export class MinPriorityQueue<T> {
  private heap: PriorityEntry<T>[] = [];

  get size(): number {
    return this.heap.length;
  }

  isEmpty(): boolean {
    return this.heap.length === 0;
  }

  peek(): T | undefined {
    return this.heap[0]?.item;
  }

  push(item: T, priority: number): void {
    this.heap.push({ item, priority });
    this.siftUp(this.heap.length - 1);
  }

  pop(): T | undefined {
    if (this.heap.length === 0) return undefined;
    const top = this.heap[0].item;
    const last = this.heap.pop()!;
    if (this.heap.length > 0) {
      this.heap[0] = last;
      this.siftDown(0);
    }
    return top;
  }

  toSortedArray(): T[] {
    const clone = new MinPriorityQueue<T>();
    clone.heap = [...this.heap];
    const out: T[] = [];
    while (!clone.isEmpty()) {
      const next = clone.pop();
      if (next !== undefined) out.push(next);
    }
    return out;
  }

  private siftUp(index: number): void {
    let idx = index;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.heap[idx].priority >= this.heap[parent].priority) break;
      [this.heap[idx], this.heap[parent]] = [this.heap[parent], this.heap[idx]];
      idx = parent;
    }
  }

  private siftDown(index: number): void {
    let idx = index;
    const n = this.heap.length;
    while (true) {
      const left = idx * 2 + 1;
      const right = idx * 2 + 2;
      let smallest = idx;

      if (left < n && this.heap[left].priority < this.heap[smallest].priority) {
        smallest = left;
      }
      if (right < n && this.heap[right].priority < this.heap[smallest].priority) {
        smallest = right;
      }
      if (smallest === idx) break;
      [this.heap[idx], this.heap[smallest]] = [this.heap[smallest], this.heap[idx]];
      idx = smallest;
    }
  }
}
