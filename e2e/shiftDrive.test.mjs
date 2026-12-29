import assert from 'node:assert/strict';
import test from 'node:test';
import { BLOCK, DIR, LIMIT, ShiftRun, distance, makeVan, route, stops } from '../src/shift/drive.js';
import { createRng } from '../src/sim/rng.js';
import { restoreRun } from '../src/shift/save.js';
import { newCareer, chapter, settle, choose } from '../src/shift/story.js';

function emptyRoads({ mode = 'delivery', fleet = 0, seconds = 100, index = 0 } = {}) {
  const events = [];
  const run = new ShiftRun(42, index, { mode, fleet, speed: 1, seconds }, (type, data) => {
    events.push({ type, data });
  });
  run.traffic = [];
  run.cells = [];
  return { run, events };
}

function drive(run, seconds, input) {
  for (let i = 0; i < Math.round(seconds * 60); i++) run.tick(1 / 60, input);
}

test('only a valid drive or dispatch action starts the clock, and expiry freezes the shift', () => {
  const { run } = emptyRoads({ seconds: 2, fleet: 0 });
  run.steer(10);
  assert.equal(run.send(), false);
  drive(run, 3, { boost: true });
  assert.equal(run.started, false);
  assert.equal(run.time, 0);
  assert.equal(run.timer, 2);
  run.steer(0);
  run.tick(10); // A suspended tab cannot cost a whole shift.
  assert.ok(run.timer >= 1.74 && run.timer < 2);
  drive(run, 3);
  assert.equal(run.timer, 0);
  const final = structuredClone(run.van);
  run.steer(2);
  drive(run, 1);
  assert.deepEqual(run.van, final);
});

test('cardinal steering, buffered corners, grace turns and immediate reversals stay on streets', () => {
  for (const [d, [dx, dz]] of DIR.entries()) {
    const { run } = emptyRoads();
    run.van = makeVan(0, 0, d);
    run.steer(d);
    drive(run, 1.8);
    assert.ok(run.van.cx * dx + run.van.cz * dz > 10);
    const next = (d + 1) % 4;
    run.steer(next);
    assert.equal(run.van.pending, next);
    assert.equal(run.van.dir, d);
    drive(run, 4);
    assert.equal(run.van.dir, next);
    assert.equal(run.van.pending, null);
    assert.equal(run.van.cx * dx + run.van.cz * dz, BLOCK);
    const speed = run.van.speed;
    run.steer((next + 2) % 4);
    assert.ok(run.van.speed < speed);
    assert.equal(run.van.dir, (next + 2) % 4);
    run.van = makeVan(3 * dx, 3 * dz, d);
    run.steer(next);
    assert.equal(run.van.dir, next);
    assert.equal(Math.hypot(run.van.cx, run.van.cz), 0);
  }
});

test('the first six metres out of the depot never ask the player to turn back', () => {
  const { run } = emptyRoads();
  run.steer(0);
  for (let i = 0; i < 60; i++) {
    run.tick(1 / 60);
    const guide = route(run.van, run.target);
    assert.equal(guide.first, 0);
    assert.equal(guide.next, null);
  }
});

test('boost increases speed, brake wins over boost, and battery cells only charge once per pass', () => {
  const { run, events } = emptyRoads();
  const regular = emptyRoads().run;
  regular.steer(0);
  drive(regular, 1.1);
  run.steer(0);
  drive(run, 1.1, { boost: true });
  assert.ok(run.van.speed > regular.van.speed);
  assert.ok(run.boost < 100);
  drive(run, 1, { brake: true, boost: true });
  assert.equal(run.van.speed, 0);
  assert.equal(run.boosting, false);
  run.boost = 0;
  run.cells.push({ x: 0, z: 90, wait: 0 });
  drive(run, 2.2);
  assert.equal(events.filter(e => e.type === 'pickup').length, 1);
  assert.ok(run.boost >= 30);
});

test('rear-ending a stopped car breaks a streak, while a boosted pass preserves it', () => {
  for (const boost of [false, true]) {
    const { run, events } = emptyRoads();
    const parked = makeVan(0, 96, 0);
    parked.target = stops[1];
    run.traffic.push(parked);
    run.combo = 3;
    run.steer(0);
    drive(run, 2.2, { boost });
    assert.equal(run.stats.crashes, boost ? 0 : 1);
    assert.equal(run.combo, boost ? 3 : 0);
    assert.ok(events.find(e => e.type === (boost ? 'near' : 'crash')));
  }
});

