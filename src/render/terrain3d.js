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
  const geo = new SphereGeometry(110, 16, 12);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  const zenith = mixColorHex('#6cc4d8', '#232854', dusk);
  const upper = mixColorHex('#b6e8e2', '#3f3d73', dusk);
  const mid = mixColorHex('#ffe6ba', '#9c6375', dusk);
  const horiz = mixColorHex('#ffca91', '#e88b63', dusk);
  const lower = mixColorHex('#89c8c4', '#2c415c', dusk);

  const stops = [
    [1.0, zenith],
    [0.44, upper],
    [0.1, mid],
    [-0.04, horiz],
    [-0.24, lower],
    [-1.0, '#1f5e73'],
  ];

  for (let i = 0; i < pos.count; i++) {
    const ny = pos.getY(i) / 110;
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

// Fast vertex-colored radial lake geometry (zero texture sampling!)
function makeLakeGeo() {
  const geo = new PlaneGeometry(160, 160, 12, 12);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const d = Math.min(1, Math.hypot(x, z) / 80);
    const hex = d < 0.45 ? mixColorHex('#3aa5b5', '#2b8a9c', d / 0.45) : mixColorHex('#2b8a9c', '#18596e', (d - 0.45) / 0.55);
    _col.set(hex);
    colors[i * 3] = _col.r;
    colors[i * 3 + 1] = _col.g;
    colors[i * 3 + 2] = _col.b;
  }
  geo.setAttribute('color', new BufferAttribute(colors, 3));
  return geo;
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

  // 3 concentric mountain ridge rings surrounding the valley so every street view direction has scenic horizons
  const rings = [
    { radius: 27, baseH: -1.4, minH: 1.4, maxH: 4.5, segs: 64, topCol: '#327974', baseCol: '#1f5e62' },
    { radius: 42, baseH: -1.5, minH: 3.2, maxH: 8.6, segs: 72, topCol: '#598b90', baseCol: '#386f76' },
    { radius: 60, baseH: -1.6, minH: 5.5, maxH: 13.5, segs: 80, topCol: '#9aa4b0', baseCol: '#c4ab9e' },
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
        (rng() - 0.5) * 0.16;
      const t = Math.max(0, Math.min(1, 0.5 + wave * 0.55));
      const h = ring.minH + (ring.maxH - ring.minH) * t;
      const rad = ring.radius + (rng() - 0.5) * 2.2;
      pts.push({
        x: cx + Math.cos(a) * rad,
        z: cz + Math.sin(a) * rad,
        bx: cx + Math.cos(a) * (rad - 2.6),
        bz: cz + Math.sin(a) * (rad - 2.6),
        h,
      });
    }

    for (let i = 0; i < ring.segs; i++) {
      const p0 = pts[i];
      const p1 = pts[(i + 1) % ring.segs];
      const col = mixColorHex(ring.baseCol, ring.topCol, (p0.h - ring.minH) / Math.max(0.1, ring.maxH - ring.minH));
      // Inner sunlit slope facing the town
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
        shadeHex(col, 0.85),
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

    // Surrounding valley lake (vertex-colored, zero texture sampling, early-Z after town!)
    this.lakeMat = new MeshBasicMaterial({ vertexColors: true, fog: false });
    this.lakeMesh = new Mesh(makeLakeGeo(), this.lakeMat);
    this.lakeMesh.position.set(GRID_SIZE * 0.5, -1.42, GRID_SIZE * 0.5);
    this.lakeMesh.renderOrder = 9;
    this.backdropGroup.add(this.lakeMesh);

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

    // 1. Cut-strata diorama pedestal on all 4 sides down to the valley lake
    const strata = [
      [0, -0.48, '#648936', '#4a7038'],
      [-0.48, -0.88, '#7b542f', '#564039'],
      [-0.88, -1.85, '#bc8052', '#87584b'],
      [-1.85, -2.8, '#995f45', '#69474a'],
      [-2.8, -3.95, '#604746', '#3c3943'],
    ];
    for (const [zTop, zBot, colA, colB] of strata) {
      const yTop = zTop * Z_SCALE;
      const yBot = zBot * Z_SCALE;
      // South (+Z = n)
      terrainB.addQuadRaw([0, yBot, n], [n, yBot, n], [n, yTop, n], [0, yTop, n], colA);
      // East (+X = n)
      terrainB.addQuadRaw([n, yBot, n], [n, yBot, 0], [n, yTop, 0], [n, yTop, n], colB);
      // North (-Z = 0)
      terrainB.addQuadRaw([n, yBot, 0], [0, yBot, 0], [0, yTop, 0], [n, yTop, 0], shadeHex(colB, 0.92));
      // West (-X = 0)
      terrainB.addQuadRaw([0, yBot, 0], [0, yBot, n], [0, yTop, n], [0, yTop, 0], shadeHex(colA, 0.95));
    }

    const pineInstances = [];
    const leafInstances = [];
    const trunkInstances = [];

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

        // Waterfall cascading off the south edge of the diorama
        if (v === n - 1) {
          this.waterfallTiles.push({ u, v });
          for (let s = 0; s < 6; s++) {
            const a = u + s / 6;
            const b2 = a + 1 / 6;
            const wCol = shadeHex(riverCol, 0.98 + hash2(s, u, 3) * 0.35);
            terrainB.addQuadRaw([a, -3.9 * Z_SCALE, n + 0.02], [b2, -3.9 * Z_SCALE, n + 0.02], [b2, z * Z_SCALE, n + 0.02], [a, z * Z_SCALE, n + 0.02], wCol);
          }
          // Foam splash pool at the waterfall base
          terrainB.addGroundQuad(u - 0.06, n + 0.02, u + 1.06, n + 0.55, -3.88, '#d7ffff');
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
