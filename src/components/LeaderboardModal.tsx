import { Trophy, X, Trash2 } from 'lucide-react';
import { TARGET_SCORE, type LeaderboardEntry } from '../game/types';

interface LeaderboardModalProps {
  open: boolean;
  entries: LeaderboardEntry[];
  highlightId?: string | null;
  onClose: () => void;
  onClear: () => void;
  onStartRound: () => void;
}

export function LeaderboardModal({
  open,
  entries,
  highlightId,
  onClose,
  onClear,
  onStartRound,
}: LeaderboardModalProps) {
  if (!open) return null;

  const topThree = entries.slice(0, 3);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-4"
      style={{ backgroundColor: 'rgba(6, 10, 20, 0.84)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Top 3 Leaderboard"
    >
      <div className="w-full max-w-lg max-h-[88dvh] rounded-xl border border-slate-700/80 bg-[#0f172a] shadow-2xl overflow-y-auto flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <Trophy className="w-5 h-5 text-amber-400 shrink-0" />
            <div>
              <h2
                className="text-xl font-bold tracking-tight text-slate-100 leading-tight"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Top 3 Leaderboard
              </h2>
              <p className="text-xs text-slate-400 tabular-nums">
                Target score: ${TARGET_SCORE.toLocaleString()} in 30.0s
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {topThree.length > 0 && (
              <button
                type="button"
                onClick={onClear}
                className="px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-red-300 border border-slate-700 hover:border-red-500/50 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close leaderboard"
              className="p-2 text-slate-400 hover:text-slate-100 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="px-6 py-5">
          {topThree.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-base font-medium text-slate-200 mb-1">
                No scores on the board yet
              </p>
              <p className="text-sm text-slate-400 mb-6">
                Play a 30-second round to claim the #1 spot.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartRound();
                }}
                className="px-5 py-2.5 text-sm font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Play First Round
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {topThree.map((entry, idx) => {
                const isHighlighted = highlightId && entry.id === highlightId;
                const rankColor =
                  idx === 0
                    ? 'text-amber-400'
                    : idx === 1
                      ? 'text-slate-200'
                      : 'text-orange-300';
                return (
                  <div
                    key={entry.id}
                    className={`flex items-center justify-between gap-4 py-4 px-3 rounded-lg ${
                      isHighlighted ? 'bg-amber-500/12' : ''
                    }`}
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <span
                        className={`font-mono tabular-nums text-2xl font-bold w-10 shrink-0 ${rankColor}`}
                      >
                        #{idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="text-base font-semibold text-slate-100 truncate">
                          {entry.playerName}
                        </div>
                        <div className="text-xs text-slate-400 tabular-nums">
                          {entry.wonCount} closed · {entry.shreddedBadCount} shredded
                        </div>
                      </div>
                    </div>

                    <div
                      className={`font-mono tabular-nums text-2xl font-bold shrink-0 ${
                        entry.wonRound ? 'text-emerald-400' : 'text-slate-100'
                      }`}
                    >
                      ${entry.score.toLocaleString()}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
