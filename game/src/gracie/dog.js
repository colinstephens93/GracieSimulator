// Gracie as a living body: walking, balancing, looking, breathing, wagging.
// What she decides to do lives in brain.js; this file only knows how to move.
import { Quaternion, Vector3 } from 'three';
import { KEYS, blendPose } from './poses.js';
import { Rig, X, Y, Z, eulerYXZ } from './rig.js';

export const D2R = Math.PI / 180;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const ease = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
export const wrap = (a) => { a = (a + Math.PI) % (Math.PI * 2); return (a < 0 ? a + Math.PI * 2 : a) - Math.PI; };
const fract = (x) => x - Math.floor(x);

/** Critically damped spring: moves like something with weight, never overshoots. */
export class Spring {
  constructor(x = 0, speed = 8) { this.x = x; this.v = 0; this.to = x; this.w = speed; }
  step(dt) {
    const w = this.w, f = 1 + 2 * dt * w, k = dt * w * w, d = 1 / (f + dt * k);
    const x = (f * this.x + dt * this.v + dt * k * this.to) * d;
    this.v = (this.v + k * (this.to - this.x)) * d;
    return (this.x = x);
  }
}

// footfall order.  Walking: left hind, left front, right hind, right front.
// Trotting: diagonal pairs.  Running: hind pair pushes, front pair catches.
const FEET = [
  { s: 1, front: false, gait: [0.00, 0.0, 0.00], bones: ['thighL', 'shinL', 'footL', 'hpawL'] },
  { s: 1, front: true, gait: [0.25, 0.5, 0.56], bones: ['arm1L', 'arm2L', 'handL', 'pawL'], scap: 'shoulderL' },
  { s: -1, front: false, gait: [0.50, 0.5, 0.13], bones: ['thighR', 'shinR', 'footR', 'hpawR'] },
  { s: -1, front: true, gait: [0.75, 1.0, 0.70], bones: ['arm1R', 'arm2R', 'handR', 'pawR'], scap: 'shoulderR' },
];

const v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), v4 = new Vector3(), v5 = new Vector3();
const q1 = new Quaternion(), q2 = new Quaternion(), q3 = new Quaternion(), qi = new Quaternion();

export class Dog {
  constructor(model) {
    this.model = model;
    this.group = model.group;
    this.rig = new Rig(model.skeleton, model.group);
    this.pose = {};
    this.time = 0;

    // where she is
    this.pos = new Vector3();
    this.yaw = 0;
    this.speed = 0;
    this.turnRate = 0;
    this.goal = null;        // { x, z, speed, near, face, back }
    this.obstacles = [];     // { x, z, r }
    this.phase = 0;
    this.moving = 0;         // 0..1, how much of the gait is showing
    this.trot = this.run = 0;
    this.cycle = 0.72;
    this.duty = 0.64;

    // posture: hind and front quarters fold separately
    this.hind = new Spring(0, 6.5);
    this.front = new Spring(0, 6.5);
    this.roll = new Spring(0, 4.2);      // 0 upright .. 1 flat on her back
    this.rollSide = 1;
    this.nap = new Spring(0, 2.6);       // chin on the ground
    this.crouch = new Spring(0, 7);      // extra bend in the legs
    this.hop = 0;                        // metres off the ground

    // head
    this.look = null;                    // world point she is looking at
    this.lookSpeed = 7;
    this.headYaw = new Spring(0, 7);
    this.headPitch = new Spring(0, 7);
    this.tilt = new Spring(0, 6);
    this.nod = 0;                        // extra head pitch, radians
    this.sway = 0;                       // extra head yaw
    this.reachTo = new Vector3();        // where the mouth should go (world)
    this.reach = new Spring(0, 7);
    this.shake = 0;                      // 0..1 wet-dog shake
    this.lean = new Spring(0, 5);        // leaning into a hand, + = to her left
    this.press = new Spring(0, 7);       // pushing up into a hand
    this.stretch = 0;

    // face
    this.jaw = new Spring(0, 16);
    this.tongue = new Spring(0, 9);
    this.eyesOpen = new Spring(1, 16);
    this.squint = new Spring(0, 7);
    this.earPerk = new Spring(0, 8);
    this.blinkIn = 1.5;
    this.blink = 0;
    this.panting = 0;
    this.pant = 0;

    // tail
    this.wag = new Spring(0.35, 3);      // how hard
    this.wagPhase = 0;
    this.tailUp = new Spring(0, 4);
    this.breath = 0;
    this.breathRate = 1.6;

    this.pawLift = [new Spring(0, 9), new Spring(0, 9)];  // left / right paw offered
    this.kick = 0;                       // happy leg kicking on her back

    blendPose(this.pose, 0, 0);
    this.feet = FEET.map((f) => {
      const home = this.home(f, new Vector3());
      return { ...f, home, P: home.clone(), from: home.clone(), swing: false, u: 0, dur: 0.24, lift: 0, up: 0, yaw: 0, fromYaw: 0, last: 0, flex: 0 };
    });
    const n = this.rig.n;
    this.mouth0 = n.tongue3.P0.clone().add(new Vector3(0, 0.004, 0.030));
    this.skull0 = n.eyeL.P0.clone().setX(0).add(new Vector3(0, 0, -0.045));
    this.tailBase0 = n.tail1.P0.clone();
    this.ears = ['L', 'R'].map((s) => this.makeEar(s));
    this.mouth = this.mouth0.clone();    // world positions, refreshed every frame
    this.headPos = this.skull0.clone();
    this.solve(0);
    this.settle();
  }

