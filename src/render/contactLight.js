import { Mesh, ShaderMaterial, SRGBColorSpace, WebGLRenderTarget } from 'three';

// Shade the static part of a view once. Use the depth on opposite sides of
// each pixel to darken creases, leaving sloped roofs and distant faces alone.
// Only lamp-bright pixels spill light onto neighboring walls and pavement.
export function finishScenery(geometry, target) {
  const buffer = new WebGLRenderTarget(target.width, target.height, {
    depthBuffer: false, colorSpace: SRGBColorSpace,
  });
  const material = new ShaderMaterial({
    uniforms: {
      picture: { value: target.texture }, depth: { value: target.depthTexture },
      near: { value: 0.05 }, far: { value: 1024 }, scale: { value: 1 },
      street: { value: 0 }, dusk: { value: 0 },
    },
    depthTest: false,
    depthWrite: false,
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `
      uniform sampler2D picture, depth;
      uniform float near, far, scale, street, dusk;
      float distanceAt(vec2 uv) {
        float d = texture2D(depth,uv).r;
        return near*far/(far - (far-near)*d);
      }
      float horizon(float dz, float r) {
        return clamp(dz/r, -1., 1.) * (1. - smoothstep(0.20,0.62,abs(dz)));
      }
      void main() {
        vec2 pixel = 1. / vec2(textureSize(picture, 0));
        vec2 uv = gl_FragCoord.xy * pixel;
        vec4 base = texture2D(picture,uv);
        float z = distanceAt(uv);
        if (base.a < 0.01 || z >= far-0.5) {
          gl_FragColor = base;
        } else {
          float shade = 0.;
          vec3 spill = vec3(0.);
          float stepSize = max(0.00001,z*scale);
          float radius = clamp(0.19/stepSize,3.,14.);
          vec2 axis = vec2(0.6,0.8);
          for (int i=0; i<6; i++) {
            float span = 1. + radius * float(i+1) / 6.;
            vec2 offset = axis * pixel * span;
            float a = horizon(z-distanceAt(uv+offset),span*stepSize);
            float b = horizon(z-distanceAt(uv-offset),span*stepSize);
            shade += max(0.,a+b-0.09);
            if (dusk > 0.02) {
              vec3 c = texture2D(picture,uv+axis*pixel*1.15).rgb;
              spill += c*smoothstep(0.66,0.97,c.r);
            }
            axis = mat2(-0.7374,0.6755,-0.6755,-0.7374) * axis;
          }
          float ao = clamp(shade * 0.114, 0., 0.55);
          vec3 color = base.rgb * (1. - ao * vec3(1.,0.96,0.84));
          color += spill * (0.034*dusk);
          float luma = dot(color,vec3(0.2126,0.7152,0.0722));
          color = mix(vec3(luma),color,1.09);
          // Warm highlights against cool shadows, with a gentle falloff at the edges.
          color = color * (1.05+0.07*street) + vec3(0.002,0.003,0.008)*base.a;
          vec2 center = uv-0.5;
          color *= 1.0 - dot(center,center)*0.36;
          gl_FragColor = vec4(max(color,vec3(0.)),base.a);
        }
        #include <colorspace_fragment>
      }`,
  });
  const screen = new Mesh(geometry, material);
  screen.frustumCulled = false;
  return function finish(gl, camera, dusk, street) {
    const { uniforms } = material;
    uniforms.near.value = camera.near;
    uniforms.far.value = camera.far;
    uniforms.scale.value = 2 * Math.tan(camera.fov * Math.PI / 360) / target.height;
    uniforms.dusk.value = dusk;
    uniforms.street.value = street;
    buffer.setSize(target.width, target.height);
    gl.setRenderTarget(buffer);
    gl.render(screen, camera);
    return buffer.texture;
  };
}
