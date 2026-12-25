// A friendly follow camera: drag to look around her, pinch to come closer.
import * as THREE from 'three';
import { clamp, ease, wrap } from './gracie/dog.js';

export class FollowCam {
  constructor() {
    this.cam = new THREE.PerspectiveCamera(40, 1, 0.06, 90);
    this.focus = new THREE.Vector3(0, 0.26, 0);
    this.yaw = 0.14;
    this.pitch = 0.19;
    this.dist = 2.9;
    this.wantYaw = this.yaw;
    this.wantPitch = this.pitch;
    this.wantDist = this.dist;
    this.hold = null;           // when set, the camera stands still while she comes to it
    this.portrait = true;
  }

  resize(w, h, pad) {
    const c = this.cam;
    c.aspect = w / h;
    this.portrait = h > w;
    // keep a similar amount of Gracie in view whatever the shape of the screen
    c.fov = clamp(this.portrait ? 43 - (c.aspect - 0.46) * 14 : 36, 30, 46);
    // lift the scene a little so the buttons never cover her
    c.setViewOffset(w, h, 0, Math.round(pad * 0.42), w, h);
    c.updateProjectionMatrix();
    if (!this.sized) { this.dist = this.wantDist = this.portrait ? 2.55 : 2.4; this.sized = true; }
  }

  orbit(dx, dy) {
    this.wantYaw -= dx * 0.0062;
    this.wantPitch = clamp(this.wantPitch + dy * 0.0046, 0.05, 1.15);
    this.hold = null;
  }
  zoom(k) { this.wantDist = clamp(this.wantDist * k, 1.05, 4.2); this.hold = null; }

  /** Stand still and let her come over; settle at `dist`. */
  waitFor() { this.hold = this.cam.position.clone(); }

  update(dt, dog) {
    const f = dog.pos;
    const low = Math.max(dog.front.x, dog.hind.x * 0.4);
    const y = 0.31 - low * 0.11 - dog.roll.x * 0.04;
    // look a little ahead of her, towards her head
    const hx = f.x + Math.sin(dog.yaw) * 0.10, hz = f.z + Math.cos(dog.yaw) * 0.10;
    const rate = this.hold ? 5 : 2.6;
    this.focus.x = ease(this.focus.x, hx, rate, dt);
    this.focus.z = ease(this.focus.z, hz, rate, dt);
    this.focus.y = ease(this.focus.y, y, 2, dt);
    this.pitch = ease(this.pitch, this.wantPitch, 10, dt);
    if (this.hold) {
      const dx = this.hold.x - this.focus.x, dz = this.hold.z - this.focus.z, dy = this.hold.y - this.focus.y;
      const d = Math.hypot(dx, dy, dz);
      if (d > 1.35) {
        this.yaw = this.wantYaw = Math.atan2(dx, dz);
        this.dist = this.wantDist = d;
        this.pitch = this.wantPitch = clamp(Math.asin(dy / d), 0.05, 1.15);
      } else this.hold = null;
    }
    this.yaw += wrap(this.wantYaw - this.yaw) * (1 - Math.exp(-10 * dt));
    this.dist = ease(this.dist, this.wantDist, 6, dt);
    const c = Math.cos(this.pitch);
    this.cam.position.set(
      this.focus.x + Math.sin(this.yaw) * c * this.dist,
      Math.max(0.10, this.focus.y + Math.sin(this.pitch) * this.dist),
      this.focus.z + Math.cos(this.yaw) * c * this.dist,
    );
    this.cam.lookAt(this.focus);
    this.cam.updateMatrixWorld();
  }
}
