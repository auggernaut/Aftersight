// node tools/ownership-audit.mjs [runs=60] [months=60] [--stress] [--json]
// A pair shares the same outside events and map decision rule. Once the
// towns diverge they may qualify for different proposals or prices.
import assert from 'node:assert/strict';
import { GameEngine } from '../src/sim/engine.js';
import { describeCivic } from '../src/sim/civic.js';
import { CARD_BY_ID } from '../src/data/cards.js';

const stress = process.argv.includes('--stress');
const args = process.argv.slice(2).filter(arg => !['--stress', '--json'].includes(arg));
const runs = Number(args[0] ?? 60);
const months = Number(args[1] ?? 60);
assert(Number.isSafeInteger(runs) && runs > 0 && Number.isSafeInteger(months) && months >= 24,
  'Supply a positive number of pairs and at least 24 months to cover the equipment loan.');
const base = 202603;

function start(seed, action) {
  const game = new GameEngine();
  game.save = () => {};
  game.newGame(seed);
  if (stress) game.state.treasury = -12;
  assert(game.takeAction(action));
  return { game, firstDefault: null };
}

// Same scoring rule as replay-audit's thoughtful run. Favors solvent options,
// breaks ties in display order and sees no future cards or outside events.
function score({ effects: e = {} }) {
  return (e.mood ?? 0) + (e.jobs ?? 0) + (e.wealthSpread ?? 0) + (e.trust ?? 0) +
    (e.localOwnership ?? 0) + (e.energyWater ?? 0) -
    (e.corporatePresence ?? 0) * 0.5 + (e.treasury ?? 0) * 1.5;
}

function advance(path) {
  const { game } = path;
  const s = game.state;
  for (const pin of [...s.pins]) {
    const options = CARD_BY_ID[pin.cardId].options.filter(o => game.canAfford(o));
    if (!options.length) continue;
    const solvent = options.filter(o => s.treasury + (o.effects?.treasury ?? 0) >= 0);
    const pick = (solvent.length ? solvent : options).reduce((a, b) => score(b) > score(a) ? b : a);
    assert(game.chooseOption(pick.id, pin.id));
  }
  game.advanceOneMonth();
  if (s.civic.defaulted) path.firstDefault ??= s.month;
  return describeCivic(s).index;
}

function sample(seed) {
  const coop = start(seed, 'buyCoop');
  const lease = start(seed, 'leaseCompute');
  const samples = [];
  let total = 0;
  for (let month = 1; month <= months; month++) {
    const demand = advance(coop);
    assert.equal(demand, advance(lease));
    total += demand;
    const a = coop.game.state;
    const b = lease.game.state;
    assert.equal(a.outlook.event?.kind, b.outlook.event?.kind);
    if (month !== 24 && month !== months) continue;
    const average = total / month;
    samples.push({
      seed, month,
      market: average < 80 ? 'Below 80%' : average > 120 ? 'Above 120%' : '80–120%',
      demand: +average.toFixed(2),
      coop: a.treasury, lease: b.treasury,
      coopDefault: coop.firstDefault, leaseDefault: lease.firstDefault,
    });
  }
  return samples;
}

const pairs = Array.from({ length: runs }, (_, i) => sample(base + i)).flat();
const summary = [];
for (const month of new Set([24, months])) {
  for (const market of ['Below 80%', '80–120%', 'Above 120%', 'All']) {
    const rows = pairs.filter(s => s.month === month && (market === 'All' || s.market === market));
    const count = predicate => rows.filter(predicate).length;
    summary.push({
      month, market, pairs: rows.length,
      coopHigher: count(s => s.coop > s.lease),
      leaseHigher: count(s => s.lease > s.coop),
      tied: count(s => s.lease === s.coop),
      coopDefault: count(s => s.coopDefault !== null),
      leaseDefault: count(s => s.leaseDefault !== null),
    });
  }
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ runs, months, stress, summary, pairs }));
} else {
  console.log(`Seeds ${base}–${base + runs - 1}. Buy the exchange or lease it, then apply the same rule to map offers.`);
  if (stress) console.log('Stress test. Both mayors start with $12M in debt instead of the usual $12M in reserves.');
  console.log('Hold the contract, ignore Outlook responses and take no other Town Hall actions.');
  console.log('Market groups use average demand through each checkpoint. Higher means more town funds, including debt.');
  console.log('Defaults count towns that hit the credit limit at least once. Month 24 includes the last equipment payment.');
  console.table(summary);
  console.log('First example for each higher balance in each band. Funds are in $M. Defaults give the first month, if any.');
  const examples = new Map();
  for (const pair of pairs.filter(p => p.month === months)) {
    const key = pair.market + Math.sign(pair.coop - pair.lease);
    if (!examples.has(key)) examples.set(key, pair);
  }
  console.table([...examples.values()]);
}
