import { Vector3 } from 'three';
import { bfsRoadPath } from '../sim/roads.js';
import { GRID_SIZE, isRoadTile } from '../sim/town.js';
import { sampleWalkSurfaceY } from './shared3d.js';

// Pick by road distance so a vehicle on the next block beats one just
// across a row of houses. Use the actual click point to break lane ties.
export function nearestTraffic(town, vehicles, x, z, maxDistance = Infinity, accept = null) {
  const u = Math.floor(x), v = Math.floor(z);
  if (!isRoadTile(u, v, town)) return null;
  let best = null, lowest = Infinity;
  for (const vehicle of vehicles || []) {
    if (vehicle.visible === false || !vehicle.origin || !vehicle.destination) continue;
    const d = Math.hypot(vehicle.u - x, vehicle.v - z);
    if (d > maxDistance || d >= lowest) continue;
    const a = Math.floor(vehicle.u), b = Math.floor(vehicle.v);
    const blocks = bfsRoadPath(town, u, v, a, b).length - 1;
    if (!blocks && (u !== a || v !== b)) continue;
    if (blocks > Math.ceil(maxDistance)) continue;
    const score = d + Math.max(0, blocks - Math.ceil(d)) + (a !== u && b !== v ? 0.35 : 0);
    if (score < lowest && (!accept || accept(vehicle))) {
      best = vehicle;
      lowest = score;
    }
  }
  return best;
}

// Traverse each grid boundary between the car and lens. Even a short
// diagonal across a corner can put a storefront in front of the car.
function clearRoad(town, u, v, dx, dz) {
  const x = u + dx, z = v + dz;
  if (x < 0.4 || x > GRID_SIZE - 0.4 || z < 0.4 || z > GRID_SIZE - 0.4) return false;
  const endX = Math.floor(x), endZ = Math.floor(z);
  let a = Math.floor(u), b = Math.floor(v);
  while (a !== endX || b !== endZ) {
    const tx = a === endX ? Infinity : (a + (dx > 0 ? 1 : 0) - u) / dx;
    const tz = b === endZ ? Infinity : (b + (dz > 0 ? 1 : 0) - v) / dz;
    if (tx < tz) a += Math.sign(dx);
    else b += Math.sign(dz);
    if (!isRoadTile(a, b, town)) return false;
  }
  return true;
}

// A lower lens brings out the coupe's silhouette. The taller shuttle needs
// more distance to leave room for the trip card below the back bumper.
const passengerViews = {
  // Keep the courier's visor and footfalls visible from the curb.
  deliveryBot: { distance: 0.375, portrait: 0.203, angle: Math.PI - 0.58, lens: 0.134, aim: 0.091, width: 0.116 },
  robotaxi: { distance: 0.72, portrait: 0.61, angle: 0.78, lens: 0.265, aim: 0.075, width: 0.51 },
  shuttle: { distance: 0.99, portrait: 0.72, angle: 0.64, lens: 0.405, aim: 0.118, width: 0.68 },
};
const truckView = { distance: 0.95, portrait: 0.68, angle: 0.47, lens: 0.44, aim: 0.16, width: 0 };
const carView = { distance: 0.81, portrait: 0.56, angle: 0.47, lens: 0.34, aim: 0.113, width: 0 };

// Follow from the centerline side of the lane.
export function tripVantage(car, town, aspect, previous, dt = 0) {
  const { u, v, du, dv } = car;
  const view = passengerViews[car.kind] ?? (car.height > 0.22 ? truckView : carView);
  const radius = Math.max(view.distance, Math.min(1.45, view.portrait / aspect));
  const desired = Math.atan2(-du, -dv) - view.angle;
  let angle = desired, current;
  if (previous) {
    const dx = previous.x - u, dz = previous.z - v;
    current = Math.atan2(dx, dz);
    const delta = desired - current;
    // A stationary car is already at the correct radius. Hold the picture
    // at stop signs and when the player pauses in the middle of a turn.
    const still = Math.abs(Math.hypot(dx, dz) - radius) < 1e-9;
    angle = still ? current : current + Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-dt * 4));
  }
  const clear = yaw => clearRoad(town, u, v, Math.sin(yaw) * radius, Math.cos(yaw) * radius);
  if (!clear(angle)) {
    // Find an open bearing, then slide up to the road edge. Showing the
    // coarse search steps directly makes the camera jump on tight turns.
    let safe = previous && clear(current) ? current : undefined;
    for (let i = 1; safe === undefined && i <= 90; i++) {
      const offset = i * Math.PI / 90;
      if (clear(angle + offset)) safe = angle + offset;
      else if (clear(angle - offset)) safe = angle - offset;
    }
    if (safe !== undefined) {
      for (let i = 0; i < 12; i++) {
        const mid = (safe + angle) / 2;
        if (clear(mid)) safe = mid;
        else angle = mid;
      }
      angle = safe;
    }
  }
  const x = u + Math.sin(angle) * radius, z = v + Math.cos(angle) * radius;
  const ground = sampleWalkSurfaceY(u, v, town);
  // Follow the road elevation without bobbing over every raised curb.
  // On narrow screens fit the full diagonal even midway through a turn.
  // Hold the same field of view along the route to avoid a zoom on each bend.
  const fitFov = Math.atan2(view.width * 0.5, radius * aspect) * 360 / Math.PI;
  return {
    pos: new Vector3(x, ground + view.lens, z),
    target: new Vector3(u, ground + view.aim, v),
    fov: Math.max(42, fitFov),
  };
}