  // ------------------------------------------------------------------ helpers
  home(f, out) {
    const p = this.pose;
    return f.front ? out.set(p.fx * f.s, p.fy, p.fz) : out.set(p.bx * f.s, p.by, p.bz);
  }
  toWorld(v) { return v.applyAxisAngle(Y, this.yaw).add(this.pos); }
  toLocal(v) { return v.sub(this.pos).applyAxisAngle(Y, -this.yaw); }
  get upright() { return this.hind.x < 0.12 && this.front.x < 0.12 && this.roll.x < 0.05; }
  get posture() {
    if (this.roll.to > 0.5) return 'belly';
    if (this.front.to > 0.5) return this.hind.to > 0.5 ? 'lie' : 'bow';
    return this.hind.to > 0.5 ? 'sit' : 'stand';
  }
  settled() { return Math.abs(this.hind.x - this.hind.to) + Math.abs(this.front.x - this.front.to) + Math.abs(this.roll.x - this.roll.to) < 0.06; }

  setPosture(name) {
    const t = { stand: [0, 0, 0], sit: [1, 0, 0], lie: [1, 1, 0], bow: [0, 1, 0], belly: [1, 1, 1] }[name];
    [this.hind.to, this.front.to, this.roll.to] = t;
    if (name !== 'stand') this.goal = null;
  }

  /** Put her somewhere instantly, feet under her. */
  teleport(x, z, yaw = 0) {
    this.pos.set(x, 0, z);
    this.yaw = yaw;
    this.settle();
  }
  settle() {
    for (const f of this.feet) {
      this.toWorld(this.home(f, f.P));
      f.home.copy(this.home(f, v1));
      f.swing = false;
      f.up = 0;
      f.yaw = this.yaw;
    }
    this.solve(0);
    for (const e of this.ears) this.resetEar(e);
  }

  // ------------------------------------------------------------------ frame
  update(dt) {
    dt = clamp(dt, 0, 0.05);
    this.time += dt;
    this.locomote(dt);

    // going down: hips first, then the elbows.  Getting up: front first.
    const down = this.hind.to > 0.5 && this.front.to > 0.5;
    const rising = this.hind.to < 0.5 && this.front.to < 0.5;
    const over = this.roll.x > 0.30 && this.roll.to < 0.5; // right way up first, then the legs
    this.hind.step(over ? 0 : rising && this.front.x > 0.35 ? dt * 0.25 : dt);
    this.front.step(over ? 0 : down && this.hind.x < 0.55 ? dt * 0.2 : dt);
    if (this.roll.to > 0.5 && this.front.x < 0.8) this.roll.step(0); else this.roll.step(dt);
    for (const s of [this.nap, this.crouch, this.tilt, this.reach, this.lean, this.press, this.jaw, this.tongue,
      this.eyesOpen, this.squint, this.earPerk, this.wag, this.tailUp, this.pawLift[0], this.pawLift[1]]) s.step(dt);

    blendPose(this.pose, clamp(this.hind.x, 0, 1), clamp(this.front.x, 0, 1));
    this.stepFeet(dt);
    this.solve(dt);
  }

