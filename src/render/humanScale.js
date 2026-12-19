// One town tile spans ten metres. Both figure styles were sculpted around
// a 0.31-tile silhouette, with the eyes 0.268 tiles above the soles.
export const HUMAN_SCALE = 0.56;
export const HUMAN_HEIGHT = 0.31 * HUMAN_SCALE;
export const HUMAN_EYES = 0.268 * HUMAN_SCALE;

// The simulation accumulates phase by distance travelled. Shorter strides
// need more steps over the same path, at every level of detail.
export function walkPhase(walker) {
  return (walker.bobPhase || 0) / HUMAN_SCALE;
}