test('clean hand deliveries build a paid chain and a late arrival resets the streak', () => {
  const { run, events } = emptyRoads();
  run.steer(0);
  drive(run, 4.5);
  assert.equal(run.target, stops[2]);
  assert.equal(run.stats.manual, 1);
  run.steer(1);
  drive(run, 3.8);
  run.steer(0);
  drive(run, 4.2);
  const drops = events.filter(e => e.type === 'drop').map(e => e.data);
  assert.deepEqual(drops.map(e => e.t), [stops[1], stops[2]]);
  assert.ok(drops[1].pay > drops[0].pay);
  assert.equal(run.stats.pay, drops[0].pay + drops[1].pay);
  assert.equal(run.stats.combo, 2);
  drive(run, run.deadline - run.time + 1, { brake: true });
  followGuide(run, 3);
  assert.equal(run.stats.missed, 1);
  assert.equal(run.combo, 0);
  assert.equal(run.stats.combo, 2);
});

test('winning a rush pays more than arriving after the rival van', () => {
  function race(wait) {
    const { run, events } = emptyRoads({ mode: 'rush' });
    run.steer(0);
    drive(run, wait, { brake: true });
    drive(run, 3.4, { boost: true });
    return events.find(e => e.type === 'drop').data;
  }
  const win = race(0);
  const loss = race(8);
  assert.equal(win.beat, true);
  assert.equal(loss.beat, false);
  assert.ok(win.pay > loss.pay);
});

test('three autonomous vans take distinct orders, respect cooldown and return without player movement', () => {
  const { run, events } = emptyRoads({ index: 4, fleet: 3 });
  const orders = [];
  for (let i = 0; i < 3; i++) {
    orders.push(run.target);
    assert.equal(run.send(), true);
  }
  assert.equal(new Set([...orders, run.target]).size, 4);
  assert.equal(run.send(), false);
  drive(run, 1);
  assert.ok(run.fleet.every(f => f.van && (f.van.cz !== LIMIT || f.van.cx !== 0)));
  drive(run, 27);
  assert.equal(run.stats.manual, 0);
  assert.equal(run.stats.auto, 3);
  assert.equal(run.stats.delivered, 3);
  assert.equal(run.van.cz, LIMIT);
  assert.equal(run.ready, 0);
  assert.deepEqual(new Set(run.lit), new Set(orders.map(t => t.id)));
  drive(run, 23);
  assert.equal(run.ready, 3);
  assert.equal(events.filter(e => e.type === 'ready').length, 3);
  assert.equal(run.send(), true);
});

test('the clinic needs a human on the first blackout route, then reserve dispatch resumes', () => {
  const { run } = emptyRoads({ index: 3, mode: 'blackout', fleet: 1 });
  assert.equal(run.target, stops[2]);
  assert.equal(run.send(), false);
  assert.equal(run.started, false);
  followGuide(run, 1);
  assert.deepEqual(run.lit, [stops[2].id]);
  assert.equal(run.send(), true);
});

function followGuide(run, count) {
  // Give the player only the same turn that the route indicator would show.
  while (run.stats.manual < count && run.timer > 0) {
    const guide = route(run.van, run.target);
    assert.ok(DIR[guide.first], `no direction with ${guide.metres} m left to ${run.target.name}`);
    if (!run.van.go || run.van.dir !== guide.first) run.steer(guide.first);
    run.tick(0.2, { boost: run.boost > 25 });
  }
  assert.ok(run.stats.manual >= count, 'guide did not reach the requested number of stops');
}

test('all depot-to-stop guides are connected, cardinal and shortest in every initial orientation', () => {
  for (const start of stops) for (const target of stops) for (let d = 0; d < DIR.length; d++) {
    const guide = route(makeVan(start.x, start.z, d), target);
    let metres = 0;
    for (let i = 1; i < guide.list.length; i++) {
      const a = guide.list[i - 1], b = guide.list[i];
      assert.ok(a.x === b.x || a.z === b.z);
      assert.ok(Math.abs(b.x) <= LIMIT && Math.abs(b.z) <= LIMIT);
      metres += distance(a, b);
    }
    assert.equal(distance(guide.list.at(-1), target), 0);
    assert.equal(metres, distance(start, target));
  }
});

