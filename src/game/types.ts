export type CardKind =
  | 'standard'
  | 'gold'
  | 'hot'
  | 'spam'
  | 'toxic'
  | 'trojan';

export type GamePhase = 'idle' | 'demo' | 'playing' | 'ended';

export type CameraPreset = 'broadcast' | 'topdown';

export interface DealCardData {
  id: string;
  index: number;
  company: string;
  contact: string;
  subtitle: string;
  kind: CardKind;
  /** Value added to score when closed into Won (negative for spam/toxic/trojan). */
  wonValue: number;
  /** Value added to score when dropped into the Shredder bin (positive for bad cards, negative for good). */
  shredValue: number;
  /** Time delta (seconds) applied when closed into Won. */
  wonTimeBonus: number;
  /** Display value shown on rare visible gold cards before betrayal. */
  disguiseValue?: number;
  /** Whether this card starts visibly styled (only rare Gold & Betrayal Gold). */
  startsVisible: boolean;
  /** Whether the player has revealed this card's true identity. */
  revealed: boolean;
  /** Current validated stage: 0 = New Leads, 1 = Qualified, 2 = Proposal, 3 = Won, -1 = Shredded */
  stage: number;
}

export interface FloatingCallout {
  id: number;
  text: string;
  subtext?: string;
  tone: 'good' | 'gold' | 'bad' | 'info' | 'shred';
  xPct: number;
  yPct: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  timeRemaining: number;
  duration: number;
  score: number;
  targetScore: number;
  combo: number;
  bestCombo: number;
  wonCount: number;
  goodWonCount: number;
  badWonCount: number;
  shreddedBadCount: number;
  shreddedGoodCount: number;
  gateHits: number;
  remainingInPipeline: number;
  totalCards: number;
  wonRound: boolean;
  activeStageCounts: [number, number, number, number];
  lastEventText: string | null;
  lastEventTone: 'good' | 'gold' | 'bad' | 'info' | 'shred';
  demoStep: number;
  demoCaption: string | null;
}

export interface LeaderboardEntry {
  id: string;
  playerName: string;
  score: number;
  wonCount: number;
  badWonCount: number;
  shreddedBadCount: number;
  bestCombo: number;
  wonRound: boolean;
  timeRemaining: number;
  playedAt: string;
}

export const GAME_DURATION = 30;
export const TOTAL_CARDS = 20;
export const TARGET_SCORE = 2100;

/** Physical world coordinates (X left-to-right, Z front-to-back) of the 3D console board. */
export const BOARD_LAYOUT = {
  width: 18.6,
  depth: 9.8,
  deckY: 0.25,
  lanes: [
    { index: 0, label: 'New Leads', sub: 'Stage 01 · Deck', xMin: -8.9, xMax: -4.75, centerX: -6.825, accent: '#38bdf8' },
    { index: 1, label: 'Qualified', sub: 'Stage 02 · Reveal', xMin: -4.45, xMax: -0.3, centerX: -2.375, accent: '#f59e0b' },
    { index: 2, label: 'Proposal', sub: 'Stage 03 · Verify', xMin: 0.0, xMax: 4.15, centerX: 2.075, accent: '#818cf8' },
    { index: 3, label: 'Closed Won', sub: 'Stage 04 · Vault', xMin: 4.45, xMax: 8.9, centerX: 6.675, accent: '#10b981' },
  ],
  laneZMin: -3.25,
  laneZMax: 2.05,
  gates: [
    { between: [0, 1], x: -4.6 },
    { between: [1, 2], x: -0.15 },
    { between: [2, 3], x: 4.3 },
  ],
  shredder: {
    centerX: 2.05,
    centerZ: 3.68,
    width: 6.2,
    depth: 1.75,
  },
} as const;

export const CARD_DIMENSIONS = {
  width: 2.08,
  height: 1.24,
  thickness: 0.075,
} as const;

export function getComboMultiplier(combo: number): number {
  if (combo >= 8) return 2.0;
  if (combo >= 5) return 1.5;
  if (combo >= 3) return 1.25;
  return 1.0;
}
