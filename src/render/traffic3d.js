import {
  Color,
  ConeGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  RingGeometry,
  SphereGeometry,
  Vector3,
} from 'three';
import {
  COOP_PAL,
  CORP_PAL,
  MeshBuilder,
  SHARED_LAMBERT_VC,
  Z_SCALE,
} from './shared3d.js';

const _mat4 = new Matrix4();
const _pos = new Vector3();
const _quat = new Quaternion();
const _scale = new Vector3(1, 1, 1);
const _up = new Vector3(0, 1, 0);
const _col = new Color();

// Vehicle / agent geometry builders (all oriented facing +Z, origin on ground y=0)

function makeCarBodyGeo() {
  const b = new MeshBuilder();
  // Tinted via instanceColor, so white base — sleek lower body + tapered hood/trunk
  b.addBox(-0.088, -0.155, 0.088, 0.155, 0.035, 0.115, '#ffffff', { rawY: true });
  b.addBox(-0.08, -0.162, 0.08, 0.162, 0.04, 0.095, '#f2f2f2', { rawY: true });
  return b.build();
}

function makeCarTrimGeo() {
  const b = new MeshBuilder();
  // Cabin glasshouse + warm roof cap
  b.addBox(-0.072, -0.09, 0.072, 0.078, 0.115, 0.185, '#9ed0e8', { rawY: true, top: '#f5efe0' });
  b.addBox(-0.068, -0.082, 0.068, 0.07, 0.182, 0.198, '#f5efe0', { rawY: true });
  // Headlights (+Z front) & taillights (-Z rear) + bumpers
  b.addBox(-0.074, 0.154, -0.038, 0.165, 0.068, 0.094, '#fff6cc', { rawY: true });
  b.addBox(0.038, 0.154, 0.074, 0.165, 0.068, 0.094, '#fff6cc', { rawY: true });
  b.addBox(-0.074, -0.165, -0.038, -0.154, 0.068, 0.092, '#e85242', { rawY: true });
  b.addBox(0.038, -0.165, 0.074, -0.154, 0.068, 0.092, '#e85242', { rawY: true });
  b.addBox(-0.088, 0.155, 0.088, 0.166, 0.032, 0.056, '#363d48', { rawY: true });
  b.addBox(-0.088, -0.166, 0.088, -0.155, 0.032, 0.056, '#363d48', { rawY: true });
  // 4 rounded-feel dark tires with light hubcaps
  for (const [wx, wz] of [[-0.088, -0.095], [0.088, -0.095], [-0.088, 0.095], [0.088, 0.095]]) {
    b.addBox(wx - 0.015, wz - 0.034, wx + 0.015, wz + 0.034, 0.0, 0.058, '#1e242c', { rawY: true });
    b.addBox(wx + (wx > 0 ? 0.012 : -0.018), wz - 0.015, wx + (wx > 0 ? 0.018 : -0.012), wz + 0.015, 0.016, 0.042, '#cfd6de', { rawY: true });
  }
  return b.build();
}

function makeHumanTruckGeo() {
  const b = new MeshBuilder();
  // Rear cream cargo box
  b.addBox(-0.105, -0.22, 0.105, 0.06, 0.035, 0.25, '#e8dfd0', { rawY: true, top: '#f4eee0' });
  // Front cab + windshield
  b.addBox(-0.095, 0.06, 0.095, 0.21, 0.035, 0.16, '#c96b45', { rawY: true });
  b.addBox(-0.082, 0.07, 0.082, 0.215, 0.15, 0.225, '#bce6fa', { rawY: true, top: '#c96b45' });
  for (const [wx, wz] of [[-0.105, -0.15], [0.105, -0.15], [-0.105, 0.13], [0.105, 0.13]]) {
    b.addBox(wx - 0.016, wz - 0.036, wx + 0.016, wz + 0.036, 0.0, 0.06, '#1f242d', { rawY: true });
  }
  return b.build();
}

