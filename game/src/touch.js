// Fingers.  Stroke her to pet her, tap the grass and she goes there, drag to look around,
// pinch to come closer, flick a treat or the ball to throw it.
import * as THREE from 'three';
import { clamp } from './gracie/dog.js';
import { PEN_RADIUS } from './world.js';

const V = THREE.Vector3;
const a = new V(), b = new V(), c = new V(), d = new V(), oa = new V(), ba = new V();

/** First hit of a ray with a capsule, or -1. */
function capsule(o, r, pa, pb, rad) {
  ba.copy(pb).sub(pa);
  oa.copy(o).sub(pa);
  const baba = ba.dot(ba), bard = ba.dot(r), baoa = ba.dot(oa), rdoa = r.dot(oa), oaoa = oa.dot(oa);
  if (baba > 1e-8) {
    const A = baba - bard * bard, B = baba * rdoa - baoa * bard, C = baba * oaoa - baoa * baoa - rad * rad * baba, h = B * B - A * C;
    if (h < 0) return -1;
    const t = (-B - Math.sqrt(h)) / A, y = baoa + t * bard;
    if (y > 0 && y < baba) return t;
    if (y >= baba) oa.copy(o).sub(pb);
  }
  const B = r.dot(oa), h = B * B - (oa.dot(oa) - rad * rad);
  return h > 0 ? -B - Math.sqrt(h) : -1;
}

/** Touchable shapes that follow Gracie's bones. */
export class Shape {
  constructor(dog) {
    this.dog = dog;
    const n = dog.rig.n, sk = dog.skull0, P = (k, x = 0, y = 0, z = 0) => n[k].P0.clone().add(new V(x, y, z));
    const at = (v, x, y, z) => v.clone().add(new V(x, y, z));
    this.list = [
      ['nose', 'head', at(sk, 0, -0.058, 0.158), 'head', at(sk, 0, -0.058, 0.160), 0.034],
      ['muzzle', 'head', at(sk, 0, -0.045, 0.060), 'head', at(sk, 0, -0.066, 0.125), 0.066],
      ['head', 'head', at(sk, 0, 0.022, -0.030), 'head', at(sk, 0, 0.018, 0.022), 0.122],
      ['neck', 'neck1', P('neck1'), 'neck2', P('head', 0, -0.02, -0.01), 0.104],
      ['chest', 'chest', P('chest', 0, -0.075, 0.03), 'chest', P('neck1', 0, -0.075, 0.035), 0.118],
      ['trunk', 'hips', P('hips', 0, -0.040, 0), 'spine2', P('spine2', 0, -0.045, 0), 0.128],
      ['trunk', 'spine2', P('spine2', 0, -0.045, 0), 'chest', P('chest', 0, -0.045, 0.02), 0.130],
      ['rump', 'hips', P('hips', 0, -0.030, -0.030), 'hips', P('hips', 0, -0.030, -0.045), 0.124],
      ['tail', 'tail1', P('tail1', 0, 0.01, -0.02), 'tail3', P('tail3'), 0.050],
      ['tail', 'tail3', P('tail3'), 'tail5', P('tail5', 0, 0.05, 0.01), 0.062],
    ];
    for (const s of ['L', 'R']) {
      this.list.push(
        ['legs', 'arm1' + s, P('arm1' + s), 'arm2' + s, P('hand' + s), 0.050],
        ['paw' + s, 'hand' + s, P('hand' + s, 0, -0.02, 0), 'paw' + s, P('paw' + s, 0, 0.004, 0.034), 0.050],
        ['legs', 'thigh' + s, P('thigh' + s, 0, -0.03, 0), 'shin' + s, P('shin' + s, 0, 0, 0), 0.085],
        ['legs', 'shin' + s, P('shin' + s), 'foot' + s, P('foot' + s), 0.052],
        ['legs', 'foot' + s, P('foot' + s), 'hpaw' + s, P('hpaw' + s, 0, 0, 0.030), 0.048],
      );
    }
  }
  cast(ray) {
    const g = this.dog, r = g.rig;
    let best = null, near = 1e9;
    const test = (part, pa, pb, rad) => {
      const t = capsule(ray.origin, ray.direction, pa, pb, rad);
      if (t > 0 && t < near) { near = t; best = part; }
    };
    for (const [part, ka, ra, kb, rb, rad] of this.list) test(part, g.toWorld(r.point(ka, ra, a)), g.toWorld(r.point(kb, rb, b)), rad);
    for (const e of g.ears) test('ear' + e.s, g.toWorld(a.copy(e.a.P)), e.p[2], 0.062);
    if (!best) return null;
    const point = new V().copy(ray.direction).multiplyScalar(near).add(ray.origin);
    const local = g.toLocal(c.copy(point));
    let side = Math.sign(local.x) || 1;
    if (best === 'trunk') { // back or belly depends on which way that bit of her is facing
      const up = d.set(0, 1, 0).applyQuaternion(r.n.spine2.D);
      const rel = a.copy(local).sub(r.n.spine2.P).dot(up);
      best = rel < -0.10 ? 'belly' : 'back';
    } else if (best === 'chest' && g.roll.x > 0.5) best = 'belly';
    else if (best.startsWith('ear')) { side = best === 'earL' ? 1 : -1; best = 'ear'; }
    return { part: best, point, side, t: near };
  }
}

