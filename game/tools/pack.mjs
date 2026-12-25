// Shrinks the Blender exports (.glb) into compact .pack files for the game.
//   positions 16-bit, normals / colours / weights 8-bit, everything delta-coded and gzipped
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const MAXV = { 5121: 255, 5123: 65535 };

function readGlb(file) {
  const b = fs.readFileSync(file), n = b.readUInt32LE(12), json = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n);
  const get = (i) => {
    const a = json.accessors[i], v = json.bufferViews[a.bufferView], T = TYPES[a.componentType], k = SIZE[a.type];
    const off = bin.byteOffset + (v.byteOffset || 0) + (a.byteOffset || 0), step = v.byteStride || k * T.BYTES_PER_ELEMENT;
    const out = new Float64Array(a.count * k), dv = new DataView(bin.buffer);
    const rd = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[a.componentType];
    for (let r = 0; r < a.count; r++) for (let c = 0; c < k; c++) out[r * k + c] = dv[rd](off + r * step + c * T.BYTES_PER_ELEMENT, true) / (a.normalized ? MAXV[a.componentType] : 1);
    return { data: out, k, n: a.count };
  };
  return { json, get };
}

export function pack(src, dst) {
  const { json, get } = readGlb(src), chunks = [], head = { meshes: [] };
  let at = 0;
  // one component after another, each value stored as the difference from the last: gzip loves it
  const put = (vals, k, bits, lo, hi) => {
    const n = vals.length / k, top = 2 ** bits - 1, bytes = bits / 8, out = Buffer.alloc(vals.length * bytes);
    let o = 0;
    for (let c = 0; c < k; c++) {
      let prev = 0;
      const col = new Uint16Array(n);
      for (let i = 0; i < n; i++) {
        const q = Math.round(Math.min(1, Math.max(0, (vals[i * k + c] - lo[c]) / (hi[c] - lo[c] || 1))) * top);
        col[i] = (q - prev) & top;
        prev = q;
      }
      if (bytes === 2) { for (let i = 0; i < n; i++) out[o + i] = col[i] & 255; for (let i = 0; i < n; i++) out[o + n + i] = col[i] >> 8; } else for (let i = 0; i < n; i++) out[o + i] = col[i];
      o += n * bytes;
    }
    chunks.push(out);
    const d = { at, n, k, bits, lo: lo.map((v) => +v.toPrecision(7)), hi: hi.map((v) => +v.toPrecision(7)) };
    at += out.length;
    return d;
  };
  const range = (v, k) => {
    const lo = Array(k).fill(Infinity), hi = Array(k).fill(-Infinity);
    v.forEach((x, i) => { lo[i % k] = Math.min(lo[i % k], x); hi[i % k] = Math.max(hi[i % k], x); });
    return [lo, hi];
  };
  const fixed = (k, lo, hi) => [Array(k).fill(lo), Array(k).fill(hi)];

  for (const node of json.nodes) {
    if (node.mesh === undefined) continue;
    const m = json.meshes[node.mesh], p = m.primitives[0], A = {}, name = m.name.replace(/\.\d+$/, '');
    const skinned = p.attributes.JOINTS_0 !== undefined;
    const add = (key, attr, bits, rng, map = (x) => x) => {
      if (p.attributes[attr] === undefined) return;
      const { data, k } = get(p.attributes[attr]), v = Array.from(data, map);
      A[key] = put(v, k, bits, ...(rng ? rng(k) : range(v, k)));
    };
    add('position', 'POSITION', 16);
    add('normal', 'NORMAL', 8, (k) => fixed(k, -1, 1));
    add('color', 'COLOR_0', 8, (k) => fixed(k, 0, 1), Math.sqrt);           // square-root keeps dark tones smooth
    if (['GracieFur', 'GracieLocks'].includes(name)) {
      add('_fur', '_FUR', name === 'GracieFur' ? 8 : 8);
      add('_comb', '_COMB', 8, (k) => fixed(k, -1, 1));
    }
    if (['GracieLocks', 'GracieEyes', 'Leaves', 'Blanket'].includes(name)) add('uv', 'TEXCOORD_0', 16);
    if (skinned) {
      add('skinIndex', 'JOINTS_0', 8, (k) => fixed(k, 0, 255));
      add('skinWeight', 'WEIGHTS_0', 8, (k) => fixed(k, 0, 1));
    }
    const idx = get(p.indices).data, big = A.position.n > 65535;
    const z = Buffer.alloc(idx.length * 3);                                 // zig-zag deltas, split into byte planes
    let prev = 0;
    idx.forEach((v, i) => { const d = v - prev, q = d >= 0 ? d * 2 : -d * 2 - 1; z[i] = q & 255; z[idx.length + i] = (q >> 8) & 255; z[idx.length * 2 + i] = q >> 16; prev = v; });
    chunks.push(z);
    head.meshes.push({ name, at: node.translation || [0, 0, 0], rot: node.rotation || [0, 0, 0, 1], attrs: A, index: { at, n: idx.length, big } });
    at += z.length;
  }
  if (json.skins) {
    const s = json.skins[0], ib = get(s.inverseBindMatrices).data, parent = {};
    json.nodes.forEach((n, i) => (n.children || []).forEach((c) => (parent[c] = i)));
    const f = (v) => +v.toPrecision(7);
    head.bones = s.joints.map((j, i) => {
      const n = json.nodes[j];
      return { name: n.name.replace(/[[\].:/]/g, ''), up: s.joints.indexOf(parent[j]), t: (n.translation || [0, 0, 0]).map(f), r: (n.rotation || [0, 0, 0, 1]).map(f), ib: Array.from(ib.subarray(i * 16, i * 16 + 16), f) };
    });
  }
  const h = Buffer.from(JSON.stringify(head)), len = Buffer.alloc(4);
  len.writeUInt32LE(h.length);
  const out = zlib.gzipSync(Buffer.concat([len, h, ...chunks]), { level: 9 });
  fs.writeFileSync(dst, out);
  return `${path.basename(src)} ${(fs.statSync(src).size / 1024) | 0} KB -> ${path.basename(dst)} ${(out.length / 1024) | 0} KB`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../assets');
  for (const n of ['gracie', 'pen']) console.log(pack(path.join(dir, `${n}.glb`), path.join(dir, `${n}.pack`)));
}
