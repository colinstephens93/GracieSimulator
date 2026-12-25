// Gracie's coat.
//
// Short fur is drawn as "shells": the same body drawn many times, each copy pushed a
// little further out along the hair, with holes punched where there is no hair.  A small
// 3D noise texture is sampled at the REST position of each point, so the coat never
// swims, has no seams, and bends with the skeleton.
import * as THREE from 'three';

// ---------------------------------------------------------------- noise volumes
// strands: R distance to nearest hair   G that hair's random number   B, A soft noise
// curls:   RGB direction to the centre of the nearest ringlet         A its random number
export function makeFurNoise(size = 64) {
  const S = size;
  let seed = 1337;
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const cells = (C, jitter) => {
    const f = new Float32Array(C * C * C * 4);
    for (let i = 0; i < f.length; i += 4) {
      for (let k = 0; k < 3; k++) f[i + k] = 0.5 + (rnd() - 0.5) * jitter;
      f[i + 3] = rnd();
    }
    return { C, f };
  };
  // nearest point, wrapping at the edges so the volume tiles
  const o = [0, 0, 0, 0, 0];
  const nearest = ({ C, f }, x, y, z) => {
    const px = (x / S) * C, py = (y / S) * C, pz = (z / S) * C;
    const ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz);
    let best = 9;
    for (let dz = -1; dz <= 1; dz++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const cx = ix + dx, cy = iy + dy, cz = iz + dz;
          const k = (((cz + C) % C) * C * C + ((cy + C) % C) * C + ((cx + C) % C)) * 4;
          const ex = cx + f[k] - px, ey = cy + f[k + 1] - py, ez = cz + f[k + 2] - pz;
          const d = ex * ex + ey * ey + ez * ez;
          if (d < best) { best = d; o[1] = ex; o[2] = ey; o[3] = ez; o[4] = f[k + 3]; }
        }
    o[0] = Math.sqrt(best);
  };
  const lattice = (C) => {
    const f = new Float32Array(C * C * C);
    for (let i = 0; i < f.length; i++) f[i] = rnd();
    const s = (t) => t * t * (3 - 2 * t);
    return (x, y, z) => {
      const px = (x / S) * C, py = (y / S) * C, pz = (z / S) * C;
      const ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz);
      const u = s(px - ix), v = s(py - iy), w = s(pz - iz);
      let r = 0;
      for (let c = 0; c < 8; c++) {
        const a = c & 1, b = (c >> 1) & 1, d = c >> 2;
        r += f[((iz + d) % C) * C * C + ((iy + b) % C) * C + ((ix + a) % C)]
          * (a ? u : 1 - u) * (b ? v : 1 - v) * (d ? w : 1 - w);
      }
      return r;
    };
  };
  const hairs = cells(16, 0.9), ringlets = cells(5, 0.8);
  const n1 = lattice(4), n2 = lattice(8), n3 = lattice(5);
  const A = new Uint8Array(S * S * S * 4), B = new Uint8Array(S * S * S * 4);
  let i = 0;
  for (let z = 0; z < S; z++)
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++, i += 4) {
        nearest(hairs, x, y, z);
        A[i] = Math.min(255, o[0] * 255);
        A[i + 1] = o[4] * 255;
        A[i + 2] = (n1(x, y, z) * 0.68 + n2(x, y, z) * 0.32) * 255;
        A[i + 3] = n3(x, y, z) * 255;
        nearest(ringlets, x, y, z);
        for (let k = 0; k < 3; k++) B[i + k] = Math.max(0, Math.min(255, (o[k + 1] * 0.5 + 0.5) * 255));
        B[i + 3] = o[4] * 255;
      }
  const tex = (data) => {
    const t = new THREE.Data3DTexture(data, S, S, S);
    t.format = THREE.RGBAFormat;
    t.type = THREE.UnsignedByteType;
    t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapNearestFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.unpackAlignment = 1;
    t.needsUpdate = true;
    return t;
  };
  return { strands: tex(A), curls: tex(B) };
}

