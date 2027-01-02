export const START_YEAR = 2026;
export const START_MONTH = 2; // 0-indexed: 2 = March 2026

export const TREASURY_MIN = -40;
export const TREASURY_MAX = 60;
export const BORROWING_LIMIT = -25;
export const MAX_METER_HISTORY = 240;
export const MAX_IMPACT_LOG = 60;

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

export function meterLevel(value) {
  const v = Number(value ?? 0);
  if (v >= 65) return 'green';
  if (v >= 40) return 'yellow';
  return 'red';
}

export function meterState(_key, value) {
  return meterLevel(value);
}

export function optionCost(option) {
  const delta = option?.effects && typeof option.effects.treasury === 'number' ? option.effects.treasury : 0;
  return delta < 0 ? -delta : 0;
}

export function canAffordOption(state, option) {
  const cost = optionCost(option);
  if (cost <= 0) return true;
  const treasury = state && typeof state.treasury === 'number' ? state.treasury : 12;
  return treasury - cost >= BORROWING_LIMIT;
}

export function makeMeterPoint(state) {
  const f = state?.forces || {};
  return {
    m: typeof state?.month === 'number' ? state.month : 0,
    jobs: +(f.jobs ?? 62).toFixed(1),
    trust: +(f.trust ?? 58).toFixed(1),
    support: state?.perception?.support ?? null,
    mood: +(f.mood ?? 60).toFixed(1),
    localOwnership: +(f.localOwnership ?? 16).toFixed(1),
    wealthSpread: +(f.wealthSpread ?? 54).toFixed(1),
    energyWater: +(f.energyWater ?? 74).toFixed(1),
    treasury: +(typeof state?.treasury === 'number' ? state.treasury : 12).toFixed(2),
    population: Math.round(typeof state?.population === 'number' ? state.population : 11800),
  };
}

export function recordMeterSnapshot(state) {
  if (!Array.isArray(state.meterHistory)) {
    state.meterHistory = [];
  }
  const point = makeMeterPoint(state);
  const last = state.meterHistory[state.meterHistory.length - 1];
  if (last && last.m === point.m) {
    state.meterHistory[state.meterHistory.length - 1] = point;
  } else {
    state.meterHistory.push(point);
    if (state.meterHistory.length > MAX_METER_HISTORY) {
      state.meterHistory.splice(0, state.meterHistory.length - MAX_METER_HISTORY);
    }
  }
  return point;
}

export function recordImpactEntry(state, { m, label, source, deltas }) {
  if (!deltas || Object.keys(deltas).length === 0) return null;
  if (!Array.isArray(state.impactLog)) {
    state.impactLog = [];
  }
  const entry = {
    m: typeof m === 'number' ? m : (state.month || 0),
    label: String(label || 'Town decision').trim(),
    source: source || 'choice',
    deltas: { ...deltas },
  };
  state.impactLog.push(entry);
  if (state.impactLog.length > MAX_IMPACT_LOG) {
    state.impactLog.splice(0, state.impactLog.length - MAX_IMPACT_LOG);
  }
  return entry;
}

export function createOutlook(month = 0) {
  return { sequence: 0, nextWarning: month + 3, remaining: [], event: null, history: [] };
}