  // ------------------------------------------------------------------ getting around
  locomote(dt) {
    const g = this.goal;
    let want = 0, turn = 0;
    if (g && this.upright) {
      const dx = g.x - this.pos.x, dz = g.z - this.pos.z, d = Math.hypot(dx, dz);
      const near = g.near ?? 0.04;
      if (d > near) {
        const diff = wrap(Math.atan2(dx, dz) - this.yaw);
        const slow = clamp((d - near) / (0.12 + g.speed * 0.30), 0.12, 1);
        want = g.speed * slow * smooth(1.15 - Math.abs(diff) / 1.5);
        // close to the goal a big turn means she would orbit it, so pivot instead
        turn = clamp(diff * 4.5, -3.4, 3.4) * lerp(1, 0.85, clamp(this.speed, 0, 1));
      } else if (g.back || (g.face !== undefined && Math.abs(wrap(g.face - this.yaw)) > 0.06)) {
        turn = clamp(wrap(g.face - this.yaw) * 4.5, -2.8, 2.8);
        want = -(g.back ?? 0);                                     // a few steps backwards
      } else if (Math.abs(this.speed) < 0.12) {
        this.goal = null;
        g.done?.();
      }
    }
    // steer round her water bowl
    for (const o of this.obstacles) {
      const dx = o.x - this.pos.x, dz = o.z - this.pos.z, d = Math.hypot(dx, dz), r = o.r + 0.17;
      if (d > r + 0.45 || this.speed < 0.1) continue;
      const side = wrap(Math.atan2(dx, dz) - this.yaw);
      if (Math.abs(side) < 1.2) turn += -(Math.sign(side) || 1) * (1 - clamp((d - r) / 0.45, 0, 1)) * 3.2;
      if (d < r) { this.pos.x -= (dx / d) * (r - d); this.pos.z -= (dz / d) * (r - d); }
    }
    const acc = Math.abs(want) > Math.abs(this.speed) ? 2.2 + Math.abs(want) : 4.5;
    this.speed += clamp(want - this.speed, -acc * dt, acc * dt);
    this.turnRate = ease(this.turnRate, turn, 9, dt);
    this.yaw = wrap(this.yaw + this.turnRate * dt);
    this.pos.x += Math.sin(this.yaw) * this.speed * dt;
    this.pos.z += Math.cos(this.yaw) * this.speed * dt;

    const out = Math.hypot(this.pos.x, this.pos.z);
    if (out > 2.95) { this.pos.x *= 2.95 / out; this.pos.z *= 2.95 / out; }

    const busy = Math.abs(this.speed) > 0.05 || Math.abs(this.turnRate) > 0.35;
    this.moving = ease(this.moving, busy && this.upright ? 1 : 0, 9, dt);
    // blend between the three gaits by speed
    const v = Math.abs(this.speed);
    this.trot = smooth((v - 0.62) / 0.35);
    this.run = smooth((v - 1.65) / 0.5);
    this.cycle = lerp(lerp(0.72, 0.50, this.trot), 0.37, this.run) * lerp(1.25, 1, clamp(v / 0.4, 0, 1));
    this.duty = lerp(lerp(0.64, 0.50, this.trot), 0.36, this.run);
    // never ask a leg to stretch further than it can: turning on the spot means quicker, smaller steps
    const pace = v + Math.abs(this.turnRate) * 0.20;
    this.cycle = clamp(0.30 / Math.max(0.05, pace * this.duty), 0.27, this.cycle);
    if (busy) this.phase += dt / this.cycle;
  }

