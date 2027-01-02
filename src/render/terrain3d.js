import {
  Color,
  DataTexture,
  Float32BufferAttribute,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Sphere,
  MeshLambertMaterial,
} from 'three';
import { models } from './models.js';
import { GRID_SIZE, WEST_CITY, EAST_CITY } from '../sim/town.js';
import { buildStreet, buildBridge, buildLamp, buildStreetSigns, streetSignsMaterial } from './streets3d.js';
import { hash2 } from '../sim/rng.js';
import {
  borderGarden, createLeafCrownGeo, createPineCrownGeo, createTrunkGeo,
  cutaway, foliageMap, growCrops, meadow, meadowSurface, pickBroadleafColor, pickPineColor, ridgeStones, verge,
} from './valleyLife3d.js';
import { fallDepth, fallReach, riverSurface, riverTrail, riverTrails, waterfall } from './river3d.js';
import {
  MeshBuilder,
  SEASON_GRASS,
  SHARED_EMISSIVE_VC,
  SHARED_LAMBERT_VC,
  SHARED_LAMBERT_VC_DOUBLE,
  Z_SCALE,
  mixColorHex,
  shadeHex,
} from './shared3d.js';

export { pickPineColor, pickBroadleafColor };
export const SLAB_BOTTOM_Z = -4.35;
export const SLAB_BOTTOM_INSET = 0.38;

const _mat4 = new Matrix4();
const _glintBounds = new Sphere();
const _col = new Color();

// One repeatable neutral grain ties the painted surfaces together at eye level.
// Mipmaps reduce it to a flat tint in the overhead view.
function groundMaterial() {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < data.length; i += 4) {
    const x = (i / 4) % size, z = Math.floor(i / 4 / size);
    const grain = 209 + hash2(x, z, 84) * 32 + hash2(x >> 2, z >> 2, 854) * 14;
    data.set([grain, grain, grain, 255], i);
  }
  const map = new DataTexture(data, size, size);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.generateMipmaps = true;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return new MeshLambertMaterial({ vertexColors: true, map });
}

const RIVER_GLINTS = 12;
const FALL_GLINTS = 13;

function createGlint(cascade = false) {
  const b = new MeshBuilder();
  // A thin broken ribbon of reflected light with tapered ends.
  for (let j = 0; j < 5; j++) {
    function point(k, side) {
      const s = k / 5;
      const w = (cascade ? 0.012 : 0.018) * Math.sin(Math.PI * s);
      const x = w * side + (cascade ? 0 : 0.017 * Math.sin(s * 6));
      const d = (s - 0.5) * (cascade ? 0.37 : 0.175);
      return cascade ? [x, d, 0] : [x, 0, d];
    }
    b.addQuadRaw(point(j, -1), point(j + 1, -1), point(j + 1, 1), point(j, 1), '#ffffff');
  }
  return b.build();
}

