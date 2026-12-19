import {
  DataTexture, Float32BufferAttribute, IcosahedronGeometry, LinearFilter, LinearMipmapLinearFilter,
} from 'three';
import { createRng, hash2 } from '../sim/rng.js';
import { GRID_SIZE } from '../sim/town.js';
import { MeshBuilder, Z_SCALE, shadeHex } from './shared3d.js';

const TAU = Math.PI * 2;
const unit = new IcosahedronGeometry(1);
const faces = unit.attributes.position.array;
unit.dispose();

// Shared faceted shape for river stones, clumps of leaves and shrubs. Keeping
// the shaded underside in the mesh gives each clump depth even in overcast light.
export function clump(b, x, y, z, rx, ry, rz, color, bend = 0) {
  const p = i => [x + rx * faces[i] + bend * faces[i + 1], y + ry * faces[i + 1], z + rz * faces[i + 2]];
  const shade = shadeHex(color, 0.82);
  const start = b.pos.length;
  for (let i = 0; i < faces.length; i += 9) {
    b.addTriRaw(p(i), p(i + 3), p(i + 6), faces[i + 1] + faces[i + 4] + faces[i + 7] < -0.3 ? shade : color);
  }
  // Blend face and surface normals for softer rounded forms without
  // tessellating thousands of extra triangles along the bank and canopy.
  for (let i = 0; i < faces.length; i++) {
    b.norm[start + i] = b.norm[start + i] * 0.36 + faces[i] * 0.64;
    b.col[start + i] *= 1 + faces[i - i % 3 + 1] * 0.17;
  }
}

export function createTrunkGeo() {
  const b = new MeshBuilder();
  b.addCylinder(0, 0, 0.044, 0.018, 0, 0.355, '#754027', 7, true);
  for (let i = 0; i < b.pos.length; i += 3) {
    const light = 0.54 + 2.3 * b.pos[i + 1] + 0.29 * hash2(Math.floor(i / 27), 3);
    b.col[i] *= light;
    b.col[i + 1] *= light;
    b.col[i + 2] *= light;
  }
  for (let i = 0; i < 3; i++) {
    const a = i * TAU / 3;
    const x = Math.cos(a), z = Math.sin(a);
    b.addBeam([0, 0, 0.166 + i * 0.027], [x * 0.117, z * 0.117, 0.338 + i * 0.014], 0.014, '#684432', true);
    const root = [0.084 * x, 0.001, 0.084 * z];
    const knee = [x * 0.03, 0.082, z * 0.03];
    b.addTriRaw(root, [x * 0.025 - z * 0.025, 0, z * 0.025 + x * 0.025], knee, '#67412f');
    b.addTriRaw(knee, [x * 0.025 + z * 0.025, 0, z * 0.025 - x * 0.025], root, '#795037');
  }
  return b.build();
}

