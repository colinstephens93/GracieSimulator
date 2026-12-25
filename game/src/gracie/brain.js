// What Gracie wants to do, and how she feels about what you are doing.
//
// Behaviours are little scripts (generator functions): each `yield` waits one frame, so
// "walk to the bowl, drink, lick lips" reads exactly like that.  A new idea or a command
// from you interrupts whatever script is running and `tidy` relaxes her face and body.
import { Vector3 } from 'three';
import { BLANKET, BOWL, PEN_RADIUS } from '../world.js';
import { clamp, ease, lerp, wrap } from './dog.js';

const R = Math.random;
const rand = (a, b) => a + R() * (b - a);
const v = new Vector3();

export class Brain {
  constructor(dog, { eye, treats, ball, fx, sound }) {
    Object.assign(this, { dog, eye, treats, ball, fx, sound });
    this.dt = 0;
    this.t = 0;
    this.co = null;
    this.name = '';
    this.joy = 0.45;
    this.puff = 0;            // out of breath
    this.tired = 0.15;
    this.obey = 0;            // seconds she will keep doing what you asked
    this.idle = 2.5;          // seconds until she thinks of something herself
    this.pet = { on: false, part: '', time: 0, since: 9, stroke: 0, pos: new Vector3(), side: 1, total: 0 };
    this.gaze = { mode: 'you', left: 4, point: new Vector3() };
    this.focus = null;        // something specific to stare at
    this.lookV = new Vector3();
    this.heartIn = 0;
    this.lickIn = rand(6, 12);
  }

  // ------------------------------------------------------------------ running scripts
  run(name, script) {
    this.stop();
    this.name = name;
    this.co = script;
  }
  stop() {
    const c = this.co;
    this.co = null;
    this.name = '';
    c?.return?.();
    this.tidy();
  }
  tidy() {
    const d = this.dog;
    d.goal = null;
    d.reach.to = d.jaw.to = d.tongue.to = d.nap.to = d.crouch.to = d.tilt.to = d.earPerk.to = 0;
    d.pawLift[0].to = d.pawLift[1].to = 0;
    d.nod = d.sway = d.shake = d.kick = d.hop = d.stretch = 0;
    d.eyesOpen.to = 1;
    d.lookSpeed = 7;
    d.breathRate = 1.6;
    this.focus = null;
    if (this.ball.carried) { this.ball.carried = false; this.ball.vel.set(0, 0.2, 0); }
  }

  update(dt) {
    this.dt = dt;
    this.t += dt;
    this.obey = Math.max(0, this.obey - dt);
    const d = this.dog;

    // treats beat everything, except the treat she is already busy with
    if (this.name !== 'treat') {
      if (this.treats.held) this.run('treat', this.begForTreat());
      else if (this.treats.best(d.pos)) this.run('treat', this.getTreat());
    }
    if (this.name !== 'treat' && this.name !== 'ball' && this.ball.fresh > 0 && !this.pet.on && !this.ball.held) {
      this.ball.fresh = 0;
      this.run('ball', this.fetch());
    }
    if (this.co) {
      if (this.co.next().done) { this.co = null; this.name = ''; this.tidy(); this.idle = rand(2, 5); }
    } else if (!this.pet.on && this.pet.since > 1.5) {
      this.idle -= dt;
      if (this.idle <= 0) this.think();
    }
    this.feel(dt);
    this.lookAround(dt);
  }

  // ------------------------------------------------------------------ things you ask for
  sit() {
    const p = this.dog.posture;
    if (p === 'sit' && this.name !== 'treat') return this.stand();
    this.run('sit', this.doSit());
    this.obey = 26;
  }
  lie() {
    const p = this.dog.posture;
    if (p === 'lie' && this.name !== 'treat') return this.stand();
    this.run('lie', this.doLie());
    this.obey = 30;
  }
  stand() {
    this.run('stand', this.getUp());
    this.obey = 5;
  }
  come(x, z) {
    this.run('come', this.doCome(x, z));
    this.obey = 14;
  }
  go(x, z) {
    const r = Math.hypot(x, z), k = Math.min(1, PEN_RADIUS / Math.max(r, 1e-3));
    this.run('go', this.doGo(x * k, z * k));
    this.obey = 7;
  }

