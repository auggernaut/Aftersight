// Offline street tours. Compile this after preview.mjs. The normal game,
// its progression rules and the user's campaign save stay separate.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const folder = new URL('../../shots/blender/', import.meta.url);
const original = readFileSync(new URL('AfterSight-Blender.html', folder), 'utf8');
assert.ok(original.includes('aftersight_v2_save'));
const buildings = [
  ['Main St. Books', 11, 7], ['Sunnyside Grocer', 6, 9], ['Bluebird Bikes', 7, 9],
  ['Morales Hardware', 6, 7], ['Valley Diner', 7, 7], ['Town Hall', 9, 6],
  ['Porch cottage', 10, 4], ['Elmwood duplex', 9, 4], ['Craftsman', 7, 4],
  ['High school', 9, 9], ['Field House', 10, 9], ['Valley Health', 9, 10],
  ['Diagnostics', 10, 10], ['Old Rail Shed', 6, 6], ['Machine shop', 7, 13],
  ['Heritage Acres', 16, 4],
];

function streetTour(stops, people) {
  const api = window.__AS;
  if (!api) return requestAnimationFrame(() => streetTour(stops, people));
  const { engine, renderer, streetView } = api;
  engine.save = engine.clearSave = () => {};
  api.startNew();
  if (!stops && !people) Object.assign(engine.state.flags, {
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
  if (people) {
    for (const w of engine.agents.residentWalkers) pick.add(new Option(w.name, w.id));
  } else if (stops) {
    for (const [index, [title]] of stops.entries()) pick.add(new Option(title, index));
  } else {
    for (const [title, id] of fleet) {
      if (trips().some(car => car.id === id)) pick.add(new Option(title, id));
    }
  }
  function visit() {
    if (people) {
      engine.setSpeed(0);
      api.openStreetResident(pick.value);
      motion.textContent = 'Walk';
      return;
    }
    if (stops) {
      const [, u, v] = stops[pick.selectedIndex];
      api.openStreetBuilding(u, v);
      return;
    }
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
    if (people) {
      if (!streetView.speaker) return visit();
      streetView.clearFocus();
      engine.setSpeed(1);
      motion.textContent = 'Meet';
      return;
    }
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
    if (people) {
      panel.hidden = !streetView.isOpen();
      if (streetView.speaker && [...pick.options].some(o => o.value === streetView.speaker.id)) {
        pick.value = streetView.speaker.id;
      }
      motion.textContent = streetView.speaker ? 'Walk' : 'Meet';
      if (!streetView.speaker) engine.setSpeed(1);
      return;
    }
    panel.hidden = !streetView.isOpen() || streetView.kind === 'resident';
    motion.textContent = engine.speed ? 'Pause' : 'Play';
  };
  new MutationObserver(sync).observe(streetView.host, { attributes: true, attributeFilter: ['class','data-kind'] });
  requestAnimationFrame(() => requestAnimationFrame(visit));
}

for (const kind of ['Fleet', 'Architecture', 'People']) {
  const people = kind === 'People';
  const architecture = kind === 'Architecture';
  const item = people ? 'resident' : architecture ? 'building' : 'vehicle';
  const game = original.replaceAll('aftersight_v2_save', 'aftersight_' + kind.toLowerCase() + '_demo');
  const content = `<style>
#fleet{position:fixed;z-index:65;display:flex;align-items:center;top:max(12px, env(safe-area-inset-top));left:50%;transform:translateX(-50%);padding:3px 6px;border-radius:28px;background:#fffbee;box-shadow:0 3px 20px #19393645;white-space:nowrap}
#fleet[hidden]{display:none}
#fleet button,#fleet select{font:700 14px 'DM Sans',sans-serif;background:none;color:#123f42;border:0;cursor:pointer;height:44px;min-width:44px;padding:0 6px;text-align:center;border-radius:24px}
#fleet button:hover,#fleet select:hover{background:#d9e8e2}
#fleet select{min-width:0;width:${architecture ? 174 : 140}px}
#fleet #prevTrip,#fleet #nextTrip{font-size:27px;line-height:1}
#fleet #drive{background:#145453;color:white;padding:0 13px;min-width:68px}
#fleet #sky{min-width:51px}
@media(max-width:680px){#fleet{top:max(65px,calc(env(safe-area-inset-top) + 55px));max-width:96vw}#fleet select{width:clamp(90px,40vw,158px);padding:0 2px;font-size:clamp(11px,3.4vw,14px)}}
</style>
<nav id="fleet" aria-label="${kind} preview" hidden>
<button id="prevTrip" aria-label="Previous ${item}">‹</button>
<select id="fleetSelect" aria-label="Choose ${item}"></select>
<button id="nextTrip" aria-label="Next ${item}">›</button>
<button id="drive">Play</button><button id="sky">Dusk</button>
</nav>
<script>(${streetTour.toString()})(${JSON.stringify(architecture ? buildings : null)}, ${people});</script>`;
  const output = game.replace('<title>AfterSight', '<title>AfterSight ' + kind + ' Preview')
    .replace('</body>', () => content + '</body>');
  assert.ok(output.includes('id="fleetSelect"') && !output.includes('aftersight_v2_save'));
  writeFileSync(new URL('AfterSight-' + kind + '.html', folder), output);
  console.log('Wrote standalone', kind, 'preview.');
}
