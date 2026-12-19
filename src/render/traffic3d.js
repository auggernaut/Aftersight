import {
  Color,
  ConeGeometry,
  DoubleSide,
  Sphere,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshPhongMaterial,
  AdditiveBlending,
  DataTexture,
  LinearFilter,
  PlaneGeometry,
  Quaternion,
  RingGeometry,
  Vector3,
} from 'three';
import { models } from './models.js';
import { newStride } from './stride.js';
import { GRID_SIZE } from '../sim/town.js';
import {
  COOP_PAL,
  CORP_PAL,
  MeshBuilder,
  SHARED_LAMBERT_VC,
  sampleWalkSurfaceY,
  Z_SCALE,
} from './shared3d.js';

const _mat4 = new Matrix4();
const _foot = new Vector3();
const _pos = new Vector3();
const _quat = new Quaternion();
const _scale = new Vector3(1, 1, 1);
const _up = new Vector3(0, 1, 0);
const _col = new Color();

// All models face +Z. Beveled side panels, glass, wheels and lights are
// baked into the fleet's instanced meshes, never separate per-car objects.
function panel(b, width, back, front, y, topWidth, rear, nose, top, paint, glass = false) {
  const corners = (w, z1, z2, h) => [
    [-w + 0.015, h, z2], [w - 0.015, h, z2], [w, h, z2 - 0.015], [w, h, z1 + 0.015],
    [w - 0.015, h, z1], [-w + 0.015, h, z1], [-w, h, z1 + 0.015], [-w, h, z2 - 0.015],
  ];
  const base = corners(width, back, front, y);
  const roof = corners(topWidth, rear, nose, top);
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    b.addQuadRaw(base[i], base[j], roof[j], roof[i], glass && i % 2 ? '#27384a' : paint, i === 0 ? 1.12 : 1);
    b.addTriRaw(roof[i], roof[j], [0, top, (rear + nose) / 2], paint);
  }
}

function wheels(b, axle, wheelbase, radius = 0.036) {
  const center = radius;
  for (const sign of [-1, 1]) {
    for (const z of wheelbase) {
      const p = (angle, width, r = radius) => [
        sign * (axle + width), center + Math.cos(angle) * r, z + Math.sin(angle) * r,
      ];
      for (let i = 0; i < 14; i++) {
        const a = i * Math.PI / 7 * sign;
        const b1 = (i + 1) * Math.PI / 7 * sign;
        b.addQuadRaw(p(a, -0.015), p(b1, -0.015), p(b1, 0.012), p(a, 0.012), '#1c2230');
        b.addQuadRaw(p(a, 0.012), p(b1, 0.012), p(b1, 0.014, radius * 0.54), p(a, 0.014, radius * 0.54), '#252c3b');
        const rim = r => [p(a,0.014,radius*r),p(b1,0.014,radius*r)];
        b.addQuadRaw(...rim(0.54),p(b1,0.015,radius*0.47),p(a,0.015,radius*0.47),'#e3e2d9');
        b.addQuadRaw(...rim(0.47),p(b1,0.016,radius*0.25),p(a,0.016,radius*0.25),i%2?'#45525e':'#c7cbc7');
        b.addTriRaw(p(a,0.016,radius*0.25),p(b1,0.016,radius*0.25),[sign*(axle+0.019),center,z],'#d9d6cc');
      }
    }
  }
}

function lights(b, x, front, back = -front, y = 0.071) {
  for (const sign of [-1, 1]) {
    const cx = x * sign;
    b.addBox(cx - 0.016, front - 0.005, cx + 0.016, front + 0.004, y, y + 0.021, '#fff4c5', { rawY: true });
    b.addBox(cx - 0.015, back - 0.004, cx + 0.015, back + 0.005, y, y + 0.021, '#f14839', { rawY: true });
  }
  b.addBox(-0.026, back - 0.005, 0.026, back, y - 0.008, y + 0.008, '#fff3d3', { rawY: true });
}

// Build a rounded section of the coachwork in local coordinates. Matching
// corner samples let each ring taper independently at the hood and the trunk.
function coachwork(b, sections, steps = 3) {
  let prev;
  for (const [w, rear, front, y, radius, color] of sections) {
    const ring = [];
    for (const [sx,sz,start] of [[1,1,0],[1,-1,1],[-1,-1,2],[-1,1,3]]) {
      for (let i=0; i<=steps; i++) {
        const a=(start+i/steps)*Math.PI/2;
        ring.push([sx*(w-radius)+Math.sin(a)*radius, y, (sz===1 ? front : rear)-sz*radius+Math.cos(a)*radius]);
      }
    }
    if (prev) {
      for (let j=0; j<ring.length; j++) {
        const k=(j+1)%ring.length;
        b.addQuadRaw(prev[j],prev[k],ring[k],ring[j],color);
      }
    }
    prev=ring;
  }
  const [,rear,front,y,,color] = sections[sections.length-1];
  for (let i=0;i<prev.length;i++) b.addTriRaw(prev[i],prev[(i+1)%prev.length],[0,y,(rear+front)/2],color);
}

