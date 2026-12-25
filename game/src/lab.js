// Fur & pose lab: a turntable for judging Gracie against her photos (dev only).
import * as THREE from 'three';
import glb from '../assets/gracie.pack';
import { Dog } from './gracie/dog.js';
import { loadGracie } from './gracie/model.js';

const view = document.createElement('canvas');
const r = new THREE.WebGLRenderer({ canvas: view, context: view.getContext('webgl2', { alpha: false, antialias: true, preserveDrawingBuffer: true }) });
r.setPixelRatio(1);
r.shadowMap.enabled = true;
r.shadowMap.type = THREE.PCFShadowMap;
r.toneMapping = THREE.NeutralToneMapping;
r.toneMappingExposure = 1.0;
document.body.append(r.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fb98a);
const cam = new THREE.PerspectiveCamera(28, 1, 0.05, 50);

const G = await loadGracie(glb, { shells: 28 });
scene.add(G.group, G.world);
const sun = new THREE.DirectionalLight(0xfff0d0, 3.0);
sun.position.copy(G.shared.uSunDir.value).multiplyScalar(4);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -0.9, right: 0.9, top: 0.9, bottom: -0.9, near: 1, far: 8 });
sun.shadow.bias = -0.0006;
scene.add(sun, new THREE.HemisphereLight(0xcfe4ff, 0x6b7a3a, 1.3));
const floor = new THREE.Mesh(new THREE.CircleGeometry(3, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x7ba346 }));
floor.receiveShadow = true;
scene.add(floor);

const dog = new Dog(G);
window.dog = dog;
/** Set fields on the dog, simulate some seconds, and leave her there. */
window.sim = (fn, seconds = 1.5) => {
  fn?.(dog);
  for (let i = 0; i < seconds * 60; i++) dog.update(1 / 60);
};
/** Contact sheet: each entry sets something up, runs it, then is drawn from its own view. */
window.sheet = (rows, w = 300, h = 300, cols = 3) => {
  const R = Math.ceil(rows.length / cols);
  r.setSize(w * cols, h * R);
  r.setScissorTest(true);
  rows.forEach(([fn, secs, view], i) => {
    if (fn) sim(fn, secs);
    const [p, t] = Array.isArray(view) ? view : V[view];
    cam.position.set(p[0] + dog.pos.x, p[1], p[2] + dog.pos.z);
    cam.lookAt(t[0] + dog.pos.x, t[1], t[2] + dog.pos.z);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    const x = (i % cols) * w, y = (R - 1 - Math.floor(i / cols)) * h;
    r.setViewport(x, y, w, h);
    r.setScissor(x, y, w, h);
    r.render(scene, cam);
  });
  return 'ok';
};
window.reset = () => { dog.setPosture('stand'); dog.goal = null; sim(null, 2.5); dog.teleport(0, 0, 0); };
/** Film strip: run and draw a frame every `every` seconds. */
window.strip = (view, frames = 8, every = 0.09, w = 230, h = 300, cols = 4, follow = true) => {
  const rows = Math.ceil(frames / cols);
  r.setSize(w * cols, h * rows);
  r.setScissorTest(true);
  for (let i = 0; i < frames; i++) {
    for (let k = 0; k < Math.round(every * 120); k++) dog.update(1 / 120);
    const [p, t] = Array.isArray(view) ? view : V[view];
    const o = follow ? dog.pos : { x: 0, z: 0 };
    cam.position.set(p[0] + o.x, p[1], p[2] + o.z);
    cam.lookAt(t[0] + o.x, t[1], t[2] + o.z);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    sun.position.copy(G.shared.uSunDir.value).multiplyScalar(4).add(dog.pos);
    sun.target.position.copy(dog.pos);
    sun.target.updateMatrixWorld();
    const x = (i % cols) * w, y = (rows - 1 - Math.floor(i / cols)) * h;
    r.setViewport(x, y, w, h);
    r.setScissor(x, y, w, h);
    r.render(scene, cam);
  }
  return 'ok';
};
const V = {
  front: [[0, 0.55, 2.4], [0, 0.36, 0]],
  three: [[1.35, 0.75, 1.9], [0, 0.36, 0.05]],
  side: [[2.5, 0.5, 0.05], [0, 0.36, 0.05]],
  back: [[-1.4, 0.85, -1.9], [0, 0.36, 0]],
  face: [[0, 0.68, 1.60], [0, 0.61, 0.33]],
  face3: [[0.68, 0.74, 1.40], [0, 0.61, 0.33]],
  photo: [[0.1, 1.35, 0.95], [0, 0.5, 0.2]],
};
// render several views side by side in one canvas
window.shoot = (names = ['three', 'side', 'front', 'face'], w = 460, h = 460, cols = 2) => {
  const rows = Math.ceil(names.length / cols);
  r.setSize(w * cols, h * rows);
  r.setScissorTest(true);
  G.group.updateMatrixWorld(true);
  G.skeleton.update();
  names.forEach((n, i) => {
    const [p, t] = Array.isArray(n) ? n : V[n];
    cam.position.set(...p);
    cam.lookAt(...t);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    const x = (i % cols) * w, y = (rows - 1 - Math.floor(i / cols)) * h;
    r.setViewport(x, y, w, h);
    r.setScissor(x, y, w, h);
    r.render(scene, cam);
  });
  return 'ok';
};
window.G = G; window.THREE = THREE; window.R = r; window.V = V; window.scene = scene;
sim(null, 1);
window.shoot();
document.title = 'lab ready';
