import { Euler, Quaternion } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

export function instanceSkeleton(prototype) {
  const root = clone(prototype);
  const body = root.getObjectByProperty('isSkinnedMesh', true);
  const euler = new Euler();
  root.updateMatrixWorld(true);
  // Blender aligns each bone to the limb. Convert rotations in character
  // space to this bone's local basis without guessing its rest orientation.
  const joint = (name, order = 'XYZ') => {
    const bone = body.skeleton.getBoneByName(name);
    const inverse = bone.getWorldQuaternion(new Quaternion()).invert();
    const basis = bone.quaternion.clone().multiply(inverse);
    const bind = inverse.invert();
    return (pitch, turn = 0, roll = 0) => {
      bone.quaternion.setFromEuler(euler.set(pitch, turn, roll, order)).premultiply(basis).multiply(bind);
    };
  };
  return { root, body, joint };
}