function makeCarBodyGeo() {
  const b = new MeshBuilder();
  coachwork(b, [
    [0.081,-0.15,0.151,0.032,0.024],
    [0.09,-0.164,0.164,0.055,0.027,'#acb3bf'],
    [0.092,-0.165,0.165,0.087,0.028,'#e9eef6'],
    [0.088,-0.162,0.161,0.098,0.027,'#fbfcff'],
    [0.078,-0.145,0.141,0.107,0.023,'#ffffff'],
  ]);
  for (const s of [-1,1]) {
    const x = s*0.096;
    b.addBeam([s*0.072,0.061,0.104],[x,0.061,0.114],0.003,'#404858',true);
    b.addBox(x-0.009,0.052,x+0.009,0.069,0.109,0.121,'#ffffff',{rawY:true});
    for (const z of [-0.101,0.101]) {
      for (let i=0;i<8;i++) {
        const a = i*Math.PI/8, a1=(i+1)*Math.PI/8;
        const arch = (a,r) => [s*0.093, z+Math.cos(a)*r, 0.037 + Math.sin(a)*r];
        b.addBeam(arch(a,0.04),arch(a1,0.04),0.003,'#fcfdff',true);
      }
    }
  }
  return b.build();
}

function makeCarTrimGeo() {
  const b = new MeshBuilder();
  // Cool horizon bands on the glass, warm enamel roof and chrome drip edge.
  coachwork(b, [
    [0.08,-0.128,0.101,0.107,0.021],
    [0.078,-0.126,0.099,0.111,0.021,'#c0c7c4'],
    [0.074,-0.115,0.082,0.128,0.022,'#243445'],
    [0.072,-0.104,0.069,0.142,0.021,'#354f62'],
    [0.066,-0.087,0.05,0.16,0.019,'#60879c'],
    [0.067,-0.087,0.051,0.163,0.019,'#abcbca'],
    [0.065,-0.085,0.049,0.169,0.019,'#efe5cb'],
    [0.055,-0.077,0.041,0.176,0.018,'#fff7e5'],
    [0.041,-0.068,0.033,0.179,0.016,'#fffaec'],
  ]);
  for (const s of [-1,1]) {
    for (const [low,high] of [[-0.107,-0.069],[-0.017,-0.017],[0.079,0.032]]) {
      b.addBeam([s*0.078,low,0.109],[s*0.067,high,0.163],0.0035,'#263444',true);
    }
    b.addBeam([s*0.091,-0.134,0.093],[s*0.091,0.134,0.093],0.0015,'#dbc9ac',true);
    b.addBeam([s*0.092,-0.017,0.04],[s*0.092,-0.017,0.092],0.0008,'#363943',true);
    for (const z of [-0.062,0.006]) {
      b.addBeam([s*0.093,z-0.015,0.084],[s*0.093,z+0.008,0.084],0.0023,'#d8dacf',true);
    }
    for (const z of [-0.164,0.164]) {
      b.addBox(-0.074,z-0.005,0.074,z+0.005,0.043,0.054,'#9eacb1',{rawY:true,top:'#fff8e9'});
      const x=s*0.053;
      b.addBox(x-0.02,z-0.005,x+0.02,z+0.005,0.063,0.095,'#8e9da5',{rawY:true});
    }
  }
  b.addBox(-0.034,0.161,0.034,0.169,0.057,0.089,'#192d3d',{rawY:true});
  for (const y of [0.062,0.072,0.082]) b.addBox(-0.032,0.168,0.032,0.17,y,y+0.0025,'#a9b8bc',{rawY:true});
  lights(b,0.053,0.166,-0.167,0.069);
  wheels(b,0.084,[-0.101,0.101]);
  return b.build();
}