  stepFeet(dt) {
    const walking = (Math.abs(this.speed) > 0.05 || Math.abs(this.turnRate) > 0.35) && this.upright;
    let swinging = 0;
    for (const f of this.feet) swinging += f.swing ? 1 : 0;
    const hop = this.hop > 0.004;

    for (const f of this.feet) {
      // when the posture changes, carry the paw along with it
      const h = this.home(f, v1);
      v2.copy(h).sub(f.home);
      f.home.copy(h);
      const shift = v2.length();
      if (shift > 1e-6) {
        v2.applyAxisAngle(Y, this.yaw);
        f.P.add(v2);
        f.from.add(v2);
      }
      const H = this.toWorld(v3.copy(h));
      const drift = Math.hypot(H.x - f.P.x, H.z - f.P.z);
      const off = f.gait[0] + (f.gait[1] - f.gait[0]) * this.trot;
      const phase = fract(this.phase - lerp(off, f.gait[2], this.run));

      if (walking) {
        // The gait clock says when each paw lifts, but once it is in the air it finishes the
        // step on its own time, so changing from walk to trot to run never strands a paw.
        const inSwing = phase >= this.duty;
        if (!inSwing) f.ready = true;
        const behind = drift > 0.21;
        if (!f.swing && ((inSwing && f.ready) || behind)) {
          f.swing = true;
          f.ready = false;
          f.u = 0;
          f.from.copy(f.P);
          f.fromYaw = f.yaw;
        }
        if (f.swing) {
          const air = Math.max(0.10, (1 - this.duty) * this.cycle);
          const s = (f.u = Math.min(1, f.u + dt / air));
          // land where the body will be half a stance from now
          const ahead = (1 - s) * air + this.duty * this.cycle * 0.5;
          const yaw = this.yaw + this.turnRate * ahead;
          const my = this.yaw + this.turnRate * ahead * 0.5;
          v4.copy(h).applyAxisAngle(Y, yaw).add(this.pos);
          v4.x += Math.sin(my) * this.speed * ahead;
          v4.z += Math.cos(my) * this.speed * ahead;
          const e = smooth(s);
          f.P.x = lerp(f.from.x, v4.x, e);
          f.P.z = lerp(f.from.z, v4.z, e);
          f.yaw = f.fromYaw + wrap(yaw - f.fromYaw) * e;
          const lift = (f.front ? 0.045 : 0.036) * lerp(0.75, 1.25, this.trot) * lerp(0.6, 1, clamp(Math.abs(this.speed) / 0.5, 0, 1)) + 0.02 * this.run;
          f.up = Math.sin(Math.PI * Math.pow(s, 0.85)) * lift;
          f.flex = Math.sin(Math.PI * Math.pow(s, 0.7));
          if (s >= 1) { f.swing = false; f.up = 0; this.onStep?.(f); }
        }
      } else if (f.swing) {
        // finish an interrupted or corrective step
        f.u = Math.min(1, f.u + dt / f.dur);
        const e = smooth(f.u);
        f.P.x = lerp(f.from.x, H.x, e);
        f.P.z = lerp(f.from.z, H.z, e);
        f.yaw = f.fromYaw + wrap(this.yaw - f.fromYaw) * e;
        f.up = Math.sin(Math.PI * f.u) * 0.022;
        f.flex = Math.sin(Math.PI * f.u) * 0.7;
        if (f.u >= 1) { f.swing = false; f.up = 0; }
      } else if (this.upright && !hop) {
        if ((drift > 0.030 || Math.abs(wrap(this.yaw - f.yaw)) > 0.25) && swinging < 1) {
          Object.assign(f, { swing: true, u: 0, dur: 0.20, fromYaw: f.yaw });
          f.from.copy(f.P);
          swinging++;
        }
      } else {
        // sitting or lying: paws slide home
        f.P.x = ease(f.P.x, H.x, 9, dt);
        f.P.z = ease(f.P.z, H.z, 9, dt);
        f.yaw += wrap(this.yaw - f.yaw) * (1 - Math.exp(-9 * dt));
      }
      if (!f.swing) {
        // a paw that is being carried lifts a little instead of dragging
        const drag = dt > 0 ? clamp((shift / dt) * 0.055, 0, 0.022) : 0;
        f.up = ease(f.up, drag, 14, dt);
        const late = walking ? smooth((phase / this.duty - 0.72) / 0.28) : 0;
        f.flex = ease(f.flex, late * -0.4, 20, dt); // heel lifts at the end of each stance
      }
      f.P.y = h.y;
    }
  }

