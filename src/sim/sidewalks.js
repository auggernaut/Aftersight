// Walk on the pavement around each block. The only edges across a traffic
// lane are painted crosswalks at junctions. Both people and couriers use it.
import { GRID_SIZE, isRoadTile } from './town.js';

const networks = new WeakMap();
const CURB = 0.095;

function point(u, v) {
  return { u, v, links: [] };
}

function connect(a, b, crossing = false, opensAt) {
  // Prefer staying on the same side of the street if the walk is comparable.
  const cost = Math.hypot(a.u - b.u, a.v - b.v) + (crossing ? 0.7 : 0);
  a.links.push({ to: b, cost, crossing, opensAt });
  b.links.push({ to: a, cost, crossing, opensAt });
}

export function refreshSidewalks(town, roads) {
  // Paving is permanent. A new game or a loaded save gets a new town.
  if (networks.get(town)?.size === roads.length) return;
  const blocks = new Map();
  const stops = [];
  for (const { u, v } of roads) {
    const bridge = town.get(u, v).kind === 'bridge';
    const inset = bridge ? 0.17 : CURB; // Inside the guardrail
    const nw = point(u + CURB, v + inset);
    const ne = point(u + 1 - CURB, v + inset);
    const sw = point(u + CURB, v + 1 - inset);
    const se = point(u + 1 - CURB, v + 1 - inset);
    const key = v * GRID_SIZE + u;
    blocks.set(key, { nw, ne, sw, se });
    const west = u > 0 && blocks.get(key - 1);
    const north = blocks.get(key - GRID_SIZE);
    if (west) {
      connect(west.ne, nw);
      connect(west.se, sw);
    }
    if (north) {
      connect(north.sw, nw);
      connect(north.se, ne);
    }

    const east = isRoadTile(u + 1, v, town);
    const south = isRoadTile(u, v + 1, town);
    const junction = (west || east) && (north || south);
    function side(a, b, hasRoad, leavesMap, neighbor) {
      if (hasRoad) {
        if (junction) connect(a, b, true);
      } else if (neighbor?.plannedRoadRing > 0) {
        // The next expansion will pave this approach. Keep the walk in
        // one segment and never choose its midpoint as a place to stop.
        connect(a, b, false, neighbor.plannedRoadRing);
      } else if (!leavesMap) {
        const stop = point((a.u + b.u) / 2, (a.v + b.v) / 2);
        connect(a, stop);
        connect(stop, b);
        if (!bridge) stops.push(stop);
      }
    }
    side(nw, ne, north, v === 0 && south, town.get(u, v - 1));
    side(sw, se, south, v === GRID_SIZE - 1 && north, town.get(u, v + 1));
    side(nw, sw, west, u === 0 && east, town.get(u - 1, v));
    side(ne, se, east, u === GRID_SIZE - 1 && west, town.get(u + 1, v));
  }
  networks.set(town, { size: roads.length, stops });
}

// Find a place to wait directly in front of the lot. A junction or bridge
// may not have a safe curb of its own, in which case use the next frontage.
function frontage(stops, road, lot = road) {
  if (lot.u == null || lot.v == null) lot = road;
  let nearest;
  let distance = Infinity;
  for (const stop of stops) {
    const d = Math.hypot(stop.u - lot.u - 0.5, stop.v - lot.v - 0.5)
      + 0.35 * Math.hypot(stop.u - road.u - 0.5, stop.v - road.v - 0.5);
    if (d < distance) {
      nearest = stop;
      distance = d;
    }
  }
  return nearest;
}

// A* runs only at departure. Return plain snapshots, keeping the linked
// graph out of the agents and test snapshots. crossing belongs to the
// incoming segment, so the previous point is the safe place to yield.
export function sidewalkPath(town, startRoad, endRoad, startLot, endLot) {
  const { stops } = networks.get(town);
  const start = frontage(stops, startRoad, startLot);
  const end = frontage(stops, endRoad, endLot);
  if (!start || !end) return [];
  const open = new Set([start]);
  const best = new Map([[start, { cost: 0, score: 0 }]]);
  while (open.size) {
    let cur;
    for (const p of open) {
      if (!cur || best.get(p).score < best.get(cur).score) cur = p;
    }
    if (cur === end) {
      const path = [];
      while (cur) {
        const { from, crossing = false, opensAt } = best.get(cur);
        path.push({ u: cur.u, v: cur.v, crossing, opensAt });
        cur = from;
      }
      return path.reverse();
    }
    open.delete(cur);
    for (const edge of cur.links) {
      const p = edge.to;
      const cost = best.get(cur).cost + edge.cost;
      if (best.has(p) && best.get(p).cost <= cost) continue;
      const score = cost + Math.hypot(p.u - end.u, p.v - end.v);
      best.set(p, { cost, score, from: cur, crossing: edge.crossing, opensAt: edge.opensAt });
      open.add(p);
    }
  }
  return [];
}