function buildDioramaSlab(terrainB, detail, town, baseGrass, riverCol, season, waterfallTiles) {
  const n = GRID_SIZE;
  const lipBotZ = -0.42;
  const lipBotY = lipBotZ * Z_SCALE;

  const turfSun = season === 'winter'
    ? mixColorHex(baseGrass, '#b5cad2', 0.32)
    : mixColorHex(baseGrass, '#5c8332', 0.48);
  const turfShade = season === 'winter'
    ? mixColorHex(baseGrass, '#9db7c2', 0.4)
    : mixColorHex(baseGrass, '#4c7946', 0.5);

  // 1. Top lip around all 4 edges (per tile so roads & river notches cut cleanly)
  const pushEdgeLip = (side, k, tile) => {
    const kind = tile?.kind || 'grass';
    const topZ = tile ? Math.max(0, tile.elev) : 0;
    const topY = topZ * Z_SCALE;

    if (kind === 'water') {
      const waterY = -0.35 * Z_SCALE;
      const bedY = -0.58 * Z_SCALE;
      if (side === 'south') {
        // River cross-section cutaway + cascading waterfall ribbons off the south edge
        const riverCross = shadeHex(riverCol, 1.06);
        terrainB.addQuadRaw([k, bedY, n], [k + 1, bedY, n], [k + 1, waterY, n], [k, waterY, n], riverCross);

        if (detail) waterfall(detail, k, riverCol);
        waterfallTiles.push({ u: k, v: n - 1 });
      } else if (side === 'north') {
        // Clean river water cross-section notch on north face
        const riverCross = shadeHex(riverCol, 0.92);
        terrainB.addQuadRaw([k + 1, bedY, 0], [k, bedY, 0], [k, waterY, 0], [k + 1, waterY, 0], riverCross);
        // Stone riverbed lip directly below water cross-section
        terrainB.addQuadRaw([k + 1, lipBotY - 0.08, 0], [k, lipBotY - 0.08, 0], [k, bedY, 0], [k + 1, bedY, 0], '#5a4a3f');
      }
      return;
    }

    const isSunFace = side === 'south' || side === 'west';
    const turfCol = isSunFace ? turfSun : turfShade;
    const soilSubCol = isSunFace ? '#7b542f' : '#694e43';

    if (kind === 'road') {
      const roadBotY = -0.2 * Z_SCALE;
      const curbCol = isSunFace ? '#d9c69f' : '#bfb08d';
      const asphCol = isSunFace ? '#4b5362' : '#3d4552';
      const addRoadBand = (a0, a1, col) => {
        if (side === 'south') {
          terrainB.addQuadRaw([a0, roadBotY, n], [a1, roadBotY, n], [a1, topY + 0.015 * Z_SCALE, n], [a0, topY + 0.015 * Z_SCALE, n], col);
        } else if (side === 'north') {
          terrainB.addQuadRaw([a1, roadBotY, 0], [a0, roadBotY, 0], [a0, topY + 0.015 * Z_SCALE, 0], [a1, topY + 0.015 * Z_SCALE, 0], col);
        } else if (side === 'east') {
          terrainB.addQuadRaw([n, roadBotY, a1], [n, roadBotY, a0], [n, topY + 0.015 * Z_SCALE, a0], [n, topY + 0.015 * Z_SCALE, a1], col);
        } else {
          terrainB.addQuadRaw([0, roadBotY, a0], [0, roadBotY, a1], [0, topY + 0.015 * Z_SCALE, a1], [0, topY + 0.015 * Z_SCALE, a0], col);
        }
      };
      addRoadBand(k, k + 0.12, curbCol);
      addRoadBand(k + 0.12, k + 0.88, asphCol);
      addRoadBand(k + 0.88, k + 1, curbCol);
      // Sub-base soil below road cutaway
      if (side === 'south') {
        terrainB.addQuadRaw([k, lipBotY, n], [k + 1, lipBotY, n], [k + 1, roadBotY, n], [k, roadBotY, n], soilSubCol);
      } else if (side === 'north') {
        terrainB.addQuadRaw([k + 1, lipBotY, 0], [k, lipBotY, 0], [k, roadBotY, 0], [k + 1, roadBotY, 0], soilSubCol);
      } else if (side === 'east') {
        terrainB.addQuadRaw([n, lipBotY, k + 1], [n, lipBotY, k], [n, roadBotY, k], [n, roadBotY, k + 1], soilSubCol);
      } else {
        terrainB.addQuadRaw([0, lipBotY, k], [0, lipBotY, k + 1], [0, roadBotY, k + 1], [0, roadBotY, k], soilSubCol);
      }
      return;
    }

    if (detail) verge(detail, tile, side, baseGrass, season === 'winter');
    if (side === 'south') {
      terrainB.addQuadRaw([k, lipBotY, n], [k + 1, lipBotY, n], [k + 1, topY, n], [k, topY, n], turfCol);
    } else if (side === 'north') {
      terrainB.addQuadRaw([k + 1, lipBotY, 0], [k, lipBotY, 0], [k, topY, 0], [k + 1, topY, 0], turfCol);
    } else if (side === 'east') {
      terrainB.addQuadRaw([n, lipBotY, k + 1], [n, lipBotY, k], [n, topY, k], [n, topY, k + 1], turfCol);
    } else {
      terrainB.addQuadRaw([0, lipBotY, k], [0, lipBotY, k + 1], [0, topY, k + 1], [0, topY, k], turfCol);
    }
  };

  for (let k = 0; k < n; k++) {
    pushEdgeLip('south', k, town.get(k, n - 1));
    pushEdgeLip('north', k, town.get(k, 0));
    pushEdgeLip('east', k, town.get(n - 1, k));
    pushEdgeLip('west', k, town.get(0, k));
  }

  if (detail) cutaway(detail, n, SLAB_BOTTOM_Z, SLAB_BOTTOM_INSET);
}

