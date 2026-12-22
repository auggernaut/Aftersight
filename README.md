# AfterSight v2

You’re the mayor of Cedar Valley in 2026. Decide who gets to own the data centers, robots and power plants as they arrive. Your choices change local jobs, the river, the town budget and the lives of six residents. Look for decision pins and residents with news as the town grows.

## Explore the valley

Tap a building or a named resident to enter Street View. When you zoom in on the town you can also pick a passerby. Drag to look around, tap the ground to walk or use WASD and the arrow keys. Use **Town**, Escape, the mouse wheel or a pinch inward to return to the map.

- Visit Cedar Valley Diner at Main Street and Cross Avenue. Look through the windows and watch the lights come on at dusk. The people inside are part of the window art. You can open profiles for the people outside.
- Tap a person to see their life in town and what they’re doing today. Look away, walk on, tap something else or close their profile to let them go.
- From the map, tap a car to follow it or a street to follow nearby traffic. In Street View, tap a passing vehicle to see its trip. The road west leads to Millhaven. The bridge leads east to Fairview.
- As automation arrives, watch for violet Glider cabs, sea-green Arc shuttles and coral Stride couriers. Tap a courier in Street View to see the delivery route.
- The calendar holds while you’re in Street View. Traffic and footsteps continue at normal speed unless you paused the game.

## Valley Outlook

Check the lower-left corner of the map. Your first forecast arrives in June 2026, three months before the first event. Tap it to pause time. Preview a response, approve it once, or close the report to wait. Acting late changes only the months still ahead. Past reports show direct effects, including the fee, and a resident’s story when someone was there to tell it.

AI breakthroughs, compute price collapses, recessions, migration, drought and changes in federal policy affect the town between decisions. Local investments change the outcome. A land trust helps absorb new arrivals, for example. A compute price crash lowers costs for local buyers and cuts the town’s earnings from selling server time.

**Replay this valley** in the menu restarts the same world after confirmation and replaces the current save. **Start a new valley** draws a fresh world. Continuing a save from before this update starts a fresh three-month wait for the first warning.

## Run, build and test

```bash
npm install
npm run dev
npm run build
node --test e2e/*.test.mjs
node tools/blender/preview.mjs
node tools/blender/outlook.mjs
node e2e/outlook.mjs
node e2e/streetLife.mjs
node e2e/blender.mjs
node e2e/streetTrips.mjs
npm run test:e2e
```

The Outlook test opens the offline build and six sample starts in `shots/blender/AfterSight-Outlook.html`. Other browser playtests start local servers for the production build in `dist/`. Rebuild after changing the game. Set `CHROME_PATH` if Chromium is outside the usual installation paths. The street playtest saves desktop and phone screenshots under `shots/street-life/` by default.

## Blender models

The game loads the finished models from `public/assets/models/`. You can play and build without installing Blender. See the [Blender guide](tools/blender/README.md) to edit the originals or preview them in the offline model viewer.

## Replay experiments

The production build includes the standalone experiment at `/future-lab/`. Playing it leaves the campaign save alone.

Run `node tools/replay-audit.mjs 30 240` to compare strategies over 20 game years. Add `--json` for the individual runs. The [replay notes](docs/REPLAY.md) cover what those comparisons can tell us and how to play a separate three-month power experiment.

## Architecture

- `src/sim/engine.js` runs the calendar, choices, follow-ups and town evolution. `town.js` defines lots, roads and expansion stages.
- `src/sim/outlook.js` schedules outside events and accounts for their effects. `src/data/outsideForces.js` defines local exposure and responses. `src/ui/outlook.js` presents the forecast and reports.
- `src/sim/agents.js` coordinates the visible population. `traffic.js` and `roads.js` route vehicles between stops. `pedestrians.js` and `sidewalks.js` route people and deliveries along sidewalks and marked crossings.
- `src/data/` holds the decisions, residents and local dialogue. Only the six named residents keep story histories.
- `src/render/` builds a Three.js diorama over a painted valley. Both camera views follow the same moving people and vehicles. `tripView.js` finds the nearest vehicle along connected roads and keeps the camera clear of shops while following it. When the camera settles, the renderer can reuse the scenery and its depth while updating the moving objects.
- `src/render/storefronts3d.js` builds the shops. `facades.js` and `shopArt.js` paint their surfaces. `streetLighting.js` maps shadows, lamplight and window reflections onto the pavement.
- `src/render/characters3d.js` chooses the detail level for each walker. `people.js` animates 19 joints and facial expressions on the Blender models in Street View. `residentRig.js` and `portraits3d.js` provide the lighter town view and a fallback while the full models load.
- `src/render/terrain3d.js` assembles the landscape from `valleyLife3d.js` and `river3d.js`. The day and dusk panoramas, diner window and material sheet are original ImageGen textures in `public/assets/art/`. The streets, terrain, buildings, residents and traffic all have real 3D geometry.
- `src/render/contactLight.js` uses the depth buffer to shade corners and surface contacts in the cached view. Shadows, material maps and lights also work while the camera is moving.
- `src/ui/` handles the town controls, pins, decision cards, meter details and Street View conversations.
