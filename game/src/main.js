// Gracie Simulator: puts the pen, the dog and your fingers together.
import * as THREE from 'three';
import graciePack from '../assets/gracie.pack';
import penPack from '../assets/pen.pack';
import { Sound } from './audio.js';
import { FollowCam } from './camera.js';
import { Fx } from './fx.js';
import { Brain } from './gracie/brain.js';
import { Dog, clamp } from './gracie/dog.js';
import { loadGracie } from './gracie/model.js';
import { Touch } from './touch.js';
import { Ball, Treats } from './toys.js';
import { BLANKET, BOWL, buildWorld } from './world.js';

const $ = (id) => document.getElementById(id);
const store = { // private browsing may refuse storage; the game does not mind
  get(k) { try { return localStorage.getItem(`gracie.${k}`); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(`gracie.${k}`, v); } catch { /* fine */ } },
};

async function start() {
  await new Promise((r) => setTimeout(r, 30)); // let the cover paint first
  const canvas = $('view');
  let renderer;
  try {
    // The canvas must be opaque: soft fur edges write partial alpha, and with a see-through
    // canvas the page's green background would glow through Gracie's coat.
    const context = canvas.getContext('webgl2', { alpha: false, antialias: true, stencil: false, powerPreference: 'high-performance' });
    if (!context) throw new Error('no webgl2');
    renderer = new THREE.WebGLRenderer({ canvas, context });
  } catch {
    $('wait').textContent = 'This phone or browser can’t show 3D right now. Try updating it, or open the page in another browser.';
    return;
  }
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;

  const scene = new THREE.Scene();
  const model = loadGracie(graciePack);
  scene.add(model.group, model.world);
  const world = buildWorld(scene, penPack, model.shared);
  const dog = new Dog(model);
  dog.obstacles.push(BOWL);
  dog.teleport(-0.06, 0.1, 0.36);
  dog.setPosture('sit'); // she is waiting for you
  const view = new FollowCam(), sound = new Sound(), fx = new Fx(scene);
  const treats = new Treats(scene, world.biscuit, sound), ball = new Ball(world.ball, sound);
  const eyeV = new THREE.Vector3();
  const brain = new Brain(dog, { eye: () => eyeV.copy(view.cam.position), treats, ball, fx, sound });
  const touch = new Touch(canvas, { view, dog, brain, treats, ball, fx, sound });

  // ---------------------------------------------------------------- keep it smooth on any phone
  const LEVELS = [
    { dpr: 2, shells: 20, grass: 9000 },
    { dpr: 1.75, shells: 17, grass: 7500 },
    { dpr: 1.5, shells: 14, grass: 6000 },
    { dpr: 1.25, shells: 12, grass: 4500 },
    { dpr: 1, shells: 10, grass: 3000 },
  ];
  let last = 0, run = true;
  let level = matchMedia('(pointer: coarse)').matches ? 1 : 0, slow = 0, frames = 0, grace = 1.5;
  let before = 0, fixed = false, density = 0;
  const resize = () => {
    const w = innerWidth, h = innerHeight;
    renderer.setPixelRatio(density || Math.min(devicePixelRatio || 1, LEVELS[level].dpr));
    renderer.setSize(w, h, false);
    view.resize(w, h, h < 480 ? 80 : 122);
  };
  const setLevel = (n) => {
    level = clamp(n, 0, LEVELS.length - 1);
    model.setShells(LEVELS[level].shells);
    world.grass.geometry.instanceCount = LEVELS[level].grass;
    resize();
    grace = 1.2;
    slow = frames = 0;
  };
  const watchSpeed = (dt) => {
    if (fixed || (grace -= dt) > 0) return;
    frames++;
    slow += dt;
    if (slow < 1.2) return;
    const avg = slow / frames;
    // Did the last step down actually help?  If not, something else is setting the pace
    // (a battery saver capping the screen at 30, say), so give her the nice coat back.
    if (before && avg > before * 0.88) { fixed = true; setLevel(level - 1); return; }
    before = 0;
    if (avg > 0.0225 && level < LEVELS.length - 1) { before = avg; setLevel(level + 1); }
    slow = frames = 0;
  };
  // phones sometimes take the graphics away from a page in the background
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); run = false; });
  canvas.addEventListener('webglcontextrestored', () => location.reload());
  addEventListener('resize', resize);
  addEventListener('orientationchange', () => setTimeout(resize, 250));
  setLevel(level);

  // ---------------------------------------------------------------- buttons
  const comeSpot = () => { // on the grass just in front of you
    const c = view.cam.position, dx = c.x - view.focus.x, dz = c.z - view.focus.z, d = Math.hypot(dx, dz), k = Math.max(0, d - 1.42) / d;
    const x = view.focus.x + dx * k, z = view.focus.z + dz * k, r = Math.min(1, 2.75 / Math.max(0.01, Math.hypot(x, z)));
    return [x * r, z * r];
  };
  const wake = () => sound.unlock();
  const tap = (id, fn) => $(id).addEventListener('click', () => { wake(); sound.pop(); fn(); });
  tap('sit', () => brain.sit());
  tap('lie', () => brain.lie());
  tap('come', () => { view.waitFor(); brain.come(...comeSpot()); });
  tap('ball', () => {
    const cam = view.cam;
    if (brain.name === 'ball') brain.stop();
    ball.carried = ball.held = false;
    ball.pos.set(0.12, -0.20, -0.7).applyQuaternion(cam.quaternion).add(cam.position);
    // throw it past her, towards the open side of the pen
    const a = Math.atan2(dog.pos.x - cam.position.x, dog.pos.z - cam.position.z) + (Math.random() - 0.5) * 0.9;
    const tx = clamp(dog.pos.x + Math.sin(a) * 1.4, -2.3, 2.3), tz = clamp(dog.pos.z + Math.cos(a) * 1.4, -2.3, 2.3), t = 0.75;
    ball.throw(new THREE.Vector3((tx - ball.pos.x) / t, 3.0 - ball.pos.y * 0.6, (tz - ball.pos.z) / t));
    sound.whoosh();
  });
  $('treat').addEventListener('pointerdown', (e) => { e.preventDefault(); wake(); if (!treats.held) touch.startTreat(e); });
  $('treat').addEventListener('click', (e) => { if (e.detail === 0) { wake(); touch.tossTreat(); } }); // keyboard
  const soundBtn = $('sound');
  const showSound = () => soundBtn.setAttribute('aria-pressed', sound.on);
  if (store.get('sound') === 'off') sound.toggle(false);
  showSound();
  soundBtn.addEventListener('click', () => { wake(); sound.toggle(); store.set('sound', sound.on ? 'on' : 'off'); showSound(); });
  addEventListener('keydown', (e) => {
    const k = { s: 'sit', l: 'lie', c: 'come', b: 'ball' }[e.key.toLowerCase()];
    if (k) $(k).click();
    else if (e.key.toLowerCase() === 't') { wake(); touch.tossTreat(); }
  });

  // ---------------------------------------------------------------- one gentle hint at a time
  const TIPS = [
    ['pet', 'Stroke Gracie to pet her'],
    ['treat', 'Drag or flick a treat to her'],
    ['go', 'Tap the grass to send her there'],
    ['look', 'Drag the lawn to look around'],
  ];
  const known = new Set((store.get('tips') || '').split(',').filter(Boolean));
  let tipIn = 3.2, tip = null;
  touch.did = (k) => {
    if (known.has(k)) return;
    known.add(k);
    store.set('tips', [...known].join(','));
    if (tip === k) { $('hint').classList.remove('on'); tip = null; tipIn = 3.5; }
  };
  const tips = (dt) => {
    if (tip || (tipIn -= dt) > 0) return;
    const t = TIPS.find(([k]) => !known.has(k));
    if (!t) { tipIn = 1e9; return; }
    tip = t[0];
    $('hint').textContent = t[1];
    $('hint').classList.add('on');
  };

  // ---------------------------------------------------------------- frame
  dog.onStep = (f) => { if (dog.speed > 0.3) sound.step(clamp(dog.speed, 0.4, 1.4)); };
  let shown = '';
  const labels = () => {
    const p = brain.name === 'treat' ? '' : dog.posture;
    if (p === shown) return;
    shown = p;
    for (const [id, pose, a, b] of [['sit', 'sit', 'Sit', 'Stand'], ['lie', 'lie', 'Lie down', 'Get up']]) {
      const on = p === pose || (id === 'lie' && p === 'belly');
      $(id).setAttribute('aria-pressed', on);
      $(id).lastElementChild.textContent = on ? b : a;
    }
  };
  const step = (dt) => {
    model.shared.uTime.value += dt;
    touch.update(dt);
    brain.update(dt);
    dog.update(dt);
    treats.update(dt);
    ball.update(dt, dog);
    fx.update(dt);
    view.update(dt, dog);
    world.update(view.focus, view.cam);
    sound.pant(dog.panting, Math.sin(dog.breath));
    sound.update(dt);
    // grass lies down under paws, tummies and the ball
    const p = world.press.value;
    dog.feet.forEach((f, i) => p[i].set(f.P.x, f.P.y + f.up - 0.03, f.P.z, 0.052));
    const low = Math.max(dog.front.x, dog.roll.x);
    p[4].set(dog.pos.x, low > 0.3 ? 0 : 1, dog.pos.z, 0.10 + 0.16 * low);
    p[5].set(ball.pos.x, ball.pos.y - 0.03, ball.pos.z, 0.045);
    labels();
    tips(dt);
  };
  const frame = (t) => {
    if (!run) return;
    requestAnimationFrame(frame);
    if (t - last < 10.5 && t > last) return; // 120 Hz screens: 60 is plenty, and kinder to the battery
    // after a pause the first timestamp can be older than `last`; time must never run backwards
    const dt = clamp((t - last) / 1000, 0, 0.1);
    last = t;
    watchSpeed(dt);
    step(Math.min(dt, 0.05));
    renderer.render(scene, view.cam);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { run = false; sound.ctx?.suspend(); } else if (!run) { run = true; last = performance.now(); grace = 1; sound.ctx?.resume(); requestAnimationFrame(frame); }
  });

  brain.look('you', 6);
  brain.idle = 7;
  for (let i = 0; i < 150; i++) step(1 / 60); // let her sit, and her ears settle, before the curtain goes up
  renderer.compile(scene, view.cam);
  renderer.render(scene, view.cam);
  requestAnimationFrame(frame);
  $('cover').classList.add('gone');
  setTimeout(() => $('cover').remove(), 700);
  // handy in the browser console, and for tests
  window.gracie = { dog, brain, view, world, treats, ball, touch, sound, fx, model, renderer, scene, step, setLevel, THREE, density(d) { density = d; fixed = true; resize(); }, blanket: BLANKET, pause(p = true) { run = !p; if (!p) { last = performance.now(); requestAnimationFrame(frame); } }, get level() { return level; } };
}

start();