function makeHumanTruckGeo() {
  const b = new MeshBuilder();
  b.addBox(-0.105, -0.22, 0.105, 0.054, 0.052, 0.25, '#e8dfd0', { rawY: true, top: '#f4eee0' });
  b.addBox(-0.106, -0.218, 0.106, 0.05, 0.106, 0.133, '#c87342', { rawY: true });
  b.addBox(-0.005, -0.222, 0.005, -0.218, 0.097, 0.247, '#8d887e', { rawY: true });
  b.addBox(-0.095, 0.054, 0.095, 0.21, 0.043, 0.141, '#c96b45', { rawY: true });
  panel(b, 0.094, 0.061, 0.206, 0.141, 0.091, 0.063, 0.184, 0.214, '#425969', true);
  b.addBox(-0.096, 0.061, 0.096, 0.19, 0.214, 0.224, '#d47b52', { rawY: true });
  b.addBox(-0.043, 0.209, 0.043, 0.213, 0.08, 0.122, '#273348', { rawY: true });
  b.addBox(-0.096,0.208,0.096,0.218,0.042,0.057,'#ccd0cf',{rawY:true});
  b.addBox(-0.095,-0.23,0.095,-0.219,0.041,0.058,'#374453',{rawY:true});
  b.addBeam([0,0.208,0.141],[0,0.186,0.214],0.0025,'#374556',true);
  for (const s of [-1,1]) {
    const x = s*0.088;
    b.addBeam([x,0.18,0.14],[s*0.12,0.18,0.17],0.003,'#454751',true);
    b.addBox(s*0.12-0.009,0.173,s*0.12+0.009,0.19,0.16,0.192,'#384149',{rawY:true});
    b.addBeam([s*0.049,-0.224,0.096],[s*0.049,-0.224,0.242],0.002,'#92938b',true);
    for (const h of [0.122,0.206]) {
      b.addBeam([x,-0.224,h],[x*1.18,-0.224,h],0.004,'#969997',true);
    }
  }
  for (let i=0; i<4; i++) {
    const y=0.084+i*0.01;
    b.addBeam([-0.042,0.214,y],[0.042,0.214,y],0.0015,'#d0d7cf',true);
  }
  wheels(b, 0.1, [-0.15, 0.135], 0.042);
  lights(b, 0.067, 0.21, -0.22);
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
  wheels(b, 0.11, [-0.176, -0.08, 0.156], 0.039);
  lights(b, 0.085, 0.25);
  return b.build();
}

function makeServiceVanGeo(pal, isCoop) {
  const b = new MeshBuilder();
  b.addBox(-0.095, -0.19, 0.095, 0.19, 0.025, 0.11, pal.body, { rawY: true });
  b.addBox(-0.097, -0.192, 0.097, 0.192, 0.11, 0.16, pal.stripe, { rawY: true });
  b.addBox(-0.092, -0.18, 0.092, 0.18, 0.16, 0.235, pal.body, { rawY: true, top: pal.top });
  b.addBox(-0.094, 0.064, 0.094, 0.182, 0.16, 0.222, '#3f5b70', { rawY: true });
  wheels(b, 0.09, [-0.119, 0.119]);
  lights(b, 0.068, 0.19);
  b.addBox(-0.055, -0.04, 0.055, 0.04, 0.235, 0.255, isCoop ? pal.accent : pal.glow, { rawY: true });
  return b.build();
}

function makeFuelTankerGeo(isDiesel) {
  const b = new MeshBuilder();
  b.addBox(-0.105, -0.25, 0.105, 0.25, 0.025, 0.095, '#2e333d', { rawY: true });
  // Horizontal drum, straps, intake hatch and a separate cab.
  for (let i = 0; i < 12; i++) {
    const p = (a, z, r = 0.093) => [Math.cos(a) * r, 0.173 + Math.sin(a) * r, z];
    const a = i * Math.PI / 6;
    const c = (i + 1) * Math.PI / 6;
    const paint = isDiesel ? '#e4ad3b' : '#99a4b6';
    b.addQuadRaw(p(a, -0.235), p(c, -0.235), p(c, 0.083), p(a, 0.083), paint);
    b.addTriRaw([0, 0.173, -0.235], p(c, -0.235), p(a, -0.235), paint);
    for (const z of [-0.192, 0.02]) {
      b.addQuadRaw(p(a, z, 0.095), p(c, z, 0.095), p(c, z + 0.02, 0.095), p(a, z + 0.02, 0.095), '#424858');
    }
  }
  b.addCylinder(0, -0.1, 0.043, 0.043, 0.255, 0.275, '#434953', 8, true);
  b.addBox(-0.099, 0.081, 0.099, 0.245, 0.09, 0.158, '#dee4e5', { rawY: true });
  panel(b, 0.093, 0.084, 0.239, 0.158, 0.089, 0.089, 0.22, 0.224, '#415465', true);
  b.addBox(-0.094, 0.082, 0.094, 0.223, 0.224, 0.236, '#e1e8ec', { rawY: true });
  lights(b, 0.07, 0.25);
  wheels(b, 0.097, [-0.183, -0.087, 0.157], 0.038);
  return b.build();
}

