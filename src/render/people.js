import { Color, Float32BufferAttribute } from 'three';
import { RESIDENT_DEF_BY_ID } from '../data/residents.js';
import { strideLength } from './humanScale.js';
import { instanceSkeleton } from './skeleton.js';
import { portrait } from './figure.js';

const swatches = new Map([[0x527c85, 'outfit'], [0xe4a354, 'accent'], [0xc68760, 'skin'], [0x493447, 'hair']]);
const prepared = new WeakSet();

export function personModel(person) {
  if (RESIDENT_DEF_BY_ID[person.id]?.name === person.name) return person.id;
  // Replacements who move into a former resident's house get their own face.
  const prop = person.appearance.prop;
  if (['bun', 'beanie', 'hardhat', 'curls'].includes(prop)) return 'neighbor_' + prop;
  if (['nurse_cross', 'apron'].includes(prop)) return 'neighbor_bun';
  if (prop === 'trucker_cap') return 'neighbor_hardhat';
  if (prop === 'book') return 'neighbor_curls';
  return 'neighbor';
}

// Blender stores soft contact shadows in alpha. Named residents can share
// the same baked paint. A neighbor gets a private recolor for this outing.
function finish(body, appearance, id) {
  if (prepared.has(body.geometry)) return;
  if (appearance) body.geometry = body.geometry.clone();
  const { color, position, skinIndex } = body.geometry.attributes;
  const fabric = new Float32BufferAttribute(new Float32Array(color.count * 2), 2);
  // Bend the smile down at the corners and lift the inside of each brow.
  // A shared relative shape keeps expressions independent of head rotation.
  const worry = new Float32BufferAttribute(new Float32Array(color.count * 3), 3);
  const c = new Color();
  for (let i = 0; i < color.count; i++) {
    c.fromBufferAttribute(color, i);
    if (appearance) {
      const slot = swatches.get(c.getHex());
      if (slot) c.set(appearance[slot]);
    }
    const joint = body.skeleton.bones[skinIndex.getX(i)].name;
    const x = Math.abs(position.getX(i)), y = position.getY(i);
    if (joint === 'Mouth') {
      const drop = Math.min(1, (x / .0055) ** 2);
      worry.setXYZ(i, 0, -.00162 * drop - .42 * (y - .141), .00033 * drop);
    } else if (joint === 'Brows') {
      worry.setXYZ(i, 0, .00148 - .19 * x, .00014);
    }
    const bare = ['rosa','mei','tessa'].includes(id) && y < (id === 'rosa' ? .109 : .104);
    const cloth = /^(Pelvis|Thigh|Knee)/.test(joint) || (!bare && /^(Shoulder|Elbow)/.test(joint)) ||
      (joint === 'Spine' && y < .126 && !(id === 'rosa' && y > .115 && x < .008)) ||
      (joint === 'Head' && y > .16 && (id === 'dale' || id === 'tessa'));
    const stubble = id === 'dale' && joint === 'Head' && y < .143;
    fabric.setXY(i, cloth ? .76 : stubble ? -.8 : 0, cloth ? .64 : joint === 'Head' ? .47 : .16);
    const ao = color.getW(i);
    color.setXYZW(i, c.r * ao, c.g * ao, c.b * ao, 1);
  }
  body.geometry.morphTargetsRelative = true;
  body.geometry.morphAttributes.position = [worry];
  body.geometry.setAttribute('fabricAndRim', fabric);
  color.needsUpdate = true;
  prepared.add(body.geometry);
}

// Arm swing, shoulder roll, head tilt, forward lean and preferred gesture hand.
const style = {
  dale:   [.31, .074, -.085, .09, -1],
  rosa:   [.26, .046, .083, .034, 1],
  tessa:  [.33, .058, .063, .06, -1],
  jaylen: [.39, .082, -.10, .11, 1],
  mei:    [.28, .036, .095, .025, -1],
  priya:  [.25, .047, -.06, .045, 1],
  neighbor: [.3, .055, .065, .055, -1],
};

