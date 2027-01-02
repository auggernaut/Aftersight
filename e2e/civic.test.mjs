import test from 'node:test';
import assert from 'node:assert/strict';
import { GameEngine } from '../src/sim/engine.js';
import {
  advanceCivic, availableActions, civicCashflow, describeCivic, enactAction, ensureCivic, settleCivic,
} from '../src/sim/civic.js';
import { computeCashflowBreakdown, getCashflowDrivers, getMeterFactors } from '../src/sim/metrics.js';
import { describeEvent } from '../src/sim/outlook.js';
import { BORROWING_LIMIT, createInitialState, makeMeterPoint } from '../src/sim/state.js';

function play(seed = 202603, funds = 12) {
  const game = new GameEngine();
  game.save = () => {};
  game.newGame(seed);
  game.state.treasury = funds;
  // Isolate decisions from unrelated pin expirations. Keep the real seeded
  // outlook, population, municipal budget, residents and the town simulation.
  game.state.nextPinMonth = 500;
  return game;
}
const offer = (s, id) => availableActions(s).find(o => o.id === id);
const round = n => +n.toFixed(2);

test('identical outside timelines can reward private rent or local ownership', () => {
  for (const [seed, winner] of [[202613, 'lease'], [202618, 'coop']]) {
    const coop = play(seed);
    const lease = play(seed);
    assert(coop.takeAction('buyCoop'));
    assert(lease.takeAction('leaseCompute'));
    let forecast;
    for (let month = 1; month <= 12; month++) {
      coop.advanceOneMonth();
      lease.advanceOneMonth();
      const local = describeCivic(coop.state);
      const corporate = describeCivic(lease.state);
      assert.equal(local.index, corporate.index);
      assert.equal(coop.state.outlook.event?.kind, lease.state.outlook.event?.kind);
      assert.equal(civicCashflow(lease.state), 0.19);
      if (month === 3) forecast = local.summary;
      if (month === 6) {
        assert(forecast.includes(local.index + '%'));
        assert.equal(local.net < 0, winner === 'lease');
      }
    }
    assert.equal(coop.state.treasury > lease.state.treasury, winner === 'coop');
    assert(coop.state.forces.localOwnership > lease.state.forces.localOwnership);
    assert.equal(coop.state.flags.civicExchange, true);
    assert(!coop.state.flags.civicLease);
    assert.equal(lease.state.flags.civicLease, true);
    assert(coop.town.tiles.some(t => t.lot?.label === 'Valley AI Exchange'));
    assert(lease.town.tiles.some(t => t.lot?.label === 'Cedar Cloud Exchange'));
  }
});

test('the same credit exposure can fail in a collapse, be sold, or enter a finite workout', () => {
  const coop = play(202613, -12);
  const lease = play(202613, -12);
  assert(coop.takeAction('buyCoop'));
  assert(lease.takeAction('leaseCompute'));
  for (const game of [coop, lease]) game.fastForward(11);
  const s = coop.state;
  assert.equal(s.outlook.event.kind, 'compute');
  assert(s.treasury <= BORROWING_LIMIT);
  assert(s.civic.defaulted);
  assert(!lease.state.civic.defaulted);
  assert(!coop.takeAction('publicPower'));
  assert.equal(s.civic.history.filter(row => row.id === 'default').length, 1);
  settleCivic(s);
  assert.equal(s.civic.history.filter(row => row.id === 'default').length, 1);
  const sold = structuredClone(s);
  assert(enactAction(sold, 'sellCoop'));
  assert.equal(sold.civic.defaulted, false);
  assert(!enactAction(sold, 'restructure'));
  assert.equal(sold.civic.compute, 'lease');
  const rescue = offer(s, 'restructure');
  assert(rescue.cost < 0);
  assert(coop.takeAction('restructure'));
  assert.equal(s.treasury, -12);
  assert.equal(s.civic.defaulted, false);
  assert.equal(s.civic.compute, 'lease');
  assert.equal(s.civic.loanEnd, null);
  assert.equal(civicCashflow(s), 0.01);
  assert(!coop.takeAction('restructure'));
  assert(!coop.takeAction('buyOut'));
  coop.fastForward(24);
  assert(!coop.takeAction('buyOut'));
  coop.advanceOneMonth();
  assert.equal(s.civic.oversightEnd, null);
  assert.equal(civicCashflow(s), 0.19);
});

