// node tools/replay-audit.mjs [runs=30] [months=240] [--json]
// Headless strategy comparison. A milestone is permanent. No win condition is implied.
import assert from 'node:assert/strict';
import { CARD_BY_ID } from '../src/data/cards.js';
import { GameEngine } from '../src/sim/engine.js';
import { canPay, describeEvent } from '../src/sim/outlook.js';
import { createRng } from '../src/sim/rng.js';
import { MILESTONES, meterLevel } from '../src/sim/state.js';

const args = process.argv.slice(2).filter(arg => arg !== '--json');
const runs = Number(args[0] ?? 30);
const months = Number(args[1] ?? 240);
assert([runs, months].every(n => Number.isSafeInteger(n) && n > 0), 'Expected positive integer runs and months');
const checkpoints = new Set([60, 120, 240, months].filter(n => n <= months));
const top = MILESTONES.at(-1);
const hud = ['mood', 'wealthSpread', 'energyWater'];
const titleSeed = 202603;
const choiceSeed = 917;

// Ties keep the first affordable option. These simple rules do not estimate
// how real players choose. HUD uses raw immediate effects only.
function best(options, score) {
  return options.reduce((a, b) => score(b.effects ?? {}) > score(a.effects ?? {}) ? b : a);
}
const policies = {
  first: options => options[0],
  second: options => options[1] ?? options[0],
  cash: options => best(options, e => e.treasury ?? 0),
  hud: options => best(options, e => hud.reduce((sum, key) => sum + (e[key] ?? 0), 0)),
  // Match balance-sim's "thoughtful" rule to compare with existing tuning runs.
  thoughtful(options, _rng, state) {
    const solvent = options.filter(o => state.treasury + (o.effects?.treasury ?? 0) >= 0);
    return best(solvent.length ? solvent : options, e =>
      (e.mood ?? 0) + (e.jobs ?? 0) + (e.wealthSpread ?? 0) + (e.trust ?? 0) +
      (e.localOwnership ?? 0) + (e.energyWater ?? 0) -
      (e.corporatePresence ?? 0) * 0.5 + (e.treasury ?? 0) * 1.5);
  },
  random: (options, rng) => options[Math.floor(rng() * options.length)],
  expire: () => null, // Let the game's default outcomes and their follow-ups fire.
};

function simulate(policy, world, choices, response = null) {
  const engine = new GameEngine({});
  engine.save = () => {}; // Omit browser storage, keep the real monthly simulation.
  engine.newGame(world);
  const s = engine.state;
  const rng = createRng(choices);
  const offered = new Map();
  const samples = [];
  let redMonths = 0;
  let debtMonths = 0;
  let reached = null;
  for (let i = 0; i < months; i++) {
    if (response && s.outlook.event && !s.outlook.event.response) {
      const report = describeEvent(s);
      const option = report.options.find(o => !o.cost || (response === 'fund' && canPay(s, o) && s.treasury >= o.cost));
      if (option) assert(engine.respondToEvent(report.id, option.id));
    }
    for (const pin of [...s.pins]) {
      offered.set(pin.id, pin.cardId);
      const options = CARD_BY_ID[pin.cardId].options.filter(o => engine.canAfford(o));
      const pick = options.length && policies[policy](options, rng, s);
      if (pick) {
        engine.openPin(pin.id);
        assert(engine.chooseOption(pick.id, pin.id));
        if (s.highestMilestone === top.id) reached ??= s.month;
      }
    }
    engine.advanceOneMonth();
    const levels = hud.map(key => meterLevel(s.forces[key]));
    if (levels.includes('red')) redMonths++;
    if (s.treasury < 0) debtMonths++;
    if (s.highestMilestone === top.id) reached ??= s.month;
    if (checkpoints.has(s.month)) {
      samples.push({
        month: s.month, world, choices, reached, redMonths, debtMonths,
        green: levels.every(level => level === 'green'), red: levels.includes('red'),
        population: s.population, treasury: s.treasury, ...s.forces,
        departures: s.residentStats.totalLeft,
        decisions: s.decisionsMade, expired: s.expiredPins,
        cards: [...offered.values()], // Offered before this checkpoint, repeats included.
      });
    }
  }
  return samples;
}

