import { Color } from 'three';
import { createRng, hash2 } from '../sim/rng.js';
import { GRID_SIZE } from '../sim/town.js';
import { Z_SCALE, mixColorHex, shadeHex } from './shared3d.js';
import { clump, tuft } from './valleyLife3d.js';

const rockColors = ['#c5b299', '#9c8070', '#958d79', '#d2b890', '#8a807b'];
const WATER_Y = -0.35 * Z_SCALE;

// A dry shelf of sand above a darker line of wet gravel. Sample the
// shoreline in world space so the profile joins across tile boundaries.
// Keep the navigable channel and the water plane under boats unchanged.
function exposedBank(b, edge, drought, startTurn, endTurn) {
  let prev;
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const [x, , z] = edge(t, 0, WATER_Y);
    const grain = hash2(x * 8, z * 8, 271);
    // Leave room for the stern to swing out at both freight landings.
    const landing = Math.min(Math.abs(z - 0.5), Math.abs(z - 16.2));
    const taper = Math.min(0.18 + 6 * landing ** 2, startTurn ? t * 2 : 1, endTurn ? (1 - t) * 2 : 1);
    const reach = (0.055 + 0.03 * drought) * taper *
      (0.73 + 0.19 * Math.sin(z * 4 + x * 9) + 0.08 * grain);
    const row = [
      edge(t, 0, WATER_Y + reach * 0.31),
      edge(t, reach * 0.7, WATER_Y + reach * 0.08),
      edge(t, reach, WATER_Y - 0.003),
    ];
    if (prev) {
      b.addQuadRaw(prev[0], prev[1], row[1], row[0], '#e1bc83', 0.92 + 0.12 * grain);
      b.addQuadRaw(prev[1], prev[2], row[2], row[1], '#a78360', 0.91 + 0.15 * grain);
    }
    prev = row;
  }
}