// ---------------------------------------------------------------- strand texture for long locks
// Eight painted locks.  G = how much hair is there, R = how bright that hair is.
export function makeLockTexture(w = 1024, h = 512) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d');
  x.fillStyle = '#000';
  x.fillRect(0, 0, w, h);
  let seed = 99;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const cols = 8, cw = w / cols;
  for (let k = 0; k < cols; k++) {
    x.save();
    x.beginPath();
    x.rect(k * cw + 2, 0, cw - 4, h);
    x.clip();
    const ox = (k + 0.5) * cw;
    const waveA = 3 + rnd() * 6, waveF = 0.9 + rnd() * 1.3, ph = rnd() * 6.28;
    // the lock splits into a few wisps, each ending in its own point
    const wisps = Array.from({ length: 3 + Math.floor(rnd() * 3) }, () => ({
      x: (rnd() - 0.5) * cw * 0.62, len: 0.74 + rnd() * 0.25,
    }));
    const strands = 46;
    for (let s = 0; s < strands; s++) {
      const u = (s / (strands - 1) - 0.5) * 2;                 // -1 .. 1 across the lock
      const stray = rnd() < 0.16;
      const start = u * cw * 0.40 + (rnd() - 0.5) * 8;
      let w0 = wisps[0];
      for (const q of wisps) if (Math.abs(q.x - start * 0.8) < Math.abs(w0.x - start * 0.8)) w0 = q;
      const end = stray ? start * 1.05 + (rnd() - 0.5) * cw * 0.3 : w0.x + (rnd() - 0.5) * cw * 0.07;
      const len = h * (stray ? 0.55 + rnd() * 0.43 : Math.min(0.99, w0.len - rnd() * 0.13));
      const lum = Math.floor(70 + Math.pow(rnd(), 0.8) * 185);
      const p2 = ph + (rnd() - 0.5) * 1.1, a2 = waveA * (0.6 + rnd() * 0.8);
      x.strokeStyle = `rgb(${lum},255,${Math.floor(rnd() * 255)})`;
      x.lineCap = 'round';
      const W = stray ? 1.5 : 2.2 + rnd() * 2.2;
      let px = 0, py = 0;
      for (let i = 0; i <= 26; i++) {
        const t = i / 26, e = t * t * (3 - 2 * t);
        const nx = ox + start + (end - start) * e + Math.sin(t * waveF * 6.28 + p2) * a2 * Math.min(1, t * 3);
        const ny = t * len;
        if (i) {
          x.lineWidth = Math.max(0.7, W * (1 - 0.80 * t));
          x.beginPath();
          x.moveTo(px, py);
          x.lineTo(nx, ny + 0.5);
          x.stroke();
        }
        px = nx;
        py = ny;
      }
    }
    x.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  t.anisotropy = 4;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  return t;
}

// ---------------------------------------------------------------- shared shader code
export const SKIN_GLSL = /* glsl */ `
  #include <skinning_pars_vertex>
  mat4 skinMat() {
    #ifdef USE_SKINNING
      mat4 m = getBoneMatrix(skinIndex.x) * skinWeight.x;
      if (skinWeight.y > 0.0) m += getBoneMatrix(skinIndex.y) * skinWeight.y;
      if (skinWeight.z > 0.0) m += getBoneMatrix(skinIndex.z) * skinWeight.z;
      return modelMatrix * bindMatrixInverse * m * bindMatrix;
    #else
      return modelMatrix;
    #endif
  }
`;