// One procedural atlas, shared by every tree including the courtyard trees.
// Paint leaves into clustered sprays and needles along individual twigs.
// Mipmaps preserve the larger light/dark shapes when a branch is a few pixels.
export function foliageMap() {
  const n = 128;
  const data = new Uint8Array(n * n * 8);
  const rng = createRng(91537);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i + 1] = data[i + 2] = 187;
  }
  function brush(x, y, rx, ry, angle, light) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const r = Math.max(rx, ry);
    const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(2 * n - 1, x + r);
    for (let j = Math.max(0, Math.floor(y - r)); j <= Math.min(n - 1, y + r); j++) {
      for (let i = x0; i <= x1; i++) {
        const u = ((i - x) * c + (j - y) * s) / rx;
        const v = ((j - y) * c - (i - x) * s) / ry;
        if (u * u + v * v > 1) continue;
        const k = (j * n * 2 + i) * 4;
        const gleam = Math.min(255, Math.max(35, light + v * 31));
        data[k] = Math.min(255, gleam * (0.72 + gleam / 800));
        data[k + 1] = gleam;
        data[k + 2] = gleam * (1.06 - gleam / 1250);
        data[k + 3] = 255;
      }
    }
  }

  brush(64, 64, 43, 43, 0, 106);
  for (let i = 0; i < 98; i++) {
    const a = i * 2.4, distance = 49 * Math.sqrt(rng());
    const x = 64 + Math.cos(a) * distance, y = 64 + Math.sin(a) * distance;
    const r = 6 + rng() * 7;
    const light = 112 + rng() * 93 + y * 0.35;
    brush(x, y, r, r, 0, light - 52);
    for (let k = 0; k < 17; k++) {
      const lx = x + (rng() - 0.5) * r * 1.56;
      const ly = y + (rng() - 0.5) * r * 1.56;
      brush(lx, ly, 2.3 + rng() * 3.4, 1.45 + rng() * 1.7, rng() * Math.PI,
        light + (ly - y) * 5 + rng() * 64 - 22);
    }
  }
  // The tip of each cedar bough is at the foot of its UV square.
  brush(192, 81, 22, 52, 0, 105);
  for (let j = 0; j < 25; j++) {
    const t = j / 24;
    for (const side of [-1, 1]) {
      const width = (12 + 42 * Math.sin(t * 1.93)) * (0.74 + rng() * 0.26);
      const y = 19 + t * 107, d = Math.min(y - 6, 16 + rng() * 12);
      const tone = 104 + rng() * 83;
      for (let k = 0; k <= 12; k++) {
        const f = k / 12;
        const x = 192 + side * f * width;
        brush(x, y - Math.pow(f, 1.25) * d, 10 - f * 3, 3 + rng() * 2.8,
          -side * (0.53 + rng() * 0.58), tone + 55 * f + 28 * rng());
      }
    }
  }
  const map = new DataTexture(data, n * 2, n);
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

// Bow a leafy spray around a branch. Each has its own outward direction,
// curvature and light-catching surface, with no camera-dependent rotation.
function spray(b, uv, x, y, z, angle, pitch, width, length, tint, pine) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const h = Math.sin(pitch), d = Math.cos(pitch);
  const norm = [d * c, h, d * s];
  const horizontal = [s, 0, -c];
  const vertical = [-h * c, d, -h * s];
  const points = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]];
  const vertices = points.map(([u, v], i) => [x, y, z].map((p, k) =>
    p + horizontal[k] * u * width + vertical[k] * v * length +
    (i === 4 ? norm[k] * width * (pine ? 0.23 : 0.61) : 0)));
  for (let i = 0; i < 4; i++) {
    const indices = [i, (i + 1) % 4, 4];
    let p = b.pos.length;
    b.addTriRaw(vertices[indices[0]], vertices[indices[1]], vertices[4], tint);
    for (const id of indices) {
      const [u, v] = points[id];
      uv.push((pine ? 0.75 : 0.25) + u * 0.246, 0.5 + v * 0.496);
      const light = pine ? 1.24 - v * 0.54 : 1.39 + v * 0.72;
      for (let k = 0; k < 3; k++) {
        b.norm[p + k] = norm[k] + (u * horizontal[k] + v * vertical[k]) * (pine ? 0.36 : 0.69);
        b.col[p + k] *= light * (k === 0 && !pine ? 1.09 : 1);
      }
      p += 3;
    }
  }
}

export function createPineCrownGeo() {
  const b = new MeshBuilder(), uv = [];
  // Narrow leader, long descending lower branches and warm sunlit tips.
  const tiers = [
    [9, 0.288, 0.14, 0.46, '#91b4ac'],
    [8, 0.247, 0.26, 0.56, '#acc9b7'],
    [8, 0.213, 0.39, 0.665, '#cad7ad'],
    [7, 0.162, 0.51, 0.757, '#d7e5bd'],
    [6, 0.117, 0.64, 0.833, '#e6efb0'],
    [5, 0.069, 0.74, 0.91, '#fff6a1'],
  ];
  const rng = createRng(510);
  // A narrow heart keeps the trunk shaded as the tips fall away.
  b.addCylinder(0, 0, 0.127, 0, 0.216, 0.867, '#7e908b', 7, true);
  while (uv.length / 2 < b.pos.length / 3) uv.push(0.25, 0.5);
  for (const [n, radius, base, top, tint] of tiers) {
    for (let i = 0; i < n; i++) {
      const a = base * 33 + TAU * (i + rng() * 0.22) / n;
      const r = radius * (0.78 + 0.24 * rng());
      const y = base + rng() * 0.057;
      const pitch = Math.atan2(r, top - y);
      spray(b, uv, Math.cos(a) * r * 0.46, (top + y) / 2, Math.sin(a) * r * 0.46,
        a, pitch, r * 0.59, Math.hypot(r, top - y) * 0.52,
        shadeHex(tint, 0.84 + rng() * 0.2), true);
    }
  }
  const geo = b.build();
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  return geo;
}

