import assert from 'node:assert/strict';
import test from 'node:test';
import { GameEngine } from '../src/sim/engine.js';
import { describeEvent } from '../src/sim/outlook.js';
import { createInitialState, recordMeterSnapshot } from '../src/sim/state.js';
import {
  captureDecision, createTimelines, deleteTimeline, describeTimelines,
  forkTimeline, rememberDecision, renameTimeline, switchTimeline,
} from '../src/sim/timelines.js';

const cloneSave = value => JSON.parse(JSON.stringify(value));

function campaign(seed = 202603) {
  const game = new GameEngine();
  game.save = () => {};
  game.newGame(seed);
  return game;
}

function record(t, state, label) {
  return rememberDecision(t, captureDecision(state, {
    kind: 'civic', target: 'utility', title: 'Public power', label,
  }));
}

test('a campaign can restore any kind of decision and switch back to an untouched original', () => {
  const game = campaign();
  const before = {};
  before.civic = cloneSave(game.state);
  assert(!game.takeAction('missing'));
  assert(game.takeAction('invest'));
  assert(!game.takeAction('invest'));
  before.promise = cloneSave(game.state);
  assert(game.makePromise('jobs'));
  assert(!game.makePromise('jobs'));
  game.advanceOneMonth();
  before.pin = cloneSave(game.state);
  const pin = game.state.pins[0].id;
  assert(!game.chooseOption('missing', pin));
  assert(game.chooseOption('accept_as_is', pin));
  game.fastForward(2);
  before.outlook = cloneSave(game.state);
  const report = describeEvent(game.state);
  assert(game.respondToEvent(report.id, report.options[0].id));
  assert(!game.respondToEvent(report.id, report.options[1].id));
  const original = cloneSave(game.state);
  const { activeId, decisions } = game.timelineReport();
  assert.deepEqual(decisions.map(p => p.kind), ['outlook', 'pin', 'promise', 'civic']);
  for (const point of decisions) {
    const fork = game.forkTimeline(point.id);
    assert.deepEqual(fork.decision, point);
    assert.deepEqual(cloneSave(game.state), before[point.kind]);
    const alternateId = game.timelineReport().activeId;
    if (point.kind === 'pin') {
      assert(game.chooseOption('reject', point.target));
      game.fastForward(2);
      assert.equal(game.state.outlook.event.kind, original.outlook.event.kind);
      assert.equal(game.state.flags.keystoneLeft, true);
      const diff = game.timelineReport().branches.find(b => b.id === activeId).comparison;
      assert.equal(diff.month, original.month);
      assert.notEqual(diff.current.treasury, diff.other.treasury);
      assert.equal(diff.current.support, game.state.perception.support);
    }
    assert(game.switchTimeline(activeId));
    assert.deepEqual(cloneSave(game.state), original);
    assert(game.manageTimeline(alternateId, null));
  }
});

test('Continue preserves two independently playable paths, including the choice to let a pin expire', t => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const data = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) },
  });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  });
  const game = new GameEngine();
  game.newGame(202638);
  game.advanceOneMonth();
  const pin = game.state.pins[0];
  game.fastForward(pin.expiresMonth - game.state.month);
  const original = cloneSave(game.state);
  const { activeId: parent, decisions } = game.timelineReport();
  const expired = decisions.find(p => p.target === pin.id);
  assert.equal(expired.month, pin.expiresMonth - 1);
  assert(game.forkTimeline(expired.id));
  const child = game.timelineReport().activeId;
  assert(game.manageTimeline(child, 'Negotiate'));
  assert(game.chooseOption('demand_terms', pin.id));
  const continued = new GameEngine();
  assert(continued.loadSavedGame());
  assert.equal(continued.timelineReport().activeId, child);
  assert.equal(continued.timelineReport().branches.find(b => b.active).name, 'Negotiate');
  assert(!('timelines' in continued.state));
  assert.deepEqual(continued.timelineReport(), game.timelineReport());
  game.fastForward(8);
  continued.fastForward(8);
  assert.deepEqual(cloneSave(continued.state), cloneSave(game.state));
  assert(continued.switchTimeline(parent));
  assert.deepEqual(cloneSave(continued.state), original);
  continued.newGame();
  assert.equal(continued.timelineReport().branches.length, 1);
  assert.equal(continued.timelineReport().decisions.length, 0);
});

test('Keystone stays available for a replay after twenty years, even after an earlier investment', () => {
  const game = campaign();
  assert(game.takeAction('invest'));
  game.advanceOneMonth();
  const opening = game.state.pins[0];
  const before = cloneSave(game.state);
  assert(game.chooseOption('accept_as_is', opening.id));
  game.fastForward(239);
  const { decisions } = game.timelineReport();
  assert.equal(decisions.length, 7);
  assert.equal(decisions.at(-1).target, opening.id);
  assert(game.forkTimeline(decisions.at(-1).id));
  assert.deepEqual(cloneSave(game.state), before);
  assert(game.chooseOption('reject', opening.id));
});