export function newPerson(prototype, id, appearance) {
  const { root, body, joint } = instanceSkeleton(prototype);
  body.material = portrait;
  finish(body, appearance, id);
  body.updateMorphTargets();
  const bone = name => body.skeleton.getBoneByName(name);
  const pelvis = bone('Pelvis');
  const eyes = bone('Eyes'), brows = bone('Brows'), mouth = bone('Mouth'), iris = bone('Iris');
  const restingBrow = brows.position.y;
  const spine = joint('Spine'), head = joint('Head');
  const limbs = ['L', 'R'].map(side => ({
    hip: joint('Thigh' + side, 'ZXY'), knee: joint('Knee' + side), ankle: joint('Ankle' + side),
    shoulder: joint('Shoulder' + side), elbow: joint('Elbow' + side), hand: joint('Hand' + side),
  }));
  const length = strideLength(id);
  const [swing, roll, tilt, lean, hand] = style[id] ?? style.neighbor;
  const seed = Array.from(id).reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 997, 1) * .013;

  function pose(distance, amount = 1, clock = 0, attention = 0, gesture = 0, lead = 0, mood = 0) {
    const cycle = distance / length;
    const phase = cycle * Math.PI * 2;
    const beat = Math.cos(phase);
    const step = beat * amount;
    const sway = Math.sin(phase) * amount;
    const time = clock + seed;
    const breath = Math.sin(time * 1.85);
    const idle = 1 - amount;
    const leanSide = idle * Math.sin(.86 * time);
    // The hips settle at double support, then shift over the planted foot.
    const hipY = .079 - amount * (.001 + .006 * beat * beat);
    const hipX = .00155 * sway + .0011 * leanSide;
    pelvis.position.set(hipX, hipY, 0);
    const turn = .122 * step + attention * hand * .247 + .04 * leanSide;
    const bend = amount * lean + .013 * breath - .024 * mood;
    spine(bend, turn, -roll * sway + .035 * leanSide);
    const glance = (.095 * Math.sin(time * 1.41) + .053 * Math.sin(time * 2.68)) * (1 - attention);
    const nod = gesture * (.048 * Math.sin(clock * 6) + .026);
    head(-bend * .73 + nod - .055 * mood + .018 * breath,
      lead + glance - turn * .9, tilt * (attention + .3 * idle) + .032 * sway + .015 * breath);
    const blink = time % (3.84 + seed * .08);
    eyes.scale.y = clock > 0 && blink < .165 ? Math.max(.055, Math.abs(blink / .0825 - 1)) : 1;
    iris.position.x = .0018 * lead + .001 * (glance + .08 * Math.sin(time * 4.2));
    brows.position.y = restingBrow + .0009 * gesture + .00025 * breath - .00045 * mood;
    mouth.scale.y = 1 + gesture * (.62 * Math.sin(clock * 13) * Math.cos(clock * 3.3) + .14);
    // Keeping the lip width fixed prevents the corners from sinking into the cheeks.
    body.morphTargetInfluences[0] = mood < 0 ? .96 - .13 * gesture : mood > 0 ? -.15 : .05;
    for (let i = 0; i < 2; i++) {
      const limb = limbs[i];
      const s = i ? -1 : 1;
      const t = cycle + .5 * i - Math.floor(cycle + .5 * i);
      // The support ankle cancels the body's forward motion. In swing, use
      // a smooth arc with toe-off, toe clearance and a heel-first landing.
      const air = Math.max(0, t * 2 - 1);
      const lift = amount * Math.sin(air * Math.PI);
      const toe = lift * (.55 * Math.cos(air * Math.PI) + .14);
      const z = length * .25 * amount * (t < .5 ? 1 - 4 * t : -Math.cos(air * Math.PI));
      const dy = hipY - .008 - lift * (.009 + .003 * Math.cos(air * Math.PI));
      const vertical = Math.hypot(dy, hipX);
      const flex = Math.acos(Math.min(1, Math.hypot(vertical, z) / .072));
      const reach = -Math.atan2(z, vertical);
      const shift = -Math.atan2(hipX, dy);
      limb.hip(reach - flex, 0, shift);
      limb.knee(2 * flex);
      limb.ankle(toe - reach - flex, 0, -shift);

      // Opposite arm leads. The trailing wrist and elbow lag behind the shoulder.
      const g = s === hand ? gesture : .14 * gesture;
      limb.shoulder(.13 + swing * s * step - .39 * g + .024 * breath, -.2 * s * g, s * (.058 + .22 * g));
      limb.elbow(-.24 - amount * .095 + s * (.14 * step + .085 * sway) - 1.05 * g,
        -.37 * s * g, -s * (.066 + .12 * g));
      limb.hand(.055 * s * sway - .13 * g, -.13 * s, .21 * s * g);
    }
  }
  pose(0, 0);
  function dispose() {
    body.skeleton.dispose();
    if (appearance) body.geometry.dispose();
  }
  return { root, body, pose, dispose };
}

export function animatePerson(rig, walker, clock, focused, speechTime, dt, dyaw) {
  const moving = !focused && walker.state === 'walking';
  const gain = 1 - Math.exp(-dt * 14);
  rig.stride += (Number(moving) - rig.stride) * gain;
  rig.attention += (Number(focused) - rig.attention) * gain;
  const t = focused && speechTime < 3.8 ? Math.max(0, speechTime) : 0;
  const gesture = Math.sin(t * Math.PI / 3.8) * (.73 + .24 * Math.sin(t * 4));
  rig.gesture += (gesture - rig.gesture) * gain;
  const lead = Math.max(-.5, Math.min(.5, dyaw * (focused ? .6 : .28)));
  const mood = rig.status === 'struggling' ? -1 : rig.status === 'thriving' ? 1 : 0;
  rig.person.pose((walker.bobPhase || 0) / 20, rig.stride, clock, rig.attention, rig.gesture, lead, mood);
}