export function createLeafCrownGeo() {
  const b = new MeshBuilder(), uv = [];
  const rng = createRng(3281);
  clump(b, 0, 0.447, 0, 0.192, 0.166, 0.191, '#b2bd9c');
  while (uv.length / 2 < b.pos.length / 3) uv.push(0.25, 0.5);
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4;
    const rad = 0.124 + rng() * 0.057;
    const spread = 0.185 - i * 0.013;
    const x = Math.cos(a) * spread;
    const z = Math.sin(a) * spread;
    const y = 0.354 + i * 0.018 + rng() * 0.04;
    const tint = i < 3 ? '#a3beaa' : i < 7 ? '#eaf0cc' : '#fffcd7';
    for (const side of [-1, 0, 1]) {
      const yaw = a + side * 1.4;
      const pitch = side ? rng() * 0.46 : 0.88 + 0.5 * rng();
      spray(b, uv, x, y, z, yaw, pitch, rad * 1.17, rad * 0.92, tint, false);
    }
  }
  const geo = b.build();
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  return geo;
}

export function pickPineColor(season, seed) {
  if (season === 'winter') return seed > 0.5 ? '#c8dedb' : '#92b3b2';
  return seed > 0.7 ? '#24736a' : seed > 0.36 ? '#447750' : '#2f674d';
}

export function pickBroadleafColor(season, seed) {
  if (season === 'winter') return '#dcecf2';
  if (season === 'autumn') return seed > 0.6 ? '#f8c748' : seed > 0.28 ? '#f59f31' : '#df5a34';
  if (season === 'spring' && seed < 0.39) return seed < 0.24 ? '#ff9fb0' : '#fff0ca';
  return seed > 0.84 ? '#67953c' : seed > 0.69 ? '#c3bc32' : seed > 0.5 ? '#89a32d' : '#729538';
}

const blooms = ['#fff9e1', '#ffc132', '#ffa9aa', '#fffcef', '#ffcf52'];
const leaves = ['#648135', '#8ab339', '#96ac42', '#b7c74a'];

// Leaves fan out from a common root. The same geometry with a larger
// height and narrower spread becomes a reed bed at the waterline.
export function tuft(b, rng, x, y, z, height, count, winter = false) {
  const angle = rng() * TAU;
  for (let i = 0; i < count; i++) {
    const a = angle + i * 2.4;
    const dx = Math.cos(a), dz = Math.sin(a);
    const h = height * (0.52 + rng() * 0.48);
    const d = Math.min(0.075, height * 0.84) * rng();
    const w = Math.min(0.013, height * 0.2);
    b.addTriRaw([x + dz * w, y, z - dx * w], [x - dz * w, y, z + dx * w],
      [x + dx * d, y + h, z + dz * d], winter ? '#cfbe89' : leaves[i % 4]);
  }
}

function bloom(b, x, y, z, h, color) {
  const tip = y + h;
  const core = [x, tip, z];
  b.addTriRaw([x - 0.004, y, z], [x + 0.004, y, z], core, '#698230');
  const r = 0.024;
  const offset = (x + z) * 28;
  // Cup the petals around the stem to catch the light from above.
  for (let i = 0; i < 4; i++) {
    const a = offset + i * Math.PI / 2;
    const dx = Math.cos(a) * r, dz = Math.sin(a) * r;
    b.addTriRaw(core, [x + dx - dz * 0.66, tip + 0.006, z + dz + dx * 0.66],
      [x + dx + dz * 0.66, tip + 0.013, z + dz - dx * 0.66], color);
  }
  b.addTriRaw([x - 0.007, tip + 0.002, z], [x, tip + 0.011, z + 0.003],
    [x + 0.007, tip + 0.003, z], '#efa624');
}