// World-space color variations continue across the tile seams. Slow changes
// in depth sit behind the smaller, faster flashes of moving reflected light.
export function riverSurface(b, detail, town, u, v, color, season, drought = 0) {
  const water = (x, z) => {
    const t = town.get(x, z);
    return !t || t.kind === 'water' || t.kind === 'bridge';
  };
  const w = !water(u - 1, v), e = !water(u + 1, v);
  const n = !water(u, v - 1), s = !water(u, v + 1);
  const shallows = new Color(mixColorHex(color, '#a0fcd6', 0.43));
  const channel = new Color(shadeHex(color, 0.69));
  const tint = new Color();
  const start = b.pos.length;
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 6; j++) {
      const x = u + i / 8, z = v + j / 6;
      b.addGroundQuad(x, z, x + 1 / 8, z + 1 / 6, -0.35, color);
    }
  }
  // Continuous vertex tints across facets and tile boundaries. Shadow
  // against the bank, then a pale turquoise lip just out from the rocks.
  for (let k = start; k < b.pos.length; k += 3) {
    const x = b.pos[k], z = b.pos[k + 2];
    const depth = Math.min(w ? x - u : 1, e ? u + 1 - x : 1, n ? z - v : 1, s ? v + 1 - z : 1);
    const light = 0.37 + 0.21 * Math.sin(x * 11 + Math.cos(z * 6)) +
      0.12 * Math.sin(z * 19 - x * 5) + 0.16 * hash2(Math.round(x * 8), Math.round(z * 6));
    const shore = 0.22 * Math.exp(-((depth - 0.183) ** 2) * 115);
    tint.copy(channel).lerp(shallows, depth <= 0.02 ? 0.005 : light + shore);
    tint.toArray(b.col, k);
  }
  // Short, broken seams of froth curl in the current. Faint smaller
  // eddies stay visible between the animated flashes of reflected light.
  if (detail && town.get(u, v)?.kind !== 'bridge') {
    const rng = createRng((v * GRID_SIZE + u) * 1831);
    const light = mixColorHex(color, '#e6ffed', 0.52);
    const inset = drought * 0.04;
    for (let i = 0; i < 7 - drought; i++) {
      const x = u + 0.18 + inset + rng() * (0.64 - inset * 2);
      const z = v + 0.12 + inset + rng() * (0.74 - inset * 2);
      const turn = n || s ? 0.88 : (rng() - 0.5) * 0.4;
      const d = 0.052 + rng() * 0.079;
      const point = (k, side) => {
        const offset = (k - 1.5) * d * 0.55;
        const r = 0.027 * Math.sin(k * 1.5 + i) + side * (k === 1 || k === 2 ? 0.009 : 0.002);
        return [x + r * Math.cos(turn) + offset * Math.sin(turn), WATER_Y + 0.002,
          z + offset * Math.cos(turn) - r * Math.sin(turn)];
      };
      for (let k = 0; k < 3; k++) {
        detail.addQuadRaw(point(k, -1), point(k + 1, -1), point(k + 1, 1), point(k, 1),
          i % 3 === 1 && k === 1 ? '#dcfff5' : light);
      }
    }
  }
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (water(u + dx, v + dz)) continue;
    const neighbor = town.get(u + dx, v + dz);
    const top = neighbor.elev * Z_SCALE;
    const edge = (t, depth, h) => [
      u + 0.5 + dx * (0.5 - depth) - dz * (t - 0.5), h,
      v + 0.5 + dz * (0.5 - depth) + dx * (t - 0.5),
    ];
    b.addQuadRaw(edge(0, 0, WATER_Y), edge(1, 0, WATER_Y), edge(1, 0, top), edge(0, 0, top), '#766552');
    if (!detail) continue;

    // Keep the inside of a bend open for the turn of a long barge,
    // and tuck stones under the bank where the kayakers paddle.
    const startTurn = water(u + dx + dz, v + dz - dx);
    const endTurn = water(u + dx - dz, v + dz + dx);
    if (drought) {
      exposedBank(detail, edge, drought, startTurn || !water(u + dz, v - dx), endTurn || !water(u - dz, v + dx));
    }
    if (neighbor.kind === 'road' || neighbor.lot?.archetype === 'science_lab') continue;
    const rng = createRng((u + GRID_SIZE * v) * 142 + dx * 3 + dz);
    for (let i = 0; i < 6; i++) {
      if ((i === 0 && startTurn) || (i === 5 && endTurn)) continue;
      const t = (i + 0.5) / 6;
      const boulder = rng() < 0.39;
      const r = boulder ? 0.147 + rng() * 0.077 : 0.063 + rng() * 0.08;
      const [x, y, z] = edge(t, boulder ? -0.036 : 0.001, WATER_Y + 0.047);
      const wide = r * (0.84 + rng() * 0.4);
      const narrow = Math.min(boulder ? 0.109 : 0.068, r * 0.83);
      clump(detail, x, y, z, dx ? narrow : wide, r, dx ? wide : narrow,
        rockColors[Math.floor(rng() * rockColors.length)], (rng() - 0.5) * 0.035);
      const [px, py, pz] = edge(t + 0.053, 0.049, WATER_Y + 0.001);
      clump(detail, px, py, pz, 0.022, 0.026, 0.021, '#a99885');
      if (i % 2 === 0) {
        const [mx, my, mz] = edge(t, -0.025, top);
        tuft(detail, rng, mx, my, mz, 0.04 + 0.045 * rng(), 8, season === 'winter');
      }

      // Slender wakes curl around the exposed stones.
      const offset = 0.09 + drought * 0.02 + rng() * 0.065;
      const foam = rng() < 0.4 ? '#f0fffc' : '#8ddfd1';
      for (let j = 0; j < 3; j++) {
        const wake = (k, width) => edge(t - 0.068 + k * 0.041,
          offset + Math.sin(k) * 0.027 + width, WATER_Y + 0.003);
        detail.addQuadRaw(wake(j, 0), wake(j, 0.014), wake(j + 1, 0.012), wake(j + 1, 0), foam);
      }
    }
    if (rng() < 0.73) {
      const t = 0.2 + rng() * 0.58;
      for (let i = 0; i < 4; i++) {
        const [x, y, z] = edge(t + i * 0.033, 0.029, WATER_Y);
        const h = 0.25 + rng() * 0.221;
        tuft(detail, rng, x, y, z, h, 7, season === 'winter');
        detail.addCylinder(x, z, 0.004, 0.004, y, y + h, '#8d9d38', 4, true);
        detail.addCylinder(x, z, 0.009, 0.007, y + h - 0.01, y + h + 0.046, '#bc8041', 4, true);
      }
    }
  }
}

