// One town tile spans ten metres. The overview and fallback figures need
// this conversion. Blender exports already match this height in town units.
export const HUMAN_SCALE = 0.56;
export const HUMAN_HEIGHT = 0.31 * HUMAN_SCALE;
export const HUMAN_EYES = 0.268 * HUMAN_SCALE;

// Distance in tiles for two steps. A walker keeps the same leading leg
// when switching between the town, sidewalk and close-up figures.
export function strideLength(id) {
  switch (id) {
    case 'dale': return .124;
    case 'rosa': return .118;
    case 'tessa': return .116;
    case 'jaylen': return .128;
    case 'mei': return .111;
    case 'priya': return .121;
    default: return .12;
  }
}

export function walkPhase(walker) {
  return (walker.bobPhase || 0) / 20 / strideLength(walker.id) * 2 * Math.PI - Math.PI / 2;
}
