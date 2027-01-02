// Compare driving and dispatch habits in identical markets. These scripted
// inputs are a balance check, not a prediction of human win rates.
import assert from 'node:assert/strict';
import { createRng } from '../../src/sim/rng.js';
import { ShiftRun, route } from '../../src/shift/drive.js';
import { chapter, choices, choose, ending, newCareer, settle } from '../../src/shift/story.js';

const worlds = new Map();
for (let seed = 1; seed <= 1000 && worlds.size < 8; seed++) {
  const key = JSON.stringify(newCareer(seed).world);
  if (!worlds.has(key)) worlds.set(key, seed);
}
assert.equal(worlds.size, 8);

function drive(career, style) {
  const run = new ShiftRun(career.seed, career.index, chapter(career));
  const random = createRng(career.seed * 100 + career.index);
  let wait = 0, boost = false;
  for (let i = 0; i < 1800 && run.timer > 0; i++) {
    if (--wait <= 0) {
      if (style === 'active') {
        if (run.favor?.status === 'offered' && run.time > run.offerAt + 1.5) run.acceptFavor();
        else if (run.ready) run.send();
      } else if (style === 'occasional' && run.ready && random() < .1) run.send();

      // Follow the arrow with a delay. No knowledge of future stops or traffic.
      const v = run.van, nav = route(v, run.target);
      const turn = nav.next != null && nav.next !== v.dir && nav.turnIn <= 34 && nav.first === v.dir;
      const d = turn ? nav.next : nav.first;
      if (d != null && (!v.go || d !== v.dir && d !== v.pending)) run.steer(d);
      boost = style === 'active' && run.boost > 28 && (nav.turnIn >= 14 || nav.metres < 45);
      wait = style === 'active' ? Math.round(3 + random() * 5) : Math.round(8 + random() * 16);
    }
    run.tick(.1, { boost });
  }
  assert.equal(run.timer, 0);
  settle(career, run.stats);
}

const summary = [];
for (const style of ['cruise', 'occasional', 'active']) {
  const titles = new Set();
  for (const job of ['indie', 'equity', 'coop', 'community']) {
    const careers = [];
    for (const seed of worlds.values()) {
      const s = newCareer(seed);
      for (const offer of [job, 'apprentice', 'relay', 'pool', 'workshop', 'free', null]) {
        drive(s, style);
        if (offer) assert.ok(choose(s, offer) || choose(s, choices(s).find(o => !o.disabled).id));
      }
      assert.equal(s.results.length, 7);
      titles.add(ending(s).title);
      careers.push(s);
    }
    const sum = fn => careers.reduce((total, s) => total + fn(s), 0);
    summary.push({
      style, job, careers: careers.length,
      targets: sum(s => s.results.filter(r => r.hit).length),
      stretch: sum(s => s.results.filter(r => r.mastered).length),
      possible: careers.length * 7,
      meanCash: Math.round(sum(s => s.cash) / careers.length),
      meanTrust: Math.round(sum(s => s.trust) / careers.length),
    });
  }
  console.log(style, [...titles].join(' · '));
}
console.table(summary);