function makeAutoTruckGeo(pal, isCoop) {
  const b = new MeshBuilder();
  // Lower chassis
  b.addBox(-0.115, -0.25, 0.115, 0.25, 0.03, 0.105, pal.body, { rawY: true });
  // Bold livery mid-stripe
  b.addBox(-0.118, -0.253, 0.118, 0.253, 0.105, 0.185, pal.stripe, { rawY: true });
  // Sealed cabless upper shell
  b.addBox(-0.11, -0.235, 0.11, 0.235, 0.185, 0.27, pal.body, { rawY: true, top: pal.top });
  if (isCoop) {
    b.addBox(-0.06, -0.16, 0.06, 0.16, 0.27, 0.285, pal.stripe, { rawY: true });
    b.addBox(-0.075, 0.24, 0.075, 0.26, 0.08, 0.14, pal.accent, { rawY: true });
  }
  // Rooftop lidar sensor dome
  b.addCylinder(0, 0.1, 0.04, 0.032, 0.27, 0.305, '#181e28', 7, true);
  b.addCylinder(0, 0.1, 0.025, 0.022, 0.305, 0.325, pal.glow, 7, true);
  for (const [wx, wz] of [[-0.115, -0.16], [0.115, -0.16], [-0.115, 0.15], [0.115, 0.15]]) {
    b.addBox(wx - 0.016, wz - 0.038, wx + 0.016, wz + 0.038, 0.0, 0.06, '#1a1e26', { rawY: true });
  }
  return b.build();
}

function makeRobotaxiGeo() {
  const b = new MeshBuilder();
  b.addBox(-0.092, -0.17, 0.092, 0.17, 0.025, 0.1, CORP_PAL.body, { rawY: true });
  b.addBox(-0.095, -0.173, 0.095, 0.173, 0.1, 0.15, CORP_PAL.stripe, { rawY: true });
  b.addBox(-0.072, -0.115, 0.072, 0.115, 0.15, 0.215, '#1e2230', { rawY: true, top: CORP_PAL.top });
  b.addCylinder(0, 0, 0.032, 0.028, 0.215, 0.245, CORP_PAL.glow, 7, true);
  return b.build();
}

function makeShuttleGeo() {
  const b = new MeshBuilder();
  b.addBox(-0.112, -0.25, 0.112, 0.25, 0.025, 0.12, COOP_PAL.stripe, { rawY: true });
  b.addBox(-0.108, -0.24, 0.108, 0.24, 0.12, 0.21, '#bfe8f5', { rawY: true });
  b.addBox(-0.106, -0.235, 0.106, 0.235, 0.21, 0.275, COOP_PAL.body, { rawY: true, top: COOP_PAL.top });
  b.addBox(-0.06, -0.15, 0.06, 0.15, 0.275, 0.292, COOP_PAL.stripe, { rawY: true });
  b.addBox(-0.075, 0.24, 0.075, 0.26, 0.07, 0.13, COOP_PAL.accent, { rawY: true });
  return b.build();
}

function makeServiceVanGeo(pal, isCoop) {
  const b = new MeshBuilder();
  b.addBox(-0.095, -0.19, 0.095, 0.19, 0.025, 0.11, pal.body, { rawY: true });
  b.addBox(-0.097, -0.192, 0.097, 0.192, 0.11, 0.16, pal.stripe, { rawY: true });
  b.addBox(-0.092, -0.18, 0.092, 0.18, 0.16, 0.235, pal.body, { rawY: true, top: pal.top });
  b.addBox(-0.055, -0.04, 0.055, 0.04, 0.235, 0.255, isCoop ? pal.accent : pal.glow, { rawY: true });
  return b.build();
}