  // ------------------------------------------------------------------ small building blocks
  *wait(s) { while ((s -= this.dt) > 0) yield; }
  *settle(max = 3) { while (!this.dog.settled() && (max -= this.dt) > 0) yield; }
  *getUp() {
    const d = this.dog;
    if (d.posture !== 'stand' || !d.upright) {
      d.setPosture('stand');
      let t = 2.5;
      while (!d.upright && (t -= this.dt) > 0) yield;
    }
  }
  *walk(x, z, { speed = 0.55, near = 0.05, face } = {}) {
    yield* this.getUp();
    const d = this.dog;
    d.goal = { x, z, speed, near, face };
    let t = 12;
    while (d.goal && (t -= this.dt) > 0) yield;
    d.goal = null;
  }
  *turnTo(yaw) {
    const d = this.dog;
    if (Math.abs(wrap(yaw - d.yaw)) < 0.2) return;
    yield* this.walk(d.pos.x, d.pos.z, { near: 0.5, face: yaw });
  }
  /** Turn so you can see her face, unless you nearly can already. */
  *faceYou(slack = 0.95) {
    const a = wrap(this.yawTo(this.eye()) - this.dog.yaw);
    if (Math.abs(a) > slack) yield* this.turnTo(this.dog.yaw + a - Math.sign(a) * rand(0.15, 0.55));
  }
  yawTo(p) { return Math.atan2(p.x - this.dog.pos.x, p.z - this.dog.pos.z); }
  *lick(n = 1) {
    const d = this.dog;
    for (let i = 0; i < n; i++) {
      d.jaw.to = 0.10;
      d.tongue.to = 0.75;
      this.sound?.lick();
      yield* this.wait(0.16);
      d.tongue.to = 0;
      d.jaw.to = 0;
      yield* this.wait(0.20);
    }
  }
  *bark(n = 1) {
    const d = this.dog;
    for (let i = 0; i < n; i++) {
      d.earPerk.to = 1;
      d.jaw.w = 34;
      d.jaw.to = 0.52;
      d.nod = -0.16;
      this.sound?.bark(this.joy);
      for (let t = 0; t < 0.13; t += this.dt) { d.hop = d.upright ? Math.sin((t / 0.13) * Math.PI) * 0.018 : 0; yield; }
      d.hop = 0;
      d.jaw.to = 0.03;
      d.nod = 0.02;
      yield* this.wait(rand(0.16, 0.34));
    }
    d.jaw.w = 16;
    d.nod = 0;
    d.jaw.to = 0;
  }
  *shakeOff() {
    const d = this.dog;
    this.sound?.flap();
    for (let t = 0; t < 1.05; t += this.dt) {
      d.shake = Math.sin(Math.min(1, t / 1.05) * Math.PI) ** 0.6;
      d.eyesOpen.to = 0.25;
      yield;
    }
    d.shake = 0;
    d.eyesOpen.to = 1;
  }
  *yawn() {
    const d = this.dog;
    d.jaw.w = 5;
    d.jaw.to = 0.78;
    d.tongue.to = 0.5;
    d.eyesOpen.to = 0;
    for (let t = 0; t < 1.3; t += this.dt) { d.nod = ease(d.nod, -0.34, 4, this.dt); yield; }
    this.sound?.yawn();
    d.jaw.to = 0;
    d.tongue.to = 0;
    d.eyesOpen.to = 1;
    for (let t = 0; t < 0.7; t += this.dt) { d.nod = ease(d.nod, 0, 6, this.dt); yield; }
    d.jaw.w = 16;
    d.nod = 0;
  }
  /** Get her mouth to a spot on the ground, turning or shuffling as needed. */
  *lineUp(p, speed, want = 0.42) {
    const d = this.dog;
    yield* this.getUp();
    let tries = 7;
    while ((tries -= this.dt) > 0) {
      const dx = p.x - d.pos.x, dz = p.z - d.pos.z, far = Math.hypot(dx, dz), a = wrap(Math.atan2(dx, dz) - d.yaw);
      if (far > want - 0.10 && far < want + 0.05 && Math.abs(a) < 0.22) break;
      if (far <= want - 0.10 && Math.abs(a) < 0.9) {
        d.goal = { x: d.pos.x, z: d.pos.z, speed: 0, near: 9, back: 0.42, face: d.yaw + a }; // step back to see it
      } else if (far <= want - 0.10) {
        d.goal = { x: d.pos.x, z: d.pos.z, speed: 0, near: 9, face: Math.atan2(dx, dz) };
      } else {
        const k = (far - want) / far;
        d.goal = { x: d.pos.x + dx * k, z: d.pos.z + dz * k, speed: Math.min(speed, 0.35 + (far - want) * 2.0), near: 0.03, face: Math.atan2(dx, dz) };
      }
      yield;
    }
    d.goal = null;
  }

