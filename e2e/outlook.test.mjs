import assert from 'node:assert/strict';
import test from 'node:test';
import { GameEngine } from '../src/sim/engine.js';
import { computeCashflowBreakdown } from '../src/sim/metrics.js';
import { activeEvent, describeEvent, eventEffects } from '../src/sim/outlook.js';
import { BORROWING_LIMIT, makeMeterPoint } from '../src/sim/state.js';

const kinds = ['breakthrough', 'compute', 'recession', 'migration', 'drought', 'policy'];

function play(seed = 202603) {
  const game = new GameEngine();
  game.save = () => {};
  game.newGame(seed);
  return game;
}

function nextWarning(game) {
  const s = game.state;
  for (let i = 0; !s.outlook.event && i < 60; i++) game.advanceOneMonth();
  const event = s.outlook.event;
  assert.ok(event && s.month < event.start, 'players get advance warning');
  assert.equal(activeEvent(s), null);
  return event;
}

function checkFeedback(s) {
  const budget = computeCashflowBreakdown(s);
  assert.equal(s.monthlyNet, budget.net);
  assert.equal(budget.external, eventEffects(s).treasury || 0);
  assert.deepEqual(s.meterHistory.at(-1), makeMeterPoint(s));
}

function timeline(seed) {
  const game = play(seed);
  const s = game.state;
  const sequence = [];
  for (let i = 0; i < 12; i++) {
    const { id, kind, severity, start, end, response } = nextWarning(game);
    assert.notEqual(kind, sequence.at(-1)?.kind);
    assert.ok([1, 2, 3].includes(severity));
    assert.ok(Number.isInteger(start) && Number.isInteger(end) && end > start && end - s.month < 60);
    assert.equal(response, null);
    sequence.push({ kind, severity, start, end });
    const info = describeEvent(s);
    assert.ok(info.title && info.options.length);
    while (s.month < end) {
      assert.equal(s.outlook.event.id, id);
      assert.equal(activeEvent(s)?.id ?? null, s.month < start ? null : id);
      assert.deepEqual(eventEffects(s), s.month < start ? {} : describeEvent(s).effects);
      game.advanceOneMonth();
      checkFeedback(s);
    }
    assert.equal(activeEvent(s), null);
    assert.deepEqual(eventEffects(s), {});
    assert.equal(s.outlook.history.filter(e => e.id === id).length, 1);
    const report = s.impactLog.find(e => e.m === end && e.source === 'external' && e.label === info.title);
    assert.deepEqual(report?.deltas, s.outlook.history[0].totals);
    assert.equal(game.respondToEvent(id, info.options[0].id), false);
  }
  return sequence;
}

test('world seed reproduces warnings, active months and history across all six forces', () => {
  const events = timeline(202603);
  for (const cycle of [events.slice(0, 6), events.slice(6)]) {
    assert.deepEqual(new Set(cycle.map(e => e.kind)), new Set(kinds));
  }
  assert.deepEqual(timeline(202603), events);
  assert.notDeepEqual(timeline(202604), events);
});

test('investments and each response change the local effects of all six forces', () => {
  const investments = {
    breakthrough: 'makersGuild', compute: 'coopComputeMature', recession: 'dividendActive',
    migration: 'landTrust', drought: 'wetlandsRestored', policy: 'solarCoop',
  };
  const game = play();
  const s = game.state;
  for (let i = 0; i < kinds.length; i++) {
    const { id, kind, start, end } = nextWarning(game);
    game.fastForward(start - s.month);
    const before = { ...s, flags: {} };
    const after = { ...s, flags: { [investments[kind]]: true } };
    assert.notEqual(describeEvent(before).why, describeEvent(after).why, kind);
    assert.notDeepEqual(eventEffects(before), eventEffects(after), kind);
    for (const option of describeEvent(s).options) {
      const fork = play();
      fork.state = { ...structuredClone(s), treasury: 12 };
      assert.ok(fork.respondToEvent(id, option.id), option.id);
      assert.equal(fork.state.treasury, 12 - option.cost);
      assert.deepEqual(eventEffects(fork.state), option.effects);
      assert.notDeepEqual(eventEffects(fork.state), eventEffects(s), option.id);
      checkFeedback(fork.state);
    }
    game.fastForward(end - s.month);
  }
});

test('one response costs exactly the quoted price, respects borrowing limits and leaves pins alone', () => {
  const game = play();
  const s = game.state;
  const { id } = nextWarning(game);
  const options = describeEvent(s).options;
  const paid = options.find(o => o.cost > 0);
  assert.ok(paid);
  if (!s.pins.length) game.spawnCardPin('keystone_arrival');
  const pins = structuredClone(s.pins);
  s.treasury = BORROWING_LIMIT + paid.cost - 0.01;
  assert.equal(game.respondToEvent(id, paid.id), false);
  assert.equal(s.treasury, BORROWING_LIMIT + paid.cost - 0.01);
  s.treasury = BORROWING_LIMIT + paid.cost;
  assert.equal(game.respondToEvent('wrong-event', paid.id), false);
  assert.equal(game.respondToEvent(id, 'wrong-option'), false);
  assert.equal(game.respondToEvent(id, paid.id), true);
  assert.equal(s.outlook.event.response, paid.id);
  assert.equal(s.treasury, BORROWING_LIMIT);
  assert.deepEqual(s.impactLog.at(-1).deltas, { treasury: -paid.cost });
  checkFeedback(s);
  // The response stays locked even when the town could afford another one.
  s.treasury = 12;
  for (const option of options) assert.equal(game.respondToEvent(id, option.id), false);
  assert.equal(s.treasury, 12);
  assert.deepEqual(s.pins, pins);
  assert.equal(s.decisionsMade, 0);
});

