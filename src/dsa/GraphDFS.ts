/**
 * Hand-written Depth-First Search (DFS) to find connected groups (components)
 * of related clubs in admin analytics.
 *
 * Time Complexity:
 * - O(V + E) where V is total clubs and E is inter-club edges.
 *
 * Space Complexity:
 * - O(V) for visited tracking and DFS call stack.
 */

export function findConnectedClubGroupsDFS(
  clubIds: readonly string[],
  adjacency: Map<string, Array<{ targetClubId: string; weight: number }>>,
): string[][] {
  const visited = new Set<string>();
  const components: string[][] = [];

  const dfs = (clubId: string, group: string[]): void => {
    visited.add(clubId);
    group.push(clubId);
    const neighbors = adjacency.get(clubId) ?? [];
    for (const edge of neighbors) {
      if (!visited.has(edge.targetClubId)) {
        dfs(edge.targetClubId, group);
      }
    }
  };

  for (const clubId of clubIds) {
    if (!visited.has(clubId)) {
      const group: string[] = [];
      dfs(clubId, group);
      components.push(group.sort());
    }
  }

  return components.sort((a, b) => b.length - a.length);
}