// Measure traffic against the entire crosswalk rather than just a moving
// walker. Both sides must use the same clearance, including during turns.
export function crosswalkGap(w, car) {
  const a = w.path[w.pathIndex - 1];
  const b = w.path[w.pathIndex];
  const horizontal = Math.abs(b.u - a.u) > 0.5;
  const midU = (a.u + b.u) * 0.5;
  const midV = (a.v + b.v) * 0.5;
  // A truck can be parallel to the stripes now but sweep across them
  // on a tight turn. Include the remaining distance along the curve.
  const turn = car.track?.[car.pathIndex]?.turn;
  if (turn && Math.abs(turn.u - midU) < 0.05 && Math.abs(turn.v - midV) < 0.05) {
    return turn.exit - car.distance - car.halfLength;
  }
  const du = midU - car.u;
  const dv = midV - car.v;
  const along = horizontal ? dv : du;
  const across = horizontal ? du : dv;
  const approach = horizontal ? car.dv : car.du;
  if (Math.abs(across) > 0.35 || Math.abs(approach) < 0.15 || along * approach <= 0) return Infinity;
  return Math.abs(along) - car.halfLength;
}

function canCross(world, w) {
  const a = w.path[w.pathIndex - 1];
  const b = w.path[w.pathIndex];
  const horizontal = Math.abs(b.u - a.u) > 0.5;
  for (const car of world.vehicles) {
    // Let the rear of a passing vehicle clear the crossing before entering.
    const du = Math.abs((a.u + b.u) * 0.5 - car.u);
    const dv = Math.abs((a.v + b.v) * 0.5 - car.v);
    if ((horizontal ? du : dv) > 0.35) continue;
    // A vehicle parallel to the zebra stripes occupies its width, not
    // its entire length. Nearby queues must not block a clear crossing.
    const halfSpan = Math.abs(horizontal ? car.dv : car.du) * car.halfLength
      + Math.abs(horizontal ? car.du : car.dv) * 0.09;
    if ((horizontal ? dv : du) < halfSpan + 0.05) return false;
    if (crosswalkGap(w, car) < 0.07 + car.velocity * 0.28) return false;
  }
  return true;
}

// Leave room behind the person ahead on a shared stretch of sidewalk.
// Look only forward, so people passing in opposite directions never lock up.
function followDistance(world, w, du, dv) {
  let limit = Infinity;
  for (const group of [world.residentWalkers, world.walkers, world.deliveryBots]) {
    if (!group) continue;
    for (const other of group) {
      if (other === w || other.talking) continue;
      const x = other.u - w.u;
      const y = other.v - w.v;
      if (Math.abs(x) > 0.33 || Math.abs(y) > 0.33) continue;
      const ahead = x * du + y * dv;
      if (ahead <= 0 || Math.abs(x * dv - y * du) > 0.08) continue;
      if (other.state !== 'paused' && other.state !== 'waiting' && du * other.du + dv * other.dv < 0.7) continue;
      limit = Math.min(limit, ahead - 0.18);
    }
  }
  return limit;
}

export function stepSidewalk(world, w, dt) {
  if (w.talking) return false;
  let budget = dt * w.speed;
  while (w.pathIndex < w.path.length) {
    const target = w.path[w.pathIndex];
    if (target.opensAt <= world.roadStage && !target.crossing) {
      target.crossing = true;
      const curb = w.path[w.pathIndex - 1];
      w.crossing = w.u !== curb.u || w.v !== curb.v;
    }
    const dx = target.u - w.u;
    const dy = target.v - w.v;
    const dist = Math.hypot(dx, dy);
    if (dist > 0) {
      w.du = dx / dist;
      w.dv = dy / dist;
      if (!w.crossing) {
        const gap = followDistance(world, w, w.du, w.dv);
        if (gap < 0.001) {
          w.state = 'queued';
          return false;
        }
        budget = Math.min(budget, gap);
        if (target.crossing && !canCross(world, w)) {
          w.state = 'waiting';
          return false;
        }
      }
      w.state = 'walking';
      w.crossing = target.crossing;
      // Walk a little faster through the crossing, never stop on it.
      const pace = w.crossing ? 1.24 : 1;
      const step = Math.min(dist, budget * pace);
      w.bobPhase = (w.bobPhase || 0) + step * 20;
      if (dist > step) {
        w.u += w.du * step;
        w.v += w.dv * step;
        return false;
      }
      budget -= step / pace;
    }
    w.u = target.u;
    w.v = target.v;
    w.pathIndex++;
    w.crossing = false;
  }
  w.state = 'paused';
  return true;
}