test('acting on a warning changes the town beyond the cost of the response', () => {
  const baseline = play();
  const prepared = play();
  const { id, end } = nextWarning(prepared);
  nextWarning(baseline);
  const [option] = describeEvent(prepared.state).options;
  assert.equal(prepared.respondToEvent(id, option.id), true);
  baseline.state.treasury = prepared.state.treasury;
  const outcomes = ({ forces, population, treasury }) => ({ forces, population, treasury });
  for (const game of [baseline, prepared]) game.fastForward(end - game.state.month);
  assert.notDeepEqual(outcomes(prepared.state), outcomes(baseline.state));
  assert.equal(prepared.state.outlook.history.find(e => e.id === id).response, option.id);
});

test('Continue keeps an active response and gives a legacy v7 town time to prepare', t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const data = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  const game = new GameEngine();
  game.newGame(24680);
  const s = game.state;
  const { id, start, end } = nextWarning(game);
  const option = describeEvent(s).options.find(o => o.cost > 0);
  game.fastForward(start - s.month);
  assert.equal(game.respondToEvent(id, option.id), true);
  const resumed = new GameEngine();
  assert.ok(resumed.loadSavedGame());
  assert.deepEqual(resumed.state.outlook, s.outlook);
  assert.equal(resumed.state.treasury, s.treasury);
  assert.equal(resumed.respondToEvent(id, option.id), false);
  game.fastForward(end - s.month);
  resumed.fastForward(end - resumed.state.month);
  assert.deepEqual(nextWarning(resumed), nextWarning(game));
  assert.deepEqual(resumed.state.forces, s.forces);
  assert.equal(resumed.state.treasury, s.treasury);

  delete s.outlook;
  game.save();
  const legacy = new GameEngine();
  assert.ok(legacy.loadSavedGame());
  assert.equal(legacy.state.version, 7);
  assert.equal(legacy.state.month, s.month);
  assert.equal(legacy.state.treasury, s.treasury);
  assert.deepEqual(legacy.state.outlook.history, []);
  nextWarning(legacy);
});

test('late drought responses compare only the months that remain and reach the farm history', () => {
  const game = play(202638);
  const s = game.state;
  const event = nextWarning(game);
  assert.equal(event.kind, 'drought');
  game.fastForward(event.start - s.month);
  const farm = s.residents.find(r => r.id === 'tessa');
  assert.equal(farm.history.at(-1).source, 'external');
  const elapsed = { ...event.totals };
  assert(game.respondToEvent(event.id, 'reuse'));
  assert.deepEqual(event.baseline, elapsed);
  assert.match(farm.history.at(-1).text, /reclaimed water/);
  assert.equal(farm.history.at(-1).text, event.storyNote);
  game.fastForward(event.end - s.month);
  const report = s.outlook.history[0];
  assert(report.totals.energyWater > report.baseline.energyWater);
  assert.equal(report.totals.treasury, report.baseline.treasury);
  assert.equal(report.totals.treasury, +(elapsed.treasury * (event.end - event.start)).toFixed(2));
  assert.equal(s.impactLog.filter(item => item.source === 'external').length, 2);

  const last = nextWarning(game);
  game.fastForward(last.end - 1 - s.month);
  assert.equal(describeEvent(s).remaining, 0);
  const funds = s.treasury;
  assert.equal(game.respondToEvent(last.id, describeEvent(s).options[0].id), false);
  assert.equal(s.treasury, funds);
});

test('compute buyers benefit, server owners take a hit, and new water protection works mid-event', () => {
  const game = play(202613);
  const s = game.state;
  const event = nextWarning(game);
  assert.equal(event.kind, 'compute');
  game.fastForward(event.start - s.month);
  s.flags = { dcApproved: true };
  const rent = eventEffects(s);
  assert(rent.treasury > 0 && rent.wealthSpread > 0);
  Object.assign(s.flags, { bigEquity: true, equityRevenueActive: true });
  assert(eventEffects(s).treasury < 0);
  const cash = computeCashflowBreakdown(s);
  const noEvent = computeCashflowBreakdown({ ...s, outlook: null });
  assert.equal(+(cash.net - noEvent.net).toFixed(2), eventEffects(s).treasury);

  const dry = play(202638);
  const warning = nextWarning(dry);
  dry.fastForward(warning.start - dry.state.month);
  dry.state.flags = { dcRiverCooling: true };
  const exposed = eventEffects(dry.state);
  dry.state.flags.farmWaterProtected = true;
  assert(eventEffects(dry.state).energyWater > exposed.energyWater);
  assert(eventEffects(dry.state).wealthSpread > exposed.wealthSpread);
});

test('two national policies, capped archive and a common timeline across opposing responses', () => {
  const acting = play();
  const waiting = play();
  const policies = [];
  for (let n = 0; n < 12; n++) {
    const event = nextWarning(acting);
    assert.deepEqual(event, nextWarning(waiting));
    const report = describeEvent(acting.state);
    if (event.kind === 'policy') policies.push(report.title);
    const option = report.options.find(o => o.cost === 0);
    assert(acting.respondToEvent(event.id, option.id));
    for (const game of [acting, waiting]) game.fastForward(event.end - game.state.month);
  }
  assert.equal(new Set(policies).size, 2);
  assert.equal(acting.state.outlook.history.length, 8);
  assert.notDeepEqual(acting.state.forces, waiting.state.forces);
});