export function meadow(b, tile, season, trail) {
  const { u, v, elev, seed } = tile;
  const winter = season === 'winter';
  const rng = createRng(seed * 1e8);
  const y = elev * Z_SCALE;
  const trailSide = trail?.side ?? 0;
  const meadowX = fx => !trailSide ? fx : u + 0.5 + trailSide * (0.13 + 0.48 * (fx - u - 0.5));
  for (let i = 0; i < (winter ? 3 : 11); i++) {
    const x = u + 0.08 + rng() * 0.84;
    const z = v + 0.08 + rng() * 0.84;
    tuft(b, rng, meadowX(x), y, z, 0.036 + rng() * 0.04, 4, winter);
  }
  const patches = winter ? 0 : seed < 0.33 ? 2 : 1;
  for (let i = 0; i < patches; i++) {
    const x = u + 0.19 + rng() * 0.62;
    const z = v + 0.19 + rng() * 0.62;
    const tint = blooms[Math.floor(rng() * blooms.length)];
    for (let k = 0; k < 10; k++) {
      const fx = meadowX(x + (rng() - 0.5) * 0.3);
      const fz = z + (rng() - 0.5) * 0.22;
      const h = 0.035 + rng() * 0.05;
      tuft(b, rng, fx, y, fz, h * 0.7, 3);
      bloom(b, fx, y, fz, h, k % 4 ? tint : '#fff5c1');
    }
    // Tiny clover florets trail away from the main wildflower clump.
    const drift = createRng((seed + i) * 1e7);
    for (let k = 0; k < 14; k++) {
      const a = drift() * 2 * Math.PI;
      const fx = meadowX(x + Math.cos(a) * (0.14 + drift() * 0.13));
      const fz = z + Math.sin(a) * (0.06 + drift() * 0.09);
      if (fx < u + 0.02 || fx > u + 0.98) continue;
      const r = 0.009 + drift() * 0.014;
      b.addTriRaw([fx, y, fz], [fx - r, y + r * 1.3, fz + r], [fx + r, y + r * 2, fz + r], '#8eab3b');
      b.addTriRaw([fx - r, y + r * 1.3, fz + r], [fx + r, y + r * 2, fz + r],
        [fx, y + r * 1.8, fz - r], k % 3 ? tint : '#fffef1');
    }
  }
  if (!trail && (seed < 0.16 || (elev > 0 && seed > 0.57))) {
    const x = u + 0.24 + rng() * 0.5;
    const z = v + 0.24 + rng() * 0.5;
    const r = 0.08 + 0.07 * rng();
    clump(b, x, y, z, r, r * 0.73, r * 0.86, winter ? '#e0e0d3' : '#a59b83', -0.03);
    clump(b, x + r, y, z + 0.056, r * 0.6, r * 0.42, r * 0.45, '#908976');
    tuft(b, rng, x - r, y, z + 0.028, 0.09, 7, winter);
  }
}

// Deliberately stop short of the middle of each frontage to leave the
// pedestrian approach, door swing, and view through shop windows open.
export function borderGarden(b, tile, season, originX, originZ, alongZ) {
  const rng = createRng(tile.seed * 1e7);
  const y = tile.elev * Z_SCALE;
  const winter = season === 'winter';
  const tint = blooms[Math.floor(rng() * blooms.length)];
  for (let i = 0; i < 4; i++) {
    const x = originX + (alongZ ? 0 : i * 0.061);
    const z = originZ + (alongZ ? i * 0.061 : 0);
    const h = 0.039 + rng() * 0.037;
    clump(b, x, y + 0.015, z, 0.056, h, 0.053, winter ? '#c4d6bd' : i % 2 ? '#629331' : '#477d3e');
    if (!winter) {
      for (let k = 0; k < 3; k++) {
        bloom(b, x + rng() * 0.058 - 0.029, y + h * 0.61, z + rng() * 0.06 - 0.03, 0.046, tint);
      }
    }
  }
}

