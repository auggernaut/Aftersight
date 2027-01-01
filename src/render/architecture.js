import { BufferAttribute, BufferGeometry, Color, LOD, Mesh, Vector3 } from 'three';
import { models } from './models.js';
import { SHARED_LAMBERT_VC, Z_SCALE } from './shared3d.js';

// Local +Z faces the entrance. Order favors Main Street on corner parcels.
const directions = [[0, 1], [0, -1], [1, 0], [-1, 0]];
const shops = {
  'Morales Hardware': 'hardware', 'Cedar Valley Diner': 'diner', 'Main St. Books': 'bookshop',
  'Sunnyside Grocer': 'grocer', 'Bluebird Bike & Repair': 'bikeshop',
};

export function buildingFor(lot) {
  if (lot.level < 1 || lot.condition === 'boarded' || lot.phase === 'constructing' ||
      lot.phase === 'teardown' || ['empty', 'ruin', 'vacant_weeds'].includes(lot.condition)) return;
  if (lot.role === 'tech_plateau') {
    return [
      'ridge_observatory',
      'geothermal_vault',
      'geothermal_gas_vault',
      'inference_solar_hub',
      'inference_evap_hub',
      'district_heat_hub',
      'evap_materials_annex',
    ].includes(lot.archetype)
      ? undefined
      : 'serverhall';
  }
  // Keep the construction, closures and policy upgrades specific to their
  // existing simulation states, including the Gazette and rooftop panels.
  if (lot.level > 2 || lot.solar || lot.newsroom || lot.pharmacyAnnex || lot.climateSolar || lot.medicDronePad) return;
  switch (lot.archetype) {
    case 'shop': return shops[lot.label];
    case 'cottage': return 'bungalow';
    case 'duplex':
      if (lot.label?.includes('Bungalow')) return 'bungalow';
      if (lot.label?.includes('Duplex')) return 'victorian';
      return lot.slotIndex % 3 === 1 ? 'victorian' : 'craftsman';
    case 'town_hall': return lot.slotIndex === 0 ? 'townhall' : undefined;
    case 'school_base': return lot.slotIndex === 0 ? 'schoolhouse' : 'schoolwing';
    case 'clinic_small': return lot.slotIndex === 0 ? 'clinic' : 'clinicwing';
    case 'pharmacy_coop': return 'pharmacy';
    case 'machine_shop': return 'machineshop';
    case 'rail_shed': return 'railshed';
    case 'barn': return 'barn';
  }
}

function facing(name, town, u, v) {
  if (['townhall', 'serverhall', 'diner', 'clinicwing', 'pharmacy'].includes(name)) return directions[0];
  const road = directions.find(([x, z]) => town.get(u + x, v + z)?.kind === 'road');
  if (road) return road;
  return directions.find(([x, z]) => {
    const t = town.get(u + x, v + z);
    return t?.kind === 'grass' || t?.lot?.role === 'farm_field' || !t?.lot?.level && t?.kind === 'lot';
  }) || directions[0];
}

// Match the artist's swatches before applying contact shadows. Repaint only
// the siding and roofing, leaving flowers, brass and trim untouched.
const palettes = {
  bungalow: [
    [[0x5daea9,0x71b9b0,0x69b6ab,0x64ada7,0x6ab5b1], [0xe9b264,0x93b1c9,0xf0c6ae]],
    [[0x984936,0x803d35,0xbe5d3d,0xd0704c,0xc76342,0xcd6543], [0x465870,0x753f37,0x396769]],
  ],
  victorian: [
    [[0xba646c,0xdc8383,0xcc757c,0xd57b81,0xd88281], [0x78a6b9,0xe5ab65,0xb591b1]],
    [[0x492e48,0x342c42,0x624560,0x68506b,0x734f68,0x6a4968], [0x394b61,0x417274,0x424258]],
  ],
  craftsman: [
    [[0x506750,0x66805c,0x74895f,0x5f7756,0x6e8359], [0xb46643,0x597e99,0xcc9d57]],
    [[0x493c3b,0x342f36,0x70544a,0x735a4f,0x685049,0x72544b], [0x4e5163,0x964938,0x374e4d]],
  ],
  barn: [[[0xb53832,0xd55039,0x902929], [0x963735,0xb15235,0x8e3539]]],
  railshed: [[[0xd39c55], [0xc77b54]], [[0x397163], [0x42687c]]],
  machineshop: [[[0xaf5940,0xd47856,0x924638], [0x985c46]], [[0xe17238], [0x39747c]]],
  serverhall: [[[0x3b4250,0x4d5669,0x686f82], [0xd3d4bf]], [[0xb25cff], [0x25a87e]]],
};

const glass = new Set([0x234968, 0x436786, 0x628caa, 0x91b7c2]);
const masonry = new Set([0xbc5f40, 0xc47150, 0xe4b279, 0xebb568, 0xdfc99d,
  0xbd6d4c, 0x9e4235, 0xaf5940, 0xd47856, 0x924638, 0xe1835c]);
const windows = new Set([0xffed9d, 0xffefbb, 0xffce79, 0xffe29a]);
const catalogue = new WeakMap();

