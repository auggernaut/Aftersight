import assert from 'node:assert/strict';
import test from 'node:test';
import { chapter, choices, choose, ending, newCareer, settle } from '../src/shift/story.js';

const saveCopy = s => JSON.parse(JSON.stringify(s));
const good = { delivered: 10, manual: 10, auto: 0, pay: 1200, combo: 3, missed: 0, crashes: 0 };

function advance(s, ...ids) {
  for (const id of ids) {
    settle(s, good);
    assert.ok(choose(s, id), id + ' at ' + s.index);
  }
  return s;
}

test('one payslip per shift and exactly one offer, even after a reload', () => {
  const s = newCareer();
  assert.deepEqual(choices(s), []);
  assert.equal(ending(s), null);
  assert.equal(choose(s, 'coop'), false);
  const before = s.cash;
  const result = settle(s, good);
  assert.equal(s.cash, before + result.pay + result.bonus + result.overhead);
  const copy = saveCopy(s);
  assert.deepEqual(settle(copy, {}), result);
  assert.deepEqual(copy, s);
  assert.equal(choose(copy, 'missing'), false);
  assert.deepEqual(copy, s);
  assert.equal(choose(copy, 'indie'), true);
  assert.equal(choose(copy, 'indie'), false);
  assert.equal(copy.cash, s.cash + 1800);
  assert.equal(s.index, 0);
});

test('rewinding the first job preserves outside shocks and changes the trucks and the pay', () => {
  const start = newCareer(91872);
  settle(start, good);
  const paths = choices(start).map(o => o.id);
  assert.deepEqual(paths, ['indie', 'equity', 'coop', 'community']);
  const runs = paths.map(path => {
    const s = saveCopy(start);
    assert(choose(s, path));
    const initial = chapter(s);
    const shift = settle(s, good);
    assert.deepEqual(chapter(saveCopy(s)), initial);
    choose(s, 'motor');
    return { initial, shift, forecast: chapter(s).headline, fleet: chapter(s).fleet };
  });
  assert.deepEqual(runs.map(r => r.initial.fleet), [0, 2, 1, 1]);
  assert.deepEqual(runs.map(r => r.fleet), [0, 2, 2, 1]);
  // A personal detour now makes the difference for the clinic's second van.
  const helped = saveCopy(start);
  assert.ok(choose(helped, 'community'));
  settle(helped, { ...good, favor: 'done' });
  assert.ok(choose(helped, 'motor'));
  assert.ok(helped.trust >= 65);
  assert.equal(chapter(helped).fleet, 2);
  assert.equal(new Set(runs.map(r => r.forecast)).size, 1);
  assert.equal(new Set(runs.map(r => r.shift.delta)).size, 4);
  assert.deepEqual(start.decisions, []);
});

test('compute shocks can reverse the advantage of company shares over a fixed contract', () => {
  const margins = [];
  for (let seed = 1; seed < 24; seed++) {
    const pay = path => settle(advance(newCareer(seed), path, 'motor'), good).delta;
    margins.push(pay('equity') - pay('community'));
  }
  assert.ok(Math.min(...margins) < 0);
  assert.ok(Math.max(...margins) > 0);
});

test('blackout preparations and a personal handoff change the night shift', () => {
  const s = advance(newCareer(), 'equity', 'apprentice');
  settle(s, good);
  for (const [id, fleet] of [['battery', 2], ['relay', 1], ['lease', 0]]) {
    const branch = saveCopy(s);
    assert(choose(branch, id));
    const mission = chapter(branch);
    assert.equal(mission.fleet, fleet);
    assert.equal(mission.mode, 'blackout');
    assert.equal(mission.manualRequired, true);
    if (fleet) assert.equal(settle(saveCopy(branch), { delivered: mission.goal, auto: mission.goal }).hit, false);
    const paid = settle(saveCopy(branch), { manual: mission.goal });
    const extra = settle(branch, { manual: mission.stretch });
    assert.equal(paid.hit, true);
    assert.equal(paid.mastered, false);
    assert.equal(extra.mastered, true);
    assert.equal(extra.bonus - paid.bonus, mission.stretchBonus);
  }
});