export function growCrops(b, tile, season) {
  const { u, v, lot, elev } = tile;
  if (lot.archetype === 'greenhouse' || lot.condition === 'parched' || season === 'winter') return;
  const rng = createRng(tile.seed * 1e7);
  const grain = season === 'autumn' || (lot.seed > 0.38 && lot.condition !== 'vibrant');
  const y = (elev + 0.12) * Z_SCALE;
  for (let i = 0; i < 4; i++) {
    const z = v + 0.19 + i * 0.2;
    for (let k = 0; k < 11; k++) {
      const x = u + 0.152 + k * 0.069;
      const h = 0.04 + rng() * 0.034;
      if (grain) {
        for (const side of [-1, 1]) {
          const a = x + (rng() - 0.5) * 0.053, c = z + side * 0.025;
          const lean = 0.012 + (rng() - 0.5) * 0.026;
          const ear = [a + lean, y + h * (0.75 + 0.25 * rng()), c + 0.009 * side];
          const root = [a, y - 0.003, c];
          b.addTriRaw([a - 0.009, y, c], [a + 0.008, y, c], ear, '#d79728');
          b.addTriRaw(root, ear, [a + lean - 0.035, y + h * 0.74, c - 0.026 * side], '#d9ad30');
          b.addTriRaw(root, [a + lean + 0.026, y + h * 0.56, c - 0.014 * side], ear, '#e9c04a');
          const head = [ear[0] + 0.007, ear[1] + 0.027, ear[2]];
          for (const d of [-1, 1]) {
            b.addTriRaw(ear, [ear[0] + 0.011 * d, ear[1] + 0.011, ear[2] + 0.007],
              head, d > 0 ? '#ffdb68' : '#f5be3a');
          }
        }
      } else {
        // Wide curled leaves overlap into a lush row. The paired lighter
        // folds pick up the same warm light as the ears of grain.
        for (let j = 0; j < 5; j++) {
          const angle = (k + j * 2.4);
          const dx = Math.cos(angle), dz = Math.sin(angle);
          const root = [x, y, z];
          const tip = [x + dx * 0.064, y + h * 0.67, z + dz * 0.064];
          const l = [x + dx * 0.027 - dz * 0.031, y + h, z + dz * 0.027 + dx * 0.031];
          const r = [x + dx * 0.027 + dz * 0.031, y + h, z + dz * 0.027 - dx * 0.031];
          b.addTriRaw(root, l, tip, j % 2 ? '#5a9635' : '#538931');
          b.addTriRaw(root, tip, r, j % 2 ? '#95c747' : '#6db542');
        }
        if (i % 2 === 1 && k % 2) bloom(b, x, y, z, h, '#ffd13f');
      }
    }
  }
}

// The strata meet exactly at each corner. Vary the height and inset of each
// seam independently, then bevel the outer faces into irregular sandstone.
export function cutaway(b, n, bottom, inset) {
  const layers = [
    [-0.42, 0, '#875639'], [-0.88, 0.028, '#c68751'],
    [-1.63, 0.07, '#ca945f'], [-2.29, 0.116, '#a56747'],
    [-3.05, 0.19, '#8c5d4b'], [-3.67, 0.245, '#69534e'],
    [bottom, inset],
  ];
  const count = n * 2;
  for (let side = 0; side < 4; side++) {
    function point(i, row, depth = 0, vertical = 0) {
      const [height, edge] = layers[row];
      const id = (side * count + i) % (count * 4);
      const d = edge + depth;
      const outer = row === 0 || row === layers.length - 1;
      const y = (height + (outer ? 0 : (hash2(id, row) - 0.5) * 0.318)) * Z_SCALE + vertical;
      const pos = i / count * (n - d * 2) + d + (i && i < count ? (hash2(id, row, 29) - 0.5) * 0.22 : 0);
      if (side === 0) return [pos, y, n - d];
      if (side === 1) return [n - d, y, n - pos];
      if (side === 2) return [n - pos, y, d];
      return [d, y, pos];
    }
    for (let row = 0; row < layers.length - 1; row++) {
      for (let i = 0; i < count; i++) {
        const tint = shadeHex(layers[row][2], 0.86 + hash2(side * count + i, row, 56) * 0.23);
        const hi = shadeHex(tint, 1.14);
        const a = point(i, row), c = point(i + 1, row);
        const d = point(i, row + 1), e = point(i + 1, row + 1);
        const relief = -0.011 - hash2(i, row, side) * 0.034;
        const l = point(i, row, relief, -0.027), r = point(i + 1, row, relief, -0.027);
        const f = point(i, row + 1, relief, 0.034), g = point(i + 1, row + 1, relief, 0.034);
        b.addQuadRaw(l, r, c, a, hi);
        b.addQuadRaw(f, g, r, l, tint);
        b.addQuadRaw(d, e, g, f, shadeHex(tint, 0.69));
        b.addQuadRaw(d, f, l, a, tint, 0.75);
        b.addQuadRaw(g, e, c, r, tint, 0.84);
      }
    }
  }
  const y = bottom * Z_SCALE;
  const a = inset, c = n - inset;
  b.addQuadRaw([a, y, a], [c, y, a], [c, y, c], [a, y, c], '#2c2934');
}

