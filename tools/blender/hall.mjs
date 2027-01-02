// Build after preview.mjs. Both paths run the real simulation, leave the
// same proposals to expire and ignore forecasts. Neither touches campaign storage.
import { readFileSync, writeFileSync } from 'node:fs';
const folder = new URL('../../shots/blender/', import.meta.url);

function compareMarkets() {
  const game = window.__AS;
  if (!game) return requestAnimationFrame(compareMarkets);
  const { engine, renderer, hall } = game;
  engine.save = engine.clearSave = () => true;
  const crash = location.hash === '#crash';
  game.startNew(crash ? 202613 : 202618);
  const original = engine.timelines.activeId;
  engine.manageTimeline(original, 'Resident co-op');
  engine.takeAction('buyCoop');
  game.fastForward(9);
  const decision = engine.timelineReport().decisions.find(d => d.target === 'buyCoop');
  engine.forkTimeline(decision.id);
  engine.manageTimeline(engine.timelines.activeId, 'Private lease');
  engine.takeAction('leaseCompute');
  game.fastForward(9);
  renderer.resetCamera({ instant:true });
  hall.open('timelines', original);
  const intro = document.createElement('p');
  intro.className = 'hall-note';
  intro.textContent = 'Demo · ' + (crash ? 'Compute price crash' : 'AI breakthrough') + '. Same valley, two operators, nine months. Progress won’t save. ';
  const other = document.createElement('a');
  other.style.cssText = 'font-weight:700;color:#0d614f;text-decoration:underline;';
  other.textContent = crash ? 'Try a breakthrough →' : 'Try a price crash →';
  other.href = crash ? '#boom' : '#crash';
  other.onclick = e => {
    e.preventDefault();
    location.hash = other.hash;
    compareMarkets();
  };
  intro.append(other);
  document.querySelector('#hallPanel .hall-scroll').prepend(intro);
}

const original = readFileSync(new URL('AfterSight-Blender.html', folder), 'utf8');
const script = '<script>(' + compareMarkets.toString() + ')();</script>';
writeFileSync(new URL('AfterSight-Town-Hall.html', folder),
  original.replaceAll('aftersight_v2_save', 'aftersight_hall_demo').replace('</body>', () => script + '</body>'));
