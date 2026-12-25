// Things that fly through the air in the pen: biscuits and the ball.
import * as THREE from 'three';
import { clamp } from './gracie/dog.js';
import { BOWL } from './world.js';

const EDGE = 3.18;
const v = new THREE.Vector3();

/** Shared throwing physics: gravity, bounces, rolling, and the fence. */
function fly(o, dt, r, bounce, drag) {
  o.vel.y -= 9.4 * dt;
  o.pos.addScaledVector(o.vel, dt);
  let hit = false;
  if (o.pos.y < r) {
    o.pos.y = r;
    if (o.vel.y < -0.35) { hit = -o.vel.y; o.vel.y *= -bounce; } else o.vel.y = 0;
    const k = Math.exp(-drag * dt * (o.vel.y === 0 ? 1 : 2.2));
    o.vel.x *= k;
    o.vel.z *= k;
  }
  const d = Math.hypot(o.pos.x, o.pos.z);
  if (d > EDGE - r) {
    const nx = o.pos.x / d, nz = o.pos.z / d, out = o.vel.x * nx + o.vel.z * nz;
    o.pos.x = nx * (EDGE - r);
    o.pos.z = nz * (EDGE - r);
    if (out > 0) { o.vel.x -= nx * out * 1.55; o.vel.z -= nz * out * 1.55; hit = hit || out; }
  }
  const bx = o.pos.x - BOWL.x, bz = o.pos.z - BOWL.z, b = Math.hypot(bx, bz);
  if (b < BOWL.r + r && o.pos.y < 0.09) {
    o.pos.x = BOWL.x + (bx / b) * (BOWL.r + r);
    o.pos.z = BOWL.z + (bz / b) * (BOWL.r + r);
    o.vel.x *= -0.3;
    o.vel.z *= -0.3;
  }
  return hit;
}

export class Treats {
  constructor(scene, mesh, sound) {
    this.scene = scene;
    this.mesh = mesh;
    this.sound = sound;
    this.list = [];
    this.held = null;
  }
  make(pos) {
    const m = this.mesh.clone();
    m.scale.setScalar(1.35);
    this.scene.add(m);
    const t = { mesh: m, pos: pos.clone(), vel: new THREE.Vector3(), spin: new THREE.Vector3(), state: 'fly', age: 0 };
    this.list.push(t);
    if (this.list.length > 7) this.remove(this.list.find((q) => q !== this.held));
    return t;
  }
  grab(pos) {
    this.held = this.make(pos);
    this.held.state = 'held';
    return this.held;
  }
  release(vel) {
    const t = this.held;
    if (!t) return null;
    this.held = null;
    t.state = 'fly';
    t.age = 0;
    t.vel.copy(vel);
    t.spin.set((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 10).multiplyScalar(clamp(vel.length() / 2, 0.15, 1));
    return t;
  }
  /** Lob one from `a` so that it lands at `b`. */
  toss(a, b, time = 0.72) {
    const t = this.make(a);
    t.vel.set((b.x - a.x) / time, (0.012 - a.y) / time + 4.7 * time, (b.z - a.z) / time);
    t.spin.set(7, 3, 5);
    return t;
  }
  remove(t) {
    if (!t) return;
    t.state = 'eaten';
    t.mesh.removeFromParent();
    this.list = this.list.filter((q) => q !== t);
    if (this.held === t) this.held = null;
  }
  /** The treat she would go for next. */
  best(p) {
    let b = null, d = 1e9;
    for (const t of this.list) {
      if (t.state === 'held' || t.state === 'eaten') continue;
      const k = Math.hypot(t.pos.x - p.x, t.pos.z - p.z);
      if (k < d) { d = k; b = t; }
    }
    return b;
  }
  update(dt) {
    for (const t of this.list) {
      t.age += dt;
      if (t.state === 'fly') {
        const hit = fly(t, dt, 0.009, 0.32, 5);
        if (hit) { t.spin.multiplyScalar(0.4); if (hit > 0.8) this.sound?.tick(); }
        t.mesh.rotation.x += t.spin.x * dt;
        t.mesh.rotation.y += t.spin.y * dt;
        t.mesh.rotation.z += t.spin.z * dt;
        if (t.pos.y < 0.012 && t.vel.lengthSq() < 0.02) t.state = 'ground';
      } else if (t.state === 'ground') {
        t.mesh.rotation.x += (0 - t.mesh.rotation.x) * Math.min(1, dt * 14);
        t.mesh.rotation.z += (0 - t.mesh.rotation.z) * Math.min(1, dt * 14);
        t.pos.y = 0.020; // resting on top of the grass
      } else if (t.state === 'held') {
        t.mesh.rotation.set(1.15, Math.sin(t.age * 2.2) * 0.25, 0.5 + Math.sin(t.age * 3.1) * 0.06);
      }
      t.mesh.position.copy(t.pos);
    }
  }
}

export class Ball {
  constructor(mesh, sound) {
    this.mesh = mesh;
    this.sound = sound;
    this.r = 0.034;
    this.pos = new THREE.Vector3(-0.95, this.r, 0.35);
    this.vel = new THREE.Vector3();
    this.held = false;      // by you
    this.carried = false;   // by her
    this.fresh = 0;         // seconds since you last threw it
  }
  throw(vel) {
    this.held = false;
    this.vel.copy(vel);
    this.fresh = 6;
  }
  update(dt, dog) {
    this.fresh = Math.max(0, this.fresh - dt);
    if (this.carried) {
      this.pos.copy(dog.mouth);
      this.pos.y -= 0.004;
      this.vel.set(0, 0, 0);
    } else if (!this.held) {
      const hit = fly(this, dt, this.r, 0.62, 1.15);
      if (hit > 0.7) this.sound?.bounce(clamp(hit / 4, 0.1, 1));
      // she nudges it as she trots past
      for (const f of dog.feet) {
        const dx = this.pos.x - f.P.x, dz = this.pos.z - f.P.z, d = Math.hypot(dx, dz);
        if (d < 0.07 && this.pos.y < 0.08) {
          const k = (0.07 - d) / 0.07;
          this.vel.x += (dx / (d + 1e-3)) * k * 0.9 + Math.sin(dog.yaw) * dog.speed * k * 0.4;
          this.vel.z += (dz / (d + 1e-3)) * k * 0.9 + Math.cos(dog.yaw) * dog.speed * k * 0.4;
        }
      }
      // rolling
      v.set(this.vel.z, 0, -this.vel.x);
      const w = v.length();
      if (w > 1e-3) this.mesh.rotateOnWorldAxis(v.multiplyScalar(1 / w), (w * dt) / this.r);
    }
    this.mesh.position.copy(this.pos);
  }
  get moving() { return this.vel.lengthSq() > 0.05 || this.pos.y > this.r + 0.05; }
}