export function verge(b, tile, side, tint, winter) {
  const { u, v, elev } = tile;
  const rng = createRng(tile.seed * 1e7);
  const y = elev * Z_SCALE;
  const pos = (t, d, h) => {
    if (side === 'north') return [u + t, y + h, v - d];
    if (side === 'south') return [u + t, y + h, v + 1 + d];
    if (side === 'west') return [u - d, y + h, v + t];
    return [u + 1 + d, y + h, v + t];
  };
  for (let i = 0; i < 16; i++) {
    const t = i / 16;
    const h = 0.032 + 0.078 * rng();
    const color = shadeHex(tint, 0.97 + rng() * 0.25);
    b.addTriRaw(pos(t, 0.003, 0), pos(t + 0.073, 0.003, 0), pos(t + 0.025, 0.012, -h), color);
    const [x, py, z] = pos(t + 0.029, -0.019, 0);
    tuft(b, rng, x, py, z, h * 0.63, 4, winter);
  }
}

// Shade the floor by world position, not by lot. A little extra occlusion
// around trunks and the base of the ridge helps anchor them to the ground.
export function meadowSurface(b, tile, color, trees, firstTree) {
  const { u, v, elev, lot } = tile;
  const grassland = !lot || ['woods', 'meadow', 'bank'].includes(lot.archetype);
  const steps = grassland ? 4 : 1;
  const start = b.pos.length;
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < steps; j++) {
      const x = u + i / steps, z = v + j / steps;
      b.addGroundQuad(x, z, x + 1 / steps, z + 1 / steps, elev, color);
    }
  }
  for (let k = start; k < b.pos.length; k += 3) {
    const x = b.pos[k], d = b.pos[k + 2];
    const light = 0.80 + hash2(x * 4, d * 4, 23) * 0.25 +
      0.19 * Math.sin(x * 3.7 + Math.sin(d * 4.4) + d * 1.4);
    let shadow = 1;
    for (let i = firstTree; i < trees.length; i++) {
      const t = trees[i];
      const distance = (x - t.x) ** 2 + (d - t.z) ** 2;
      shadow *= 1 - Math.max(0, 0.36 - distance * 3.26);
    }
    b.col[k] *= light * shadow;
    b.col[k + 1] *= (0.22 + light * 0.63) * shadow;
    b.col[k + 2] *= (1.47 - light * 0.47) * shadow;
  }
}

export function ridgeStones(b, tile, dx, dz, bottom, winter) {
  const { u, v, elev } = tile;
  const y = elev * Z_SCALE;
  const rng = createRng((u + v * GRID_SIZE) * 1021 + dx * 3 + dz);
  for (let i = 0; i < 6; i++) {
    const t = (i + 0.5) / 6;
    const x = u + 0.5 + dx * 0.492 - dz * (t - 0.5);
    const z = v + 0.5 + dz * 0.492 + dx * (t - 0.5);
    const r = 0.095 + rng() * 0.071;
    clump(b, x, (y + bottom) / 2, z, r, (y - bottom) * 0.62 + 0.015, r * 0.83,
      winter ? '#c8d0c1' : i % 2 ? '#989279' : '#b0a086', 0.038);
    tuft(b, rng, x - dx * 0.073, y, z - dz * 0.073, 0.077, 8, winter);
  }
}