  // ------------------------------------------------------------------ doing as she is told
  *doSit() {
    const d = this.dog;
    this.look('you', 6);
    if (d.posture === 'stand') yield* this.faceYou();
    d.setPosture('sit');
    yield* this.settle();
    this.cheer(0.15);
    yield* this.wait(0.5);
    if (R() < 0.5) yield* this.lick();
    yield* this.wait(1);
  }
  *doLie() {
    const d = this.dog;
    this.look('you', 6);
    if (d.posture === 'stand') yield* this.faceYou();
    d.setPosture('lie');
    yield* this.settle(4);
    yield* this.wait(1);
    if (R() < 0.35) yield* this.lick(2);
  }
  *doGo(x, z) {
    const d = this.dog;
    this.focus = v.set(x, 0.12, z).clone();
    const far = Math.hypot(x - d.pos.x, z - d.pos.z);
    yield* this.walk(x, z, { speed: far > 1.3 ? 1.25 : 0.62 });
    this.focus = null;
    this.look('you', 4);
    yield* this.wait(0.6);
  }
  *doCome(x, z) {
    const d = this.dog;
    d.earPerk.to = 1;
    this.look('you', 9);
    this.cheer(0.2);
    if (d.posture !== 'stand') { d.tilt.to = 0.24 * (R() < 0.5 ? -1 : 1); yield* this.wait(0.35); d.tilt.to = 0; }
    const far = Math.hypot(x - d.pos.x, z - d.pos.z);
    yield* this.walk(x, z, { speed: far > 0.9 ? 1.45 : 0.7, near: 0.06 });
    yield* this.turnTo(this.yawTo(this.eye()));
    d.setPosture('sit');
    yield* this.settle();
    if (R() < 0.4) { d.tilt.to = 0.28 * (R() < 0.5 ? -1 : 1); yield* this.wait(1.4); d.tilt.to = 0; }
    yield* this.wait(1);
  }

  // ------------------------------------------------------------------ treats!
  *rightWayUp() {
    const d = this.dog;
    if (d.posture !== 'belly' && d.roll.x < 0.25) return;
    d.setPosture('lie');
    let t = 1.6;
    while (d.roll.x > 0.25 && (t -= this.dt) > 0) yield;
  }
  *begForTreat() {
    const d = this.dog;
    yield* this.rightWayUp();
    d.earPerk.to = 1;
    this.joy = Math.max(this.joy, 0.75);
    let calm = 0, drool = 0.7;
    while (this.treats.held) {
      const T = this.treats.held, p = T.pos;
      this.focus = p;
      d.lookSpeed = 12;
      const gap = d.mouth.distanceTo(p);
      if (gap < 0.155) {                                   // close enough: very gently take it
        yield* this.takeIt(T);
        return;
      }
      const dx = p.x - d.pos.x, dz = p.z - d.pos.z, far = Math.hypot(dx, dz), a = wrap(Math.atan2(dx, dz) - d.yaw);
      const close = far < 0.86;
      if (!close || Math.abs(a) > (d.upright ? 0.5 : 1.0)) {
        calm = 0;
        if (d.posture !== 'stand') d.setPosture('stand');
        if (d.upright) {
          const k = clamp((far - 0.62) / Math.max(far, 0.01), 0, 1);
          const gx = d.pos.x + dx * k, gz = d.pos.z + dz * k, r = Math.hypot(gx, gz), c = Math.min(1, PEN_RADIUS / Math.max(r, 0.01));
          d.goal = { x: gx * c, z: gz * c, speed: far > 1.6 ? 1.3 : 0.75, near: 0.05, face: Math.atan2(dx, dz) };
        }
      } else {
        d.goal = null;
        calm += this.dt;
        // good manners: hold a treat up and she sits, hold it low and she lies down
        if (calm > 0.55 && p.y > 0.42 && d.posture === 'stand') d.setPosture('sit');
        if (calm > 1.1 && p.y < 0.16 && d.posture === 'sit') d.setPosture('lie');
        if (p.y > 0.34 && d.posture === 'lie' && calm > 0.8) d.setPosture('sit');
      }
      // stretch towards it when it is nearly in reach
      const near = clamp(1 - (gap - 0.16) / 0.30, 0, 1);
      d.reachTo.copy(p);
      d.reach.to = near * 0.85;
      drool -= this.dt;
      if (drool < 0) {
        drool = rand(1.6, 3.2);
        d.tongue.to = 0.7;
        d.jaw.to = 0.10;
        this.sound?.lick();
      } else if (drool < 1.4) { d.tongue.to = 0; d.jaw.to = 0; }
      yield;
    }
    // let go: it is falling or flying somewhere
    d.reach.to = 0;
    yield* this.getTreat();
  }