export function createInitialState(seed = 202603) {
  const forces = {
    jobs: 62,
    wealthSpread: 54,
    trust: 58,
    localOwnership: 16,
    corporatePresence: 12,
    energyWater: 74,
    mood: 60,
  };
  const treasury = 12;
  return {
    version: 7,
    seed,
    month: 0, // months elapsed since Mar 2026
    population: 11800,
    treasury, // municipal reserves in $M (can dip negative on bonds)
    monthlyNet: 0,
    highestMilestone: 0,
    roadStage: 0,
    tileMeta: {},
    forces,
    flags: {},
    outlook: createOutlook(),
    seenCards: {},
    cooldowns: {},
    cardQueue: ['keystone_arrival'],
    delayed: [],
    decisionsMade: 0,
    expiredPins: 0,
    followupsScheduled: 0,
    history: [],
    meterHistory: [
      {
        m: 0,
        mood: forces.mood,
        localOwnership: forces.localOwnership,
        wealthSpread: forces.wealthSpread,
        energyWater: forces.energyWater,
        treasury,
        population: 11800,
      },
    ],
    impactLog: [],
    nextPinMonth: 1,
    pins: [],
    pinSeq: 1,
    residents: [],
    residentStreaks: {
      jobsRed: 0,
      wealthRed: 0,
      moodRed: 0,
      waterRed: 0,
      debtDeep: 0,
      recoveryGreen: 0,
    },
    residentStats: {
      totalEvents: 0,
      totalLeft: 0,
      lastDriftMonth: -5,
    },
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

export function formatTreasury(amount) {
  const n = Math.round(amount ?? 0);
  if (n < 0) return `-$${Math.abs(n)}M`;
  return `$${n}M`;
}

export function formatMonthlyNet(net) {
  const v = Number(net ?? 0);
  const rounded = Math.round(v * 10) / 10;
  if (Math.abs(rounded) < 0.05) return '+0.0/mo';
  const sign = rounded > 0 ? '+' : '-';
  return `${sign}${Math.abs(rounded).toFixed(1)}/mo`;
}

// Soft floor: losses slow near the bottom so a struggling town settles deep in the red
// instead of pinning every meter at zero (mirror of the diminishing returns near 100).
export function softLoss(cur, d) {
  if (d >= 0) return d;
  if (cur < 12) return d * 0.3;
  if (cur < 25) return d * 0.6;
  return d;
}

export function applyForceDeltas(state, deltas) {
  const applied = {};
  if (!deltas) return applied;
  for (const key of FORCE_KEYS) {
    if (typeof deltas[key] === 'number') {
      const before = state.forces[key];
      let d = deltas[key];
      // Diminishing returns near the ceiling so top bars stay earned, not pegged at 100 in year 2
      if (d > 0 && before > 84) d *= 0.30;
      else if (d > 0 && before > 72) d *= 0.55;
      else if (d < 0 && key !== 'corporatePresence') d = softLoss(before, d);
      const after = clamp(before + d, 0, 100);
      state.forces[key] = after;
      const diff = +(after - before).toFixed(2);
      if (diff !== 0) applied[key] = diff;
    }
  }
  // Ownership changes immediately feed into Wealth (35% share, same diminishing-returns / softLoss rules)
  if (typeof applied.localOwnership === 'number' && applied.localOwnership !== 0) {
    const before = state.forces.wealthSpread;
    let d = applied.localOwnership * 0.35;
    if (d > 0 && before > 84) d *= 0.30;
    else if (d > 0 && before > 72) d *= 0.55;
    else if (d < 0) d = softLoss(before, d);
    const after = clamp(before + d, 0, 100);
    state.forces.wealthSpread = after;
    const share = +(after - before).toFixed(2);
    const combined = +((applied.wealthSpread || 0) + share).toFixed(2);
    if (combined !== 0) applied.wealthSpread = combined;
    else delete applied.wealthSpread;
  }
  if (typeof deltas.population === 'number') {
    const before = state.population;
    state.population = Math.max(4200, Math.min(42000, Math.round(before + deltas.population)));
    const diff = state.population - before;
    if (diff !== 0) applied.population = diff;
  }
  if (typeof deltas.treasury === 'number') {
    const before = typeof state.treasury === 'number' ? state.treasury : 12;
    state.treasury = clamp(+(before + deltas.treasury).toFixed(2), TREASURY_MIN, TREASURY_MAX);
    const diff = +(state.treasury - before).toFixed(2);
    if (diff !== 0) applied.treasury = diff;
  }
  return applied;
}

export function computeVitality(state) {
  const f = state.forces;
  // Shared abundance (localOwnership + wealthSpread) buffers traditional job automation
  const effectiveSecurity = Math.min(100, f.jobs * 0.55 + f.wealthSpread * 0.35 + f.localOwnership * 0.35);
  const treasury = typeof state.treasury === 'number' ? state.treasury : 12;
  const debtDrag = treasury < 0 ? Math.min(18, Math.abs(treasury) * 0.65) : 0;
  return clamp(
    f.mood * 0.34 +
    effectiveSecurity * 0.30 +
    f.trust * 0.20 +
    f.energyWater * 0.16 -
    debtDrag,
    0,
    100
  );
}