test('fork restores the precise state before the decision and keeps both paths independent', () => {
  const s = createInitialState(0);
  const t = createTimelines(s);
  s.tileMeta['6,2'] = { phase: 'constructing', buildMonthsLeft: 2 };
  s.tileMeta['6,3'] = { phase: 'done' };
  s.outlook.event = { id: 'world-1', kind: 'drought', start: 6, end: 11, response: null };
  s.month = 4;
  s.delayed.push({ triggerMonth: 5, effects: { treasury: 0.5 } });
  recordMeterSnapshot(s);
  const before = cloneSave(s);
  const choice = captureDecision(s, {
    kind: 'outlook', target: 'world-1', title: 'The Cedar runs low', label: 'Rent recyclers',
  });
  s.outlook.event.response = 'reuse';
  s.treasury -= 1.7;
  s.tileMeta['6,2'].buildMonthsLeft--;
  s.delayed[0].effects.treasury = -0.5;
  recordMeterSnapshot(s);
  assert(rememberDecision(t, choice));
  const { activeId: first, decisions: [point] } = describeTimelines(t, s);
  assert.equal(point.snapshot, undefined);
  assert.equal(point.month, 4);
  const original = cloneSave(s);
  const fork = forkTimeline(t, s, point.id);
  assert.deepEqual(fork.state, before);
  assert.deepEqual(fork.decision, point);
  assert.equal(forkTimeline(t, fork.state, point.id), null, 'a decision belongs to its source path');
  fork.state.outlook.event.response = 'ration';
  const alternate = t.activeId;
  s.outlook.event.response = 'stale';
  const returned = switchTimeline(t, fork.state, first);
  assert.deepEqual(returned.state, original);
  assert.equal(switchTimeline(t, returned.state, alternate).state.outlook.event.response, 'ration');
});

test('comparison uses at most sixty overlapping months, never two different dates', () => {
  const s = createInitialState();
  const t = createTimelines(s);
  for (let m = 1; m <= 90; m++) {
    s.month = m;
    s.treasury = m / 10;
    recordMeterSnapshot(s);
  }
  const { state: other } = forkTimeline(t, s);
  other.treasury = 35;
  recordMeterSnapshot(other);
  other.month = 105;
  other.treasury = 3;
  recordMeterSnapshot(other);
  const compare = () => describeTimelines(t, other).branches[0].comparison;
  const result = compare();
  assert.equal(result.month, 90);
  assert.equal(result.series.length, 60);
  assert.equal(result.series[0].month, 31);
  assert.equal(result.current.treasury, 35);
  assert.equal(result.other.treasury, 9);
  result.current.treasury = 100;
  assert.equal(compare().current.treasury, 35);
  other.meterHistory = [other.meterHistory.at(-1)];
  assert.equal(compare(), null);
});

test('path limit, names, copies and explicit deletion keep all other towns intact', () => {
  let s = createInitialState();
  const t = createTimelines(s);
  assert(!renameTimeline(t, t.activeId, ' '));
  assert(!renameTimeline(t, t.activeId, 'A'.repeat(33)));
  assert(renameTimeline(t, t.activeId, '  Path   2  '));
  while (describeTimelines(t, s).canFork) {
    s = forkTimeline(t, s).state;
    s.treasury++;
  }
  const { branches, activeId } = describeTimelines(t, s);
  assert.equal(branches.length, 4);
  assert.equal(branches[0].name, 'Path 2');
  assert.equal(new Set(branches.map(b => b.name)).size, 4);
  const before = cloneSave(t);
  assert.equal(forkTimeline(t, s), null);
  assert.equal(switchTimeline(t, s, 'missing'), null);
  assert.equal(switchTimeline(t, s, activeId), null);
  assert(!deleteTimeline(t, activeId));
  assert(!renameTimeline(t, activeId, 'path 2'));
  assert.deepEqual(t, before);
  assert(deleteTimeline(t, branches[1].id));
  assert.equal(switchTimeline(t, s, branches[1].id), null);
  assert.equal(switchTimeline(t, s, branches[0].id).state.treasury, 12);
});

test('a malformed rewind or cross-seed path cannot replace a valid saved town', () => {
  const s = createInitialState();
  const t = createTimelines(s);
  record(t, s, 'First');
  record(t, s, 'Second');
  const fork = forkTimeline(t, s);
  const { state } = forkTimeline(t, fork.state);
  t.branches[0].decisions[0].snapshot = '{';
  t.branches[1].state.seed++;
  const resumed = createTimelines(state, cloneSave(t));
  const report = describeTimelines(resumed, state);
  assert(report.warning);
  assert.equal(report.branches.length, 2);
  assert.equal(switchTimeline(resumed, state, t.branches[1].id), null);
  const loaded = switchTimeline(resumed, state, t.branches[0].id);
  const points = describeTimelines(resumed, loaded.state).decisions;
  assert.deepEqual(points.map(p => p.label), ['First']);
  assert.deepEqual(forkTimeline(resumed, loaded.state, points[0].id).state, s);
  assert.equal(createTimelines(createInitialState(45), t).branches.length, 1);
});

test('the rewind budget trims old decision points without losing any living town', () => {
  let state = createInitialState();
  const t = createTimelines(state);
  state.history.push({ label: 'x'.repeat(85_000) });
  for (let path = 0; path < 4; path++) {
    if (path) state = forkTimeline(t, state).state;
    state.treasury = path;
    for (let index = 0; index < 12; index++) record(t, state, 'Action ' + index);
    const points = describeTimelines(t, state).decisions;
    assert(points.length <= 7);
    assert.equal(points[0].label, 'Action 11');
    assert.equal(points.at(-1).label, 'Action 0');
  }
  assert(describeTimelines(t, state).warning);
  const saved = JSON.stringify({ ...state, timelines: t });
  assert(saved.length < 2_100_000);
  const { timelines, ...active } = JSON.parse(saved);
  const restored = createTimelines(active, timelines);
  assert.equal(restored.branches.length, 4);
  for (const [index, branch] of restored.branches.entries()) {
    state = switchTimeline(restored, state, branch.id).state;
    assert.equal(state.treasury, index);
    assert(!('timelines' in state));
  }
});