// Hair is shaded from its root points, so a soft per-vertex shadow lookup is plenty.
export const SHADOW_GLSL = /* glsl */ `
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    uniform mat4 directionalShadowMatrix[NUM_DIR_LIGHT_SHADOWS];
    #if defined(SHADOWMAP_TYPE_PCF)
      uniform highp sampler2DShadow directionalShadowMap[NUM_DIR_LIGHT_SHADOWS];
      float shTap(vec3 c) { return texture(directionalShadowMap[0], c); }
    #else
      uniform highp sampler2D directionalShadowMap[NUM_DIR_LIGHT_SHADOWS];
      float shTap(vec3 c) { return step(c.z, texture(directionalShadowMap[0], c.xy).r); }
    #endif
    float softShadow(vec3 wp, float spread) {
      vec4 q = directionalShadowMatrix[0] * vec4(wp, 1.0);
      vec3 c = q.xyz / q.w;
      if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
      return 0.5 * (shTap(c + vec3(spread, spread * 0.5, 0.0)) + shTap(c - vec3(spread, spread * 0.5, 0.0)));
    }
  #else
    float softShadow(vec3 wp, float spread) { return 1.0; }
  #endif
`;

export const LIGHT_GLSL = /* glsl */ `
  uniform vec3 uSunDir, uSunCol, uSkyCol, uGroundCol;
  vec3 ambientAt(vec3 n) { return mix(uGroundCol, uSkyCol, smoothstep(-1.0, 1.0, n.y)); }
`;

export function sharedUniforms() {
  return {
    uSunDir: { value: new THREE.Vector3(0.45, 0.75, 0.48).normalize() },
    uSunCol: { value: new THREE.Color(1.0, 0.95, 0.89).multiplyScalar(1.10) },
    uSkyCol: { value: new THREE.Color(0.88, 0.86, 0.90).multiplyScalar(0.46) },
    uGroundCol: { value: new THREE.Color(0.62, 0.54, 0.44).multiplyScalar(0.40) },
    uTime: { value: 0 },
    uWind: { value: new THREE.Vector3() },
    uHand: { value: new THREE.Vector4(0, -10, 0, 0.09) },
    uHandDir: { value: new THREE.Vector3() },
    uHandOn: { value: 0 },
    uBreath: { value: 0 },
  };
}

