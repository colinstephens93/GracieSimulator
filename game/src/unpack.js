// Opens the compact models written by tools/pack.mjs.
import * as THREE from 'three';
import { gunzipSync } from 'three/examples/jsm/libs/fflate.module.js';

export function unpack(bytes) {
  const b = gunzipSync(bytes), dv = new DataView(b.buffer, b.byteOffset), hl = dv.getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + hl))), base = 4 + hl;
  const meshes = {};
  for (const m of head.meshes) {
    const g = new THREE.BufferGeometry();
    for (const [name, { at, n, k, bits, lo, hi }] of Object.entries(m.attrs)) {
      const top = 2 ** bits - 1, whole = name === 'skinIndex', out = whole ? new Uint16Array(n * k) : new Float32Array(n * k);
      let o = base + at;
      for (let c = 0; c < k; c++) {
        const s = (hi[c] - lo[c]) / top;
        let q = 0;
        for (let i = 0; i < n; i++) {
          q = (q + (bits === 16 ? b[o + i] | (b[o + n + i] << 8) : b[o + i])) & top;
          let v = lo[c] + q * s;
          if (name === 'color') v *= v;
          out[i * k + c] = whole ? Math.round(v) : v;
        }
        o += n * (bits / 8);
      }
      if (name === 'skinWeight') // rounding may leave the four weights a hair off 1
        for (let i = 0; i < out.length; i += 4) { const t = out[i] + out[i + 1] + out[i + 2] + out[i + 3]; for (let j = 0; j < 4; j++) out[i + j] /= t; }
      g.setAttribute(name, new THREE.BufferAttribute(out, k));
    }
    const { at, n, big } = m.index, idx = big ? new Uint32Array(n) : new Uint16Array(n), o = base + at;
    let v = 0;
    for (let i = 0; i < n; i++) { const q = b[o + i] | (b[o + n + i] << 8) | (b[o + 2 * n + i] << 16); v += q & 1 ? -((q + 1) >> 1) : q >> 1; idx[i] = v; }
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    meshes[m.name] = { geometry: g, at: m.at, rot: m.rot };
  }
  let skeleton = null, root = null;
  if (head.bones) {
    const bones = head.bones.map((d) => {
      const n = new THREE.Bone();
      n.name = d.name;
      n.position.fromArray(d.t);
      n.quaternion.fromArray(d.r);
      return n;
    });
    head.bones.forEach((d, i) => { if (d.up >= 0) bones[d.up].add(bones[i]); else root = bones[i]; });
    root.updateMatrixWorld(true);
    skeleton = new THREE.Skeleton(bones, head.bones.map((d) => new THREE.Matrix4().fromArray(d.ib)));
  }
  return { meshes, skeleton, root };
}