export class Touch {
  constructor(el, o) {
    Object.assign(this, o);
    this.el = el;
    this.shape = new Shape(this.dog);
    this.ray = new THREE.Raycaster();
    this.at = new Map();
    this.mode = null;
    this.hand = new V(0, -9, 0);
    this.dir = new V();
    this.on = 0;
    el.addEventListener('pointerdown', (e) => this.down(e));
    addEventListener('pointermove', (e) => this.move(e));
    addEventListener('pointerup', (e) => this.up(e));
    addEventListener('pointercancel', (e) => this.up(e, true));
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.view.zoom(Math.exp(e.deltaY * 0.0011)); }, { passive: false });
    for (const k of ['gesturestart', 'contextmenu', 'dblclick']) addEventListener(k, (e) => e.preventDefault());
    // some phones still pan or bounce the page unless touchmove is refused outright
    document.addEventListener('touchmove', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  }

  aim(x, y) {
    this.ray.setFromCamera({ x: (x / innerWidth) * 2 - 1, y: -(y / innerHeight) * 2 + 1 }, this.view.cam);
    return this.ray.ray;
  }
  ground(r) {
    if (r.direction.y > -0.02) return null;
    return new V().copy(r.direction).multiplyScalar(-r.origin.y / r.direction.y).add(r.origin);
  }
  /** Where something held under the finger is in the pen: level with her mouth, or on the grass. */
  carry(x, y) {
    const r = this.aim(x, y), cam = this.view.cam, n = a.set(0, 0, -1).applyQuaternion(cam.quaternion);
    let t = b.copy(this.dog.mouth).sub(r.origin).dot(n) / Math.max(0.1, r.direction.dot(n));
    t = clamp(t, 0.5, 5);
    const p = new V().copy(r.direction).multiplyScalar(t).add(r.origin);
    if (p.y < 0.03) { const g = this.ground(r); if (g) p.copy(g).setY(0.03); }
    const f = Math.hypot(p.x, p.z);
    if (f > 3.1) { p.x *= 3.1 / f; p.z *= 3.1 / f; }
    return p;
  }
  /** Finger speed (pixels a second) turned into a throw. */
  flick(p) {
    const s = p.trail, z = s[s.length - 1];
    let i = s.length - 1;
    while (i > 0 && z.t - s[i - 1].t < 90) i--;
    const o = s[i], dt = Math.max(0.016, (z.t - o.t) / 1000), cam = this.view.cam;
    const k = (2 * Math.tan((cam.fov * Math.PI) / 360) * this.view.dist) / innerHeight;
    const vx = ((z.x - o.x) / dt) * k, vy = (-(z.y - o.y) / dt) * k;
    if (performance.now() - z.t > 110) return new V();
    const right = a.set(1, 0, 0).applyQuaternion(cam.quaternion).setY(0).normalize();
    const away = b.set(0, 0, -1).applyQuaternion(cam.quaternion).setY(0).normalize();
    const v = new V().addScaledVector(right, vx * 0.85).addScaledVector(away, vy * 0.80);
    v.y = Math.abs(vy) * 0.38 + Math.min(1.2, Math.hypot(vx, vy) * 0.25);
    if (v.length() > 5.2) v.setLength(5.2);
    return v;
  }

  // ---------------------------------------------------------------- holding a treat (from the button)
  startTreat(e) {
    const p = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now(), trail: [], moved: 0, treat: true };
    this.track(p, e);
    this.at.set(p.id, p);
    this.treatFinger = p;
    this.treats.grab(this.carry(p.x, p.y - 46));
    this.sound.pop();
  }

  track(p, e) {
    p.trail.push({ x: e.clientX, y: e.clientY, t: performance.now() });
    if (p.trail.length > 12) p.trail.shift();
  }

  down(e) {
    this.first?.();
    const p = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now(), trail: [], moved: 0 };
    this.track(p, e);
    this.at.set(p.id, p);
    const free = [...this.at.values()].filter((q) => !q.treat);
    if (free.length === 2) {                                 // pinch
      this.finish();
      this.mode = 'pinch';
      this.pinch = { d: Math.hypot(free[0].x - free[1].x, free[0].y - free[1].y), x: (free[0].x + free[1].x) / 2, y: (free[0].y + free[1].y) / 2 };
      return;
    }
    if (free.length > 2) return;
    const r = this.aim(p.x, p.y), hit = this.shape.cast(r);
    // the ball is small, so be generous
    const toBall = this.ball.carried ? 9 : r.distanceToPoint(this.ball.pos), tb = a.copy(this.ball.pos).sub(r.origin).length();
    if (toBall < 0.075 && (!hit || tb < hit.t)) {
      this.mode = 'ball';
      this.ball.held = true;
      this.finger = p;
      return;
    }
    this.finger = p;
    if (hit) {
      this.mode = 'pet';
      this.hand.copy(hit.point);
      p.part = hit.part;
      this.brain.petStart(hit.part);
      this.setPet(hit, 0);
    } else this.mode = 'look';
  }

  setPet(hit, stroke) {
    const q = this.brain.pet;
    q.part = hit.part;
    q.side = hit.side;
    q.pos.copy(hit.point);
    q.stroke = stroke;
  }

  move(e) {
    const p = this.at.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    p.moved += Math.hypot(dx, dy);
    this.track(p, e);
    if (p.treat) return;
    if (this.mode === 'look') { if (p.moved > 6) { this.view.orbit(dx, dy); if (p.moved > 60) this.did?.('look'); } }
    else if (this.mode === 'pinch') {
      const f = [...this.at.values()].filter((q) => !q.treat);
      if (f.length < 2) return;
      const D = Math.hypot(f[0].x - f[1].x, f[0].y - f[1].y), x = (f[0].x + f[1].x) / 2, y = (f[0].y + f[1].y) / 2;
      this.view.zoom(this.pinch.d / Math.max(30, D));
      this.view.orbit(x - this.pinch.x, y - this.pinch.y);
      Object.assign(this.pinch, { d: D, x, y });
    }
  }

  up(e, cancelled) {
    const p = this.at.get(e.pointerId);
    if (!p) return;
    this.at.delete(p.id);
    this.sound.unlock();                                     // iOS only counts the end of a touch
    if (p.treat) {
      this.treatFinger = null;
      const tapped = p.moved < 14 && performance.now() - p.t0 < 420;
      if (!this.treats.held) { this.did?.('treat'); return; } // she already took it
      if (tapped) { this.treats.remove(this.treats.held); this.tossTreat(); } else {
        const v = this.flick(p);
        this.treats.release(v);
        if (v.length() > 1) this.sound.whoosh();
      }
      this.did?.('treat');
      return;
    }
    const quick = !cancelled && p.moved < 12 && performance.now() - p.t0 < 350;
    if (this.mode === 'ball' && p === this.finger) {
      const v = this.flick(p);
      this.ball.throw(quick || v.length() < 0.4 ? new V(0, 0.5, 0) : v);
      if (v.length() > 1) this.sound.whoosh();
    } else if (this.mode === 'look' && quick && p === this.finger) {
      const g = this.ground(this.aim(p.x, p.y));
      if (g) {
        const k = Math.min(1, PEN_RADIUS / Math.max(0.01, Math.hypot(g.x, g.z)));
        if (k > 0.6) {
          g.multiplyScalar(k);
          this.fx.tap(g.x, g.z, Math.atan2(g.x - this.dog.pos.x, g.z - this.dog.pos.z) + Math.PI);
          this.brain.go(g.x, g.z);
          this.sound.pop();
          this.did?.('go');
        }
      }
    }
    const poke = this.mode === 'pet' && quick ? p.part : null;
    this.finish();
    if (poke) this.brain.poke(poke);
    if (this.at.size && [...this.at.values()].some((q) => !q.treat)) this.mode = 'spent'; // the other pinch finger
  }

  finish() {
    if (this.mode === 'pet') this.brain.petEnd();
    if (this.mode === 'ball') this.ball.held = false;
    this.mode = null;
  }

  /** A treat lobbed from your side of the pen to just in front of her. */
  tossTreat() {
    const g = this.dog, cam = this.view.cam, from = new V(0.16, -0.22, -0.9).applyQuaternion(cam.quaternion).add(cam.position);
    const toMe = Math.atan2(cam.position.x - g.pos.x, cam.position.z - g.pos.z) + (Math.random() - 0.5) * 1.5, r = 0.75 + Math.random() * 0.45;
    const to = new V(g.pos.x + Math.sin(toMe) * r, 0, g.pos.z + Math.cos(toMe) * r), k = Math.min(1, 2.7 / Math.max(0.01, Math.hypot(to.x, to.z)));
    this.treats.toss(from, to.multiplyScalar(k));
    this.sound.whoosh();
  }

  update(dt) {
    // carried things follow the finger, just above it so it is never hidden
    if (this.treatFinger && this.treats.held) this.treats.held.pos.lerp(this.carry(this.treatFinger.x, this.treatFinger.y - 46), 1 - Math.exp(-24 * dt));
    if (this.mode === 'ball' && this.ball.held) this.ball.pos.lerp(this.carry(this.finger.x, this.finger.y - 30), 1 - Math.exp(-24 * dt));

    let on = 0, stroke = 0;
    if (this.mode === 'pet') {
      const hit = this.shape.cast(this.aim(this.finger.x, this.finger.y));
      if (hit) {
        on = 1;
        const was = c.copy(this.hand);
        this.hand.lerp(hit.point, 1 - Math.exp(-22 * dt));
        was.sub(this.hand).negate();
        const sp = was.length() / Math.max(dt, 1e-3);
        stroke = Math.min(1, sp * 2.2);
        if (sp > 0.03) this.dir.lerp(was.normalize().multiplyScalar(clamp(sp * 3, 0.3, 1)), 1 - Math.exp(-12 * dt));
        this.strokeAvg = (this.strokeAvg ?? 0) * Math.exp(-5 * dt) + stroke * (1 - Math.exp(-5 * dt));
        this.setPet(hit, this.strokeAvg);
        this.brain.pet.on = true;
        this.rub = (this.rub ?? 0) + sp * dt;
        if (this.rub > 0.12) { this.rub = 0; if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(7); }
        if (this.brain.pet.total > 1.2) this.did?.('pet');
      } else this.brain.pet.stroke = 0;
    }
    if (!on) this.dir.multiplyScalar(Math.exp(-6 * dt));
    this.on += (on - this.on) * (1 - Math.exp(-(on ? 16 : 5) * dt));
    const u = this.dog.model.shared;
    u.uHand.value.set(this.hand.x, this.hand.y, this.hand.z, 0.095);
    u.uHandDir.value.copy(this.dir);
    u.uHandOn.value = this.on;
  }
}
