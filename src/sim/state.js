export const START_YEAR = 2026;
export const START_MONTH = 2; // 0-indexed: 2 = March 2026

export const MILESTONES = [
  { id: 0, name: 'Valley Town', minPop: 0, minMood: 0, minWealth: 0, minOwn: 0 },
  { id: 1, name: 'Growing Town', minPop: 13800, minMood: 58, minWealth: 54, minOwn: 20 },
  { id: 2, name: 'Bustling Center', minPop: 17200, minMood: 65, minWealth: 62, minOwn: 38 },
  { id: 3, name: 'Valley City', minPop: 21800, minMood: 72, minWealth: 68, minOwn: 52 },
];

export const FORCE_KEYS = [
  'jobs',
  'wealthSpread',
  'trust',
  'localOwnership',
  'corporatePresence',
  'energyWater',
  'mood',
];

export function clamp(val, lo = 0, hi = 100) {
  return Math.max(lo, Math.min(hi, val));
}

export function createInitialState(seed = 202603) {
  return {
    version: 3,
    seed,
    month: 0, // months elapsed since Mar 2026
    population: 11800,
    highestMilestone: 0,
    roadStage: 0,
    tileMeta: {},
    forces: {
      jobs: 62,
      wealthSpread: 54,
      trust: 58,
      localOwnership: 16,
      corporatePresence: 12,
      energyWater: 74,
      mood: 60,
    },
    flags: {},
    seenCards: {},
    cooldowns: {},
    cardQueue: ['keystone_arrival'],
    delayed: [],
    decisionsMade: 0,
    history: [],
    nextCardMonth: 1,
    activeCardId: null,
  };
}

export function formatMonth(monthsElapsed) {
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const total = START_MONTH + monthsElapsed;
  const year = START_YEAR + Math.floor(total / 12);
  const m = ((total % 12) + 12) % 12;
  return `${names[m]} ${year}`;
}

export function getSeason(monthsElapsed) {
  const m = ((START_MONTH + monthsElapsed) % 12 + 12) % 12;
  if (m >= 2 && m <= 4) return 'spring';
  if (m >= 5 && m <= 7) return 'summer';
  if (m >= 8 && m <= 10) return 'autumn';
  return 'winter';
}

export function formatPop(pop) {
  const rounded = Math.round(pop / 100) * 100;
  if (rounded >= 10000) return `${(rounded / 1000).toFixed(1)}k`;
  return rounded.toLocaleString('en-US');
}

export function applyForceDeltas(state, deltas) {
  if (!deltas) return;
  for (const key of FORCE_KEYS) {
    if (typeof deltas[key] === 'number') {
      state.forces[key] = clamp(state.forces[key] + deltas[key], 0, 100);
    }
  }
  if (typeof deltas.population === 'number') {
    state.population = Math.max(4200, Math.min(42000, Math.round(state.population + deltas.population)));
  }
}

export function computeVitality(state) {
  const f = state.forces;
  // Shared abundance (localOwnership + wealthSpread) buffers traditional job automation
  const effectiveSecurity = Math.min(100, f.jobs * 0.55 + f.wealthSpread * 0.35 + f.localOwnership * 0.35);
  return clamp(
    f.mood * 0.34 +
    effectiveSecurity * 0.30 +
    f.trust * 0.20 +
    f.energyWater * 0.16,
    0,
    100
  );
}
