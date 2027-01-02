import test from 'node:test';
import assert from 'node:assert/strict';
import { run, open, outlook } from './model.mjs';

const snapshot = { funds: 26240, support: 49 };
const heat = outlook('heat', 'boom');
const full = [open, open, open];
const limits = [{ cut: 30, reserve: true }, { cut: 20, reserve: true }, open];

test('battery starts one month later, expires, and is charged only when reserved', () => {
  const plan = [{ cut: 0, reserve: true }, open, open];
  const { timeline } = run(snapshot, heat, plan);
  const control = run(snapshot, heat, full).timeline;
  assert.deepEqual(timeline.map(s => s.capacity), [100, 112, 100]);
  assert.deepEqual(timeline.map(s => s.funds), [26000, 26160, 26192]);
  assert.equal(timeline[0].delayed, control[0].delayed);
  assert.equal(timeline[1].delayed, control[1].delayed - 12);
});

test('experience changes immediately, then the poll and co-op contribution catch up', () => {
  const a = run(snapshot, heat, full);
  const b = run(snapshot, heat, limits);
  assert.deepEqual(b.timeline.map(s => s.support), [49, 60, 67]);
  assert.deepEqual(a.timeline.map(s => s.support), [49, 40, 20]);
  assert.equal(b.timeline[1].rentalCost, a.timeline[1].rentalCost - 100);
  assert.deepEqual(a.end, { delayed: 40, freight: 28, funds: 25972, support: 28 });
  assert.deepEqual(b.end, { delayed: 0, freight: 23, funds: 26936, support: 71 });
});

test('benefits reverse in a mild slowdown, and a replay restores the original result', () => {
  const original = run(snapshot, heat, limits);
  const mild = outlook('mild', 'bust');
  const a = run(snapshot, mild, full);
  const b = run(snapshot, mild, limits);
  assert.equal(b.end.delayed, a.end.delayed);
  assert.equal(b.end.funds - a.end.funds, -564);
  assert.equal(b.end.freight - a.end.freight, -3);
  assert.deepEqual(run(snapshot, heat, limits), original);
});