function makeFuelTankerGeo(isDiesel) {
  const b = new MeshBuilder();
  b.addBox(-0.105, -0.25, 0.105, 0.25, 0.025, 0.095, '#2e333d', { rawY: true });
  b.addBox(-0.095, -0.22, 0.095, 0.22, 0.095, 0.21, isDiesel ? '#d9a42b' : '#858d9c', {
    rawY: true,
    top: isDiesel ? '#f0c451' : '#b2bac9',
  });
  b.addBox(-0.098, -0.1, 0.098, 0.1, 0.095, 0.216, isDiesel ? '#30343c' : CORP_PAL.stripe, { rawY: true });
  return b.build();
}

function makeDeliveryBotGeo(pal, isCoop) {
  const b = new MeshBuilder();
  // 6 tiny wheels along chassis sides
  for (const wz of [-0.05, 0, 0.05]) {
    b.addBox(-0.068, wz - 0.014, -0.052, wz + 0.014, 0, 0.028, '#181c24', { rawY: true });
    b.addBox(0.052, wz - 0.014, 0.068, wz + 0.014, 0, 0.028, '#181c24', { rawY: true });
  }
  // Boxy cargo hull + livery top band
  b.addBox(-0.058, -0.075, 0.058, 0.075, 0.016, 0.068, pal.body, { rawY: true });
  b.addBox(-0.06, -0.077, 0.06, 0.077, 0.068, 0.115, pal.stripe, { rawY: true });
  if (isCoop) {
    b.addBox(-0.05, 0.072, 0.05, 0.084, 0.024, 0.07, pal.accent, { rawY: true });
  }
  // Beacon mast + LED
  b.addBox(-0.025, -0.03, -0.015, -0.02, 0.115, 0.185, '#2b3442', { rawY: true });
  b.addBox(-0.032, -0.037, -0.008, -0.013, 0.18, 0.205, pal.glow, { rawY: true });
  return b.build();
}

function makeCrewBotGeo(pal, isCoop) {
  const b = new MeshBuilder();
  // Tracked base
  b.addBox(-0.065, -0.075, 0.065, 0.075, 0.0, 0.04, '#1b2029', { rawY: true });
  // Boxy robot torso + livery chest band
  b.addBox(-0.052, -0.055, 0.052, 0.055, 0.04, 0.11, pal.body, { rawY: true });
  b.addBox(-0.054, -0.057, 0.054, 0.057, 0.11, 0.18, pal.stripe, { rawY: true });
  // Optical sensor dome on top
  b.addCylinder(0, 0, 0.022, 0.02, 0.18, 0.215, pal.glow, 6, true);
  // Boom arm extending forward/up
  b.addBeam([0.048, 0.01, 0.14], [0.11, 0.06, 0.22], 0.012, isCoop ? pal.accent : '#646e87', true);
  b.addBox(0.098, 0.048, 0.125, 0.075, 0.205, 0.235, isCoop ? '#ffcf56' : pal.glow, { rawY: true });
  return b.build();
}

function makeBargeGeo(pal, isCorp) {
  const b = new MeshBuilder();
  const len = isCorp ? 0.44 : 0.38;
  const wid = isCorp ? 0.17 : 0.15;
  b.addBox(-wid, -len, wid, len, 0, 0.08, pal.body, { rawY: true, top: isCorp ? '#444c5e' : '#eae3d2' });
  b.addBox(-wid * 0.78, -len * 0.65, wid * 0.78, len * 0.15, 0.08, 0.2, isCorp ? '#343b4a' : pal.stripe, {
    rawY: true,
    top: isCorp ? '#444c5e' : '#245880',
  });
  b.addBox(-wid * 0.7, len * 0.2, wid * 0.7, len * 0.75, 0.08, 0.17, isCorp ? pal.stripe : pal.accent, { rawY: true });
  return b.build();
}

function makeKayakGeo() {
  const b = new MeshBuilder();
  b.addBox(-0.055, -0.18, 0.055, 0.18, 0.0, 0.045, '#e8683a', { rawY: true });
  b.addCylinder(0, 0, 0.028, 0.025, 0.045, 0.11, '#f2cfb4', 6, true);
  return b.build();
}