export class Terrain3D {
  constructor() {
    this.group = new Group();
    this.group.name = 'TerrainRoot';
    this.groundMat = groundMaterial();

    // Dynamic 18x18 floating town island container (rebuilt on town/season/flag changes)
    this.townGroup = new Group();
    this.townGroup.name = 'TownTerrain';
    this.waterGroup = new Group();
    this.group.add(this.townGroup, this.waterGroup);

    // Shared reusable geometries for trees, lamps & animated water/waterfall glints
    this.pineGeo = createPineCrownGeo();
    this.leafGeo = createLeafCrownGeo();
    this.trunkGeo = createTrunkGeo();
    this.trunkMat = new MeshLambertMaterial({ vertexColors: true });
    this.foliageMat = new MeshLambertMaterial({
      vertexColors: true, map: foliageMap(), alphaTest: 0.39, side: DoubleSide,
    });

    this.glintGeo = createGlint();
    this.glintMat = new MeshBasicMaterial({
      color: '#e8ffff',
      transparent: true,
      opacity: 0.73,
      depthWrite: false,
      side: DoubleSide,
    });
    this.glintMesh = null;
    this.waterTiles = [];

    this.wfGlintGeo = createGlint(true);
    this.wfGlintMat = new MeshBasicMaterial({
      color: '#f2ffff',
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      side: DoubleSide,
    });
    this.wfGlintMesh = null;
    this.waterfallTiles = [];

    this.groundMesh = null;
    this.signMat = typeof document !== 'undefined' && streetSignsMaterial();
    this.trees = []; // { x, y, z, radius, height, scale, pine } for street-view vantage occlusion checks
    this.disposables = [];
  }

  clearTownMeshes(keepScenery = false) {
    if (!keepScenery) {
      this.scenery?.geometry.dispose();
      this.scenery = null;
    }
    this.waterGroup.clear();
    while (this.townGroup.children.length > 0) {
      this.townGroup.remove(this.townGroup.children[0]);
    }
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
    this.glintMesh = null;
    this.wfGlintMesh = null;
    this.groundMesh = null;
    this.trees = [];
    this.waterTiles = [];
    this.waterfallTiles = [];
  }