test('Outlook forecasts the first active month on the actual loan schedule', () => {
  const game = play(202613);
  const s = game.state;
  game.fastForward(3);
  assert.equal(describeCivic(s).outlookNote, '');
  const lease = structuredClone(s);
  assert(enactAction(lease, 'leaseCompute'));
  assert.match(describeCivic(lease).outlookNote, /Guaranteed rent.*190k/);
  assert(game.takeAction('buyCoop'));
  const forecast = describeCivic(s).outlookNote;
  assert.match(forecast, /Sep 2026/);
  game.fastForward(3);
  const actual = describeCivic(s).outlookNote;
  assert.equal(forecast.split('expect ')[1], actual.split('nets ')[1]);
  assert(civicCashflow(s) < 0);
  assert(civicCashflow({ ...s, outlook: null }) > 0);
  game.fastForward(s.outlook.event.end - s.month);
  assert.equal(describeCivic(s).outlookNote, '');
});

test('cash, borrowing, cooldowns and stale action quotes are enforced by the simulation', () => {
  const game = play();
  const s = game.state;
  const quote = offer(s, 'buyCoop');
  assert.equal(quote.disabled, null);
  s.treasury = BORROWING_LIMIT + quote.cost - 0.01;
  const before = structuredClone(s);
  assert(!game.takeAction(quote.id));
  assert(!game.takeAction('invalid'));
  assert.deepEqual(s, before);
  s.treasury = BORROWING_LIMIT + quote.cost;
  assert(game.takeAction(quote.id));
  assert.equal(s.treasury, BORROWING_LIMIT);
  assert(!game.takeAction(quote.id));
  assert(!game.takeAction('leaseCompute'));
  assert(!game.takeAction('sellCoop'));
  assert.equal(s.civic.history.length, 1);
  assert.equal(s.monthlyNet, computeCashflowBreakdown(s).net);
  assert.deepEqual(s.meterHistory.at(-1), makeMeterPoint(s));
  assert.equal(s.decisionsMade, 0);
  assert.equal(s.pins.length, 0);
  s.treasury = 12;
  game.fastForward(6);
  const sale = offer(s, 'sellCoop');
  const atSale = s.treasury;
  assert(game.takeAction('sellCoop'));
  assert.equal(s.treasury, round(atSale - sale.cost));
  assert(sale.cost < 0 && -sale.cost < quote.cost);
  assert(!game.takeAction('buyOut'));
  game.fastForward(12);
  assert(game.takeAction('buyOut'));
  assert(!s.flags.civicLease);
  assert.equal(s.civic.loanEnd, s.month + 24);
});

test('campus renegotiation replaces existing receipts even in an equity shock', () => {
  const s = createInitialState();
  ensureCivic(s);
  assert(!enactAction(s, 'fixedRent'));
  Object.assign(s.flags, { dcApproved: true, equityDeal: true, bigEquity: true, keystoneExpanded: true });
  s.delayed.push({ setFlags: ['equityRevenueActive'] });
  assert(!enactAction(s, 'fixedRent'));
  Object.assign(s.flags, { equityRevenueActive: true, coopComputeMature: true });
  assert(enactAction(s, 'fixedRent'));
  assert(!enactAction(s, 'revenueShare'));
  assert(enactAction(s, 'waterRights'));
  for (const severity of [0, 1, 2, 3]) {
    s.outlook.event = severity && { start: 0, end: 6, severity, kind: 'compute', response: null };
    const withoutCampus = { ...s, flags: { coopComputeMature: true }, civic: null };
    const diff = computeCashflowBreakdown(s).net - computeCashflowBreakdown(withoutCampus).net;
    // Base guarantee is $320k, scaled by expansion and original equity.
    assert.equal(round(diff), 0.46);
  }
  s.month = 12;
  assert(enactAction(s, 'revenueShare'));
  const stable = civicCashflow(s);
  s.outlook.event = { start: 12, end: 18, severity: 3, kind: 'breakthrough', response: null };
  assert(civicCashflow(s) > stable);
});

test('Outlook retires an old equity loss in forecasts, responses and actual receipts', () => {
  for (const contract of ['fixedRent', 'revenueShare']) {
    const game = play(202613);
    const s = game.state;
    Object.assign(s.flags, { dcApproved: true, equityDeal: true, bigEquity: true, equityRevenueActive: true });
    game.fastForward(3);
    const event = s.outlook.event;
    event.severity = 3;
    assert.equal(describeEvent(s).effects.treasury, -0.51);
    assert(game.takeAction(contract));
    const forecast = describeEvent(s);
    assert.equal(forecast.effects.treasury, 0.05);
    assert.match(forecast.why, contract === 'fixedRent' ? /Fixed payments/ : /wholesale buyers/);
    assert.equal(forecast.options.find(o => o.id === 'broker').effects.treasury, 0.31);
    assert(game.respondToEvent(event.id, 'broker'));
    game.fastForward(event.start - s.month);
    assert.equal(computeCashflowBreakdown(s).external, 0.31);
    assert.equal(event.totals.treasury, 0.31);
    assert.equal(event.baseline.treasury, 0.05);
    assert(s.flags.equityRevenueActive);
  }
});