  *getTreat() {
    const d = this.dog;
    yield* this.rightWayUp();
    d.earPerk.to = 1;
    d.lookSpeed = 13;
    this.joy = Math.max(this.joy, 0.8);
    let T;
    while ((T = this.treats.best(d.pos))) {
      if (this.treats.held) return yield* this.begForTreat();
      this.focus = T.pos;
      let react = rand(0.05, 0.18);
      while (T.state === 'fly') {                          // watch it, and snatch it if it comes past
        react -= this.dt;
        const gap = d.mouth.distanceTo(T.pos);
        if (gap < 0.30 && T.pos.y > 0.12) {
          d.reachTo.copy(T.pos);
          d.reach.w = 22;
          d.reach.to = 1;
          d.jaw.to = 0.5;
          if (gap < 0.13) { d.reach.w = 7; yield* this.takeIt(T, true); return; }
        } else if (react < 0 && T.age > 0.15 && T.pos.y < 0.5) {
          const dx = T.pos.x - d.pos.x, dz = T.pos.z - d.pos.z, far = Math.hypot(dx, dz);
          if (far > 0.6) {
            if (d.posture !== 'stand') d.setPosture('stand');
            const k = (far - 0.45) / far;
            if (d.upright) d.goal = { x: d.pos.x + dx * k, z: d.pos.z + dz * k, speed: 1.6, near: 0.04 };
          }
        }
        yield;
      }
      d.reach.to = 0;
      d.reach.w = 7;
      if (T.state === 'eaten') continue;
      // near enough to pick up without standing?
      const local = d.toLocal(v.copy(T.pos));
      const lying = d.posture === 'lie' && Math.abs(local.x) < 0.14 && local.z > 0.36 && local.z < 0.60;
      if (!lying) yield* this.lineUp(T.pos, Math.hypot(local.x, local.z) > 1.1 ? 1.5 : 0.8);
      if (T.state === 'eaten' || T.state === 'held') continue;
      yield* this.takeIt(T);
    }
    this.focus = null;
    this.look('you', 6);
    if (R() < 0.35) { yield* this.wait(0.2); d.setPosture('sit'); yield* this.settle(); }
    yield* this.wait(0.4);
  }

  *takeIt(T, snatched = false) {
    const d = this.dog;
    d.goal = null;
    if (!snatched) {
      if (T.state === 'ground') this.sound?.sniff(2);
      d.reachTo.copy(T.pos);
      if (T.state !== 'held') d.reachTo.y = Math.max(0.028, T.pos.y);
      d.reach.to = 1;
      d.jaw.to = 0.32;
      let t = 0.9;
      while ((t -= this.dt) > 0 && (d.reach.x < 0.9 || d.mouth.distanceTo(T.pos) > 0.07)) {
        if (T.state === 'eaten') return;
        d.reachTo.x = T.pos.x;
        d.reachTo.z = T.pos.z;
        if (T.state === 'held') d.reachTo.y = T.pos.y;
        yield;
      }
    }
    this.treats.remove(T);
    this.onTreat?.();
    d.jaw.to = 0;
    this.sound?.crunch(1);
    this.fx.crumbs(d.mouth, 6);
    this.cheer(0.35);
    this.focus = null;
    yield* this.wait(0.12);
    d.reach.to = 0;
    this.look('you', 7);
    const chews = 5 + Math.floor(R() * 3);
    for (let i = 0; i < chews; i++) {                      // nom nom
      d.jaw.to = 0.20;
      d.squint.to = 0.7;
      d.sway = Math.sin(i * 2.2) * 0.03;
      yield* this.wait(0.12);
      d.jaw.to = 0.0;
      if (i < 5) { this.sound?.crunch(0.6 - i * 0.08); if (i < 3) this.fx.crumbs(d.mouth, 2); }
      yield* this.wait(0.12);
    }
    d.sway = 0;
    this.fx.heart(v.copy(d.headPos).add({ x: 0, y: 0.15, z: 0 }), 1.15);
    yield* this.lick(2);
  }

  // ------------------------------------------------------------------ ball
  *fetch() {
    const d = this.dog, b = this.ball;
    d.earPerk.to = 1;
    this.joy = Math.max(this.joy, 0.85);
    this.focus = b.pos;
    d.lookSpeed = 13;
    yield* this.wait(rand(0.05, 0.2));
    if (d.posture !== 'stand') yield* this.getUp();
    let t = 9;
    while ((t -= this.dt) > 0) {
      if (b.held) return;
      const dx = b.pos.x - d.pos.x, dz = b.pos.z - d.pos.z, far = Math.hypot(dx, dz);
      if (far < 0.85 && !b.moving) break;
      const k = Math.max(0, far - 0.42) / Math.max(far, 0.01);
      d.goal = { x: d.pos.x + dx * k, z: d.pos.z + dz * k, speed: far > 1 ? 2.2 : 1.1, near: 0.06, face: Math.atan2(dx, dz) };
      if (far < 0.75 && b.pos.y < 0.12) { b.vel.x *= Math.exp(-3 * this.dt); b.vel.z *= Math.exp(-3 * this.dt); }
      yield;
    }
    yield* this.lineUp(b.pos, 0.9);
    if (b.held) return;
    d.reachTo.copy(b.pos);
    d.reachTo.y = 0.045;
    d.reach.to = 1;
    d.jaw.to = 0.42;
    for (t = 0.8; (t -= this.dt) > 0 && d.reach.x < 0.9;) { d.reachTo.x = b.pos.x; d.reachTo.z = b.pos.z; yield; }
    if (b.held || d.mouth.distanceTo(b.pos) > 0.16) return;
    b.carried = true;
    d.jaw.to = 0.22;
    yield* this.wait(0.1);
    d.reach.to = 0;
    this.focus = null;
    this.look('you', 9);
    // bring it back to you, looking very pleased
    const e = this.eye(), r = Math.hypot(e.x - d.pos.x, e.z - d.pos.z), k = Math.max(0, r - 1.35) / Math.max(r, 0.01);
    let gx = d.pos.x + (e.x - d.pos.x) * k, gz = d.pos.z + (e.z - d.pos.z) * k;
    const c = Math.min(1, (PEN_RADIUS - 0.3) / Math.max(Math.hypot(gx, gz), 0.01));
    if (k * r > 0.3) yield* this.walk(gx * c, gz * c, { speed: 1.2 });
    yield* this.turnTo(this.yawTo(this.eye()));
    d.nod = 0.35;
    yield* this.wait(0.35);
    b.carried = false;
    b.vel.set(Math.sin(d.yaw) * 0.45, 0.25, Math.cos(d.yaw) * 0.45);
    d.jaw.to = 0;
    d.nod = 0;
    this.cheer(0.2);
    yield* this.wait(0.3);
    d.setPosture('bow');                                   // again! again!
    this.focus = b.pos;
    yield* this.wait(1.1);
    if (R() < 0.6) yield* this.bark(1);
    yield* this.wait(0.5);
    yield* this.getUp();
  }

