// The play pen: sun, sky, lawn, fence, oak trees, dahlias and Gracie's things.
import * as THREE from 'three';
import { LIGHT_GLSL, SHADOW_GLSL } from './gracie/fur.js';
import { unpack } from './unpack.js';

export const PEN_RADIUS = 2.85;          // how far from the middle she may wander
export const BLANKET = { x: -1.55, z: -1.35, yaw: 0.42, w: 1.05, d: 0.80, h: 0.045 };
export const BOWL = { x: 1.75, z: -1.45, r: 0.105 };

const HORIZON = new THREE.Color(0xcfe3ee);

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}
function canvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  return c;
}

// ------------------------------------------------------------------ painted textures
function lawnTexture() {
  const r = rng(5);
  const c = canvas(512, 512, (x, w, h) => {
    x.fillStyle = '#7f9c40';
    x.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) {
      const px = r() * w, py = r() * h, l = 7 + r() * 13, a = r() * 6.283, v = r();
      x.strokeStyle = `hsla(${70 + r() * 16},${42 + r() * 18}%,${22 + v * 34}%,0.55)`;
      x.lineWidth = 1 + r() * 1.6;
      for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
        if (px + ox < -20 || px + ox > w + 20 || py + oy < -20 || py + oy > h + 20) continue;
        x.beginPath();
        x.moveTo(px + ox, py + oy);
        x.lineTo(px + ox + Math.cos(a) * l, py + oy + Math.sin(a) * l);
        x.stroke();
      }
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// four leaf clusters: R = brightness, G = coverage, B = warmth
function leafTexture() {
  const r = rng(11);
  const c = canvas(512, 512, (x, w) => {
    x.fillStyle = '#000';
    x.fillRect(0, 0, w, w);
    const S = w / 2;
    for (let k = 0; k < 4; k++) {
      const cx = (k % 2) * S + S / 2, cy = Math.floor(k / 2) * S + S / 2;
      for (let i = 0; i < 78; i++) {
        const d = Math.pow(i / 78, 0.6), a = r() * 6.283;
        const rad = (1 - d * 0.75) * S * 0.40;
        const L = 15 + r() * 13;
        x.save();
        x.translate(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
        x.rotate(a + (r() - 0.5) * 1.8);
        const lum = Math.floor(80 + d * 110 + r() * 60);
        x.fillStyle = `rgb(${lum},255,${Math.floor(r() * 255)})`;
        x.beginPath();
        x.moveTo(-L, 0);
        x.quadraticCurveTo(-L * 0.1, -L * 0.62, L, 0);
        x.quadraticCurveTo(-L * 0.1, L * 0.62, -L, 0);
        x.fill();
        x.strokeStyle = `rgb(${Math.max(0, lum - 40)},255,60)`;
        x.lineWidth = 1.4;
        x.beginPath();
        x.moveTo(-L, 0);
        x.lineTo(L * 0.8, 0);
        x.stroke();
        x.restore();
      }
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  t.anisotropy = 2;
  return t;
}

function paw(x, px, py, s, a, col) {
  x.save();
  x.translate(px, py);
  x.rotate(a);
  x.scale(s, s);
  x.fillStyle = col;
  x.beginPath();
  x.moveTo(0, -4);
  x.bezierCurveTo(14, -6, 26, 12, 20, 24);
  x.bezierCurveTo(14, 32, 6, 25, 0, 25);
  x.bezierCurveTo(-6, 25, -14, 32, -20, 24);
  x.bezierCurveTo(-26, 12, -14, -6, 0, -4);
  x.fill();
  for (const [tx, ty, tr] of [[-23, -4, -0.5], [-9, -20, -0.15], [9, -20, 0.15], [23, -4, 0.5]]) {
    x.save();
    x.translate(tx, ty);
    x.rotate(tr);
    x.beginPath();
    x.ellipse(0, 0, 7.6, 11.5, 0, 0, 6.283);
    x.fill();
    x.restore();
  }
  x.restore();
}

// her pink paw-print blanket
function blanketTexture() {
  const r = rng(23);
  const c = canvas(1024, 780, (x, w, h) => {
    x.fillStyle = '#f3e9e1';
    x.fillRect(0, 0, w, h);
    for (let i = 0; i < 5200; i++) {
      x.fillStyle = `rgba(${r() < 0.5 ? '255,250,246' : '214,196,186'},0.20)`;
      x.fillRect(r() * w, r() * h, 2 + r() * 5, 1 + r() * 2);
    }
    const cols = ['#cf9a9b', '#dcb0ad', '#c28a8c', '#cdb39f', '#e3c2bb'];
    const put = [];
    for (let i = 0; i < 900 && put.length < 62; i++) {
      const p = [r() * w, r() * h, 0.72 + r() * 0.85];
      if (put.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 48 * (q[2] + p[2]))) continue;
      put.push(p);
      paw(x, p[0], p[1], p[2], r() * 6.283, cols[Math.floor(r() * cols.length)]);
    }
    x.strokeStyle = 'rgba(196,150,146,0.75)';
    x.lineWidth = 9;
    x.setLineDash([26, 15]);
    x.strokeRect(34, 34, w - 68, h - 68);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false;
  t.anisotropy = 8;
  return t;
}

// puffy clouds: R = how thick, G = how sunlit (kept opaque so the edges stay soft)
function skyTexture() {
  const W = 1024, H = 256, r = rng(77);
  const thick = new Float32Array(W * H), lit = new Float32Array(W * H);
  const blob = (bx, by, br, k) => {
    for (let y = Math.max(0, Math.floor(by - br)); y < Math.min(H, by + br); y++)
      for (let x = Math.floor(bx - br); x < bx + br; x++) {
        const d = Math.hypot(x - bx, (y - by) * 1.15) / br;
        if (d >= 1) continue;
        const i = y * W + ((x % W) + W) % W, w = (1 - d * d) ** 2 * k;
        thick[i] += w;
        lit[i] += w * (0.5 - (y - by) / br * 0.75 - (x - bx) / br * 0.18);
      }
  };
  for (let c = 0; c < 13; c++) {
    const px = r() * W, py = H * (0.50 + r() * 0.34), s = 17 + r() * 27, n = 24;
    for (let i = 0; i < n; i++) {
      const t = (i / (n - 1)) * 2 - 1;
      blob(px + t * s * 2.0 + (r() - 0.5) * s * 0.4, py - (1 - t * t) * s * (0.15 + r() * 0.75), s * (0.34 + r() * 0.44) * (1.15 - Math.abs(t) * 0.55), 0.85);
    }
  }
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x, o = ((H - 1 - y) * W + x) * 4, a = 1 - Math.exp(-thick[i] * 2.4);
      data[o] = a * 255;
      data[o + 1] = Math.max(0, Math.min(1, thick[i] > 1e-4 ? 0.5 + (lit[i] / thick[i] - 0.5) * 0.9 : 0.8)) * 255;
      data[o + 3] = 255;
    }
  const t = new THREE.DataTexture(data, W, H);
  t.wrapS = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter; // no mipmaps: they would show a seam where the sky wraps
  t.needsUpdate = true;
  return t;
}

// a soft line of far-off trees
function treelineTexture() {
  const r = rng(31);
  const c = canvas(2048, 256, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    for (let layer = 0; layer < 3; layer++) {
      const base = h * (0.62 + layer * 0.10), n = 420;
      for (let i = 0; i < n; i++) {
        const px = (i / n) * w + r() * 14;
        const top = base - (26 + 58 * Math.pow(Math.abs(Math.sin(px * 0.0061 * (1 + layer * 0.6) + layer * 2.1)), 1.4) + r() * 16);
        const hue = 128 - layer * 16 + r() * 14, li = 63 - layer * 8 + r() * 5;
        for (let k = 0; k < 20; k++) {
          const q = 2.2 + r() * 5.2;
          const py = top + Math.pow(k / 20, 1.5) * (h - top);
          for (const o of px < 30 ? [0, w] : px > w - 30 ? [-w, 0] : [0]) {
            x.fillStyle = `hsla(${hue},${17 + layer * 7}%,${li - k * 0.6 + r() * 5}%,0.96)`;
            x.beginPath();
            x.arc(px + (r() - 0.5) * 26 + o, py, q, 0, 6.283);
            x.fill();
          }
        }
      }
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ------------------------------------------------------------------ see-through scenery
// Anything standing between the camera and Gracie melts away in a fine dither.
const FADE_PARS = /* glsl */ `
  uniform float uNear;
  float bayer(vec2 p) {
    vec2 q = floor(mod(p, 4.0));
    return fract(dot(q, vec2(0.75, 0.5)) * 0.5 + dot(floor(q * 0.5), vec2(0.1875, 0.125)) + 0.03);
  }
  void nearFade(float dist) {
    if (smoothstep(uNear * 0.62, uNear * 0.86, dist) < bayer(gl_FragCoord.xy)) discard;
  }`;

function fading(mat, uNear) {
  mat.onBeforeCompile = (s) => {
    s.uniforms.uNear = uNear;
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FADE_PARS}`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n nearFade(length(vViewPosition));');
  };
  return mat;
}

export function buildWorld(scene, bytes, shared) {
  const part = {};
  for (const [name, { geometry, at, rot }] of Object.entries(unpack(bytes).meshes)) {
    const m = (part[name] = new THREE.Mesh(geometry));
    m.name = name;
    m.position.fromArray(at);
    m.quaternion.fromArray(rot);
  }

  const uNear = { value: 1 };
  const uFocus = { value: new THREE.Vector3() };

  // -------------------------------------------------------------- light
  const sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.94, 0.83), 3.05);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -1.5, right: 1.5, top: 1.5, bottom: -1.5, near: 1, far: 11 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.01;
  sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  scene.add(new THREE.HemisphereLight(new THREE.Color(0.80, 0.84, 0.92), new THREE.Color(0.58, 0.54, 0.34), 1.42));
  scene.fog = new THREE.Fog(new THREE.Color(0xa9c48e), 8, 30);

  // -------------------------------------------------------------- sky
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(60, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uClouds: { value: skyTexture() }, uTime: shared.uTime, uSunDir: shared.uSunDir, uHor: { value: HORIZON } },
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = (projectionMatrix * modelViewMatrix * vec4(position,1.0)).xyww; }',
      fragmentShader: /* glsl */ `
        uniform sampler2D uClouds; uniform float uTime; uniform vec3 uSunDir, uHor; varying vec3 d;
        void main() {
          vec3 n = normalize(d);
          float y = max(n.y, 0.0);
          vec3 c = mix(uHor, vec3(0.115, 0.330, 0.720), pow(smoothstep(0.0, 0.62, y), 0.72));
          float a = atan(n.x, n.z) / 6.2831853 + uTime * 0.00045;
          vec4 k = texture2D(uClouds, vec2(a * 2.0, clamp(y * 1.75, 0.0, 1.0)));
          vec3 puff = mix(vec3(0.66, 0.75, 0.88), vec3(1.0, 0.985, 0.955), smoothstep(0.25, 0.85, k.g));
          c = mix(c, puff, smoothstep(0.10, 0.75, k.r) * 0.95 * smoothstep(0.02, 0.10, y));
          c += vec3(1.0, 0.86, 0.6) * (pow(max(dot(n, uSunDir), 0.0), 9.0) * 0.16 + pow(max(dot(n, uSunDir), 0.0), 400.0) * 1.4);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  sky.renderOrder = 10;
  sky.frustumCulled = false;
  scene.add(sky);

  const line = treelineTexture();
  line.repeat.set(2, 1);
  const far = new THREE.Mesh(new THREE.CylinderGeometry(26, 26, 6.6, 48, 1, true), new THREE.MeshBasicMaterial({ map: line, side: THREE.BackSide, alphaTest: 0.5, fog: false }));
  far.position.y = 0.95;
  scene.add(far);

  // -------------------------------------------------------------- lawn
  const lawn = lawnTexture();
  const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 64).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: lawn }));
  ground.material.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vG = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;')
      .replace('#include <map_fragment>', /* glsl */ `
        vec3 g1 = texture2D(map, vG.xz * 0.95).rgb, g2 = texture2D(map, vG.zx * 0.31 + 0.37).rgb;
        float patchy = texture2D(map, vG.xz * 0.043).g;
        diffuseColor.rgb = mix(g1, g2, 0.35) * mix(0.66, 1.08, smoothstep(0.15, 0.50, patchy)) * vec3(0.98, 1.0, 0.92);`);
  };
  ground.receiveShadow = true;
  scene.add(ground);

  // -------------------------------------------------------------- grass that bends around her
  const TILE = 4.6;
  const press = { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, -9, 0, 0.1)) };
  const grass = makeGrass(shared, uFocus, press, TILE);
  scene.add(grass);

  // -------------------------------------------------------------- the pen itself
  const paint = () => fading(new THREE.MeshLambertMaterial({ vertexColors: true }), uNear);
  const put = (name, mat, { cast = false, receive = true } = {}) => {
    const m = part[name];
    m.material = mat;
    m.castShadow = cast;
    m.receiveShadow = receive;
    m.matrixAutoUpdate = true;
    scene.add(m);
    return m;
  };
  put('Fence', paint(), { cast: true });
  put('Sign', paint());
  const bark = paint();
  const fadeIt = bark.onBeforeCompile;
  bark.onBeforeCompile = (s) => {
    fadeIt(s);
    s.uniforms.uGrain = { value: lawn };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vB;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vB = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vB; uniform sampler2D uGrain;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float g = texture2D(uGrain, vec2((vB.x - vB.z) * 1.7, vB.y * 0.22)).g * 0.65 + texture2D(uGrain, vec2((vB.x + vB.z) * 3.1, vB.y * 0.5)).g * 0.35;
        diffuseColor.rgb *= mix(0.55, 1.75, smoothstep(0.12, 0.55, g)) * vec3(1.0, 0.98, 0.94);`);
  };
  put('Trunk', bark);
  const petals = paint();
  petals.side = THREE.DoubleSide;
  put('Flowers', petals);

  const leafMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    alphaToCoverage: true,
    uniforms: {
      uLeaf: { value: leafTexture() }, uNear, uTime: shared.uTime, uSunDir: shared.uSunDir, uSunCol: shared.uSunCol,
      uSkyCol: shared.uSkyCol, uGroundCol: shared.uGroundCol, uFog: { value: HORIZON },
    },
    vertexShader: /* glsl */ `
      attribute vec4 color;
      uniform float uTime;
      varying vec3 vN, vC, vW; varying vec2 vU; varying float vD;
      void main() {
        vec3 p = position;
        float s = smoothstep(0.2, 3.5, p.y);
        p += vec3(sin(uTime * 0.9 + p.x * 1.7 + p.z), sin(uTime * 1.3 + p.x * 2.3) * 0.4, cos(uTime * 0.8 + p.z * 1.9)) * (0.008 + 0.030 * s);
        vN = normal; vC = color.rgb; vU = uv; vW = p;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        vD = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uLeaf; uniform vec3 uFog;
      ${LIGHT_GLSL}
      ${FADE_PARS}
      varying vec3 vN, vC, vW; varying vec2 vU; varying float vD;
      void main() {
        nearFade(vD);
        vec4 t = texture2D(uLeaf, vU);
        float a = clamp((t.g - 0.45) / max(fwidth(t.g), 0.08) + 0.5, 0.0, 1.0);
        if (a < 0.15) discard;
        vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
        float lum = clamp(t.r / max(t.g, 0.3), 0.0, 1.0);
        vec3 base = vC * (0.45 + 0.95 * lum) * mix(vec3(0.92, 1.0, 0.86), vec3(1.10, 1.03, 0.78), t.b);
        float d = clamp((dot(n, uSunDir) + 0.35) / 1.35, 0.0, 1.0);
        float thru = pow(clamp(dot(-uSunDir, v) * 0.5 + 0.5, 0.0, 1.0), 3.0) * 0.55;
        vec3 c = base * (uSunCol * (d * 1.15 + thru * vec3(1.1, 1.25, 0.5)) + ambientAt(n) * (0.55 + 0.45 * lum));
        c = mix(c, uFog, smoothstep(9.0, 34.0, vD) * 0.9);
        gl_FragColor = vec4(c, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  put('Leaves', leafMat, { receive: false });

  // -------------------------------------------------------------- her things
  const blanket = put('Blanket', new THREE.MeshLambertMaterial({ map: blanketTexture() }), { cast: false });
  blanket.position.set(BLANKET.x, 0.002, BLANKET.z);
  blanket.rotation.y = BLANKET.yaw;
  const bowl = put('Bowl', new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.0 }), { cast: true });
  bowl.position.set(BOWL.x, 0, BOWL.z);
  const water = put('Water', new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.06, transparent: true, opacity: 0.82 }));
  water.position.set(BOWL.x, 0.047, BOWL.z);
  const ball = put('Ball', new THREE.MeshLambertMaterial({ vertexColors: true }), { cast: true });
  const biscuit = part.Biscuit;
  biscuit.material = new THREE.MeshLambertMaterial({ vertexColors: true });
  biscuit.castShadow = true;
  biscuit.removeFromParent();

  return {
    sun, sky, ground, grass, ball, biscuit, bowl, water, blanket, press, uNear, uFocus,
    /** Keep light, shadows, grass and see-through fence centred on what we are looking at. */
    update(focus, camera) {
      uFocus.value.copy(focus);
      const d = shared.uSunDir.value;
      // snap to shadow-map texels so shadow edges do not crawl as she moves
      const s = 3.0 / sun.shadow.mapSize.x;
      sun.target.position.set(Math.round(focus.x / s) * s, 0, Math.round(focus.z / s) * s);
      sun.position.copy(d).multiplyScalar(6).add(sun.target.position);
      uNear.value = camera.position.distanceTo(focus);
      sky.position.copy(camera.position);
    },
  };
}

function makeGrass(shared, uFocus, press, TILE) {
  // one tuft: a handful of curved blades
  const r = rng(3);
  const pos = [], info = [], idx = [];
  const BLADES = 4;
  for (let b = 0; b < BLADES; b++) {
    const a = r() * 6.283, d = 0.004 + r() * 0.026, lean = 0.25 + r() * 0.6, h = 0.62 + r() * 0.5, w = 0.0024 + r() * 0.0012, la = r() * 6.283;
    const ox = Math.cos(a) * d, oz = Math.sin(a) * d, sx = Math.cos(la + 1.57) * w, sz = Math.sin(la + 1.57) * w;
    const base = pos.length / 3;
    for (const [t, k] of [[0, 1], [0.5, 0.82], [1, 0]]) {
      const cx = ox + Math.cos(la) * lean * t * t * 0.030, cz = oz + Math.sin(la) * lean * t * t * 0.030;
      if (k) pos.push(cx - sx * k, t * h, cz - sz * k, cx + sx * k, t * h, cz + sz * k);
      else pos.push(cx, t * h, cz);
      const f = b / BLADES;
      if (k) info.push(t, f, t, f); else info.push(t, f);
    }
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 2));
  g.setIndex(idx);
  const MAX = 9000;
  const inst = new Float32Array(MAX * 4);
  for (let i = 0; i < MAX; i++) {
    inst[i * 4] = r() * TILE;
    inst[i * 4 + 1] = r() * TILE;
    inst[i * 4 + 2] = r();
    inst[i * 4 + 3] = r();
  }
  g.setAttribute('aInst', new THREE.InstancedBufferAttribute(inst, 4));
  g.instanceCount = MAX;
  const cb = Math.cos(BLANKET.yaw), sb = Math.sin(BLANKET.yaw);
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    lights: true,
    uniforms: Object.assign(THREE.UniformsUtils.merge([THREE.UniformsLib.lights]), {
      uTime: shared.uTime, uSunDir: shared.uSunDir, uSunCol: shared.uSunCol, uSkyCol: shared.uSkyCol, uGroundCol: shared.uGroundCol,
      uFocus, uPress: press, uHeight: { value: 0.052 },
      uBlanket: { value: new THREE.Vector4(BLANKET.x, BLANKET.z, cb, sb) },
      uBowl: { value: new THREE.Vector3(BOWL.x, BOWL.z, BOWL.r) },
    }),
    vertexShader: /* glsl */ `
      #define TILE ${TILE.toFixed(2)}
      attribute vec2 aInfo; attribute vec4 aInst;
      uniform float uTime, uHeight; uniform vec3 uFocus, uBowl; uniform vec4 uPress[6]; uniform vec4 uBlanket;
      ${LIGHT_GLSL}
      ${SHADOW_GLSL}
      varying vec3 vCol;
      void main() {
        // the lawn tile wraps around the camera's focus, but each tuft stays put in the world
        vec2 o = aInst.xy + TILE * floor((uFocus.xz - aInst.xy) / TILE + 0.5);
        float far = distance(o, uFocus.xz);
        float keep = 1.0 - smoothstep(TILE * 0.36, TILE * 0.50, far);
        vec2 q = o - uBlanket.xy;
        q = vec2(q.x * uBlanket.z - q.y * uBlanket.w, q.x * uBlanket.w + q.y * uBlanket.z);
        if (abs(q.x) < 0.515 && abs(q.y) < 0.39) keep = 0.0;
        if (distance(o, uBowl.xy) < uBowl.z) keep = 0.0;

        float t = aInfo.x, a = aInst.z * 6.2831;
        float h = uHeight * (0.62 + 0.75 * aInst.w) * keep;
        vec3 p = position;
        p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz;
        p.xz *= 0.55 + 0.45 * keep;
        float gust = sin(uTime * 1.6 + o.x * 1.9 + o.y * 1.3) * 0.5 + sin(uTime * 2.7 + o.x * 4.1) * 0.25 + 0.35;
        vec2 bend = vec2(0.30, 0.16) * gust * t * t;
        // paws, bodies and balls press it flat
        float flat_ = 0.0;
        for (int i = 0; i < 6; i++) {
          vec2 d = o + p.xz - uPress[i].xz;
          float r = uPress[i].w;
          float k = (1.0 - smoothstep(r * 0.45, r * 1.25, length(d))) * step(uPress[i].y, h + 0.04);
          bend += normalize(d + 1e-4) * k * t * 1.1;
          flat_ = max(flat_, k);
        }
        vec3 wp = vec3(o.x + p.x + bend.x * h, p.y * h * (1.0 - 0.72 * flat_), o.y + p.z + bend.y * h);
        float sh = softShadow(vec3(o.x, 0.03, o.y), 0.0035);
        float hue = fract(aInst.w * 7.31 + aInfo.y);
        vec3 root = vec3(0.110, 0.170, 0.034), tip = mix(vec3(0.270, 0.400, 0.075), vec3(0.460, 0.520, 0.150), hue * hue);
        vec3 base = mix(root, tip, t * 0.85 + 0.15);
        vec3 v = normalize(cameraPosition - wp);
        float thru = pow(clamp(dot(-uSunDir, v) * 0.5 + 0.5, 0.0, 1.0), 2.0) * t;
        vCol = base * (uSunCol * (0.72 + 0.28 * t) * sh * (1.0 + thru * 0.9) + mix(uGroundCol, uSkyCol, 0.75) * (0.55 + 0.45 * t));
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vCol;
      void main() {
        gl_FragColor = vec4(vCol, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.name = 'Grass';
  return mesh;
}
