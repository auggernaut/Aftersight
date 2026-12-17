import {
  BoxGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  RingGeometry,
  SphereGeometry,
  Vector3,
} from 'three';
import {
  COOP_PAL,
  GATHER_WARM_COLORS,
  IDLE_MUTED_COLORS,
  MeshBuilder,
  SHARED_LAMBERT_VC,
  Z_SCALE,
  shadeHex,
} from './shared3d.js';

const _mat4 = new Matrix4();
const _pos = new Vector3();
const _quat = new Quaternion();
const _scale = new Vector3(1, 1, 1);
const _up = new Vector3(0, 1, 0);
const _col = new Color();

const MAX_CROWD = 80;
const MAX_PLACARDS = 24;
const MAX_HATS = 24;
const MAX_CARTS = 16;

// Helper to append a smooth-shaded UV sphere into MeshBuilder for charming stylized heads/hats/hair
function addSmoothSphereToBuilder(b, cx, cy, cz, rx, ry, rz, hex, latSeg = 12, lonSeg = 16, thetaStart = 0, thetaLength = Math.PI) {
  const ring = [];
  const normRing = [];
  for (let iy = 0; iy <= latSeg; iy++) {
    const v = iy / latSeg;
    const theta = thetaStart + v * thetaLength;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const row = [];
    const nRow = [];
    for (let ix = 0; ix <= lonSeg; ix++) {
      const phi = (ix / lonSeg) * Math.PI * 2;
      const nx = sinT * Math.cos(phi);
      const ny = cosT;
      const nz = sinT * Math.sin(phi);
      row.push([cx + rx * nx, cy + ry * ny, cz + rz * nz]);
      nRow.push([nx, ny, nz]);
    }
    ring.push(row);
    normRing.push(nRow);
  }
  const [cr, cg, cb] = (() => {
    _col.set(hex);
    return [_col.r, _col.g, _col.b];
  })();
  const pushSmoothTri = (p0, p1, p2, n0, n1, n2) => {
    b.pos.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
    b.norm.push(n0[0], n0[1], n0[2], n1[0], n1[1], n1[2], n2[0], n2[1], n2[2]);
    b.col.push(cr, cg, cb, cr, cg, cb, cr, cg, cb);
  };
  for (let iy = 0; iy < latSeg; iy++) {
    for (let ix = 0; ix < lonSeg; ix++) {
      const a = ring[iy][ix];
      const bPt = ring[iy + 1][ix];
      const c = ring[iy + 1][ix + 1];
      const d = ring[iy][ix + 1];
      const na = normRing[iy][ix];
      const nb = normRing[iy + 1][ix];
      const nc = normRing[iy + 1][ix + 1];
      const nd = normRing[iy][ix + 1];
      if (iy > 0 || thetaStart > 0.01) {
        pushSmoothTri(a, c, bPt, na, nc, nb);
      }
      if (iy < latSeg - 1 || thetaStart + thetaLength < Math.PI - 0.01) {
        pushSmoothTri(a, d, c, na, nd, nc);
      }
    }
  }
}

/**
 * Build a charming stylized articulated 3D character for a named resident.
 * Coordinate frame: origin at feet (y=0), facing +Z, height ~0.31 world units.
 */