// At the town scale an entire tire is roughly one pixel. Span the two
// tires of an axle with a single dark shape, keeping the wheelbase, cab
// silhouette, glass and livery visible from above. Heights are world units.
function overviewVehicle(kind, pal) {
  const b = new MeshBuilder();
  const box = (width, rear, front, low, high, color, top) =>
    b.addBox(-width, rear, width, front, low, high, color, { rawY: true, top });
  const axles = (width, ...positions) => {
    for (const z of positions) box(width, z - 0.035, z + 0.035, 0, 0.066, '#212533');
  };
  const glass = '#385668';
  switch (kind) {
    case 'body':
      // As on the close model, the body alone takes the paint instance color.
      panel(b, 0.087, -0.165, 0.165, 0.033, 0.09, -0.16, 0.16, 0.107, '#ffffff');
      break;
    case 'trim':
      axles(0.097, -0.101, 0.101);
      panel(b, 0.08, -0.128, 0.101, 0.107, 0.065, -0.086, 0.049, 0.162, glass, true);
      box(0.064, -0.085, 0.049, 0.162, 0.177, '#fff7e5');
      break;
    case 'sedan':
      axles(0.095, -0.105, 0.106);
      box(0.088, -0.167, 0.166, 0.035, 0.098, '#f5b335', '#ffda66');
      panel(b, 0.08, -0.135, 0.1, 0.098, 0.067, -0.08, 0.056, 0.154, glass, true);
      box(0.068, -0.084, 0.058, 0.154, 0.169, '#fff2cf');
      break;
    case 'pickup':
      axles(0.095, -0.103, 0.107);
      box(0.09, -0.17, 0.169, 0.036, 0.091, '#cc392d');
      box(0.071, -0.154, -0.048, 0.091, 0.093, '#854629');
      panel(b, 0.081, -0.044, 0.088, 0.091, 0.074, -0.036, 0.063, 0.15, glass, true);
      box(0.075, -0.039, 0.066, 0.15, 0.164, '#ffe8ba');
      break;
    case 'humanTruck':
      axles(0.11, -0.15, 0.135);
      box(0.105, -0.22, 0.054, 0.052, 0.25, '#e8dfd0', '#f4eee0');
      box(0.107, -0.221, 0.05, 0.106, 0.133, '#c87342');
      box(0.095, 0.054, 0.21, 0.043, 0.141, models.freight ? '#12776f' : '#c96b45');
      panel(b, 0.094, 0.061, 0.206, 0.141, 0.091, 0.063, 0.184, 0.214, glass, true);
      box(0.096, 0.061, 0.19, 0.214, 0.224, models.freight ? '#ffe7ba' : '#d47b52');
      break;
    case 'autoTruck':
      axles(0.121, -0.176, -0.08, 0.156);
      box(0.115, -0.25, 0.25, 0.03, 0.105, pal.body);
      box(0.118, -0.253, 0.253, 0.105, 0.185, pal.stripe);
      box(0.11, -0.235, 0.235, 0.185, 0.27, pal.body, pal.top);
      if (pal === COOP_PAL) box(0.06, -0.16, 0.16, 0.27, 0.285, pal.stripe);
      box(0.038, 0.063, 0.137, 0.27, 0.325, '#181e28', pal.glow);
      break;
    case 'robotaxi':
      axles(0.096, -0.141, 0.141);
      coachwork(b, [
        [0.084, -0.212, 0.21, 0.023, 0.026],
        [0.095, -0.221, 0.221, 0.061, 0.03, '#5241bc'],
        [0.092, -0.219, 0.113, 0.094, 0.026, '#9185ff'],
        [0.071, -0.063, 0.026, 0.143, 0.02, '#22254b'],
      ], 1);
      box(0.074, 0.219, 0.224, 0.058, 0.064, '#d3fafc');
      box(0.074, -0.223, -0.218, 0.09, 0.096, '#ff403a');
      break;
    case 'shuttle':
      // The skirts hide the wheels, leaving a short dark footprint.
      box(0.109, -0.232, 0.232, 0, 0.034, '#1d2933');
      coachwork(b, [
        [0.114, -0.283, 0.283, 0.012, 0.045],
        [0.126, -0.308, 0.308, 0.047, 0.054, '#0d4e58'],
        [0.122, -0.302, 0.302, 0.117, 0.052, '#09948d'],
        [0.112, -0.252, 0.252, 0.219, 0.048, '#152537'],
        [0.095, -0.196, 0.196, 0.262, 0.046, '#09948d'],
        [0.079, -0.143, 0.143, 0.277, 0.038, '#44d8b8'],
      ], 1);
      box(0.08, 0.301, 0.306, 0.09, 0.098, '#d3fafc');
      box(0.08, -0.306, -0.301, 0.09, 0.098, '#ff403a');
      break;
    case 'serviceVan':
      axles(0.101, -0.119, 0.119);
      box(0.095, -0.19, 0.19, 0.025, 0.11, pal.body);
      box(0.097, -0.192, 0.192, 0.11, 0.16, pal.stripe);
      box(0.092, -0.18, 0.18, 0.16, 0.235, pal.body, pal.top);
      box(0.094, 0.064, 0.182, 0.16, 0.222, glass);
      box(0.055, -0.04, 0.04, 0.235, 0.255, pal === COOP_PAL ? pal.accent : pal.glow);
      break;
    case 'diesel':
    case 'gas':
      axles(0.109, -0.183, -0.087, 0.157);
      box(0.105, -0.25, 0.25, 0.025, 0.095, '#2e333d');
      panel(b, 0.093, -0.235, 0.083, 0.095, 0.074, -0.226, 0.08, 0.26,
        kind === 'diesel' ? '#e4ad3b' : '#99a4b6');
      for (const z of [-0.192, 0.02]) box(0.08, z, z + 0.02, 0.212, 0.262, '#424858');
      box(0.099, 0.081, 0.245, 0.09, 0.158, '#dee4e5');
      box(0.093, 0.084, 0.236, 0.158, 0.224, glass);
      box(0.094, 0.082, 0.223, 0.224, 0.236, '#e1e8ec');
      break;
  }
  return b.build();
}

