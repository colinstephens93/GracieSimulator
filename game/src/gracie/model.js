// Loads the Blender model and dresses it with the game's materials.
import * as THREE from 'three';
import { unpack } from '../unpack.js';
import {
  LIGHT_GLSL, SHADOW_GLSL, SKIN_GLSL, makeFurMaterial, makeFurNoise, makeLockMaterial, makeLockTexture, setShells, sharedUniforms, shellGeometry,
} from './fur.js';
import { CoatSkin } from './skin.js';

const litUniforms = (shared, extra = {}) =>
  Object.assign(THREE.UniformsUtils.merge([THREE.UniformsLib.lights]), shared, extra);

const BASIC_VERT = /* glsl */ `
  ${SKIN_GLSL}
  ${SHADOW_GLSL}
  attribute vec4 color;
  varying vec3 vWN, vWP;
  varying vec4 vCol;
  varying vec2 vUv2;
  varying float vSh;
  void main() {
    mat4 M = skinMat();
    vec3 wp = (M * vec4(position, 1.0)).xyz;
    vWN = normalize(mat3(M) * normal);
    vWP = wp;
    vCol = color;
    #ifdef HAS_UV
      vUv2 = uv;
    #else
      vUv2 = vec2(0.0);
    #endif
    vSh = softShadow(wp + vWN * 0.012, 0.003);
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  }`;

