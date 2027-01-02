// Build the pavement and its paint together. All distances here are fractions
// of one map tile, measured from the outside edge of a block.
import {
  BufferGeometry, CanvasTexture, Float32BufferAttribute, Mesh, MeshBasicMaterial,
  SRGBColorSpace,
} from 'three';
import { GRID_SIZE, isRoadTile, WEST_CITY, EAST_CITY } from '../sim/town.js';

const CURB = 0.145;
const ROAD = 0.015;
const PAVEMENT = 0.054;
const PAINT = ROAD + 0.005;

function links(u, v, town) {
  return [
    isRoadTile(u, v - 1, town),
    isRoadTile(u + 1, v, town) || u === GRID_SIZE - 1,
    isRoadTile(u, v + 1, town),
    isRoadTile(u - 1, v, town) || u === 0,
  ];
}

export function streetElevation(tile, x, z, town) {
  if (tile.kind === 'bridge') return (Math.min(z, 1 - z) < 0.206 ? PAVEMENT : ROAD);
  const [n, e, s, w] = links(tile.u, tile.v, town);
  const sideX = x < CURB || x > 1 - CURB;
  const sideZ = z < CURB || z > 1 - CURB;
  const raised = (sideX && sideZ) || (x < CURB && !w) || (x > 1 - CURB && !e)
    || (z < CURB && !n) || (z > 1 - CURB && !s);
  // The single elevated street at the ridge gate ramps down to Ridge Road.
  return (tile.elev * (1 - x) + (raised ? PAVEMENT : ROAD));
}

export function buildStreet(b, tile, town, verticalScale) {
  const { u, v, elev } = tile;
  const start = b.pos.length;
  const road = links(u, v, town);
  const junction = (road[0] || road[2]) && (road[1] || road[3]);
  const main = v === 8;
  const asphalt = main ? '#52545f' : '#5f6067';
  const curbStone = '#9b9180';
  b.addGroundQuad(u, v, u + 1, v + 1, ROAD, asphalt);

  const surfaces = b.streetRanges ??= [];
  surfaces.push([start, b.pos.length, 1]);

  // Rotate the same local strip around the four edges. Leave all four
  // corners walkable even at a four-way intersection.
  for (let i = 0; i < 4; i++) {
    const point = (a, d) => {
      if (i === 0) return [u + a, v + d];
      if (i === 1) return [u + 1 - d, v + a];
      if (i === 2) return [u + 1 - a, v + 1 - d];
      return [u + d, v + 1 - a];
    };
    function strip(a, d, width, depth, h, color, block = false) {
      const [x, z] = point(a, d);
      const [xx, zz] = point(a + width, d + depth);
      const rect = [Math.min(x, xx), Math.min(z, zz), Math.max(x, xx), Math.max(z, zz)];
      const first = b.pos.length;
      if (block) b.addBox(...rect, 0, h, color);
      else b.addGroundQuad(...rect, h, color);
      surfaces.push([first, b.pos.length, h < PAVEMENT ? 1 : 2]);
    }
    strip(0, 0, CURB, CURB, PAVEMENT, curbStone, true);
    strip(0.003, 0.003, CURB - 0.006, CURB - 0.006, PAVEMENT + 0.003, '#d2c4ae');
    if (!road[i]) {
      strip(CURB, 0, 1 - 2 * CURB, CURB, PAVEMENT, curbStone, true);
      const slab = (1 - 2 * CURB) / 4;
      for (let k = 0; k < 4; k++) {
        strip(CURB + k * slab + 0.002, 0, slab - 0.004, CURB - 0.018, PAVEMENT + 0.003,
          k % 3 ? '#d5cbbb' : '#cfc2b1');
      }
      strip(CURB, CURB, 1 - 2 * CURB, 0.023, PAINT, '#464d59');
      if ((u + v + i) % 5 === 0) {
        strip(0.27, CURB, 0.1, 0.045, PAINT + 0.002, '#3d4451');
        for (let k = 0; k < 5; k++) strip(0.28 + k * 0.019, CURB, 0.006, 0.042, PAINT + 0.004, '#7d8383');
      }
    } else if (junction) {
      for (let k = 0; k < 6; k++) strip(0.183 + k * 0.114, 0.035, 0.069, 0.117, PAINT, '#f4f1e6');
      // Ochre tactile paving on the ends of each marked crossing.
      for (const a of [0.104, 0.86]) strip(a, 0.046, 0.035, 0.09, PAVEMENT + 0.006, '#e9ae56');
    } else if (main) {
      for (const a of [0.473, 0.512]) strip(a, 0, 0.015, 0.5, PAINT, '#ffd069');
    } else {
      strip(0.488, 0.135, 0.024, 0.23, PAINT, '#d2d7d7');
    }
  }

  if (elev) {
    for (let i = start; i < b.pos.length; i += 3) {
      b.pos[i + 1] += (1 - (b.pos[i] - u)) * elev * verticalScale;
    }
    for (const z of [v, v + 1]) {
      b.addTriRaw([u, 0, z], [u, elev * verticalScale, z], [u + 1, 0, z], '#817867');
    }
  }
}