// An articulated skeleton is unnecessary at town scale. The helmet,
// warm casing, pale parcel and two legs survive at a few pixels tall.
function distantStride() {
  const b = new MeshBuilder();
  const box = (x, w, z, d, bottom, top, color) =>
    b.addBox(x - w, z - d, x + w, z + d, bottom, top, color, { rawY: true });
  for (const s of [-1, 1]) {
    box(s*.01, .007, 0, .007, 0, .092, '#fb754e');
    box(s*.024, .006, 0, .007, .076, .14, '#db482d');
  }
  box(0, .016, 0, .01, .088, .123, '#283046');
  box(0, .019, 0, .012, .117, .148, '#ff5840');
  box(0, .014, -.016, .006, .114, .141, '#fff4d5');
  box(0, .011, 0, .012, .148, .174, '#13192c');
  box(0, .01, 0, .01, .174, .178, '#ff7541');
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

// Keep the tops below the underside of Main Street bridge. Its deck
// occludes the vessels naturally as they pass through in either direction.
function makeBargeGeo(pal, isCorp) {
  const b = new MeshBuilder();
  const len = isCorp ? 0.36 : 0.32;
  const w = isCorp ? 0.128 : 0.115;
  panel(b, w - 0.018, -len, len - 0.03, -0.012, w, -len, len, 0.025, pal.body);
  for (let i = 0; i < 3; i++) {
    const z = -len + 0.038 + i * len * 0.6;
    b.addBox(-w + 0.018, z, w - 0.018, z + len * 0.55, 0.025, 0.062,
      i === 1 ? pal.stripe : pal.body, { rawY: true, top: isCorp ? '#556073' : '#315a85' });
    for (let j = 0; j < 3; j++) {
      const rib = z + (j + 1) * len * 0.137;
      b.addBox(-w + 0.018, rib, w - 0.018, rib + 0.005, 0.062, 0.066, isCorp ? pal.dark : '#abc9d6', { rawY: true });
    }
  }
  return b.build();
}

function makeKayakGeo() {
  const b = new MeshBuilder();
  panel(b, 0.031, -0.138, 0.13, -0.01, 0.042, -0.152, 0.15, 0.022, '#e8683a');
  b.addCylinder(0, 0, 0.027, 0.022, 0.021, 0.055, '#ffcb4c', 7, true);
  b.addCylinder(0, 0, 0.018, 0.018, 0.055, 0.074, '#e0a374', 7, true);
  b.addCylinder(0, 0, 0.019, 0.015, 0.074, 0.078, '#473334', 7, true);
  b.addBeam([-0.09, 0.01, 0.008], [0.102, 0.066, 0.071], 0.004, '#3b485d', true);
  b.addBeam([-0.108, 0.005, 0.002], [-0.072, 0.015, 0.014], 0.008, '#f3deb4', true);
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

// Keep hit-testing, camera collision and both render modes on the simulation's
// real position. Time-based offsets would send a car off a bend or backwards.
export function getVehicleStreetPos(veh) {
  return veh;
}

// One shared soft-edged footprint anchors the chassis and each wheel. A
// circular glow leaves the tires at the faintest part of the shadow.
function chassisShadow() {
  const data = new Uint8Array(64 * 64 * 4);
  for (let i = 0; i < 64 * 64; i++) {
    const x = Math.abs(i % 64 - 31.5) / 31.5;
    const z = Math.abs((i >> 6) - 31.5) / 31.5;
    const tire = Math.exp(-(((x - 0.47) / 0.16) ** 2 + ((z - 0.39) / 0.13) ** 2));
    const body = Math.exp(-3.8 * (x ** 3 + z ** 4));
    const alpha = Math.min(1, 0.88 * body + 0.49 * tire) * (1 - x ** 6) * (1 - z ** 6);
    data.set([255, 255, 255, Math.round(255 * alpha)], i * 4);
  }
  const texture = new DataTexture(data, 64, 64);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function contactTexture() {
  const data = new Uint8Array(32 * 32 * 4);
  for (let i = 0; i < 32 * 32; i++) {
    const r = Math.hypot(i % 32 - 15.5, Math.floor(i / 32) - 15.5) / 15.5;
    data.set([255, 255, 255, Math.max(0, 1 - r * r) ** 2 * 255], i * 4);
  }
  const texture = new DataTexture(data, 32, 32);
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// A soft body with smaller curling edges. Rotate it toward the lens so
// steam keeps its volume in the aerial view as well as at street level.
function plumeTexture() {
  const data = new Uint8Array(64 * 64 * 4);
  for (let i = 0; i < 64 * 64; i++) {
    const x = (i % 64 - 31.5) / 31.5;
    const y = ((i >> 6) - 31.5) / 31.5;
    const swirl = Math.sin(5 * x + 4 * y) * Math.sin(9 * y - 3 * x) + 0.42 * Math.cos(17 * x + 13 * y);
    const radius = Math.hypot(x, y) * (1.1 + 0.1 * swirl);
    const density = Math.max(0, 1 - radius * radius) ** 2 * (0.82 + 0.12 * swirl);
    data.set([255, 255, 255, density * 255], i * 4);
  }
  const texture = new DataTexture(data, 64, 64);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// Half-spacing, height, nose, tail and optional raised tail light height,
// in tiles from each model's origin.
const LAMPS = {
  car:        [0.053, 0.081, 0.175, -0.175],
  humanTruck: [0.067, 0.081, 0.221, -0.231],
  autoTruck:  [0.078, 0.100, 0.253, -0.253],
  robotaxi:   [0.060, 0.061, 0.227, -0.227, 0.093],
  shuttle:    [0.082, 0.094, 0.306, -0.306],
  serviceVan: [0.062, 0.081, 0.197, -0.197],
};

const HEIGHTS = {
  car: 0.18, robotaxi: 0.143, shuttle: 0.277, humanTruck: 0.25,
  autoTruck: 0.28, fuelTanker: 0.275, serviceVan: 0.255, deliveryBot: 0.12,
};

function blocksSubject(v, cam, subject) {
  if (v === subject) return false;
  const dx = subject.u - cam.x;
  const dz = subject.v - cam.z;
  const t = ((v.u - cam.x) * dx + (v.v - cam.z) * dz) / (dx * dx + dz * dz);
  return t > 0 && t < 1 && Math.hypot(v.u - cam.x - t * dx, v.v - cam.z - t * dz) < 0.2;
}

function isVisible(v, streetCam, subject) {
  v.height = v.humanoid ? 0.178 : HEIGHTS[v.kind];
  const radius = (v.halfLength ?? 0.18) + 0.09;
  // Keep high roofs out of the camera without changing where trips begin.
  const clearance = radius + Math.max(0, (v.height ?? 0) - 0.09);
  const tooClose = streetCam && Math.hypot(v.u - streetCam.x, v.v - streetCam.z) < clearance;
  v.visible = !tooClose && !(streetCam && subject && blocksSubject(v, streetCam, subject))
    && Math.min(v.u, GRID_SIZE - v.u) > radius * 0.63;
  return v.visible;
}

export class Traffic3D {
  constructor() {
    this.group = new Group();
    this.group.name = 'TrafficRoot';

    // Instanced vehicle pools (keep draw calls very low!)
    const finish = new MeshPhongMaterial({vertexColors:true, specular:0x605c55, shininess:32});
    // Share each pool's transforms and colors across zoom levels. Only
    // the geometry and finish change when crossing the overview threshold.
    this.overview = false;
    this.fleet = [];
    const vehicle = (geometry, material, max, kind, palette) => {
      const distant = overviewVehicle(kind, palette);
      const pool = this._makePool(geometry ?? distant, material, max);
      this.fleet.push({ pool, geometry: geometry ?? distant, material, distant });
      return pool;
    };
    if (models.pickup) {
      this.pickups = vehicle(models.pickup, finish, 12, 'pickup');
      this.pickups.name = 'Orchard pickups';
    }
    if (models.sedan) this.sedans = vehicle(models.sedan, finish, 12, 'sedan');
    this.carBodies = vehicle(makeCarBodyGeo(), finish, 36, 'body');
    this.carTrims = vehicle(makeCarTrimGeo(), finish, 36, 'trim');
    this.humanTrucks = vehicle(models.freight ?? makeHumanTruckGeo(), finish, 20, 'humanTruck');
    this.corpAutoTrucks = vehicle(models.hauler ?? makeAutoTruckGeo(CORP_PAL, false), finish, 20, 'autoTruck', CORP_PAL);
    this.coopAutoTrucks = vehicle(models.cooperative ?? makeAutoTruckGeo(COOP_PAL, true), finish, 20, 'autoTruck', COOP_PAL);
    this.robotaxis = vehicle(models.glider, finish, 20, 'robotaxi');
    this.shuttles = vehicle(models.arcvan, finish, 16, 'shuttle');
    this.corpVans = vehicle(models.service ?? makeServiceVanGeo(CORP_PAL, false), finish, 16, 'serviceVan', CORP_PAL);
    this.coopVans = vehicle(models.repair ?? makeServiceVanGeo(COOP_PAL, true), finish, 16, 'serviceVan', COOP_PAL);
    this.dieselTankers = vehicle(makeFuelTankerGeo(true), SHARED_LAMBERT_VC, 12, 'diesel');
    this.gasTankers = vehicle(makeFuelTankerGeo(false), SHARED_LAMBERT_VC, 12, 'gas');

    const glow = contactTexture();
    const plane = new PlaneGeometry(2, 2);
    plane.rotateX(-Math.PI / 2);
    this.contacts = this._makePool(plane, new MeshBasicMaterial({
      color: '#0e1323', map: chassisShadow(), opacity: 0.81, transparent: true, depthWrite: false,
    }), 96);
    this.runningLights = this._makePool(new PlaneGeometry(2,2), new MeshBasicMaterial({
      map:glow, transparent:true, depthWrite:false, blending:AdditiveBlending,
    }),160);
    this.headlights = this._makePool(plane, new MeshBasicMaterial({
      color: '#ffe6a2', map: glow, opacity: 0, transparent: true, depthWrite: false,
    }), 48);

    // Delivery bots & crewBots
    const machine = (geometry, distant, count) => {
      if (!geometry) return this._makePool(distant, SHARED_LAMBERT_VC, count);
      const pool = this._makePool(geometry, finish, count);
      this.fleet.push({ pool, geometry, material: finish, distant });
      return pool;
    };
    this.strideRigs = new Map();
    this.strideFinish = finish;
    this.strideDistant = this._makePool(distantStride(), SHARED_LAMBERT_VC, 16);
    this.corpDeliveryBots = machine(models.courier, makeDeliveryBotGeo(CORP_PAL, false), 28);
    this.coopDeliveryBots = machine(models.parcel, makeDeliveryBotGeo(COOP_PAL, true), 28);
    this.corpCrewBots = machine(models.workbot, makeCrewBotGeo(CORP_PAL, false), 24);
    this.coopCrewBots = machine(models.partner, makeCrewBotGeo(COOP_PAL, true), 24);

    // Boats
    this.corpBarges = this._makePool(makeBargeGeo(CORP_PAL, true), SHARED_LAMBERT_VC, 8);
    this.coopBarges = this._makePool(makeBargeGeo(COOP_PAL, false), SHARED_LAMBERT_VC, 8);
    this.kayaks = this._makePool(makeKayakGeo(), SHARED_LAMBERT_VC, 8);

    // Drones + translucent scanner cones
    this.corpDrones = machine(models.scout, makeDroneGeo(CORP_PAL, false), 12);
    this.coopDrones = machine(models.kestrel, makeDroneGeo(COOP_PAL, true), 12);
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
      new PlaneGeometry(0.36, 0.38),
      new MeshBasicMaterial({ map: plumeTexture(), transparent: true, opacity: 0.52, depthWrite: false }),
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
    _pos.set(x, y, z);
    if (im === this.puffs && this.camera) _quat.copy(this.camera.quaternion);
    else _quat.setFromAxisAngle(_up, yaw);
    _scale.set(sx, sy, sz);
    _mat4.compose(_pos, _quat, _scale);
    // Each batch spans the entire town, so Three cannot reject individual
    // trucks, drones or boats behind a street-level camera on its own.
    if (this.frustum) {
      if (!im.geometry.boundingSphere) im.geometry.computeBoundingSphere();
      this.bounds.copy(im.geometry.boundingSphere).applyMatrix4(_mat4);
      if (!this.frustum.intersectsSphere(this.bounds)) return;
    }
    const idx = im.count++;
    im.setMatrixAt(idx, _mat4);
    if (colorHex) {
      _col.set(colorHex);
      im.setColorAt(idx, _col);
    }
  }

  update(agents, town, clock, opts = {}) {
    const overview = Boolean(opts.overview && !opts.streetViewActive && !opts.cullNearCamera);
    if (overview !== this.overview) {
      this.overview = overview;
      for (const { pool, geometry, material, distant } of this.fleet) {
        pool.geometry = overview ? distant : geometry;
        pool.material = overview ? SHARED_LAMBERT_VC : material;
      }
    }
    this.camera = opts.camera;
    this.frustum = opts.frustum;
    if (this.frustum) this.bounds ??= new Sphere();
    this.runningLights.material.opacity = Math.min(1, (opts.dusk || 0) * 2.6);
    this.headlights.material.opacity = Math.min(0.52, (opts.dusk || 0) * 0.75);
    const streetCam = opts.cullNearCamera ? opts.cameraPos : null;
    const subject = opts.speaker ?? opts.following;

    // Reset counts
    const pools = [
      this.contacts,
      this.headlights,
      this.runningLights,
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
      this.strideDistant,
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
    if (this.pickups) pools.push(this.pickups);
    if (this.sedans) pools.push(this.sedans);
    for (let i = 0; i < pools.length; i++) pools[i].count = 0;

    for (const rig of this.strideRigs.values()) rig.root.visible = false;
    if (!agents) {
      return;
    }

    // 1. Vehicles
    const vehicles = agents.vehicles || [];
    for (let i = 0; i < vehicles.length; i++) {
      const veh = vehicles[i];
      if (!isVisible(veh, streetCam, subject)) continue;
      const { u, v } = veh;
      const baseY = sampleWalkSurfaceY(u, v, town) + 0.001;
      const yaw = Math.atan2(veh.du || 0, veh.dv || 0);
      const len = veh.halfLength || 0.18;
      this._push(this.contacts, u, baseY+0.002, v, yaw, len > 0.2 ? 0.21 : 0.182, 1, len * 1.52);
      const mounts = LAMPS[veh.kind];
      if (mounts && streetCam && this.runningLights.material.opacity > 0 && !veh.pauseTimer) {
        const [spacing, frontY, nose, tail, rearY = frontY] = mounts;
        const front = (streetCam.x - u) * veh.du + (streetCam.z - v) * veh.dv > 0;
        const along = front ? nose : tail;
        const height = front ? frontY : rearY;
        const strip = veh.kind === 'robotaxi' || veh.kind === 'shuttle';
        const radius = front ? 0.044 : 0.035;
        const tint = front ? (strip || veh.owner === 'corp' ? '#a1eaff' : '#fff4ac') : '#ff3422';
        for (const side of [-1, 1]) {
          const across = side * spacing;
          this._push(this.runningLights, u + along * veh.du + across * veh.dv, baseY + height,
            v + along * veh.dv - across * veh.du, yaw + (front ? 0 : Math.PI),
            strip ? 0.069 : radius, strip ? 0.019 : radius, 1, tint);
        }
      }
      if (this.headlights.material.opacity > 0.02 && !veh.pauseTimer) {
        const cx = u + veh.du * (len + 0.21);
        const cz = v + veh.dv * (len + 0.21);
        if (cx > 0.33 && cx < GRID_SIZE - 0.33) {
          this._push(this.headlights, cx, sampleWalkSurfaceY(cx, cz, town) + 0.003, cz, yaw, 0.174, 1, 0.36);
        }
      }

      switch (veh.kind) {
        case 'car':
          // Stable assignment follows the driver across trips and zoom levels.
          veh.pickup = !!this.pickups && veh.index % 4 === 0;
          if (veh.pickup) {
            this._push(this.pickups, u, baseY, v, yaw);
            break;
          }
          if (this.sedans && veh.index % 4 === 2) {
            this._push(this.sedans, u, baseY, v, yaw);
            break;
          }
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
      if (!isVisible(b, streetCam, subject)) continue;
      const { u, v } = b;
      const baseY = sampleWalkSurfaceY(u, v, town) + 0.001;
      const yaw = Math.atan2(b.du || 0, b.dv || 0);
      if (b.humanoid) {
        if (!streetCam || !models.stride || Math.hypot(u - streetCam.x, v - streetCam.z) > 3.5) {
          this._push(this.contacts, u, baseY + .001, v, yaw, .045, 1, .058);
          this._push(this.strideDistant, u, baseY, v, yaw);
          continue;
        }
        // Reuse one skeleton per delivery slot. Fleet counts are capped and
        // the route keeps its slot even after returning for another package.
        let rig = this.strideRigs.get(b.id);
        if (!rig) {
          rig = newStride(models.stride);
          rig.body.material = this.strideFinish;
          this.strideRigs.set(b.id, rig);
          this.group.add(rig.root);
        }
        const walking = b.state === 'walking' ? 1 : 0;
        const blend = 1 - Math.exp(-18 * (opts.dt ?? 1));
        if (!rig.active) {
          rig.root.rotation.y = yaw;
          rig.amount = walking;
        }
        const delta = yaw - rig.root.rotation.y;
        rig.root.rotation.y += Math.atan2(Math.sin(delta), Math.cos(delta)) * blend;
        rig.amount += (walking - rig.amount) * blend;
        rig.root.visible = true;
        rig.root.position.set(u, baseY, v);
        rig.pose(b.bobPhase / 20, rig.amount, b.state === 'waiting' ? .39 : 0);
        // Keep each shadow under its own sole through the swing.
        for (const foot of rig.feet) {
          foot.getWorldPosition(_foot);
          const x = _foot.x + .005 * Math.sin(rig.root.rotation.y);
          const z = _foot.z + .005 * Math.cos(rig.root.rotation.y);
          const y = sampleWalkSurfaceY(x, z, town) + .002;
          const strength = Math.max(.45, Math.min(1, 1 - (_foot.y - baseY - .01) * 37));
          this._push(this.contacts, x, y, z, rig.root.rotation.y, .016 * strength, 1, .027 * strength);
        }
        continue;
      }
      this._push(this.contacts, u, baseY, v, yaw, 0.095, 1, 0.125);
      this._push(b.owner === 'corp' ? this.corpDeliveryBots : this.coopDeliveryBots, u, baseY, v, yaw);
    }

    for (const rig of this.strideRigs.values()) rig.active = rig.root.visible;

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
      const bob = Math.sin((b.phase || 0) + clock * 2.4) * 0.0025;
      const y = -0.35 * Z_SCALE + bob;
      const yaw = b.yaw;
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
      const s = (puff.kind === 'dust' ? 0.55 + t * 1.0 : 0.7 + t * 1.6) * (1 - t ** 5);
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