test('utility and water actions respect existing votes and the base budget', () => {
  const game = play();
  const s = game.state;
  s.pins = [{ cardId: 'farmers_river_water' }, { cardId: 'solar_microgrid' }];
  assert(!game.takeAction('waterRights'));
  assert(!game.takeAction('publicPower'));
  s.pins = [];
  assert(game.takeAction('publicPower'));
  assert(s.flags.solarCoop);
  assert(s.seenCards.solar_microgrid);
  assert(!game.takeAction('publicPower'));
  assert(game.town.tiles.some(t => t.lot?.archetype === 'solar_field'));
  game.fastForward(8);
  assert(s.flags.solarCoopMature);
  assert.equal(civicCashflow(s), 0);
  assert.equal(round(computeCashflowBreakdown(s).net -
    computeCashflowBreakdown({ ...s, flags: { ...s.flags, solarCoopMature: false } }).net), 0.21);
  Object.assign(s.flags, { dcRiverCooling: true, farmsCutOff: true });
  assert(game.takeAction('waterRights'));
  assert(s.flags.farmWaterProtected);
  assert(!s.flags.farmsCutOff);
  assert(s.seenCards.farmers_river_water);
  assert(!game.takeAction('waterRights'));

  const existing = createInitialState();
  Object.assign(existing.flags, { solarCoop: true, solarCoopMature: true, coopCompute: true });
  assert.equal(offer(existing, 'buyCoop').cost, 6);
  assert.equal(offer(existing, 'publicPower').cost, 4);
  assert(enactAction(existing, 'publicPower'));
  assert.equal(existing.civic.gridEnd, null);
  assert.equal(civicCashflow(existing), 0);
});

test('reserve notes cannot use debt, pay once across save boundaries and support reinvestment', () => {
  const s = createInitialState();
  s.treasury = 2.99;
  assert(!enactAction(s, 'invest'));
  s.treasury = 3;
  assert(enactAction(s, 'invest'));
  assert(!enactAction(s, 'invest'));
  assert.equal(s.treasury, 0);
  const saved = JSON.parse(JSON.stringify(s));
  assert(enactAction(s, 'redeem'));
  assert.equal(s.treasury, 2.85);
  assert(!enactAction(s, 'redeem'));
  saved.month = 11;
  advanceCivic(saved);
  assert.equal(saved.treasury, 0);
  saved.month++;
  advanceCivic(saved);
  assert.equal(saved.treasury, 3.18);
  assert(!enactAction(saved, 'redeem'));
  saved.month++;
  advanceCivic(saved);
  assert.equal(saved.treasury, 3.18);
  assert(enactAction(saved, 'invest'));
  assert.equal(saved.treasury, 0.18);
});

test('hiring and relief are independent, reversible and affect only elapsed months', () => {
  const s = createInitialState();
  const before = structuredClone(s.forces);
  assert(enactAction(s, 'localHiring'));
  assert(enactAction(s, 'relief'));
  assert.deepEqual(s.forces, before);
  assert.equal(civicCashflow(s), -0.43);
  assert(!enactAction(s, 'openHiring'));
  assert(!enactAction(s, 'endRelief'));
  s.month = 1;
  advanceCivic(s);
  assert(s.forces.jobs > before.jobs);
  assert(s.forces.wealthSpread > before.wealthSpread);
  assert(enactAction(s, 'publicPower'));
  assert.equal(civicCashflow(s), -0.34);
  s.month = 3;
  assert(enactAction(s, 'openHiring'));
  assert(enactAction(s, 'endRelief'));
  assert.equal(civicCashflow(s), 0);
});

