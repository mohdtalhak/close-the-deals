import type { DealCardData } from './types';

const STANDARD_COMPANIES = [
  ['Northstar Freight', 'Elena Park', 'Annual seat expansion'],
  ['Kestrel Robotics', 'David Osei', 'Team license renewal'],
  ['Harborline Data', 'Maya Patel', 'Regional rollout'],
  ['Redwood Civic', 'Tomas Novak', 'Pilot to production'],
  ['Bramble Health', 'Hannah Cho', 'Ops portal upgrade'],
  ['Cinder Energy', 'Lucas Meyer', 'Field app contract'],
  ['Alder Logistics', 'Priya Nair', 'Analytics add-on'],
  ['Verve Retail', 'Samir Haddad', 'Multi-store tier'],
  ['Cobalt Transit', 'Claire Wu', 'Fleet tracking suite'],
  ['Quarry Labs', 'Owen Brooks', 'Security pack'],
  ['Marlow Foods', 'Nina Alvarez', 'Supply chain seats'],
  ['Pebble FinOps', 'Ben Foster', 'Billing sync plan'],
];

const GOLD_COMPANIES = [
  ['Apex Global Aero', 'Victoria Vance', 'Enterprise 500-seat'],
  ['Meridian BioTech', 'Arthur Lin', 'Multi-year platform'],
  ['Vanguard Cloud', 'Elena Rostova', 'Global enterprise tier'],
  ['Crestline Systems', 'Devon Brooks', 'Executive SLA suite'],
];

const HOT_COMPANIES = [
  ['FlashGrid IO', 'Jules Carter', 'Ready to sign now'],
  ['PulseRail Systems', 'Tara Kim', 'Pre-approved budget'],
];

const SPAM_COMPANIES = [
  ['FreeBiz Leads', 'No Reply', 'Unverified Gmail'],
  ['QuickClick Promo', 'Bot Inquiry', 'Zero budget scope'],
  ['Test Account 42', 'asdf qwer', 'Duplicate form spam'],
];

const TOXIC_COMPANIES = [
  ['Chargeback Corp', 'Dispute Dept', 'Fraud risk · -2.0s'],
  ['Default Holdings', 'Collections', 'Legal hold · -2.0s'],
];

const TROJAN_COMPANIES = [
  ['Solstice Global', 'N. Vance', 'Executive VIP deal'],
  ['Ironwood Holdings', 'M. Reid', 'Multi-year VIP deal'],
];

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Generates the exact 20-lead CRM deck for a round:
 * - 16 cards start PLAIN (unrevealed white/slate look in Stage 1) and flip to reveal
 *   their true value once dragged into Stage 2 (Qualified):
 *   - 9 Standard deals (+$110 to +$190)
 *   - 2 Hot Express leads (+$165 and +1.5s time bonus)
 *   - 3 Spam / Junk leads (-$120 if closed, +$30 if shredded)
 *   - 2 Rare Toxic Chargebacks (-$380 and -2.0s if closed, +$90 if shredded)
 * - 4 premium shiny Gold VIP cards are randomly shuffled anywhere in the deck:
 *   - 3 genuine Enterprise Gold deals (+$380, +$420, +$460)
 *   - 1 Betrayal Gold card (looks identical to the best card, then flips & BETRAYS you in Stage 3: -$450 & -2.0s! Shred it for +$130!)
 */
export function generateRoundDeck(): DealCardData[] {
  const stdPool = shuffle(STANDARD_COMPANIES).slice(0, 9);
  const goldPool = shuffle(GOLD_COMPANIES).slice(0, 3);
  const hotPool = shuffle(HOT_COMPANIES).slice(0, 2);
  const spamPool = shuffle(SPAM_COMPANIES).slice(0, 3);
  const toxicPool = shuffle(TOXIC_COMPANIES).slice(0, 2);
  const trojanPick = shuffle(TROJAN_COMPANIES)[0];

  const standardValues = [110, 120, 130, 140, 150, 160, 170, 180, 190];
  const goldValues = [380, 420, 460];

  const raw: Omit<DealCardData, 'index' | 'id'>[] = [];

  stdPool.forEach(([company, contact, subtitle], i) => {
    raw.push({
      company,
      contact,
      subtitle,
      kind: 'standard',
      wonValue: standardValues[i % standardValues.length],
      shredValue: -35,
      wonTimeBonus: 0,
      startsVisible: false,
      revealed: false,
      stage: 0,
    });
  });

  hotPool.forEach(([company, contact, subtitle]) => {
    raw.push({
      company,
      contact,
      subtitle,
      kind: 'hot',
      wonValue: 165,
      shredValue: -50,
      wonTimeBonus: 1.5,
      startsVisible: false,
      revealed: false,
      stage: 0,
    });
  });

  spamPool.forEach(([company, contact, subtitle]) => {
    raw.push({
      company,
      contact,
      subtitle,
      kind: 'spam',
      wonValue: -120,
      shredValue: 30,
      wonTimeBonus: -0.5,
      startsVisible: false,
      revealed: false,
      stage: 0,
    });
  });

  toxicPool.forEach(([company, contact, subtitle]) => {
    raw.push({
      company,
      contact,
      subtitle,
      kind: 'toxic',
      wonValue: -380,
      shredValue: 90,
      wonTimeBonus: -2.0,
      startsVisible: false,
      revealed: false,
      stage: 0,
    });
  });

  goldPool.forEach(([company, contact, subtitle], i) => {
    raw.push({
      company,
      contact,
      subtitle,
      kind: 'gold',
      wonValue: goldValues[i % goldValues.length],
      shredValue: -120,
      wonTimeBonus: 0,
      startsVisible: true,
      revealed: true,
      stage: 0,
    });
  });

  raw.push({
    company: trojanPick[0],
    contact: trojanPick[1],
    subtitle: trojanPick[2],
    kind: 'trojan',
    wonValue: -450,
    shredValue: 130,
    wonTimeBonus: -2.0,
    disguiseValue: 460,
    startsVisible: true,
    revealed: false,
    stage: 0,
  });

  // Shuffle ALL 20 cards uniformly so the 4 premium Gold cards sit at random positions in the stacks
  const all = shuffle(raw);

  return all.map((card, index) => ({
    ...card,
    index,
    id: `lead-${index}-${Math.random().toString(36).slice(2, 6)}`,
  }));
}

/** Deterministic mini-deck used strictly for the interactive 3D Visual Demo walkthrough. */
export function generateDemoDeck(): DealCardData[] {
  return [
    {
      id: 'demo-good',
      index: 0,
      company: 'Harborline Data',
      contact: 'Maya Patel',
      subtitle: 'Regional rollout',
      kind: 'standard',
      wonValue: 180,
      shredValue: -35,
      wonTimeBonus: 0,
      startsVisible: false,
      revealed: false,
      stage: 0,
    },
    {
      id: 'demo-toxic',
      index: 1,
      company: 'Chargeback Corp',
      contact: 'Dispute Dept',
      subtitle: 'Fraud risk · -2.0s',
      kind: 'toxic',
      wonValue: -380,
      shredValue: 90,
      wonTimeBonus: -2.0,
      startsVisible: false,
      revealed: false,
      stage: 0,
    },
    {
      id: 'demo-betray',
      index: 2,
      company: 'Solstice Global',
      contact: 'N. Vance',
      subtitle: 'Executive VIP deal',
      kind: 'trojan',
      wonValue: -450,
      shredValue: 130,
      wonTimeBonus: -2.0,
      disguiseValue: 480,
      startsVisible: true,
      revealed: false,
      stage: 0,
    },
  ];
}