function buildResidentRig(walker) {
  const app = walker.appearance || {
    outfit: '#3b7aa8',
    accent: '#f0c24b',
    skin: '#f0c4a2',
    hair: '#3b2d24',
    prop: 'trucker_cap',
  };
  const prop = app.prop || 'trucker_cap';

  const root = new Group();
  root.name = `Resident_${walker.id}`;
  root.userData = { residentId: walker.id, name: walker.name };

  const disposables = [];

  // 1. Torso + outfit + role props (pivoted around hips so idle breathing feels natural)
  const torsoB = new MeshBuilder();
  // Main jacket/shirt torso (y: 0.095..0.195)
  torsoB.addCylinder(0, 0, 0.044, 0.038, 0.095, 0.198, app.outfit, 8, true);
  // Warm collar/neck
  torsoB.addCylinder(0, 0, 0.02, 0.018, 0.192, 0.214, app.skin, 7, true);
  // Belt / hem line
  torsoB.addCylinder(0, 0, 0.045, 0.045, 0.092, 0.108, shadeHex(app.outfit, 0.65), 8, true);

  if (prop === 'apron') {
    // Mei / Baker: crisp white diner apron across front + pocket
    torsoB.addBox(-0.034, 0.032, 0.034, 0.048, 0.088, 0.175, app.accent, { rawY: true });
    torsoB.addBox(-0.018, 0.042, 0.018, 0.052, 0.11, 0.135, shadeHex(app.accent, 0.92), { rawY: true });
  } else if (prop === 'nurse_cross') {
    // Rosa / Nurse: white chest badge with red cross + draped dark stethoscope
    torsoB.addBox(-0.022, 0.034, 0.022, 0.047, 0.135, 0.178, '#ffffff', { rawY: true });
    torsoB.addBox(-0.005, 0.042, 0.005, 0.05, 0.142, 0.172, app.accent, { rawY: true });
    torsoB.addBox(-0.014, 0.042, 0.014, 0.05, 0.152, 0.162, app.accent, { rawY: true });
    // Stethoscope collar tubing
    torsoB.addBeam([-0.024, 0.026, 0.19], [-0.022, 0.038, 0.145], 0.0045, '#2b3440', true);
    torsoB.addBeam([0.024, 0.026, 0.19], [0.022, 0.038, 0.145], 0.0045, '#2b3440', true);
  } else if (prop === 'trucker_cap') {
    // Dale / Mechanic: rugged jacket lapels & cream undershirt V
    torsoB.addBox(-0.014, 0.032, 0.014, 0.046, 0.13, 0.195, '#efe7d6', { rawY: true });
    torsoB.addBox(-0.032, 0.033, -0.014, 0.046, 0.125, 0.194, shadeHex(app.outfit, 0.82), { rawY: true });
    torsoB.addBox(0.014, 0.033, 0.032, 0.046, 0.125, 0.194, shadeHex(app.outfit, 0.82), { rawY: true });
  } else if (prop === 'straw_hat') {
    // Tessa / Farmer: denim overalls straps + warm shirt collar
    torsoB.addBox(-0.024, 0.032, -0.012, 0.046, 0.11, 0.192, '#3a5d7c', { rawY: true });
    torsoB.addBox(0.012, 0.032, 0.024, 0.046, 0.11, 0.192, '#3a5d7c', { rawY: true });
    torsoB.addBox(-0.028, 0.034, 0.028, 0.047, 0.105, 0.152, '#3a5d7c', { rawY: true });
  } else if (prop === 'book') {
    // Jaylen / Student: varsity jacket cream stripes
    torsoB.addBox(-0.01, 0.034, 0.01, 0.046, 0.11, 0.192, app.accent, { rawY: true });
  } else if (prop === 'laptop') {
    // Priya / Tech: cozy hood collar & accent zipper
    torsoB.addBox(-0.006, 0.034, 0.006, 0.046, 0.11, 0.192, app.accent, { rawY: true });
    torsoB.addCylinder(0, -0.01, 0.035, 0.032, 0.185, 0.205, shadeHex(app.outfit, 0.85), 8, true);
  }

  const torsoGeo = torsoB.build();
  const torsoMesh = new Mesh(torsoGeo, SHARED_LAMBERT_VC);
  disposables.push(torsoGeo);
  root.add(torsoMesh);

  // 2. Head + smooth stylized face (expressive eyes, rosy cheeks, warm curved smile) + hair + signature hat
  const headGroup = new Group();
  headGroup.position.set(0, 0.244, 0);
  const headB = new MeshBuilder();

  // Smooth rounded warm head
  addSmoothSphereToBuilder(headB, 0, 0, 0, 0.049, 0.051, 0.048, app.skin, 9, 12);

  // Expressive eyes + tiny white highlights + soft rosy cheeks + warm smile
  addSmoothSphereToBuilder(headB, -0.016, 0.005, 0.044, 0.0052, 0.0058, 0.004, '#1e1b18', 4, 6);
  addSmoothSphereToBuilder(headB, 0.016, 0.005, 0.044, 0.0052, 0.0058, 0.004, '#1e1b18', 4, 6);
  addSmoothSphereToBuilder(headB, -0.014, 0.007, 0.0475, 0.0018, 0.0018, 0.0015, '#ffffff', 3, 5);
  addSmoothSphereToBuilder(headB, 0.018, 0.007, 0.0475, 0.0018, 0.0018, 0.0015, '#ffffff', 3, 5);
  // Subtle warm cheeks
  addSmoothSphereToBuilder(headB, -0.026, -0.006, 0.039, 0.008, 0.005, 0.003, '#e89b8a', 4, 5);
  addSmoothSphereToBuilder(headB, 0.026, -0.006, 0.039, 0.008, 0.005, 0.003, '#e89b8a', 4, 5);
  // Subtle rounded nose & curved friendly smile
  addSmoothSphereToBuilder(headB, 0, -0.004, 0.047, 0.0042, 0.0038, 0.004, shadeHex(app.skin, 0.92), 4, 5);
  headB.addBeam([-0.011, 0.0465, -0.0155], [0, 0.0488, -0.0185], 0.0022, '#7d473a', true);
  headB.addBeam([0, 0.0488, -0.0185], [0.011, 0.0465, -0.0155], 0.0022, '#7d473a', true);

  // Hair & headwear per role (smooth shaded!)
  if (prop === 'trucker_cap') {
    addSmoothSphereToBuilder(headB, 0, 0.005, -0.006, 0.051, 0.048, 0.049, app.hair, 6, 10, 0, Math.PI * 0.62);
    addSmoothSphereToBuilder(headB, 0, 0.013, 0.002, 0.053, 0.045, 0.053, app.accent, 6, 10, 0, Math.PI * 0.54);
    headB.addCylinder(0, 0.038, 0.046, 0.044, 0.014, 0.021, '#203c58', 8, true);
  } else if (prop === 'straw_hat') {
    addSmoothSphereToBuilder(headB, 0, 0.0, -0.012, 0.051, 0.047, 0.047, app.hair, 6, 10, 0, Math.PI * 0.68);
    headB.addCylinder(0, 0, 0.095, 0.092, 0.026, 0.035, app.accent, 12, true);
    headB.addCylinder(0, 0, 0.054, 0.045, 0.035, 0.068, shadeHex(app.accent, 0.95), 10, true);
    headB.addCylinder(0, 0, 0.056, 0.055, 0.034, 0.044, '#8a5024', 10, true);
  } else if (prop === 'nurse_cross') {
    addSmoothSphereToBuilder(headB, 0, 0.006, -0.004, 0.053, 0.051, 0.051, app.hair, 6, 10, 0, Math.PI * 0.62);
    addSmoothSphereToBuilder(headB, 0, 0.005, -0.049, 0.022, 0.022, 0.02, app.hair, 5, 7);
    headB.addBox(-0.032, -0.012, 0.032, 0.02, 0.044, 0.072, '#ffffff', { rawY: true });
    headB.addBox(-0.005, 0.018, 0.005, 0.024, 0.049, 0.067, app.accent, { rawY: true });
    headB.addBox(-0.012, 0.018, 0.012, 0.024, 0.055, 0.061, app.accent, { rawY: true });
  } else if (prop === 'apron') {
    addSmoothSphereToBuilder(headB, 0, 0.005, -0.004, 0.054, 0.053, 0.053, app.hair, 6, 10, 0, Math.PI * 0.68);
    headB.addCylinder(0, 0, 0.055, 0.054, 0.022, 0.032, '#fff5df', 10, true);
  } else {
    addSmoothSphereToBuilder(headB, 0, 0.008, -0.004, 0.053, 0.051, 0.052, app.hair, 6, 10, 0, Math.PI * 0.64);
    if (prop === 'laptop') {
      addSmoothSphereToBuilder(headB, -0.036, -0.008, -0.012, 0.024, 0.032, 0.026, app.hair, 5, 7);
      addSmoothSphereToBuilder(headB, 0.036, -0.008, -0.012, 0.024, 0.032, 0.026, app.hair, 5, 7);
    }
  }

  const headGeo = headB.build();
  const headMesh = new Mesh(headGeo, SHARED_LAMBERT_VC);
  disposables.push(headGeo);
  headGroup.add(headMesh);
  root.add(headGroup);

  // 3. Articulated Legs (pivoted at hips y = 0.095)
  const pantsCol = prop === 'straw_hat' ? '#3a5572' : '#2c3947';
  const bootCol = prop === 'straw_hat' ? '#7a4b2a' : '#232830';
  const makeLeg = () => {
    const lb = new MeshBuilder();
    lb.addCylinder(0, 0, 0.016, 0.018, -0.072, 0, pantsCol, 6, true);
    lb.addBox(-0.016, -0.014, 0.016, 0.028, -0.095, -0.068, bootCol, { rawY: true });
    const g = lb.build();
    disposables.push(g);
    return new Mesh(g, SHARED_LAMBERT_VC);
  };
  const leftLeg = makeLeg();
  leftLeg.position.set(-0.02, 0.095, 0);
  const rightLeg = makeLeg();
  rightLeg.position.set(0.02, 0.095, 0);
  root.add(leftLeg, rightLeg);

  // 4. Articulated Arms (pivoted at shoulders y = 0.186) + held props (book / laptop)
  const makeArm = (side) => {
    const ab = new MeshBuilder();
    addSmoothSphereToBuilder(ab, 0, 0, 0, 0.015, 0.015, 0.015, shadeHex(app.outfit, 0.96), 5, 7);
    ab.addCylinder(0, 0, 0.012, 0.015, -0.066, 0.002, shadeHex(app.outfit, 0.94), 8, true);
    addSmoothSphereToBuilder(ab, 0, -0.074, 0, 0.012, 0.012, 0.012, app.skin, 6, 8);
    if (side === 1 && prop === 'book') {
      // Textbook held under right arm
      ab.addBox(0.006, -0.018, 0.026, 0.036, -0.068, -0.022, app.accent, { rawY: true });
      ab.addBox(0.01, -0.014, 0.022, 0.032, -0.065, -0.056, '#fff9ea', { rawY: true });
    } else if (side === 1 && prop === 'laptop') {
      // Sleek silver laptop with glowing cyan accent
      ab.addBox(0.006, -0.02, 0.022, 0.038, -0.072, -0.026, '#d7e3ec', { rawY: true });
      ab.addBox(0.02, -0.012, 0.025, 0.03, -0.064, -0.034, app.accent, { rawY: true });
    }
    const g = ab.build();
    disposables.push(g);
    return new Mesh(g, SHARED_LAMBERT_VC);
  };
  const leftArm = makeArm(-1);
  leftArm.position.set(-0.048, 0.186, 0);
  const rightArm = makeArm(1);
  rightArm.position.set(0.048, 0.186, 0);
  root.add(leftArm, rightArm);

  return {
    id: walker.id,
    name: walker.name,
    prop,
    outfit: app.outfit,
    root,
    torsoMesh,
    headGroup,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    yaw: 0,
    disposables,
  };
}

