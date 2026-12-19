import { DepthTexture, Mesh, PlaneGeometry, ShaderMaterial, SRGBColorSpace, WebGLRenderTarget } from 'three';

import { finishScenery } from './contactLight.js';

// When only the people, water and traffic move, keep the rendered town on
// the GPU. Restore its depth as well so a truck can drive behind a shop.
// Moving the camera always renders the real geometry, even on slow devices.
export class SceneryCache {
  constructor(view) {
    this.view = view;
    this.layers = [view.terrain3d.townGroup, view.buildings3d.group];
    this.moving = [view.traffic3d.group, view.characters3d.group, view.effectsGroup, view.terrain3d.waterGroup];
    this.plane = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
      uniforms: { picture: { value: null }, depth: { value: null } },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `
        uniform sampler2D picture;
        uniform sampler2D depth;
        void main() {
          ivec2 pixel = ivec2(gl_FragCoord.xy);
          gl_FragDepth = texelFetch(depth, pixel, 0).r;
          gl_FragColor = texelFetch(picture, pixel, 0);
          #include <colorspace_fragment>
        }`,
    }));
    this.plane.renderOrder = -1000;
    this.plane.frustumCulled = false;
    this.plane.visible = false;
    view.scene.add(this.plane);
    view.canvas.addEventListener('webglcontextrestored', () => {
      this.motionFence = null;
      view.sunLight.shadow.needsUpdate = true;
      this.invalidate();
    });
  }

  invalidate() {
    this.captured = false;
  }

  // Keep a slow GPU from queueing outdated camera poses.
  // Poll without blocking input. Always submit the final full-detail frame.
  motionBusy(moving) {
    if (!this.motionFence) return false;
    const gl = this.view.glRenderer.getContext();
    if (moving && gl.clientWaitSync(this.motionFence, 0, 0) === gl.TIMEOUT_EXPIRED) {
      return true;
    }
    gl.deleteSync(this.motionFence);
    this.motionFence = null;
    return false;
  }

  render(dusk, moving) {
    const { glRenderer: gl, camera, canvas, scene } = this.view;
    const { width, height } = canvas;
    // Avoid allocating a large multisample target on high-resolution displays.
    if (moving || width * height > 4100000) {
      this.key = null;
      this.invalidate();
      gl.render(scene, camera);
      if (moving) {
        const context = gl.getContext();
        this.motionFence = context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0);
      }
      return;
    }
    // Ignore sub-pixel changes from the tail of smooth camera easing.
    const key = [width, height, Math.round(camera.fov * 1e5),
      ...camera.matrixWorld.elements.map(n => Math.round(n * 1e6))].join('/');
    // Capture a freshly built town immediately. For a moving camera, skip
    // the extra pass until the perspective holds steady for another frame.
    if (key !== this.key && this.captured) {
      this.key = key;
      this.lighting = null;
      gl.render(scene, camera);
      return;
    }
    this.key = key;
    const lighting = Math.round(dusk * 32);
    if (!this.captured || this.lighting !== lighting) {
      this.lighting = lighting;
      if (!this.target) {
        this.target = new WebGLRenderTarget(width, height, {
          depthTexture: new DepthTexture(width, height), samples: width * height <= 1600000 ? 4 : 0, colorSpace: SRGBColorSpace,
        });
        this.finish = finishScenery(this.plane.geometry, this.target);
        this.plane.material.uniforms.depth.value = this.target.depthTexture;
      } else {
        this.target.samples = width * height <= 1600000 ? 4 : 0;
        this.target.setSize(width, height);
      }
      for (const obj of this.moving) obj.visible = false;
      gl.setRenderTarget(this.target);
      gl.render(scene, camera);
      this.plane.material.uniforms.picture.value = this.finish(gl, camera, dusk, this.view.swoopT);
      gl.setRenderTarget(null);
      for (const obj of this.moving) obj.visible = true;
      this.captured = true;
    }
    for (const obj of this.layers) obj.visible = false;
    this.plane.visible = true;
    gl.render(scene, camera);
    this.plane.visible = false;
    for (const obj of this.layers) obj.visible = true;
  }
}