function makeDroneGeo(pal, isCoop) {
  const b = new MeshBuilder();
  // Cross arms
  b.addBeam([-0.11, -0.11, 0], [0.11, 0.11, 0], 0.01, isCoop ? '#2d453d' : '#1b202b', true);
  b.addBeam([0.11, -0.11, 0], [-0.11, 0.11, 0], 0.01, isCoop ? '#2d453d' : '#1b202b', true);
  // Central shell + beacon
  b.addBox(-0.06, -0.06, 0.06, 0.06, -0.02, 0.032, pal.body, { rawY: true, top: pal.stripe });
  b.addBox(-0.022, -0.022, 0.022, 0.022, 0.032, 0.052, isCoop ? pal.accent : pal.glow, { rawY: true });
  return b.build();
}

function makeFanGeo() {
  const b = new MeshBuilder();
  b.addBox(-0.095, -0.012, 0.095, 0.012, 0, 0.012, '#d8f2ff', { rawY: true });
  b.addBox(-0.012, -0.095, 0.012, 0.095, 0, 0.012, '#d8f2ff', { rawY: true });
  return b.build();
}

export function getVehicleStreetPos(veh, town, streetDrift = 0) {
  let u = veh.u;
  let v = veh.v;
  if (streetDrift > 0) {
    const dStep = ((streetDrift * (veh.speed || 0.7) * 0.55) % 2.4) - 1.2;
    const cu = u + (veh.du || 0) * dStep;
    const cv = v + (veh.dv || 0) * dStep;
    const checkTile = town?.get(Math.floor(cu), Math.floor(cv));
    if (checkTile && (checkTile.kind === 'road' || checkTile.kind === 'bridge')) {
      u = cu;
      v = cv;
    }
  }
  return { u, v };
}

export function vehicleStreetCullRadius(kind) {
  switch (kind) {
    case 'humanTruck':
    case 'autoTruck':
    case 'shuttle':
    case 'fuelTanker':
      return 2.2;
    case 'serviceVan':
      return 1.95;
    default:
      return 1.65;
  }
}

