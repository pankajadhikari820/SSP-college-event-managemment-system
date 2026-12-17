/**
 * Hand-written Doubly Linked List for previous and next navigation through an event photo gallery.
 *
 * Time Complexity:
 * - append(value): O(1)
 * - next() / prev(): O(1)
 * - moveToIndex(i): O(n)
 *
 * Space Complexity:
 * - O(n) for n gallery photos.
 */

interface DLLNode<T> {
  value: T;
  prev: DLLNode<T> | null;
  next: DLLNode<T> | null;
}

export class DoublyLinkedList<T> {
  private head: DLLNode<T> | null = null;
  private tail: DLLNode<T> | null = null;
  private cursor: DLLNode<T> | null = null;
  private length = 0;

  get size(): number {
    return this.length;
  }

  append(value: T): void {
    const node: DLLNode<T> = { value, prev: this.tail, next: null };
    if (this.tail) {
      this.tail.next = node;
    } else {
      this.head = node;
      this.cursor = node;
    }
    this.tail = node;
    this.length += 1;
  }

  current(): T | null {
    return this.cursor ? this.cursor.value : null;
  }

  hasNext(): boolean {
    return Boolean(this.cursor?.next);
  }

  hasPrev(): boolean {
    return Boolean(this.cursor?.prev);
  }

  next(): T | null {
    if (this.cursor?.next) {
      this.cursor = this.cursor.next;
    }
    return this.current();
  }

  prev(): T | null {
    if (this.cursor?.prev) {
      this.cursor = this.cursor.prev;
    }
    return this.current();
  }

  moveToIndex(index: number): T | null {
    if (index < 0 || index >= this.length) return this.current();
    let node = this.head;
    let i = 0;
    while (node && i < index) {
      node = node.next;
      i += 1;
    }
    if (node) {
      this.cursor = node;
    }
    return this.current();
  }

  toArray(): T[] {
    const out: T[] = [];
    let node = this.head;
    while (node) {
      out.push(node.value);
      node = node.next;
    }
    return out;
  }
}
