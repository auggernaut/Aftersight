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
  sampleWalkSurfaceY,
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

// Helper to append a smooth-shaded oval cylinder into MeshBuilder (rounded torsos & limbs!)
function addSmoothCylinderToBuilder(b, cx, cz, rxBot, rzBot, rxTop, rzTop, y0, y1, hex, segs = 10, capTop = false, capBot = false) {
  _col.set(hex);
  const cr = _col.r;
  const cg = _col.g;
  const cb = _col.b;
  const pushSmoothTri = (p0, p1, p2, n0, n1, n2) => {
    b.pos.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
    b.norm.push(n0[0], n0[1], n0[2], n1[0], n1[1], n1[2], n2[0], n2[1], n2[2]);
    b.col.push(cr, cg, cb, cr, cg, cb, cr, cg, cb);
  };
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);
    const p00 = [cx + c0 * rxBot, y0, cz + s0 * rzBot];
    const p10 = [cx + c1 * rxBot, y0, cz + s1 * rzBot];
    const p11 = [cx + c1 * rxTop, y1, cz + s1 * rzTop];
    const p01 = [cx + c0 * rxTop, y1, cz + s0 * rzTop];
    const n0 = [c0, 0, s0];
    const n1 = [c1, 0, s1];
    pushSmoothTri(p00, p01, p11, n0, n0, n1);
    pushSmoothTri(p00, p11, p10, n0, n1, n1);
    if (capTop) {
      pushSmoothTri([cx, y1, cz], p11, p01, [0, 1, 0], [0, 1, 0], [0, 1, 0]);
    }
    if (capBot) {
      pushSmoothTri([cx, y0, cz], p00, p10, [0, -1, 0], [0, -1, 0], [0, -1, 0]);
    }
  }
}