test('seeded routes stay playable with traffic, from the depot to the festival', () => {
  const rng = createRng(20261222);
  for (let i = 0; i < 35; i++) {
    const index = i % 7;
    const mode = ['delivery', 'rush', 'delivery', 'blackout', 'rush', 'delivery', 'festival'][index];
    const run = new ShiftRun(Math.floor(rng() * 2 ** 32), index, { mode, fleet: 0, speed: 1, seconds: 105 });
    if (mode === 'festival') assert.equal(run.target, stops[6]);
    followGuide(run, 4);
    for (const v of [...run.traffic, run.van]) {
      assert.ok(Math.abs(v.cx) <= LIMIT && Math.abs(v.cz) <= LIMIT);
      assert.ok(v.cx % BLOCK === 0 || v.cz % BLOCK === 0);
    }
  }
});

test('one personal request comes after a hand delivery, never after dispatch or twice', () => {
  const { run, events } = emptyRoads({ fleet: 1 });
  assert.equal(run.acceptFavor(), false);
  run.send();
  drive(run, 15);
  assert.equal(run.stats.auto, 1);
  assert.equal(run.favor, null);
  followGuide(run, 1);
  assert.equal(run.favor, null);
  drive(run, 5.1, { brake: true });
  assert.equal(run.favor.status, 'offered');
  assert.ok(run.favor.until - run.time > 14);
  drive(run, 15, { brake: true });
  assert.equal(run.acceptFavor(), false);
  assert.equal(run.favor.status, 'expired');
  followGuide(run, 2);
  drive(run, 6);
  assert.equal(run.favor.status, 'expired');
  assert.equal(events.some(e => e.type === 'favor'), false);
  assert.equal(run.stats.favor, null);
});

test('a rush favor survives a mid-route save with the original rival, timer and order frozen', () => {
  const career = newCareer(485);
  settle(career, { manual: 4 });
  choose(career, 'equity');
  const run = new ShiftRun(career.seed, career.index, chapter(career));
  run.traffic = [];
  followGuide(run, 1);
  drive(run, 5.2, { brake: true });
  const target = run.target, rival = structuredClone(run.rival);
  const left = run.deadline - run.time;
  const paid = run.stats.pay;
  assert.ok(run.acceptFavor());
  assert.equal(run.acceptFavor(), false);
  assert.notEqual(run.target.id, target.id);
  assert.equal(run.rival, null);
  assert.equal(run.ready, 0);
  assert.equal(run.send(), false);
  assert.ok(run.limit >= 20 && run.limit <= 25);
  run.steer(route(run.van, run.target).first);
  drive(run, 1);
  const events = [];
  const saved = restoreRun(career, (type, data) => { if (type === 'favor') events.push(data); },
    JSON.parse(JSON.stringify(run)));
  for (let i = 0; i < 1600 && saved.favor.status === 'active'; i++) {
    const d = route(saved.van, saved.target).first;
    if (d !== saved.van.dir || !saved.van.go) saved.steer(d);
    saved.tick(1 / 60);
  }
  assert.deepEqual(events, [{who: 'Jaylen', success: true}]);
  assert.equal(saved.stats.favor, 'done');
  assert.equal(saved.target, target);
  assert.deepEqual(saved.rival, rival);
  assert.ok(Math.abs(saved.deadline - saved.time - left) < 1e-6);
  assert.equal(saved.stats.delivered, 1);
  assert.equal(saved.stats.pay, paid);
  assert.equal(saved.ready, 2);
  const normal = settle(structuredClone(career), { ...saved.stats, favor: null });
  const helped = settle(career, saved.stats);
  assert.equal(helped.delta, normal.delta);
  assert.equal(helped.trustDelta - normal.trustDelta, 8);
  assert.match(helped.favorLine, /Jaylen/);
});

test('a missed detour costs trust once without a second penalty for a late paid stop', () => {
  const { run, events } = emptyRoads();
  followGuide(run, 1);
  drive(run, 5.1, { brake: true });
  const old = run.target;
  assert.ok(run.acceptFavor());
  drive(run, 26, { brake: true });
  assert.equal(run.target, old);
  assert.equal(run.stats.favor, 'missed');
  assert.equal(run.stats.missed, 0);
  assert.equal(run.stats.delivered, 1);
  assert.deepEqual(events.filter(e => e.type === 'favor').map(e => e.data), [{who:'Mei',success:false}]);
  const normal = settle(newCareer(), { ...run.stats, favor: null });
  const failed = settle(newCareer(), run.stats);
  assert.equal(failed.delta, normal.delta);
  assert.equal(failed.trustDelta - normal.trustDelta, -3);
  assert.match(failed.favorLine, /Mei/);
});