function edition(name, variant) {
  const source = models[name];
  if (!catalogue.has(source)) catalogue.set(source, new Map());
  const cache = catalogue.get(source);
  if (cache.has(variant)) return cache.get(variant);
  const tint = new Map();
  if (variant) {
    for (const [swatches, options] of palettes[name]) {
      const hue = new Color(options[variant - 1]);
      const mid = new Color(swatches[1] ?? swatches[0]);
      const light = mid.r + mid.g + mid.b;
      for (const key of swatches) {
        const c = new Color(key);
        tint.set(key, hue.clone().multiplyScalar((c.r + c.g + c.b) / light));
      }
    }
  }
  const paint = source.attributes.color;
  const colors = new BufferAttribute(new Float32Array(paint.count * 3), 3);
  const finish = new BufferAttribute(new Uint8Array(paint.count), 1);
  const c = new Color();
  for (let i = 0; i < paint.count; i++) {
    const key = c.fromBufferAttribute(paint, i).getHex();
    const rgb = tint.get(key) ?? c;
    const visibility = paint.getW(i);
    colors.setXYZ(i, rgb.r * visibility, rgb.g * visibility, rgb.b * visibility);
    finish.setX(i, glass.has(key) ? 1 : masonry.has(key) ? 2 : windows.has(key) ? 3 : 0);
  }

  // One set of GPU buffers. Blender sorted the whole parts visible at town
  // scale first, so a shorter draw range removes only the fine detailing.
  function geometry(count) {
    const g = new BufferGeometry();
    g.setIndex(source.index);
    g.setAttribute('position', source.attributes.position);
    g.setAttribute('normal', source.attributes.normal);
    g.setAttribute('color', colors);
    g.setAttribute('finish', finish);
    g.setDrawRange(0, count);
    g.boundingBox = source.boundingBox;
    return g;
  }
  const pair = [geometry(source.index.count), geometry(source.userData.overviewIndices)];
  cache.set(variant, pair);
  return pair;
}

function paintIndex(name, lot, u, v) {
  if (name === 'serverhall') return Number(['shared', 'coop'].includes(lot.owner));
  if (name === 'machineshop' || name === 'railshed') return lot.slotIndex % 2;
  if (!palettes[name]) return 0;
  return (u + 2*v + Math.floor(lot.slotIndex / 3)) % 4;
}

export function placeBuilding(b, ground, tile, town, env) {
  const { u, v, lot, elev } = tile;
  const name = buildingFor(lot);
  if (!name || !models[name]) return;
  const [dx, dz] = facing(name, town, u, v);
  const [near, far] = edition(name, paintIndex(name, lot, u, v));
  const material = b.facades?.building ?? SHARED_LAMBERT_VC;
  const lod = new LOD();
  lod.name = 'Architecture ' + name;
  lod.position.set(u + .5, elev * Z_SCALE, v + .5);
  lod.rotation.y = Math.atan2(dx, dz);
  if (name === 'serverhall' && lot.level >= 3) lod.scale.y = 2.45 / 1.85;
  const collider = new Mesh(far, material);
  lod.addLevel(new Mesh(near, material), 0);
  lod.addLevel(collider, 4.6, .08);
  b.shopGroup.add(lod);
  lod.updateMatrixWorld(true);
  const bounds = near.boundingBox.clone().applyMatrix4(lod.matrixWorld);
  const home = lot.role === 'residential';
  const yard = env.season === 'winter' ? '#d4d9cf' : home ? '#86af63' : '#bfad71';
  const pad = home || name === 'barn' ? yard :
    name === 'machineshop' || name === 'railshed' ? '#a8a193' : '#c9c3b6';
  ground.addGroundQuad(u + .012, v + .012, u + .988, v + .988, elev + .009, pad);
  if (lot.role === 'commercial' && name !== 'diner' && b.facades) {
    // The glow sits just inside the window frames and below the awnings.
    // Project from each pendant bank across the merchandise and onto the curb.
    const point = (x, y, z) => [u + .5 + dz*x + dx*z, elev * Z_SCALE + y, v + .5 - dx*x + dz*z];
    const light = b.facades.pools;
    for (const center of [-.218, .218]) {
      const l = center - .17, r = center + .17;
      light.panel([point(l,.03,.31), point(r,.03,.31), point(r,.29,.31), point(l,.29,.31)],
        env.dusk > .2 ? '#b46526' : '#713612');
      if (env.dusk > .2) {
        light.panel([point(l,.008,.57), point(r,.008,.57), point(r,.008,.25), point(l,.008,.25)], '#b26a2a');
      }
    }
  }
  if (name === 'bikeshop' && models.bicycle) {
    const bike = new Mesh(models.bicycle, SHARED_LAMBERT_VC);
    bike.name = 'Bluebird display bicycle';
    bike.position.set(-.217, .005, .46);
    bike.scale.setScalar(.8);
    lod.add(bike);
  }
  collider.userData = { u, v, role: lot.role, archetype: lot.archetype,
    label: lot.label, isSolid: true, bounds };
  return { u, v, name, front: [dx, dz], baseY: lod.position.y, heightY: bounds.max.y - lod.position.y,
    bounds, mesh: collider, isSolid: true };
}

// Fit the building's projected silhouette, including the spire and porch,
// between the sky and the street info card. Run only on focus changes.
export function frameBuilding(meta, eye, target, aspect) {
  const mesh = meta.mesh;
  const positions = mesh.geometry.attributes.position;
  const point = new Vector3();
  const forward = target.clone().sub(eye).setY(0);
  const distance = forward.length();
  forward.normalize();
  const right = new Vector3(-forward.z, 0, forward.x);
  let high = -Infinity, low = Infinity, width = 0;
  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld).sub(eye);
    const depth = Math.max(.01, point.dot(forward));
    high = Math.max(high, point.y / depth);
    low = Math.min(low, point.y / depth);
    width = Math.max(width, Math.abs(point.dot(right)) / depth);
  }
  const top = Math.atan(high), bottom = Math.atan(low);
  const pitch = bottom + (top - bottom) * .455;
  target.y = eye.y + distance * Math.tan(pitch);
  const vertical = (top - bottom) / .755;
  const horizontal = 2 * Math.atan(width / (.89 * aspect));
  return Math.min(86, Math.max(30, Math.max(vertical, horizontal) * 180 / Math.PI));
}