  // ------------------------------------------------------------------ her own ideas
  think() {
    const d = this.dog, p = d.posture;
    this.idle = rand(2.5, 6);
    if (this.obey > 0 || p === 'belly') {                  // staying put, but still a dog
      return this.pick([
        [3, () => this.look(R() < 0.6 ? 'you' : 'around', rand(2, 4))],
        [1.2, () => this.run('lick', this.lick(1 + Math.floor(R() * 2)))],
        [p === 'lie' ? 1 : 0.5, () => this.run('yawn', this.yawn())],
        [p === 'sit' ? 1 : 0, () => this.run('tilt', this.curious())],
      ]);
    }
    this.pick([
      [2.2, () => this.run('wander', this.wander())],
      [2.4, () => this.run('sniff', this.sniffAbout())],
      [p === 'stand' ? 1.6 : 0.2, () => this.run('rest', this.rest('sit', rand(3, 6)))],
      [p === 'sit' ? 1.8 : 0.5, () => this.run('rest', this.rest('lie', rand(5, 10)))],
      [1.5, () => this.look(R() < 0.5 ? 'you' : 'around', rand(2, 4))],
      [0.8, () => this.run('shake', this.doShake())],
      [p === 'stand' ? 0.8 : 1.3, () => this.run('stretch', this.stretchOut())],
      [0.7 + this.puff * 3, () => this.run('drink', this.drink())],
      [this.tired < 0.55 ? 1.2 : 0, () => this.run('ball', this.fetch())],
      [this.tired < 0.35 ? 0.7 : 0, () => this.run('zoom', this.zoomies())],
      [this.tired > 0.6 ? 5 : 0.15, () => this.run('nap', this.nap())],
      [0.8, () => this.run('hello', this.askForPets())],
      [p === 'sit' ? 0.8 : 0.2, () => this.run('tilt', this.curious())],
      [0.35, () => this.run('bark', this.bark(1 + Math.floor(R() * 2)))],
      [p !== 'stand' ? 0.6 : 0.2, () => this.run('yawn', this.yawn())],
    ]);
  }
  pick(list) {
    let k = R() * list.reduce((a, [w]) => a + w, 0);
    for (const [w, f] of list) if ((k -= w) <= 0) return f();
  }
  spot(r = 2.1) {
    const a = R() * 6.283, q = Math.sqrt(R()) * r;
    return { x: Math.cos(a) * q, z: Math.sin(a) * q };
  }
  *wander() {
    const n = 1 + Math.floor(R() * 2);
    for (let i = 0; i < n; i++) {
      const s = this.spot();
      this.look('around', 5);
      yield* this.walk(s.x, s.z, { speed: rand(0.45, 0.7) });
      yield* this.wait(rand(0.4, 1.6));
    }
  }
  *sniffAbout() {
    const d = this.dog, s = this.spot();
    yield* this.getUp();
    d.goal = { x: s.x, z: s.z, speed: 0.30, near: 0.08 };
    let t = rand(3, 6), next = 0;
    while (d.goal && (t -= this.dt) > 0) {                 // nose down, snuffling along
      const a = d.yaw + Math.sin(this.t * 1.7) * 0.35;
      d.reachTo.set(d.pos.x + Math.sin(a) * 0.45, 0.055 + Math.sin(this.t * 6) * 0.008, d.pos.z + Math.cos(a) * 0.45);
      d.reach.to = 1;
      if ((next -= this.dt) < 0) { this.sound?.sniff(3); next = rand(0.9, 1.6); }
      yield;
    }
    d.goal = null;
    yield* this.wait(0.5);
    d.reach.to = 0;
    yield* this.wait(0.5);
  }
  *rest(pose, secs) {
    if (this.dog.posture === 'stand') yield* this.faceYou(1.3);
    this.dog.setPosture(pose);
    yield* this.settle(4);
    yield* this.wait(secs);
  }
  *doShake() { yield* this.getUp(); yield* this.wait(0.15); yield* this.shakeOff(); yield* this.wait(0.3); }
  *stretchOut() {
    const d = this.dog;
    yield* this.getUp();
    d.setPosture('bow');
    for (let t = 0; t < 1.9; t += this.dt) { d.stretch = ease(d.stretch, 1, 3, this.dt); d.nod = ease(d.nod, -0.25, 3, this.dt); d.eyesOpen.to = 0.3; yield; }
    d.eyesOpen.to = 1;
    d.setPosture('stand');
    for (let t = 0; t < 0.8; t += this.dt) { d.stretch = ease(d.stretch, 0, 5, this.dt); d.nod = ease(d.nod, 0, 5, this.dt); yield; }
    if (R() < 0.4) yield* this.shakeOff();
  }
  *drink() {
    const d = this.dog;
    const a = Math.atan2(d.pos.x - BOWL.x, d.pos.z - BOWL.z);
    yield* this.walk(BOWL.x + Math.sin(a) * 0.75, BOWL.z + Math.cos(a) * 0.75, { speed: 0.6 });
    yield* this.lineUp(BOWL, 0.4, 0.43);
    d.reachTo.set(BOWL.x, 0.075, BOWL.z);
    d.reach.to = 1;
    this.focus = v.set(BOWL.x, 0.05, BOWL.z).clone();
    yield* this.wait(0.6);
    for (let i = 0; i < 11; i++) {
      d.jaw.to = 0.16;
      d.tongue.to = 0.95;
      d.reachTo.y = 0.066;
      yield* this.wait(0.12);
      d.tongue.to = 0.1;
      d.jaw.to = 0.03;
      d.reachTo.y = 0.084;
      this.sound?.lap();
      this.fx.drops(d.mouth, 2);
      yield* this.wait(0.12);
    }
    this.puff *= 0.4;
    d.reach.to = 0;
    this.focus = null;
    yield* this.lick(2);
  }
  *zoomies() {
    const d = this.dog, n = 5 + Math.floor(R() * 3), dir = R() < 0.5 ? 1 : -1;
    yield* this.getUp();
    d.setPosture('bow');
    this.look('you', 2);
    yield* this.wait(0.7);
    yield* this.bark(1);
    yield* this.getUp();
    let a = Math.atan2(d.pos.x, d.pos.z);
    for (let i = 0; i < n; i++) {
      a += dir * rand(0.9, 1.4);
      const r = rand(1.5, 2.2);
      d.goal = { x: Math.sin(a) * r, z: Math.cos(a) * r, speed: 2.5, near: 0.45 };
      let t = 3;
      while (d.goal && (t -= this.dt) > 0) {
        if (R() < this.dt * 9) this.fx.turf(d.feet[R() < 0.5 ? 0 : 2].P, 2);
        const g = d.goal;
        if (g && Math.hypot(g.x - d.pos.x, g.z - d.pos.z) < 0.6) break;
        yield;
      }
      this.puff = Math.min(1, this.puff + 0.12);
      this.tired = Math.min(1, this.tired + 0.05);
    }
    d.goal = null;
    this.look('you', 6);
    yield* this.wait(0.4);
    d.setPosture(R() < 0.5 ? 'bow' : 'lie');
    yield* this.wait(1.5);
  }
  *nap() {
    const d = this.dog;
    this.look('around', 3);
    yield* this.walk(BLANKET.x, BLANKET.z, { speed: 0.5 });
    // turn round and round first, of course
    const y0 = d.yaw;
    for (let i = 1; i <= 3; i++) yield* this.walk(d.pos.x, d.pos.z, { near: 0.6, face: y0 + i * 2.05 });
    yield* this.turnTo(this.yawTo(this.eye()) + rand(-0.5, 0.5));
    d.setPosture('lie');
    yield* this.settle(4);
    yield* this.yawn();
    d.rollSide = R() < 0.5 ? 1 : -1;
    d.nap.to = 1;
    d.breathRate = 0.95;
    let z = 1.5;
    for (let t = rand(16, 28); t > 0; t -= this.dt) {
      d.eyesOpen.to = 0;
      this.tired = Math.max(0, this.tired - this.dt * 0.035);
      if ((z -= this.dt) < 0) { z = 1.7; this.fx.sleepy(v.copy(d.headPos).add({ x: 0.05, y: 0.12, z: 0 })); this.sound?.snore(); }
      yield;
    }
    d.nap.to = 0;
    d.eyesOpen.to = 1;
    yield* this.wait(0.6);
    yield* this.stretchOut();
  }
  *askForPets() {
    const d = this.dog, e = this.eye(), r = Math.hypot(e.x - d.pos.x, e.z - d.pos.z), k = Math.max(0, r - 1.5) / Math.max(r, 0.01);
    this.look('you', 8);
    if (k * r > 0.25) {
      const x = d.pos.x + (e.x - d.pos.x) * k, z = d.pos.z + (e.z - d.pos.z) * k, c = Math.min(1, (PEN_RADIUS - 0.2) / Math.max(Math.hypot(x, z), 0.01));
      yield* this.walk(x * c, z * c, { speed: 0.7 });
    }
    yield* this.turnTo(this.yawTo(this.eye()));
    d.setPosture('sit');
    yield* this.settle();
    if (R() < 0.6) yield* this.givePaw(R() < 0.5 ? 0 : 1, 1.6);
    else yield* this.curious();
  }
  *curious() {
    const d = this.dog, s = R() < 0.5 ? -1 : 1;
    this.look('you', 4);
    d.earPerk.to = 1;
    d.tilt.to = 0.32 * s;
    yield* this.wait(rand(0.9, 1.6));
    if (R() < 0.5) { d.tilt.to = -0.30 * s; yield* this.wait(rand(0.8, 1.3)); }
    d.tilt.to = 0;
    d.earPerk.to = 0;
    yield* this.wait(0.3);
  }
  *givePaw(side, hold = 2.2) {
    const d = this.dog;
    if (d.posture !== 'sit') { d.setPosture('sit'); yield* this.settle(); }
    this.look('you', 5);
    d.pawLift[side].to = 1;
    yield* this.wait(hold);
    d.pawLift[side].to = 0;
    yield* this.wait(0.4);
  }
  *boop() {
    const d = this.dog;
    this.look('you', 4);
    d.blink = 1;
    d.eyesOpen.to = 0.1;
    d.nod = -0.20;
    this.sound?.boop();
    yield* this.wait(0.22);
    d.eyesOpen.to = 1;
    d.nod = 0;
    yield* this.lick(1);
    if (R() < 0.5) { d.tilt.to = 0.25 * (R() < 0.5 ? -1 : 1); yield* this.wait(0.8); d.tilt.to = 0; }
    yield* this.wait(0.2);
  }

