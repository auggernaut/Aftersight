// Offline fleet showcase. Compile this after preview.mjs. The normal game,
// its progression rules and the user's campaign save stay separate.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const folder = new URL('../../shots/blender/', import.meta.url);
const original = readFileSync(new URL('AfterSight-Blender.html', folder), 'utf8');
assert.ok(original.includes('aftersight_v2_save'));
const game = original.replaceAll('aftersight_v2_save', 'aftersight_fleet_demo');

function fleetTour() {
  const api = window.__AS;
  if (!api) return requestAnimationFrame(fleetTour);
  const { engine, renderer, streetView } = api;
  engine.save = engine.clearSave = () => {};
  api.startNew();
  Object.assign(engine.state.flags, {
    shuttleCoop: true, corpRobotaxis: true, corpWarehouses: true, robotCrewsCorp: true,
    robotCrewsCoop: true, microfactoryCoop: true, coopMarket: true, coopCompute: true,
    dcApproved: true, botLibrary: true, surveillanceDrones: true, townFireBots: true,
  });
  engine.setSpeed(0);
  api.syncAmbient();
  api.setDaylight(true);
  renderer.resetCamera({ instant: true });
  const panel = document.getElementById('fleet');
  const pick = document.getElementById('fleetSelect');
  const motion = document.getElementById('drive');
  const sky = document.getElementById('sky');
  const fleet = [
    ['Glider cab', 'robotaxi_corp_1'],
    ['Arc van', 'shuttle_coop_0'],
    ['Stride courier', 'deliveryBot_corp_1'],
    ['Meridian', 'autoTruck_corp_2'],
    ['Orchard Co-op', 'autoTruck_coop_1'],
    ['Relay van', 'serviceVan_corp_0'],
    ['Valley Electric', 'serviceVan_coop_0'],
    ['Sunbird', 'car_human_2'],
    ['Orchard pickup', 'car_human_0'],
  ];
  const trips = () => [...engine.agents.vehicles, ...engine.agents.deliveryBots];
  for (const [title, id] of fleet) {
    if (trips().some(car => car.id === id)) pick.add(new Option(title, id));
  }
  function visit() {
    const vehicles = trips();
    const car = vehicles.find(v => v.id === pick.value);
    if (!car) return;
    const available = vehicles.find(v => v.kind === car.kind && v.owner === car.owner &&
      v.u > .26 && v.u < 17.74);
    streetView.openTrip(car.u > .26 && car.u < 17.74 ? car : available ?? car, engine.town);
  }
  const step = n => {
    pick.selectedIndex = (pick.selectedIndex + n + pick.length) % pick.length;
    visit();
  };
  document.getElementById('prevTrip').onclick = () => step(-1);
  document.getElementById('nextTrip').onclick = () => step(1);
  pick.onchange = visit;
  motion.onclick = () => {
    engine.setSpeed(engine.speed ? 0 : 1);
    motion.textContent = engine.speed ? 'Pause' : 'Play';
  };
  sky.onclick = () => {
    const dusk = !renderer.autoDayCycle;
    api.setDaylight(!dusk);
    if (dusk) renderer.clock = 13.2;
    sky.textContent = dusk ? 'Day' : 'Dusk';
  };
  // Keep the controls clear of conversations and the map HUD.
  const sync = () => {
    panel.hidden = !streetView.isOpen() || streetView.kind === 'resident';
    motion.textContent = engine.speed ? 'Pause' : 'Play';
  };
  new MutationObserver(sync).observe(streetView.host, { attributes: true, attributeFilter: ['class','data-kind'] });
  requestAnimationFrame(() => requestAnimationFrame(visit));
}

const content = `<style>
#fleet{position:fixed;z-index:65;display:flex;align-items:center;top:max(12px, env(safe-area-inset-top));left:50%;transform:translateX(-50%);padding:3px 6px;border-radius:28px;background:#fffbee;box-shadow:0 3px 20px #19393645;white-space:nowrap}
#fleet[hidden]{display:none}
#fleet button,#fleet select{font:700 14px 'DM Sans',sans-serif;background:none;color:#123f42;border:0;cursor:pointer;height:44px;min-width:44px;padding:0 6px;text-align:center;border-radius:24px}
#fleet button:hover,#fleet select:hover{background:#d9e8e2}
#fleet select{min-width:0;width:140px}
#fleet #prevTrip,#fleet #nextTrip{font-size:27px;line-height:1}
#fleet #drive{background:#145453;color:white;padding:0 13px;min-width:68px}
#fleet #sky{min-width:51px}
@media(max-width:680px){#fleet{top:max(65px,calc(env(safe-area-inset-top) + 55px));max-width:96vw}#fleet select{width:clamp(90px,32vw,132px)}}
</style>
<nav id="fleet" aria-label="Fleet preview" hidden>
<button id="prevTrip" aria-label="Previous vehicle">‹</button>
<select id="fleetSelect" aria-label="Choose vehicle"></select>
<button id="nextTrip" aria-label="Next vehicle">›</button>
<button id="drive">Play</button><button id="sky">Dusk</button>
</nav>
<script>(${fleetTour.toString()})();</script>`;
const output = game.replace('<title>AfterSight', '<title>AfterSight Fleet Preview')
  .replace('</body>', () => content + '</body>');
assert.ok(output.includes('id="fleetSelect"') && !output.includes('aftersight_v2_save'));
writeFileSync(new URL('AfterSight-Fleet.html', folder), output);
console.log('Wrote standalone fleet preview.');
