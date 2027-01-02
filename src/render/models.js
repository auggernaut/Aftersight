import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Mesh, MeshBasicMaterial, MeshLambertMaterial } from 'three';

// The editable Blender files stay offline. Each GLB contains one indexed,
// vertex-painted mesh. The geometry lives across seasonal and lot rebuilds.
export const buildingNames = ['bungalow', 'craftsman', 'victorian', 'townhall', 'schoolhouse', 'schoolwing',
  'clinic', 'clinicwing', 'pharmacy', 'machineshop', 'railshed', 'barn', 'serverhall',
  'bookshop', 'bikeshop', 'grocer', 'hardware', 'diner'];
export const peopleNames = ['dale', 'rosa', 'tessa', 'jaylen', 'mei', 'priya', 'neighbor',
  'neighbor_curls', 'neighbor_beanie', 'neighbor_bun', 'neighbor_hardhat'];
export const modelNames = [...peopleNames, ...buildingNames, 'awning', 'bicycle', 'cornice', 'lantern', 'freight', 'marquee', 'pickup', 'planter',
  'glider', 'arcvan', 'stride', 'hauler', 'cooperative', 'courier', 'parcel', 'scout', 'kestrel', 'service', 'repair',
  'sedan', 'workbot', 'partner', 'bench'];
export const models = {};
const loader = new GLTFLoader();
const paint = new MeshLambertMaterial({ vertexColors: true });
const neon = new MeshBasicMaterial({ vertexColors: true });

export async function readModel(bytes, name) {
  const { scene } = await loader.parseAsync(bytes, '');
  const rigged = name === 'stride' || peopleNames.includes(name);
  const model = rigged ? scene.getObjectByProperty('isSkinnedMesh', true) : scene.children[0];
  const geometry = model?.geometry;
  if (scene.children.length !== 1 || !model?.isMesh || !geometry.index ||
      !geometry.hasAttribute('color') || !geometry.hasAttribute('normal')) {
    throw new Error('Expected a single indexed, vertex-painted Blender mesh');
  }
  if (rigged) {
    if (!model.skeleton || !geometry.hasAttribute('skinWeight')) throw Error('Missing skin for ' + name);
    return scene;
  }
  if (buildingNames.includes(name)) {
    const n = model.userData.overviewIndices;
    if (!Number.isInteger(n) || n <= 0 || n % 3 || n > geometry.index.count) {
      throw Error('Missing building overview for ' + name);
    }
    geometry.userData.overviewIndices = n;
    geometry.computeBoundingBox();
  }
  model.material.dispose();
  return geometry;
}

// Keep the close-up characters off the title screen's critical path.
export async function loadModels(names = modelNames) {
  await Promise.all(names.map(async name => {
    try {
      const url = new URL(`assets/models/${name}.glb`, document.baseURI);
      const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error(String(response.status));
      models[name] = await readModel(await response.arrayBuffer(), name);
    } catch (error) {
      // A missing export should leave the original procedural prop in place.
      console.warn('Could not load ' + name, error);
    }
  }));
}

const yaw = { south: 0, east: Math.PI / 2, north: Math.PI, west: -Math.PI / 2 };

export function placeShopModel(b, f, name, x, depth, height, angle = 0) {
  if (!b.shopGroup || !models[name]) return false;
  const obj = new Mesh(models[name], name === 'marquee' ? neon : paint);
  obj.name = 'Diner ' + name;
  obj.position.set(...f.raw(x, depth, height));
  obj.rotation.y = yaw[f.face] + angle;
  b.shopGroup.add(obj);
  return true;
}