export class Traffic3D {
  constructor() {
    this.group = new Group();
    this.group.name = 'TrafficRoot';

    // Instanced vehicle pools (keep draw calls very low!)
    this.carBodies = this._makePool(makeCarBodyGeo(), new MeshLambertMaterial({ color: '#ffffff' }), 36);
    this.carTrims = this._makePool(makeCarTrimGeo(), SHARED_LAMBERT_VC, 36);
    this.humanTrucks = this._makePool(makeHumanTruckGeo(), SHARED_LAMBERT_VC, 20);
    this.corpAutoTrucks = this._makePool(makeAutoTruckGeo(CORP_PAL, false), SHARED_LAMBERT_VC, 20);
    this.coopAutoTrucks = this._makePool(makeAutoTruckGeo(COOP_PAL, true), SHARED_LAMBERT_VC, 20);
    this.robotaxis = this._makePool(makeRobotaxiGeo(), SHARED_LAMBERT_VC, 20);
    this.shuttles = this._makePool(makeShuttleGeo(), SHARED_LAMBERT_VC, 16);
    this.corpVans = this._makePool(makeServiceVanGeo(CORP_PAL, false), SHARED_LAMBERT_VC, 16);
    this.coopVans = this._makePool(makeServiceVanGeo(COOP_PAL, true), SHARED_LAMBERT_VC, 16);
    this.dieselTankers = this._makePool(makeFuelTankerGeo(true), SHARED_LAMBERT_VC, 12);
    this.gasTankers = this._makePool(makeFuelTankerGeo(false), SHARED_LAMBERT_VC, 12);

    // Delivery bots & crewBots
    this.corpDeliveryBots = this._makePool(makeDeliveryBotGeo(CORP_PAL, false), SHARED_LAMBERT_VC, 28);
    this.coopDeliveryBots = this._makePool(makeDeliveryBotGeo(COOP_PAL, true), SHARED_LAMBERT_VC, 28);
    this.corpCrewBots = this._makePool(makeCrewBotGeo(CORP_PAL, false), SHARED_LAMBERT_VC, 24);
    this.coopCrewBots = this._makePool(makeCrewBotGeo(COOP_PAL, true), SHARED_LAMBERT_VC, 24);

    // Boats
    this.corpBarges = this._makePool(makeBargeGeo(CORP_PAL, true), SHARED_LAMBERT_VC, 8);
    this.coopBarges = this._makePool(makeBargeGeo(COOP_PAL, false), SHARED_LAMBERT_VC, 8);
    this.kayaks = this._makePool(makeKayakGeo(), SHARED_LAMBERT_VC, 8);

    // Drones + translucent scanner cones
    this.corpDrones = this._makePool(makeDroneGeo(CORP_PAL, false), SHARED_LAMBERT_VC, 12);
    this.coopDrones = this._makePool(makeDroneGeo(COOP_PAL, true), SHARED_LAMBERT_VC, 12);
    const coneGeo = new ConeGeometry(0.32, 1.0, 8, 1, true);
    coneGeo.translate(0, -0.5, 0);
    this.droneCones = this._makePool(
      coneGeo,
      new MeshBasicMaterial({ color: '#b46eff', transparent: true, opacity: 0.16, side: DoubleSide, depthWrite: false }),
      12,
    );

    // Site effects: cooling tower spinning fans & water intake rings
    this.fans = this._makePool(makeFanGeo(), SHARED_LAMBERT_VC, 16);
    const ringGeo = new RingGeometry(0.08, 0.13, 14);
    ringGeo.rotateX(-Math.PI / 2);
    this.waterPulses = this._makePool(
      ringGeo,
      new MeshBasicMaterial({ color: '#8eeeff', transparent: true, opacity: 0.65, side: DoubleSide, depthWrite: false }),
      16,
    );

    // Puffs (steam/smoke/diesel/dust)
    this.puffs = this._makePool(
      new SphereGeometry(0.11, 7, 5),
      new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.45, depthWrite: false }),
      48,
    );
  }

  _makePool(geo, mat, max) {
    const im = new InstancedMesh(geo, mat, max);
    im.count = 0;
    im.frustumCulled = false;
    this.group.add(im);
    return im;
  }

  _push(im, x, y, z, yaw = 0, sx = 1, sy = 1, sz = 1, colorHex = null) {
    if (im.count >= im.instanceMatrix.count) return;
    const idx = im.count++;
    _pos.set(x, y, z);
    _quat.setFromAxisAngle(_up, yaw);
    _scale.set(sx, sy, sz);
    _mat4.compose(_pos, _quat, _scale);
    im.setMatrixAt(idx, _mat4);
    if (colorHex) {
      _col.set(colorHex);
      im.setColorAt(idx, _col);
    }
  }

  update(agents, town, clock, opts = {}) {
    const streetDrift = opts.streetViewActive ? opts.streetClock || 0 : 0;
    const streetCam = opts.cullNearCamera ? opts.cameraPos : null;

    // Reset counts
    const pools = [
      this.carBodies,
      this.carTrims,
      this.humanTrucks,
      this.corpAutoTrucks,
      this.coopAutoTrucks,
      this.robotaxis,
      this.shuttles,
      this.corpVans,
      this.coopVans,
      this.dieselTankers,
      this.gasTankers,
      this.corpDeliveryBots,
      this.coopDeliveryBots,
      this.corpCrewBots,
      this.coopCrewBots,
      this.corpBarges,
      this.coopBarges,
      this.kayaks,
      this.corpDrones,
      this.coopDrones,
      this.droneCones,
      this.fans,
      this.waterPulses,
      this.puffs,
    ];
    for (let i = 0; i < pools.length; i++) pools[i].count = 0;

    if (!agents) {
      return;
    }

    // 1. Vehicles
    const vehicles = agents.vehicles || [];
    for (let i = 0; i < vehicles.length; i++) {
      const veh = vehicles[i];
      // Non-mutating gentle visual cruise along road while sim is paused in street view
      const { u, v } = getVehicleStreetPos(veh, town, streetDrift);
      if (streetCam && Math.hypot(u - streetCam.x, v - streetCam.z) < vehicleStreetCullRadius(veh.kind)) {
        continue;
      }
      const tile = town?.get(Math.floor(u), Math.floor(v));
      const baseY = (tile ? tile.elev : 0) * Z_SCALE + (tile?.kind === 'bridge' ? 0.12 * Z_SCALE : 0.018);
      const yaw = Math.atan2(veh.du || 0, veh.dv || 0);

      switch (veh.kind) {
        case 'car':
          this._push(this.carBodies, u, baseY, v, yaw, 1, 1, 1, veh.color || '#d85745');
          this._push(this.carTrims, u, baseY, v, yaw);
          break;
        case 'humanTruck':
          this._push(this.humanTrucks, u, baseY, v, yaw);
          break;
        case 'autoTruck':
          this._push(veh.owner === 'corp' ? this.corpAutoTrucks : this.coopAutoTrucks, u, baseY, v, yaw);
          break;
        case 'robotaxi':
          this._push(this.robotaxis, u, baseY, v, yaw);
          break;
        case 'shuttle':
          this._push(this.shuttles, u, baseY, v, yaw);
          break;
        case 'serviceVan':
          this._push(veh.owner === 'corp' ? this.corpVans : this.coopVans, u, baseY, v, yaw);
          break;
        case 'fuelTanker':
          this._push(veh.style === 'diesel' ? this.dieselTankers : this.gasTankers, u, baseY, v, yaw);
          break;
        default:
          this._push(this.carBodies, u, baseY, v, yaw, 1, 1, 1, '#5b6778');
          this._push(this.carTrims, u, baseY, v, yaw);
          break;
      }
    }

    // 2. Delivery Bots
    const dBots = agents.deliveryBots || [];
    for (let i = 0; i < dBots.length; i++) {
      const b = dBots[i];
      let u = b.u;
      let v = b.v;
      if (streetDrift > 0) {
        const dx = (b.tu || u) - u;
        const dy = (b.tv || v) - v;
        const len = Math.hypot(dx, dy);
        if (len > 0.01) {
          const step = Math.sin(streetDrift * 0.9 + i) * 0.35;
          const cu = u + (dx / len) * step;
          const cv = v + (dy / len) * step;
          const ct = town?.get(Math.floor(cu), Math.floor(cv));
          if (ct && (ct.kind === 'road' || ct.kind === 'bridge')) {
            u = cu;
            v = cv;
          }
        }
      }
      if (streetCam && Math.hypot(u - streetCam.x, v - streetCam.z) < 1.25) {
        continue;
      }
      const tile = town?.get(Math.floor(u), Math.floor(v));
      const baseY = (tile ? tile.elev : 0) * Z_SCALE + 0.016;
      const yaw = Math.atan2((b.tu || u) - u, (b.tv || v) - v);
      this._push(b.owner === 'corp' ? this.corpDeliveryBots : this.coopDeliveryBots, u, baseY, v, yaw);
    }

    // 3. CrewBots (siteAgents of kind 'crewBot')
    const siteAgents = agents.siteAgents || [];
    for (let i = 0; i < siteAgents.length; i++) {
      const a = siteAgents[i];
      if (a.kind !== 'crewBot') continue;
      if (streetCam && Math.hypot(a.u - streetCam.x, a.v - streetCam.z) < 0.95) {
        continue;
      }
      const tile = town?.get(Math.floor(a.tileU), Math.floor(a.tileV));
      const baseY = ((tile ? tile.elev : 0) + (a.zOff || 0.04)) * Z_SCALE;
      const phase = (a.phase || 0) + clock * 2.2;
      const bob = Math.abs(Math.sin(phase)) * 0.015;
      const yaw = Math.sin(phase * 0.7) * 0.65;
      this._push(a.owner === 'corp' ? this.corpCrewBots : this.coopCrewBots, a.u, baseY + bob, a.v, yaw);
    }

    // 4. Boats on Cedar River
    const boats = agents.boats || [];
    for (let i = 0; i < boats.length; i++) {
      const b = boats[i];
      if (b.v > 7.72 && b.v < 8.28) continue; // Under bridge
      const bob = Math.sin((b.phase || 0) + clock * 2.4) * 0.01;
      const y = -0.32 * Z_SCALE + bob;
      const yaw = b.dir >= 0 ? 0 : Math.PI;
      if (b.kind === 'kayak') {
        this._push(this.kayaks, b.u, y, b.v, yaw);
      } else if (b.kind === 'corp_barge') {
        this._push(this.corpBarges, b.u, y, b.v, yaw);
      } else {
        this._push(this.coopBarges, b.u, y, b.v, yaw);
      }
    }

    // 5. Drones
    const drones = agents.drones || [];
    for (let i = 0; i < drones.length; i++) {
      const d = drones[i];
      const isCoop = d.owner === 'coop' || d.kind === 'fire_scout';
      const bob = Math.sin(clock * 4.2 + (d.phase || 0)) * 0.05;
      const y = (d.z || 2.8) * Z_SCALE + bob;
      const yaw = clock * 0.8 + i;
      this._push(isCoop ? this.coopDrones : this.corpDrones, d.u, y, d.v, yaw);
      if (d.kind === 'patrol' || d.kind === 'insurer' || d.kind === 'harvester') {
        this._push(this.droneCones, d.u, y, d.v, 0, 1, Math.max(0.2, y), 1);
      }
    }

    // 6. Site effects (cooling tower fans + river intake pulses)
    const effects = agents.siteEffects || [];
    for (let i = 0; i < effects.length; i++) {
      const ef = effects[i];
      if (ef.kind === 'fan_shimmer') {
        const topY = ((ef.elev || 0) + (ef.h || 2) + 0.36) * Z_SCALE;
        const ang = clock * 5.0 + i * 1.4;
        this._push(this.fans, ef.u + 0.34, topY, ef.v + 0.65, ang);
        this._push(this.fans, ef.u + 0.64, topY, ef.v + 0.65, -ang * 1.1);
      } else if (ef.kind === 'river_pulse') {
        const t = (clock * 1.15 + i * 0.37) % 1;
        const s = 0.6 + t * 1.8;
        this._push(this.waterPulses, ef.u + 0.38, ((ef.elev || 0) + 0.06) * Z_SCALE, ef.v + 0.82, 0, s, 1, s);
      }
    }

    // 7. Puffs (steam/smoke/diesel/dust)
    const puffs = agents.puffs || [];
    for (let i = 0; i < puffs.length; i++) {
      const puff = puffs[i];
      const t = Math.min(1, puff.age / Math.max(0.01, puff.maxAge));
      const s = (puff.kind === 'dust' ? 0.55 + t * 1.0 : 0.7 + t * 1.6) * (1 - t * 0.3);
      const col =
        puff.kind === 'diesel'
          ? '#303238'
          : puff.kind === 'smoke'
            ? '#5c6068'
            : puff.kind === 'dust'
              ? '#dac298'
              : '#f0f6fc';
      this._push(this.puffs, puff.u, puff.z * Z_SCALE, puff.v, 0, s, s, s, col);
    }

    // Mark updated matrices & instanceColors
    for (let i = 0; i < pools.length; i++) {
      const im = pools[i];
      if (im.count > 0) {
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
      }
    }
  }
}