  rebuild(town, env) {
    const { season, vitality, waterHealth, canopy, drought = 0 } = env;
    const pal = SEASON_GRASS[season] || SEASON_GRASS.spring;
    const turf = mixColorHex(pal.lush, pal.dry, (65 - vitality) / 50);
    const baseGrass = mixColorHex(turf, '#d5ab60', drought * (season === 'winter' ? 0.06 : 0.24));
    const riverCol = mixColorHex('#1a9daf', '#757d59', (70 - waterHealth) / 55);

    const terrainB = new MeshBuilder();
    const lanterns = [];
    // Dusk changes street lights several times each day. Reuse the plant
    // and stone batch unless seasons, water quality or land use changed.
    const key = [baseGrass, riverCol, season, drought, ...town.tiles.map(t => {
      const l = t.lot;
      return [t.kind, t.elev, t.seed, l?.role, l?.archetype, l?.condition, l?.phase, l?.label?.includes('Platted')].join('/');
    })].join('|');
    this.clearTownMeshes(this.sceneryKey === key);
    const detail = this.scenery ? null : new MeshBuilder();
    const trails = riverTrails(town);
    const emissiveB = new MeshBuilder();
    this.posts = [];
    const signs = [];

    const pineInstances = [];
    const leafInstances = [];
    const trunkInstances = [];

    // 1. Build tactile floating diorama cutaway slab & south-edge waterfall
    buildDioramaSlab(terrainB, detail, town, baseGrass, riverCol, season, this.waterfallTiles);

    function plant(x, y, z, s, pine, seed) {
      const angle = (seed * 99.4) % (2 * Math.PI);
      const color = pine ? pickPineColor(season, seed) : pickBroadleafColor(season, seed);
      const spread = s * (pine ? 0.82 + 0.19 * seed : 0.93 + 0.22 * seed);
      const tree = { x, y, z, s, pine, angle, color, scale: s, spread,
        radius: (pine ? 0.27 : 0.334) * spread, height: (pine ? 0.91 : 0.73) * s };
      trunkInstances.push(tree);
      (pine ? pineInstances : leafInstances).push(tree);
    }
    this.trees = trunkInstances;

    // 2. Build all 18x18 ground tiles, roads, river, bridges, lamps & collect tree instances
    for (let i = 0; i < town.tiles.length; i++) {
      const tile = town.tiles[i];
      const { u, v, elev: z, kind, seed } = tile;

      // Elevated ridge cliff walls where neighbor elevation is lower
      if (z > 0.05 && kind !== 'road') {
        const nbrs = [
          [0, 1, 'south'],
          [0, -1, 'north'],
          [1, 0, 'east'],
          [-1, 0, 'west'],
        ];
        for (const [du, dv, side] of nbrs) {
          const nt = town.get(u + du, v + dv);
          if (!nt) continue;
          const nz = nt.kind === 'road' ? 0 : Math.max(0, nt.elev);
          if (z > nz + 0.02) {
            const y0 = nz * Z_SCALE;
            const y1 = z * Z_SCALE;
            if (detail && nt.kind !== 'road' && (kind === 'trees' || tile.lot?.archetype === 'woods')) {
              ridgeStones(detail, tile, du, dv, y0, season === 'winter');
            }
            if (side === 'south') {
              terrainB.addQuadRaw([u, y0, v + 1], [u + 1, y0, v + 1], [u + 1, y1, v + 1], [u, y1, v + 1], '#7c7260');
            } else if (side === 'north') {
              terrainB.addQuadRaw([u + 1, y0, v], [u, y0, v], [u, y1, v], [u + 1, y1, v], '#686051');
            } else if (side === 'east') {
              terrainB.addQuadRaw([u + 1, y0, v + 1], [u + 1, y0, v], [u + 1, y1, v], [u + 1, y1, v + 1], '#6b6252');
            } else {
              terrainB.addQuadRaw([u, y0, v], [u, y0, v + 1], [u, y1, v + 1], [u, y1, v], '#756b5a');
            }
          }
        }
      }

      if (kind === 'water' || kind === 'bridge') {
        this.waterTiles.push({ u, v, z: -0.35, drought });
        riverSurface(terrainB, detail, town, u, v, riverCol, season, drought);
        if (kind === 'bridge') buildBridge(terrainB, u, v);
        continue;
      }

      if (kind === 'road') {
        buildStreet(terrainB, tile, town, Z_SCALE);
        const main = v === 8;
        const cross = { 4: 'Ridge Rd', 5: 'Mill St', 8: 'Cross Ave', 12: 'River Rd' }[u];
        const lateral = { 5: 'Oak St', 8: 'Main St', 12: 'Maple St' }[v];
        const blade = cross && lateral && (main || (u !== 4 && (u !== 5 || v === 12)));
        if (main && (u === 0 || u === GRID_SIZE - 1)) {
          const x = u + 0.5;
          for (const edge of [v + 0.024, v + 0.976]) {
            terrainB.addCylinder(x, edge, 0.02, 0.012, 0.04, 1.72, '#335662', 6);
            this.posts.push({ x, z: edge });
          }
          terrainB.addBox(x - 0.013, v + 0.024, x + 0.013, v + 0.976, 1.69, 1.74, '#335662');
          signs.push({ x, z: v + 0.5, y: 0.61, alongZ: true, size: 0.6,
            name: u === 0 ? WEST_CITY : 'Cedar Valley', back: u === 0 ? 'Cedar Valley' : EAST_CITY });
        } else if (!z && (blade || (u + v) % 3 === 0)) {
          const x = u + 0.022;
          // Leave the diner's blade sign clear from across the intersection.
          const corner = v + (u === 8 && main ? 0.104 : 0.022);
          this.posts.push({ x, z: corner });
          // Keep the existing glass and policy-dependent lighting effects.
          const ornate = !!models.lantern && main && !env.corpStreets && !env.muniFiber;
          if (ornate) lanterns.push([x, corner]);
          buildLamp(terrainB, emissiveB, x, corner, env, ornate);
          if (blade) {
            signs.push({ x, z: corner, y: 0.359, name: lateral },
              { x, z: corner, y: 0.282, alongZ: true, name: cross });
          }
        } else if (canopy && (u + v) % 3 === 1 && z < 0.2) {
          plant(u + 0.018, z * Z_SCALE, v + 0.018, 0.58, false, seed);
        }
        // Car-free Main Street promenade: curb cedar planters, wooden bollards & overhead warm string lights
        if (env.carFreeMainSt && main && u >= 6 && u <= 11 && u !== 8) {
          const foliage = season === 'winter' ? '#b7c7be' : '#4fa364';
          for (const edgeV of [v + 0.165, v + 0.835]) {
            // Cedar flower planter tucked along the curb lip (clear of 0.095 sidewalk and 0.33/0.67 lanes)
            terrainB.addBox(u + 0.36, edgeV - 0.028, u + 0.64, edgeV + 0.028, 0.054, 0.24, '#a66b3c');
            terrainB.addBox(u + 0.38, edgeV - 0.022, u + 0.62, edgeV + 0.022, 0.24, 0.34, foliage);
            // Warm wooden & brass pedestrian bollards flanking each block
            for (const bx of [u + 0.24, u + 0.76]) {
              terrainB.addCylinder(bx, edgeV, 0.018, 0.016, 0.054, 0.31, '#5d4736', 6);
              terrainB.addCylinder(bx, edgeV, 0.019, 0.019, 0.28, 0.315, '#e2b659', 6);
            }
          }
          // Overhead string-light garland spanning across Main Street (high above traffic and walkers)
          const gx = u + 0.5;
          terrainB.addBeam([gx, v + 0.04, 1.48], [gx, v + 0.5, 1.37], 0.005, '#2b3e47');
          terrainB.addBeam([gx, v + 0.5, 1.37], [gx, v + 0.96, 1.48], 0.005, '#2b3e47');
          const bulbCol = env.dusk > 0.2 ? '#ffdf88' : '#f7e5b7';
          for (const [bv, bz] of [[0.2, 1.44], [0.36, 1.4], [0.5, 1.37], [0.64, 1.4], [0.8, 1.44]]) {
            emissiveB.addBox(gx - 0.018, v + bv - 0.018, gx + 0.018, v + bv + 0.018, bz - 0.036, bz, bulbCol);
          }
        }
        continue;
      }

      const lot = tile.lot;
      const natural = kind === 'trees' || kind === 'grass';
      const vacant = lot && (lot.archetype === 'meadow' || lot.condition === 'empty' ||
        lot.archetype === 'woods' || lot.archetype === 'bank');
      const firstTree = trunkInstances.length;
      const wild = vacant && !lot.label?.includes('Platted') && lot.phase !== 'constructing' &&
        lot.phase !== 'teardown' && lot.condition !== 'ruin' && lot.condition !== 'vacant_weeds';
      if (detail && (natural || wild)) {
        const trail = trails.get(tile);
        if (trail) riverTrail(detail, tile, trail, season === 'winter');
        meadow(detail, tile, season, trail);
      }

      if (natural) {
        const wooded = kind === 'trees';
        // A mature tree anchors each stand. Saplings occupy the gaps,
        // leaving sight lines through to the woodland floor.
        const count = wooded ? (seed > 0.83 ? 3 : 2) : seed > 0.44 ? 1 : 0;
        for (let k = 0; k < count; k++) {
          const r = hash2(u + k * 24, v, 42);
          const a = seed * 8 + Math.PI * 2 * k / count;
          const reach = (count > 1 ? 0.18 : 0.06) + 0.134 * r;
          const tx = u + 0.5 + Math.cos(a) * reach;
          const tz = v + 0.5 + Math.sin(a) * reach;
          const pine = z > 0.2 || r > (wooded ? 0.45 : 0.69);
          const size = hash2(v, u, k);
          const mature = pine ? 1.26 + 0.4 * size : 1.11 + 0.38 * size;
          const ts = k === 0 ? mature : 0.68 + 0.5 * size;
          plant(tx, z * Z_SCALE, tz, ts, pine, hash2(u, v, k + 58));
        }
      } else if (wild) {
        // The ridge lots already carry low pines. Interleave older cedars
        // behind them until a compute campus replaces the woodland.
        if (lot.archetype === 'woods') {
          plant(u + 0.69, z * Z_SCALE, v + 0.22, 1.42 + 0.35 * seed, true, seed);
        } else if (lot.archetype === 'meadow' || lot.archetype === 'bank') {
          const r = hash2(u, v, 439);
          const road = [[1, 0], [0, 1], [-1, 0], [0, -1]].some(([dx, dz]) => town.get(u + dx, v + dz)?.kind === 'road');
          const trail = trails.get(tile);
          const sparse = seed < (lot.archetype === 'bank' ? 0.5 : 0.64);
          if (sparse && (road || r < 0.55)) {
            const x = u + (trail ? 0.5 + 0.207 * trail.side : 0.27 + r * 0.46);
            const d = v + 0.23 + hash2(v, u, 63) * 0.51;
            const ts = (road ? 0.8 : 1.01) + 0.32 * hash2(u, v, 26);
            const tint = hash2(u, v, 68);
            plant(x, z * Z_SCALE, d, ts, !road && r < 0.14, road ? tint * 0.78 : tint);
          }
        }
      } else if (lot && !vacant && lot.phase !== 'constructing' && lot.phase !== 'teardown' &&
                 lot.condition !== 'ruin' && lot.condition !== 'vacant_weeds') {
        if (detail && lot.role === 'farm_field') growCrops(detail, tile, season);
        if (lot.role === 'residential' && lot.level <= 2 && lot.archetype !== 'mcmansion' &&
            !lot.garden && seed < 0.57 && lot.condition !== 'boarded') {
          // Keep the door, front walk and side garden clear.
          plant(u + 0.087, z * Z_SCALE, v + 0.893, 0.52 + 0.19 * seed, false, hash2(u, v, 137));
        }
        if (['civic_square', 'school', 'clinic', 'coop_site'].includes(lot.role)) {
          if (detail) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            if (town.get(u + dx, v + dz)?.kind !== 'road') continue;
            for (const offset of [0.122, 0.694]) {
              const x = u + (dx ? 0.5 + dx * 0.432 : offset);
              const d = v + (dz ? 0.5 + dz * 0.432 : offset);
              borderGarden(detail, tile, season, x, d, Boolean(dx));
            }
          }
          // The entry plaza already has a shade tree beside the promenade.
          if (lot.role === 'civic_square' && lot.slotIndex === 3 && !lot.festival) {
            plant(u + 0.124, z * Z_SCALE, v + 0.132, 0.65, false, seed);
          }
        }
      }
      meadowSurface(terrainB, tile, baseGrass, trunkInstances, firstTree);
    }

