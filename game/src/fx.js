// Little floating things: hearts, crumbs, sleepy z's, water drops, and the paw mark where you tap.
import * as THREE from 'three';

const KINDS = { heart: 0, dot: 1, z: 2, bit: 3 };
const MAX = 72;

function atlas() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  x.strokeStyle = '#fff';
  // heart
  x.save();
  x.translate(64, 70);
  x.scale(1.02, 1.02);
  x.beginPath();
  x.moveTo(0, 42);
  x.bezierCurveTo(-58, 4, -52, -46, -24, -46);
  x.bezierCurveTo(-8, -46, 0, -34, 0, -26);
  x.bezierCurveTo(0, -34, 8, -46, 24, -46);
  x.bezierCurveTo(52, -46, 58, 4, 0, 42);
  x.fill();
  x.restore();
  // soft dot
  const g = x.createRadialGradient(192, 64, 8, 192, 64, 52);
  g.addColorStop(0, '#fff');
  g.addColorStop(0.6, '#fff');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(130, 2, 124, 124);
  // z
  x.lineWidth = 17;
  x.lineCap = x.lineJoin = 'round';
  x.beginPath();
  x.moveTo(290, 34);
  x.lineTo(350, 34);
  x.lineTo(290, 96);
  x.lineTo(350, 96);
  x.stroke();
  // crumb
  x.fillStyle = '#fff';
  x.beginPath();
  x.moveTo(418, 50);
  x.lineTo(452, 34);
  x.lineTo(478, 62);
  x.lineTo(462, 92);
  x.lineTo(424, 88);
  x.fill();
  const t = new THREE.CanvasTexture(c);
  t.premultiplyAlpha = true;
  return t;
}

