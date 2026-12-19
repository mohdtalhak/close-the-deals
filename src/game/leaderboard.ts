import type { LeaderboardEntry } from './types';

const STORAGE_KEY = 'close_the_deals_leaderboard_v2';

export function loadLeaderboard(): LeaderboardEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is LeaderboardEntry =>
          item &&
          typeof item.id === 'string' &&
          typeof item.playerName === 'string' &&
          typeof item.score === 'number',
      )
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (b.wonCount !== a.wonCount) return b.wonCount - a.wonCount;
        return b.timeRemaining - a.timeRemaining;
      })
      .slice(0, 3);
  } catch {
    return [];
  }
}

export function saveLeaderboardEntry(
  entry: Omit<LeaderboardEntry, 'id' | 'playedAt'>,
): { entries: LeaderboardEntry[]; savedId: string } {
  const existing = loadLeaderboard();
  const nextEntry: LeaderboardEntry = {
    ...entry,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    playerName: entry.playerName.trim().slice(0, 18) || 'Player',
    playedAt: new Date().toISOString(),
  };

  const merged = [...existing, nextEntry]
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.wonCount !== a.wonCount) return b.wonCount - a.wonCount;
      return b.timeRemaining - a.timeRemaining;
    })
    .slice(0, 3);

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota errors
  }
  return { entries: merged, savedId: nextEntry.id };
}

export function clearLeaderboard(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}