    // Plants and stonework are static and batched into a single draw. Keep
    // them out of groundMesh so raycasts still target the walkable surface.
    if (detail) {
      this.scenery = new Mesh(detail.build(), SHARED_LAMBERT_VC_DOUBLE);
      this.scenery.name = 'ValleyScenery';
      this.sceneryKey = key;
    }
    this.townGroup.add(this.scenery);

    if (this.signMat && signs.length) {
      const signMesh = buildStreetSigns(terrainB, signs, this.signMat);
      this.townGroup.add(signMesh);
      this.disposables.push(signMesh.geometry);
    }

    // Add merged opaque terrain + diorama slab mesh (1 draw call!)
    const terrainGeo = terrainB.build();
    if (terrainGeo) {
      const uv = [];
      const points = terrainGeo.attributes.position;
      for (let i = 0; i < points.count; i++) {
        uv.push(points.getX(i), points.getZ(i) + points.getY(i));
      }
      terrainGeo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
      const m = new Mesh(terrainGeo, this.groundMat);
      m.name = 'GroundTerrain';
      this.groundMesh = m;
      this.townGroup.add(m);
      this.disposables.push(terrainGeo);
    }

    if (lanterns.length) {
      const poles = new InstancedMesh(models.lantern, SHARED_LAMBERT_VC, lanterns.length);
      poles.name = 'Main Street lanterns';
      lanterns.forEach(([x, z], i) => poles.setMatrixAt(i, _mat4.makeTranslation(x, 0, z)));
      this.townGroup.add(poles);
      this.disposables.push(poles);
    }