// ---------------------------------------------------------------- shells
export function makeFurMaterial(noise, shared) {
  const u = THREE.UniformsUtils.merge([THREE.UniformsLib.lights]);
  Object.assign(u, shared, {
    uStrands: { value: noise.strands },
    uCurls: { value: noise.curls },
    uStrand: { value: 0.0270 }, // metres covered by one tile of hairs
    uClump: { value: 0.0920 },  // metres covered by one tile of ringlets (5 across)
    uLen: { value: 1 },
  });
  return new THREE.ShaderMaterial({
    name: 'GracieFur',
    uniforms: u,
    lights: true,
    alphaToCoverage: true,
    vertexShader: /* glsl */ `
      attribute vec4 aRot;     // how this bit of her has turned from the rest pose
      attribute vec3 aRest, aWarp;
      attribute vec3 _fur;     // length, curliness, pattern scale
      attribute vec3 _comb;    // which way the hair lies
      attribute float aShell;  // 1 tips .. 0 skin
      attribute vec4 color;
      ${SHADOW_GLSL}
      ${LIGHT_GLSL}
      uniform float uTime, uLen, uHandOn, uBreath;
      uniform vec4 uHand;
      uniform vec3 uHandDir, uWind;
      varying vec3 vRest, vWarp, vN, vSun, vEye, vUp, vT;
      varying vec4 vCol, vFur;
      varying vec3 vMix;       // shadow, rim, back-light
      vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
      void main() {
        vec4 q = normalize(aRot), iq = vec4(-q.xyz, q.w);
        vec3 wp = position, wn = turn(q, normal), wc = turn(q, _comb);
        float h = aShell, L = _fur.x * uLen;
        // ribs rise and fall
        vec3 rib = (aRest - vec3(0.0, 0.29, 0.02)) / vec3(0.2, 0.16, 0.17);
        wp += wn * uBreath * exp(-dot(rib, rib));

        // a hand on the coat flattens it and combs it along the stroke
        float press = uHandOn * (1.0 - smoothstep(uHand.w * 0.25, uHand.w, distance(wp, uHand.xyz)));
        vec3 st = uHandDir - wn * dot(uHandDir, wn);
        wc = mix(wc, st * 0.9, press * 0.75 * min(1.0, length(st) * 1.5));

        float lay = min(length(wc), 0.95);
        vec3 off = wn * h * (1.0 - 0.50 * lay * h) * (1.0 - 0.55 * press) + wc * h * h * 1.05;
        off += uWind * h * h * (0.5 + 0.5 * sin(uTime * 2.1 + aRest.x * 23.0 + aRest.y * 17.0));
        vec3 eye = normalize(cameraPosition - wp);
        vMix.x = softShadow(wp + wn * (0.012 + L * 0.6), 0.0035);
        vMix.y = pow(1.0 - clamp(dot(wn, eye), 0.0, 1.0), 2.5);
        vMix.z = pow(clamp(dot(-uSunDir, eye) * 0.5 + 0.5, 0.0, 1.0), 2.0);
        wp += off * L;

        // light the curls in rest space, where the noise lives
        vRest = aRest;
        vWarp = aWarp;
        vN = normal;
        vSun = turn(iq, uSunDir);
        vEye = turn(iq, eye);
        vUp = turn(iq, vec3(0.0, 1.0, 0.0));
        vT = normalize(normal * (1.0 - lay * h) + _comb * 2.0 * h + 1e-4);
        vCol = color;
        vFur = vec4(h, L, _fur.y, _fur.z);
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform highp sampler3D uStrands, uCurls;
      uniform float uStrand, uClump;
      ${LIGHT_GLSL}
      varying vec3 vRest, vWarp, vN, vSun, vEye, vUp, vT;
      varying vec4 vCol, vFur;
      varying vec3 vMix;

      void main() {
        float h = vFur.x, L = vFur.y, curl = vFur.z, sc = vFur.w;
        float furry = step(0.0009, L);
        vec3 n = normalize(vN);

        // ringlets: each clump is a little mound of parallel C-shaped strands
        float px = length(fwidth(vRest));                      // metres of coat under one pixel
        float soft = smoothstep(0.75, 2.1, px / (uStrand * sc) * 16.0);   // hairs finer than a pixel
        float softR = 1.0 - smoothstep(0.0014, 0.0042, px / sc);           // ridges finer than a pixel
        vec4 cl = texture(uCurls, vWarp / (uClump * sc));
        vec3 cv = cl.xyz * 2.0 - 1.0;
        cv -= n * dot(cv, n);
        float r = length(cv);
        float mound = sqrt(max(0.0, 1.0 - r * r * 2.1));
        vec3 rd = fract(cl.a * vec3(13.17, 71.73, 39.37)) * 2.0 - 1.0;
        vec3 arcv = cv - (rd - n * dot(rd, n)) * 0.62;
        float ar = length(arcv);
        float phase = 6.2831 * (ar * 2.9 + cl.a * 5.0 - h * 0.42);
        float ridge = 0.5 + 0.5 * sin(phase) * softR;

        float cap = mix(0.90, 0.40 + 0.60 * mound, curl);
        if (h > 0.001 && (h > cap || furry < 0.5)) discard;

        // hairs wander sideways as they grow, more so where she is curly
        vec3 wob = cv * h * L * mix(0.10, 0.55, curl) + (rd * 0.35) * h * L * curl;
        vec4 hi = texture(uStrands, (vRest + wob) / (uStrand * sc));
        hi.g = mix(hi.g, 0.5, soft);

        float top = cap * (0.82 + 0.18 * hi.g);
        top *= mix(1.0, 0.80 + 0.20 * ridge, curl);
        float hh = h / top;
        // far away, single hairs melt into soft wool instead of sparkling
        float strand = mix(1.0 - hi.r * 1.22, 0.46, soft);
        float need = mix(-0.45, 0.72, pow(clamp(hh, 0.0, 1.0), mix(1.3, 2.2, curl)));
        float a = (strand - need) / max(fwidth(strand) * 0.9, mix(0.05, 0.16, soft)) + 0.5;
        if (h < 0.001) a = 1.0;
        else if (hh > 1.0 || furry < 0.5) discard;
        a = clamp(a, 0.0, 1.0);
        if (a < 0.12) discard;

        // light
        float k = curl * furry;
        vec3 nb = normalize(n - cv * 0.95 * k + arcv / max(ar, 0.05) * cos(phase) * 0.30 * k * softR);
        float sun = dot(nb, vSun);
        float d = clamp((sun + 0.40) / 1.40, 0.0, 1.0);
        d *= d * 0.35 + 0.65;
        float deep = mix(0.50, 1.0, smoothstep(0.0, 0.80, h + 0.12));
        float ao = mix(1.0, deep, furry) * mix(1.0, 0.72 + 0.28 * mound, k) * vCol.a;

        vec3 base = vCol.rgb;
        // light bouncing between cream hairs keeps the shadows warm rather than grey
        base *= mix(vec3(1.0), mix(vec3(0.97, 0.87, 0.80), vec3(1.03, 1.02, 1.01), clamp(h * 0.75 + 0.35 * mound * curl, 0.0, 1.0)), furry);
        base *= 0.94 + 0.12 * hi.g;
        base *= mix(1.0, 0.92 + 0.13 * ridge, k);

        vec3 T = normalize(vT + cross(n, arcv / max(ar, 0.05)) * k);
        vec3 hv = normalize(vSun + vEye);
        float th = dot(T, hv);
        float spec = pow(sqrt(max(0.0, 1.0 - th * th)), 40.0) * 0.13 * h * furry;

        vec3 amb = mix(uGroundCol, uSkyCol, smoothstep(-1.0, 1.0, dot(nb, vUp)));
        vec3 c = base * (uSunCol * d * vMix.x + amb) * mix(vec3(ao), pow(vec3(ao), vec3(0.80, 1.0, 1.10)), 0.6);
        c += base * uSunCol * vMix.y * h * (0.10 + 0.55 * vMix.z) * vMix.x;
        c += uSunCol * spec * vMix.x;
        gl_FragColor = vec4(c, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// ---------------------------------------------------------------- long, silky locks
export function makeLockMaterial(shared, strandTex) {
  const u = THREE.UniformsUtils.merge([THREE.UniformsLib.lights]);
  Object.assign(u, shared, { uStrandTex: { value: strandTex } });
  return new THREE.ShaderMaterial({
    name: 'GracieLocks',
    uniforms: u,
    lights: true,
    side: THREE.DoubleSide,
    alphaToCoverage: true,
    vertexShader: /* glsl */ `
      attribute vec3 _fur;     // sway phase, distance along the lock, looseness
      attribute vec3 _comb;    // strand direction
      attribute vec4 color;
      ${SKIN_GLSL}
      ${SHADOW_GLSL}
      ${LIGHT_GLSL}
      uniform float uTime, uHandOn;
      uniform vec4 uHand;
      uniform vec3 uHandDir, uWind;
      varying vec3 vWN, vWP, vT;
      varying vec4 vCol;
      varying vec3 vInfo;      // u within the lock, v along it, shadow
      varying vec2 vUv2;
      void main() {
        mat4 M = skinMat();
        vec3 wp = (M * vec4(position, 1.0)).xyz;
        vWN = normalize(mat3(M) * normal);
        vT = normalize(mat3(M) * _comb);
        float t = _fur.y, ph = _fur.x * 6.2831;
        vec3 breeze = uWind + vec3(0.0010, 0.0, 0.0008);
        wp += breeze * t * t * (sin(uTime * 1.9 + ph) + 0.5 * sin(uTime * 3.7 + ph * 2.0)) * 0.9;
        float press = uHandOn * (1.0 - smoothstep(uHand.w * 0.3, uHand.w * 1.1, distance(wp, uHand.xyz)));
        wp += (uHandDir * 0.020 - vWN * 0.010) * press * t;
        vInfo = vec3(fract(uv.x * 8.0), t, softShadow(wp + vWN * 0.016, 0.004));
        vWP = wp;
        vUv2 = uv;
        vCol = color;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uStrandTex;
      ${LIGHT_GLSL}
      varying vec3 vWN, vWP, vT;
      varying vec4 vCol;
      varying vec3 vInfo;
      varying vec2 vUv2;
      void main() {
        vec4 s = texture2D(uStrandTex, vUv2);
        float a = clamp((s.g - 0.36) / max(fwidth(s.g) * 0.8, 0.10) + 0.5, 0.0, 1.0);
        if (a < 0.15) discard;
        float lum = clamp(s.r / max(s.g, 0.2), 0.0, 1.0);
        float t = vInfo.y, sh = vInfo.z;
        vec3 v = normalize(cameraPosition - vWP);
        vec3 n = normalize(vWN), T = normalize(vT);
        vec3 side = normalize(cross(T, n));
        n = normalize(n + side * (vInfo.x - 0.5) * 0.9);
        float d = clamp((dot(n, uSunDir) + 0.45) / 1.45, 0.0, 1.0);
        d *= d * 0.35 + 0.65;
        float ao = mix(0.60, 1.0, smoothstep(0.0, 0.45, t)) * (0.52 + 0.48 * lum);
        vec3 base = vCol.rgb * (0.86 + 0.22 * lum);
        vec3 h = normalize(uSunDir + v);
        float th = dot(normalize(T + n * (lum - 0.5) * 0.35), h);
        float spec = pow(sqrt(max(0.0, 1.0 - th * th)), 60.0) * 0.16 * smoothstep(0.05, 0.4, t);
        float rim = pow(1.0 - clamp(abs(dot(n, v)), 0.0, 1.0), 2.0);
        float back = pow(clamp(dot(-uSunDir, v) * 0.5 + 0.5, 0.0, 1.0), 2.0);
        vec3 c = base * (uSunCol * d * sh + ambientAt(n)) * mix(vec3(ao), pow(vec3(ao), vec3(0.80, 1.0, 1.10)), 0.6);
        c += base * uSunCol * rim * (0.08 + 0.55 * back) * sh * t;
        c += uSunCol * spec * sh * (0.5 + 0.5 * lum);
        gl_FragColor = vec4(c, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** Geometry for the coat: posed points from `skin`, drawn once per shell, tips first. */
export function shellGeometry(src, skin, max = 32) {
  const g = new THREE.InstancedBufferGeometry(), rest = src.attributes.position, n = rest.count;
  g.index = src.index;
  g.setAttribute('position', skin.pos);
  g.setAttribute('aRot', skin.rot);
  g.setAttribute('aRest', rest);
  // stir the ringlet pattern so no two curls are the same size or shape
  const w = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const x = rest.getX(i), y = rest.getY(i), z = rest.getZ(i);
    const s = (a, b, c, d) => Math.sin(x * a + y * b + z * c + d);
    w[i * 3] = x + 0.0085 * s(9, 41, 23, 0.4) + 0.0042 * s(71, -38, 55, 1.9);
    w[i * 3 + 1] = y + 0.0085 * s(37, 11, -29, 2.2) + 0.0042 * s(-49, 66, 47, 0.7);
    w[i * 3 + 2] = z + 0.0085 * s(-31, 27, 13, 4.1) + 0.0042 * s(58, 43, -69, 3.3);
  }
  g.setAttribute('aWarp', new THREE.BufferAttribute(w, 3));
  for (const k of ['normal', 'color', '_fur', '_comb']) g.setAttribute(k, src.attributes[k]);
  g.setAttribute('aShell', new THREE.InstancedBufferAttribute(new Float32Array(max), 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e3);
  setShells(g, max);
  return g;
}

export function setShells(g, n) {
  const a = g.attributes.aShell;
  n = Math.min(n, a.array.length);
  // outside in: once a tip is drawn, everything hidden behind it is skipped
  for (let i = 0; i < n; i++) a.array[i] = 1 - i / (n - 1);
  a.needsUpdate = true;
  g.instanceCount = n;
}
