// Run after preview.mjs. Each example starts a real seeded campaign at its
// first warning. This offline sampler never touches the normal campaign save.
import { readFileSync, writeFileSync } from 'node:fs';
import { GameEngine } from '../../src/sim/engine.js';
import { describeEvent } from '../../src/sim/outlook.js';

const folder = new URL('../../shots/blender/', import.meta.url);
const original = readFileSync(new URL('AfterSight-Blender.html', folder), 'utf8');
const examples = [202638, 202618, 202613, 202619, 202601, 202603].map(seed => {
  const game = new GameEngine();
  game.save = () => {};
  game.newGame(seed);
  game.fastForward(3);
  const report = describeEvent(game.state);
  return [seed, report.short];
});

function sample(entries) {
  const game = window.__AS;
  if (!game) return requestAnimationFrame(() => sample(entries));
  const { engine, renderer } = game;
  engine.save = engine.clearSave = () => {};
  const label = document.createElement('label');
  label.textContent = 'Restart demo with ';
  label.style.cssText = 'display:flex;align-items:center;justify-content:center;gap:6px;padding:8px;background:#ebe9da;font-size:12px;font-weight:600;';
  const select = document.createElement('select');
  for (const [seed, name] of entries) select.add(new Option(name, seed));
  select.style.cssText = 'font:inherit;color:inherit;background:#fffdf1;border:1px solid #b6c5b7;border-radius:8px;padding:6px;max-width:55%;';
  label.append(select);
  document.getElementById('outlookPanel').append(label);
  function launch() {
    game.startNew(Number(select.value));
    renderer.resetCamera({ instant: true });
    game.fastForward(3);
    document.getElementById('outlookButton').click();
  }
  select.onchange = launch;
  launch();
}

const source = `<script> (` + sample.toString() + ' )(' + JSON.stringify(examples) + ');</script>';
writeFileSync(new URL('AfterSight-Outlook.html', folder),
  original.replaceAll('aftersight_v2_save', 'aftersight_outlook_sampler').replace('</body>', () => source + '</body>'));
