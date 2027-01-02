import { BufferGeometry, Mesh } from 'three';
import { GRID_SIZE } from '../sim/town.js';

// Camera clearance rays travel at most 0.48 tiles horizontally. Index the
// merged scenery by block with that much overlap. Each CPU-only mesh shares
// the original vertex positions and tests only triangles near the lens.
const BLOCK = 2;
const PAD = 0.5;
const SIDE = Math.ceil(GRID_SIZE / BLOCK);
const cell = n => Math.max(0, Math.min(SIDE - 1, Math.floor(n / BLOCK)));

export class SurfaceIndex {
  constructor(meshes) {
    this.blocks = Array.from({ length: SIDE * SIDE }, () => []);
    for (const mesh of meshes) {
      if (!mesh) continue;
      // MeshBuilder emits unindexed triangles in world space.
      const position = mesh.geometry.getAttribute('position');
      const indices = this.blocks.map(() => []);
      for (let i = 0; i < position.count; i += 3) {
        const ax = position.getX(i), bx = position.getX(i + 1), cx = position.getX(i + 2);
        const az = position.getZ(i), bz = position.getZ(i + 1), cz = position.getZ(i + 2);
        const minX = cell(Math.min(ax, bx, cx) - PAD);
        const maxX = cell(Math.max(ax, bx, cx) + PAD);
        const minZ = cell(Math.min(az, bz, cz) - PAD);
        const maxZ = cell(Math.max(az, bz, cz) + PAD);
        for (let z = minZ; z <= maxZ; z++) {
          for (let x = minX; x <= maxX; x++) indices[z * SIDE + x].push(i, i + 1, i + 2);
        }
      }
      indices.forEach((list, i) => {
        if (!list.length) return;
        const geom = new BufferGeometry();
        geom.setAttribute('position', position);
        geom.setIndex(list);
        geom.boundingSphere = mesh.geometry.boundingSphere;
        this.blocks[i].push(new Mesh(geom, mesh.material));
      });
    }
  }

  near(x, z) {
    return this.blocks[cell(z) * SIDE + cell(x)];
  }
}
