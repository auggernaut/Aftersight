import assert from 'node:assert/strict';
import test from 'node:test';
import { route, stops } from '../src/shift/drive.js';
import { SAVE_KEY, readSave, restoreRun, rewind, saveGame } from '../src/shift/save.js';
import { chapter, choose, ending, newCareer, settle } from '../src/shift/story.js';

function storage(t) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const values = new Map([['aftersight_v2_save', 'untouched']]);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
  } });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
    assert.equal(values.get('aftersight_v2_save'), 'untouched');
    assert.ok(values.has(SAVE_KEY));
  });
}

function drive(run) {
  const d = route(run.van, run.target).first;
  if (!run.van.go || d !== run.van.dir) run.steer(d);
  run.tick(.2, { boost: run.boost > 25 });
}

test('Continue during a favor preserves the rival, dispatched van and every later draw', t => {
  storage(t);
  const career = newCareer(485);
  settle(career, { manual: 4, pay: 540 });
  assert.ok(choose(career, 'equity'));
  const liveEvents = [], resumedEvents = [];
  const live = restoreRun(career, (...args) => liveEvents.push(args));
  for (let i = 0; i < 200 && !live.favor; i++) drive(live);
  assert.equal(live.favor?.status, 'offered');
  assert.ok(live.send());
  assert.ok(live.acceptFavor());
  drive(live);
  assert.ok(live.favor.paused.rival);
  assert.ok(live.fleet[0].van);
  assert.ok(saveGame(career, 'drive', live, null));
  const { phase, trip, career: copy } = readSave();
  assert.equal(phase, 'pause');
  assert.equal(trip.favor.status, 'active');
  const resumed = restoreRun(copy, (...args) => resumedEvents.push(args), trip);
  assert.equal(resumed.target, stops[live.target.id]);
  assert.equal(resumed.fleet[0].target, stops[live.fleet[0].target.id]);
  assert.notEqual(resumed.fleet[0].van, live.fleet[0].van);
  const checkpoint = live.draws;
  liveEvents.length = 0;
  for (let frame = 0; frame < 700 && live.timer > 0; frame++) {
    if (frame % 25 === 0) assert.equal(resumed.send(), live.send());
    drive(live);
    drive(resumed);
    assert.equal(resumed.draws, live.draws);
    assert.equal(resumed.target, live.target);
  }
  assert.equal(live.timer, 0);
  assert.ok(live.draws > checkpoint);
  assert.equal(live.stats.favor, 'done');
  assert.ok(live.stats.auto > 0);
  assert.deepEqual(resumedEvents, liveEvents);
  assert.deepEqual(resumed.visits, live.visits);
  assert.deepEqual(resumed.traffic, live.traffic);
  assert.deepEqual(resumed.stats, live.stats);
  assert.deepEqual(settle(copy, resumed.stats), settle(career, live.stats));
  assert.equal(resumed.rng(), live.rng());
});

test('replaying the severance decision keeps the first payslip and never rewrites the previous future', t => {
  storage(t);
  const first = newCareer(217031);
  assert.equal(rewind(first), null);
  settle(first, { manual: 4, pay: 600, combo: 3, crashes: 1, favor: 'done', favorLine: 'Mei called back.' });
  const checkpoint = structuredClone(first);
  function finish(s, ids) {
    for (const id of ids) {
      assert.ok(choose(s, id));
      settle(s, { manual: 8, auto: chapter(s).fleet, pay: 1600, combo: 4 });
    }
    assert.ok(ending(s));
  }
  finish(first, ['indie', 'motor', 'lease', 'sale', 'studio', 'sponsor']);
  const original = structuredClone(first);
  const replay = rewind(first);
  assert.deepEqual(replay, checkpoint);
  assert.notEqual(replay.world, first.world);
  assert.notEqual(replay.results[0], first.results[0]);
  assert.notEqual(replay.results[0].mission, first.results[0].mission);
  assert.notEqual(replay.results[0].breakdown, first.results[0].breakdown);
  assert.ok(saveGame(replay, 'choose', null, first));
  const { career, previous } = readSave();
  assert.deepEqual(career, checkpoint);
  assert.deepEqual(settle(career, {}), checkpoint.results[0]);
  finish(career, ['coop', 'apprentice', 'relay', 'cottage', 'workshop', 'free']);
  assert.deepEqual(previous, original);
  assert.deepEqual(career.world, original.world);
  for (const i of [2, 4, 5]) {
    assert.equal(career.results[i].mission.headline, original.results[i].mission.headline);
  }
  assert.notEqual(ending(career).title, ending(previous).title);
  assert.ok(saveGame(career, 'end', null, previous));
  const again = readSave();
  assert.equal(again.trip, null);
  assert.deepEqual(again.previous, original);
  assert.deepEqual(again.career, career);
  assert.deepEqual(rewind(again.career), checkpoint);
});