// Horizontal speed stays constant as the water accelerates down the face.
// Use the same ballistic profile in the animated highlight pass.
export const fallDepth = 4.17 * Z_SCALE;
export const fallReach = 0.257;
export function waterfall(b, u, color) {
  const n = GRID_SIZE;
  const rng = createRng(712);
  const x = i => u + i / 19;
  const point = (i, t) => [x(i), WATER_Y - t * t * fallDepth, n + t * (fallReach + hash2(i, u) * 0.035)];
  for (let i = 0; i < 19; i++) {
    const tint = mixColorHex(color, '#f3fffd', 0.16 + rng() * 0.72);
    for (let j = 0; j < 7; j++) {
      const a = j / 7, c = (j + 1) / 7;
      b.addQuadRaw(point(i, a), point(i, c), point(i + 1, c), point(i + 1, a),
        mixColorHex(tint, '#eaffff', 0.29 * Math.abs(1 - a * 2)));
    }
    const r = 0.026 + rng() * 0.048;
    clump(b, x(i) + 0.023, WATER_Y - 0.004, n + rng() * 0.036, r * 1.12, r * 0.55, r, '#caf7f5');
    clump(b, x(i), WATER_Y - fallDepth, n + 0.28, 0.124, 0.056 + rng() * 0.067, 0.127, '#d8fdf3');
    clump(b, x(i) + 0.042, WATER_Y - fallDepth - 0.04, n + 0.38, 0.095, 0.041, 0.096, '#b8ebe6');
  }
  // The foam breaks into smaller flecks outside the impact pool.
  for (let i = 0; i < 58; i++) {
    const a = Math.PI * rng(), r = 0.45 + rng() * 0.43;
    const x0 = u + 0.5 + Math.cos(a) * r, z0 = n + 0.29 + Math.sin(a) * r * 0.53;
    const w = 0.015 + rng() * 0.063;
    const y0 = WATER_Y - fallDepth - 0.048;
    b.addQuadRaw([x0 - w, y0, z0], [x0, y0, z0 + 0.021], [x0 + w, y0, z0],
      [x0, y0, z0 - 0.019], i % 3 ? '#defef9' : '#99dedd');
  }
  for (const d of [-1, 1]) {
    clump(b, u + 0.5 + d * 0.57, WATER_Y - fallDepth, n + 0.192, 0.161, 0.134, 0.157, '#766451');
    clump(b, u + 0.5 + d * 0.674, WATER_Y - fallDepth - 0.01, n + 0.335, 0.117, 0.08, 0.123, '#a79983');
  }
}

// Dirt approaches from Main Street to small river overlooks. Stop at the
// first occupied or surveyed lot as the town expands. These are landscaping,
// not extra roads in the routing graph.
export function riverTrails(town) {
  const trails = new Map();
  for (const bridge of town.tiles) {
    if (bridge.kind !== 'bridge') continue;
    for (const side of [-1, 1]) {
      const u = bridge.u + side;
      for (const direction of [-1, 1]) {
        const reach = [];
        for (let v = bridge.v + direction; reach.length < 4; v += direction) {
          const t = town.get(u, v);
          if (town.get(u - side, v)?.kind !== 'water' || !t?.lot ||
            !['meadow', 'bank'].includes(t.lot.archetype) ||
            t.lot.phase === 'constructing' || t.lot.phase === 'teardown' || t.lot.label?.includes('Platted')) break;
          reach.push(t);
        }
        if (reach.length < 2) continue;
        for (const t of reach) {
          trails.set(t, { side, direction, end: t === reach[reach.length - 1] });
        }
      }
    }
  }
  return trails;
}

export function riverTrail(b, tile, trail, winter) {
  const { side, direction, end } = trail;
  const { u, v } = tile;
  const y = tile.elev * Z_SCALE + 0.003;
  const center = z => u + 0.5 - side * (0.259 + 0.077 * Math.sin(z * 3.2 + u));
  const point = (k, offset) => {
    const z = v + (direction < 0 ? 1 - k / 12 : k / 12);
    const width = 0.065 + 0.02 * hash2(u, Math.round(z * 12), 15);
    return [center(z) + offset * width, y, z];
  };
  const middle = winter ? '#b6bdbd' : '#dbb97d';
  const edge = winter ? '#c6d3d7' : '#c6a969';
  const rng = createRng(tile.seed * 1e7);
  const limit = end ? 7 : 12;
  for (let i = 0; i < limit; i++) {
    for (const [l, r] of [[-1.2, -0.89], [-0.89, 0.86], [0.86, 1.2]]) {
      b.addQuadRaw(point(i, l), point(i + 1, l), point(i + 1, r), point(i, r), Math.abs(l) < 0.9 ? middle : edge);
    }
    const [x, h, z] = point(i, i % 2 ? 1.45 : -1.45);
    tuft(b, rng, x, h, z, 0.045, 4, winter);
  }
  if (!end) return;

  // Low plank landing with a simple slatted bench facing the channel.
  const z = v + 0.5 + direction * 0.069;
  const x = center(z);
  for (let i = 0; i < 9; i++) {
    b.addBox(x - 0.128, z - 0.18 + i * 0.04, x + 0.128, z - 0.141 + i * 0.04, y, y + 0.01,
      i % 2 ? '#b67844' : '#ca8b51', { rawY: true });
  }
  const back = x + side * 0.096;
  for (const d of [-1, 1]) {
    b.addBox(back - 0.009, z + d * 0.111 - 0.008, back + 0.009, z + d * 0.111 + 0.008, y, y + 0.132,
      '#564539', { rawY: true });
  }
  const seat = back - side * 0.037;
  b.addBox(seat - 0.041, z - 0.14, seat + 0.041, z + 0.14, y + 0.059, y + 0.07, '#a56639', { rawY: true });
  b.addBox(back - 0.01, z - 0.14, back + 0.01, z + 0.14, y + 0.095, y + 0.132, '#bf7541', { rawY: true });
}