  // ------------------------------------------------------------------ pose -> bones
  solve(dt) {
    const r = this.rig, n = r.n, p = this.pose, t = this.time;
    const m = this.moving, c = this.phase * Math.PI * 2;
    const walkAmt = m * (1 - this.run), runAmt = m * this.run;
    const roll = clamp(this.roll.x, 0, 1);
    const nap = this.nap.x * (1 - roll);
    const graze = this.reach.x;
    const wet = this.shake;

    // -- breathing
    const fast = this.panting;
    this.breath += dt * lerp(this.breathRate, 9, fast);
    const inhale = Math.sin(this.breath);
    if (this.model.shared.uBreath) this.model.shared.uBreath.value = inhale * lerp(0.0026, 0.0018, fast);

    // -- how far the feet have wandered from home: the body follows its feet
    let fz = 0, bz = 0, fx = 0, bx = 0;
    for (const f of this.feet) {
      const L = this.toLocal(v1.copy(f.P));
      f.L ||= new Vector3();
      f.L.copy(L);
      const h = f.home;
      if (f.front) { fz += (L.z - h.z) * 0.5; fx += (L.x - h.x) * 0.5; } else { bz += (L.z - h.z) * 0.5; bx += (L.x - h.x) * 0.5; }
    }
    const up = 1 - Math.max(this.hind.x, this.front.x);

    // -- hips
    const bob = Math.sin(c * 2 + 0.6) * lerp(0.0055, 0.0135, this.trot) * walkAmt + Math.sin(c + 0.4) * 0.024 * runAmt;
    const hips = n.hips;
    const reachLow = graze * this.reachDrop();
    hips.P.set(
      bx * 0.30 * up + this.lean.x * 0.030 + Math.sin(c) * 0.006 * walkAmt,
      hips.P0.y + p.hy + bob + this.hop - this.crouch.x * 0.035 - reachLow * 0.20 + Math.sin(t * 0.7) * 0.0012,
      hips.P0.z + p.hz + bz * 0.25 * up - this.stretch * 0.04,
    );
    const pitch = p.hp * D2R + reachLow * 1.9 + Math.sin(c + 1.9) * 0.13 * runAmt + this.crouch.x * 0.05;
    const bendYaw = clamp(this.turnRate * 0.13, -0.30, 0.30) * m;
    const wig = Math.sin(this.wagPhase) * this.wag.x;              // a wag that starts at the hips
    const wetA = Math.sin(t * 52) * wet;
    const rollZ = Math.sin(c + 0.5) * 0.045 * walkAmt - this.lean.x * 0.12 + wetA * 0.16;
    eulerYXZ(hips.D, pitch, -bendYaw * 0.6 + wig * 0.045 * (1 + this.hind.x) + Math.sin(c) * 0.035 * walkAmt, rollZ);

    // -- rolled on to her back: the whole trunk turns, staying in contact with the ground
    const B = q3.identity();
    let rolling = 0;
    if (roll > 0.001) {
      rolling = roll * 2.86 * this.rollSide;                      // 164 degrees
      const cy = hips.P0.y + p.hy - 0.030;                        // middle of the trunk
      const lift = Math.hypot(0.150 * Math.cos(rolling), 0.118 * Math.sin(rolling));
      B.setFromAxisAngle(Z, rolling + Math.sin(t * 5.2) * 0.05 * this.kick);
      v1.set(0, cy, 0);
      hips.P.sub(v1).applyQuaternion(B).add(v1);
      hips.P.y += lift - cy;
      hips.P.x -= Math.sin(rolling * 0.5) * 0.10;
      hips.D.premultiply(B);
      this.trunk = { cy, lift, x: -Math.sin(rolling * 0.5) * 0.10 };
    }

    // -- spine
    const flex = Math.sin(c + 0.2) * 0.17 * runAmt;
    const sy = bendYaw * 0.55 + Math.sin(c) * -0.03 * walkAmt - wig * 0.03;
    const back = this.kick * Math.sin(t * 5.2) * 0.10 * roll;
    r.bend('spine1', p.s1 * D2R + flex, sy + back, wetA * 0.10);
    r.bend('spine2', p.s2 * D2R - flex * 0.7, sy + back, -rollZ * 0.45 + Math.sin(t * 52 - 0.9) * wet * 0.14);
    r.bend('chest', p.ch * D2R - flex * 0.6 - reachLow * 0.5, sy * 0.8, -rollZ * 0.45 + Math.sin(t * 52 - 1.7) * wet * 0.14);
    const chestYaw = -bendYaw * 0.6 + sy * 2.8;

    this.solveHead(dt, { nap, roll, graze, wet, walkAmt, runAmt, c, chestYaw, B, inhale });
    this.solveLegs({ roll, B, wet });
    this.solveTail(dt, { roll });
    this.solveEars(dt);
    r.write();

    this.model.skin.update(r, this.pos, this.yaw);
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw;
    this.toWorld(r.point('jaw', this.mouth0, this.mouth));
    this.toWorld(r.point('head', this.skull0, this.headPos));
  }

  /** How much the front end must dip for the mouth to get to the reach target. */
  reachDrop() {
    const y = clamp(this.reachTo.y, 0, 0.4);
    return this.upright ? lerp(0.125, 0, clamp(y / 0.24, 0, 1)) : 0;
  }

