import {
  DataTexture,
  LinearFilter,
  PlaneGeometry,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  RingGeometry,
  Sphere,
  SphereGeometry,
  Vector3,
} from 'three';
import { models } from './models.js';
import { personModel, newPerson, animatePerson } from './people.js';
import { buildFigure, poseFigure } from './residentRig.js';
import { HUMAN_HEIGHT, HUMAN_SCALE, walkPhase } from './humanScale.js';
import { neighborProfile } from '../data/neighbors.js';
import {
  COOP_PAL,
  GATHER_WARM_COLORS,
  IDLE_MUTED_COLORS,
  MeshBuilder,
  SHARED_LAMBERT_VC,
  Z_SCALE,
  sampleWalkSurfaceY,
} from './shared3d.js';

const _mat4 = new Matrix4();
const _bounds = new Sphere(new Vector3(), 0.36 * HUMAN_SCALE);
const _pos = new Vector3();
const _quat = new Quaternion();
const _scale = new Vector3(1, 1, 1);
const _human = new Vector3().setScalar(HUMAN_SCALE);
const _up = new Vector3(0, 1, 0);
const _across = new Vector3(1, 0, 0);
const _swing = new Quaternion();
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
      if (iy < latSeg - 1 || thetaStart + thetaLength < Math.PI - 0.01) {
        pushSmoothTri(a, c, bPt, na, nc, nb);
      }
      if (iy > 0 || thetaStart > 0.01) {
        pushSmoothTri(a, d, c, na, nd, nc);
      }
    }
  }
}