// Smooth rounded capsule (cylinder + hemispherical caps) for charming organic torso & limbs
function addSmoothCapsuleToBuilder(b, cx, cz, rxBot, rzBot, rxTop, rzTop, y0, y1, hex, segs = 10) {
  addSmoothCylinderToBuilder(b, cx, cz, rxBot, rzBot, rxTop, rzTop, y0, y1, hex, segs, false, false);
  addSmoothSphereToBuilder(b, cx, y1, cz, rxTop, Math.min(rxTop, rzTop) * 0.72, rzTop, hex, 4, segs, 0, Math.PI * 0.5);
  addSmoothSphereToBuilder(b, cx, y0, cz, rxBot, Math.min(rxBot, rzBot) * 0.65, rzBot, hex, 4, segs, Math.PI * 0.5, Math.PI * 0.5);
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

  // 1. Rounded capsule torso + soft tailored outfit details & role props
  const torsoB = new MeshBuilder();
  // Smooth oval torso (y: 0.10..0.192 with soft dome shoulders & hip rounding)
  addSmoothCapsuleToBuilder(torsoB, 0, 0, 0.043, 0.034, 0.039, 0.031, 0.104, 0.184, app.outfit, 12);
  // Warm rounded neck
  addSmoothCylinderToBuilder(torsoB, 0, 0, 0.017, 0.017, 0.016, 0.016, 0.186, 0.214, app.skin, 10, true, false);
  // Soft rounded waist belt / jacket hem
  addSmoothCylinderToBuilder(torsoB, 0, 0, 0.045, 0.036, 0.044, 0.035, 0.098, 0.112, shadeHex(app.outfit, 0.68), 12, true, true);

  if (prop === 'apron') {
    // Mei / Baker: curved crisp white diner apron hugging front of torso
    addSmoothCylinderToBuilder(torsoB, 0, 0.005, 0.041, 0.034, 0.037, 0.031, 0.095, 0.172, app.accent, 10, true, true);
    addSmoothSphereToBuilder(torsoB, 0, 0.125, 0.036, 0.018, 0.014, 0.006, shadeHex(app.accent, 0.92), 4, 8);
  } else if (prop === 'nurse_cross') {
    // Rosa / Nurse: rounded white chest badge with cross + curved stethoscope tubing
    addSmoothSphereToBuilder(torsoB, 0, 0.156, 0.032, 0.017, 0.017, 0.006, '#ffffff', 4, 8);
    torsoB.addBox(-0.004, 0.036, 0.004, 0.04, 0.145, 0.167, app.accent, { rawY: true });
    torsoB.addBox(-0.011, 0.036, 0.011, 0.04, 0.152, 0.16, app.accent, { rawY: true });
    torsoB.addBeam([-0.021, 0.022, 0.192], [-0.02, 0.033, 0.142], 0.004, '#2b3440', true);
    torsoB.addBeam([0.021, 0.022, 0.192], [0.02, 0.033, 0.142], 0.004, '#2b3440', true);
  } else if (prop === 'trucker_cap') {
    // Dale / Mechanic: clean slim crew-neck tee peek + tailored jacket collar & subtle center placket
    addSmoothCylinderToBuilder(torsoB, 0, 0.008, 0.02, 0.026, 0.017, 0.024, 0.156, 0.194, '#f2ead9', 10, true, false);
    // Soft rounded collar around neck
    addSmoothCylinderToBuilder(torsoB, 0, -0.002, 0.027, 0.024, 0.024, 0.021, 0.184, 0.198, shadeHex(app.outfit, 0.8), 10, true, false);
    // Slim subtle vertical zip seam & chest pocket detail flush with torso
    torsoB.addBeam([0, 0.0345, 0.112], [0, 0.032, 0.158], 0.0022, shadeHex(app.outfit, 0.65), true);
  } else if (prop === 'straw_hat') {
    // Tessa / Farmer: rounded denim overalls bib & soft shoulder straps
    addSmoothCylinderToBuilder(torsoB, 0, 0.003, 0.042, 0.035, 0.038, 0.032, 0.104, 0.154, '#3a5d7c', 10, true, false);
    torsoB.addBeam([-0.018, 0.028, 0.148], [-0.018, 0.022, 0.192], 0.006, '#3a5d7c', true);
    torsoB.addBeam([0.018, 0.028, 0.148], [0.018, 0.022, 0.192], 0.006, '#3a5d7c', true);
  } else if (prop === 'book') {
    // Jaylen / Student: soft varsity collar & cream center stripe
    addSmoothSphereToBuilder(torsoB, 0, 0.15, 0.028, 0.013, 0.036, 0.01, app.accent, 5, 8);
    addSmoothCylinderToBuilder(torsoB, 0, 0, 0.026, 0.024, 0.024, 0.022, 0.184, 0.197, app.accent, 10, true, false);
  } else if (prop === 'laptop') {
    // Priya / Tech: cozy rounded hoodie collar & subtle center zipper
    addSmoothSphereToBuilder(torsoB, 0, 0.148, 0.029, 0.007, 0.034, 0.008, app.accent, 4, 8);
    addSmoothCylinderToBuilder(torsoB, 0, -0.006, 0.032, 0.029, 0.029, 0.026, 0.182, 0.202, shadeHex(app.outfit, 0.86), 10, true, false);
  }

  const torsoGeo = torsoB.build();
  const torsoMesh = new Mesh(torsoGeo, SHARED_LAMBERT_VC);
  disposables.push(torsoGeo);
  root.add(torsoMesh);

  // 2. Head + expressive face (clear eyes with sclera & catchlights, brows, ears, warm smile) + snug hair/hat
  const headGroup = new Group();
  headGroup.position.set(0, 0.244, 0);
  const headB = new MeshBuilder();

  // Smooth rounded warm head + cute small rounded ears
  addSmoothSphereToBuilder(headB, 0, 0, 0, 0.048, 0.05, 0.047, app.skin, 10, 14);
  addSmoothSphereToBuilder(headB, -0.046, -0.002, 0, 0.009, 0.011, 0.008, shadeHex(app.skin, 0.94), 4, 6);
  addSmoothSphereToBuilder(headB, 0.046, -0.002, 0, 0.009, 0.011, 0.008, shadeHex(app.skin, 0.94), 4, 6);

  // Warm expressive eyes: glossy dark espresso eyes with crisp bright catchlights + gentle brows
  addSmoothSphereToBuilder(headB, -0.016, 0.0045, 0.0435, 0.0062, 0.0068, 0.0042, '#1f1916', 6, 8);
  addSmoothSphereToBuilder(headB, 0.016, 0.0045, 0.0435, 0.0062, 0.0068, 0.0042, '#1f1916', 6, 8);
  addSmoothSphereToBuilder(headB, -0.014, 0.0068, 0.0472, 0.0024, 0.0024, 0.0018, '#ffffff', 4, 6);
  addSmoothSphereToBuilder(headB, 0.018, 0.0068, 0.0472, 0.0024, 0.0024, 0.0018, '#ffffff', 4, 6);
  addSmoothSphereToBuilder(headB, -0.0178, 0.0024, 0.0468, 0.0011, 0.0011, 0.001, '#fff5e4', 3, 5);
  addSmoothSphereToBuilder(headB, 0.0142, 0.0024, 0.0468, 0.0011, 0.0011, 0.001, '#fff5e4', 3, 5);
  // Soft expressive eyebrows
  headB.addBeam([-0.023, 0.043, 0.0165], [-0.01, 0.045, 0.0175], 0.002, shadeHex(app.hair, 0.95), true);
  headB.addBeam([0.01, 0.045, 0.0175], [0.023, 0.043, 0.0165], 0.002, shadeHex(app.hair, 0.95), true);
  // Soft rosy cheeks + cute button nose + warm curved smile
  addSmoothSphereToBuilder(headB, -0.027, -0.0065, 0.0375, 0.0082, 0.0052, 0.0035, '#e89b8a', 4, 6);
  addSmoothSphereToBuilder(headB, 0.027, -0.0065, 0.0375, 0.0082, 0.0052, 0.0035, '#e89b8a', 4, 6);
  addSmoothSphereToBuilder(headB, 0, -0.004, 0.0465, 0.0042, 0.0038, 0.0042, shadeHex(app.skin, 0.91), 4, 6);
  headB.addBeam([-0.0115, 0.0455, -0.0155], [0, 0.048, -0.0188], 0.0021, '#7a4538', true);
  headB.addBeam([0, 0.048, -0.0188], [0.0115, 0.0455, -0.0155], 0.0021, '#7a4538', true);

  // Snug hair & headwear per role
  if (prop === 'trucker_cap') {
    // Hair hugging the back & sides snugly
    addSmoothSphereToBuilder(headB, 0, 0.003, -0.007, 0.05, 0.047, 0.048, app.hair, 6, 12, 0, Math.PI * 0.64);
    // Snug rounded cap dome sitting cleanly above the eyebrows
    addSmoothSphereToBuilder(headB, 0, 0.014, 0.001, 0.051, 0.042, 0.05, app.accent, 7, 12, 0, Math.PI * 0.5);
    // Top cap button
    addSmoothSphereToBuilder(headB, 0, 0.055, 0.001, 0.006, 0.004, 0.006, '#23405c', 3, 6);
    // Sculpted curved cap brim projecting forward above the brow (never cuts across forehead!)
    addSmoothSphereToBuilder(headB, 0, 0.021, 0.036, 0.042, 0.0055, 0.034, '#23405c', 4, 10);
  } else if (prop === 'straw_hat') {
    addSmoothSphereToBuilder(headB, 0, 0.0, -0.01, 0.05, 0.046, 0.047, app.hair, 6, 12, 0, Math.PI * 0.68);
    addSmoothCylinderToBuilder(headB, 0, 0, 0.092, 0.09, 0.09, 0.088, 0.026, 0.034, app.accent, 14, true, true);
    addSmoothCylinderToBuilder(headB, 0, 0, 0.052, 0.05, 0.044, 0.042, 0.034, 0.064, shadeHex(app.accent, 0.95), 12, true, false);
    addSmoothCylinderToBuilder(headB, 0, 0, 0.054, 0.052, 0.053, 0.051, 0.033, 0.042, '#8a5024', 12, false, false);
  } else if (prop === 'nurse_cross') {
    addSmoothSphereToBuilder(headB, 0, 0.006, -0.004, 0.052, 0.05, 0.05, app.hair, 7, 12, 0, Math.PI * 0.62);
    addSmoothSphereToBuilder(headB, 0, 0.004, -0.048, 0.021, 0.021, 0.019, app.hair, 5, 8);
    addSmoothCylinderToBuilder(headB, 0, 0.004, 0.03, 0.014, 0.026, 0.012, 0.044, 0.068, '#ffffff', 10, true, false);
    headB.addBox(-0.004, 0.014, 0.004, 0.02, 0.049, 0.064, app.accent, { rawY: true });
    headB.addBox(-0.01, 0.014, 0.01, 0.02, 0.054, 0.059, app.accent, { rawY: true });
  } else if (prop === 'apron') {
    addSmoothSphereToBuilder(headB, 0, 0.005, -0.004, 0.052, 0.051, 0.051, app.hair, 7, 12, 0, Math.PI * 0.68);
    addSmoothCylinderToBuilder(headB, 0, 0, 0.053, 0.052, 0.052, 0.051, 0.023, 0.032, '#fff5df', 12, false, false);
  } else {
    addSmoothSphereToBuilder(headB, 0, 0.007, -0.004, 0.052, 0.05, 0.051, app.hair, 7, 12, 0, Math.PI * 0.64);
    if (prop === 'laptop') {
      addSmoothSphereToBuilder(headB, -0.035, -0.008, -0.012, 0.023, 0.032, 0.025, app.hair, 5, 8);
      addSmoothSphereToBuilder(headB, 0.035, -0.008, -0.012, 0.023, 0.032, 0.025, app.hair, 5, 8);
    }
  }

  const headGeo = headB.build();
  const headMesh = new Mesh(headGeo, SHARED_LAMBERT_VC);
  disposables.push(headGeo);
  headGroup.add(headMesh);
  root.add(headGroup);

  // 3. Rounded Articulated Legs + charming rounded shoes (pivoted at hips y = 0.095)
  const pantsCol = prop === 'straw_hat' ? '#3a5572' : '#2c3947';
  const bootCol = prop === 'straw_hat' ? '#7a4b2a' : '#262d36';
  const makeLeg = () => {
    const lb = new MeshBuilder();
    // Smooth tapered trouser leg
    addSmoothCapsuleToBuilder(lb, 0, 0, 0.0145, 0.0155, 0.017, 0.017, -0.074, -0.004, pantsCol, 10);
    // Charming rounded shoe/boot (smooth ellipsoid + clean sole)
    addSmoothSphereToBuilder(lb, 0, -0.084, 0.009, 0.016, 0.012, 0.025, bootCol, 5, 10);
    addSmoothCylinderToBuilder(lb, 0, 0.008, 0.0155, 0.023, 0.0155, 0.023, -0.095, -0.088, shadeHex(bootCol, 0.72), 10, false, true);
    const g = lb.build();
    disposables.push(g);
    return new Mesh(g, SHARED_LAMBERT_VC);
  };
  const leftLeg = makeLeg();
  leftLeg.position.set(-0.019, 0.095, 0);
  const rightLeg = makeLeg();
  rightLeg.position.set(0.019, 0.095, 0);
  root.add(leftLeg, rightLeg);

  // 4. Rounded Articulated Arms + small hands (pivoted at shoulders y = 0.184) + held props
  const makeArm = (side) => {
    const ab = new MeshBuilder();
    // Smooth rounded capsule sleeve tucked snugly at the shoulder
    addSmoothCapsuleToBuilder(ab, 0, 0, 0.0115, 0.0115, 0.014, 0.014, -0.064, -0.002, shadeHex(app.outfit, 0.94), 10);
    // Subtle sleeve cuff
    addSmoothCylinderToBuilder(ab, 0, 0, 0.0122, 0.0122, 0.0122, 0.0122, -0.065, -0.058, shadeHex(app.outfit, 0.78), 10, false, true);
    // Small rounded hand + subtle thumb
    addSmoothSphereToBuilder(ab, 0, -0.074, 0.001, 0.0105, 0.012, 0.01, app.skin, 6, 8);
    addSmoothSphereToBuilder(ab, -side * 0.007, -0.072, 0.007, 0.0045, 0.0055, 0.0045, app.skin, 4, 6);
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
  leftArm.position.set(-0.041, 0.181, 0);
  leftArm.rotation.z = -0.1;
  const rightArm = makeArm(1);
  rightArm.position.set(0.041, 0.181, 0);
  rightArm.rotation.z = 0.1;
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
    const {
      hideResidents = false,
      streetResidentId = null,
      cameraPos = null,
      showRings = true,
      inStreet = false,
    } = opts;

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

      const baseY = sampleWalkSurfaceY(w.u, w.v, town) + 0.002;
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
      if (inStreet && cameraPos && Math.hypot(w.u - cameraPos.x, w.v - cameraPos.z) < 0.48) {
        continue;
      }
      const baseY = sampleWalkSurfaceY(w.u, w.v, town) + 0.002;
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
      if (inStreet && cameraPos && Math.hypot(a.u - cameraPos.x, a.v - cameraPos.z) < 0.48) {
        continue;
      }
      const tile = town?.get(Math.floor(a.tileU), Math.floor(a.tileV));
      const surfY = sampleWalkSurfaceY(a.u, a.v, town);
      const baseY = Math.max(surfY + 0.002, ((tile ? tile.elev : 0) + (a.zOff || 0.04)) * Z_SCALE);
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
