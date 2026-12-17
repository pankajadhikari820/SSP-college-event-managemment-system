/**
 * Hand-written Trie (Prefix Tree) for club and event search suggestions.
 *
 * Time Complexity:
 * - insert(term, item): O(L) where L is the length of the normalized term.
 * - searchPrefix(prefix, limit): O(P + K) where P is prefix length and K is nodes visited in subtree.
 *
 * Space Complexity:
 * - O(N * A) where N is total characters inserted across unique prefixes and A is branching factor.
 */

export interface TrieSuggestion<T> {
  key: string;
  item: T;
}

class TrieNode<T> {
  readonly children: Map<string, TrieNode<T>> = new Map();
  items: TrieSuggestion<T>[] = [];
}

export class SearchTrie<T> {
  private readonly root: TrieNode<T> = new TrieNode<T>();
  private count = 0;

  get size(): number {
    return this.count;
  }

  clear(): void {
    this.root.children.clear();
    this.root.items = [];
    this.count = 0;
  }

  /**
   * Inserts a term (and each word inside the term) so users can autocomplete
   * by either full name prefix or individual word prefix.
   */
  insert(term: string, item: T, dedupeId?: string): void {
    const normalized = term.trim().toLowerCase();
    if (!normalized) return;

    const tokens = new Set<string>([normalized]);
    for (const part of normalized.split(/\s+/)) {
      if (part.length > 0) tokens.add(part);
    }

    for (const token of tokens) {
      let node = this.root;
      for (const ch of token) {
        let next = node.children.get(ch);
        if (!next) {
          next = new TrieNode<T>();
          node.children.set(ch, next);
        }
        node = next;
      }
      const alreadyExists = dedupeId
        ? node.items.some((entry) => entry.key === dedupeId)
        : false;
      if (!alreadyExists) {
        node.items.push({ key: dedupeId ?? token, item });
      }
    }
    this.count += 1;
  }

  searchPrefix(prefix: string, limit = 8): T[] {
    const normalized = prefix.trim().toLowerCase();
    if (!normalized) return [];

    let node: TrieNode<T> | undefined = this.root;
    for (const ch of normalized) {
      node = node.children.get(ch);
      if (!node) return [];
    }

    const results: T[] = [];
    const seenKeys = new Set<string>();
    const queue: TrieNode<T>[] = [node];

    while (queue.length > 0 && results.length < limit) {
      const current = queue.shift()!;
      for (const entry of current.items) {
        if (!seenKeys.has(entry.key)) {
          seenKeys.add(entry.key);
          results.push(entry.item);
          if (results.length >= limit) break;
        }
      }
      if (results.length >= limit) break;
      for (const child of current.children.values()) {
        queue.push(child);
      }
    }

    return results;
  }
}