export class Fx {
  constructor(scene) {
    this.p = [];
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); // xyz, size
    this.b = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); // kind, turn, alpha, -
    this.c = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3); // colour
    g.setAttribute('aA', this.a);
    g.setAttribute('aB', this.b);
    g.setAttribute('aC', this.c);
    g.instanceCount = 0;
    this.g = g;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { map: { value: atlas() } },
      vertexShader: `
        attribute vec4 aA, aB; attribute vec3 aC;
        varying vec2 vU; varying vec4 vC;
        void main() {
          float s = sin(aB.y), c = cos(aB.y);
          vec2 q = mat2(c, s, -s, c) * position.xy * aA.w;
          vec4 mv = viewMatrix * vec4(aA.xyz, 1.0);
          mv.xy += q;
          mv.z += 0.05;
          vU = vec2((aB.x + position.x + 0.5) * 0.25, position.y + 0.5);
          vC = vec4(aC, aB.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D map; varying vec2 vU; varying vec4 vC;
        void main() {
          float a = texture2D(map, vU).a * vC.a;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vC.rgb, a);
          #include <colorspace_fragment>
        }`,
    }));
    m.frustumCulled = false;
    m.renderOrder = 20;
    scene.add(m);

    // paw mark
    const pc = document.createElement('canvas');
    pc.width = pc.height = 128;
    const x = pc.getContext('2d');
    x.fillStyle = '#fff';
    x.beginPath();
    x.ellipse(64, 82, 28, 23, 0, 0, 7);
    x.fill();
    for (const [ex, ey, r] of [[28, 54, -0.5], [50, 30, -0.15], [78, 30, 0.15], [100, 54, 0.5]]) {
      x.beginPath();
      x.ellipse(ex, ey, 11, 16, r, 0, 7);
      x.fill();
    }
    this.mark = new THREE.Mesh(
      new THREE.PlaneGeometry(0.20, 0.20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(pc), transparent: true, depthTest: false, depthWrite: false, opacity: 0 }),
    );
    this.mark.renderOrder = 5;
    this.markT = 0;
    scene.add(this.mark);
  }

  add(kind, pos, o = {}) {
    if (this.p.length >= MAX) this.p.shift();
    this.p.push({
      k: KINDS[kind], x: pos.x, y: pos.y, z: pos.z,
      vx: o.vx ?? 0, vy: o.vy ?? 0, vz: o.vz ?? 0, g: o.g ?? 0,
      life: 0, dur: o.dur ?? 1.2, size: o.size ?? 0.05, grow: o.grow ?? 0,
      turn: o.turn ?? 0, spin: o.spin ?? 0, sway: o.sway ?? 0, c: new THREE.Color(o.color ?? 0xffffff), ph: Math.random() * 6.28,
    });
  }
  heart(pos, big = 1) {
    const cols = [0xff6f8b, 0xff8fa3, 0xf2536f, 0xffa7b0];
    this.add('heart', pos, {
      vx: (Math.random() - 0.5) * 0.12, vy: 0.26 + Math.random() * 0.14, vz: (Math.random() - 0.5) * 0.12, sway: 0.05,
      size: (0.040 + Math.random() * 0.026) * big, dur: 1.35 + Math.random() * 0.5, turn: (Math.random() - 0.5) * 0.5, color: cols[Math.floor(Math.random() * 4)],
    });
  }
  crumbs(pos, n = 5) {
    for (let i = 0; i < n; i++)
      this.add('bit', pos, {
        vx: (Math.random() - 0.5) * 0.5, vy: 0.2 + Math.random() * 0.5, vz: (Math.random() - 0.5) * 0.5, g: -3.6,
        size: 0.007 + Math.random() * 0.009, dur: 0.55 + Math.random() * 0.3, turn: Math.random() * 6, spin: 8, color: Math.random() < 0.5 ? 0xe0a566 : 0xc98a4c,
      });
  }
  drops(pos, n = 4) {
    for (let i = 0; i < n; i++)
      this.add('dot', pos, {
        vx: (Math.random() - 0.5) * 0.5, vy: 0.3 + Math.random() * 0.4, vz: (Math.random() - 0.5) * 0.5, g: -4,
        size: 0.007 + Math.random() * 0.006, dur: 0.45, color: 0xd9f1fb,
      });
  }
  turf(pos, n = 3) {
    for (let i = 0; i < n; i++)
      this.add('bit', pos, {
        vx: (Math.random() - 0.5) * 0.8, vy: 0.5 + Math.random() * 0.5, vz: (Math.random() - 0.5) * 0.8, g: -4.4,
        size: 0.007 + Math.random() * 0.009, dur: 0.5, turn: Math.random() * 6, spin: 10, color: Math.random() < 0.6 ? 0x7d9e3a : 0x9bb850,
      });
  }
  sleepy(pos) {
    this.add('z', pos, { vx: 0.05, vy: 0.13, sway: 0.035, size: 0.045, grow: 0.022, dur: 2.6, turn: -0.15, color: 0xffffff });
  }
  tap(x, z, yaw) {
    this.mark.position.set(x, 0.045, z);
    this.mark.rotation.y = yaw;
    this.markT = 1;
  }

  update(dt) {
    let i = 0;
    this.p = this.p.filter((q) => (q.life += dt) < q.dur);
    for (const q of this.p) {
      const t = q.life / q.dur;
      q.vy += q.g * dt;
      q.x += (q.vx + Math.sin(q.life * 4 + q.ph) * q.sway) * dt;
      q.y = Math.max(0.012, q.y + q.vy * dt);
      q.z += q.vz * dt;
      q.turn += q.spin * dt;
      const pop = Math.min(1, q.life * 9), size = (q.size + q.grow * q.life) * (pop * (1.25 - 0.25 * pop));
      this.a.setXYZW(i, q.x, q.y, q.z, size);
      this.b.setXYZW(i, q.k, q.turn + Math.sin(q.life * 3 + q.ph) * q.sway * 3, t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35, 0);
      this.c.setXYZ(i, q.c.r, q.c.g, q.c.b);
      i++;
    }
    this.g.instanceCount = i;
    if (i) this.a.needsUpdate = this.b.needsUpdate = this.c.needsUpdate = true;
    this.markT = Math.max(0, this.markT - dt * 1.5);
    this.mark.visible = this.markT > 0;
    const m = this.markT;
    this.mark.material.opacity = Math.min(1, m * 2) * 0.85;
    this.mark.scale.setScalar(1 + (1 - Math.min(1, (1 - m) * 6)) * 0.5);
  }
}