// One draw at town scale. Reserve fine face geometry and cloth detailing for
// conversation and nearby passersby, with hysteresis at the distance limits.
function buildResidentRig(person, level, previous, source) {
  const { prop, outfit, skin, hair, accent } = person.appearance;
  const root = new Group();
  root.scale.copy(_human);
  root.name = `Resident_${person.id}`;
  root.userData = { residentId: person.id, name: person.name };
  const rig = {
    root, level, prop, outfit, id: person.id, name: person.name, status: person.status,
    yaw: previous?.yaw, stride: previous?.stride, gesture: previous?.gesture ?? 0,
    disposables: [], attention: previous?.attention ?? 0,
  };
  if (source) {
    root.scale.setScalar(1);
    rig.source = source;
    const colors = personModel(person).startsWith('neighbor') ? person.appearance : null;
    rig.person = newPerson(source, person.id, colors);
    rig.person.body.frustumCulled = false; // already checked in onScreen()
    rig.disposables.push(rig.person);
    root.add(rig.person.root);
    return rig;
  }
  if (level === 0) {
    const small = new MeshBuilder();
    for (const s of [-1, 1]) {
      small.addCylinder(s * 0.04, 0, 0.011, 0.014, 0.124, 0.215, outfit, 5, true);
    }
    small.addCylinder(0, 0, 0.036, 0.04, 0.124, 0.229, outfit, 7, true);
    addSmoothSphereToBuilder(small, 0, 0.266, 0, 0.035, 0.04, 0.035, skin, 5, 8);
    for (const x of [-0.012, 0.012]) {
      addSmoothSphereToBuilder(small, x, 0.267, 0.032, 0.004, 0.005, 0.003, '#392421', 3, 5);
    }
    const cap = ['trucker_cap', 'straw_hat', 'hardhat', 'beanie'].includes(prop);
    const crown = cap ? accent : hair;
    addSmoothSphereToBuilder(small, 0, 0.278, -0.005, 0.037, 0.032, 0.037, crown, 3, 8, 0, Math.PI / 2);
    if (cap) small.addCylinder(0, 0.009, 0.043, 0.041, 0.279, 0.284, crown, 8, true);
    root.add(new Mesh(small.build(), SHARED_LAMBERT_VC));
  } else {
    Object.assign(rig, buildFigure(root, person, level === 2));
  }
  root.traverse(child => { if (child.geometry) rig.disposables.push(child.geometry); });
  return rig;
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

    const shadowGeo = new PlaneGeometry(0.21, 0.16);
    shadowGeo.rotateX(-Math.PI / 2);
    const pixels = new Uint8Array(32 * 32 * 4);
    for (let i = 0; i < 1024; i++) {
      const d = Math.hypot((i % 32) - 15.5, (i >> 5) - 15.5) / 15.5;
      pixels.set([255, 255, 255, 255 * Math.max(0, 1 - d * d) ** 2], i * 4);
    }
    const map = new DataTexture(pixels, 32, 32);
    map.magFilter = LinearFilter;
    map.needsUpdate = true;
    this.shadowMat = new MeshBasicMaterial({ map, color: '#171c2d', transparent: true, opacity: 0.55, depthWrite: false });
    this.residentShadows = new InstancedMesh(shadowGeo, this.shadowMat, MAX_CROWD);
    this.residentShadows.count = 0;
    this.group.add(this.residentShadows);

    // Crowd pedestrians (walkers, pickets, solarCrew, workers, idle, gather) — InstancedMesh!
    const crowdTorsoB = new MeshBuilder();
    crowdTorsoB.addCylinder(0, 0, 0.035, 0.039, 0.122, 0.224, '#ffffff', 8, true);
    for (const s of [-1, 1]) {
      crowdTorsoB.addCylinder(s * 0.04, 0, 0.011, 0.014, 0.124, 0.215, '#f2f2f2', 6, true);
    }
    const crowdTorsoGeo = crowdTorsoB.build();
    const crowdHeadB = new MeshBuilder();
    addSmoothSphereToBuilder(crowdHeadB, 0, 0.264, 0, 0.034, 0.042, 0.034, '#ffffff', 6, 8);
    for (const x of [-0.012, 0.012]) {
      addSmoothSphereToBuilder(crowdHeadB, x, 0.268, 0.031, 0.004, 0.005, 0.003, '#392421', 3, 5);
    }
    const crowdHeadGeo = crowdHeadB.build();
    // On a fitted phone map a head is about one pixel wide. Keep the
    // larger shapes and colors but skip facial detail until zoom-in.
    const farHead = new MeshBuilder();
    addSmoothSphereToBuilder(farHead, 0, 0.264, 0, 0.034, 0.042, 0.034, '#ffffff', 3, 5);
    this.townHead = farHead.build();
    this.streetHead = crowdHeadGeo;
    const hair = new MeshBuilder();
    addSmoothSphereToBuilder(hair, 0, 0.277, -0.003, 0.036, 0.034, 0.036, '#ffffff', 4, 8, 0, Math.PI * 0.54);
    this.crowdHair = new InstancedMesh(hair.build(), SHARED_LAMBERT_VC, MAX_CROWD);
    const crowdLegsB = new MeshBuilder();
    crowdLegsB.addCylinder(0, 0, 0.012, 0.016, -0.124, 0.004, '#2b3744', 6, true);
    addSmoothSphereToBuilder(crowdLegsB, 0, -0.125, 0.007, 0.014, 0.01, 0.021, '#362b26', 3, 6);
    const crowdLegsGeo = crowdLegsB.build();
    const farLeg = new MeshBuilder();
    farLeg.addCylinder(0, 0, 0.013, 0.016, -0.133, 0.004, '#2b3744', 5, true);
    this.townLeg = farLeg.build();
    this.streetLeg = crowdLegsGeo;

    this.crowdMat = new MeshLambertMaterial({ color: '#ffffff' });
    this.crowdLegsMat = SHARED_LAMBERT_VC;

    this.crowdTorsos = new InstancedMesh(crowdTorsoGeo, this.crowdMat, MAX_CROWD);
    this.crowdHeads = new InstancedMesh(crowdHeadGeo, SHARED_LAMBERT_VC, MAX_CROWD);
    this.crowdLegs = new InstancedMesh(crowdLegsGeo, this.crowdLegsMat, MAX_CROWD * 2);
    this.crowdShadows = new InstancedMesh(shadowGeo, this.shadowMat, MAX_CROWD);

    // Picket signs (stick + placard)
    const signB = new MeshBuilder();
    signB.addBox(-0.008, -0.008, 0.008, 0.008, 0.06, 0.27, '#6b4d32', { rawY: true });
    signB.addBox(-0.075, -0.012, 0.075, 0.012, 0.24, 0.34, '#fff9ec', { rawY: true });
    signB.addBox(-0.06, -0.015, 0.06, 0.015, 0.275, 0.31, '#e35542', { rawY: true });
    this.picketSigns = new InstancedMesh(signB.build(), SHARED_LAMBERT_VC, MAX_PLACARDS);

    // Hard hats share the same transform as the wearer's head.
    const hatGeo = new SphereGeometry(0.042, 7, 4, 0, Math.PI * 2, 0, Math.PI * 0.55);
    hatGeo.translate(0, 0.283, 0);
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
      this.crowdHair,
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
      speaker = null,
      speechTime = Infinity,
      cameraPos = null,
      showRings = true,
      inStreet = false,
    } = opts;

    // Keep detailed rigs for named residents. Promote nearby passersby to the
    // same articulated models at street level. Far figures share instanced meshes.
    const resWalkers = !hideResidents && agents?.residentWalkers ? agents.residentWalkers : [];
    const activeIds = new Set();
    this.crowdHeads.geometry = opts.overview ? this.townHead : this.streetHead;
    this.crowdLegs.geometry = opts.overview ? this.townLeg : this.streetLeg;
    const walkers = agents?.walkers || [];
    const siteAgents = agents?.siteAgents || [];
    function inForeground(w) {
      if (!inStreet || !cameraPos || w === speaker) return false;
      const dx = w.u - cameraPos.x;
      const dz = w.v - cameraPos.z;
      if (dx * dx + dz * dz < 0.17 ** 2) return true;
      const focus = speaker || opts.focalPoint;
      if (!focus) return false;
      const sx = focus.u - cameraPos.x;
      const sz = focus.v - cameraPos.z;
      const extent = sx * sx + sz * sz;
      const dot = dx * sx + dz * sz;
      return dot > 0 && dot < extent && (dx * sz - dz * sx) ** 2 < 0.125 ** 2 * extent;
    }
    // Leave pickability alone when culling. A pointer can turn the view
    // and hit a new neighbor before the next animation frame.
    const onScreen = w => {
      if (!opts.frustum || w === speaker) return true;
      _bounds.center.set(w.u, w.surfaceY + HUMAN_HEIGHT / 2, w.v);
      return opts.frustum.intersectsSphere(_bounds);
    };
    const detailed = [...resWalkers];
    for (const group of [resWalkers, walkers, siteAgents]) {
      for (const w of group) {
        if (w.kind === 'crewBot') continue;
        w.visible = !inForeground(w);
        w.surfaceY = sampleWalkSurfaceY(w.u, w.v, town) + 0.002;
        if (group === siteAgents) {
          const tile = town?.get(w.tileU, w.tileV);
          w.surfaceY = Math.max(w.surfaceY, ((tile?.elev || 0) + (w.zOff || 0.04)) * Z_SCALE);
        }
        // Panning away should hide the mesh, not throw out its painted
        // wardrobe only to rebuild it as soon as the camera turns back.
        if (group !== resWalkers && inStreet && cameraPos) {
          const nearby = this.residentRigs.has(w.id);
          if (w === speaker || ((nearby || onScreen(w)) &&
              Math.hypot(w.u - cameraPos.x, w.v - cameraPos.z) < (nearby ? 3.8 : 3.2))) detailed.push(w);
        }
      }
    }
    // Both distant residents and the instanced crowd use the same two
    // independently swinging legs. This costs one draw for the entire town.
    let legIdx = 0;
    const stride = (w, yaw) => {
      const swing = w.state === 'walking' ? Math.sin(walkPhase(w)) * 0.43 : 0;
      const y = w.surfaceY - 0.135 * HUMAN_SCALE * (1 - Math.cos(swing));
      for (let side = -1; side <= 1; side += 2) {
        if (legIdx >= MAX_CROWD * 2) break;
        _quat.setFromAxisAngle(_up, yaw);
        _pos.set(side * 0.017, 0.135, 0).multiplyScalar(HUMAN_SCALE).applyQuaternion(_quat);
        _pos.x += w.u;
        _pos.y += y;
        _pos.z += w.v;
        _quat.multiply(_swing.setFromAxisAngle(_across, side * swing));
        _mat4.compose(_pos, _quat, _human);
        this.crowdLegs.setMatrixAt(legIdx++, _mat4);
      }
      return y;
    };
    let ringIdx = 0;
    for (let i = 0; i < detailed.length; i++) {
      const w = detailed[i];
      activeIds.add(w.id);
      const person = i < resWalkers.length ? w : neighborProfile(w);
      let rig = this.residentRigs.get(w.id);
      if (w !== speaker && !onScreen(w)) {
        if (rig) rig.root.visible = false;
        continue;
      }
      const distance = cameraPos ? Math.hypot(cameraPos.x - w.u, cameraPos.z - w.v) : Infinity;
      const near = inStreet && distance < (rig?.level === 2 ? 1.15 : 0.86);
      const far = opts.overview || distance > (rig?.level === 0 ? 3.4 : 3.8);
      const level = w === speaker || near ? 2 : far ? 0 : 1;
      // Keep the same face and outfit while walking past. One skinned mesh
      // replaces 17 separate draws, with the simple crowd beyond the block.
      const source = level > 0 && (inStreet || w === speaker) ? models[personModel(person)] : undefined;
      if (source && source === rig?.source) rig.level = level;
      if (!rig || rig.source !== source || rig.level !== level || rig.name !== person.name || rig.status !== person.status ||
          rig.outfit !== person.appearance.outfit || rig.prop !== person.appearance.prop) {
        if (rig) {
          this.residentGroup.remove(rig.root);
          for (const d of rig.disposables) d.dispose();
        }
        rig = buildResidentRig(person, level, rig, source);
        rig.stride ??= Number(w.state === 'walking');
        this.residentRigs.set(w.id, rig);
        this.residentGroup.add(rig.root);
      }

      rig.root.visible = w.visible;
      const baseY = w.surfaceY;
      const isFocusedStreet = w === speaker;
      rig.root.position.set(w.u, baseY, w.v);
      const dt = opts.dt ?? .016;
      // Facing yaw: in street view turn warmly toward camera; otherwise face walk direction
      let targetYaw = rig.yaw;
      if (isFocusedStreet && cameraPos) {
        targetYaw = Math.atan2(cameraPos.x - w.u, cameraPos.z - w.v);
      } else if (Math.abs(w.du || 0) + Math.abs(w.dv || 0) > 0.01) {
        targetYaw = Math.atan2(w.du || 0, w.dv || 0);
      } else {
        targetYaw = w.facingX >= 0 ? Math.PI * 0.25 : -Math.PI * 0.25;
      }
      // Shortest-angle smooth yaw interpolation
      rig.yaw ??= targetYaw;
      let dyaw = targetYaw - rig.yaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      rig.yaw += dyaw * (1 - Math.exp(-dt * (isFocusedStreet ? 22 : 14)));
      if (level > 0 && w.visible) {
        if (rig.person) animatePerson(rig, w, opts.reducedMotion ? 0 : clock, isFocusedStreet, speechTime, dt, dyaw);
        else poseFigure(rig, w, clock, i, isFocusedStreet, speechTime, dt);
      }
      if (rig.head) {
        const lead = isFocusedStreet ? Math.max(-0.55, Math.min(0.55, dyaw * 0.68)) : 0;
        // Keep the body turned three-quarters. The speaker glances back at
        // the lens, leading the rest of the turn with eyes and then head.
        rig.head.rotation.y = lead - rig.top.rotation.y - 0.285 * rig.attention;
        rig.gaze.position.x = 1.26 * rig.attention + 0.78 * lead;
      }
      rig.root.rotation.y = rig.yaw;
      if (level === 0 && w.visible) {
        rig.stride = Number(w.state === 'walking');
        rig.root.position.y = stride(w, rig.yaw);
      }

      // Ground contact shadow + status ring
      if (w.visible && ringIdx < MAX_CROWD) {
        _mat4.makeScale(HUMAN_SCALE, 1, HUMAN_SCALE);
        _mat4.setPosition(w.u, baseY + 0.003, w.v);
        this.residentShadows.setMatrixAt(ringIdx, _mat4);

        if (showRings && !isFocusedStreet && ringIdx < 12) {
          const pulse = HUMAN_SCALE * (1 + Math.sin(clock * 3.0 + i) * 0.05);
          _mat4.makeScale(pulse, 1, pulse);
          _mat4.setPosition(w.u, baseY + 0.005, w.v);
          this.residentRings.setMatrixAt(ringIdx, _mat4);
          const ringHex =
            w.status === 'thriving' ? '#3fd09b' : w.status === 'struggling' ? '#ff875c' : '#ffe08a';
          _col.set(ringHex);
          this.residentRings.setColorAt(ringIdx, _col);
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

    this.residentRings.count = showRings ? Math.min(12, ringIdx) : 0;
    this.residentShadows.count = ringIdx;
    this.residentRings.instanceMatrix.needsUpdate = true;
    if (this.residentRings.instanceColor) this.residentRings.instanceColor.needsUpdate = true;
    this.residentShadows.instanceMatrix.needsUpdate = true;

    // 2. Update crowd pedestrians (walkers + human siteAgents)
    let crowdIdx = 0;
    let signIdx = 0;
    let hatIdx = 0;
    let cartIdx = 0;

    const pushCrowdPerson = (walker, shirtHex, bob = 0) => {
      const { u, v, surfaceY: baseY, du = 0, dv = 0 } = walker;
      const yaw = Math.atan2(du, dv);
      const { skin, hair, accent, prop } = neighborProfile(walker).appearance;
      if (crowdIdx >= MAX_CROWD) return;
      _pos.set(u, stride(walker, yaw) + bob * HUMAN_SCALE, v);
      _quat.setFromAxisAngle(_up, yaw);
      _mat4.compose(_pos, _quat, _human);
      this.crowdTorsos.setMatrixAt(crowdIdx, _mat4);
      this.crowdHeads.setMatrixAt(crowdIdx, _mat4);
      this.crowdHair.setMatrixAt(crowdIdx, _mat4);
      if (prop === 'hardhat' && hatIdx < MAX_HATS) this.hardHats.setMatrixAt(hatIdx++, _mat4);

      _col.set(shirtHex);
      this.crowdTorsos.setColorAt(crowdIdx, _col);
      _col.set(prop === 'beanie' || prop === 'hardhat' ? accent : hair);
      this.crowdHair.setColorAt(crowdIdx, _col);
      _col.set(skin);
      this.crowdHeads.setColorAt(crowdIdx, _col);

      _pos.set(u, baseY + 0.004, v);
      _mat4.compose(_pos, _quat, _human);
      this.crowdShadows.setMatrixAt(crowdIdx, _mat4);
      crowdIdx++;
    };

    for (const w of walkers) {
      if (!w.visible || !onScreen(w)) continue;
      const baseY = w.surfaceY;
      if (!activeIds.has(w.id)) {
        pushCrowdPerson(w, neighborProfile(w).appearance.outfit);
      }

      if (w.carryingBot && cartIdx < MAX_CARTS) {
        _pos.set(w.u + 0.12 * HUMAN_SCALE, baseY, w.v + 0.08 * HUMAN_SCALE);
        _quat.identity();
        _scale.setScalar(0.75 * HUMAN_SCALE);
        _mat4.compose(_pos, _quat, _scale);
        this.carts.setMatrixAt(cartIdx++, _mat4);
      }
    }

    for (let i = 0; i < siteAgents.length; i++) {
      const a = siteAgents[i];
      if (a.kind === 'crewBot' || !a.visible || !onScreen(a)) continue;
      const hasRig = activeIds.has(a.id);
      const baseY = a.surfaceY;
      const animPhase = (a.phase || 0) + clock * 1.4;

      if (a.kind === 'solarCrew') {
        const bob = Math.abs(Math.sin(animPhase * 2.0)) * 0.014;
        if (!hasRig) pushCrowdPerson(a, COOP_PAL.stripe, bob * 0.28);
        if (a.hasCart && cartIdx < MAX_CARTS) {
          _pos.set(a.u - 0.14 * HUMAN_SCALE, baseY, a.v + 0.06 * HUMAN_SCALE);
          _quat.identity();
          _scale.set(1.1, 1.0, 1.1).multiplyScalar(HUMAN_SCALE);
          _mat4.compose(_pos, _quat, _scale);
          this.carts.setMatrixAt(cartIdx++, _mat4);
        }
      } else if (a.kind === 'worker') {
        const bob = Math.abs(Math.sin(animPhase * 1.9)) * 0.012;
        if (!hasRig) pushCrowdPerson(a, COOP_PAL.stripe, bob * 0.28);
      } else if (a.kind === 'picket') {
        const bob = Math.abs(Math.sin(animPhase * 2.2)) * 0.02;
        if (!hasRig) pushCrowdPerson(a, a.color || '#c84b3c', bob * 0.25);
        if (!a.talking && signIdx < MAX_PLACARDS) {
          _pos.set(a.u + 0.06 * HUMAN_SCALE,
            baseY + (bob + Math.sin(animPhase * 2.2) * 0.012) * HUMAN_SCALE, a.v + 0.02 * HUMAN_SCALE);
          _quat.setFromAxisAngle(_up, Math.PI * 0.25);
          _mat4.compose(_pos, _quat, _human);
          this.picketSigns.setMatrixAt(signIdx++, _mat4);
        }
      } else if (a.kind === 'idle') {
        const jacket = a.relaxed
          ? GATHER_WARM_COLORS[i % GATHER_WARM_COLORS.length]
          : IDLE_MUTED_COLORS[i % IDLE_MUTED_COLORS.length];
        if (!hasRig) pushCrowdPerson(a, jacket);
      } else if (a.kind === 'gather') {
        const bob = Math.abs(Math.sin(animPhase)) * 0.014;
        const outfit = GATHER_WARM_COLORS[i % GATHER_WARM_COLORS.length];
        if (!hasRig) pushCrowdPerson(a, outfit, bob * 0.35);
      }
    }

    this.crowdTorsos.count = crowdIdx;
    this.crowdHeads.count = crowdIdx;
    this.crowdHair.count = crowdIdx;
    this.crowdLegs.count = legIdx;
    if (legIdx > 0) this.crowdLegs.instanceMatrix.needsUpdate = true;
    this.crowdShadows.count = crowdIdx;
    this.picketSigns.count = signIdx;
    this.hardHats.count = hatIdx;
    this.carts.count = cartIdx;

    if (crowdIdx > 0) {
      this.crowdTorsos.instanceMatrix.needsUpdate = true;
      this.crowdHeads.instanceMatrix.needsUpdate = true;
      this.crowdHair.instanceMatrix.needsUpdate = true;
      if (this.crowdHair.instanceColor) this.crowdHair.instanceColor.needsUpdate = true;
      this.crowdShadows.instanceMatrix.needsUpdate = true;
      if (this.crowdTorsos.instanceColor) this.crowdTorsos.instanceColor.needsUpdate = true;
      if (this.crowdHeads.instanceColor) this.crowdHeads.instanceColor.needsUpdate = true;
    }
    if (signIdx > 0) this.picketSigns.instanceMatrix.needsUpdate = true;
    if (hatIdx > 0) this.hardHats.instanceMatrix.needsUpdate = true;
    if (cartIdx > 0) this.carts.instanceMatrix.needsUpdate = true;
  }
}
