/**
 * Hand-written FIFO Queue using a singly-linked list for O(1) enqueue and dequeue.
 * Used for waitlist promotion order (automatic FIFO promotion when capacity opens).
 *
 * Time Complexity:
 * - enqueue(item): O(1)
 * - dequeue(): O(1)
 * - peek(): O(1)
 *
 * Space Complexity:
 * - O(n) where n is the number of queued elements.
 */

interface QueueNode<T> {
  value: T;
  next: QueueNode<T> | null;
}

export class FIFOQueue<T> {
  private head: QueueNode<T> | null = null;
  private tail: QueueNode<T> | null = null;
  private length = 0;

  get size(): number {
    return this.length;
  }

  isEmpty(): boolean {
    return this.length === 0;
  }

  enqueue(value: T): void {
    const node: QueueNode<T> = { value, next: null };
    if (this.tail) {
      this.tail.next = node;
    } else {
      this.head = node;
    }
    this.tail = node;
    this.length += 1;
  }

  dequeue(): T | undefined {
    if (!this.head) return undefined;
    const value = this.head.value;
    this.head = this.head.next;
    if (!this.head) {
      this.tail = null;
    }
    this.length -= 1;
    return value;
  }

  peek(): T | undefined {
    return this.head?.value;
  }

  toArray(): T[] {
    const out: T[] = [];
    let current = this.head;
    while (current) {
      out.push(current.value);
      current = current.next;
    }
    return out;
  }
}
