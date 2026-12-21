// node tools/blender/viewer.mjs builds a self-contained file for offline review.
import { build } from 'esbuild';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
const models = join(root, 'public/assets/models');
const destination = join(root, 'shots/blender/AfterSight-Model-Studio.html');
const catalogue = {
  stride: ['Stride', 'Humanoid courier', 'A coral shell, thirteen moving joints and an insulated pack for doorstep deliveries.', .49, .085],
  glider: ['Glider cab', 'Autonomous transit', 'An iris-blue two-seater with a low glass canopy and flush wheels.', .95, .22],
  arcvan: ['Arc van', 'Co-op transit', 'A sea-green shuttle with panoramic windows and sliding doors.', -.94, .22],
  dale: ['Dale', 'Long-haul trucker', 'Runs overnight freight along the river highway. A long, easy stride and a lined work jacket.', .39, .08],
  rosa: ['Rosa', 'Clinic nurse', 'Splits her day between triage and home visits. Look for the stethoscope around her neck.', -.39, .06],
  tessa: ['Tessa', 'Farmer', 'Grows peaches and winter wheat. She wears a wide-brimmed hat and denim overalls.', .38, .075],
  jaylen: ['Jaylen', 'High-school junior', 'A quick step on his way to class. He rebuilds bikes in the afternoon.', -.39, .09],
  mei: ['Mei', 'Main Street', 'An apron for opening up shop and a short, measured stride.', .4, .07],
  priya: ['Priya', 'Tech worker', 'Takes her laptop bag up to Cedar Ridge.', -.38, .09],
  neighbor: ['Side part', 'Neighbors', 'Street View varies skin, hair, jacket and trim for each passerby.', .47, .08],
  neighbor_curls: ['Curls', 'Neighbors', 'Layered curls above a casual jacket.', -.38, .08],
  neighbor_beanie: ['Knit cap', 'Neighbors', 'A pop of color among the shoppers on Main Street.', .41, .08],
  neighbor_bun: ['Updo', 'Neighbors', 'Swept back hair. Turn the model to see the bun.', -.45, .08],
  neighbor_hardhat: ['Site crew', 'Neighbors', 'A safety vest and a hard hat for the worksite.', .46, .08],
  bookshop: ['Main St. Books', 'Main Street', 'A cart of used books at the curb and an open book carved over the reading room.', -.42, .17],
  grocer: ['Sunnyside Grocer', 'Main Street', 'Crates of fresh fruit under a striped canopy. A gilded sun sits between the dormers.', .35, .19],
  hardware: ['Morales Hardware', 'Main Street', 'Crossed hammers mark the family store. Look for the paint tins and the key cutting sign.', -.4, .17],
  bikeshop: ['Bluebird', 'Main Street', 'A vaulted garage with a winged wheel, a repair bench and an air pump.', .37, .17],
  diner: ['Cedar Valley Diner', 'Main Street', 'A rooftop garden over the corner café. The game adds the kitchen, signs and awnings.', .81, .47],
  bungalow: ['Porch cottage', 'Neighborhood', 'A porch swing and wind chimes by the front door, with sunflowers at the foot of the steps.', -.53, .23],
  victorian: ['Elmwood duplex', 'Neighborhood', 'Twin entry doors share a porch with an octagonal tower and a brass finial.', .31, .19],
  craftsman: ['Cedar Street', 'Neighborhood', 'Heavy timber trusses, a stone chimney and morning coffee on the porch.', -.49, .23],
  townhall: ['Town Hall', 'Civic Square', 'Four clock faces overlook the square from a copper cupola above the columned entrance.', -.42, .20],
  schoolhouse: ['Cedar Valley High', 'Public school', 'Brick arches, a cedar crest and broad steps lead into the main building.', .44, .2],
  schoolwing: ['Field House', 'Public school', 'A practice hoop and a basketball on a bench outside the vaulted gym.', -.47, .19],
  clinic: ['Valley Health', 'Health care', 'Curved glass wraps around the waiting room beside the tiled entrance tower.', .48, .27],
  clinicwing: ['Diagnostics', 'Health care', 'A flask medallion, privacy windows and cedar fins beneath a butterfly roof.', -.49, .2],
  pharmacy: ['Open Pharmacy', 'Health care', 'The co-op opens a dispensing window with a striped canopy and shelves of medicine.', .44, .21],
  railshed: ['Old Rail Shed', 'Rail yard', 'Arched windows, a freight clock and stacked crates beside the sliding doors.', .64, .20],
  machineshop: ['Mill Street', 'Workshop', 'A sawtooth roof brings daylight to the workshop behind the loading bays.', .58, .26],
  barn: ['Heritage Acres', 'Farm', 'A gambrel roof over the hayloft, a concrete silo and a spare wagon wheel.', .59, .20],
  serverhall: ['Compute hall', 'Infrastructure', 'A secured loading bay and banks of cooling fins. The town chooses the power equipment.', .60, .32],
  robotaxi: ['Pebble robotaxi', 'Autonomous transit', 'Smoked glass, a roof sensor and a ribbon of violet light.', .87, .26],
  shuttle: ['Valley shuttle', 'Co-op transit', 'The 01 line carries a fir crest and a roof of solar cells.', -.96, .23],
  hauler: ['Meridian freight', 'Autonomous freight', 'A cabless electric tractor with a detachable cargo pod.', .88, .29],
  cooperative: ['Orchard freight', 'Co-op freight', 'A sunrise badge and rooftop solar panels mark the growers’ fleet.', -1.05, .27],
  courier: ['Relay courier', 'Sidewalk delivery', 'Six wheels carry small orders from shop to doorstep.', .62, .22],
  parcel: ['Sprout courier', 'Co-op delivery', 'A cream and green carrier for the neighborhood market.', -.91, .29],
  scout: ['Osprey drone', 'Aerial survey', 'Four ducted fans surround a suspended camera.', .58, .49],
  kestrel: ['Kestrel scout', 'Co-op fire watch', 'A rescue-orange trim helps spot the scout over Cedar Ridge.', -.71, .54],
  workbot: ['Rivet', 'Workshop robot', 'A tracked mechanic with a gripper and a powered driver.', .68, .22],
  partner: ['Patch', 'Co-op workshop', 'Jointed arms, a charge gauge and a bright safety beacon.', -.7, .27],
  service: ['Relay field van', 'Service fleet', 'Fibre reels, a ladder and a rolling tool locker.', .88, .31],
  repair: ['Valley Electric', 'Co-op service', 'Twin cable reels and an enamel lightning bolt on each door.', -.88, .33],
  sedan: ['Sunbird fastback', 'Transport', 'Butter-yellow bodywork, an ivory roof and whitewall tires.', .78, .23],
  bench: ['Civic Square bench', 'Street furniture', 'Cedar slats and curved iron arms by the fountain.', .55, .29],
  pickup: ['Orchard pickup', 'Transport', 'Two-tone enamel, chrome trim and a timber bed.', .83, .29],
  freight: ['Cedar Valley Express', 'Transport', 'A parcel van with a sunrise crest on its side.', -.91, .22],
  bicycle: ['Market bicycle', 'Transport', 'A wicker basket, fresh bread and a brass bell.', -.36, .19],
  lantern: ['Main Street lantern', 'Street furniture', 'Fluted ironwork and a gilded finial. The game adds the light.', .39, .08],
  planter: ['Window garden', 'Street furniture', 'A flower arrangement for the diner entrance.', -.38, .28],
  marquee: ['Diner marquee', 'Shopfront', 'Hand-bent lettering in a porcelain and brass frame.', -.21, .1],
  awning: ['Striped awning', 'Shopfront', 'Eleven canvas panels with a scalloped valance.', -.35, .34],
  cornice: ['Limestone cornice', 'Shopfront', 'Carved brackets and dentils below a copper cap.', .35, -.04],
};