export class Characters3D {
  constructor() {
    this.group = new Group();
    this.group.name = 'CharactersRoot';

    // Active hero residents map: id -> rig
    this.residentRigs = new Map();
    this.residentGroup = new Group();
    this.group.add(this.residentGroup);

    // Instanced ground status rings + foot shadows for residents (2 draw calls total!)
    const ringGeo = new RingGeometry(0.11, 0.16, 18);
    ringGeo.rotateX(-Math.PI / 2);
    this.ringMat = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, side: DoubleSide, depthWrite: false });
    this.residentRings = new InstancedMesh(ringGeo, this.ringMat, 12);
    this.residentRings.count = 0;
    this.group.add(this.residentRings);

    const shadowGeo = new CircleGeometry(0.075, 10);
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadowMat = new MeshBasicMaterial({ color: '#0e1d22', transparent: true, opacity: 0.3, depthWrite: false });
    this.residentShadows = new InstancedMesh(shadowGeo, this.shadowMat, 12);
    this.residentShadows.count = 0;
    this.group.add(this.residentShadows);

    // Crowd pedestrians (walkers, pickets, solarCrew, workers, idle, gather) — InstancedMesh!
    const crowdTorsoB = new MeshBuilder();
    crowdTorsoB.addCylinder(0, 0, 0.035, 0.03, 0.065, 0.17, '#ffffff', 8, true);
    // Subtle arms at sides so background passersby read cleanly up close in street view
    crowdTorsoB.addCylinder(-0.04, 0, 0.01, 0.012, 0.095, 0.162, '#f2f2f2', 6, true);
    crowdTorsoB.addCylinder(0.04, 0, 0.01, 0.012, 0.095, 0.162, '#f2f2f2', 6, true);
    const crowdTorsoGeo = crowdTorsoB.build();
    const crowdHeadGeo = new SphereGeometry(0.036, 10, 8);
    crowdHeadGeo.translate(0, 0.206, 0);
    const crowdLegsB = new MeshBuilder();
    crowdLegsB.addCylinder(-0.016, 0, 0.012, 0.013, 0, 0.068, '#2b3744', 6, true);
    crowdLegsB.addCylinder(0.016, 0, 0.012, 0.013, 0, 0.068, '#2b3744', 6, true);
    const crowdLegsGeo = crowdLegsB.build();

    this.crowdMat = new MeshLambertMaterial({ color: '#ffffff' });
    this.crowdLegsMat = SHARED_LAMBERT_VC;

    this.crowdTorsos = new InstancedMesh(crowdTorsoGeo, this.crowdMat, MAX_CROWD);
    this.crowdHeads = new InstancedMesh(crowdHeadGeo, this.crowdMat, MAX_CROWD);
    this.crowdLegs = new InstancedMesh(crowdLegsGeo, this.crowdLegsMat, MAX_CROWD);
    this.crowdShadows = new InstancedMesh(shadowGeo, this.shadowMat, MAX_CROWD);

    // Picket signs (stick + placard)
    const signB = new MeshBuilder();
    signB.addBox(-0.008, -0.008, 0.008, 0.008, 0.06, 0.27, '#6b4d32', { rawY: true });
    signB.addBox(-0.075, -0.012, 0.075, 0.012, 0.24, 0.34, '#fff9ec', { rawY: true });
    signB.addBox(-0.06, -0.015, 0.06, 0.015, 0.275, 0.31, '#e35542', { rawY: true });
    this.picketSigns = new InstancedMesh(signB.build(), SHARED_LAMBERT_VC, MAX_PLACARDS);

    // Hard hats (for solarCrew)
    const hatGeo = new SphereGeometry(0.042, 7, 4, 0, Math.PI * 2, 0, Math.PI * 0.55);
    hatGeo.translate(0, 0.215, 0);
    this.hardHats = new InstancedMesh(hatGeo, new MeshLambertMaterial({ color: COOP_PAL.top }), MAX_HATS);

    // Companion shared bots & solar utility carts
    const cartB = new MeshBuilder();
    cartB.addBox(-0.06, -0.045, 0.06, 0.045, 0.02, 0.09, COOP_PAL.body, { rawY: true });
    cartB.addBox(-0.062, -0.047, 0.062, 0.047, 0.06, 0.092, COOP_PAL.stripe, { rawY: true });
    cartB.addBox(0.02, -0.048, 0.063, 0.048, 0.022, 0.062, COOP_PAL.accent, { rawY: true });
    this.carts = new InstancedMesh(cartB.build(), SHARED_LAMBERT_VC, MAX_CARTS);

    for (const im of [
      this.crowdTorsos,
      this.crowdHeads,
      this.crowdLegs,
      this.crowdShadows,
      this.picketSigns,
      this.hardHats,
      this.carts,
    ]) {
      im.count = 0;
      im.frustumCulled = false;
      this.group.add(im);
    }
    this.residentRings.frustumCulled = false;
    this.residentShadows.frustumCulled = false;
  }

  getResidentWorldPos(id) {
    const rig = this.residentRigs.get(id);
    if (!rig) return null;
    return rig.root.position;
  }

  getResidentMeshes() {
    const out = [];
    for (const rig of this.residentRigs.values()) {
      out.push(rig.root);
    }
    return out;
  }

  update(agents, town, clock, opts = {}) {
    const { hideResidents = false, streetResidentId = null, cameraPos = null, showRings = true } = opts;

    // 1. Update named hero residents
    const resWalkers = !hideResidents && agents?.residentWalkers ? agents.residentWalkers : [];
    const activeIds = new Set();

    let ringIdx = 0;
    for (let i = 0; i < resWalkers.length; i++) {
      const w = resWalkers[i];
      activeIds.add(w.id);

      let rig = this.residentRigs.get(w.id);
      const wantOutfit = w.appearance?.outfit || '';
      if (!rig || rig.name !== w.name || rig.outfit !== wantOutfit) {
        if (rig) {
          this.residentGroup.remove(rig.root);
          for (const d of rig.disposables) d.dispose();
        }
        rig = buildResidentRig(w);
        this.residentRigs.set(w.id, rig);
        this.residentGroup.add(rig.root);
      }

      const tile = town?.get(Math.floor(w.u), Math.floor(w.v));
      const baseY = (tile ? tile.elev : 0) * Z_SCALE + 0.008;
      const isFocusedStreet = streetResidentId === w.id;
      const isWalking = !isFocusedStreet && w.state === 'walking';

      // Smooth walk stride + gentle idle breathing (even when clock is paused in street view!)
      const walkBob = isWalking ? Math.abs(Math.sin(w.bobPhase)) * 0.022 : 0;
      const breath = Math.sin(clock * 2.4 + i * 1.7) * 0.005;
      const swing = isWalking ? Math.sin(w.bobPhase) * 0.52 : 0;

      rig.root.position.set(w.u, baseY + walkBob, w.v);
      rig.torsoMesh.position.y = breath;
      rig.headGroup.position.y = 0.244 + breath * 1.2;
      rig.headGroup.rotation.y = isFocusedStreet ? Math.sin(clock * 0.9) * 0.08 : 0;
      rig.headGroup.rotation.z = isFocusedStreet ? Math.sin(clock * 1.3) * 0.03 : 0;

      rig.leftLeg.rotation.x = swing;
      rig.rightLeg.rotation.x = -swing;
      const showArms = isFocusedStreet || !opts.compactArms;
      rig.leftArm.visible = showArms;
      rig.rightArm.visible = showArms;
      if (showArms) {
        rig.leftArm.rotation.x = -swing * 0.8 + (isFocusedStreet ? Math.sin(clock * 1.8) * 0.04 : 0);
        rig.rightArm.rotation.x = swing * 0.8 - (isFocusedStreet ? Math.sin(clock * 1.8) * 0.04 : 0);
      }

      // Facing yaw: in street view turn warmly toward camera; otherwise face walk direction
      let targetYaw = rig.yaw;
      if (isFocusedStreet && cameraPos) {
        targetYaw = Math.atan2(cameraPos.x - w.u, cameraPos.z - w.v) + 0.14;
      } else if (Math.abs(w.du || 0) + Math.abs(w.dv || 0) > 0.01) {
        targetYaw = Math.atan2(w.du || 0, w.dv || 0);
      } else {
        targetYaw = w.facingX >= 0 ? Math.PI * 0.25 : -Math.PI * 0.25;
      }
      // Shortest-angle smooth yaw interpolation
      let dyaw = targetYaw - rig.yaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      rig.yaw += dyaw * 0.22;
      rig.root.rotation.y = rig.yaw;

      // Ground contact shadow + status ring
      if (ringIdx < 12) {
        _mat4.makeScale(1, 1, 1);
        _mat4.setPosition(w.u, baseY + 0.003, w.v);
        this.residentShadows.setMatrixAt(ringIdx, _mat4);

        if (showRings && !isFocusedStreet) {
          const pulse = 1 + Math.sin(clock * 3.0 + i) * 0.05;
          _mat4.makeScale(pulse, 1, pulse);
          _mat4.setPosition(w.u, baseY + 0.005, w.v);
          this.residentRings.setMatrixAt(ringIdx, _mat4);
          const ringHex =
            w.status === 'thriving' ? '#3fd09b' : w.status === 'struggling' ? '#ff875c' : '#ffe08a';
          _col.set(ringHex);
          this.residentRings.setColorAt(ringIdx, _col);
        } else {
          _mat4.makeScale(0, 0, 0);
          _mat4.setPosition(w.u, -10, w.v);
          this.residentRings.setMatrixAt(ringIdx, _mat4);
        }
        ringIdx++;
      }
    }

    // Remove rigs for residents who left
    for (const [id, rig] of this.residentRigs.entries()) {
      if (!activeIds.has(id)) {
        this.residentGroup.remove(rig.root);
        for (const d of rig.disposables) d.dispose();
        this.residentRigs.delete(id);
      }
    }

    this.residentRings.count = ringIdx;
    this.residentShadows.count = ringIdx;
    this.residentRings.instanceMatrix.needsUpdate = true;
    if (this.residentRings.instanceColor) this.residentRings.instanceColor.needsUpdate = true;
    this.residentShadows.instanceMatrix.needsUpdate = true;

    // 2. Update crowd pedestrians (walkers + human siteAgents)
    let crowdIdx = 0;
    let signIdx = 0;
    let hatIdx = 0;
    let cartIdx = 0;

    const pushCrowdPerson = (u, v, baseY, bob, shirtHex, skinHex) => {
      if (crowdIdx >= MAX_CROWD) return;
      _pos.set(u, baseY + bob, v);
      _quat.identity();
      _scale.set(1, 1, 1);
      _mat4.compose(_pos, _quat, _scale);
      this.crowdTorsos.setMatrixAt(crowdIdx, _mat4);
      this.crowdHeads.setMatrixAt(crowdIdx, _mat4);
      this.crowdLegs.setMatrixAt(crowdIdx, _mat4);

      _col.set(shirtHex);
      this.crowdTorsos.setColorAt(crowdIdx, _col);
      _col.set(skinHex);
      this.crowdHeads.setColorAt(crowdIdx, _col);

      _pos.set(u, baseY + 0.004, v);
      _mat4.compose(_pos, _quat, _scale);
      this.crowdShadows.setMatrixAt(crowdIdx, _mat4);
      crowdIdx++;
    };

    const walkers = agents?.walkers || [];
    for (let i = 0; i < walkers.length; i++) {
      const w = walkers[i];
      const tile = town?.get(Math.floor(w.u), Math.floor(w.v));
      const baseY = (tile ? tile.elev : 0) * Z_SCALE + 0.01;
      const bob = Math.abs(Math.sin((w.bobPhase || 0) + clock * 2.5)) * 0.018;
      pushCrowdPerson(w.u, w.v, baseY, bob, w.color || '#3a82b8', '#f2cfb4');

      if (w.carryingBot && cartIdx < MAX_CARTS) {
        _pos.set(w.u + 0.12, baseY, w.v + 0.08);
        _quat.identity();
        _scale.set(0.75, 0.75, 0.75);
        _mat4.compose(_pos, _quat, _scale);
        this.carts.setMatrixAt(cartIdx++, _mat4);
      }
    }

    const siteAgents = agents?.siteAgents || [];
    for (let i = 0; i < siteAgents.length; i++) {
      const a = siteAgents[i];
      if (a.kind === 'crewBot') continue; // Drawn in traffic3d.js with articulated robot arm
      const tile = town?.get(Math.floor(a.tileU), Math.floor(a.tileV));
      const baseY = ((tile ? tile.elev : 0) + (a.zOff || 0.04)) * Z_SCALE;
      const animPhase = (a.phase || 0) + clock * 1.4;

      if (a.kind === 'solarCrew') {
        const bob = Math.abs(Math.sin(animPhase * 2.0)) * 0.014;
        pushCrowdPerson(a.u, a.v, baseY, bob, COOP_PAL.stripe, '#f2cfb4');
        if (hatIdx < MAX_HATS) {
          _pos.set(a.u, baseY + bob, a.v);
          _quat.identity();
          _scale.set(1, 1, 1);
          _mat4.compose(_pos, _quat, _scale);
          this.hardHats.setMatrixAt(hatIdx++, _mat4);
        }
        if (a.hasCart && cartIdx < MAX_CARTS) {
          _pos.set(a.u - 0.14, baseY, a.v + 0.06);
          _quat.identity();
          _scale.set(1.1, 1.0, 1.1);
          _mat4.compose(_pos, _quat, _scale);
          this.carts.setMatrixAt(cartIdx++, _mat4);
        }
      } else if (a.kind === 'worker') {
        const bob = Math.abs(Math.sin(animPhase * 1.9)) * 0.012;
        pushCrowdPerson(a.u, a.v, baseY, bob, COOP_PAL.stripe, '#f0ccb0');
      } else if (a.kind === 'picket') {
        const bob = Math.abs(Math.sin(animPhase * 2.2)) * 0.02;
        pushCrowdPerson(a.u, a.v, baseY, bob, a.color || '#c84b3c', '#f2cfb4');
        if (signIdx < MAX_PLACARDS) {
          _pos.set(a.u + 0.06, baseY + bob + Math.sin(animPhase * 2.2) * 0.012, a.v + 0.02);
          _quat.setFromAxisAngle(_up, Math.PI * 0.25);
          _scale.set(1, 1, 1);
          _mat4.compose(_pos, _quat, _scale);
          this.picketSigns.setMatrixAt(signIdx++, _mat4);
        }
      } else if (a.kind === 'idle') {
        const sway = Math.sin(animPhase) * 0.008;
        const jacket = a.relaxed
          ? GATHER_WARM_COLORS[i % GATHER_WARM_COLORS.length]
          : IDLE_MUTED_COLORS[i % IDLE_MUTED_COLORS.length];
        pushCrowdPerson(a.u + sway, a.v, baseY, 0, jacket, '#efd0b6');
      } else if (a.kind === 'gather') {
        const bob = Math.abs(Math.sin(animPhase)) * 0.014;
        const outfit = GATHER_WARM_COLORS[i % GATHER_WARM_COLORS.length];
        pushCrowdPerson(a.u, a.v, baseY, bob, outfit, '#f2cfb4');
      }
    }

    this.crowdTorsos.count = crowdIdx;
    this.crowdHeads.count = crowdIdx;
    this.crowdLegs.count = crowdIdx;
    this.crowdShadows.count = crowdIdx;
    this.picketSigns.count = signIdx;
    this.hardHats.count = hatIdx;
    this.carts.count = cartIdx;

    if (crowdIdx > 0) {
      this.crowdTorsos.instanceMatrix.needsUpdate = true;
      this.crowdHeads.instanceMatrix.needsUpdate = true;
      this.crowdLegs.instanceMatrix.needsUpdate = true;
      this.crowdShadows.instanceMatrix.needsUpdate = true;
      if (this.crowdTorsos.instanceColor) this.crowdTorsos.instanceColor.needsUpdate = true;
      if (this.crowdHeads.instanceColor) this.crowdHeads.instanceColor.needsUpdate = true;
    }
    if (signIdx > 0) this.picketSigns.instanceMatrix.needsUpdate = true;
    if (hatIdx > 0) this.hardHats.instanceMatrix.needsUpdate = true;
    if (cartIdx > 0) this.carts.instanceMatrix.needsUpdate = true;
  }
}
