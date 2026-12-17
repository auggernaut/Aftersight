import {
  BackSide,
  BufferAttribute,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  SphereGeometry,
  Vector3,
} from 'three';
import { GRID_SIZE, isRoadTile } from '../sim/town.js';
import { createRng, hash2 } from '../sim/rng.js';
import {
  MeshBuilder,
  SEASON_GRASS,
  SHARED_EMISSIVE_VC,
  SHARED_LAMBERT_VC,
  Z_SCALE,
  mixColorHex,
  shadeHex,
} from './shared3d.js';

const _mat4 = new Matrix4();
const _pos = new Vector3();
const _col = new Color();

// Fast vertex-colored sky dome geometry (zero per-pixel texture sampling overhead!)
function makeSkyDomeGeo(dusk = 0) {
  const geo = new SphereGeometry(130, 18, 14);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  const zenith = mixColorHex('#76c5dc', '#232854', dusk);
  const upper = mixColorHex('#bce5e0', '#45437a', dusk);
  const mid = mixColorHex('#faeac4', '#a8697c', dusk);
  const horiz = mixColorHex('#f2dfc0', '#d48668', dusk);
  const lower = mixColorHex('#e8d5b7', '#5a5073', dusk);

  const stops = [
    [1.0, zenith],
    [0.42, upper],
    [0.14, mid],
    [0.01, horiz],
    [-0.18, lower],
    [-1.0, lower],
  ];

  for (let i = 0; i < pos.count; i++) {
    const ny = pos.getY(i) / 130;
    let hex = stops[stops.length - 1][1];
    for (let s = 0; s < stops.length - 1; s++) {
      const [y0, c0] = stops[s];
      const [y1, c1] = stops[s + 1];
      if (ny <= y0 && ny >= y1) {
        const t = (y0 - ny) / Math.max(0.0001, y0 - y1);
        hex = mixColorHex(c0, c1, t);
        break;
      }
    }
    _col.set(hex);
    colors[i * 3] = _col.r;
    colors[i * 3 + 1] = _col.g;
    colors[i * 3 + 2] = _col.b;
  }
  geo.setAttribute('color', new BufferAttribute(colors, 3));
  return geo;
}

