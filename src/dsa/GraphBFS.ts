import { FIFOQueue } from './Queue';

/**
 * Hand-written Breadth-First Search (BFS) over a club co-participation graph.
 * Recommends related clubs starting from clubs a student already belongs to or attended,
 * using aggregate edge weights only (without exposing any private student data).
 *
 * Time Complexity:
 * - O(V + E) where V is number of clubs and E is number of shared-member/event edges.
 *
 * Space Complexity:
 * - O(V) for visited set, distance tracking, and BFS queue.
 */

export interface ClubGraphEdge {
  targetClubId: string;
  weight: number; // count of shared approved members or co-participating events
}

export interface ClubRecommendation {
  clubId: string;
  hopDistance: number;
  connectionStrength: number;
}

export function recommendClubsBFS(
  adjacency: Map<string, ClubGraphEdge[]>,
  seedClubIds: readonly string[],
  limit = 4,
): ClubRecommendation[] {
  if (seedClubIds.length === 0) return [];

  const seedSet = new Set(seedClubIds);
  const visited = new Set<string>(seedClubIds);
  const queue = new FIFOQueue<{ clubId: string; depth: number; score: number }>();

  for (const seedId of seedClubIds) {
    queue.enqueue({ clubId: seedId, depth: 0, score: 0 });
  }

  const candidateScores = new Map<string, { depth: number; score: number }>();

  while (!queue.isEmpty()) {
    const current = queue.dequeue()!;
    const neighbors = adjacency.get(current.clubId) ?? [];

    for (const edge of neighbors) {
      const nextDepth = current.depth + 1;
      if (!seedSet.has(edge.targetClubId)) {
        const existing = candidateScores.get(edge.targetClubId);
        const weightedScore = edge.weight / nextDepth;
        if (!existing) {
          candidateScores.set(edge.targetClubId, { depth: nextDepth, score: weightedScore });
        } else {
          existing.score += weightedScore;
          existing.depth = Math.min(existing.depth, nextDepth);
        }
      }

      if (!visited.has(edge.targetClubId)) {
        visited.add(edge.targetClubId);
        queue.enqueue({ clubId: edge.targetClubId, depth: nextDepth, score: edge.weight });
      }
    }
  }

  return Array.from(candidateScores.entries())
    .map(([clubId, info]) => ({
      clubId,
      hopDistance: info.depth,
      connectionStrength: Math.round(info.score * 100) / 100,
    }))
    .sort((a, b) => a.hopDistance - b.hopDistance || b.connectionStrength - a.connectionStrength)
    .slice(0, limit);
}