test('a friend can stay for Star Night or lose the apartment and leave the route', () => {
  const first = advance(newCareer(), 'coop', 'apprentice', 'relay');
  const outcomes = ['sale', 'cottage'].map(id => {
    const s = advance(saveCopy(first), id, 'studio', 'free');
    const final = chapter(s);
    settle(s, good);
    return { final, end: ending(saveCopy(s)) };
  });
  assert.equal(outcomes[0].final.seconds + 10, outcomes[1].final.seconds);
  assert.equal(outcomes[0].end.speaker, 'Dale');
  assert.equal(outcomes[1].end.speaker, 'Jaylen');
  assert.notEqual(outcomes[0].end.title, outcomes[1].end.title);
});

test('unaffordable investments cannot spend money and debt never traps a driver', () => {
  const s = newCareer();
  for (let i = 0; i < 7; i++) {
    const result = settle(s, { missed: 5, crashes: 50 });
    assert(!result.hit);
    assert.equal(result.overhead, result.breakdown.reduce((v, row) => v + row.amount, 0));
    for (const o of choices(s).filter(o => o.disabled)) {
      const before = saveCopy(s);
      assert.equal(choose(s, o.id), false);
      assert.deepEqual(s, before);
    }
    if (i < 6) assert.ok(choose(s, i === 0 ? 'equity' : choices(s).find(o => !o.disabled).id));
  }
  assert.deepEqual(choices(s), []);
  assert.equal(s.results.length, 7);
  assert.ok(ending(s).title);
});

test('all affordable paths span the same decade within driving and UI limits', () => {
  const titles = new Set();
  function explore(s) {
    const m = chapter(s);
    assert.equal(m.year, [2026, 2027, 2028, 2030, 2032, 2034, 2036][s.index]);
    assert.ok(m.fleet >= 0 && m.fleet <= 3);
    assert.ok(m.speed >= .95 && m.speed <= 1.15);
    assert.ok(m.goal >= 3 && m.goal <= 10 && m.stretch > m.goal);
    assert.ok(m.seconds >= 90 && m.seconds <= 135);
    const r = settle(s, good);
    assert.equal(r.hit, true);
    assert.ok(s.trust >= 0 && s.trust <= 100);
    assert.ok(Number.isSafeInteger(s.cash));
    if (s.index === 6) {
      titles.add(ending(s).title);
      return;
    }
    for (const option of choices(s).filter(o => !o.disabled)) {
      const branch = saveCopy(s);
      assert.ok(choose(branch, option.id));
      explore(branch);
    }
  }
  explore(newCareer(5));
  assert.ok(titles.size >= 4);
});

test('van investments keep the same contract volume while market conditions change demand', () => {
  const volumes = new Set();
  for (let seed = 1; seed < 35; seed++) {
    const a = advance(newCareer(seed), 'indie', 'apprentice');
    const b = advance(newCareer(seed), 'equity', 'retrofit');
    assert.notEqual(chapter(a).fleet, chapter(b).fleet);
    assert.equal(chapter(a).goal, chapter(b).goal);
    volumes.add(chapter(a).goal);
  }
  assert.ok(volumes.size > 1);
});

test('missed times and repeated bumps are visible on the receipt and can cost a relationship', () => {
  const clean = settle(newCareer(), good);
  const rough = settle(newCareer(), { ...good, crashes: 6, missed: 4 });
  assert.equal(rough.bumpPenalty, 3);
  assert.equal(rough.latePenalty, 4);
  assert.equal(rough.trustDelta, clean.trustDelta - 7);
  assert.ok(rough.hit && rough.trustDelta < 0);
});