// Surrounding warm sunlit valley meadow & patchwork farmland extending past the 18x18 town edges
// into warm atmospheric haze (replaces the old teal lake ocean — single merged draw call!).
function buildValleyFloorMesh(town, season, vitality, riverCol) {
  const b = new MeshBuilder();
  const pal = SEASON_GRASS[season] || SEASON_GRASS.spring;
  const meadowBase = mixColorHex(pal.lush, pal.dry, (65 - vitality) / 50);
  const meadowWarm = season === 'winter' ? '#d8e6ea' : mixColorHex(meadowBase, '#cbb968', 0.34);
  const meadowSage = season === 'winter' ? '#cedfe4' : mixColorHex(meadowBase, '#7ba463', 0.36);
  const meadowGold = season === 'winter' ? '#dde9ed' : mixColorHex(meadowBase, '#d4bc6c', 0.52);
  const n = GRID_SIZE;

  // Coarser grid aligned to x=14,15,16 so the extended Cedar River channel cuts cleanly through without z-fighting
  const xs = [-64, -46, -32, -20, -10, 0, 6, 12, 14, 15, 16, 18, 24, 34, 48, 66, 84];
  const zs = [-64, -46, -32, -20, -10, -4, 0, 6, 12, 18, 22, 28, 38, 52, 68, 84];

  // Smooth vertex-colored continuous valley floor (soft rolling meadow/farmland fields, no harsh checkerboard!)
  const sampleMeadowHex = (x, z) => {
    const w1 = Math.sin(x * 0.09 + z * 0.05) * 0.5 + 0.5;
    const w2 = Math.cos(x * 0.06 - z * 0.08 + 1.2) * 0.5 + 0.5;
    const base = mixColorHex(meadowSage, meadowWarm, w1);
    const farmland = mixColorHex(base, meadowGold, Math.max(0, w2 - 0.48) * 1.1);
    // Gently blend outer edges toward soft sunlit valley green so there is no abrupt seam at town border
    const dx = x < 0 ? -x : x > n ? x - n : 0;
    const dz = z < 0 ? -z : z > n ? z - n : 0;
    const edgeDist = Math.hypot(dx, dz);
    return mixColorHex(meadowBase, farmland, Math.min(1, edgeDist / 10));
  };

  const pushSmoothQuad = (x0, y0, z0, c0, x1, y1, z1, c1, x2, y2, z2, c2, x3, y3, z3, c3) => {
    const [r0, g0, b0] = (() => { _col.set(c0); return [_col.r, _col.g, _col.b]; })();
    const [r1, g1, b1] = (() => { _col.set(c1); return [_col.r, _col.g, _col.b]; })();
    const [r2, g2, b2] = (() => { _col.set(c2); return [_col.r, _col.g, _col.b]; })();
    const [r3, g3, b3] = (() => { _col.set(c3); return [_col.r, _col.g, _col.b]; })();
    b.pos.push(x0, y0, z0, x1, y1, z1, x2, y2, z2, x0, y0, z0, x2, y2, z2, x3, y3, z3);
    b.norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    b.col.push(r0, g0, b0, r1, g1, b1, r2, g2, b2, r0, g0, b0, r2, g2, b2, r3, g3, b3);
  };

  const getOuterY = (x, z) => {
    const dx = x < 0 ? -x : x > n ? x - n : 0;
    const dz = z < 0 ? -z : z > n ? z - n : 0;
    const edgeDist = Math.hypot(dx, dz);
    if (edgeDist <= 0.01) return -0.004;
    // Keep highway corridors flat so extended valley roads never clip under meadow
    if (Math.abs(z - 8.5) < 2.5 || Math.abs(x - 8.5) < 2.5) return -0.008;
    // Keep near-town surround flat and roll very gently further out
    if (edgeDist < 16) return -0.008;
    const roll = Math.sin(x * 0.06 + z * 0.05) * 0.22 + Math.cos(x * 0.05 - z * 0.07) * 0.16;
    const t = Math.min(1, (edgeDist - 16) / 20);
    return -0.008 + roll * t;
  };

  for (let ix = 0; ix < xs.length - 1; ix++) {
    const x0 = xs[ix];
    const x1 = xs[ix + 1];
    for (let iz = 0; iz < zs.length - 1; iz++) {
      const z0 = zs[iz];
      const z1 = zs[iz + 1];
      // Leave the 18x18 town footprint open so town terrain/river never z-fights
      if (x0 >= 0 && x1 <= n && z0 >= 0 && z1 <= n) continue;
      // Leave clean channel cutouts for the Cedar River north (x: 14..15, z <= 0) and south (x: 15..16, z >= 18)
      if (x0 === 14 && x1 === 15 && z1 <= 0) continue;
      if (x0 === 15 && x1 === 16 && z0 >= n) continue;

      pushSmoothQuad(
        x0, getOuterY(x0, z0), z0, sampleMeadowHex(x0, z0),
        x0, getOuterY(x0, z1), z1, sampleMeadowHex(x0, z1),
        x1, getOuterY(x1, z1), z1, sampleMeadowHex(x1, z1),
        x1, getOuterY(x1, z0), z0, sampleMeadowHex(x1, z0),
      );
    }
  }

  // Subtle sunlit farmland field strips nestled beyond the outer edges (low-contrast painterly rows)
  const fieldColA = season === 'winter' ? '#d4e2e6' : '#cfb866';
  const fieldColB = season === 'winter' ? '#c8dae0' : '#9dbb5a';
  const fields = [
    [-16, -2, -2, 6, fieldColA],
    [-16, 11, -2, 22, fieldColB],
    [19, 10, 32, 22, fieldColA],
    [20, -14, 34, -2, fieldColB],
    [2, -16, 12, -3, fieldColA],
    [-12, 20, 12, 32, fieldColB],
  ];
  for (const [fx0, fz0, fx1, fz1, fCol] of fields) {
    b.addQuadRaw([fx0, 0.002, fz0], [fx0, 0.002, fz1], [fx1, 0.002, fz1], [fx1, 0.002, fz0], fCol);
  }

  // Seamless Cedar River extensions north (u=14..15, v=-64..0) and south (u=15..16, v=18..84) with banks!
  const riverY = -0.35 * Z_SCALE;
  const bankY = -0.006;
  const bankCol = '#8a7a5c';
  // North river channel
  b.addQuadRaw([14, riverY, -64], [14, riverY, 0], [15, riverY, 0], [15, riverY, -64], riverCol);
  b.addQuadRaw([14, riverY, -64], [14, riverY, 0], [14, bankY, 0], [14, bankY, -64], bankCol);
  b.addQuadRaw([15, riverY, 0], [15, riverY, -64], [15, bankY, -64], [15, bankY, 0], shadeHex(bankCol, 0.9));
  // South river channel
  b.addQuadRaw([15, riverY, n], [15, riverY, 84], [16, riverY, 84], [16, riverY, n], riverCol);
  b.addQuadRaw([15, riverY, n], [15, riverY, 84], [15, bankY, 84], [15, bankY, n], bankCol);
  b.addQuadRaw([16, riverY, 84], [16, riverY, n], [16, bankY, n], [16, bankY, 84], shadeHex(bankCol, 0.9));

  // Continue any border road smoothly out into the valley highway (with cream curb + center dashes!)
  const roadCol = '#586070';
  const curbCol = '#e7d4ad';
  const dashCol = '#ffc856';
  const roadY = 0.015 * Z_SCALE;
  const curbY = 0.006 * Z_SCALE;
  const dashY = 0.025 * Z_SCALE;
  const addRoadExt = (x0, z0, x1, z1, alongU) => {
    b.addQuadRaw([x0, curbY, z0], [x0, curbY, z1], [x1, curbY, z1], [x1, curbY, z0], curbCol);
    const rx0 = alongU ? x0 : x0 + 0.1;
    const rx1 = alongU ? x1 : x1 - 0.1;
    const rz0 = alongU ? z0 + 0.1 : z0;
    const rz1 = alongU ? z1 - 0.1 : z1;
    b.addQuadRaw([rx0, roadY, rz0], [rx0, roadY, rz1], [rx1, roadY, rz1], [rx1, roadY, rz0], roadCol);
    if (alongU) {
      const zm = (z0 + z1) * 0.5;
      for (let x = Math.min(x0, x1) + 0.3; x < Math.max(x0, x1) - 0.5; x += 1.2) {
        b.addQuadRaw([x, dashY, zm - 0.02], [x, dashY, zm + 0.02], [x + 0.45, dashY, zm + 0.02], [x + 0.45, dashY, zm - 0.02], dashCol);
      }
    } else {
      const xm = (x0 + x1) * 0.5;
      for (let z = Math.min(z0, z1) + 0.3; z < Math.max(z0, z1) - 0.5; z += 1.2) {
        b.addQuadRaw([xm - 0.02, dashY, z], [xm - 0.02, dashY, z + 0.45], [xm + 0.02, dashY, z + 0.45], [xm + 0.02, dashY, z], dashCol);
      }
    }
  };
  for (let k = 0; k < n; k++) {
    if (town?.get(0, k)?.kind === 'road') addRoadExt(-46, k, 0, k + 1, true);
    if (town?.get(n - 1, k)?.kind === 'road') addRoadExt(n, k, n + 46, k + 1, true);
    if (town?.get(k, 0)?.kind === 'road') addRoadExt(k, -46, k + 1, 0, false);
    if (town?.get(k, n - 1)?.kind === 'road') addRoadExt(k, n, k + 1, n + 46, false);
  }

  const geo = b.build();
  const mat = new MeshLambertMaterial({ vertexColors: true, fog: true });
  const mesh = new Mesh(geo, mat);
  mesh.name = 'ValleyFloor';
  mesh.renderOrder = 2;
  return { mesh, geo, mat };
}