    // Add merged emissive street lamp lanterns (1 draw call!)
    const emGeo = emissiveB.build();
    if (emGeo) {
      const m = new Mesh(emGeo, SHARED_EMISSIVE_VC);
      m.name = 'StreetLampLights';
      this.townGroup.add(m);
      this.disposables.push(emGeo);
    }

    // Add instanced tree trunks, pine crowns, and broadleaf crowns (3 draw calls total!)
    for (const [instances, geo, mat] of [
      [trunkInstances, this.trunkGeo, this.trunkMat],
      [pineInstances, this.pineGeo, this.foliageMat],
      [leafInstances, this.leafGeo, this.foliageMat],
    ]) {
      if (!instances.length) continue;
      const mesh = new InstancedMesh(geo, mat, instances.length);
      for (let i = 0; i < instances.length; i++) {
        const t = instances[i];
        const c = Math.cos(t.angle) * t.spread, s = Math.sin(t.angle) * t.spread;
        _mat4.set(c, 0, s, t.x, 0, t.s, 0, t.y, -s, 0, c, t.z, 0, 0, 0, 1);
        mesh.setMatrixAt(i, _mat4);
        if (mat === this.foliageMat) mesh.setColorAt(i, _col.set(t.color));
      }
      this.townGroup.add(mesh);
      this.disposables.push(mesh);
    }

