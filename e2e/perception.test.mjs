import assert from 'node:assert/strict';
import test from 'node:test';

import { GameEngine, RESIDENT_NEWS_TTL_MONTHS } from '../src/sim/engine.js';
import { createInitialState } from '../src/sim/state.js';
import { initResidents } from '../src/sim/residents.js';
import {
  advancePerception, availablePromises, describePerception, ensurePerception,
  makePromise, recordDecision,
} from '../src/sim/perception.js';

function town() {
  const s = createInitialState();
  s.residents = initResidents();
  ensurePerception(s);
  return s;
}
const view = (s, id) => describePerception(s).residents.find(person => person.id === id);
const next = s => { s.month++; return advancePerception(s); };
const proposal = (s, id) => availablePromises(s).find(item => item.id === id);

test('signing one campus deal splits opinion before the slower monthly scores move', () => {
  const game = new GameEngine();
  game.save = () => {};
  game.newGame(202603);
  game.advanceOneMonth();
  const s = game.state;
  const dale = view(s, 'dale');
  const tessa = view(s, 'tessa');
  const pin = game.getPins().find(pin => pin.cardId === 'keystone_arrival');
  assert.ok(game.chooseOption('accept_as_is', pin.id));
  assert.match(view(s, 'dale').reason, /steel/);
  assert.match(view(s, 'tessa').reason, /river/);
  assert.equal(view(s, 'dale').support, dale.support);
  assert.equal(view(s, 'tessa').support, tessa.support);
  game.advanceOneMonth();
  assert.ok(view(s, 'dale').support > dale.support);
  assert.ok(view(s, 'tessa').support < tessa.support);
  assert.equal(s.meterHistory.at(-1).support, describePerception(s).support);
  const frozen = structuredClone(s);
  advancePerception(s);
  describePerception(s);
  assert.deepEqual(s, frozen, 'viewing the report or ticking again cannot change a settled month');
});

test('a co-op purchase is good news to its operators and a risk for the clinic', () => {
  const game = new GameEngine();
  game.save = () => {};
  game.newGame();
  assert.ok(game.takeAction('buyCoop'));
  assert.match(view(game.state, 'priya').reason, /servers/);
  assert.match(view(game.state, 'rosa').reason, /clinic/);
  game.advanceOneMonth();
  assert.ok(view(game.state, 'priya').change > 0);
  assert.ok(view(game.state, 'rosa').change < 0);
});

test('both final monthly readings matter and missing the first follows the mayor', () => {
  const kept = town();
  const missed = town();
  for (const s of [kept, missed]) {
    const offer = proposal(s, 'jobs');
    assert.match(offer.watchers, /Dale and Jaylen/);
    assert.equal(offer.due, s.month + 6);
    assert.equal(makePromise(s, 'invalid'), false);
    assert.ok(makePromise(s, 'jobs'));
    assert.equal(makePromise(s, 'jobs'), false);
    assert.equal(makePromise(s, 'treasury'), false);
    assert.ok(availablePromises(s).every(o => o.disabled));
    assert.equal(s.treasury, 12);
    assert.equal(s.decisionsMade, 0);
    for (let i = 0; i < 4; i++) next(s);
    s.forces.jobs = s === kept ? 65.998 : 63;
    next(s);
    assert.equal(s.perception.promises[0].status, 'open');
    s.forces.jobs = offer.target;
    const news = next(s);
    assert.equal(news.length, 1);
    assert.equal(news[0].residentId, 'dale');
    assert.equal(s.residents[0].lastEventMonth, -12, 'promises cannot shelter a household from job loss');
    assert.equal(s.impactLog.filter(e => e.source === 'promise').length, 1);
    assert.ok(proposal(s, 'jobs').disabled);
    assert.equal(proposal(s, 'treasury').disabled, null);
  }
  assert.equal(kept.perception.promises[0].status, 'kept');
  assert.equal(missed.perception.promises[0].status, 'missed');
  assert.equal(kept.impactLog.at(-1).deltas.trust, 3);
  assert.equal(missed.impactLog.at(-1).deltas.trust, -5);
  for (let i = 0; i < 6; i++) { next(kept); next(missed); }
  assert.equal(proposal(missed, 'jobs').disabled, null);
  assert.match(view(missed, 'jaylen').memory, /missed/);
  assert.match(view(kept, 'dale').memory, /kept/);
  assert.ok(view(kept, 'dale').support > view(missed, 'dale').support);
  assert.equal(view(kept, 'rosa').memory, '');
  assert.equal(view(kept, 'rosa').support, view(missed, 'rosa').support);
});

test('migration affects customers and renters differently and only after arrival', () => {
  const s = town();
  s.outlook.event = { kind: 'migration', severity: 3, start: 2, end: 8, response: null };
  const opening = view(s, 'jaylen');
  next(s);
  assert.equal(view(s, 'jaylen').support, opening.support);
  next(s);
  assert.ok(view(s, 'mei').change > 0);
  assert.ok(view(s, 'jaylen').change < 0);
  assert.ok(view(s, 'rosa').change < 0);
  s.flags.landTrust = true;
  next(s);
  assert.ok(view(s, 'jaylen').change > 0, 'new housing protections matter mid-event');
});