  solveHead(dt, { nap, roll, graze, wet, walkAmt, runAmt, c, chestYaw, B, inhale }) {
    const r = this.rig, n = r.n, p = this.pose, t = this.time;
    // -- where to look
    let yaw = chestYaw * 0.8, pitch = 0;
    if (this.look) {
      const L = this.toLocal(v1.copy(this.look));
      const hp = n.head.P;
      const dx = L.x - hp.x, dy = L.y - (hp.y + 0.03), dz = L.z - hp.z;
      yaw = Math.atan2(dx, dz);
      // directly behind her?  keep turning the same way rather than flipping sides
      if (Math.abs(yaw) > 2.4 && Math.sign(yaw) !== Math.sign(this.headYaw.x || yaw)) yaw = Math.sign(this.headYaw.x) * 2.4;
      pitch = -Math.atan2(dy, Math.hypot(dx, dz));
    }
    const yMax = lerp(1.18, 0.95, this.hind.x * (1 - this.front.x));
    this.headYaw.w = this.headPitch.w = this.lookSpeed;
    this.headYaw.to = clamp(yaw, chestYaw - yMax, chestYaw + yMax) * (1 - nap * 0.75);
    this.headPitch.to = clamp(pitch, -0.75, 0.62) * (1 - nap);
    const hy = this.headYaw.step(dt) + this.sway + Math.sin(t * 52 - 2.6) * wet * 0.10;
    const nodGait = Math.sin(c * 2 + 1.4) * 0.030 * walkAmt + Math.sin(c + 2.2) * 0.07 * runAmt;
    let hx = this.headPitch.step(dt) + this.nod + nodGait - this.press.x * 0.22 + inhale * 0.006 + this.panting * Math.sin(this.breath) * 0.012;
    let hr = this.tilt.x + Math.sin(t * 52 - 2.6) * wet * 0.55 + this.lean.x * -0.18 - (hy - chestYaw) * 0.10;

    // -- neck carries about half of it
    const dy = hy - chestYaw;
    const nx = p.n1 * D2R, nx2 = p.n2 * D2R;
    const ex = hx * 0.30;
    const runLow = runAmt * 0.38 + this.trot * walkAmt * 0.05;
    r.bend('neck1', nx + ex + runLow + nap * 0.95 - this.press.x * 0.10, dy * 0.30, 0);
    r.bend('neck2', nx2 + ex + runLow * 0.3 + nap * 0.62 - this.press.x * 0.08, dy * 0.34, hr * 0.25);

    if (nap > 0.001) { hx = lerp(hx, 0.06, nap); hr = lerp(hr, 0.10 * this.rollSide, nap); }
    eulerYXZ(q1, hx, hy, hr);

    // -- mouth goes to a point: treats, sniffing, bowls
    if (graze > 0.001) {
      const M = this.toLocal(v5.copy(this.reachTo));
      // point the whole neck and head along the line to the target, the way a dog does
      const A = n.neck1.P, flat = Math.hypot(M.x - A.x, M.z - A.z);
      const far = clamp(Math.atan2(M.x - A.x, Math.max(0.05, M.z - A.z)), -1.1, 1.1);
      eulerYXZ(q2, clamp(Math.atan2(A.y - M.y, flat) * 0.95, -0.7, 1.0) + this.nod, far, this.tilt.x);
      q2.normalize();
      q1.slerp(q2, graze);
      v2.copy(this.mouth0).sub(n.head.P0).applyQuaternion(q2);
      M.sub(v2);                                                   // where the base of the skull must be
      // necks curve, they don't fold: if the target is too close, overshoot rather than kink
      const full = n.neck2.off.length() + n.head.off.length();
      v2.copy(M).sub(A);
      if (v2.length() < full * 0.95) M.copy(A).add(v2.setLength(full * 0.95));
      const a1 = this._n1 ||= new Quaternion(), a2 = this._n2 ||= new Quaternion();
      a1.copy(n.neck1.D);
      a2.copy(n.neck2.D);
      r.crane('neck1', 'neck2', 'head', M, v3.set(0, 1, 0.25));
      n.neck1.D.copy(a1.slerp(n.neck1.D, graze));
      r.place(n.neck2);
      n.neck2.D.copy(a2.slerp(n.neck2.D, graze));
    }
    if (roll > 0.001) {
      // on her back: head flopped sideways on the grass, still watching you
      const k = smooth(roll * 1.4), T0 = this.trunk;
      eulerYXZ(q2, hx * 0.4 - 0.10, hy * 0.5 - 0.30 * this.rollSide * k, 0);
      q2.premultiply(qi.setFromAxisAngle(Z, roll * 1.95 * this.rollSide + hr * 0.6 + Math.sin(t * 2.6) * 0.05 * this.kick));
      const a1 = this._n1 ||= new Quaternion(), a2 = this._n2 ||= new Quaternion();
      a1.copy(n.neck1.D);
      a2.copy(n.neck2.D);
      v2.set(T0.x - 0.035 * this.rollSide, 0.118 + inhale * 0.002, n.neck1.P.z + 0.150);
      r.crane('neck1', 'neck2', 'head', v2, v3.set(0, 1, 0.2));
      n.neck1.D.copy(a1.slerp(n.neck1.D, k));
      r.place(n.neck2);
      n.neck2.D.copy(a2.slerp(n.neck2.D, k));
      q1.slerp(q2, k);
    }
    r.orient('head', q1);

    // -- jaw, tongue
    this.panting = ease(this.panting, this.pant, 3, dt);
    const pantJaw = this.panting * (0.21 + 0.055 * Math.sin(this.breath));
    const jaw = Math.max(this.jaw.x, pantJaw) + 0.012;
    r.bend('jaw', clamp(jaw, 0, 0.85));
    const out = clamp(Math.max(this.tongue.x, this.panting * (0.82 + 0.12 * Math.sin(this.breath))), 0, 1);
    const tg = r.bend('tongue1', -out * 0.10);
    tg.P.add(v1.set(0, 0.002 + 0.003 * out, 0.034 * out).applyQuaternion(tg.parent.D));
    tg.moved = true;
    r.bend('tongue2', out * 0.38, 0, 0);
    r.bend('tongue3', out * 0.75 + this.panting * 0.10 * Math.sin(this.breath + 0.5), 0, 0);

    // -- eyes: blink, squint, and glance a little ahead of the head
    this.blinkIn -= dt;
    if (this.blinkIn < 0) { this.blinkIn = 1.6 + Math.random() * 3.8; this.blink = 1; }
    this.blink = Math.max(0, this.blink - dt * 6.5);
    const shut = Math.sin(clamp(this.blink, 0, 1) * Math.PI);
    const open = clamp(this.eyesOpen.x * (1 - shut) - nap * 1.1, 0, 1.15);
    const sq = this.squint.x;
    const upper = lerp(0.26, -0.57, open) + sq * 0.10;
    const lower = lerp(0.24, 0.44, open) - sq * 0.46;
    const gy = clamp((this.headYaw.to - this.headYaw.x) * 0.8, -0.30, 0.30);
    const gx = clamp((this.headPitch.to - this.headPitch.x) * 0.8, -0.22, 0.22);
    for (const s of ['L', 'R']) {
      r.bend('lidU' + s, upper + gx * 0.5);
      r.bend('lidD' + s, Math.max(lower, upper - 0.02) + gx * 0.2);
      r.bend('eye' + s, gx, gy);
    }
  }

