# Cedar Valley models

The playable game uses the small binary glTF files in `public/assets/models/`. The scripts in this directory build the original, editable scenes in Blender 4.5. The game never loads Blender or Python.

## Build the models

Run these commands from the project root. The first run of `uv` downloads Blender's Python module into an isolated environment.

```sh
uv run tools/blender/export.py
node --test e2e/models.test.mjs
npm run build
node e2e/blender.mjs
```

To use a local Blender 4.5 installation instead, start a fresh background process. Pass one or more model names after the separator or leave the list empty to build them all.

```sh
blender --background --factory-startup --python-exit-code 1 --python tools/blender/export.py -- pickup freight
```

## Edit a scene

1. Open a file from `shots/blender/sources/` in Blender. The collections group the parts. The files use metres. One map tile measures ten metres. Vehicles face Blender’s negative Y axis, which becomes positive Z in the game.
2. Edit the meshes, bevels or materials. The exporter bakes the viewport display color of each material into the mesh. For gradients, it uses the active face corner color attribute when present. Keep a material on every visible mesh. Convert new text and curves to meshes. Disable rendering on any reference meshes.
3. Save the file. Export it with `uv run tools/blender/export.py --edited pickup`, substituting the name of the file. Rebuild the game to test the change.
4. Back up any edits you want to keep. The source scenes live in the ignored `shots/` folder. Update the matching Python generator to reproduce changes in a fresh checkout.

The exporter protects existing scenes by default. **`--replace` overwrites the named Blender scenes** with their scripted versions. Use it after editing a generator, for example `uv run tools/blender/export.py --replace lantern`.

## Inspect the collection

After installing the game's npm packages, run `node tools/blender/viewer.mjs`. Open `shots/blender/AfterSight-Model-Studio.html` in a WebGL browser. Drag to turn a model, scroll or pinch to zoom, or use Spin. The standalone file includes every model and both fonts. Select Stride and press Walk to run the courier’s walk cycle. Fleet lineup shows the courier, Glider cab and Arc van at the same scale. The earlier Pebble cab and Valley shuttle are available in the studio for comparison. Run `node e2e/studio.mjs` to check the viewer on desktop and phone layouts.

### Pose Stride

The plates in `stride.blend` are parented to bones. Use Pose Mode to check the hinges and return the skeleton to its rest pose before exporting. The exporter converts the bone assignments to a single skinned mesh. Keep bone names and lengths in sync with `src/render/stride.js`. The game and viewer share the same walk cycle.

## Play offline

Run `npm run build`, then `node tools/blender/preview.mjs` to bundle the game and its assets into `shots/blender/AfterSight-Blender.html`. To keep an earlier copy, pass another output path as the first argument. Test the file with `PREVIEW_FILE=shots/blender/AfterSight-Blender.html node e2e/streetLife.mjs`.

## Meet the residents

After packing the game, run `node tools/blender/tour.mjs` and open `shots/blender/AfterSight-People.html`. Pick a name to open a profile. Walk lets the resident continue their trip. Meet returns to that person. The tour leaves the campaign save alone. Run `node e2e/people.mjs` to check all six profiles and both controls.

The Model Studio has a Walk control for the six residents and five neighbor styles. Open it with `#rosa` at the end of the file URL to start with Rosa. With Chromium and ffmpeg installed, `node tools/blender/reel.mjs` renders the six walks side by side at 30 fps.

### Edit a resident

`person.py` joins the face and wardrobe collections on a 19-bone skeleton. The editable Blender scene keeps each piece parented to a bone in metres. Pose it in Blender and return to rest before exporting. The export softens the weights around elbows, knees and waist, then bakes short-range shading into vertex alpha. `people.js` adds the facial expression and animates the skeleton at runtime. The walk follows distance traveled, so no animation clip needs exporting.

To change a neighbor's color scheme, preserve the four base colors in `person.py`. The renderer matches those exact swatches before applying the contact shadows. The five styles are `neighbor`, `neighbor_curls`, `neighbor_bun`, `neighbor_beanie` and `neighbor_hardhat`.

## Tour the architecture

After packing the game, run `node tools/blender/tour.mjs` and open `shots/blender/AfterSight-Architecture.html`. Use the arrows or the building list to visit 16 stops. Play starts traffic and Dusk starts the lighting cycle. The tour has a separate storage key and disables campaign saves. Inspect the pharmacy and the compute hall in the model studio or unlock them through town decisions.

```sh
node e2e/architecture.mjs
PHONE=1 node e2e/architecture.mjs
node e2e/buildingTour.mjs
```

The 3D buildings use a ten-metre lot with the entrance facing positive Z in the game. Most building scripts use centimetres through the helpers in `pickup.py`. The renderer turns the front toward the street or square. The diner has two fixed street faces for its kitchen artwork, signs and canopies. Model the compute hall up to 6.66 m so cooling equipment and the selected power source fit on top.

The exporter bakes contact shadows into vertex alpha. Use `#234968`, `#436786`, `#628caa` or `#91b7c2` for glass that reflects the sky and lights up at dusk. The town draws the large parts first and adds the remaining details within 4.6 tiles. Set the Blender custom property `streetOnly` on objects that should only be visible up close. Re-export the scene after changing a mesh or material to rebuild both the shadows and the overview.

## Try the future fleet

Run `node tools/blender/tour.mjs` after packing the offline game. Open `shots/blender/AfterSight-Fleet.html` to follow vehicles in a preview town with both transportation fleets enabled. Use the arrows or pick a vehicle from the list. Select Stride courier to follow a delivery on foot. Play and Pause control traffic. Dusk starts the lighting cycle. Day holds the daylight. This preview disables campaign saves and uses its own storage key. The regular game still unlocks vehicles through town decisions.

Run `node e2e/fleet.mjs` to test the standalone tour on desktop and an emulated phone.

## Add a model

Add a Python module with a `build()` function. Use `model.py` helpers with Y up and distances in tiles. Register buildings in `BUILDINGS` in `export.py` and `buildingNames` in `src/render/models.js`, then map their lots in `src/render/architecture.js`. For other models, update `PROPS` and `modelNames`. Add the expected size to `e2e/models.test.mjs` and a caption to `viewer.mjs`. In the game, reuse the loaded geometry. Keep a simple procedural shape available if the download fails.

The exporter evaluates the modifiers, combines the visible meshes and writes a single indexed primitive with normals and vertex colors. The game supplies the scene lighting, lantern glass and vehicle lights. Distant vehicles use their simpler town shapes. The compiled models ship with the game, so the normal Vite build needs only Node and the npm packages.
