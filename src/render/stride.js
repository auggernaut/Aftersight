import { Euler, Quaternion } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

// The GLB is rigged in Blender. One skin keeps the plates rigid and all
// thirteen joints in one draw. The same pose drives the studio and game.
export function newStride(prototype) {
  const root = clone(prototype);
  const body = root.getObjectByProperty('isSkinnedMesh', true);
  const euler = new Euler();
  root.updateMatrixWorld(true);
  // Blender aligns each bone to the limb. Convert rotations in character
  // space to this bone's local basis without guessing its rest orientation.
  const joint = name => {
    const bone = body.skeleton.getBoneByName(name);
    const inverse = bone.getWorldQuaternion(new Quaternion()).invert();
    const basis = bone.quaternion.clone().multiply(inverse);
    const bind = inverse.invert();
    return (pitch, turn = 0, roll = 0) => {
      bone.quaternion.setFromEuler(euler.set(pitch, turn, roll)).premultiply(basis).multiply(bind);
    };
  };
  const pelvis = body.skeleton.getBoneByName('Pelvis');
  const spine = joint('Spine'), head = joint('Head');
  const legs = ['L', 'R'].map(side => ({
    hip: joint('Thigh' + side), knee: joint('Knee' + side), ankle: joint('Ankle' + side),
    shoulder: joint('Shoulder' + side), elbow: joint('Elbow' + side),
  }));

  // 64 cm per step. The support foot moves backward at exactly the speed
  // of the body. Solve the two 41 cm links to put the ankle at that point.
  function pose(distance, amount = 1, glance = 0) {
    const cycle = distance / .128;
    const phase = cycle * Math.PI * 2;
    const swing = Math.cos(phase) * amount;
    const hipY = .0915 - (.0042 + .0025 * Math.cos(2 * phase)) * amount;
    pelvis.position.y = hipY;
    spine(.035 + amount * .055, -.11 * swing, Math.sin(phase) * .024 * amount);
    head(-.04 - amount * .032, .14 * swing + glance);
    for (let i = 0; i < 2; i++) {
      const leg = legs[i];
      const side = i === 0 ? 1 : -1;
      const t = (cycle + i / 2) % 1;
      const air = Math.max(0, (t - .5) * 2);
      const lift = Math.sin(air * Math.PI) * amount;
      const z = .032 * amount * (t < .5 ? 1 - 4 * t : -Math.cos(air * Math.PI));
      const dy = hipY - .01 - .014 * lift;
      const bend = Math.acos(Math.min(1, Math.hypot(dy, z) / .082));
      const reach = -Math.atan2(z, dy);
      leg.hip(reach - bend);
      leg.knee(2 * bend);
      leg.ankle(-reach - bend + lift * .3 * Math.cos(air * Math.PI));
      leg.shoulder(.06 + side * swing * .33, 0, side * .075);
      leg.elbow(-.27 - .14 * amount + side * swing * .15);
    }
  }
  pose(0, 0);
  const feet = ['AnkleL', 'AnkleR'].map(name => body.skeleton.getBoneByName(name));
  return { root, body, pose, feet };
}