  solveLegs({ roll, B, wet }) {
    const r = this.rig, p = this.pose, t = this.time;
    for (const f of this.feet) {
      const [a, b, c, d] = f.bones, s = f.s, fr = f.front;
      const yaw = wrap(f.yaw - this.yaw) * 0.8;
      const lift = fr ? clamp(this.pawLift[s > 0 ? 0 : 1].x, 0, 1.1) : 0;
      const flex = f.flex;
      const T = v1.copy(f.L);
      T.y = f.P.y + f.up + this.hop * 0.9;
      let midPitch = (fr ? p.fhp : p.bfp) * D2R, toePitch = (fr ? p.fpp : p.bpp) * D2R;
      if (flex > 0) { midPitch += flex * (fr ? 0.95 : 0.50); toePitch += flex * (fr ? 0.75 : 0.55); }
      else { midPitch += -flex * (fr ? 0.45 : 0.85); toePitch += -flex * 0.55; T.y += -flex * 0.016; }
      if (this.hop > 0.004) { const k = clamp(this.hop * 6, 0, 1); midPitch += k * 0.5; toePitch += k * 0.6; }

      // offering a paw
      if (lift > 0.001) {
        const wob = Math.sin(t * 7) * 0.012 * lift;
        v2.set(0.075 * s, lerp(0.10, 0.245, lift) + wob, 0.285);
        T.lerp(v2, smooth(lift));
        midPitch = lerp(midPitch, -0.55, smooth(lift));
        toePitch = lerp(toePitch, 0.45, smooth(lift));
      }

      eulerYXZ(q1, midPitch, yaw, 0);
      eulerYXZ(q2, toePitch, yaw, 0);
      const pole = v3;
      if (fr) pole.set((p.fel + lift * 0.1) * s, 0.10, -1); else pole.set(p.bkn * s, p.bku, 1);

      // on her back: legs fold up in the air, tied to the trunk
      if (roll > 0.001) {
        const k = smooth((roll - 0.05) / 0.75), T0 = this.trunk;
        const pad = Math.sin(t * (6.5 + s) + (fr ? 0 : 1.7) + s) * (0.008 + 0.030 * this.kick);
        v4.set((fr ? 0.085 : 0.120) * s, fr ? 0.075 + pad : 0.040 + pad, fr ? 0.225 + pad * 0.6 : -0.115 - pad);
        v4.y -= T0.cy; v4.applyQuaternion(B); v4.y += T0.lift; v4.x += T0.x;
        T.y -= T0.cy * 0; T.lerp(v4, k);
        eulerYXZ(qi, fr ? 1.15 : 0.55, 0, 0).premultiply(B);
        q1.slerp(qi, k);
        eulerYXZ(qi, fr ? 1.75 : 1.0, 0, 0).premultiply(B);
        q2.slerp(qi, k);
        v5.set((fr ? 0.35 : 0.9) * s, 0.0, fr ? -1 : 1).applyQuaternion(B);
        pole.lerp(v5, k);
      }

      // paw -> wrist or hock -> reach from the shoulder or hip
      const mid = r.n[c], paw = r.n[d];
      v2.copy(paw.off).applyQuaternion(q1);
      const target = v4.copy(T).sub(v2);
      if (fr) {
        const slide = p.fsc * D2R - clamp((f.L.z - f.home.z) * 1.5, -0.28, 0.28) - lift * 0.25;
        r.bend(f.scap, slide, 0, 0);
      }
      r.reach(a, b, c, target, pole);
      mid.D.copy(q1);
      r.place(paw);
      paw.D.copy(q2);
    }
  }

