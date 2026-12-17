/**
 * Hand-written Binary Search Tree (non-self-balancing) for date-range search
 * over a student's loaded participation history.
 *
 * NOTE ON WORST CASE:
 * Because this BST is intentionally NOT self-balancing (standard unbalanced BST),
 * inserting records in strictly chronological (sorted) order produces a skewed
 * chain of height h = n.
 *
 * Time Complexity:
 * - insert(timestampMs, item): O(h) where h is tree height -> O(log n) average, O(n) worst-case.
 * - rangeSearch(startMs, endMs): O(h + k) average -> O(n) worst-case on skewed trees, where k is matched items.
 *
 * Space Complexity:
 * - O(n) tree nodes plus O(h) recursion stack (O(n) worst-case).
 */

interface BSTNode<T> {
  key: number; // timestamp in ms
  items: T[];
  left: BSTNode<T> | null;
  right: BSTNode<T> | null;
}

export class DateRangeBST<T> {
  private root: BSTNode<T> | null = null;
  private count = 0;

  get size(): number {
    return this.count;
  }

  insert(timestampMs: number, item: T): void {
    if (Number.isNaN(timestampMs)) return;
    const newNode: BSTNode<T> = { key: timestampMs, items: [item], left: null, right: null };
    if (!this.root) {
      this.root = newNode;
      this.count += 1;
      return;
    }

    let current: BSTNode<T> | null = this.root;
    while (current) {
      if (timestampMs === current.key) {
        current.items.push(item);
        this.count += 1;
        return;
      }
      if (timestampMs < current.key) {
        if (!current.left) {
          current.left = newNode;
          this.count += 1;
          return;
        }
        current = current.left;
      } else {
        if (!current.right) {
          current.right = newNode;
          this.count += 1;
          return;
        }
        current = current.right;
      }
    }
  }

  rangeSearch(startMs: number, endMs: number): T[] {
    const results: T[] = [];
    const visit = (node: BSTNode<T> | null): void => {
      if (!node) return;
      if (node.key > startMs) {
        visit(node.left);
      }
      if (node.key >= startMs && node.key <= endMs) {
        for (const item of node.items) {
          results.push(item);
        }
      }
      if (node.key < endMs) {
        visit(node.right);
      }
    };
    visit(this.root);
    return results;
  }
}
