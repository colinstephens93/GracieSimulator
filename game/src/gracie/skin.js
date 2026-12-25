// Bends Gracie's coat once per frame on the CPU, so that her many fur layers can all be
// drawn from the same ready-posed points instead of each re-doing the work on the GPU.
import * as THREE from 'three';

export class CoatSkin {
  /** geometry: rest pose with skinIndex / skinWeight.  bones: names in skeleton order. */
  constructor(geometry, bones) {
    const n = (this.count = geometry.attributes.position.count);
    this.bones = bones;
    this.rest = geometry.attributes.position.array;
    const si = geometry.attributes.skinIndex, sw = geometry.attributes.skinWeight;
    // pack influences tightly, strongest first
    const start = (this.start = new Uint32Array(n + 1)), idx = [], wt = [];
    for (let i = 0; i < n; i++) {
      start[i] = idx.length;
      const w = [0, 1, 2, 3].map((k) => [sw.getComponent(i, k), si.getComponent(i, k)]).filter(([a]) => a > 0.02).sort((a, b) => b[0] - a[0]);
      const t = w.reduce((a, [b]) => a + b, 0);
      for (const [a, b] of w) { idx.push(b); wt.push(a / t); }
    }
    start[n] = idx.length;
    this.idx = Uint8Array.from(idx);
    this.wt = Float32Array.from(wt);
    this.M = new Float32Array(bones.length * 12);
    this.Q = new Float32Array(bones.length * 4);
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.rot = new THREE.BufferAttribute(new Int16Array(n * 4), 4, true).setUsage(THREE.DynamicDrawUsage);
    this.q = new THREE.Quaternion();
    this.yawQ = new THREE.Quaternion();
    this.v = new THREE.Vector3();
  }

  update(rig, at, yaw) {
    const { M, Q, rest, start, idx, wt, q, v, bones } = this, P = this.pos.array, O = this.rot.array;
    this.yawQ.setFromAxisAngle(this.v.set(0, 1, 0), yaw);
    for (let b = 0; b < bones.length; b++) {
      const k = rig.n[bones[b]];
      q.copy(this.yawQ).multiply(k.D);
      const { x, y, z, w } = q, o = b * 12;
      Q[b * 4] = x; Q[b * 4 + 1] = y; Q[b * 4 + 2] = z; Q[b * 4 + 3] = w;
      const xx = 2 * x * x, yy = 2 * y * y, zz = 2 * z * z, xy = 2 * x * y, xz = 2 * x * z, yz = 2 * y * z, wx = 2 * w * x, wy = 2 * w * y, wz = 2 * w * z;
      M[o] = 1 - yy - zz; M[o + 1] = xy - wz; M[o + 2] = xz + wy;
      M[o + 4] = xy + wz; M[o + 5] = 1 - xx - zz; M[o + 6] = yz - wx;
      M[o + 8] = xz - wy; M[o + 9] = yz + wx; M[o + 10] = 1 - xx - yy;
      v.copy(k.P).applyQuaternion(this.yawQ).add(at);
      const r = k.P0;
      M[o + 3] = v.x - (M[o] * r.x + M[o + 1] * r.y + M[o + 2] * r.z);
      M[o + 7] = v.y - (M[o + 4] * r.x + M[o + 5] * r.y + M[o + 6] * r.z);
      M[o + 11] = v.z - (M[o + 8] * r.x + M[o + 9] * r.y + M[o + 10] * r.z);
    }
    for (let i = 0, n = this.count; i < n; i++) {
      const x = rest[i * 3], y = rest[i * 3 + 1], z = rest[i * 3 + 2];
      let k = start[i];
      const end = start[i + 1];
      let b = idx[k], o = b * 12, w = wt[k], j = b * 4;
      let px = w * (M[o] * x + M[o + 1] * y + M[o + 2] * z + M[o + 3]);
      let py = w * (M[o + 4] * x + M[o + 5] * y + M[o + 6] * z + M[o + 7]);
      let pz = w * (M[o + 8] * x + M[o + 9] * y + M[o + 10] * z + M[o + 11]);
      const ax = Q[j], ay = Q[j + 1], az = Q[j + 2], aw = Q[j + 3];
      let qx = ax * w, qy = ay * w, qz = az * w, qw = aw * w;
      for (k++; k < end; k++) {
        b = idx[k]; o = b * 12; w = wt[k]; j = b * 4;
        px += w * (M[o] * x + M[o + 1] * y + M[o + 2] * z + M[o + 3]);
        py += w * (M[o + 4] * x + M[o + 5] * y + M[o + 6] * z + M[o + 7]);
        pz += w * (M[o + 8] * x + M[o + 9] * y + M[o + 10] * z + M[o + 11]);
        const s = Q[j] * ax + Q[j + 1] * ay + Q[j + 2] * az + Q[j + 3] * aw < 0 ? -w : w;
        qx += Q[j] * s; qy += Q[j + 1] * s; qz += Q[j + 2] * s; qw += Q[j + 3] * s;
      }
      P[i * 3] = px; P[i * 3 + 1] = py; P[i * 3 + 2] = pz;
      const l = 32767 / Math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw);
      O[i * 4] = qx * l; O[i * 4 + 1] = qy * l; O[i * 4 + 2] = qz * l; O[i * 4 + 3] = qw * l;
    }
    this.pos.needsUpdate = true;
    this.rot.needsUpdate = true;
  }
}
