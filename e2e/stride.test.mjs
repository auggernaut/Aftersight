import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { Vector3 } from 'three';
import { readModel } from '../src/render/models.js';
import { newStride } from '../src/render/stride.js';
import { GameEngine } from '../src/sim/engine.js';
import { syncAgentCounts, stepAgents } from '../src/sim/agents.js';

test('Stride plants one foot through each step and rests both feet when stationary', async () => {
  const file = await readFile(new URL('../public/assets/models/stride.glb', import.meta.url));
  const source = await readModel(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength),'stride');
  const { body, root, feet, pose } = newStride(source);
  assert.equal(body.skeleton.bones.length, 13);
  assert.ok(body.geometry.attributes.skinWeight.array.every(w => w === 0 || w === 1));
  const ankle = new Vector3();
  for (let i = 0; i <= 64; ++i) {
    root.position.z = i * .002;
    pose(root.position.z);
    root.updateMatrixWorld(true);
    const planted = i < 32 ? 0 : 1;
    feet[planted].getWorldPosition(ankle);
    assert.ok(Math.abs(ankle.y - .01) < 1e-5, 'support heel stays level');
    assert.ok(Math.abs(ankle.z - .032 - planted * .064) < 1e-5, 'support heel does not slide');
    if (i % 32 === 16) assert.ok(feet[1 - planted].getWorldPosition(ankle).y > .02);
  }
  pose(.18, 0);
  for (const foot of feet) assert.ok(Math.abs(foot.getWorldPosition(ankle).y - .01) < 1e-5);
});

test('walking and wheeled couriers coexist and the walker keeps its assignment on pause', () => {
  const { agents, town, state } = new GameEngine();
  Object.assign(state.flags, { corpWarehouses:true, robotCrewsCorp:true, coopMarket:true });
  syncAgentCounts(agents,state,town);
  const bot = agents.deliveryBots.find(b => b.humanoid);
  assert.ok(bot && agents.deliveryBots.some(b => !b.humanoid));
  assert.ok(bot.speed < .18 && bot.halfLength < .05);
  for (let i=0; i<150 && !bot.bobPhase; i++) stepAgents(agents,town,state,.08);
  assert.ok(bot.bobPhase > 0);
  const before = [bot.u, bot.v, bot.bobPhase, bot.destination];
  syncAgentCounts(agents,state,town);
  assert.ok(agents.deliveryBots.includes(bot));
  stepAgents(agents,town,state,.08,{paused:true});
  assert.deepEqual([bot.u, bot.v, bot.bobPhase, bot.destination],before);
});
