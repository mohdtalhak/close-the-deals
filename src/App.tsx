import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Play,
  PlayCircle,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { LeaderboardModal } from './components/LeaderboardModal';
import {
  clearLeaderboard,
  loadLeaderboard,
  saveLeaderboardEntry,
} from './game/leaderboard';
import {
  GAME_DURATION,
  TARGET_SCORE,
  TOTAL_CARDS,
  getComboMultiplier,
  type CameraPreset,
  type FloatingCallout,
  type HudSnapshot,
  type LeaderboardEntry,
} from './game/types';
import { DealEngine } from './three/DealEngine';

const INITIAL_HUD: HudSnapshot = {
  phase: 'idle',
  timeRemaining: GAME_DURATION,
  duration: GAME_DURATION,
  score: 0,
  targetScore: TARGET_SCORE,
  combo: 0,
  bestCombo: 0,
  wonCount: 0,
  goodWonCount: 0,
  badWonCount: 0,
  shreddedBadCount: 0,
  shreddedGoodCount: 0,
  gateHits: 0,
  remainingInPipeline: TOTAL_CARDS,
  totalCards: TOTAL_CARDS,
  wonRound: false,
  activeStageCounts: [TOTAL_CARDS, 0, 0, 0],
  lastEventText: null,
  lastEventTone: 'info',
  demoStep: 0,
  demoCaption: null,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<DealEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [callouts, setCallouts] = useState<FloatingCallout[]>([]);
  const [muted, setMuted] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('broadcast');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [entries, setEntries] = useState<LeaderboardEntry[]>(() => loadLeaderboard());
  const [playerName, setPlayerName] = useState('');
  const [savedRunId, setSavedRunId] = useState<string | null>(null);
  const [lastHighlightId, setLastHighlightId] = useState<string | null>(null);
  const [hasSavedCurrentRound, setHasSavedCurrentRound] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new DealEngine(container, {
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
      },
      onCallout: (callout) => {
        setCallouts((prev) => [...prev.slice(-5), callout]);
        window.setTimeout(() => {
          setCallouts((prev) => prev.filter((item) => item.id !== callout.id));
        }, 980);
      },
    });
    engineRef.current = engine;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      } else if (e.key === 'r' || e.key === 'R') {
        engine.startRound();
        setHasSavedCurrentRound(false);
        setSavedRunId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStartRound = () => {
    setShowLeaderboard(false);
    setHasSavedCurrentRound(false);
    setSavedRunId(null);
    setCallouts([]);
    engineRef.current?.startRound();
  };

  const handleStartDemo = () => {
    setShowLeaderboard(false);
    setCallouts([]);
    engineRef.current?.startDemo();
  };

  const handleStopDemo = () => {
    setCallouts([]);
    engineRef.current?.stopDemo();
  };

  const handleToggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      engineRef.current?.setMuted(next);
      return next;
    });
  };

  const handleToggleCamera = () => {
    setCameraPreset((prev) => {
      const next: CameraPreset = prev === 'broadcast' ? 'topdown' : 'broadcast';
      engineRef.current?.setCameraPreset(next);
      return next;
    });
  };

  const handleSaveScore = (e: React.FormEvent) => {
    e.preventDefault();
    if (hasSavedCurrentRound) return;
    const { entries: updated, savedId } = saveLeaderboardEntry({
      playerName: playerName.trim() || 'Player',
      score: hud.score,
      wonCount: hud.goodWonCount,
      badWonCount: hud.badWonCount,
      shreddedBadCount: hud.shreddedBadCount,
      bestCombo: hud.bestCombo,
      wonRound: hud.wonRound,
      timeRemaining: hud.timeRemaining,
    });
    setEntries(updated);
    setSavedRunId(savedId);
    setLastHighlightId(savedId);
    setHasSavedCurrentRound(true);
  };

  const handleClearBoard = () => {
    clearLeaderboard();
    setEntries([]);
    setLastHighlightId(null);
  };

  const timeRatio = Math.max(0, Math.min(1, hud.timeRemaining / hud.duration));
  const timerUrgent = hud.phase === 'playing' && hud.timeRemaining <= 5;
  const timerWarn = hud.phase === 'playing' && hud.timeRemaining > 5 && hud.timeRemaining <= 10;
  const multiplier = getComboMultiplier(hud.combo);
  const progressToTarget = Math.min(100, (hud.score / hud.targetScore) * 100);
  const topScore = entries[0]?.score ?? 0;

  return (
    <div className="relative w-full h-[100dvh] overflow-hidden bg-[#0b1120]">
      {/* Dedicated isolated WebGL canvas container */}
      <div
        ref={mountRef}
        className="absolute inset-0 w-full h-full z-0"
        aria-label="Close the Deals 3D Pipeline Board"
      />

      {/* World-projected floating score callouts */}
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
        {callouts.map((c) => {
          const colorClass =
            c.tone === 'gold'
              ? 'text-amber-300'
              : c.tone === 'good'
                ? 'text-emerald-300'
                : c.tone === 'bad'
                  ? 'text-rose-400'
                  : c.tone === 'shred'
                    ? 'text-yellow-300'
                    : 'text-sky-300';
          return (
            <div
              key={c.id}
              className="animate-floating-callout absolute text-center"
              style={{ left: `${c.xPct}%`, top: `${c.yPct}%` }}
            >
              <div
                className={`text-lg sm:text-2xl font-bold tracking-tight drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)] font-mono tabular-nums ${colorClass}`}
              >
                {c.text}
              </div>
              {c.subtext && (
                <div className="text-[10px] sm:text-[11px] font-semibold tracking-wide text-slate-100 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
                  {c.subtext}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Minimal Top HUD */}
      <header
        className="pointer-events-none fixed top-0 inset-x-0 z-20 flex items-center justify-between gap-2 sm:gap-4 px-3 sm:px-5 pb-2 bg-gradient-to-b from-[#070b14]/92 via-[#070b14]/70 to-transparent"
        style={{ paddingTop: 'max(0.6rem, env(safe-area-inset-top))' }}
      >
        <div className="pointer-events-auto flex items-center gap-3 min-w-0">
          <h1
            className="text-sm sm:text-lg md:text-xl font-bold tracking-tight text-slate-100 whitespace-nowrap truncate"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Close the Deals
          </h1>
          <span className="hidden lg:inline text-xs text-slate-400 whitespace-nowrap tabular-nums">
            Target ${TARGET_SCORE.toLocaleString()}
          </span>
        </div>

        {/* Center: Spectator Time Counter */}
        <div className="flex flex-col items-center shrink-0">
          <div
            className={`font-mono tabular-nums text-xl sm:text-2xl md:text-3xl font-bold leading-none tracking-tight ${
              hud.phase === 'demo'
                ? 'text-amber-300'
                : timerUrgent
                  ? 'text-rose-400'
                  : timerWarn
                    ? 'text-amber-300'
                    : 'text-slate-100'
            }`}
          >
            {hud.phase === 'demo' ? 'DEMO' : `${hud.timeRemaining.toFixed(2)}s`}
          </div>
          <div className="mt-1 w-24 sm:w-36 md:w-48 h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
            <div
              className={`h-full transition-[transform] duration-75 origin-left ${
                hud.phase === 'demo'
                  ? 'bg-amber-400'
                  : timerUrgent
                    ? 'bg-rose-500'
                    : timerWarn
                      ? 'bg-amber-400'
                      : 'bg-sky-400'
              }`}
              style={{ transform: `scaleX(${hud.phase === 'demo' ? 1 : timeRatio})` }}
            />
          </div>
        </div>

        {/* Right: Clean Unboxed Metrics */}
        <div className="flex items-center gap-4 md:gap-6 shrink-0 text-right">
          <div>
            <div className="text-[11px] text-slate-400 leading-none mb-0.5">Score</div>
            <div
              className={`font-mono tabular-nums text-lg md:text-xl font-bold leading-none ${
                hud.wonRound ? 'text-emerald-400' : 'text-slate-100'
              }`}
            >
              ${hud.score.toLocaleString()}
            </div>
            <div className="mt-1 w-14 sm:w-20 md:w-24 h-1 rounded-full bg-slate-800 overflow-hidden ml-auto">
              <div
                className={`h-full origin-left ${hud.wonRound ? 'bg-emerald-400' : 'bg-amber-400'}`}
                style={{ width: `${progressToTarget}%` }}
              />
            </div>
          </div>

          <div className="hidden sm:block">
            <div className="text-[11px] text-slate-400 leading-none mb-0.5">Closed</div>
            <div className="font-mono tabular-nums text-lg font-bold leading-none text-slate-100">
              {hud.wonCount}/{hud.totalCards}
            </div>
          </div>

          <div className="hidden sm:block">
            <div className="text-[11px] text-slate-400 leading-none mb-0.5">Combo</div>
            <div
              className={`font-mono tabular-nums text-lg font-bold leading-none ${
                multiplier >= 1.5
                  ? 'text-amber-300'
                  : multiplier > 1
                    ? 'text-emerald-300'
                    : 'text-slate-400'
              }`}
            >
              ×{multiplier.toFixed(2).replace(/\.00$/, '')}
            </div>
          </div>
        </div>
      </header>

      {/* Visual Demo Step Caption Strip */}
      {hud.phase === 'demo' && hud.demoCaption && (
        <div
          className="fixed top-[62px] sm:top-[76px] left-1/2 -translate-x-1/2 z-20 w-[min(640px,94vw)] rounded-xl border border-amber-400/50 px-3.5 sm:px-5 py-2.5 sm:py-3 flex flex-wrap items-center justify-between gap-2.5 shadow-2xl"
          style={{ backgroundColor: 'rgba(11, 17, 32, 0.92)' }}
        >
          <p className="text-xs sm:text-sm font-medium text-slate-100 leading-snug flex-1 min-w-[180px]">
            {hud.demoCaption}
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleStopDemo}
              className="px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white border border-slate-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Exit Demo
            </button>
            <button
              type="button"
              onClick={handleStartRound}
              className="px-3.5 py-1.5 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Play Now
            </button>
          </div>
        </div>
      )}

      {/* Landing Attract Overlay */}
      {hud.phase === 'idle' && !showLeaderboard && (
        <div className="fixed inset-0 z-20 flex items-center justify-center p-3 sm:p-4 pointer-events-none">
          <div
            className="pointer-events-auto w-full max-w-md max-h-[84dvh] overflow-y-auto rounded-xl border border-slate-700/80 px-5 sm:px-7 py-5 sm:py-6 shadow-2xl text-center"
            style={{ backgroundColor: 'rgba(11, 17, 32, 0.92)' }}
          >
            <h2
              className="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-slate-100 mb-2"
              style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
            >
              Close the Deals
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mb-4 sm:mb-5">
              20 leads sit in Stage 1. Most stay plain until you drag them into Stage 2—and the rare
              shiny <span className="font-semibold text-amber-300">Gold VIP</span> cards hide one
              betrayal trap in Stage 3. Shred revealed traps instead of closing them!
            </p>

            <div className="flex flex-wrap items-center justify-center gap-2.5 mb-3">
              <button
                type="button"
                onClick={handleStartRound}
                className="min-h-[44px] px-5 py-2.5 text-sm font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Play Round (30s)
              </button>
              <button
                type="button"
                onClick={handleStartDemo}
                className="min-h-[44px] px-4 py-2.5 text-sm font-medium text-sky-300 hover:text-sky-200 border border-sky-500/50 hover:border-sky-400 rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <PlayCircle className="w-4 h-4" />
                Watch Demo
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowLeaderboard(true)}
              className="min-h-[40px] px-3.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Trophy className="w-3.5 h-3.5 text-amber-400" />
              View Top 3 Leaderboard
            </button>

            <p className="mt-2 sm:hidden text-[11px] text-slate-400">
              Rotate sideways for bigger cards on phone.
            </p>

            {topScore > 0 && (
              <p className="mt-2 text-xs text-slate-400 tabular-nums">
                Current #1 Score: ${topScore.toLocaleString()} ({entries[0].playerName})
              </p>
            )}
          </div>
        </div>
      )}

      {/* Post-Game Result Modal (Prize tiers removed) */}
      {hud.phase === 'ended' && !showLeaderboard && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center p-3 sm:p-4"
          style={{ backgroundColor: 'rgba(6, 10, 20, 0.78)' }}
          role="dialog"
          aria-modal="true"
          aria-label="Round Complete"
        >
          <div className="w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-xl border border-slate-700/90 bg-[#0f172a] px-5 sm:px-7 py-5 sm:py-6 shadow-2xl text-center">
            <div className="text-xs font-medium text-slate-400 mb-1">
              {hud.wonRound ? 'Target Cleared' : "Time's Up"}
            </div>
            <h2
              className={`text-3xl font-bold tracking-tight mb-1 ${
                hud.wonRound ? 'text-emerald-400' : 'text-slate-100'
              }`}
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {hud.wonRound ? 'You Won!' : 'Round Complete'}
            </h2>
            <div className="font-mono tabular-nums text-4xl font-bold text-amber-300 my-2">
              ${hud.score.toLocaleString()}
            </div>
            <p className="text-xs text-slate-400 tabular-nums mb-5">
              Target to beat: ${TARGET_SCORE.toLocaleString()}
            </p>

            <div className="grid grid-cols-4 gap-2 py-3 px-2 mb-5 rounded-lg bg-[#152036] text-center">
              <div>
                <div className="font-mono tabular-nums text-lg font-bold text-emerald-400">
                  {hud.goodWonCount}
                </div>
                <div className="text-[11px] text-slate-400">Won</div>
              </div>
              <div>
                <div className="font-mono tabular-nums text-lg font-bold text-amber-300">
                  {hud.shreddedBadCount}
                </div>
                <div className="text-[11px] text-slate-400">Shredded</div>
              </div>
              <div>
                <div className="font-mono tabular-nums text-lg font-bold text-rose-400">
                  {hud.badWonCount}
                </div>
                <div className="text-[11px] text-slate-400">Traps</div>
              </div>
              <div>
                <div className="font-mono tabular-nums text-lg font-bold text-sky-300">
                  {hud.bestCombo}
                </div>
                <div className="text-[11px] text-slate-400">Best Run</div>
              </div>
            </div>

            {!hasSavedCurrentRound ? (
              <form onSubmit={handleSaveScore} className="flex items-center gap-2 mb-4">
                <input
                  type="text"
                  maxLength={18}
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  placeholder="Your name for leaderboard"
                  className="flex-1 min-w-0 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 bg-slate-900 border border-slate-700 rounded-lg focus:outline-none focus:border-amber-400"
                />
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Save
                </button>
              </form>
            ) : (
              <div className="mb-4 text-xs font-medium text-emerald-300">
                Score checked against Top 3 leaderboard.
              </div>
            )}

            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleStartRound}
                className="px-5 py-2.5 text-sm font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Play Again
              </button>
              <button
                type="button"
                onClick={() => {
                  if (savedRunId) setLastHighlightId(savedRunId);
                  setShowLeaderboard(true);
                }}
                className="px-4 py-2.5 text-sm font-medium text-slate-200 hover:text-white border border-slate-700 hover:border-slate-500 rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Trophy className="w-4 h-4 text-amber-400" />
                Top 3 Board
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Collapsible Unified Bottom Control Dock */}
      <div
        className="fixed left-1/2 z-20 flex flex-col items-center transition-transform duration-200 ease-out"
        style={{
          bottom: 'max(0.75rem, env(safe-area-inset-bottom))',
          transform: dockCollapsed
            ? 'translate(-50%, calc(100% - 26px))'
            : 'translate(-50%, 0)',
          maxWidth: 'min(920px, 96vw)',
        }}
      >
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          aria-label={dockCollapsed ? 'Show controls' : 'Hide controls'}
          className="px-3 py-1 rounded-t-lg border border-b-0 border-slate-700/80 text-[11px] font-medium text-slate-300 hover:text-white flex items-center gap-1 cursor-pointer whitespace-nowrap"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.9)' }}
        >
          {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          {dockCollapsed ? 'Controls' : 'Hide'}
        </button>

        <div
          className="flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1.5 sm:py-2 rounded-xl border border-slate-700/80 shadow-2xl"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.9)' }}
        >
          <button
            type="button"
            onClick={handleStartRound}
            className="min-h-[40px] px-3 sm:px-3.5 py-2 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {hud.phase === 'playing' ? <RotateCcw className="w-4 h-4 sm:w-3.5 sm:h-3.5" /> : <Play className="w-4 h-4 sm:w-3.5 sm:h-3.5 fill-current" />}
            <span>{hud.phase === 'playing' ? 'Restart' : 'Start'}</span>
          </button>

          <button
            type="button"
            onClick={hud.phase === 'demo' ? handleStopDemo : handleStartDemo}
            aria-label={hud.phase === 'demo' ? 'Stop demo' : 'Watch demo'}
            className="min-h-[40px] min-w-[40px] px-2.5 sm:px-3 py-2 text-xs font-medium text-sky-300 hover:text-sky-200 hover:bg-slate-800 rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <PlayCircle className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            <span className="hidden sm:inline">{hud.phase === 'demo' ? 'Stop Demo' : 'Watch Demo'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowLeaderboard(true)}
            aria-label="Top 3 leaderboard"
            className="min-h-[40px] min-w-[40px] px-2.5 sm:px-3 py-2 text-xs font-medium text-slate-200 hover:text-white hover:bg-slate-800 rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trophy className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-amber-400" />
            <span className="hidden sm:inline">Top 3</span>
          </button>

          <button
            type="button"
            onClick={handleToggleCamera}
            aria-label="Switch camera view"
            className="min-h-[40px] min-w-[40px] px-2.5 sm:px-3 py-2 text-xs font-medium text-slate-200 hover:text-white hover:bg-slate-800 rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Camera className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-sky-400" />
            <span className="hidden sm:inline">{cameraPreset === 'broadcast' ? 'Top-Down' : 'Broadcast'}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="min-h-[40px] min-w-[40px] px-2.5 sm:px-3 py-2 text-xs font-medium text-slate-200 hover:text-white hover:bg-slate-800 rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-slate-400" /> : <Volume2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-emerald-400" />}
            <span className="hidden sm:inline">{muted ? 'Muted' : 'Sound'}</span>
          </button>

          {hud.phase === 'playing' && (
            <div className="hidden md:flex items-center pl-3 ml-1 border-l border-slate-700/80 text-xs text-slate-300 tabular-nums whitespace-nowrap">
              {hud.remainingInPipeline} left
            </div>
          )}
        </div>
      </div>

      <LeaderboardModal
        open={showLeaderboard}
        entries={entries}
        highlightId={lastHighlightId}
        onClose={() => setShowLeaderboard(false)}
        onClear={handleClearBoard}
        onStartRound={handleStartRound}
      />
    </div>
  );
}