  // ------------------------------------------------------------------ being petted
  petStart(part) {
    const p = this.pet;
    p.on = true;
    p.part = part;
    p.time = 0;
    if (this.name && this.name !== 'treat') { const was = this.name; this.stop(); if (was === 'nap') this.look('you', 4); }
    const d = this.dog;
    if (this.name === 'treat') return;
    d.goal = null;
    // petted from behind?  she turns round to see who it is
    if (d.posture === 'stand') {
      const a = wrap(this.yawTo(this.eye()) - d.yaw);
      if (Math.abs(a) > 1.5) d.goal = { x: d.pos.x, z: d.pos.z, speed: 0, near: 9, face: d.yaw + a - Math.sign(a) * 0.6 };
    }
  }
  petEnd() { this.pet.on = false; this.idle = Math.max(this.idle, 2.5); }
  /** Tapped rather than stroked. */
  poke(part) {
    if (this.name === 'treat') return;
    if (part === 'nose' || part === 'muzzle') this.run('boop', this.boop());
    else if (part === 'pawL' || part === 'pawR') this.run('paw', this.givePaw(part === 'pawL' ? 0 : 1));
    else if (part === 'tail') this.run('tail', this.lookBack());
    else { this.cheer(0.1); this.look('you', 3); }
  }
  *lookBack() {
    const d = this.dog;
    this.focus = d.toWorld(v.set(0.5, 0.3, -0.8)).clone();
    d.tilt.to = 0.2;
    yield* this.wait(1.1);
    d.tilt.to = 0;
    this.focus = null;
    this.look('you', 3);
    yield* this.wait(0.5);
  }