export function buildBridge(b, u, v) {
  const start = b.pos.length;
  b.addBox(u, v + 0.04, u + 1, v + 0.96, -0.12, ROAD, '#565d6b', { top: '#565d6b' });
  for (const a of [0.473, 0.512]) b.addGroundQuad(u, v + a, u + 1, v + a + 0.015, PAINT, '#ffd069');
  (b.streetRanges ??= []).push([start,b.pos.length,1]);
  for (const side of [-1, 1]) {
    const rail = v + 0.5 + side * 0.43;
    const walk = v + 0.5 + side * 0.373;
    b.addBox(u, walk - 0.079, u + 1, walk + 0.079, ROAD, PAVEMENT, '#d4c7ad');
    for (const x of [u + 0.075, u + 0.925]) {
      b.addBox(x - 0.046, rail - 0.04, x + 0.046, rail + 0.04, -0.44, -0.1, '#9a968c');
    }
    for (let i = 0; i <= 8; i++) {
      const x = u + 0.02 + 0.12 * i;
      b.addBox(x - 0.009, rail - 0.009, x + 0.009, rail + 0.009, PAVEMENT, 0.45, '#38515c');
    }
    b.addBox(u, rail - 0.016, u + 1, rail + 0.016, 0.43, 0.47, '#49958f');
    b.addBox(u, rail - 0.011, u + 1, rail + 0.011, 0.15, 0.18, '#38515c');
  }
}

