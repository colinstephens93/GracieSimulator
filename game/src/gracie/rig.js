// Gracie's body: turns a small set of pose numbers into 47 bone rotations.
//
// Everything is worked out in her own space (X = her left, Y = up, Z = forward) as
// rotations away from the standing rest pose, so no code here cares how the bones
// happen to be oriented in the Blender file.  Angles are radians.
//   pitch + = nose down     yaw + = towards her left     roll + = leaning to her right
import { Quaternion, Vector3 } from 'three';

const V = () => new Vector3();
const Q = () => new Quaternion();
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);

const qa = Q(), qb = Q(), qc = Q(), va = V(), vb = V(), vc = V(), vd = V(), ve = V(), vf = V(), vn = V(), vn0 = V();

export function eulerYXZ(out, pitch, yaw, roll) {
  out.setFromAxisAngle(Y, yaw);
  if (pitch) out.multiply(qa.setFromAxisAngle(X, pitch));
  if (roll) out.multiply(qa.setFromAxisAngle(Z, roll));
  return out;
}

// quaternion whose X axis is `dir` and whose Z axis is as close as possible to `n`
const m0 = V(), m1 = V(), m2 = V();
function frame(out, dir, n) {
  m0.copy(dir).normalize();
  m1.crossVectors(n, m0).normalize();
  m2.crossVectors(m0, m1);
  const m11 = m0.x, m21 = m0.y, m31 = m0.z, m12 = m1.x, m22 = m1.y, m32 = m1.z, m13 = m2.x, m23 = m2.y, m33 = m2.z;
  const t = m11 + m22 + m33;
  if (t > 0) {
    const s = 0.5 / Math.sqrt(t + 1);
    out.set((m32 - m23) * s, (m13 - m31) * s, (m21 - m12) * s, 0.25 / s);
  } else if (m11 > m22 && m11 > m33) {
    const s = 2 * Math.sqrt(1 + m11 - m22 - m33);
    out.set(0.25 * s, (m12 + m21) / s, (m13 + m31) / s, (m32 - m23) / s);
  } else if (m22 > m33) {
    const s = 2 * Math.sqrt(1 + m22 - m11 - m33);
    out.set((m12 + m21) / s, 0.25 * s, (m23 + m32) / s, (m13 - m31) / s);
  } else {
    const s = 2 * Math.sqrt(1 + m33 - m11 - m22);
    out.set((m13 + m31) / s, (m23 + m32) / s, 0.25 * s, (m21 - m12) / s);
  }
  return out;
}

export class Rig {
  constructor(skeleton, group) {
    group.updateMatrixWorld(true);
    const inv = group.matrixWorld.clone().invert();
    this.n = {};
    this.order = [];
    const visit = (bone, parent) => {
      const m = inv.clone().multiply(bone.matrixWorld);
      const node = { name: bone.name, bone, parent, P0: V(), Q0: Q(), off: V(), D: Q(), P: V() };
      m.decompose(node.P0, node.Q0, va);
      node.P.copy(node.P0);
      if (parent) node.off.copy(node.P0).sub(parent.P0);
      this.n[bone.name] = node;
      this.order.push(node);
      for (const c of bone.children) if (c.isBone) visit(c, node);
    };
    visit(skeleton.bones.find((b) => b.name === 'root'), null);
  }

  /** Position from the parent, given the parent's current pose. */
  place(node) {
    node.P.copy(node.off).applyQuaternion(node.parent.D).add(node.parent.P);
    return node;
  }

  /** Child rotation = parent's rotation followed by a bend about her own axes. */
  bend(name, pitch = 0, yaw = 0, roll = 0) {
    const k = this.place(this.n[name]);
    k.D.copy(k.parent.D).multiply(eulerYXZ(qb, pitch, yaw, roll));
    return k;
  }

  /** Absolute orientation in her own space. */
  orient(name, q) {
    const k = this.place(this.n[name]);
    k.D.copy(q);
    return k;
  }

  /**
   * Two-bone reach: upper + lower swing so that `end` lands on `target`, bending
   * towards `pole`.  Returns how far short it fell (metres).
   */
  reach(upperName, lowerName, endName, target, pole) {
    const u = this.place(this.n[upperName]), l = this.n[lowerName], e = this.n[endName];
    const l1 = l.off.length(), l2 = e.off.length();
    va.copy(target).sub(u.P);
    const want = va.length();
    const d = Math.min(Math.max(want, Math.abs(l1 - l2) + 1e-4), (l1 + l2) * 0.9995);
    va.multiplyScalar(1 / Math.max(want, 1e-6));                         // towards the target
    vb.copy(pole).addScaledVector(va, -pole.dot(va)).normalize();        // towards the bend
    const c = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
    const s = Math.sqrt(Math.max(0, 1 - c * c));
    vc.copy(va).multiplyScalar(l1 * c).addScaledVector(vb, l1 * s);      // upper bone
    vd.copy(va).multiplyScalar(d).sub(vc);                               // lower bone
    vn.crossVectors(vc, vd).normalize();
    vn0.crossVectors(l.off, e.off).normalize();
    u.D.copy(frame(qa, vc, vn)).multiply(frame(qb, l.off, vn0).invert());
    this.place(l);
    l.D.copy(frame(qa, vd, vn)).multiply(frame(qb, e.off, vn0).invert());
    this.place(e);
    return want - d;
  }

  /** Like `reach`, for a neck: swings each bone without ever twisting it. */
  crane(upperName, lowerName, endName, target, pole) {
    const u = this.place(this.n[upperName]), l = this.n[lowerName], e = this.n[endName];
    const l1 = l.off.length(), l2 = e.off.length();
    va.copy(target).sub(u.P);
    const d = Math.min(Math.max(va.length(), Math.abs(l1 - l2) + 1e-4), (l1 + l2) * 0.999);
    va.normalize();
    vb.copy(pole).addScaledVector(va, -pole.dot(va)).normalize();
    const c = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
    vc.copy(va).multiplyScalar(l1 * c).addScaledVector(vb, l1 * Math.sqrt(Math.max(0, 1 - c * c)));
    vd.copy(va).multiplyScalar(d).sub(vc);
    const first = ve.copy(vc), second = vf.copy(vd);
    this.aim(upperName, lowerName, first);
    this.aim(lowerName, endName, second);
    this.place(e);
  }

  /** Turn a bone so its child points along `dir`, twisting as little as possible. */
  aim(name, childName, dir) {
    const k = this.place(this.n[name]);
    va.copy(typeof childName === 'string' ? this.n[childName].off : childName).applyQuaternion(k.parent.D).normalize();
    vb.copy(dir).normalize();
    k.D.copy(qa.setFromUnitVectors(va, vb)).multiply(k.parent.D);
    return k;
  }

  /** Push the solved pose into the three.js bones. */
  write() {
    for (const k of this.order) {
      if (!k.parent) continue;
      qa.copy(k.parent.D).multiply(k.parent.Q0).invert();
      k.bone.quaternion.copy(qa).multiply(qb.copy(k.D).multiply(k.Q0));
      if (k.moved || k.name === 'hips') k.bone.position.copy(vf.copy(k.P).sub(k.parent.P).applyQuaternion(qa));
    }
  }

  /** A point fixed to a bone (given in rest-pose coordinates), in her current pose. */
  point(name, rest, out) {
    const k = this.n[name];
    return out.copy(rest).sub(k.P0).applyQuaternion(k.D).add(k.P);
  }
}

export { V, Q, X, Y, Z };