    // Animated water shimmer streaks (1 draw call!)
    const glintCount = this.waterTiles.length * RIVER_GLINTS;
    if (glintCount > 0) {
      this.glintMesh = new InstancedMesh(this.glintGeo, this.glintMat, glintCount);
      this.glintMesh.frustumCulled = false;
      this.waterGroup.add(this.glintMesh);
      this.disposables.push(this.glintMesh);
    }

    // Animated south-edge waterfall glints (1 draw call!)
    const wfCount = this.waterfallTiles.length * FALL_GLINTS;
    if (wfCount > 0) {
      this.wfGlintMesh = new InstancedMesh(this.wfGlintGeo, this.wfGlintMat, wfCount);
      this.wfGlintMesh.frustumCulled = false;
      this.waterGroup.add(this.wfGlintMesh);
      this.disposables.push(this.wfGlintMesh);
    }
  }

  updateAnimation(clock, reducedMotion = false, overview = false, frustum = null) {
    const t = reducedMotion ? 0 : clock;

    // Animate Cedar River shimmer glints
    if (this.glintMesh && this.waterTiles.length > 0) {
      let idx = 0;
      const stride = overview ? 3 : 1;
      for (let i = 0; i < this.waterTiles.length; i++) {
        const wt = this.waterTiles[i];
        const y = wt.z * Z_SCALE + 0.008;
        if (frustum) {
          _glintBounds.center.set(wt.u + 0.5, y, wt.v + 0.5);
          _glintBounds.radius = 0.95;
          if (!frustum.intersectsSphere(_glintBounds)) continue;
        }
        // Leave the exposed banks clear, including the east-west bend.
        const margin = 0.13 + 0.05 * wt.drought;
        const bendMargin = wt.v === 11 ? 0.08 * wt.drought : 0;
        for (let k = 0; k < RIVER_GLINTS; k += stride) {
          const r = hash2(k, wt.v, wt.u);
          const phase = (t * (0.32 + r * 0.22) + hash2(wt.v, k, 8)) % 1;
          const size = Math.sin(phase * Math.PI) * (0.28 + r * 0.96);
          const a = wt.u + margin + (1 - 2 * margin) * r + Math.sin(phase * 6 + k) * 0.032;
          const b = wt.v + bendMargin + (1 - 2 * bendMargin) * phase;
          const angle = wt.v === 11 ? 0.98 : Math.sin(t * 1.7 + k) * 0.19;
          const c = Math.cos(angle) * size, s = Math.sin(angle) * size;
          _mat4.set(c, 0, s, a, 0, 1, 0, y, -s, 0, c, b, 0, 0, 0, 1);
          this.glintMesh.setMatrixAt(idx++, _mat4);
        }
      }
      this.glintMesh.count = idx;
      this.glintMesh.instanceMatrix.needsUpdate = true;
    }

    // Animate south-edge waterfall shimmer streaks
    if (this.wfGlintMesh && this.waterfallTiles.length > 0) {
      let idx = 0;
      for (let i = 0; i < this.waterfallTiles.length; i++) {
        const wt = this.waterfallTiles[i];
        if (frustum) {
          _glintBounds.center.set(wt.u + 0.5, -0.35 * Z_SCALE - fallDepth / 2, GRID_SIZE + fallReach / 2);
          _glintBounds.radius = 1.25;
          if (!frustum.intersectsSphere(_glintBounds)) continue;
        }
        for (let k = 0; k < FALL_GLINTS; k++) {
          const frac = (t * 1.1 + hash2(k, wt.u, 4)) % 1;
          const scale = Math.sin(Math.PI * frac);
          const x = wt.u + 0.04 + k * 0.92 / (FALL_GLINTS - 1);
          const y = -0.35 * Z_SCALE - frac * frac * fallDepth;
          const z = GRID_SIZE + 0.009 + frac * (fallReach + 0.035);
          _mat4.set(scale, 0, 0, x, 0, scale * frac * 2, 0, y, 0, -scale * 0.17, 1, z, 0, 0, 0, 1);
          this.wfGlintMesh.setMatrixAt(idx++, _mat4);
        }
      }
      this.wfGlintMesh.count = idx;
      this.wfGlintMesh.instanceMatrix.needsUpdate = true;
    }
  }
}