test('a new promise does not erase the last result for the same witness', () => {
  const s = town();
  assert.ok(makePromise(s, 'jobs'));
  for (let i = 0; i < 6; i++) next(s);
  assert.ok(makePromise(s, 'localOwnership'));
  assert.match(view(s, 'dale').memory, /Watching the local ownership/);
  assert.match(view(s, 'dale').memory, /missed the jobs/);
  assert.doesNotMatch(view(s, 'priya').memory, /missed/);
  for (let i = 0; i < 36; i++) next(s);
  assert.equal(view(s, 'dale').memory, '');
  assert.deepEqual(describePerception(s).promises.map(p => p.status), ['missed', 'missed']);
});

test('vacant homes do not vote or transfer personal obligations to newcomers', () => {
  const s = town();
  makePromise(s, 'jobs');
  recordDecision(s, { id: 'accept_as_is', source: 'choice', label: 'Sign the deal' });
  const worker = s.residents.find(person => person.id === 'dale');
  worker.status = 'left';
  next(s);
  assert.equal(view(s, 'dale'), undefined);
  assert.equal(describePerception(s).residents.length, 5);
  Object.assign(worker, { status: 'staying', name: 'Ben', replacedCount: 1, job: 'solar installer' });
  next(s);
  const replacement = view(s, 'dale');
  assert.equal(replacement.name, 'Ben');
  assert.equal(replacement.memory, '');
  assert.doesNotMatch(replacement.reason, /steel/);
  for (let i = 0; i < 4; i++) next(s);
  assert.equal(view(s, 'dale').memory, '');
  assert.match(view(s, 'jaylen').memory, /missed/);
  assert.equal(worker.history.length, 0);
  for (const person of s.residents) person.status = 'left';
  next(s);
  assert.equal(s.perception.trustEffect, 0);
  assert.ok(availablePromises(s).every(o => o.disabled));
  assert.equal(Object.keys(s.perception.voices).length, 0);
});

test('save and restore preserve a pending grade, and old towns start with no inferred promises', t => {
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
  const first = new GameEngine();
  first.newGame(202603);
  assert.ok(first.makePromise('energyWater'));
  assert.ok(first.takeAction('waterRights'));
  first.fastForward(5);
  const second = new GameEngine();
  assert.ok(second.loadSavedGame());
  assert.deepEqual(second.state.perception, first.state.perception);
  assert.equal(second.state.perception.promises[0].checks.length, 1);
  first.fastForward(7);
  second.fastForward(7);
  assert.deepEqual(second.state.perception, first.state.perception);
  assert.deepEqual(second.state.forces, first.state.forces);
  delete second.state.perception;
  second.save();
  const legacy = new GameEngine();
  assert.ok(legacy.loadSavedGame());
  assert.equal(legacy.state.month, 12);
  assert.deepEqual(legacy.state.perception.promises, []);
  assert.equal(describePerception(legacy.state).residents.length, 6);
});

test('resident memory stays bounded and public opinion feeds back into trust', () => {
  const s = town();
  for (let i = 0; i < 120; i++) {
    if (i % 6 === 0) makePromise(s, i % 12 === 0 ? 'jobs' : 'energyWater');
    recordDecision(s, { id: 'localHiring', label: 'Hire local', source: 'civic' });
    next(s);
  }
  assert.equal(s.perception.promises.length, 8);
  assert.ok(Object.values(s.perception.voices).every(v => v.memories.length <= 3));
  const happy = town();
  const troubled = town();
  for (const key of ['jobs', 'wealthSpread', 'energyWater', 'localOwnership']) {
    happy.forces[key] = 99;
    troubled.forces[key] = 2;
  }
  troubled.treasury = -20;
  for (let i = 0; i < 10; i++) { next(happy); next(troubled); }
  assert.ok(happy.perception.trustEffect > 0);
  assert.ok(troubled.perception.trustEffect < 0);
});

test('Dale and Jaylen give distinct voices during an AI breakthrough', () => {
  for (const response of [null, 'learn']) {
    const s = town();
    s.outlook.event = { kind: 'breakthrough', severity: 2, start: 1, end: 7, response };
    next(s);
    const dale = view(s, 'dale');
    const jaylen = view(s, 'jaylen');
    assert.ok(dale.reason && jaylen.reason);
    assert.notEqual(dale.reason, jaylen.reason);
  }
});

test('unread resident story pins expire after four months without erasing resident history', () => {
  const game = new GameEngine();
  game.save = () => {};
  game.newGame(202603);
  game.triggerResidentEvent('dale', { text: 'Dale hauled solar inverters up the ridge.' });
  game.triggerResidentEvent('rosa', { text: 'Rosa opened a Saturday clinic hour.' });
  assert.equal(game.hasResidentNews('dale'), true);
  assert.equal(game.hasResidentNews('rosa'), true);

  for (let i = 0; i < RESIDENT_NEWS_TTL_MONTHS - 1; i++) game.advanceOneMonth();
  assert.equal(game.hasResidentNews('dale'), true, 'Unread pin stays active inside freshness window');
  assert.equal(game.hasResidentNews('rosa'), true, 'Unread pin stays active inside freshness window');

  // Refresh Rosa right before expiry so her window extends while Dale ages out
  game.triggerResidentEvent('rosa', { text: 'Rosa trained two apprentices at the clinic.' });
  game.advanceOneMonth();
  assert.equal(game.hasResidentNews('dale'), false, 'Stale unread resident pin expires after TTL');
  assert.equal(game.hasResidentNews('rosa'), true, 'Refreshed resident event resets TTL window');
  const dale = game.state.residents.find(r => r.id === 'dale');
  assert.ok(dale.history.some(h => h.text.includes('solar inverters')), 'Expired pin keeps resident story history');
});