  solveTail(dt, { roll }) {
    const r = this.rig, p = this.pose;
    const w = clamp(this.wag.x, 0, 1.4);
    this.wagPhase += dt * lerp(5.5, 15.5, clamp(w, 0, 1));
    const up = this.tailUp.x;
    for (let i = 1; i <= 5; i++) {
      const lag = this.wagPhase - i * 0.62;
      const side = Math.sin(lag) * w * (i === 1 ? 0.42 : 0.24) + Math.sin(this.time * 0.9 - i * 0.5) * 0.02;
      const swing = -this.turnRate * 0.05 * this.moving;
      const pitch = p['t' + i] * D2R + up * (i === 1 ? 0.35 : 0.06) + this.moving * this.run * (i === 1 ? -0.45 : -0.10);
      r.bend('tail' + i, lerp(pitch, i === 1 ? -0.5 : -0.12, roll), side + swing, 0);
    }
  }

  // ------------------------------------------------------------------ floppy ears
  makeEar(s) {
    const n = this.rig.n, a = n['ear1' + s], b = n['ear2' + s], c = n['ear3' + s];
    const end = c.off.clone().multiplyScalar(0.95).add(new Vector3(0, -0.006, 0));
    return {
      s, a, b, c, end, len: [b.off.length(), c.off.length(), end.length()],
      p: [0, 1, 2].map(() => new Vector3()), q: [0, 1, 2].map(() => new Vector3()),
      rest: [b.P0.clone(), c.P0.clone(), c.P0.clone().add(end)],
    };
  }
  resetEar(e) {
    e.rest.forEach((R, i) => { this.toWorld(this.rig.point('head', R, e.p[i])); e.q[i].copy(e.p[i]); });
  }
  solveEars(dt) {
    const r = this.rig, steps = dt > 0 ? 2 : 0, h = dt / 2;
    const perk = this.earPerk.x;
    const skull = v5.copy(this.skull0).add(v1.set(0, 0.004, -0.010));
    r.point('head', skull, skull);
    this.toWorld(skull);
    const neck = this.toWorld(v4.copy(r.n.neck2.P));
    for (const e of this.ears) {
      r.place(e.a);
      const root = this.toWorld(v1.copy(e.a.P));
      for (let k = 0; k < steps; k++) {
        for (let i = 0; i < 3; i++) {
          const P = e.p[i], O = e.q[i];
          v2.copy(P).sub(O).multiplyScalar(Math.exp(-5.5 * h));
          if (v2.lengthSq() > 0.0036) v2.setLength(0.06);
          O.copy(P);
          P.add(v2);
          P.y -= 7.5 * h * h;
          // the skin at the base holds the ear in shape; the tip mostly just hangs
          this.toWorld(r.point('head', e.rest[i], v3));
          P.lerp(v3, 1 - Math.exp(-h * [70, 26, 12][i] * (1 + perk)));
          if (perk) P.y += perk * [0.010, 0.016, 0.014][i] * h * 30 * 0.12;
        }
        for (let it = 0; it < 2; it++) {
          let prev = root;
          for (let i = 0; i < 3; i++) {
            const P = e.p[i];
            for (const [C, R] of [[skull, 0.104], [neck, 0.088]]) {
              v2.copy(P).sub(C);
              const d = v2.length();
              if (d < R) P.addScaledVector(v2, (R - d) / Math.max(d, 1e-4));
            }
            if (P.y < 0.03) P.y = 0.03;
            v2.copy(P).sub(prev);
            P.copy(prev).add(v2.setLength(e.len[i]));
            prev = P;
          }
        }
      }
      let prev = root;
      const names = [e.a, e.b, e.c], kids = [e.b.off, e.c.off, e.end];
      for (let i = 0; i < 3; i++) {
        v2.copy(e.p[i]).sub(prev).applyAxisAngle(Y, -this.yaw);
        r.aim(names[i].name, kids[i], v2);
        prev = e.p[i];
      }
    }
  }
}

export { KEYS, X, Y, Z };