test('cashflow drivers expose locally owned earners, civic costs and Town Hall items without double-counting', () => {
  const fresh = createInitialState();
  const baseDrivers = getCashflowDrivers(fresh, 4);
  assert(baseDrivers.some(d => d.id === 'tax_base' && d.amount > 0));
  assert(baseDrivers.some(d => d.id === 'base_upkeep' && d.amount < 0));

  const thriving = createInitialState();
  Object.assign(thriving.flags, {
    dcApproved: true,
    bigEquity: true,
    equityRevenueActive: true,
    coopComputeMature: true,
    solarCoopMature: true,
    dividendActive: true,
    hybridClinic: true,
  });
  const drivers = getCashflowDrivers(thriving, 4);
  assert.equal(drivers.length, 4);
  assert.equal(drivers[0].id, 'campus_equity');
  assert.equal(drivers[0].amount, 0.5);
  assert(drivers.some(d => d.id === 'coop_compute' && d.amount === 0.18));
  assert(drivers.some(d => d.id === 'dividend' && d.amount === -0.44));
  assert(drivers.some(d => d.id === 'hybrid_clinic' && d.amount === -0.13));

  // Renegotiating the campus contract at Town Hall replaces the base campus driver without double-counting
  assert(enactAction(thriving, 'fixedRent'));
  const afterContract = computeCashflowBreakdown(thriving);
  assert(!afterContract.items.some(it => it.id === 'campus_equity'));
  assert(afterContract.items.some(it => it.id === 'civic_contract' && it.label === 'Campus fixed rent' && it.amount > 0));

  // Buying the AI co-op exchange surfaces as an itemized Town Hall cashflow driver
  const coop = createInitialState();
  assert(enactAction(coop, 'buyCoop'));
  const coopDrivers = getCashflowDrivers(coop, 4);
  assert(coopDrivers.some(d => d.id === 'civic_compute' && d.label === 'AI co-op exchange'));
});

test('late-game abundance landmarks surface in cashflow and environment drivers', () => {
  const co = createInitialState();
  Object.assign(co.flags, {
    districtHeatHub: true,
    robotRefurbCoop: true,
    riverAmphitheater: true,
    wildflowerCorridors: true,
  });
  const cf = computeCashflowBreakdown(co);
  assert(cf.items.some(it => it.id === 'district_heat_hub' && it.amount === 0.08));
  assert(cf.items.some(it => it.id === 'robot_refurb' && it.amount === 0.05));
  assert(cf.items.some(it => it.id === 'river_amphitheater' && it.amount === -0.04));
  const envFactors = getMeterFactors(co, 'energyWater', 6);
  assert(envFactors.some(f => f.label === 'District-heat AI hall' && f.dir === '+'));
  assert(envFactors.some(f => f.label === 'Orchard wildflowers' && f.dir === '+'));
  const moodFactors = getMeterFactors(co, 'mood', 8);
  assert(moodFactors.some(f => f.label === 'River amphitheater' && f.dir === '+'));

  const corp = createInitialState();
  corp.flags.evapMaterialsAnnex = true;
  corp.flags.evapResearchAnnex = true;
  const corpCf = computeCashflowBreakdown(corp);
  assert(corpCf.items.some(it => it.id === 'evap_materials' && it.amount === -0.08));
  assert(corpCf.items.some(it => it.id === 'evap_research' && it.amount === -0.08));
  const corpEnv = getMeterFactors(corp, 'energyWater', 6);
  assert(corpEnv.some(f => f.label === 'Evaporative materials annex' && f.dir === '-'));
  assert(corpEnv.some(f => f.label === 'Evaporative research annex' && f.dir === '-'));

  const decade = createInitialState();
  Object.assign(decade.flags, {
    solarHydroCommons: true,
    watershedRights: true,
    timebankCoop: true,
    agriComputeBarn: true,
    riverWaterbus: true,
    biosensorLab: true,
  });
  const decCf = computeCashflowBreakdown(decade);
  assert(decCf.items.some(it => it.id === 'solar_hydro_commons' && it.amount === 0.09));
  assert(decCf.items.some(it => it.id === 'timebank_coop' && it.amount === -0.03));
  assert(decCf.items.some(it => it.id === 'agri_compute_barn' && it.amount === 0.07));
  assert(decCf.items.some(it => it.id === 'river_waterbus' && it.amount === -0.04));
  assert(decCf.items.some(it => it.id === 'biosensor_lab' && it.amount === -0.05));
  const decEnv = getMeterFactors(decade, 'energyWater', 8);
  assert(decEnv.some(f => f.label === 'South Ridge research hub' && f.dir === '+'));
  assert(decEnv.some(f => f.label === 'Cedar River charter' && f.dir === '+'));
  assert(decEnv.some(f => f.label === 'Agri-compute barn' && f.dir === '+'));

  const corpDecade = createInitialState();
  Object.assign(corpDecade.flags, {
    evapAgriNode: true,
    waterCreditMarket: true,
  });
  const corpDecCf = computeCashflowBreakdown(corpDecade);
  assert(corpDecCf.items.some(it => it.id === 'evap_agri_node' && it.amount === -0.07));
  assert(corpDecCf.items.some(it => it.id === 'water_credit_market' && it.amount === -0.05));
  const corpDecEnv = getMeterFactors(corpDecade, 'energyWater', 6);
  assert(corpDecEnv.some(f => f.label === 'Evaporative agri-node' && f.dir === '-'));
  assert(corpDecEnv.some(f => f.label === 'Water-credit exchange' && f.dir === '-'));
});
