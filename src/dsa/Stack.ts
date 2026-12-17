/**
 * Hand-written LIFO Stack for undoing unsaved changes while editing custom registration questions.
 *
 * Time Complexity:
 * - push(snapshot): O(1)
 * - pop(): O(1)
 * - peek(): O(1)
 *
 * Space Complexity:
 * - O(m * k) where m is stack depth (bounded by maxCapacity) and k is snapshot size.
 */

export class UndoStack<T> {
  private items: T[] = [];
  private readonly maxCapacity: number;

  constructor(maxCapacity = 50) {
    this.maxCapacity = Math.max(1, maxCapacity);
  }

  get size(): number {
    return this.items.length;
  }

  isEmpty(): boolean {
    return this.items.length === 0;
  }

  push(state: T): void {
    if (this.items.length >= this.maxCapacity) {
      this.items.shift();
    }
    this.items.push(state);
  }

  pop(): T | undefined {
    return this.items.pop();
  }

  peek(): T | undefined {
    return this.items[this.items.length - 1];
  }

  clear(): void {
    this.items = [];
  }
}