const order = Object.keys(catalogue);
const rank = id => order.includes(id) ? order.indexOf(id) : order.length;
const names = (await readdir(models)).filter(f => f.endsWith('.glb')).map(f => f.slice(0, -4));
names.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
if (!names.length) throw Error('Export the Blender models before building the viewer.');
const entries = await Promise.all(names.map(async id => {
  const [title, category, caption, yaw, elevation] = catalogue[id] ?? [id, 'Cedar Valley', '', .5, .2];
  const file = await readFile(join(models, id + '.glb'));
  return { id, title, category, caption, yaw, elevation, data: file.toString('base64') };
}));

// This function runs in the standalone page. esbuild includes the renderer,
// loaders and camera controls in the same script, with no requests at runtime.
async function studio() {
  const $ = id => document.getElementById(id);
  const entries = JSON.parse($('models').textContent);
  const lineup = new THREE.Group();
  const positions = {
    arcvan: [-.264, -.046, .93], glider: [.327, .075, -.84], stride: [.053, .307, -.28],
  };
  if (Object.keys(positions).every(id => entries.some(entry => entry.id === id))) {
    entries.splice(3, 0, { id:'lineup', title:'Fleet lineup', category:'Scale comparison',
      caption:'Stride stands 1.78 m tall. The Glider is 4.49 m long and the Arc spans 6.17 m.',
      yaw:0, elevation:.17 });
  }
  const scene = new THREE.Scene();
  const canvas = $('viewport');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const camera = new THREE.PerspectiveCamera(32, 1, .02, 80);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = .14;
  controls.autoRotateSpeed = 1.15;
  controls.minDistance = .42;
  controls.maxDistance = 20;

  // Fixed lighting keeps the shadows stable as the viewer orbits.
  const key = new THREE.DirectionalLight(0xffefd0, 2.35);
  key.position.set(-3, 5, 3);
  const rim = new THREE.DirectionalLight(0xffd198, 2.65);
  rim.position.set(2, 3, -4);
  const fill = new THREE.DirectionalLight(0xd0ecff, 1.05);
  fill.position.set(4, 1, 2);
  scene.add(new THREE.HemisphereLight(0xfff8ee, 0xe7bf9e, 1.36), key, rim, fill);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 2, far: 11 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -.0004;
  key.shadow.normalBias = .004;
  key.shadow.radius = 4;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(8, 8),
    new THREE.ShadowMaterial({ color: 0x4c3426, opacity: .17, depthWrite: false }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  const stamp = document.createElement('canvas');
  stamp.width = stamp.height = 128;
  const ctx = stamp.getContext('2d');
  const gradient = ctx.createRadialGradient(64,64,0,64,64,64);
  gradient.addColorStop(0, '#fff');
  gradient.addColorStop(.6, '#ffffff88');
  gradient.addColorStop(1, '#ffffff00');
  ctx.fillStyle = gradient;
  ctx.fillRect(0,0,128,128);
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(1,1), new THREE.MeshBasicMaterial({
    color: 0x553b26, map: new THREE.CanvasTexture(stamp), transparent: true, opacity: .33, depthWrite: false,
  }));
  shade.rotation.x = -Math.PI/2;
  scene.add(shade, ground);

  const loader = new GLTFLoader();
  const material = new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0x585047, shininess: 32 });
  const counter = n => String(n).padStart(2, '0');
  let selected = -1, walk = false, distance = 0;
  function fit(entry) {
    const { yaw, elevation, model } = entry;
    // Fit the visible silhouette. A rotated bounding box leaves a lot of
    // empty space above the truck hood and around the edge of the planter.
    camera.position.set(Math.sin(yaw) * Math.cos(elevation), Math.sin(elevation), Math.cos(yaw) * Math.cos(elevation));
    camera.lookAt(0, 0, 0);
    const slope = Math.tan(camera.fov * Math.PI / 360) * (entry.id === 'lineup' ? .93 : .815);
    const rotation = camera.quaternion.clone().invert();
    const p = new THREE.Vector3();
    let distance = 0;
    model.updateMatrixWorld();
    model.traverse(obj => {
      if (!obj.isMesh || obj.userData.contact) return;
      const { position } = obj.geometry.attributes;
      for (let i = 0; i < position.count; i++) {
        obj.getVertexPosition(i, p).applyMatrix4(obj.matrixWorld).applyQuaternion(rotation);
        distance = Math.max(distance, p.z + Math.max(Math.abs(p.x) / camera.aspect, Math.abs(p.y)) / slope);
      }
    });
    camera.position.multiplyScalar(distance);
  }
  function render() {
    ground.visible = camera.position.y > ground.position.y;
    shade.visible = ground.visible && !(lineup.parent && lineup.visible);
    renderer.render(scene, camera);
  }

  // Render real thumbnails from the same geometry as the large preview.
  renderer.setSize(196, 144, false);
  camera.aspect = 196 / 144;
  camera.updateProjectionMatrix();
  for (const [i, entry] of entries.entries()) {
    let model = lineup;
    let bytes = 0;
    if (entry.id !== 'lineup') {
      const buffer = Uint8Array.from(atob(entry.data), c => c.charCodeAt(0)).buffer;
      delete entry.data;
      bytes = buffer.byteLength;
      const { scene: loaded } = await loader.parseAsync(buffer, '');
      if (entry.id === 'stride') entry.rig = newStride(loaded);
      else if (peopleNames.includes(entry.id)) entry.rig = newPerson(loaded, entry.id);
      if (positions[entry.id]) {
        // Preserve the actual game scale before normalizing individual models.
        const [x, z, yaw] = positions[entry.id];
        const copy = entry.rig ? newStride(loaded).root : loaded.clone();
        copy.position.set(x, 0, z);
        copy.rotation.y = yaw;
        lineup.add(copy);
      }
      model = entry.rig?.root ?? loaded;
    }
    const bounds = new THREE.Box3().setFromObject(model, true);
    const size = bounds.getSize(new THREE.Vector3());
    const scale = 2 / Math.max(size.x, size.y, size.z);
    model.scale.multiplyScalar(scale);
    model.position.copy(bounds.getCenter(new THREE.Vector3())).multiplyScalar(-scale);
    entry.floor = -size.y * scale / 2;
    if (model === lineup) {
      // Centre the group optically, allowing for the courier in the foreground.
      entry.floor += .065;
      model.position.y += .065;
    }
    let triangles = 0;
    model.traverse(obj => {
      if (!obj.isMesh) return;
      obj.material = material;
      obj.castShadow = obj.receiveShadow = true;
      const { index, attributes } = obj.geometry;
      if (obj.userData.overviewIndices) {
        const paint = attributes.color;
        for (let k = 0; k < paint.count; k++) {
          const ao = paint.getW(k);
          paint.setXYZW(k, paint.getX(k) * ao, paint.getY(k) * ao, paint.getZ(k) * ao, 1);
        }
      }
      triangles += (index || attributes.position).count / 3;
    });
    if (model === lineup) {
      // Individual footprints share the soft contact texture. Don't include
      // the transparent border when fitting the camera to the three meshes.
      for (const item of model.children) {
        const courier = item.getObjectByProperty('isSkinnedMesh', true);
        const dims = item.getObjectByProperty('isMesh', true).geometry.boundingBox.getSize(new THREE.Vector3());
        const footprint = shade.clone();
        footprint.userData.contact = true;
        footprint.material = shade.material.clone();
        footprint.material.opacity = .59;
        footprint.position.set(0,.0005,0);
        footprint.scale.set(dims.x * (courier ? 1.7 : 1.55), dims.z * (courier ? 2 : 1.55), 1);
        item.add(footprint);
      }
    }
    entry.size = size.multiplyScalar(scale);
    entry.model = model;
    entry.stats = model === lineup ? '3 models at game scale' :
      triangles.toLocaleString('en-US') + ' triangles   ·   ' + Math.round(bytes / 1024) + ' KB';
    scene.add(model);
    fit(entry);
    ground.position.y = shade.position.y = entry.floor;
    shade.scale.set(size.x * 1.35, size.z * 1.5, 1);
    render();
    model.visible = false;

    const button = entry.button = document.createElement('button');
    const icon = new Image();
    icon.alt = '';
    icon.src = canvas.toDataURL();
    const label = document.createElement('span');
    label.textContent = entry.title;
    button.append(icon, label);
    button.onclick = () => select(i);
    $('assets').append(button);
  }

  function spin(on) {
    controls.autoRotate = on;
    $('spin').setAttribute('aria-pressed', String(on));
    $('spinLabel').textContent = on ? 'Stop' : 'Spin';
  }
  function home() {
    spin(false);
    // Clear the inertia of a previous drag before applying the saved pose.
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
    fit(entries[selected]);
    controls.update();
    render();
  }
  function select(i) {
    selected = (i + entries.length) % entries.length;
    const entry = entries[selected];
    for (const item of entries) {
      item.model.visible = item === entry;
      item.button.setAttribute('aria-pressed', String(item === entry));
    }
    entry.button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    $('name').textContent = entry.title;
    $('note').textContent = entry.caption;
    $('stats').textContent = entry.stats;
    $('index').textContent = counter(selected + 1) + ' / ' + counter(entries.length) + '    •    ' + entry.category;
    const { size } = entry;
    ground.position.y = shade.position.y = entry.floor;
    shade.scale.set(size.x * 1.35, size.z * 1.5, 1);
    $('walk').hidden = !entry.rig;
    distance = 0;
    entry.rig?.pose(0, 0);
    setWalk(false);
    renderer.shadowMap.needsUpdate = true;
    home();
  }
  renderer.shadowMap.enabled = true;
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  function resize() {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (selected >= 0) home();
  }
  resize();
  const initial = entries.findIndex(entry => '#' + entry.id === location.hash);
  select(Math.max(0, initial));
  $('status').hidden = true;
  new ResizeObserver(resize).observe(canvas);
  $('prev').onclick = () => select(selected - 1);
  $('next').onclick = () => select(selected + 1);
  function setWalk(on) {
    walk = on;
    $('walk').setAttribute('aria-pressed', String(on));
    $('walk').textContent = on ? 'Pause' : 'Walk';
  }
  $('walk').onclick = () => setWalk(!walk);
  $('home').onclick = () => {
    setWalk(false);
    distance = 0;
    entries[selected].rig?.pose(0, 0);
    renderer.shadowMap.needsUpdate = true;
    home();
  };
  $('spin').onclick = () => spin(!controls.autoRotate);
  $('in').onclick = () => controls.dollyIn(.82);
  $('out').onclick = () => controls.dollyOut(.82);
  controls.addEventListener('start', () => spin(false));
  controls.addEventListener('change', render);
  window.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') select(selected - 1);
    if (e.key === 'ArrowRight') select(selected + 1);
    if (e.key === 'Home') home();
  });
  let last = 0;
  function tick(now) {
    const dt = Math.min((now - last) / 1000, .1);
    if (walk) {
      distance += dt * .14;
      entries[selected].rig.pose(distance, 1, now / 1000);
      renderer.shadowMap.needsUpdate = true;
    }
    if (!controls.update(dt) && walk) render();
    last = now;
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

const result = await build({
  stdin: {
    resolveDir: root,
    contents: `import * as THREE from 'three';
      import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
      import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
      import { newStride } from './src/render/stride.js';
      import { newPerson } from './src/render/people.js';
      import { peopleNames } from './src/render/models.js';
      (${studio})().catch(err => {
        console.error(err);
        document.getElementById('status').textContent = 'The 3D preview needs WebGL 2. Open this file in a browser with graphics acceleration.';
      });`,
  },
  bundle: true, write: false, minify: true, format: 'iife', target: 'es2022',
});

const modules = join(root, 'node_modules');
const font = async name => (await readFile(join(modules, '@fontsource-variable', name, 'files', name + '-latin-wght-normal.woff2'))).toString('base64');
const licenses = await Promise.all(['three', '@fontsource-variable/dm-sans', '@fontsource-variable/fraunces']
  .map(pkg => readFile(join(modules, pkg, 'LICENSE'), 'utf8')));
const icons = {
  prev: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', out: 'M5 12h14', in: 'M5 12h14M12 5v14',
  home: 'M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5 M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  spin: 'M15 19c4.2-.6 7-2.3 7-5 0-3.4-4.5-6-10-6S2 10.6 2 14c0 2.4 2.6 4 6.5 4.8M9 5l4 3-4 3',
  cube: 'M12 2 2.8 7v10l9.2 5 9.2-5V7L12 2Zm0 20V12m-9-5 9 5 9-5M7 4.7l9 5',
};
const icon = name => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
const action = (id, label) => `<button id="${id}" aria-label="${label}" title="${label}">${icon(id)}</button>`;
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>AfterSight · Model Studio</title>
<style>
@font-face{font-family:DM;font-weight:100 1000;src:url(data:font/woff2;base64,${await font('dm-sans')}) format('woff2')}
@font-face{font-family:Fraunces;font-weight:100 900;src:url(data:font/woff2;base64,${await font('fraunces')}) format('woff2')}
:root{--ink:#103d3d;--paper:#fffbf1;--line:#123e4425;--copper:#9b5024;--muted:#4d615b}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{background:var(--paper);color:var(--ink);font:15px/1.4 DM,sans-serif;margin:0;height:100vh;height:100dvh;display:grid;grid-template-rows:auto minmax(0,1fr)}
header,nav,.toolbar,.title,.brand,.sectionTitle{display:flex;align-items:center}
header{justify-content:space-between;padding:14px clamp(20px,3.1vw,56px);background:var(--ink);color:var(--paper)}
.brand{gap:11px;font:740 28px/1 Fraunces,Georgia,serif;letter-spacing:-1.4px}
.brand span{font:520 15px DM,sans-serif;letter-spacing:.02em;border-left:1px solid #fffbf159;margin-left:7px;padding-left:18px;color:#f9e4c1}
header small,#index,.sectionTitle{font-weight:760;font-size:12px;letter-spacing:.13em;text-transform:uppercase}
header small{color:#f7bd7d}
main{display:grid;grid-template-columns:minmax(0,1fr) clamp(252px,22vw,348px);min-height:0}
section{display:grid;grid-template-rows:auto minmax(0,1fr) auto;min-width:0;min-height:0;background:radial-gradient(ellipse at 46% 38%,#fffdf7 10%,#f7f0df 71%,#e9deca)}
.title{justify-content:space-between;padding:clamp(20px,4vh,44px) clamp(22px,3.2vw,60px) 0;gap:8px}
#index{color:var(--copper);white-space:pre}
h1{font:670 clamp(32px,3.2vw,60px)/1.12 Fraunces,Georgia,serif;letter-spacing:-.045em;margin:6px 0 0}
p{margin:0}#note{margin-top:6px;color:var(--muted)}
nav{gap:8px}
button{display:inline-flex;align-items:center;justify-content:center;border:none;min-width:44px;min-height:44px;color:var(--ink);cursor:pointer;font:660 15px DM,sans-serif;touch-action:manipulation;border-radius:30px;background:transparent;padding:0 10px}
nav button{background:#fffdf6;border:1px solid var(--line);width:46px;height:46px}
button:hover{background:#f7e5cc}button:focus-visible{outline:3px solid #dd9248;outline-offset:2px}
.preview{min-height:0;position:relative}#viewport{display:block;width:100%;height:100%;cursor:grab;touch-action:none}#viewport:active{cursor:grabbing}
#status{position:absolute;inset:45% 10% auto;text-align:center}
footer{display:grid;justify-items:center;gap:12px;padding:0 14px clamp(20px,3.6vh,40px)}
.toolbar{background:var(--paper);border:1px solid var(--line);padding:5px;box-shadow:0 8px 27px #103d3d14;border-radius:32px;gap:3px}
#walk[hidden]{display:none}#walk{background:#ffe4c4;min-width:65px}#walk[aria-pressed=true]{background:#ffcc98}
#spin{gap:7px;padding:0 16px;background:var(--ink);color:white}#spin[aria-pressed=true]{background:var(--copper)}
#home{position:relative;margin-left:6px}#home:before{content:'';background:var(--line);height:24px;width:1px;position:absolute;left:-5px}
.hint,#stats{font-size:13px;color:var(--muted)}
#stats{font-variant-numeric:tabular-nums;position:absolute;left:clamp(22px,3.2vw,60px);bottom:clamp(20px,3.6vh,40px)}
aside{border-left:1px solid var(--line);display:grid;grid-template-rows:auto minmax(0,1fr);padding:24px 14px 8px;min-height:0}
.sectionTitle{gap:10px;margin:0 11px 15px}.sectionTitle svg{color:var(--copper)}
#assets{overflow:auto;overscroll-behavior:contain;padding:5px;scrollbar-width:thin;scrollbar-color:#adbaac transparent}
#assets button{width:100%;justify-content:start;text-align:left;gap:12px;border-radius:14px;line-height:1.18;margin-bottom:6px;padding:6px 9px;min-height:60px;font-size:14px}
#assets button[aria-pressed=true]{background:var(--ink);color:var(--paper)}
#assets img{width:clamp(68px,6vw,94px);aspect-ratio:196/144;object-fit:contain;background:#f2e9d7;border-radius:9px}
#assets button[aria-pressed=true] img{background:#ffebc6}
@media(max-width:1100px){#stats{position:static}footer{gap:7px}}
@media(max-width:800px){
main{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto}
header{padding:12px 18px}.brand{font-size:23px;gap:8px}.brand span{font-size:14px;padding-left:13px;margin-left:5px}
header small,.sectionTitle{display:none}
aside{display:block;padding:6px 8px max(6px, env(safe-area-inset-bottom));border:0;border-top:1px solid var(--line)}
#assets{display:flex;gap:5px;scroll-snap-type:x proximity}
#assets button{flex:0 0 108px;display:grid;grid-template-rows:53px 30px;justify-items:center;gap:4px;padding:5px 4px;margin:0;text-align:center;font-size:12px;scroll-snap-align:center}
#assets img{width:100%;height:53px}
.title{padding:18px 18px 0;align-items:start}.title h1{font-size:clamp(23px,5.9vw,32px);margin-top:4px}
#index{font-size:10px}nav{gap:4px}nav button{width:44px;height:44px}
#note{font-size:13px}footer{padding-bottom:13px}
}
@media(max-width:370px){.toolbar{gap:0}#spin{padding:0 9px}#walk{min-width:56px;padding:0 6px}#home{margin-left:2px}}
@media(max-height:685px){header{padding-block:7px}.title{padding-top:12px}#note,.hint{display:none}footer{padding-bottom:8px}h1{font-size:27px}}
@media(max-height:500px) and (orientation:landscape){
main{grid-template-columns:minmax(0,1fr) 180px;grid-template-rows:minmax(0,1fr)}
header,.hint,#note,#stats,.sectionTitle{display:none}body{grid-template-rows:minmax(0,1fr)}
aside{display:grid;grid-template-rows:minmax(0,1fr);padding:5px}
#assets{display:block}#assets button{display:flex;padding:4px;gap:8px;text-align:left;font-size:12px}
#assets img{width:55px;height:44px}h1{font-size:22px}#index{font-size:9px}
}
</style></head>
<body>
<header>
  <div class="brand"><svg aria-hidden="true" width="36" height="36" viewBox="0 0 36 36"><circle cx="18" cy="18" r="17" fill="#ffce92"/>
  <circle cx="24" cy="12" r="6" fill="#fff8d9"/><path fill="#276c64" d="M3 23 13 10 23 21 29 15 34 23Q31 34 18 34 7 34 3 23"/>
  <path fill="#123e44" d="M4 24Q14 18 22 23T33 24Q28 34 18 34 9 34 4 24"/><path stroke="#ffce92" fill="none" d="M4 24Q14 18 22 23T33 24"/></svg>
  AfterSight<span>Model Studio</span></div><small>Cedar Valley</small>
</header>
<main>
  <section aria-label="Model preview">
    <div class="title">
      <div aria-live="polite"><div id="index"></div><h1 id="name"></h1><p id="note"></p></div>
      <nav aria-label="Change model">${action('prev','Previous model')}${action('next','Next model')}</nav>
    </div>
    <div class="preview">
      <canvas id="viewport" aria-label="Interactive 3D model"></canvas>
      <p id="status" role="status">Opening the studio…</p>
    </div>
    <footer>
      <div class="toolbar">
        <button id="walk" hidden aria-pressed="false">Walk</button>
        <button id="spin" aria-pressed="false">${icon('spin')} <span id="spinLabel">Spin</span></button>
        ${action('out','Zoom out')}${action('in','Zoom in')}${action('home','Reset view')}
      </div>
      <p class="hint">Drag to orbit · Scroll or pinch to zoom</p><p id="stats"></p>
    </footer>
  </section>
  <aside aria-label="Choose a model"><div class="sectionTitle">${icon('cube')} Collection</div><div id="assets"></div></aside>
</main>
<script type="application/json" id="models">${JSON.stringify(entries).replaceAll('<','\\u003c')}</script>
<script>${result.outputFiles[0].text.replaceAll('</script', '<\\/script')}</script>
<!-- ${licenses.join('\n').replaceAll('--', '—')} -->
</body>
</html>`;
await mkdir(join(root, 'shots/blender'), { recursive:true });
await writeFile(destination, html);
console.log('Created', destination, 'with', names.length, 'models and', Buffer.byteLength(html), 'bytes.');