function createPineCrownGeo() {
  const b = new MeshBuilder();
  // 3 stacked stylized 5-sided pine cones (15 tris total per tree — super crisp & lean!)
  b.addCylinder(0, 0, 0.22, 0.0, 0.18, 0.54, '#d4e2d8', 5, true);
  b.addCylinder(0, 0, 0.18, 0.0, 0.36, 0.70, '#e8f2ec', 5, true);
  b.addCylinder(0, 0, 0.13, 0.0, 0.54, 0.85, '#ffffff', 5, true);
  return b.build();
}

function createLeafCrownGeo() {
  const b = new MeshBuilder();
  // Painterly clustered canopy built from 3 crisp low-poly puffs (24 tris total per tree!)
  const baseOct = new IcosahedronGeometry(1, 0);
  const posAttr = baseOct.attributes.position;
  // Main crown + 1 side puff = 40 tris, crisp faceted painterly silhouette
  const puffs = [
    [0.0, 0.43, 0.0, 0.23, '#ffffff'],
    [-0.1, 0.35, 0.07, 0.15, '#e2ece0'],
  ];
  for (const [ox, oy, oz, rad, col] of puffs) {
    for (let i = 0; i < posAttr.count; i += 3) {
      const p0 = [posAttr.getX(i) * rad + ox, posAttr.getY(i) * rad + oy, posAttr.getZ(i) * rad + oz];
      const p1 = [posAttr.getX(i + 1) * rad + ox, posAttr.getY(i + 1) * rad + oy, posAttr.getZ(i + 1) * rad + oz];
      const p2 = [posAttr.getX(i + 2) * rad + ox, posAttr.getY(i + 2) * rad + oy, posAttr.getZ(i + 2) * rad + oz];
      b.addTriRaw(p0, p1, p2, col);
    }
  }
  baseOct.dispose();
  return b.build();
}

function createTrunkGeo() {
  const geo = new CylinderGeometry(0.028, 0.042, 0.26, 4, 1, true);
  geo.translate(0, 0.13, 0);
  return geo;
}

function createCloudGeo() {
  const b = new MeshBuilder();
  const baseIco = new IcosahedronGeometry(1, 0);
  const posAttr = baseIco.attributes.position;
  const puffs = [
    [0, 0.1, 0, 1.4, 0.62, 0.88, '#fffdf0'],
    [-1.1, -0.04, 0.15, 0.95, 0.48, 0.72, '#fff7dc'],
    [1.05, -0.05, -0.1, 1.0, 0.5, 0.76, '#fff5d6'],
    [0.25, 0.28, 0.15, 0.85, 0.48, 0.65, '#fffffa'],
    [-0.5, 0.22, -0.2, 0.78, 0.44, 0.62, '#fffbe8'],
  ];
  for (const [ox, oy, oz, rx, ry, rz, col] of puffs) {
    for (let i = 0; i < posAttr.count; i += 3) {
      const p0 = [posAttr.getX(i) * rx + ox, posAttr.getY(i) * ry + oy, posAttr.getZ(i) * rz + oz];
      const p1 = [posAttr.getX(i + 1) * rx + ox, posAttr.getY(i + 1) * ry + oy, posAttr.getZ(i + 1) * rz + oz];
      const p2 = [posAttr.getX(i + 2) * rx + ox, posAttr.getY(i + 2) * ry + oy, posAttr.getZ(i + 2) * rz + oz];
      b.addTriRaw(p0, p1, p2, col);
    }
  }
  baseIco.dispose();
  return b.build();
}