// wet, leathery nose and tongue
function glossMaterial(shared, { gloss = 40, spec = 0.5, wrap = 0.25, bumps = 0, sss = 0 }) {
  return new THREE.ShaderMaterial({
    uniforms: litUniforms(shared, {
      uGloss: { value: gloss }, uSpec: { value: spec }, uWrap: { value: wrap },
      uBumps: { value: bumps }, uSss: { value: sss },
    }),
    lights: true,
    vertexShader: BASIC_VERT,
    fragmentShader: /* glsl */ `
      uniform float uGloss, uSpec, uWrap, uBumps, uSss;
      ${LIGHT_GLSL}
      varying vec3 vWN, vWP;
      varying vec4 vCol;
      varying float vSh;
      void main() {
        vec3 n = normalize(vWN), v = normalize(cameraPosition - vWP);
        vec3 r = reflect(-v, n);
        float d = clamp((dot(n, uSunDir) + uWrap) / (1.0 + uWrap), 0.0, 1.0) * vSh;
        float f = 0.04 + 0.96 * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0);
        vec3 h = normalize(uSunDir + v);
        float s = pow(max(dot(n, h), 0.0), uGloss) * uSpec * vSh;
        float sky = smoothstep(-0.1, 0.9, r.y);
        vec3 c = vCol.rgb * (uSunCol * d + ambientAt(n));
        c += vCol.rgb * uSss * uSunCol * (0.4 + 0.6 * vSh);
        c += uSkyCol * sky * (f * 0.8 + 0.035) * uSpec + uSunCol * s;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// deep brown eyes with a catch-light that never quite leaves
function eyeMaterial(shared) {
  return new THREE.ShaderMaterial({
    defines: { HAS_UV: 1 },
    uniforms: litUniforms(shared, { uPupil: { value: 0.30 } }),
    lights: true,
    vertexShader: BASIC_VERT,
    fragmentShader: /* glsl */ `
      uniform float uPupil;
      ${LIGHT_GLSL}
      varying vec3 vWN, vWP;
      varying vec2 vUv2;
      varying float vSh;
      void main() {
        vec3 n = normalize(vWN), v = normalize(cameraPosition - vWP);
        float r = vUv2.x, a = vUv2.y * 6.2831;
        float fib = 0.5 + 0.5 * sin(a * 23.0 + sin(a * 7.0) * 2.0) * sin(a * 41.0);
        vec3 iris = mix(vec3(0.060, 0.026, 0.012), vec3(0.190, 0.082, 0.032), smoothstep(uPupil, 0.60, r) * (0.55 + 0.45 * fib));
        iris *= 1.0 - 0.75 * smoothstep(0.50, 0.66, r);
        vec3 c = mix(vec3(0.006, 0.004, 0.004), iris, smoothstep(uPupil - 0.03, uPupil + 0.05, r));
        c = mix(c, vec3(0.36, 0.30, 0.27), smoothstep(0.66, 0.78, r));
        float d = clamp((dot(n, uSunDir) + 0.5) / 1.5, 0.0, 1.0);
        c *= uSunCol * d * (0.35 + 0.65 * vSh) * 0.75 + ambientAt(n) * 0.85;
        // cornea: sky above, a warm window of sun, and a small second glint
        vec3 R = reflect(-v, n);
        float f = 0.035 + 0.75 * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 4.0);
        c += uSkyCol * smoothstep(0.05, 0.95, R.y) * f * 1.5;
        vec3 nv = normalize((viewMatrix * vec4(n, 0.0)).xyz);
        float g1 = smoothstep(0.955, 0.975, dot(nv, normalize(vec3(0.34, 0.46, 0.82))));
        float g2 = smoothstep(0.982, 0.992, dot(nv, normalize(vec3(-0.30, -0.22, 0.90))));
        c += vec3(1.0, 0.98, 0.94) * (g1 * 1.10 + g2 * 0.10);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function loadGracie(bytes, { shells = 20 } = {}) {
  const { meshes: found, skeleton, root } = unpack(bytes);
  const bindMatrix = new THREE.Matrix4();
  const group = new THREE.Group();
  group.name = 'Gracie';
  group.add(root);

  const shared = sharedUniforms();
  const noise = makeFurNoise();
  const furMat = makeFurMaterial(noise, shared);
  const parts = {};
  const add = (name, geo, mat, cast) => {
    const m = new THREE.SkinnedMesh(geo, mat);
    m.name = name;
    m.frustumCulled = false;
    m.castShadow = !!cast;
    m.receiveShadow = true;
    group.add(m);
    m.bind(skeleton, bindMatrix);
    parts[name] = m;
    return m;
  };

  // the coat: posed once a frame in JS (see skin.js), then drawn in layers
  const coat = found.GracieFur.geometry;
  const skin = new CoatSkin(coat, skeleton.bones.map((b) => b.name));
  const fur = new THREE.Mesh(shellGeometry(coat, skin, 40), furMat);
  fur.name = 'fur';
  fur.frustumCulled = false;
  setShells(fur.geometry, shells);
  parts.fur = fur;

  // an invisible body, plumped to the coat's volume, casts her shadow
  const cg = new THREE.BufferGeometry();
  cg.index = coat.index;
  cg.setAttribute('position', skin.pos);
  cg.setAttribute('aRot', skin.rot);
  cg.setAttribute('normal', coat.attributes.normal);
  cg.setAttribute('_fur', coat.attributes._fur);
  const caster = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  caster.name = 'caster';
  caster.frustumCulled = false;
  caster.castShadow = true;
  caster.customDepthMaterial = new THREE.ShaderMaterial({
    vertexShader: `attribute vec4 aRot; attribute vec3 _fur;
      void main() {
        vec4 q = normalize(aRot);
        vec3 n = normal + 2.0 * cross(q.xyz, cross(q.xyz, normal) + q.w * normal);
        gl_Position = projectionMatrix * viewMatrix * vec4(position + n * _fur.x * 0.55, 1.0);
      }`,
    fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
  });
  parts.caster = caster;
  const world = new THREE.Group(); // these two are already in world space
  world.add(fur, caster);

  if (found.GracieLocks) add('locks', found.GracieLocks.geometry, makeLockMaterial(shared, makeLockTexture()));
  add('eyes', found.GracieEyes.geometry, eyeMaterial(shared));
  add('nose', found.GracieNose.geometry, glossMaterial(shared, { gloss: 34, spec: 0.55 }));
  add('tongue', found.GracieTongue.geometry, glossMaterial(shared, { gloss: 48, spec: 0.35, wrap: 0.5, sss: 0.10 }));

  return { group, world, skin, skeleton, shared, furMat, parts, setShells: (n) => setShells(parts.fur.geometry, n) };
}