export function buildLamp(b, lights, x, z, env, ornate = false) {
  const { corpStreets, muniFiber, darkSky, dusk } = env;
  const pole = corpStreets ? '#38334a' : '#29404a';
  const trim = corpStreets ? '#9b52f5' : muniFiber ? '#29a882' : '#d6a550';
  const glow = corpStreets ? '#d19eff' : darkSky ? '#ffaa3b' : '#ffdb73';
  // Cast-iron ribs and a warm core inside opal glass.
  const glass = dusk ? glow : '#ffebc9';
  lights.addCylinder(x, z, 0.032, 0.036, 1.345, 1.385, glass, 8);
  lights.addCylinder(x, z, 0.036, 0.042, 1.385, 1.49, dusk ? '#fff2bd' : '#fffae4', 8);
  lights.addCylinder(x, z, 0.042, 0.044, 1.49, 1.535, glass, 8);
  if (!ornate) {
    b.addCylinder(x, z, 0.029, 0.022, 0.025, 0.195, pole, 7);
    b.addCylinder(x, z, 0.033, 0.031, 0.054, 0.086, '#25323b', 8);
    b.addCylinder(x, z, 0.014, 0.01, 0.19, 1.34, pole, 12);
    for (const y of [0.09, 0.17, 0.21, 0.78, 1.11, 1.19, 1.32]) {
      const r = y < 0.2 ? 0.032 : y < 0.6 ? 0.024 : 0.018;
      b.addCylinder(x, z, r, r * 0.94, y, y + 0.014, y < 0.8 ? '#6d5844' : trim, 10);
    }
    b.addCylinder(x, z, 0.022, 0.02, 0.19, 0.216, trim, 7);
    b.addCylinder(x, z, 0.017, 0.017, 1.24, 1.255, trim, 8);
    b.addCylinder(x, z, 0.015, 0.038, 1.27, 1.33, pole, 8);
    b.addCylinder(x, z, 0.038, 0.038, 1.33, 1.345, trim, 8);
    for (const i of [1,3,5,7]) {
      const c = Math.cos(i*Math.PI/4), s = Math.sin(i*Math.PI/4);
      b.addBeam([x+c*0.033,z+s*0.033,1.336], [x+c*0.046,z+s*0.046,1.54], 0.0022, pole);
    }
    b.addCylinder(x, z, 0.054, 0.054, 1.535, 1.55, pole, 8);
    b.addCylinder(x, z, 0.053, 0.036, 1.55, 1.596, pole, 8);
    b.addCylinder(x, z, 0.036, 0.01, 1.596, 1.627, pole, 8);
    b.addCylinder(x, z, 0.012, 0, 1.627, 1.685, trim, 8);
  }
  if (corpStreets || muniFiber) lights.addBox(x - 0.025, z - 0.025, x + 0.025, z + 0.025, 0.72, 0.91, trim);
}

// One small texture and one draw call for both highway portals and all street blades.
const NAMES = ['Main St', 'Oak St', 'Maple St', 'Cross Ave', 'Mill St', 'River Rd', 'Ridge Rd',
  WEST_CITY, EAST_CITY, 'Cedar Valley'];
export function streetSignsMaterial() {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 96 * NAMES.length;
  const c = canvas.getContext('2d');
  c.fillStyle = '#164544';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  NAMES.forEach((name, i) => {
    c.strokeStyle = '#e3bc81';
    c.lineWidth = 4;
    c.strokeRect(7, i * 96 + 7, 370, 82);
    c.fillStyle = '#fff9ec';
    c.font = 'bold 61px Georgia, serif';
    c.fillText(name, 192, i * 96 + 51, 338);
  });
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return new MeshBasicMaterial({ map });
}

export function buildStreetSigns(b, signs, material) {
  const pos = [], uv = [];
  for (const sign of signs) {
    const { y, alongZ, name, back = name, size = 0.205 } = sign;
    const half = size / 2;
    // Each blade projects into its own street. The post sits at the very
    // end of the frame so neither the letters nor shop signs get crossed.
    const x = sign.x + (!alongZ && size < 0.4 ? half : 0);
    const z = sign.z + (alongZ && size < 0.4 ? half : 0);
    // Hang each street blade from the pole above eye level. Leave passage
    // beneath the signs and center the larger highway signs on the gantry.
    const lift = size < 0.4 ? 0.023 : 0;
    const depth = size < 0.4 ? 0.008 : 0.016;
    const a = alongZ ? depth : half;
    const d = alongZ ? half : depth;
    b.addBox(x - a, z - d, x + a, z + d, y + lift - half / 4, y + lift + half / 4, '#24554e', { rawY: true });
    for (const side of [-1, 1]) {
      const idx = NAMES.indexOf(side === 1 ? name : back);
      const h = half / 4;
      for (const [i, j] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]) {
        const delta = side * i * half;
        pos.push(x + (alongZ ? side * (depth+0.001) : delta), y + lift + j * h, z + (alongZ ? -delta : side * (depth+0.001)));
        uv.push((i + 1) * 0.5, 1 - (idx + 0.5 - j * 0.49) / NAMES.length);
      }
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  return new Mesh(geo, material);
}