function buildValleyRidgesMesh() {
  const b = new MeshBuilder();
  const rng = createRng(428);
  const cx = GRID_SIZE * 0.5;
  const cz = GRID_SIZE * 0.5;

  // 3 concentric layered pine ridge ranges framing Cedar Valley, fading gracefully into warm horizon haze
  const rings = [
    { radius: 28, baseH: -0.35, minH: 2.4, maxH: 5.8, segs: 64, topCol: '#4c8868', baseCol: '#7ca96c' },
    { radius: 41, baseH: -0.6, minH: 4.8, maxH: 10.6, segs: 72, topCol: '#6e9d8d', baseCol: '#98b79e' },
    { radius: 58, baseH: -0.9, minH: 8.2, maxH: 16.0, segs: 80, topCol: '#aabfb9', baseCol: '#dfd2bc' },
  ];

  for (let rIdx = 0; rIdx < rings.length; rIdx++) {
    const ring = rings[rIdx];
    const pts = [];
    for (let i = 0; i < ring.segs; i++) {
      const a = (i / ring.segs) * Math.PI * 2;
      const wave =
        Math.sin(a * 5 + rIdx * 1.9) * 0.45 +
        Math.cos(a * 11 + rIdx * 3.1) * 0.25 +
        Math.sin(a * 19 + rIdx * 0.7) * 0.14 +
        (rng() - 0.5) * 0.14;
      const t = Math.max(0, Math.min(1, 0.5 + wave * 0.55));
      const h = ring.minH + (ring.maxH - ring.minH) * t;
      const rad = ring.radius + (rng() - 0.5) * 2.5;
      pts.push({
        x: cx + Math.cos(a) * rad,
        z: cz + Math.sin(a) * rad,
        bx: cx + Math.cos(a) * (rad - 6.5),
        bz: cz + Math.sin(a) * (rad - 6.5),
        h,
      });
    }

    for (let i = 0; i < ring.segs; i++) {
      const p0 = pts[i];
      const p1 = pts[(i + 1) % ring.segs];
      const col = mixColorHex(ring.baseCol, ring.topCol, (p0.h - ring.minH) / Math.max(0.1, ring.maxH - ring.minH));
      // Gentle inner sunlit slope facing Cedar Valley
      b.addQuadRaw(
        [p0.bx, ring.baseH, p0.bz],
        [p1.bx, ring.baseH, p1.bz],
        [p1.x, p1.h, p1.z],
        [p0.x, p0.h, p0.z],
        col,
      );
      // Outer back face to keep horizon solid
      b.addQuadRaw(
        [p1.x, ring.baseH, p1.z],
        [p0.x, ring.baseH, p0.z],
        [p0.x, p0.h, p0.z],
        [p1.x, p1.h, p1.z],
        shadeHex(col, 0.92),
      );
    }
  }

  const geo = b.build();
  const mat = new MeshLambertMaterial({ vertexColors: true, fog: true });
  const mesh = new Mesh(geo, mat);
  mesh.name = 'ValleyRidges';
  return mesh;
}