function median(values) {
  values.sort((a, b) => a - b);
  const mid = Math.floor(values.length / 2);
  return Number(((values[mid] + values[values.length - 1 - mid]) / 2).toFixed(1));
}

function summarize(samples) {
  const count = predicate => samples.filter(predicate).length;
  const decks = samples.map(s => new Set(s.cards));
  const overlaps = [];
  for (const [i, left] of decks.entries()) {
    for (const right of decks.slice(i + 1)) {
      const union = new Set([...left, ...right]).size;
      if (union) overlaps.push(100 * (left.size + right.size - union) / union);
    }
  }
  return {
    month: samples[0].month,
    city: count(s => s.reached !== null),
    cityInRed: count(s => s.reached !== null && s.red),
    greenNoDebt: count(s => s.green && s.treasury >= 0),
    everRed: count(s => s.redMonths > 0),
    everDebt: count(s => s.debtMonths > 0),
    population: median(samples.map(s => s.population)),
    treasury: median(samples.map(s => s.treasury)),
    jobs: median(samples.map(s => s.jobs)),
    mood: median(samples.map(s => s.mood)),
    wealth: median(samples.map(s => s.wealthSpread)),
    water: median(samples.map(s => s.energyWater)),
    departures: median(samples.map(s => s.departures)),
    uniqueCards: median(decks.map(d => d.size)),
    firstTenOrders: new Set(samples.map(s => s.cards.slice(0, 10).join(','))).size,
    allOrders: new Set(samples.map(s => s.cards.join(','))).size,
    overlapPct: overlaps.length ? median(overlaps) : null,
  };
}

// Vary one source of uncertainty at a time. The last group holds the world
// fixed and varies only the player's random stream, even if the deck branches.
const groups = {};
for (const policy of Object.keys(policies)) {
  groups[policy] = Array.from({ length: runs }, (_, i) => simulate(policy, titleSeed + i, choiceSeed));
}
// Same pin rule and same external timeline as thoughtful. Buy the paid
// response if reserves cover it, otherwise take the free one.
groups.prepared = Array.from({ length: runs }, (_, i) => simulate('thoughtful', titleSeed + i, choiceSeed, 'fund'));
groups.noFee = Array.from({ length: runs }, (_, i) => simulate('thoughtful', titleSeed + i, choiceSeed, 'free'));
groups.randomAtTitle = Array.from({ length: runs }, (_, i) => simulate('random', titleSeed, choiceSeed + i));
assert.deepEqual(groups.random[0], groups.randomAtTitle[0], 'Same seed and decisions should replay');
const summary = [];
for (const [index] of groups.first[0].entries()) {
  for (const [policy, series] of Object.entries(groups)) {
    summary.push({ policy, ...summarize(series.map(samples => samples[index])) });
  }
}
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ runs, months, summary, groups }));
} else {
  console.log(`${runs} runs each. city counts permanent ${top.name} badges. greenNoDebt counts all three green HUD meters with nonnegative treasury at the checkpoint.`);
  console.log('cityInRed counts badge holders with a red HUD meter at the checkpoint. everRed and everDebt cover any month end.');
  console.log('prepared follows thoughtful and responds to every warning. noFee only takes the free path. Other groups leave warnings alone.');
  console.log('random varies worlds with one fixed stream of random choices. randomAtTitle varies choices in one world.');
  console.table(summary.map(({ policy, month, city, cityInRed, greenNoDebt, everRed, everDebt, population, treasury }) =>
    ({ policy, month, city, cityInRed, greenNoDebt, everRed, everDebt, population, treasury })));
  console.log('firstTenOrders and allOrders count distinct card sequences. All other measures are medians, including population and treasury.');
  console.log('overlapPct measures pairwise shared card IDs divided by the union of IDs.');
  console.table(summary.map(({ policy, month, jobs, mood, wealth, water, departures, uniqueCards, firstTenOrders, allOrders, overlapPct }) =>
    ({ policy, month, jobs, mood, wealth, water, departures, uniqueCards, firstTenOrders, allOrders, overlapPct })));
}