  cheer(k) { this.joy = Math.min(1, this.joy + k); }

  /** Moment-to-moment feelings: runs every frame on top of whatever she is doing. */
  feel(dt) {
    const d = this.dog, p = this.pet;
    this.joy = ease(this.joy, 0.38, 0.045, dt);
    this.puff = Math.max(0, this.puff + (d.speed > 1.8 ? 0.10 : d.speed > 0.9 ? 0.02 : -0.045) * dt);
    this.tired = clamp(this.tired + (d.posture === 'lie' ? -0.004 : 0.0022 + d.speed * 0.006) * dt, 0, 1);

    p.since = p.on ? 0 : p.since + dt;
    const lively = p.on && p.stroke > 0.02;
    if (p.on) { p.time += dt * (lively ? 1 : 0.25); p.total += dt; }
    const busy = this.name === 'treat';
    let press = 0, squint = 0, lean = 0, tilt = null, wag = 0.18 + this.joy * 0.62, kick = 0, eyes = null, tailUp = this.joy * 0.4 - 0.1;

    if (p.on && !busy) {
      const k = lively ? 1 : 0.6, side = p.side;
      this.joy = Math.min(1, this.joy + dt * 0.16 * k);
      wag = 0.55 + this.joy * 0.45;
      const at = p.part;
      if (at === 'head' || at === 'neck') { press = 0.9 * k; squint = 0.9; eyes = 0.55; lean = side * 0.25; }
      else if (at === 'ear') { squint = 0.9; eyes = 0.45; tilt = -side * 0.34; lean = side * 0.4; }
      else if (at === 'muzzle' || at === 'nose') { press = 1.0 * k; squint = 0.7; eyes = 0.6; }
      else if (at === 'chest') { press = 0.6 * k; squint = 0.8; eyes = 0.7; }
      else if (at === 'belly') { squint = 0.9; eyes = 0.7; kick = d.roll.x > 0.6 ? k : 0; }
      else if (at === 'back') { squint = 0.7; lean = side * 0.55; eyes = 0.8; }
      else if (at === 'rump') { squint = 0.8; wag = 1.25; tailUp = 1; d.crouch.to = d.upright ? 0.5 * k : 0; }
      if (at !== 'rump') d.crouch.to = 0;

      // the longer you go on, the further she melts
      if (!this.co) {
        const pose = d.posture;
        if (pose === 'stand' && p.time > (at === 'back' || at === 'rump' ? 5.5 : 3)) { d.setPosture('sit'); p.time = 0; }
        else if (pose === 'sit' && p.time > 5 && at !== 'pawL' && at !== 'pawR') { d.setPosture('lie'); p.time = 0; }
        else if (pose === 'lie' && (at === 'belly' || at === 'chest' ? p.time > 0.8 : p.time > 4.5)) {
          const e = d.toLocal(v.copy(this.eye()));
          d.rollSide = e.x > 0 ? -1 : 1;                   // so you can see her face
          d.setPosture('belly');
          p.time = 0;
        }
        this.obey = Math.max(this.obey, 4);
      }
      // hearts
      if (lively && (this.heartIn -= dt) < 0) {
        this.heartIn = lerp(0.62, 0.26, this.joy);
        this.fx.heart(p.pos);
        this.sound?.happy(this.joy);
      }
    } else if (!busy) d.crouch.to = this.name ? d.crouch.to : 0;

    // on her back with nobody rubbing her tummy?  give it a moment, then roll over
    if (d.posture === 'belly' && !p.on && p.since > 4.5 && !this.co) { d.setPosture('lie'); this.obey = 6; }

    d.press.to = press;
    d.lean.to = lean;
    d.kick = ease(d.kick, kick, 5, dt);
    d.squint.to = Math.max(squint, this.joy > 0.8 ? 0.35 : 0);
    if (tilt !== null) d.tilt.to = tilt; else if (!this.co) d.tilt.to = 0;
    if (!this.co) { d.eyesOpen.to = eyes ?? 1; }
    const napping = this.name === 'nap' && d.nap.to > 0.5;
    d.wag.to = napping ? 0 : d.posture === 'belly' ? wag * 0.5 : wag * (d.moving > 0.5 ? 0.55 : 1);
    d.tailUp.to = napping ? 0 : tailUp;
    const mouthBusy = this.co && ['treat', 'yawn', 'lick', 'drink', 'nap', 'boop', 'bark'].includes(this.name);
    d.pant = mouthBusy || this.ball.carried ? 0 : clamp(Math.max(this.puff * 1.3, this.joy > 0.62 ? (this.joy - 0.5) * 1.7 : 0), 0, 1);
    if (d.pant < 0.12) d.pant = 0;
    this.sound?.pant(d.panting);
  }

  // ------------------------------------------------------------------ where she looks
  look(mode, secs) {
    this.gaze.mode = mode;
    this.gaze.left = secs;
    if (mode === 'around') {
      const a = this.dog.yaw + rand(-1.1, 1.1);
      this.gaze.point.set(this.dog.pos.x + Math.sin(a) * 2.5, rand(0.1, 1.1), this.dog.pos.z + Math.cos(a) * 2.5);
    }
  }
  lookAround(dt) {
    const d = this.dog, g = this.gaze;
    if ((g.left -= dt) < 0) this.look(R() < 0.62 ? 'you' : 'around', rand(1.8, 4.5));
    let target = null;
    if (this.focus) target = this.focus;
    else if (this.pet.on && ['back', 'rump', 'tail'].includes(this.pet.part) && this.t % 5 < 1.6) target = this.pet.pos;
    else if (g.mode === 'you' || this.pet.on) target = this.eye();
    else target = g.point;
    if (d.moving > 0.4 && !this.focus && g.mode !== 'you') target = null;
    if (target) { this.lookV.copy(target); d.look = this.lookV; } else d.look = null;
  }
}