export class Terrain3D {
  constructor() {
    this.group = new Group();
    this.group.name = 'TerrainRoot';

    // Static backdrop elements (sky dome, sun, clouds, valley ridges, lake)
    this.backdropGroup = new Group();
    this.group.add(this.backdropGroup);

    this.daySkyGeo = makeSkyDomeGeo(0);
    this.duskSkyGeo = makeSkyDomeGeo(0.75);
    this.skyMat = new MeshBasicMaterial({ vertexColors: true, side: BackSide, depthTest: true, depthWrite: false, fog: false });
    this.skyDome = new Mesh(this.daySkyGeo, this.skyMat);
    this.skyDome.position.set(GRID_SIZE * 0.5, 0, GRID_SIZE * 0.5);
    this.skyDome.renderOrder = 20;
    this.backdropGroup.add(this.skyDome);

    // Warm sun disc in the sky
    this.sunMat = new MeshBasicMaterial({ color: '#fff8d4', fog: false });
    this.sunMesh = new Mesh(new SphereGeometry(3.6, 10, 8), this.sunMat);
    this.sunMesh.position.set(-28, 34, -32);
    this.sunMesh.renderOrder = 21;
    this.backdropGroup.add(this.sunMesh);

    // Distant pine ridges surrounding Cedar Valley (rendered after foreground town for early-Z!)
    this.ridgesMesh = buildValleyRidgesMesh();
    this.ridgesMesh.renderOrder = 8;
    this.backdropGroup.add(this.ridgesMesh);

    // Drifting stylized 3D clouds (single InstancedMesh = 1 draw call!)
    this.cloudGeo = createCloudGeo();
    this.cloudMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.92, fog: false });
    this.clouds = [];
    const CLOUD_COUNT = 10;
    this.cloudInst = new InstancedMesh(this.cloudGeo, this.cloudMat, CLOUD_COUNT);
    this.cloudInst.frustumCulled = false;
    this.cloudInst.renderOrder = 22;
    this.backdropGroup.add(this.cloudInst);
    const rng = createRng(704);
    for (let i = 0; i < CLOUD_COUNT; i++) {
      const angle = (i / CLOUD_COUNT) * Math.PI * 2 + rng() * 0.35;
      const dist = 52 + rng() * 24;
      const sx = 2.0 + rng() * 2.4;
      const sy = 0.9 + rng() * 0.65;
      const sz = 1.4 + rng() * 1.5;
      this.clouds.push({
        speed: 0.22 + rng() * 0.28,
        baseX: GRID_SIZE * 0.5 + Math.cos(angle) * dist,
        baseY: 14.5 + rng() * 8.5,
        baseZ: GRID_SIZE * 0.5 + Math.sin(angle) * dist,
        sx,
        sy,
        sz,
      });
    }

    // Dynamic town terrain container (rebuilt on town/season/flag changes)
    this.townGroup = new Group();
    this.townGroup.name = 'TownTerrain';
    this.group.add(this.townGroup);

    // Shared reusable geometries for trees, lamps & animated water glints
    this.pineGeo = createPineCrownGeo();
    this.leafGeo = createLeafCrownGeo();
    this.trunkGeo = createTrunkGeo();
    this.trunkMat = new MeshLambertMaterial({ color: '#6b4935' });
    this.foliageMat = new MeshLambertMaterial({ vertexColors: true });

    this.glintGeo = new PlaneGeometry(0.055, 0.26);
    this.glintGeo.rotateX(-Math.PI / 2);
    this.glintMat = new MeshBasicMaterial({
      color: '#e8ffff',
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      side: DoubleSide,
    });
    this.glintMesh = null;
    this.waterTiles = [];

    this.wfGlintGeo = new PlaneGeometry(0.07, 0.28);
    this.wfGlintMat = new MeshBasicMaterial({
      color: '#ecffff',
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: DoubleSide,
    });
    this.wfGlintMesh = null;
    this.waterfallTiles = [];

    this.lastDuskBucket = -1;
    this.groundMesh = null;
    this.disposables = [];
  }

  clearTownMeshes() {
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
    this.waterTiles = [];
    this.waterfallTiles = [];
  }

  rebuild(town, env) {
    this.clearTownMeshes();
    const { season, dusk, vitality, waterHealth, canopy, corpStreets, muniFiber, darkSky } = env;
    const pal = SEASON_GRASS[season] || SEASON_GRASS.spring;
    const baseGrass = mixColorHex(pal.lush, pal.dry, (65 - vitality) / 50);
    const riverCol = mixColorHex('#27b8ce', '#767d58', (70 - waterHealth) / 55);

    const terrainB = new MeshBuilder();
    const emissiveB = new MeshBuilder();

    const n = GRID_SIZE;

    // 1. Surrounding warm valley meadow/farmland floor + extended Cedar River & valley highways (1 draw call!)
    const valleyFloor = buildValleyFloorMesh(town, season, vitality, riverCol);
    this.townGroup.add(valleyFloor.mesh);
    this.disposables.push(valleyFloor.geo, valleyFloor.mat);

    const pineInstances = [];
    const leafInstances = [];
    const trunkInstances = [];

    // Scatter scenic valley pines & meadows around the perimeter outside the 18x18 town (reuses existing tree instancing = 0 extra draw calls!)
    const outerRng = createRng(912);
    for (let k = 0; k < 110; k++) {
      const ang = (k / 110) * Math.PI * 2 + (outerRng() - 0.5) * 0.14;
      const dist = 13.8 + outerRng() * 14.5;
      const tx = n * 0.5 + Math.cos(ang) * dist;
      const tz = n * 0.5 + Math.sin(ang) * dist;
      // Keep clear of the 18x18 town footprint, extended Cedar River, and highway strips
      if (tx > -0.6 && tx < n + 0.6 && tz > -0.6 && tz < n + 0.6) continue;
      if (tx > 13.2 && tx < 16.8) continue;
      if (Math.abs(tz - 8.5) < 1.6 || Math.abs(tx - 8.5) < 1.6) continue;
      const ts = 0.88 + outerRng() * 0.78;
      const r = outerRng();
      trunkInstances.push({ x: tx, y: -0.008, z: tz, s: ts });
      if (r > 0.22) {
        pineInstances.push({ x: tx, y: -0.008, z: tz, s: ts, color: pickPineColor(season, r) });
      } else {
        leafInstances.push({ x: tx, y: -0.008, z: tz, s: ts, color: pickBroadleafColor(season, r) });
      }
    }

    // 2. Build all 18x18 ground tiles, roads, river, bridges, lamps & collect tree instances
    for (let i = 0; i < town.tiles.length; i++) {
      const tile = town.tiles[i];
      const { u, v, elev: z, kind, seed } = tile;

      // Elevated ridge cliff walls where neighbor elevation is lower
      if (z > 0.05) {
        const nbrs = [
          [0, 1, 'south'],
          [0, -1, 'north'],
          [1, 0, 'east'],
          [-1, 0, 'west'],
        ];
        for (const [du, dv, side] of nbrs) {
          const nt = town.get(u + du, v + dv);
          const nz = nt ? Math.max(0, nt.elev) : 0;
          if (z > nz + 0.02) {
            const y0 = nz * Z_SCALE;
            const y1 = z * Z_SCALE;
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

      if (kind === 'water') {
        this.waterTiles.push({ u, v, z });
        terrainB.addGroundQuad(u, v, u + 1, v + 1, z, riverCol);

        // Recessed river banks on sides adjoining land
        for (const [du, dv, side] of [
          [-1, 0, 'west'],
          [1, 0, 'east'],
          [0, -1, 'north'],
          [0, 1, 'south'],
        ]) {
          const nt = town.get(u + du, v + dv);
          if (!nt || nt.kind === 'water' || nt.kind === 'bridge') continue;
          const topY = nt.elev * Z_SCALE;
          const botY = z * Z_SCALE;
          const bankCol = '#8a7a5c';
          if (side === 'west') {
            terrainB.addQuadRaw([u, botY, v], [u, botY, v + 1], [u, topY, v + 1], [u, topY, v], bankCol);
            terrainB.addGroundQuad(u, v, u + 0.14, v + 1, z + 0.015, shadeHex(riverCol, 0.84));
          } else if (side === 'east') {
            terrainB.addQuadRaw([u + 1, botY, v + 1], [u + 1, botY, v], [u + 1, topY, v], [u + 1, topY, v + 1], shadeHex(bankCol, 0.9));
            terrainB.addGroundQuad(u + 0.86, v, u + 1, v + 1, z + 0.015, shadeHex(riverCol, 1.18));
          } else if (side === 'north') {
            terrainB.addQuadRaw([u + 1, botY, v], [u, botY, v], [u, topY, v], [u + 1, topY, v], bankCol);
          } else {
            terrainB.addQuadRaw([u, botY, v + 1], [u + 1, botY, v + 1], [u + 1, topY, v + 1], [u, topY, v + 1], bankCol);
          }
        }

        continue;
      }

      if (kind === 'bridge') {
        this.waterTiles.push({ u, v, z: -0.35 });
        terrainB.addGroundQuad(u, v, u + 1, v + 1, -0.35, riverCol);
        // Bridge deck + piers + guardrails + yellow center markings
        terrainB.addBox(u, v + 0.06, u + 1, v + 0.94, -0.02, 0.12, '#7d8088');
        terrainB.addBox(u + 0.06, v + 0.1, u + 0.18, v + 0.22, -0.45, -0.02, '#9a968c');
        terrainB.addBox(u + 0.82, v + 0.78, u + 0.94, v + 0.9, -0.45, -0.02, '#9a968c');
        // Sidewalks & rails
        terrainB.addBox(u, v + 0.05, u + 1, v + 0.12, 0.12, 0.28, '#e2dcd0');
        terrainB.addBox(u, v + 0.88, u + 1, v + 0.95, 0.12, 0.28, '#e2dcd0');
        // Center dashes
        terrainB.addGroundQuad(u + 0.12, v + 0.48, u + 0.42, v + 0.52, 0.135, '#f2d272');
        terrainB.addGroundQuad(u + 0.58, v + 0.48, u + 0.88, v + 0.52, 0.135, '#f2d272');
        continue;
      }

      if (kind === 'road') {
        const eastRoad = isRoadTile(u + 1, v, town);
        const westRoad = isRoadTile(u - 1, v, town);
        const southRoad = isRoadTile(u, v + 1, town);
        const northRoad = isRoadTile(u, v - 1, town);

        // Cream sidewalk base (slightly raised curb along non-road edges)
        terrainB.addGroundQuad(u, v, u + 1, v + 1, z, '#e7d4ad');
        if (!northRoad && !(v === 0 && southRoad)) {
          terrainB.addBox(u, v, u + 1, v + 0.11, z, z + 0.055, '#ead8b4');
        }
        if (!southRoad && !(v === n - 1 && northRoad)) {
          terrainB.addBox(u, v + 0.89, u + 1, v + 1, z, z + 0.055, '#ead8b4');
        }
        if (!westRoad && !(u === 0 && eastRoad)) {
          terrainB.addBox(u, v, u + 0.11, v + 1, z, z + 0.055, '#ead8b4');
        }
        if (!eastRoad && !(u === n - 1 && westRoad)) {
          terrainB.addBox(u + 0.89, v, u + 1, v + 1, z, z + 0.055, '#ead8b4');
        }

        // Asphalt surface
        const roadCol = '#586070';
        const rz = z + 0.015;
        terrainB.addGroundQuad(u + 0.1, v + 0.1, u + 0.9, v + 0.9, rz, roadCol);
        if (eastRoad || (u === n - 1 && westRoad)) terrainB.addGroundQuad(u + 0.88, v + 0.1, u + 1, v + 0.9, rz, roadCol);
        if (westRoad || (u === 0 && eastRoad)) terrainB.addGroundQuad(u, v + 0.1, u + 0.12, v + 0.9, rz, roadCol);
        if (southRoad || (v === n - 1 && northRoad)) terrainB.addGroundQuad(u + 0.1, v + 0.88, u + 0.9, v + 1, rz, roadCol);
        if (northRoad || (v === 0 && southRoad)) terrainB.addGroundQuad(u + 0.1, v, u + 0.9, v + 0.12, rz, roadCol);

        // Crosswalks or lane markings
        const alongU = westRoad || eastRoad;
        const alongV = northRoad || southRoad;
        const mz = z + 0.025;
        if (alongU && alongV) {
          for (let c = 0; c < 4; c++) {
            const a = 0.21 + c * 0.16;
            if (eastRoad) terrainB.addGroundQuad(u + 0.82, v + a, u + 0.96, v + a + 0.075, mz, '#e3dec9');
            if (southRoad) terrainB.addGroundQuad(u + a, v + 0.82, u + a + 0.075, v + 0.96, mz, '#e3dec9');
          }
        } else {
          const lineCol = v === 8 || u === 8 ? '#ffc856' : '#c0c4c8';
          for (const a of [0.1, 0.58]) {
            if (alongU) terrainB.addGroundQuad(u + a, v + 0.48, u + a + 0.28, v + 0.52, mz, lineCol);
            if (alongV) terrainB.addGroundQuad(u + 0.48, v + a, u + 0.52, v + a + 0.28, mz, lineCol);
          }
        }

        // Street lamps on sidewalk corner
        if ((u + v) % 3 === 0) {
          const lx = u + 0.06;
          const lz = v + 0.06;
          const poleCol = corpStreets ? '#2a2438' : '#293e4d';
          const lampCol = corpStreets
            ? dusk > 0.15 ? '#d19eff' : '#efe3ff'
            : darkSky
              ? dusk > 0.15 ? '#ffaa3b' : '#f2c77c'
              : dusk > 0.15 ? '#ffdb73' : '#fff8d7';
          terrainB.addCylinder(lx, lz, 0.018, 0.014, z + 0.04, z + 1.24, poleCol, 5);
          // Lantern arm & cap
          terrainB.addBox(lx - 0.04, lz - 0.04, lx + 0.04, lz + 0.04, z + 1.38, z + 1.45, poleCol);
          emissiveB.addBox(lx - 0.036, lz - 0.036, lx + 0.036, lz + 0.036, z + 1.2, z + 1.38, lampCol);
          if (corpStreets) {
            emissiveB.addBox(lx - 0.04, lz - 0.04, lx + 0.04, lz + 0.04, z + 0.72, z + 0.92, '#9b52f5');
          } else if (muniFiber) {
            emissiveB.addBox(lx - 0.035, lz - 0.035, lx + 0.035, lz + 0.035, z + 0.74, z + 0.9, '#29a882');
          }
        } else if (canopy && (u + v) % 3 === 1 && z < 0.2) {
          // Street canopy sapling on the sidewalk corner
          const tx = u + 0.06;
          const tz = v + 0.06;
          const ty = z * Z_SCALE;
          const ts = 0.58;
          trunkInstances.push({ x: tx, y: ty, z: tz, s: ts });
          leafInstances.push({ x: tx, y: ty, z: tz, s: ts, color: pickBroadleafColor(season, seed) });
        }
        continue;
      }

      // Grass, trees, or lot base ground tile
      const tileCol = shadeHex(baseGrass, 1 + (seed - 0.5) * 0.09);
      terrainB.addGroundQuad(u, v, u + 1, v + 1, z, tileCol);

      // Subtle grass tufts / wildflowers on open grass
      if (kind === 'grass' || kind === 'trees') {
        const fx = u + 0.18 + 0.64 * hash2(u, v, 1);
        const fz = v + 0.18 + 0.64 * hash2(u, v, 2);
        terrainB.addGroundQuad(fx, fz, fx + 0.07, fz + 0.07, z + 0.012, season === 'winter' ? '#f3fbff' : '#fff8b8');
      }

      // Collect instanced trees for trees/grass tiles
      if (kind === 'trees' || kind === 'grass') {
        const wooded = kind === 'trees';
        const count = wooded ? 3 + Math.floor(seed * 3) : seed > 0.55 ? 1 : 0;
        for (let k = 0; k < count; k++) {
          const r = hash2(u + k * 24, v, 42);
          const tx = u + 0.16 + 0.68 * r;
          const tz = v + 0.14 + 0.72 * ((k + 0.5) / count);
          const ty = z * Z_SCALE;
          const ts = (wooded ? 0.84 : 0.66) + 0.45 * hash2(v, u, k);
          const pine = z > 0.2 || r > 0.42;
          trunkInstances.push({ x: tx, y: ty, z: tz, s: ts });
          if (pine) {
            pineInstances.push({ x: tx, y: ty, z: tz, s: ts, color: pickPineColor(season, r) });
          } else {
            leafInstances.push({ x: tx, y: ty, z: tz, s: ts, color: pickBroadleafColor(season, r) });
          }
        }
      }
    }

    // Add merged opaque terrain mesh (1 draw call!)
    const terrainGeo = terrainB.build();
    if (terrainGeo) {
      const m = new Mesh(terrainGeo, SHARED_LAMBERT_VC);
      m.name = 'GroundTerrain';
      this.groundMesh = m;
      this.townGroup.add(m);
      this.disposables.push(terrainGeo);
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
    if (trunkInstances.length > 0) {
      const trunks = new InstancedMesh(this.trunkGeo, this.trunkMat, trunkInstances.length);
      for (let i = 0; i < trunkInstances.length; i++) {
        const t = trunkInstances[i];
        _mat4.makeScale(t.s, t.s, t.s);
        _mat4.setPosition(t.x, t.y, t.z);
        trunks.setMatrixAt(i, _mat4);
      }
      trunks.instanceMatrix.needsUpdate = true;
      this.townGroup.add(trunks);
      this.disposables.push(trunks);
    }

    if (pineInstances.length > 0) {
      const pines = new InstancedMesh(this.pineGeo, this.foliageMat, pineInstances.length);
      for (let i = 0; i < pineInstances.length; i++) {
        const t = pineInstances[i];
        _mat4.makeScale(t.s, t.s, t.s);
        _mat4.setPosition(t.x, t.y, t.z);
        pines.setMatrixAt(i, _mat4);
        _col.set(t.color);
        pines.setColorAt(i, _col);
      }
      pines.instanceMatrix.needsUpdate = true;
      if (pines.instanceColor) pines.instanceColor.needsUpdate = true;
      this.townGroup.add(pines);
      this.disposables.push(pines);
    }

    if (leafInstances.length > 0) {
      const leaves = new InstancedMesh(this.leafGeo, this.foliageMat, leafInstances.length);
      for (let i = 0; i < leafInstances.length; i++) {
        const t = leafInstances[i];
        _mat4.makeScale(t.s, t.s, t.s);
        _mat4.setPosition(t.x, t.y, t.z);
        leaves.setMatrixAt(i, _mat4);
        _col.set(t.color);
        leaves.setColorAt(i, _col);
      }
      leaves.instanceMatrix.needsUpdate = true;
      if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
      this.townGroup.add(leaves);
      this.disposables.push(leaves);
    }

    // Animated water shimmer streaks (1 draw call!)
    const glintCount = this.waterTiles.length * 3;
    if (glintCount > 0) {
      this.glintMesh = new InstancedMesh(this.glintGeo, this.glintMat, glintCount);
      this.townGroup.add(this.glintMesh);
      this.disposables.push(this.glintMesh);
    }

    // Animated waterfall glints (1 draw call!)
    const wfCount = this.waterfallTiles.length * 4;
    if (wfCount > 0) {
      this.wfGlintMesh = new InstancedMesh(this.wfGlintGeo, this.wfGlintMat, wfCount);
      this.townGroup.add(this.wfGlintMesh);
      this.disposables.push(this.wfGlintMesh);
    }
  }

  updateAnimation(clock, dusk, reducedMotion = false) {
    const t = reducedMotion ? 0 : clock;

    // Update sky dome gradient for day/dusk cycle
    const duskBucket = dusk > 0.35 ? 1 : 0;
    if (duskBucket !== this.lastDuskBucket) {
      this.lastDuskBucket = duskBucket;
      this.skyDome.geometry = duskBucket ? this.duskSkyGeo : this.daySkyGeo;
    }
    // Smooth warm-to-twilight sun & cloud tint
    _col.set(mixColorHex('#ffffff', '#c7b8e6', dusk * 0.75));
    this.cloudMat.color.copy(_col);
    this.sunMesh.visible = dusk < 0.5;
    this.sunMat.color.set(mixColorHex('#fff8d4', '#ffaa6e', Math.min(1, dusk * 2)));

    // Gently drift instanced clouds across the valley sky
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      _mat4.makeScale(c.sx, c.sy, c.sz);
      _mat4.setPosition(
        c.baseX + Math.sin(t * 0.03 * c.speed + i) * 6.5,
        c.baseY,
        c.baseZ + Math.cos(t * 0.025 * c.speed + i * 1.4) * 4.0,
      );
      this.cloudInst.setMatrixAt(i, _mat4);
    }
    this.cloudInst.instanceMatrix.needsUpdate = true;

    // Animate Cedar River shimmer glints
    if (this.glintMesh && this.waterTiles.length > 0) {
      let idx = 0;
      for (let i = 0; i < this.waterTiles.length; i++) {
        const wt = this.waterTiles[i];
        const y = wt.z * Z_SCALE + 0.008;
        for (let k = 0; k < 3; k++) {
          const a = wt.u + 0.16 + k * 0.32;
          const b = wt.v + 0.1 + ((t * 0.42 + hash2(k, wt.v, wt.u)) % 1) * 0.8;
          const s = 0.65 + 0.45 * Math.sin(t * 2.2 + wt.v + k * 1.7);
          _mat4.makeScale(s, 1, s);
          _mat4.setPosition(a, y, b);
          this.glintMesh.setMatrixAt(idx++, _mat4);
        }
      }
      this.glintMesh.instanceMatrix.needsUpdate = true;
    }

    // Animate waterfall streaks
    if (this.wfGlintMesh && this.waterfallTiles.length > 0) {
      let idx = 0;
      for (let i = 0; i < this.waterfallTiles.length; i++) {
        const wt = this.waterfallTiles[i];
        for (let k = 0; k < 4; k++) {
          const a = wt.u + 0.14 + k * 0.24;
          const zFall = -0.5 - ((t * 1.6 + hash2(k, wt.u, 4)) % 1) * 3.1;
          _mat4.makeScale(1, 1, 1);
          _mat4.setPosition(a, zFall * Z_SCALE, GRID_SIZE + 0.04);
          this.wfGlintMesh.setMatrixAt(idx++, _mat4);
        }
      }
      this.wfGlintMesh.instanceMatrix.needsUpdate = true;
    }
  }
}

export function pickPineColor(season, seed) {
  if (season === 'winter') return seed > 0.5 ? '#c8dedb' : '#9bbdbf';
  return seed > 0.68 ? '#1b7a6b' : '#2f8255';
}

export function pickBroadleafColor(season, seed) {
  if (season === 'winter') return '#dcecf2';
  if (season === 'autumn') return seed > 0.28 ? '#f59f31' : '#db5c31';
  if (season === 'spring' && seed < 0.14) return '#ffa99a';
  return seed > 0.25 ? '#6ea836' : '#3d9655';
}
