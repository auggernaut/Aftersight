// Headless balance simulation for AfterSight v2.
// Usage: node tools/balance-sim.mjs [runs=50] [months=120]
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };

const { GameEngine } = await import('../src/sim/engine.js');
const { CARD_BY_ID } = await import('../src/data/cards.js');
let meterState = null;
try { ({ meterState } = await import('../src/sim/state.js')); } catch {}

const RUNS = Number(process.argv[2] || 50);
const MONTHS = Number(process.argv[3] || 120);
// First three are the HUD force meters; localOwnership, jobs and trust are hidden drivers.
const METERS = ['mood', 'wealthSpread', 'energyWater', 'localOwnership', 'jobs', 'trust'];
const HUD = new Set(['mood', 'wealthSpread', 'energyWater']);
const band = (key, v) => {
  if (typeof meterState === 'function') return meterState(key, v);
  return v < 40 ? 'red' : v < 65 ? 'yellow' : 'green'; // matches HudView.setBar
};

function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function affordable(engine, opt) {
  if (typeof engine.canAfford === 'function') return engine.canAfford(opt);
  return true;
}

const POLICIES = {
  random(engine, card, rnd) {
    const opts = card.options.filter((o) => affordable(engine, o));
    if (!opts.length) return null;
    return opts[Math.floor(rnd() * opts.length)].id;
  },
  spend(engine, card) {
    // Always pick the most expensive affordable option (biggest treasury outlay)
    const opts = card.options.filter((o) => affordable(engine, o));
    if (!opts.length) return null;
    opts.sort((a, b) => (a.effects?.treasury ?? 0) - (b.effects?.treasury ?? 0));
    return opts[0].id;
  },
  nothing() { return null; },
  thoughtful(engine, card) {
    const opts = card.options.filter((o) => affordable(engine, o));
    if (!opts.length) return null;
    const treasury = engine.state.treasury ?? 12;
    const score = (o) => {
      const e = o.effects || {};
      return (
        (e.mood || 0) +
        (e.jobs || 0) +
        (e.wealthSpread || 0) +
        (e.trust || 0) +
        (e.localOwnership || 0) +
        (e.energyWater || 0) -
        (e.corporatePresence || 0) * 0.5 +
        (e.treasury || 0) * 1.5
      );
    };
    const nonDebt = opts.filter((o) => treasury + (o.effects?.treasury ?? 0) >= 0);
    const pool = nonDebt.length > 0 ? nonDebt : opts;
    pool.sort((a, b) => score(b) - score(a));
    return pool[0].id;
  },
};

function runOne(policy, seed) {
  const rnd = mulberry(seed * 7919 + 13);
  const engine = new GameEngine({});
  engine.newGame(202603 + seed);
  const s0Own = engine.state.forces.localOwnership;
  const st = {
    minT: Infinity,
    finalT: 0,
    debtMonths: 0,
    everDebt: false,
    bands: {},
    followups: 0,
    firstRed: null,
    residentEvents: 0,
    residentsLeft: 0,
  };
  for (const m of METERS) st.bands[m] = { red: 0, yellow: 0, green: 0 };
  for (let mo = 0; mo < MONTHS; mo++) {
    for (const pin of [...engine.state.pins]) {
      // decide on a pin after it has sat ~1 month (or immediately for policies)
      const card = CARD_BY_ID[pin.cardId];
      const pick = POLICIES[policy](engine, card, rnd);
      if (pick) { engine.openPin(pin.id); engine.chooseOption(pick, pin.id); engine.closePin('chosen'); }
    }
    engine.advanceOneMonth();
    const s = engine.state;
    st.minT = Math.min(st.minT, s.treasury);
    if (s.treasury < 0) { st.debtMonths++; st.everDebt = true; }
    for (const m of METERS) {
      const b = band(m, s.forces[m]);
      st.bands[m][b]++;
      if (b === 'red' && HUD.has(m) && st.firstRed === null && !(m === 'localOwnership' && s.forces[m] <= s0Own)) st.firstRed = s.month;
    }
  }
  st.finalT = engine.state.treasury;
  st.followups = engine.state.followupsScheduled || 0;
  st.residentEvents = engine.state.residentStats?.totalEvents || 0;
  st.residentsLeft = engine.state.residentStats?.totalLeft || 0;
  return st;
}

const q = (arr, p) => { const a = [...arr].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * (a.length - 1)))]; };
const fmt = (n) => (Math.round(n * 10) / 10).toFixed(1);
const out = {};
for (const policy of Object.keys(POLICIES)) {
  const runs = [];
  for (let i = 0; i < RUNS; i++) runs.push(runOne(policy, i + 1));
  const mins = runs.map((r) => r.minT), finals = runs.map((r) => r.finalT);
  const fups = runs.map((r) => r.followups);
  const resEvts = runs.map((r) => r.residentEvents);
  const resLeft = runs.map((r) => r.residentsLeft);
  const anyLeftShare = runs.filter((r) => r.residentsLeft > 0).length / RUNS;
  const debtShare = runs.filter((r) => r.everDebt).length / RUNS;
  const debtTime = runs.reduce((a, r) => a + r.debtMonths, 0) / (RUNS * MONTHS);
  const reds = runs.filter((r) => r.firstRed !== null);
  console.log('\n== ' + policy + ' (' + RUNS + ' runs x ' + MONTHS + ' months)');
  console.log('treasury min-over-run: min ' + fmt(Math.min(...mins)) + ' / median ' + fmt(q(mins, 0.5)) + ' / max ' + fmt(Math.max(...mins)));
  console.log('treasury final:        min ' + fmt(Math.min(...finals)) + ' / median ' + fmt(q(finals, 0.5)) + ' / max ' + fmt(Math.max(...finals)));
  console.log('runs ever in debt: ' + Math.round(debtShare * 100) + '%   share of months in debt: ' + Math.round(debtTime * 100) + '%   follow-ups scheduled (median): ' + fmt(q(fups, 0.5)));
  console.log(
    'residents: events median ' +
      fmt(q(resEvts, 0.5)) +
      ' (range ' +
      Math.min(...resEvts) +
      '..' +
      Math.max(...resEvts) +
      ')   left median ' +
      fmt(q(resLeft, 0.5)) +
      ' (range ' +
      Math.min(...resLeft) +
      '..' +
      Math.max(...resLeft) +
      ', ' +
      Math.round(anyLeftShare * 100) +
      '% of runs >=1 left)',
  );
  console.log('runs with a HUD meter in red (ownership only once below its start): ' + Math.round(reds.length / RUNS * 100) + '%' + (reds.length ? '   median first red: month ' + q(reds.map((r) => r.firstRed), 0.5) : ''));
  for (const m of METERS) {
    const t = runs.reduce((a, r) => ({ red: a.red + r.bands[m].red, yellow: a.yellow + r.bands[m].yellow, green: a.green + r.bands[m].green }), { red: 0, yellow: 0, green: 0 });
    const tot = t.red + t.yellow + t.green;
    console.log('  ' + m.padEnd(15) + ' red ' + String(Math.round(t.red / tot * 100)).padStart(3) + '%  yellow ' + String(Math.round(t.yellow / tot * 100)).padStart(3) + '%  green ' + String(Math.round(t.green / tot * 100)).padStart(3) + '%');
  }
  out[policy] = { debtShare, debtTime };
}
