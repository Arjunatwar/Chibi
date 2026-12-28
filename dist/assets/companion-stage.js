import * as THREE from './three.module.min.js';

import { createListener, encodeWav16k } from './voice-client.js';
// - Strict single-owner Animation State Machine (zero overlapping/interfering animations!)
// - Smooth climb_down (prep peek -> parabolic hop -> soft landing crouch), zero teleporting!
// - Edge-only autonomous roaming (NEVER wanders to the center of your screen on her own!)
// - Always-on-top & Game/Fullscreen Auto-Pause (0% GPU/CPU/mic in fullscreen games/videos!)
// - On-demand 3D keyboard (ONLY comes out when you explicitly ask Chibi to type/write/press Enter!)
// - Live global cursor tracking & reactions (headpat rubs, swooshes, curious peeks!)
// - Proper perched actions (legs stay bent cleanly over window titlebar when reading/typing!)
// - Voice mode with a single microphone and local confirmations.

const WIN_W = 340;
const WIN_H = 420;
const FEET_SCREEN_Y = 418;
const PX_PER_UNIT = 208;
const MODEL_YAW_OFFSET = 0;
const TEXTURE_FLIP_Y = true;

const API_BASE = window.location.origin;
const invoke = window.__TAURI__?.core?.invoke
  ? (cmd, args) => window.__TAURI__.core.invoke(cmd, args)
  : async () => null;

const canvas = document.getElementById('kc-canvas');
const bubbleEl = document.getElementById('kc-bubble');
const particlesEl = document.getElementById('kc-particles');
const menuEl = document.getElementById('kc-menu');
const chatForm = document.getElementById('kc-chat');
const chatInput = document.getElementById('kc-chat-input');

const FALL_ANGRY_LINES = [
  'Hey! I was sitting on that tab!',
  'Whoa— why did you close my seat?!',
  'Dummy! Warn me before moving my tab!',
  'Ack! My comfy spot is gone!',
  'Rude! I just got comfortable up there!',
  'Hey! Give me a heads up next time!'
];
const THROW_MAD_LINES = [
  'HEY! DON’T THROW ME!!',
  'OW! STOP FLINGING ME AROUND!',
  'WHAT IS WRONG WITH YOU?! I’M NOT A BALL!',
  'AAAH! PUT ME DOWN GENTLY!',
  'RUDE!! MY HEAD IS SPINNING!'
];
const THROW_AFTER_LINES = [
  'I am SO mad at you right now!',
  'Do that again and I’m messing up your icons!',
  'Ugh! Say sorry right now!',
  'Seriously?! I’m dizzy AND furious!',
  'Hmph! Don’t touch me for a second!'
];
const HEADPAT_LINES = ['Ehehe~ nice pat!', 'Pat pat… fine, I like it.', 'Hehe, thanks~', 'Ooh, gentle!', 'More pats? Okay, maybe.', 'That actually feels cozy~'];
const POKE_LINES = ['Hey! Watch it!', 'Quit poking me~', 'Hm? What do you want?', 'Ack! Startled me!', 'Boop? Really?', 'Poking won’t make me work faster!'];
const BORED_LINES = ['So quiet right now…', 'Hmm… kinda bored…', 'Nothing going on, huh…', 'Guess I’ll read a bit.', 'Slow day on the taskbar…', 'Just vibing over here.'];
const SLEEPY_LINES = ['Getting kinda sleepy…', 'Resting my eyes a sec…', 'Little bit drowsy…', 'Nap time soon?'];
const POUTY_LINES = ['Hmph. Ignoring me, huh.', 'Fine, I’ll entertain myself.', 'I see how it is…', 'Quiet treatment today?'];
const BOOK_LINES = ['This chapter is interesting.', 'Reading quietly…', 'Didn’t expect that twist!', 'Good story so far.', 'Flipping to the next page…', 'Quiet reading time~'];
const CHAIR_LINES = ['Taking a quick seat.', 'Chair time for a bit.', 'Feet needed a break!', 'Cozy break~'];
const MOVIE_LINES = ['Movie time! Popcorn ready~', 'Cozy movie seat deployed!', 'Best seat in the house!'];
const VIDEO_WATCH_LINES = ['Ooh, what are we watching?', 'Grabbing my chair to watch~', 'Pulling up a seat!'];
const SHORT_LINES = ['Scrolling reels~', 'Ooh, quick reel!', 'Fun clip!'];
const CLIMB_LINES = ['Ooh, windowed tab! Climbing up~', 'Going to check out that edge.', 'Climbing up~', 'Looks comfy up there!', 'Heading up top~'];
const HOP_DOWN_LINES = ['Hopping down~', 'Heading back to the taskbar!', 'Coming down carefully!', 'Geronimo~', 'Time to stretch my legs!'];

const _bag = new Map();
function pick(arr, key = null) {
  if (!arr || !arr.length) return '';
  if (arr.length === 1) return arr[0];
  const id = key || arr[0];
  const prev = _bag.get(id) || [];
  const pool = arr.filter((x) => !prev.includes(x));
  const chosen = (pool.length ? pool : arr)[Math.floor(Math.random() * (pool.length ? pool.length : arr.length))];
  prev.push(chosen);
  while (prev.length > Math.min(3, arr.length - 1)) prev.shift();
  _bag.set(id, prev);
  return chosen;
}
function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
function damp(cur, target, lambda, dt) { return THREE.MathUtils.lerp(cur, target, 1 - Math.exp(-lambda * dt)); }
function dampAngle(cur, target, lambda, dt) {
  let diff = ((target - cur + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return cur + diff * (1 - Math.exp(-lambda * dt));
}

// --- Renderer, Scene, Camera, Soft Anime Lighting ---
const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'default' });
renderer.setPixelRatio(Math.min(Math.max((window.devicePixelRatio || 1) * 1.5, 2.0), 3.0));
renderer.setSize(WIN_W, WIN_H, false);
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
// Flatter portrait FOV eliminates wide-angle distortion when scaled up!
const camera = new THREE.PerspectiveCamera(26, WIN_W / WIN_H, 0.1, 30);
camera.position.set(0.05, 1.21, 4.32);
camera.lookAt(0, 1.00, 0);

scene.add(new THREE.HemisphereLight(0xfffaff, 0x8070a8, 1.85));
const keyLight = new THREE.DirectionalLight(0xfff6ee, 1.48); keyLight.position.set(2.2, 3.6, 3.4); scene.add(keyLight);
const fillLight = new THREE.DirectionalLight(0xd0eeff, 0.78); fillLight.position.set(-2.5, 1.9, 2.5); scene.add(fillLight);
const rimLight = new THREE.DirectionalLight(0xffc8ec, 0.85); rimLight.position.set(-0.6, 2.6, -2.8); scene.add(rimLight);

const stageGroup = new THREE.Group();
scene.add(stageGroup);

const shadowDisc = (() => {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0, 'rgba(8, 12, 26, 0.42)');
  g.addColorStop(0.55, 'rgba(8, 12, 26, 0.18)');
  g.addColorStop(1, 'rgba(8, 12, 26, 0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(0.95, 0.56),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0.72 })
  );
  m.rotation.x = -Math.PI / 2; m.position.y = 0.003;
  return m;
})();
stageGroup.add(shadowDisc);

function roundedRectShape(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

// --- True 3D Chair (hidden unless posture === 'chair') ---
function build3DChair() {
  const group = new THREE.Group(); group.visible = false; group.scale.setScalar(0.001);
  const shellMat = new THREE.MeshStandardMaterial({ color: 0x1a1e35, roughness: 0.58, metalness: 0.16 });
  const cushionMat = new THREE.MeshStandardMaterial({ color: 0x2d3258, roughness: 0.78, metalness: 0.06 });
  const bolsterMat = new THREE.MeshStandardMaterial({ color: 0x3b4170, roughness: 0.72, metalness: 0.08 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd0d8ea, roughness: 0.24, metalness: 0.85 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x20253a, roughness: 0.42, metalness: 0.65 });
  const ledMat = new THREE.MeshStandardMaterial({ color: 0x4ad6ff, emissive: 0x35bfff, emissiveIntensity: 1.4, roughness: 0.3 });
  const pillowMat = new THREE.MeshStandardMaterial({ color: 0x8a78f0, roughness: 0.82, metalness: 0.04 });

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.055, 16), darkMetalMat); hub.position.y = 0.075; group.add(hub);
  for (let i = 0; i < 5; i++) {
    const arm = new THREE.Group(); arm.rotation.y = (i / 5) * Math.PI * 2 + 0.3;
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.026, 0.24), darkMetalMat); sp.position.set(0, 0.062, 0.12); sp.rotation.x = 0.09; arm.add(sp);
    const pn = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.03, 10), chromeMat); pn.position.set(0, 0.038, 0.225); arm.add(pn);
    const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.026, 14), shellMat); wh.rotation.z = Math.PI / 2; wh.position.set(0, 0.026, 0.225); arm.add(wh);
    group.add(arm);
  }
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.18, 16), chromeMat); stem.position.y = 0.17; group.add(stem);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.030, 0.18), darkMetalMat); plate.position.set(0, 0.248, -0.01); group.add(plate);
  // Compact chibi-proportioned seat (top at y=0.322, front edge at chair-local z=+0.177) so knees clear cleanly!
  const seatGeo = new THREE.ExtrudeGeometry(roundedRectShape(0.42, 0.28, 0.07), { depth: 0.052, bevelEnabled: true, bevelSegments: 4, steps: 1, bevelSize: 0.022, bevelThickness: 0.020 }); seatGeo.rotateX(Math.PI / 2);
  const seat = new THREE.Mesh(seatGeo, cushionMat); seat.position.set(0, 0.302, 0.015); group.add(seat);
  for (const sx of [-1, 1]) {
    const sb = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.20, 6, 12), bolsterMat); sb.rotation.x = Math.PI / 2; sb.position.set(sx * 0.20, 0.312, 0.015); group.add(sb);
  }
  const back = new THREE.Group(); back.position.set(0, 0.295, -0.145); back.rotation.x = -0.18; group.add(back);
  const bs = new THREE.Mesh(new THREE.ExtrudeGeometry(roundedRectShape(0.44, 0.62, 0.10), { depth: 0.045, bevelEnabled: true, bevelSegments: 4, steps: 1, bevelSize: 0.022, bevelThickness: 0.022 }), shellMat); bs.position.set(0, 0.34, -0.025); back.add(bs);
  const bp = new THREE.Mesh(new THREE.ExtrudeGeometry(roundedRectShape(0.35, 0.52, 0.075), { depth: 0.035, bevelEnabled: true, bevelSegments: 3, steps: 1, bevelSize: 0.018, bevelThickness: 0.018 }), cushionMat); bp.position.set(0, 0.33, 0.018); back.add(bp);
  for (const sx of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.44, 6, 12), bolsterMat); w.position.set(sx * 0.195, 0.32, 0.042); w.rotation.z = sx * -0.06; back.add(w);
    const l = new THREE.Mesh(new THREE.CapsuleGeometry(0.0085, 0.46, 4, 8), ledMat); l.position.set(sx * 0.23, 0.33, 0.02); l.rotation.z = sx * -0.04; back.add(l);
  }
  const pl = new THREE.Mesh(new THREE.ExtrudeGeometry(roundedRectShape(0.24, 0.11, 0.045), { depth: 0.035, bevelEnabled: true, bevelSegments: 4, steps: 1, bevelSize: 0.018, bevelThickness: 0.018 }), pillowMat); pl.position.set(0, 0.56, 0.055); back.add(pl);
  for (const sx of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.18, 10), darkMetalMat); post.position.set(sx * 0.25, 0.36, 0.015); group.add(post);
    const pg = new THREE.ExtrudeGeometry(roundedRectShape(0.066, 0.21, 0.024), { depth: 0.02, bevelEnabled: true, bevelSegments: 3, steps: 1, bevelSize: 0.01, bevelThickness: 0.01 }); pg.rotateX(Math.PI / 2);
    const pad = new THREE.Mesh(pg, bolsterMat); pad.position.set(sx * 0.25, 0.455, 0.035); group.add(pad);
  }
  group.position.set(0, 0, -0.065); group.rotation.y = 0.32;
  group.userData = { ledMat };
  return group;
}

function makePageTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fbf4e4'; ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = 'rgba(72, 62, 86, 0.32)';
  for (let y = 34; y < 224; y += 16) ctx.fillRect(28, y, y % 48 === 2 ? 132 : 186, 4);
  ctx.fillStyle = '#d482b8'; ctx.fillRect(28, 18, 92, 7);
  return new THREE.CanvasTexture(c);
}

function build3DBook() {
  const group = new THREE.Group(); group.visible = false; group.scale.setScalar(0.001);
  const coverMat = new THREE.MeshStandardMaterial({ color: 0x6746a6, roughness: 0.56, metalness: 0.14 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.3, metalness: 0.78 });
  const pageTex = makePageTexture(); pageTex.colorSpace = THREE.SRGBColorSpace;
  const pageMat = new THREE.MeshStandardMaterial({ map: pageTex, roughness: 0.9, side: THREE.DoubleSide });
  const blockMat = new THREE.MeshStandardMaterial({ color: 0xf4ead4, roughness: 0.92 });
  const ribbonMat = new THREE.MeshStandardMaterial({ color: 0xff6ea8, roughness: 0.65, side: THREE.DoubleSide });

  group.add(new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.194, 0.032), coverMat));
  for (const by of [-0.06, 0.06]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.016, 0.034), goldMat); band.position.y = by; group.add(band);
  }
  // Open book wings form a crisp V facing +Z (toward Chibi!). User sees purple hardcover + gold diamond crests + ribbon.
  const buildWing = (dir) => {
    const w = new THREE.Group(); w.rotation.y = dir * -0.42;
    const cov = new THREE.Mesh(new THREE.BoxGeometry(0.148, 0.196, 0.014), coverMat); cov.position.set(dir * 0.075, 0, -0.010); w.add(cov);
    const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.021, 0), goldMat);
    crest.scale.set(1, 1.15, 0.25); crest.position.set(dir * 0.078, 0.01, -0.020); w.add(crest);
    const blk = new THREE.Mesh(new THREE.BoxGeometry(0.132, 0.178, 0.018), blockMat); blk.position.set(dir * 0.068, 0, 0.005); w.add(blk);
    const pg = new THREE.Mesh(new THREE.PlaneGeometry(0.128, 0.174), pageMat); pg.position.set(dir * 0.068, 0, 0.016); w.add(pg);
    return w;
  };
  group.add(buildWing(-1), buildWing(1));
  // Flipping leaf strictly rotates inside [-0.42 .. -(Math.PI - 0.42)] on the OPEN (+Z) side — NEVER clips through the back cover!
  const flipPivot = new THREE.Group(); flipPivot.position.set(0, 0, 0.018);
  const fg = new THREE.PlaneGeometry(0.118, 0.166, 6, 1); fg.translate(0.059, 0, 0);
  flipPivot.add(new THREE.Mesh(fg, pageMat)); group.add(flipPivot);
  const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(0.016, 0.105), ribbonMat); ribbon.position.set(0.006, -0.114, -0.018); ribbon.rotation.z = 0.08; group.add(ribbon);
  group.userData = { flipPivot };
  return group;
}

function build3DKeyboard() {
  const group = new THREE.Group(); group.visible = false; group.scale.setScalar(0.001);
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x162444, emissive: 0x2088cc, emissiveIntensity: 0.45, transparent: true, opacity: 0.90, roughness: 0.25, metalness: 0.4 });
  const bg = new THREE.ExtrudeGeometry(roundedRectShape(0.46, 0.17, 0.024), { depth: 0.012, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.006, bevelSegments: 2 }); bg.rotateX(Math.PI / 2);
  group.add(new THREE.Mesh(bg, frameMat));
  const keys = [];
  for (const r of [{ z: -0.044, count: 9, w: 0.036 }, { z: 0, count: 7, w: 0.038 }, { z: 0.044, count: 6, w: 0.042 }]) {
    const gap = 0.006, tw = r.count * r.w + (r.count - 1) * gap;
    for (let i = 0; i < r.count; i++) {
      const kMat = new THREE.MeshStandardMaterial({ color: 0x72e4ff, emissive: 0x35c4ff, emissiveIntensity: 0.55, transparent: true, opacity: 0.92, roughness: 0.2 });
      const key = new THREE.Mesh(new THREE.BoxGeometry((r.z > 0.03 && i === 2) ? r.w * 2.1 : r.w, 0.012, 0.03), kMat);
      key.position.set(-tw / 2 + i * (r.w + gap) + r.w / 2 - 0.015, 0.014, r.z); group.add(key); keys.push(key);
    }
  }
  // Dedicated oversized glowing ENTER keycap on the right side for visible hand-press animation!
  const enterMat = new THREE.MeshStandardMaterial({ color: 0x4affb8, emissive: 0x20e69a, emissiveIntensity: 0.75, transparent: true, opacity: 0.96, roughness: 0.18 });
  const enterKey = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.018, 0.058), enterMat);
  enterKey.position.set(0.165, 0.018, 0.004);
  group.add(enterKey);
  group.userData = { keys, enterKey, enterMat };
  return group;
}

function build3DPortal() {
  const group = new THREE.Group(); group.visible = false; group.scale.setScalar(0.001);
  const outer = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.011, 10, 32), new THREE.MeshStandardMaterial({ color: 0x4ae4ff, emissive: 0x26b8ff, emissiveIntensity: 1.5, roughness: 0.2 }));
  const inner = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.007, 10, 28), new THREE.MeshStandardMaterial({ color: 0xb68aff, emissive: 0x8a54ff, emissiveIntensity: 1.2, roughness: 0.25 }));
  const cube = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.068, 0.068), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x45d8ff, emissiveIntensity: 0.9, roughness: 0.18, metalness: 0.35 }));
  group.add(outer, inner, cube); group.userData = { outer, inner, cube };
  return group;
}

function build3DPopcorn() {
  const group = new THREE.Group(); group.visible = false; group.scale.setScalar(0.001);
  const c = document.createElement('canvas'); c.width = 128; c.height = 128; const ctx = c.getContext('2d');
  for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 === 0 ? '#e63946' : '#fff8ee'; ctx.fillRect(i * 16, 0, 16, 128); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.04, 0.125, 16), new THREE.MeshStandardMaterial({ map: t, roughness: 0.72 })); cup.position.y = 0.062; group.add(cup);
  const pm = new THREE.MeshStandardMaterial({ color: 0xffdf7e, roughness: 0.85 });
  for (let i = 0; i < 14; i++) { const pf = new THREE.Mesh(new THREE.SphereGeometry(0.014 + (i % 3) * 0.004, 8, 8), pm); pf.position.set(Math.cos(i * 2.1) * ((i % 4) * 0.012), 0.126 + (i < 5 ? 0.018 : 0.004), Math.sin(i * 2.1) * ((i % 4) * 0.012)); group.add(pf); }
  return group;
}

const chair3D = build3DChair(); stageGroup.add(chair3D);
const popcorn3D = build3DPopcorn(); popcorn3D.position.set(0.255, 0.465, 0.04); chair3D.add(popcorn3D);
const book3D = build3DBook();
const keyboard3D = build3DKeyboard();
const portal3D = build3DPortal();

// --- Detached Articulated Toy Arms + Tightly Tucked Inner Torso/Skirt Core (no back bleed!) ---
function attachArticulatedDollArms(bonesMap) {
  const dressMat = new THREE.MeshStandardMaterial({ color: 0xD89178, roughness: 0.80, metalness: 0.0, emissive: 0x22100c, emissiveIntensity: 0.10 });
  const coreMat = new THREE.MeshStandardMaterial({ color: 0xB8735C, roughness: 0.88, metalness: 0.0 });
  const laceMat = new THREE.MeshStandardMaterial({ color: 0xFFF4EC, roughness: 0.74, metalness: 0.0, emissive: 0x1a1512, emissiveIntensity: 0.08 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xCFA288, roughness: 0.74, metalness: 0.0, emissive: 0x20110c, emissiveIntensity: 0.08 });

  // Seamless flared inner dress lining strictly inside torso/waist/hips (y=0.17..0.41)
  // Seals 100% of side armhole & skirt cuts when walking/turning sideways — never pokes under legs when sitting!
  const sealMat = new THREE.MeshStandardMaterial({ color: 0xC98068, roughness: 0.84, emissive: 0x1e0e0a, emissiveIntensity: 0.08 });
  if (bonesMap.Spine) {
    const bodiceSeal = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.076, 0.175, 20), sealMat);
    bodiceSeal.scale.set(1.18, 1.0, 0.72);
    bodiceSeal.position.set(0, 0.042, 0.004);
    bonesMap.Spine.add(bodiceSeal);
  }
  if (bonesMap.Hips) {
    const waistBell = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.118, 0.145, 22), sealMat);
    waistBell.scale.set(1.16, 1.0, 0.82);
    waistBell.position.set(0, 0.014, 0.005);
    bonesMap.Hips.add(waistBell);
  }

  for (const side of ['Left', 'Right']) {
    const dir = side === 'Left' ? -1 : 1;
    const armB = bonesMap[`${side}Arm`];
    const foreB = bonesMap[`${side}ForeArm`];
    const handB = bonesMap[`${side}Hand`];
    if (!armB || !foreB || !handB) continue;

    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.044, 18, 16), dressMat);
    puff.scale.set(1.04, 1.12, 1.02);
    puff.position.set(dir * 0.008, -0.006, 0.0);
    armB.add(puff);

    const upCap = new THREE.Mesh(new THREE.CapsuleGeometry(0.020, 0.040, 8, 14), skinMat);
    upCap.position.set(dir * 0.019, -0.040, 0.0);
    upCap.rotation.z = dir * 0.46;
    armB.add(upCap);

    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.027, 0.0072, 10, 20), laceMat);
    cuff.position.set(dir * 0.019, -0.041, 0.0);
    cuff.rotation.x = Math.PI / 2;
    cuff.rotation.y = dir * 0.42;
    armB.add(cuff);

    foreB.add(new THREE.Mesh(new THREE.SphereGeometry(0.0195, 14, 12), skinMat));
    const foreCap = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.046, 8, 14), skinMat);
    foreCap.position.set(dir * 0.015, -0.034, 0.0);
    foreCap.rotation.z = dir * 0.42;
    foreB.add(foreCap);

    handB.add(new THREE.Mesh(new THREE.SphereGeometry(0.0155, 12, 10), skinMat));
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.023, 16, 14), skinMat);
    palm.scale.set(0.86, 1.16, 0.62);
    palm.position.set(dir * 0.004, -0.018, 0.002);
    palm.rotation.z = dir * 0.14;
    handB.add(palm);

    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.0075, 0.012, 6, 10), skinMat);
    thumb.position.set(-dir * 0.012, -0.012, 0.009);
    thumb.rotation.z = -dir * 0.62;
    thumb.rotation.x = -0.35;
    handB.add(thumb);
  }
}

// --- 2D Speaking Mouth Rig (synced to real Gemini Live audio + speech-bubble cadence!) ---
let mouthGroup = null;
function attachSpeakingMouth(headBone) {
  if (!headBone) return;
  const g = new THREE.Group();
  g.position.set(0, 0.080, 0.214);
  g.visible = false;
  const rim = new THREE.Mesh(
    new THREE.SphereGeometry(0.020, 18, 12),
    new THREE.MeshBasicMaterial({ color: 0x5f1c28, polygonOffset: true, polygonOffsetFactor: -1 })
  );
  rim.scale.set(1.02, 0.62, 0.12);
  const inner = new THREE.Mesh(
    new THREE.SphereGeometry(0.0185, 18, 12),
    new THREE.MeshBasicMaterial({ color: 0x9c3548, polygonOffset: true, polygonOffsetFactor: -2 })
  );
  inner.position.set(0, -0.0005, 0.0012);
  inner.scale.set(0.95, 0.56, 0.12);
  const tongue = new THREE.Mesh(
    new THREE.SphereGeometry(0.012, 14, 10),
    new THREE.MeshBasicMaterial({ color: 0xf48b9c, polygonOffset: true, polygonOffsetFactor: -3 })
  );
  tongue.position.set(0, -0.0055, 0.0024);
  tongue.scale.set(0.98, 0.48, 0.10);
  g.add(rim, inner, tongue);
  headBone.add(g);
  mouthGroup = g;
}

// --- 20-Bone Chibi Model Loader ---
let chibiReady = false;
const chibiRoot = new THREE.Group();
chibiRoot.rotation.y = MODEL_YAW_OFFSET;
stageGroup.add(chibiRoot);
// Attach hand/body props directly to chibiRoot so they ALWAYS turn, bounce, crouch, and perch WITH her!
chibiRoot.add(book3D);
chibiRoot.add(keyboard3D);
chibiRoot.add(portal3D);
const bonesByName = {};
const toyOverrides = {};

let mochi = null;
async function loadChibiModel() {
  try {
    const meta = await (await fetch('/assets/chibi/chibi_meta.json?v=10')).json();
    if (state.characterId === 'mochi') {
      const { createMochi } = await import('./mochi.js');
      mochi = createMochi(meta);
      Object.assign(bonesByName,mochi.bones);
      chibiRoot.add(mochi.root);
      chibiReady = true;
      showBubble(state.listenEnabled ? 'Hi! I’m Chibi. How can I help?' : 'Hi! You can turn Voice on from my menu.', 'curious', '', 3300);
      reportHitRects(true);
      return;
    }
    const buf = await (await fetch('/assets/chibi/chibi_mesh.bin?v=10')).arrayBuffer();
    const pos = new Float32Array(buf, meta.parts.position.offset, meta.parts.position.bytes / 4);
    const norm = new Float32Array(buf, meta.parts.normal.offset, meta.parts.normal.bytes / 4);
    const uv = new Float32Array(buf, meta.parts.uv.offset, meta.parts.uv.bytes / 4);
    const skinIdx = new Uint16Array(buf, meta.parts.skinIndex.offset, meta.parts.skinIndex.bytes / 2);
    const skinWt = new Float32Array(buf, meta.parts.skinWeight.offset, meta.parts.skinWeight.bytes / 4);
    const idx = new Uint32Array(buf, meta.parts.index.offset, meta.parts.index.bytes / 4);

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geom.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
    geom.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geom.setAttribute('skinIndex', new THREE.BufferAttribute(skinIdx, 4));
    geom.setAttribute('skinWeight', new THREE.BufferAttribute(skinWt, 4));
    geom.setIndex(new THREE.BufferAttribute(idx, 1));
    geom.computeBoundingSphere();

    const albedo = await new Promise((resolve) => {
      new THREE.TextureLoader().load(
        `/assets/chibi/${meta.textures.albedo || 'albedo_2k.png'}?v=10`,
        (tex) => {
          tex.flipY = TEXTURE_FLIP_Y; tex.colorSpace = THREE.SRGBColorSpace;
          tex.generateMipmaps = false;
          tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
          tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;
          resolve(tex);
        },
        undefined, () => resolve(null)
      );
    });

    const mat = new THREE.MeshStandardMaterial({
      map: albedo, roughness: 0.76, metalness: 0.0,
      emissive: new THREE.Color(0x281816), emissiveIntensity: 0.13, side: THREE.DoubleSide
    });

    const bones = meta.bones.map((b) => {
      const bone = new THREE.Bone(); bone.name = b.name; bonesByName[b.name] = bone; return bone;
    });
    meta.bones.forEach((b, i) => {
      if (b.parent >= 0) {
        const pp = meta.bones[b.parent].pos;
        bones[i].position.set(b.pos[0] - pp[0], b.pos[1] - pp[1], b.pos[2] - pp[2]);
        bones[b.parent].add(bones[i]);
      } else {
        bones[i].position.set(b.pos[0], b.pos[1], b.pos[2]);
      }
    });

    attachArticulatedDollArms(bonesByName);
    attachSpeakingMouth(bonesByName.Head);

    const skinned = new THREE.SkinnedMesh(geom, mat);
    skinned.name = 'CuteGirlChibi';
    skinned.frustumCulled = false;
    skinned.add(bones[0]);
    skinned.bind(new THREE.Skeleton(bones));
    chibiRoot.add(skinned);
    chibiReady = true;
    showBubble('Hi! I’m Chibi. How can I help?', 'curious', '👂', 3400);
    reportHitRects(true);
  } catch (err) {
    showBubble(`Model error: ${String(err.message || err)}`, 'angry', '❗', 8000);
  }
}

// --- Strict Single-Owner Animation Priorities ---
const PRIO = {
  REST: 0,      // idle, sit_chair, sit_edge
  AUTO: 1,      // walk, read_book, wave, pout, spin, play_around, dance_music
  USER: 2,      // explicit tool/chat/reaction animations (typing, open_app, arrange, minimize, maximize, jump_happy, sad_pout)
  TRANS: 3,     // uninterruptible spatial transitions (climb_up, climb_down, fall, angry_fall)
  HARD: 4       // physical override (drag, paused)
};

// --- State ---
const state = {
  screen: { x: 0, y: 0, w: 1536, h: 816, scale: 1.25 },
  scale: 0.72,
  winX: 1166,
  winY: 396,
  targetX: null,
  vy: 0,
  vx: 0,
  isDragging: false,
  dragVelX: 0,

  // Strict FSM
  posture: 'floor',      // 'floor' | 'chair' | 'perch'
  anim: 'idle',
  animPriority: PRIO.REST,
  animUntil: 0,
  queuedAction: null,    // executes only AFTER climb_down lands!

  // Spatial sub-machines
  climbTarget: null,     // { hwnd, targetX, targetY, winX, winY, w, phase: 'walk_to_x' | 'ascending' }
  hopDown: null,         // { phase: 'prep' | 'hop' | 'land', timer: 0, destX: null }
  fallMode: 'none',      // 'none' | 'angry' | 'drop'
  anchorHwnd: null, anchorWinX: 0, anchorWinY: 0, anchorMissed: 0,

  // Mood
  mood: 'curious',
  moodUntil: performance.now() + 26000,
  facingYaw: 0,

  // Settings synced with Settings window
  autoMovieChair: true,
  autoMediaReact: true,
  webSearchSuggest: true,
  autoClimb: true,
  pauseInFullscreen: true,
  alwaysOnTop: true,
  cursorReact: true,
  iconPlay: true,
  voiceEnabled: false,
  paused: false,
  onDesktop: false,

  // Live telemetry (event-based mouse reactions — NO nonstop cursor staring, NO background typing watch!)
  cursorX: 0, cursorY: 0, prevCursorX: 0, prevCursorY: 0, prevCursorAt: 0,
  glanceUntil: 0, glanceYaw: 0, glancePitch: 0,
  headpatLastDir: 0, headpatSwipes: 0, headpatWindowAt: 0, headpatCooldownAt: 0,
  shakeLastDir: 0, shakeSwipes: 0, shakeWindowAt: 0, shakeCooldownAt: 0,
  lastClickSeq: -1, clickTimes: [], clickBurstCooldownAt: 0,
  dragWatchDist: 0, dragStartX: 0, dragStartY: 0, dragReactCooldownAt: 0,
  swooshCooldownAt: 0, hoverStartAt: 0, hoverCooldownAt: 0,
  lastIconPlayAt: performance.now() + 90000,
  lastBodyReportAt: 0,
  pressEnterStartAt: 0,
  pressEnterSparked: false,
  pendingIconMoves: null,
  iconTask: null,        // { queue, idx, phase: 'approach' | 'reach' | 'carry' | 'return', targetX, targetY, destIconX, destIconY, timer, workW, workH, committed }
  cornerMove: null,      // { targetX, targetY, topCorner: boolean }
  pushIconStartAt: 0,
  pushIconCommitted: false,
  talkUntil: 0,
  mouthOpenAmount: 0,
  stayInCenter: false,

  movieMode: false, movieTitle: '',
  mediaKind: 'none',       // 'none' | 'music' | 'video'
  mediaSubtype: '',        // '' | 'movie' | 'video' | 'short'
  mediaKey: '',
  manualStandVideoKey: '',
  lastShortBubbleAt: 0,
  lastChairBubbleKey: '',
  mediaTitle: '',
  mediaArtist: '',
  danceStyle: 'pop_groove',
  mediaAudio: { active: false, rms: 0, energy: 0, bass: 0, mid: 0, treble: 0, bpm: 112, beatSeq: 0 },
  lastBeatSeq: 0,
  beatPulse: 0,
  beatCount: 0,
  beatPhase: 0,
  lastMediaPollAt: 0,
  lastDlPollAt: 0,
  dlTracker: new Map(),
  lastMediaBubbleKey: '',
  askedMediaKeys: new Set(),
  lastVideoReactAt: 0,
  videoSpikeUntil: 0,
  mediaTestOverride: null, // optional test hook for visual verification
  seenSearchKeys: new Set(),
  seenSiteKeys: new Set(),
  lastBrowserSearch: null, // { engine, query }
  lastSiteAskAt: 0,
  lastSearchSuggestAt: 0,
  searchSuggestBusy: false,
  dizzyUntil: 0,
  followUpUntil: 0,
  menuOpen: false, chatOpen: false,
  idleNextAt: performance.now() + 7500,
  lastWinPollAt: 0, lastTelemAt: 0, lastMoveSentAt: 0, lastRectSentAt: 0, lastAutoClimbAt: 0, lastStateSyncAt: 0,
  windows: [], seenHwnds: null, history: [], angryUntil: 0, angryPranksLeft: 0, nextAngryPrankAt: 0, angryPrank: null, busySpeaking: false
};

// Props strictly follow active FSM state — zero mixed/leaking props!
function syncPropsWanted() {
  state.chairWanted = state.posture === 'chair' && state.anim !== 'fall' && state.anim !== 'drag' && state.anim !== 'climb_up' && state.anim !== 'climb_down';
  state.bookWanted = state.anim === 'read_book';
  state.kbWanted = state.anim === 'typing' || state.anim === 'press_enter';
  state.portalWanted = state.anim === 'open_app';
}
state.chairScale = 0; state.bookScale = 0; state.kbScale = 0; state.portalScale = 0;
state.chairWanted = false; state.bookWanted = false; state.kbWanted = false; state.portalWanted = false;

function restingAnimForPosture() {
  if (state.posture === 'perch' && state.anchorHwnd !== null) return 'sit_edge';
  if (state.posture === 'chair') return 'sit_chair';
  if (state.posture === 'taskbar_sit') return 'sit_taskbar';
  return 'idle';
}

function getMonitors() {
  const list = Array.isArray(state.screen?.monitors)
    ? state.screen.monitors.filter((m) => m && Number.isFinite(m.x) && Number.isFinite(m.y) && m.w > 200 && m.h > 200)
    : [];
  if (list.length) return list.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  return [{ x: state.screen.x, y: state.screen.y, w: state.screen.w, h: state.screen.h, primary: true }];
}
function monitorAtX(cx = state.winX + WIN_W / 2) {
  const mons = getMonitors();
  for (const m of mons) {
    if (cx >= m.x && cx <= m.x + m.w) return m;
  }
  let best = mons[0];
  let bestDist = Infinity;
  for (const m of mons) {
    const dist = cx < m.x ? (m.x - cx) : (cx - (m.x + m.w));
    if (dist < bestDist) { bestDist = dist; best = m; }
  }
  return best;
}
function virtualXBounds() {
  const mons = getMonitors();
  let minX = Infinity, maxX = -Infinity;
  for (const m of mons) {
    if (m.x < minX) minX = m.x;
    if (m.x + m.w > maxX) maxX = m.x + m.w;
  }
  return { minX, maxX };
}
function monitorIndexAtX(cx = state.winX + WIN_W / 2) {
  const mons = getMonitors();
  const cur = monitorAtX(cx);
  const idx = mons.findIndex((m) => m.x === cur.x && m.y === cur.y);
  return idx >= 0 ? idx : 0;
}
function hipsEdgeOffsetPx() { return Math.round(0.14 * PX_PER_UNIT * state.scale); }
function sitEdgeHipsScreenY() { return FEET_SCREEN_Y - hipsEdgeOffsetPx(); }
function floorWinYAt(cx = state.winX + WIN_W / 2) {
  const m = monitorAtX(cx);
  return m.y + m.h - WIN_H;
}
function floorWinY() { return floorWinYAt(state.winX + WIN_W / 2); }
function sidePadPx() { return Math.round(WIN_W / 2 - 58 * state.scale); }
function topCornerWinYAt(cx = state.winX + WIN_W / 2) {
  const m = monitorAtX(cx);
  const headTopFromTop = FEET_SCREEN_Y - 1.02 * PX_PER_UNIT * state.scale;
  return m.y - Math.round(headTopFromTop - 6);
}
function topCornerWinY() { return topCornerWinYAt(state.winX + WIN_W / 2); }
function clampWinX(x) {
  const pad = sidePadPx();
  const { minX, maxX } = virtualXBounds();
  return clamp(x, minX - pad, maxX - WIN_W + pad);
}
function clampWinY(y, cx = state.winX + WIN_W / 2) {
  return clamp(y, topCornerWinYAt(cx), floorWinYAt(cx));
}
function cornerCoords(where) {
  const pad = sidePadPx();
  const mons = getMonitors();
  const leftMon = mons[0];
  const rightMon = mons[mons.length - 1];
  const leftX = leftMon.x - pad + 4;
  const rightX = rightMon.x + rightMon.w - WIN_W + pad - 4;
  if (where === 'top_left') return { x: leftX, y: topCornerWinYAt(leftMon.x + 10), topCorner: true };
  if (where === 'top_right') return { x: rightX, y: topCornerWinYAt(rightMon.x + rightMon.w - 10), topCorner: true };
  if (where === 'bottom_left') return { x: leftX, y: floorWinYAt(leftMon.x + 10), topCorner: false };
  return { x: rightX, y: floorWinYAt(rightMon.x + rightMon.w - 10), topCorner: false };
}

// STRICT edge-only X target picker — spans all connected monitors, never camps in center!
function pickEdgeX(preferredSide = null, targetMon = null) {
  const pad = sidePadPx();
  const mons = getMonitors();
  const curCenter = state.winX + WIN_W / 2;
  const curMon = monitorAtX(curCenter);
  let mon = targetMon || curMon;
  if (!targetMon && mons.length > 1) {
    if (preferredSide === 'other_monitor') {
      const others = mons.filter((m) => m.x !== curMon.x || m.y !== curMon.y);
      mon = others.length ? pick(others) : curMon;
      preferredSide = null;
    } else if (preferredSide === 'left') {
      mon = mons[0];
    } else if (preferredSide === 'right') {
      mon = mons[mons.length - 1];
    } else if (Math.random() < 0.38) {
      const others = mons.filter((m) => m.x !== curMon.x || m.y !== curMon.y);
      if (others.length) mon = pick(others);
    }
  }
  const leftMin = mon.x - pad + 4;
  const leftMax = mon.x + Math.max(12, Math.round(mon.w * 0.08));
  const rightMin = mon.x + mon.w - WIN_W - Math.max(12, Math.round(mon.w * 0.06));
  const rightMax = mon.x + mon.w - WIN_W + pad - 4;
  const onLeft = curCenter < mon.x + mon.w / 2;
  const side = preferredSide || (Math.random() < 0.72 ? (onLeft ? 'left' : 'right') : (onLeft ? 'right' : 'left'));
  const raw = side === 'left'
    ? leftMin + Math.random() * Math.max(1, leftMax - leftMin)
    : rightMin + Math.random() * Math.max(1, rightMax - rightMin);
  return clampWinX(raw);
}

function updateBubblePosition() {
  const headH = 1.04 * PX_PER_UNIT * state.scale;
  const chairExtra = state.chairWanted ? 22 * state.scale : 0;
  bubbleEl.style.bottom = `${clamp(Math.round((WIN_H - FEET_SCREEN_Y) + headH + chairExtra + 14), 108, 300)}px`;
}

function setScale(nextScale, save = true) {
  // Hard cap at 1.00 (100%) so textures & mesh never over-magnify or clip!
  state.scale = clamp(Number(nextScale) || 0.72, 0.48, 1.00);
  stageGroup.scale.setScalar(state.scale);
  updateBubblePosition();
  if (state.posture === 'perch' && state.anchorHwnd !== null) {
    const mon = monitorAtX(state.winX + WIN_W / 2);
    state.winY = clamp(state.anchorWinY - sitEdgeHipsScreenY(), mon.y - sitEdgeHipsScreenY() + 10, mon.y + mon.h - WIN_H);
    pushWindowPos(true);
  }
  reportHitRects(true);
  if (save) {
    void fetch(`${API_BASE}/api/companion/state`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scale: Number(state.scale.toFixed(2)) })
    }).catch(() => {});
  }
}

// --- Bubble & Particles ---
let bubbleTimer = null;
function showBubble(text, mood = 'neutral', emoji = '', durationMs = 4200) {
  if (!text || state.paused) return;
  const clean = String(text).replace(/[*_"`]/g, '').trim();
  if (!clean) return;
  updateBubblePosition();
  bubbleEl.textContent = emoji && !clean.includes(emoji) ? `${clean} ${emoji}` : clean;
  bubbleEl.className = `kc-bubble mood-${mood}`;
  // Drive cute speaking mouth cadence for real spoken replies (skip silent "Listening…" / "Typing…" status pills)
  if (!/^(listening|typing)[….\s]*$/i.test(clean)) {
    state.talkUntil = performance.now() + clamp(clean.length * 52, 850, 3800);
  }
  clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => { bubbleEl.classList.add('is-hidden'); reportHitRects(true); }, durationMs);
  reportHitRects(true);
}

function spawnParticles(emojis, count = 4, drop = false) {
  if (state.paused) return;
  const list = Array.isArray(emojis) ? emojis : [emojis];
  const baseTop = clamp(FEET_SCREEN_Y - 195 * state.scale, 130, 310);
  for (let i = 0; i < count; i++) {
    const el = document.createElement('div');
    el.className = drop ? 'kc-particle is-drop' : 'kc-particle';
    el.textContent = list[i % list.length];
    el.style.left = `${130 + Math.random() * 80}px`;
    el.style.top = `${baseTop + (drop ? -12 : 12) + Math.random() * 26}px`;
    el.style.setProperty('--dx', `${(Math.random() - 0.5) * 65}px`);
    el.style.animationDelay = `${i * 0.08}s`;
    particlesEl.appendChild(el);
    setTimeout(() => el.remove(), 1700);
  }
}
bubbleEl.addEventListener('click', (e) => {
  if (e.target && e.target.closest && e.target.closest('.kc-choice-btn')) return;
  bubbleEl.classList.add('is-hidden'); reportHitRects(true);
});

function showMediaAskBubble(rawKey, title) {
  if (state.paused) return;
  updateBubblePosition();
  const cleanTitle = String(title || 'that').replace(/[*_"`]/g, '').trim();
  const shortTitle = cleanTitle.length > 34 ? `${cleanTitle.slice(0, 32)}…` : cleanTitle;
  bubbleEl.innerHTML = '';
  bubbleEl.className = 'kc-bubble mood-curious';
  const msg = document.createElement('div');
  msg.textContent = `Oh, is "${shortTitle}" a video or music?`;
  const row = document.createElement('div');
  row.className = 'kc-choice-row';
  const makeBtn = (label, choice) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `kc-choice-btn is-${choice}`;
    b.textContent = label;
    b.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      try {
        const res = await fetch(`${API_BASE}/api/companion/media/choice`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rawKey, choice })
        });
        const j = await res.json();
        if (j?.ok) {
          state.askedMediaKeys.add(rawKey);
          state.lastMediaBubbleKey = `${choice}|${rawKey}`;
          if (choice === 'music') {
            state.mediaKind = 'music';
            state.danceStyle = j.media?.danceStyle || state.danceStyle || 'pop_groove';
            if (state.posture === 'chair') standUp(true, PRIO.USER);
            setMood('excited', 30000);
            showBubble(pick(STYLE_INTRO_LINES[state.danceStyle] || STYLE_INTRO_LINES.pop_groove), 'happy', '🎶', 3200);
            spawnParticles(['🎶', '✨'], 3);
            if (state.posture === 'floor' && !state.isDragging) startAnim('dance_music', 0, PRIO.AUTO, true);
          } else {
            state.mediaKind = 'video';
            state.movieMode = true;
            if (state.anim === 'dance_music') startAnim(restingAnimForPosture(), 0, PRIO.REST, true);
            showBubble('Got it! Cozy video time~', 'cozy', '🍿', 3000);
            if (state.autoMovieChair && (state.posture === 'floor' || state.posture === 'taskbar_sit') && !state.isDragging) sitChair(false, true, 0, PRIO.AUTO, state.mediaSubtype === 'movie' ? 'movie' : 'video');
          }
        }
      } catch {}
    });
    return b;
  };
  row.append(makeBtn('Video', 'video'), makeBtn('Music', 'music'));
  bubbleEl.append(msg, row);
  state.talkUntil = performance.now() + 1800;
  clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => { bubbleEl.classList.add('is-hidden'); reportHitRects(true); }, 14000);
  reportHitRects(true);
}

// --- Window Position & Hit Rects ---
function pushWindowPos(force = false) {
  const now = performance.now();
  if (!force && now - state.lastMoveSentAt < 14) return;
  state.lastMoveSentAt = now;
  void invoke('move_companion', { x: state.winX, y: state.winY });
}
function rectFromEl(el) {
  if (!el || el.classList.contains('is-hidden')) return null;
  const r = el.getBoundingClientRect();
  return (r.width < 2 || r.height < 2) ? null : { x: r.left - 4, y: r.top - 4, w: r.width + 8, h: r.height + 8 };
}
function reportHitRects(force = false) {
  if (state.paused) return;
  const now = performance.now();
  if (!force && now - state.lastRectSentAt < 120) return;
  state.lastRectSentAt = now;
  const halfW = (state.chairScale > 0.2 ? 96 : 68) * state.scale;
  const bodyH = Math.max(108, 224 * state.scale);
  const rects = [{ x: Math.round(WIN_W / 2 - halfW), y: Math.round(FEET_SCREEN_Y - bodyH + 14), w: Math.round(halfW * 2), h: Math.round(bodyH + 8) }];
  for (const el of [bubbleEl, menuEl, chatForm]) { const rr = rectFromEl(el); if (rr) rects.push(rr); }
  void invoke('set_hit_rects', { rects });
}

// --- Strict FSM Transitions (Single Owner, Zero Overlap!) ---
function startAnim(name, durationMs = 0, priority = PRIO.AUTO, force = false) {
  const now = performance.now();
  const expired = state.animUntil > 0 && now >= state.animUntil;
  if (!force) {
    if (state.animPriority === PRIO.HARD && priority < PRIO.HARD) return false;
    if (state.animPriority === PRIO.TRANS && priority < PRIO.TRANS) return false;
    if (!expired && priority < state.animPriority) return false;
  }
  state.anim = name;
  state.animPriority = priority;
  state.animUntil = durationMs > 0 ? now + durationMs : 0;
  syncPropsWanted();
  updateBubblePosition();
  reportHitRects(true);
  return true;
}

function setMood(m, durationMs = 30000) {
  state.mood = m;
  state.moodUntil = performance.now() + durationMs;
}

function clearAnchor() {
  state.anchorHwnd = null;
  state.anchorMissed = 0;
  if (state.posture === 'perch') state.posture = 'floor';
}

function startClimbDown(afterAction = null, silent = false) {
  if (state.posture !== 'perch' || state.animPriority >= PRIO.TRANS) {
    if (afterAction) afterAction();
    return false;
  }
  state.queuedAction = afterAction;
  state.climbTarget = null;
  state.targetX = null;
  state.anchorHwnd = null;
  state.anchorMissed = 0;
  const edgeX = pickEdgeX();
  state.hopDown = { phase: 'prep', timer: 0, destX: edgeX };
  state.vy = 0;
  state.vx = 0;
  startAnim('climb_down', 0, PRIO.TRANS, true);
  if (!silent) showBubble(pick(HOP_DOWN_LINES), 'curious', '✨', 2400);
  return true;
}

function sitTaskbar(silent = false, durationMs = 0, priority = PRIO.AUTO) {
  if (state.posture === 'perch') {
    return startClimbDown(() => sitTaskbar(silent, durationMs, Math.max(priority, PRIO.USER)), silent);
  }
  if (state.animPriority >= PRIO.TRANS && priority < PRIO.TRANS) return false;
  state.climbTarget = null; state.hopDown = null; state.fallMode = 'none'; state.vy = 0; state.targetX = null;
  state.posture = 'taskbar_sit';
  state.winY = floorWinY(); pushWindowPos(true);
  startAnim('sit_taskbar', durationMs, priority, priority >= PRIO.USER);
  setMood('cozy', 24000);
  if (!silent) showBubble(pick(['Sitting right on the taskbar~', 'Cozy taskbar spot!', 'Feet kicking off the edge~']), 'cozy', '✨', 2800);
  return true;
}

function sitChair(silent = false, forMovie = false, durationMs = 15000, priority = PRIO.AUTO, mode = null) {
  if (state.posture === 'perch') {
    return startClimbDown(() => sitChair(silent, forMovie, durationMs, Math.max(priority, PRIO.USER), mode), silent);
  }
  if (state.animPriority >= PRIO.TRANS && priority < PRIO.TRANS) return false;
  const ok = startAnim('sit_chair', forMovie ? 0 : durationMs, priority, priority >= PRIO.USER);
  if (!ok) return false;
  state.climbTarget = null; state.hopDown = null; state.fallMode = 'none'; state.vy = 0; state.targetX = null;
  state.posture = 'chair';
  syncPropsWanted();
  state.winY = floorWinY(); pushWindowPos(true);
  const sitMode = mode || (forMovie ? 'movie' : 'chair');
  setMood(forMovie ? 'cozy' : 'bored', 25000);
  if (!silent) {
    const lines = sitMode === 'movie' ? MOVIE_LINES : sitMode === 'video' ? VIDEO_WATCH_LINES : sitMode === 'short' ? SHORT_LINES : CHAIR_LINES;
    const emoji = sitMode === 'movie' ? '🍿' : sitMode === 'video' ? '🎬' : '';
    showBubble(pick(lines), forMovie ? 'cozy' : 'bored', emoji, 3400);
  }
  return true;
}

function standUp(silent = false, priority = PRIO.USER) {
  if (state.posture === 'perch') {
    return startClimbDown(null, silent);
  }
  if (priority >= PRIO.USER && state.mediaKey) state.manualStandVideoKey = state.mediaKey;
  state.posture = 'floor';
  state.climbTarget = null; state.hopDown = null; state.fallMode = 'none'; state.vy = 0;
  state.winY = floorWinY(); pushWindowPos(true);
  startAnim('idle', 0, PRIO.REST, priority >= PRIO.USER);
  if (!silent) showBubble('Okay, up~', 'neutral', '', 2000);
  return true;
}

function readBook(silent = false, priority = PRIO.AUTO) {
  if (state.animPriority >= PRIO.TRANS) return false;
  if (!startAnim('read_book', 14000, priority, priority >= PRIO.USER)) return false;
  setMood('focused', 16000);
  if (!silent) showBubble(pick(BOOK_LINES), 'cozy', '📖', 3200);
  return true;
}

// --- 20-Bone Ragdoll Physics Solver (Whip, Tumble, Wall/Floor Bounce, Body-Crash Sprawling!) ---
const RAGDOLL_JOINTS = ['Hips', 'Spine', 'Chest', 'Neck', 'Head', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLowLeg', 'LeftFoot', 'RightUpLeg', 'RightLowLeg', 'RightFoot'];
const ragdoll = {
  active: false,
  phase: 'none',       // 'none' | 'air' | 'down' | 'get_up'
  thrown: false,
  timer: 0,
  downDuration: 1.05,
  bounces: 0,
  crashKind: 'back',   // 'front' | 'back' | 'side_l' | 'side_r'
  bodyPitchX: 0, bodyPitchV: 0,
  bodyRollZ: 0, bodyRollV: 0,
  bodyYaw: 0, bodyYawV: 0,
  rootY: 0,
  j: Object.fromEntries(RAGDOLL_JOINTS.map((n) => [n, { x: 0, xv: 0, y: 0, yv: 0, z: 0, zv: 0 }]))
};

function startRagdoll(opts = {}) {
  const { vx = 0, vy = 0, thrown = false, angry = false, crashKind = null } = opts;
  ragdoll.active = true;
  ragdoll.phase = 'air';
  ragdoll.thrown = thrown;
  ragdoll.timer = 0;
  ragdoll.downDuration = thrown ? 1.35 : 1.0;
  ragdoll.bounces = 0;
  const kinds = ['front', 'back', 'side_l', 'side_r'];
  ragdoll.crashKind = crashKind || (Math.abs(vx) > 260 ? (vx > 0 ? 'side_r' : 'side_l') : pick(kinds));
  ragdoll.bodyPitchX = 0;
  ragdoll.bodyRollZ = 0;
  ragdoll.bodyYaw = 0;
  ragdoll.bodyPitchV = thrown ? clamp(-vy * 0.0085 + (Math.random() - 0.5) * 4.5, -10, 10) : (ragdoll.crashKind === 'front' ? 3.2 : -3.0);
  ragdoll.bodyRollV = thrown ? clamp(-vx * 0.011 + (Math.random() - 0.5) * 3.5, -11, 11) : (ragdoll.crashKind === 'side_l' ? 3.6 : -3.6);
  ragdoll.bodyYawV = thrown ? clamp(vx * 0.005, -6, 6) : 0;
  ragdoll.rootY = 0;
  for (const name of RAGDOLL_JOINTS) {
    const j = ragdoll.j[name];
    j.xv = (Math.random() - 0.5) * (thrown ? 12 : 5);
    j.yv = (Math.random() - 0.5) * (thrown ? 8 : 3);
    j.zv = (Math.random() - 0.5) * (thrown ? 12 : 5);
  }
  state.vx = vx;
  state.vy = vy;
  if (thrown || angry) {
    if (thrown) {
      state.angryUntil = performance.now() + 34000;
      // Only occasionally (30%) pulls 1 prank on a throw — never every single time!
      state.angryPranksLeft = Math.random() < 0.30 ? 1 : 0;
      state.nextAngryPrankAt = performance.now() + 7000;
    } else if (angry) {
      state.angryUntil = performance.now() + 24000;
      state.angryPranksLeft = 0;
    }
    setMood('angry', thrown ? 20000 : 14000);
  }
}

function joltRagdoll(strength = 1.0, dirX = 0) {
  ragdoll.bodyPitchV += (Math.random() - 0.5) * 9 * strength;
  ragdoll.bodyRollV += (-dirX * 4.5 + (Math.random() - 0.5) * 7) * strength;
  for (const name of RAGDOLL_JOINTS) {
    const j = ragdoll.j[name];
    j.xv += (Math.random() - 0.5) * 14 * strength;
    j.zv += (-dirX * 3 + (Math.random() - 0.5) * 14) * strength;
  }
}

function calmDownFromAngry(sayLine = 'Okay, okay... apology accepted!') {
  state.angryUntil = 0;
  state.angryPranksLeft = 0;
  state.angryPrank = null;
  setMood('happy', 14000);
  showBubble(sayLine, 'happy', '💖', 3200);
  spawnParticles(['💖', '✨'], 3);
  if (state.posture === 'floor') startAnim('jump_happy', 1600, PRIO.USER, true);
}

function triggerAngryFall(reasonLine = null) {
  state.angryUntil = performance.now() + 24000;
  state.angryPranksLeft = 0;
  if (state.fallMode === 'angry' && state.anim === 'fall') return;
  clearAnchor();
  state.climbTarget = null; state.hopDown = null; state.queuedAction = null;
  state.iconTask = null; state.cornerMove = null;
  state.posture = 'floor';
  state.fallMode = 'angry';
  startRagdoll({ vx: (Math.random() - 0.5) * 160, vy: 50, thrown: false, angry: true });
  startAnim('fall', 0, PRIO.TRANS, true);
  showBubble(reasonLine || pick(FALL_ANGRY_LINES), 'angry', '💢', 5000);
  spawnParticles(['💢', '❗', '💨'], 5, true);
}

function isClimbableWindowed(w) {
  if (!w || w.minimized || w.maximized || w.w < 240 || w.h < 140) return false;
  const m = monitorAtX(w.x + w.w / 2);
  return w.y >= m.y + 45 && (w.y - sitEdgeHipsScreenY()) < (m.y + m.h - WIN_H) - 36;
}

function climbWindow(win, customMsg = null, priority = PRIO.AUTO) {
  if (!isClimbableWindowed(win)) return false;
  if (state.animPriority >= PRIO.TRANS && priority < PRIO.TRANS) return false;
  if (state.animPriority > priority && state.anim !== 'idle' && state.anim !== 'sit_edge' && state.anim !== 'sit_chair' && state.anim !== 'sit_taskbar') return false;
  clearAnchor();
  state.posture = 'floor';
  state.hopDown = null; state.fallMode = 'none'; state.vy = 0; state.targetX = null;
  const m = monitorAtX(win.x + win.w / 2);
  // Sit near the LEFT or RIGHT corner of the window titlebar — avoids center & close buttons!
  const preferRight = (win.x + win.w / 2) > (m.x + m.w / 2);
  const rawSeatX = preferRight
    ? Math.max(win.x + 70, win.x + win.w - 190)
    : Math.min(win.x + win.w - 170, win.x + 92);
  state.climbTarget = {
    hwnd: win.hwnd,
    targetX: clampWinX(rawSeatX - WIN_W / 2),
    targetY: clamp(win.y - sitEdgeHipsScreenY(), m.y - sitEdgeHipsScreenY() + 10, m.y + m.h - WIN_H),
    winX: win.x, winY: win.y, w: win.w,
    phase: 'walk_to_x'
  };
  state.lastAutoClimbAt = performance.now();
  startAnim('walk', 0, PRIO.TRANS, true);
  setMood('curious', 18000);
  showBubble(customMsg || pick(CLIMB_LINES), 'curious', '🧗', 2600);
  return true;
}

function climbRandomTab() {
  const cands = state.windows.filter(isClimbableWindowed);
  return cands.length ? climbWindow(pick(cands)) : false;
}

function resetToTaskbar() {
  if (state.posture === 'perch') {
    return startClimbDown(() => {
      state.targetX = pickEdgeX('right');
      startAnim('walk', 0, PRIO.USER, true);
    }, false);
  }
  state.climbTarget = null; state.hopDown = null; state.fallMode = 'none'; state.vy = 0; state.targetX = null;
  state.posture = 'floor';
  state.winX = pickEdgeX('right');
  state.winY = floorWinY(); pushWindowPos(true);
  startAnim('wave', 2200, PRIO.USER, true);
}

// --- Window Polling: Auto-Climb Windowed Tabs + Tab-Close Angry Fall + Active-Only Movie Detection ---
const MOVIE_RE = /\b(netflix|prime video|amazon prime|hotstar|jiohotstar|disney\+?|vlc|mpv|mpc-hc|plex|crunchyroll|potplayer|movies?\s*&\s*tv|media player|kodi|stremio)\b/i;
const EDITOR_RE = /visual studio code|antigravity|powershell|cmd\.exe|terminal|notepad|cursor/i;

function findLandingWindowBelow(curHipsY, centerX) {
  const m = monitorAtX(centerX);
  let best = null;
  for (const w of state.windows) {
    if (w.minimized || w.maximized || w.w < 180) continue;
    if (w.y >= curHipsY - 12 && w.y <= m.y + m.h - 40 && centerX >= w.x + 24 && centerX <= w.x + w.w - 24) {
      if (!best || w.y < best.y) best = w;
    }
  }
  return best;
}

function extractWebSearch(rawTitle) {
  const t = String(rawTitle || '').trim();
  if (!t || !/\b(google chrome|microsoft edge|mozilla firefox|brave|opera|vivaldi|arc)\b/i.test(t)) return null;
  // Strip browser suffix & unread tab badge like "(5) "
  let core = t
    .replace(/\s*[-–—]\s*(Google Chrome|Microsoft Edge|Mozilla Firefox|Brave|Opera|Vivaldi|Arc)(?:\s*\(.*\))?\s*$/i, '')
    .replace(/^\(\d+\+?\)\s*/, '')
    .trim();
  let m = core.match(/^(.+?)\s*[-–—]\s*Google Search$/i);
  if (m) return { engine: 'Google', query: m[1].trim() };
  m = core.match(/^(.+?)\s*[-–—]\s*Search$/i);
  if (m && /edge|bing/i.test(t)) return { engine: 'Bing', query: m[1].trim() };
  m = core.match(/^(.+?)\s+at\s+DuckDuckGo$/i) || core.match(/^(.+?)\s*[-–—]\s*DuckDuckGo$/i);
  if (m) return { engine: 'DuckDuckGo', query: m[1].trim() };
  m = core.match(/^(.+?)\s*[-–—]\s*Brave Search$/i);
  if (m) return { engine: 'Brave Search', query: m[1].trim() };
  m = core.match(/^(.+?)\s*[-–—]\s*Yahoo Search Results?$/i);
  if (m) return { engine: 'Yahoo', query: m[1].trim() };
  m = core.match(/^Search\s*[·\-–]\s*(.+)$/i);
  if (m) return { engine: 'GitHub', query: m[1].trim() };
  return null;
}

function extractOpenSiteName(rawTitle) {
  const t = String(rawTitle || '').trim();
  if (!t || !/\b(google chrome|microsoft edge|mozilla firefox|brave|opera|vivaldi|arc)\b/i.test(t)) return null;
  const core = t
    .replace(/\s*[-–—]\s*(Google Chrome|Microsoft Edge|Mozilla Firefox|Brave|Opera|Vivaldi|Arc)(?:\s*\(.*\))?\s*$/i, '')
    .replace(/^\(\d+\+?\)\s*/, '')
    .trim();
  if (!core || /^(new tab|home|settings|extensions|downloads|history|bookmarks|blank)$/i.test(core)) return null;
  const known = core.match(/\b(YouTube|GitHub|Reddit|Instagram|Twitter|X\.com|Wikipedia|Stack Overflow|Netflix|Prime Video|Twitch|Discord|ChatGPT|Claude|LinkedIn|Pinterest|Spotify|Amazon|Flipkart|Canva|Figma|Notion|LeetCode)\b/i);
  if (known) return known[1];
  const tail = core.split(/\s*[-–—|]\s*/).pop() || '';
  const clean = tail.trim();
  if (clean.length >= 3 && clean.length <= 24 && !/\b(search|login|sign in|bank|otp|password|checkout|payment)\b/i.test(clean)) return clean;
  return null;
}

const SITE_ASK_LINES = [
  (s) => `Wow, you opened ${s}! What's on your mind?`,
  (s) => `Ooh, ${s}! What are you checking out?`,
  (s) => `Jumping onto ${s}? What's on your mind?`,
  (s) => `Hey, ${s}! Tell me if you want any tips~`
];

const DIZZY_SHAKE_LINES = [
  'Whoa! I feel so dizzy, stop shaking me!',
  'Waaah! Everything is spinning, I feel dizzy!',
  'Hey! My head is spinning! Too much shaking!',
  'Stop, stop! I feel super dizzy right now!'
];

async function triggerSearchSuggestion(query, engine, force = false) {
  if (state.paused || state.searchSuggestBusy || !state.webSearchSuggest) return null;
  if (!force && (state.isDragging || state.chatOpen || state.menuOpen)) return null;
  state.searchSuggestBusy = true;
  try {
    const res = await fetch(`${API_BASE}/api/companion/search-suggest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, engine, force })
    });
    const j = await res.json();
    if (j?.ok && j.suggestion && !state.paused && !state.chatOpen) {
      state.lastSearchSuggestAt = performance.now();
      setMood('curious', 12000);
      showBubble(j.suggestion, 'curious', '💡', 8600);
      spawnParticles(['💡', '✨'], 2);
      if (state.animPriority <= PRIO.REST && state.posture === 'floor') {
        startAnim('nod', 1200, PRIO.AUTO, false);
      }
    }
    return j;
  } catch {
    return null;
  } finally {
    state.searchSuggestBusy = false;
  }
}

async function pollWindows() {
  if (state.paused) return;
  try {
    const list = await invoke('list_windows');
    if (!Array.isArray(list)) return;
    state.windows = list;

    const currentSet = new Set(list.map((w) => w.hwnd));
    if (state.seenHwnds === null) {
      state.seenHwnds = currentSet;
    } else {
      const now = performance.now();
      const canAutoClimb = state.autoClimb && state.animPriority <= PRIO.AUTO &&
        (state.posture === 'floor' || state.posture === 'taskbar_sit') &&
        !state.isDragging && !state.chatOpen && !state.menuOpen && !state.movieMode &&
        (now - state.lastAutoClimbAt > 9000);
      if (canAutoClimb) {
        const freshWin = list.find((w) => !state.seenHwnds.has(w.hwnd) && isClimbableWindowed(w));
        if (freshWin) climbWindow(freshWin, 'Ooh, new window! Climbing up~', PRIO.AUTO);
      }
      state.seenHwnds = currentSet;
    }

    // Track anchored window seamlessly — trigger angry fall ONLY when user closes/minimizes/yanks tab away!
    if (state.posture === 'perch' && state.anchorHwnd !== null && !state.isDragging && state.anim !== 'climb_down') {
      const found = list.find((w) => w.hwnd === state.anchorHwnd);
      if (!found || found.minimized || found.maximized) {
        state.anchorMissed += 1;
        if (found?.minimized || found?.maximized || state.anchorMissed >= 2) triggerAngryFall();
      } else {
        const dx = found.x - state.anchorWinX, dy = found.y - state.anchorWinY;
        const cx = state.winX + WIN_W / 2;
        if (dy > 42 || cx < found.x + 12 || cx > found.x + found.w - 12) {
          triggerAngryFall();
        } else {
          state.anchorMissed = 0;
          if (Math.abs(dx) >= 1 || Math.abs(dy) >= 1) {
            state.winX = clampWinX(state.winX + dx);
            const mon = monitorAtX(state.winX + WIN_W / 2);
            state.winY = clamp(state.winY + dy, mon.y - sitEdgeHipsScreenY() + 10, mon.y + mon.h - WIN_H);
            state.anchorWinX = found.x; state.anchorWinY = found.y;
            pushWindowPos(true);
          }
        }
      }
    }

    // Active-window movie mode (allow maximized players too! Never kick her out of chair while a video/movie plays!)
    const active = list.find((w) => w.active && !w.minimized);
    const detected = Boolean(active && !EDITOR_RE.test(active.title || '') && MOVIE_RE.test(active.title || ''));
    const isWatchMedia = state.mediaKind === 'video' && state.mediaSubtype !== 'short';
    const wantMovieOrVideo = detected || isWatchMedia;
    const wasMovie = state.movieMode;
    state.movieMode = wantMovieOrVideo;
    state.movieTitle = detected ? active.title : (isWatchMedia ? state.mediaTitle : '');

    // Privacy-safe browser search/site tracker: NEVER gives unsolicited tips!
    // Stores last search silently for on-demand tips, and occasionally asks "what's on your mind?".
    if (state.webSearchSuggest && !state.isDragging && !state.chatOpen && !state.menuOpen) {
      const fg = list.find((w) => w.active && !w.minimized);
      if (fg?.title) {
        const hit = extractWebSearch(fg.title);
        if (hit && hit.query.length >= 3) {
          state.lastBrowserSearch = hit;
          const skey = `${hit.engine}|${hit.query.toLowerCase()}`;
          if (!state.seenSearchKeys.has(skey) && performance.now() - state.lastSiteAskAt > 45000 && state.animPriority <= PRIO.AUTO) {
            state.seenSearchKeys.add(skey);
            if (state.seenSearchKeys.size > 100) state.seenSearchKeys.clear();
            state.lastSiteAskAt = performance.now();
            setMood('curious', 12000);
            showBubble(pick([
              `Ooh, searching ${hit.engine}! What's on your mind?`,
              `Curiosity check! Want any suggestions for that search?`,
              `Hey, I saw you opened a search. Ask if you want tips~`
            ]), 'curious', '👀', 5200);
          }
        } else {
          const site = extractOpenSiteName(fg.title);
          if (site) {
            const wkey = site.toLowerCase();
            if (!state.seenSiteKeys.has(wkey) && performance.now() - state.lastSiteAskAt > 50000 && state.animPriority <= PRIO.AUTO) {
              state.seenSiteKeys.add(wkey);
              if (state.seenSiteKeys.size > 60) state.seenSiteKeys.clear();
              state.lastSiteAskAt = performance.now();
              setMood('curious', 10000);
              showBubble(pick(SITE_ASK_LINES)(site), 'curious', '👀', 4800);
            }
          }
        }
      }
    }
    if (detected && !wasMovie && state.autoMovieChair && (state.posture === 'floor' || state.posture === 'taskbar_sit') && state.animPriority <= PRIO.AUTO && !state.isDragging) {
      sitChair(false, true, 0, PRIO.AUTO, 'movie');
    } else if (!wantMovieOrVideo && wasMovie && state.posture === 'chair' && state.anim === 'sit_chair') {
      standUp(true, PRIO.AUTO);
    }
  } catch {}
}

// --- Turn Handling ---
const motionTimers=new Set();
function clearMotions(){
  for(const id of motionTimers)clearTimeout(id);
  motionTimers.clear();
}
function applyBackendReply(data, sourceTranscript = null) {
  if (data?.empty) return;
  if (!data?.ok) { showBubble(data?.error || 'I couldn’t connect.', 'sad', '💧', 4800); return; }
  if (data.followUpSeconds !== undefined) state.followUpUntil = data.followUpSeconds > 0 ? performance.now() + data.followUpSeconds * 1000 : 0;
  if (data.resetHistory)state.history=[];
  if (!data.privateTurn && sourceTranscript) state.history.push({ role: 'user', text: sourceTranscript });
  if (!data.privateTurn) state.history.push({ role: 'model', text: data.reply });
  state.history = state.history.slice(-16);

  if (data.voiceToggle) state.voiceEnabled=data.voiceToggle==='on';
  if (!state.voiceEnabled){window.speechSynthesis?.cancel();localSpeech=null;}
  void applySurface(data).catch(()=>showBubble('Could not complete that action.','sad','',3800));
  speakReply(data);

  const em = data.emotion || 'neutral';
  setMood(em, 20000);
  showBubble(data.reply, em, data.bubbleEmoji || '', 5400);
  if (em === 'happy' || em === 'excited') spawnParticles(['💖', '✨'], 3);
  else if (em === 'sad') spawnParticles(['💧'], 3, true);
  else if (em === 'angry') spawnParticles(['💢'], 3);
  if (data.iconMoves && Array.isArray(data.iconMoves) && data.iconMoves.length) {
    startIconPushSequence(data.iconMoves, data.iconWorkArea || null);
    return;
  }
  if(data.stopped||data.interrupted||data.sequence||data.animation!=='none')clearMotions();
  if(data.sequence){
    data.sequence.forEach((step,index)=>{
      const timer=setTimeout(()=>{
        motionTimers.delete(timer);
        if(step.scale)setScale(step.scale,false);
        applyBackendAnim(step.animation,null,step.moveTo);
      },index*3200);
      motionTimers.add(timer);
    });
  }
  applyBackendAnim(data.animation, data.targetX, data.moveTo);
}

function moveToWhere(where, targetNormX = null) {
  const run = () => {
    state.stayInCenter = where === 'center';
    state.iconTask = null;
    state.cornerMove = null;
    if (where === 'climb_tab') { climbRandomTab(); return; }
    if (where === 'climb_down') { startClimbDown(null, false); return; }

    // True 4 desktop corners (bottom edges + top edges!)
    if (['top_left', 'top_right', 'bottom_left', 'bottom_right', 'corner'].includes(where)) {
      const resolved = where === 'corner'
        ? pick(['top_left', 'top_right', 'bottom_left', 'bottom_right'])
        : where;
      const c = cornerCoords(resolved);
      state.cornerMove = { targetX: c.x, targetY: c.y, topCorner: c.topCorner };
      state.posture = 'floor';
      state.targetX = null;
      startAnim(c.topCorner ? 'climb_up' : 'walk', 0, PRIO.TRANS, true);
      return;
    }

    let destX;
    const mons = getMonitors();
    const curMon = monitorAtX(state.winX + WIN_W / 2);
    const monNumMatch = /^monitor_(\d+)$/.exec(String(where || ''));
    if (where === 'other_monitor' || where === 'next_monitor') {
      if (mons.length > 1) {
        destX = pickEdgeX('other_monitor');
      } else {
        showBubble('I only see one monitor right now~', 'curious', '🖥️', 2600);
        return;
      }
    } else if (monNumMatch) {
      const idx = clamp(parseInt(monNumMatch[1], 10) - 1, 0, mons.length - 1);
      if (mons.length <= 1 && parseInt(monNumMatch[1], 10) > 1) {
        showBubble('I only see one monitor right now~', 'curious', '🖥️', 2600);
        return;
      }
      destX = pickEdgeX(null, mons[idx]);
    } else if (where === 'center') destX = clampWinX(curMon.x + curMon.w * 0.5 - WIN_W / 2);
    else if (where === 'left') destX = cornerCoords('bottom_left').x;
    else if (where === 'right') destX = cornerCoords('bottom_right').x;
    else if (where === 'across') {
      const vb = virtualXBounds();
      const onLeft = (state.winX + WIN_W / 2) < (vb.minX + vb.maxX) / 2;
      destX = cornerCoords(onLeft ? 'bottom_right' : 'bottom_left').x;
    } else if (Number.isFinite(targetNormX)) {
      destX = targetNormX < 0.25 ? cornerCoords('bottom_left').x : targetNormX > 0.75 ? cornerCoords('bottom_right').x : clampWinX(curMon.x + curMon.w * targetNormX - WIN_W / 2);
    } else destX = pickEdgeX();
    state.posture = 'floor';
    state.winY = floorWinY();
    state.targetX = destX;
    startAnim('walk', 0, PRIO.USER, true);
  };
  if (state.posture === 'perch') startClimbDown(run, true);
  else run();
}

function iconToWinPos(ix, iy, workArea) {
  // Map Windows physical desktop icon coordinates to logical CSS window coordinates so Chibi's hand touches the icon!
  const waW = Math.max(1, workArea?.w || state.screen.w * (state.screen.scale || 1));
  const waH = Math.max(1, workArea?.h || state.screen.h * (state.screen.scale || 1));
  const lx = state.screen.x + (Number(ix || 0) / waW) * state.screen.w + 36;
  const ly = state.screen.y + (Number(iy || 0) / waH) * state.screen.h + 36;
  const handOffsetY = FEET_SCREEN_Y - Math.round(92 * state.scale);
  const standRight = lx < state.screen.x + state.screen.w * 0.5;
  const sideGap = Math.round(48 * state.scale);
  return {
    x: clampWinX(lx + (sideGap * (standRight ? 1 : -1)) - WIN_W / 2),
    y: clampWinY(ly - handOffsetY),
    faceDir: standRight ? -1 : 1
  };
}

function startIconPushSequence(moves, workArea = null) {
  if (!Array.isArray(moves) || !moves.length) return;
  const begin = () => {
    state.cornerMove = null;
    state.climbTarget = null;
    state.hopDown = null;
    state.targetX = null;
    state.posture = 'floor';
    const first = moves[0];
    const startPt = iconToWinPos(first.fromX ?? first.x, first.fromY ?? first.y, workArea);
    state.iconTask = {
      queue: moves,
      idx: 0,
      phase: 'approach',
      workArea,
      targetX: startPt.x,
      targetY: startPt.y,
      faceDir: startPt.faceDir,
      timer: 0,
      committed: false,
      returnX: pickEdgeX(),
      returnY: floorWinY()
    };
    startAnim('walk', 0, PRIO.TRANS, true);
  };
  if (state.posture === 'perch') startClimbDown(begin, true);
  else begin();
}

function applyBackendAnim(anim, targetNormX, moveTo = null) {
  if (!anim || anim === 'none') return;
  if (anim === 'move_to') { moveToWhere(moveTo || 'across', targetNormX); return; }
  if (anim === 'climb_tab') { climbRandomTab(); return; }
  if (anim === 'climb_and_read') {
    const cands = state.windows.filter(isClimbableWindowed);
    if (cands.length) {
      state.queuedAction = () => readBook(false, PRIO.USER);
      climbWindow(pick(cands), 'Climbing up to read~', PRIO.USER);
    } else readBook(false, PRIO.USER);
    return;
  }
  if (anim === 'press_enter') {
    state.pressEnterStartAt = performance.now();
    state.pressEnterSparked = false;
    startAnim('press_enter', 1150, PRIO.USER, true);
    return;
  }
  if (anim === 'calm_down') { calmDownFromAngry('Fine, apology accepted!'); return; }
  if (anim === 'sit_chair') { sitChair(true, state.movieMode, state.movieMode ? 0 : 15000, PRIO.USER); return; }
  if (anim === 'sit_taskbar') { sitTaskbar(true, 0, PRIO.USER); return; }
  if (anim === 'stand') { standUp(true, PRIO.USER); return; }
  if (anim === 'read_book') { readBook(true, PRIO.USER); return; }

  const durMap = { typing: 3400, open_app: 3200, arrange: 2600, minimize: 2200, maximize: 2200, wave: 2800, jump_happy: 2600, sad_pout: 3800, angry_stomp: 2800, pout: 2600, play_around: 3000, spin: 2200, bow: 1900, stretch: 2400, nod: 1400, shake_head: 1400, dance: 4200, push_icon: 1200 };
  const needsFloor = ['arrange', 'minimize', 'maximize', 'open_app', 'jump_happy', 'sad_pout', 'angry_stomp', 'play_around', 'spin', 'bow', 'dance'].includes(anim);
  const runIt = () => {
    if (Number.isFinite(targetNormX) && state.posture === 'floor') {
      state.targetX = targetNormX < 0.5 ? pickEdgeX('left') : pickEdgeX('right');
    }
    startAnim(anim, durMap[anim] || 2600, PRIO.USER, false);
  };
  if (needsFloor && state.posture === 'perch') startClimbDown(runIt, true);
  else runIt();
}

// --- Settings Live Sync ---
async function syncSettings() {
  try {
    const res = await fetch(`${API_BASE}/api/companion/state`);
    const json = await res.json();
    const st = json?.state;
    if (!json?.ok || !st) return;
    if (Number.isFinite(Number(st.scale)) && Math.abs(st.scale - state.scale) > 0.01) setScale(st.scale, false);
    if (typeof st.autoMovieChair === 'boolean') state.autoMovieChair = st.autoMovieChair;
    if (typeof st.autoMediaReact === 'boolean') state.autoMediaReact = st.autoMediaReact;
    if (typeof st.webSearchSuggest === 'boolean') state.webSearchSuggest = st.webSearchSuggest;
    state.roamEnabled=st.roamEnabled!==false;
    if (typeof st.autoClimb === 'boolean') state.autoClimb = st.autoClimb;
    if (typeof st.cursorReact === 'boolean') state.cursorReact = st.cursorReact;
    if (typeof st.iconPlay === 'boolean') state.iconPlay = st.iconPlay;
    if (typeof st.pauseInFullscreen === 'boolean' && st.pauseInFullscreen !== state.pauseInFullscreen) {
      state.pauseInFullscreen = st.pauseInFullscreen;
      void invoke('set_pause_fullscreen', { enabled: state.pauseInFullscreen });
    }
    if (typeof st.alwaysOnTop === 'boolean' && st.alwaysOnTop !== state.alwaysOnTop) {
      state.alwaysOnTop = st.alwaysOnTop;
      void invoke('set_always_on_top', { enabled: state.alwaysOnTop });
    }
    if (state.characterId && state.characterId !== st.characterId) { location.reload(); return; }
    state.characterId=st.characterId;
    state.listenEnabled=Boolean((st.voiceMode??st.alwaysLive) && st.setupComplete);
    state.voiceEnabled=state.alwaysLive=state.listenEnabled;
    state.screenSharing=!!st.screenSharing;
    if(!state.listenEnabled){stopLive();listener.stop();}
    if (!state.voiceEnabled) window.speechSynthesis?.cancel();
    if(state.listenEnabled)void listener.start();
    paintLive();
  } catch {}
}

// --- Telemetry: Privacy-Safe Typing Pulse + Global Cursor Tracking & Reactions + Fullscreen Check ---
async function pollTelemetry() {
  try {
    const t = await invoke('get_companion_telemetry');
    if (!t) return;
    if (t.screen && t.screen.w > 200) state.screen = t.screen;
    if (t.paused !== state.paused) {
      setFullscreenPaused(Boolean(t.paused));
      if (t.paused) return;
    }
    if (state.paused) return;
    if (typeof t.on_desktop === 'boolean') state.onDesktop = t.on_desktop;

    const now = performance.now();

    // Event-Based Mouse Reactions (NEVER stares constantly — glances & speaks when you DO something!)
    if (state.cursorReact) {
      const cx = t.cursor_x, cy = t.cursor_y;
      const headX = t.win_x + WIN_W / 2;
      const headY = t.win_y + FEET_SCREEN_Y - 148 * state.scale;
      const dx = cx - headX, dy = cy - headY;
      const dist = Math.hypot(dx, dy);
      const lookYaw = clamp(Math.atan2(dx, 320) * 0.9, -0.44, 0.44);
      const lookPitch = clamp(Math.atan2(dy, 360) * 0.65, -0.24, 0.28);
      const glanceAt = (ms = 1800) => {
        state.glanceYaw = lookYaw;
        state.glancePitch = lookPitch;
        state.glanceUntil = now + ms;
      };

      const dtSec = Math.max(0.016, (now - (state.prevCursorAt || now)) / 1000);
      const stepDist = state.prevCursorAt ? Math.hypot(cx - state.prevCursorX, cy - state.prevCursorY) : 0;
      const speed = stepDist / dtSec;
      const moveX = cx - state.prevCursorX;
      state.prevCursorX = cx; state.prevCursorY = cy; state.prevCursorAt = now;

      // Welcome back after mouse sat idle > 25s
      if (stepDist > 12) {
        if (state.lastCursorMoveAt && now - state.lastCursorMoveAt > 25000 && now > (state.cursorReturnCooldownAt || 0) && state.animPriority <= PRIO.AUTO) {
          state.cursorReturnCooldownAt = now + 60000;
          glanceAt(2200);
          setMood('curious', 8000);
          showBubble(pick(['Oh, you’re back! What are we doing?', 'Hey, welcome back! Need anything?']), 'curious', '👋', 3000);
        }
        state.lastCursorMoveAt = now;
      }

      // Track real click bursts anywhere on screen (privacy-safe click_seq counter from Rust!)
      if (typeof t.click_seq === 'number') {
        if (state.lastClickSeq < 0) state.lastClickSeq = t.click_seq;
        else if (t.click_seq !== state.lastClickSeq) {
          const delta = Math.max(1, (t.click_seq - state.lastClickSeq) >>> 0);
          state.lastClickSeq = t.click_seq;
          for (let k = 0; k < Math.min(delta, 4); k++) state.clickTimes.push(now);
          state.clickTimes = state.clickTimes.filter((ts) => now - ts < 2200);
          if (state.clickTimes.length >= 4 && now > state.clickBurstCooldownAt && state.animPriority <= PRIO.AUTO) {
            state.clickTimes = [];
            state.clickBurstCooldownAt = now + 18000;
            glanceAt(2400);
            setMood('curious', 8000);
            showBubble(pick(['Whoa, clicking fast! What are you working on?', 'Click click click! Everything okay over there?', 'Busy clicking! Playing or fixing something?']), 'curious', '🖱️', 3200);
          }
        }
      }

      // Dragging / moving windows or files anywhere on screen
      if (t.lbtn_down && !state.isDragging) {
        if (!state.dragWatchDist) { state.dragStartX = cx; state.dragStartY = cy; state.dragWatchDist = 1; }
        else if (Math.hypot(cx - state.dragStartX, cy - state.dragStartY) > 160 && now > state.dragReactCooldownAt && state.animPriority <= PRIO.AUTO) {
          state.dragReactCooldownAt = now + 22000;
          glanceAt(2400);
          showBubble(pick(['Ooh, dragging something around? Need a hand?', 'Moving stuff around? What are you organizing?', 'Rearranging things over there?']), 'curious', '👀', 3200);
        }
      } else {
        state.dragWatchDist = 0;
      }

      // Mouse-shake dizzy removed — Chibi only gets dizzy when you actually grab & shake HER!

      // Fast swoosh across the screen or right past Chibi
      if (((speed > 950 && dist < 220) || speed > 1800) && now > state.swooshCooldownAt && state.animPriority <= PRIO.AUTO) {
        state.swooshCooldownAt = now + 16000;
        glanceAt(2000);
        setMood('curious', 8000);
        showBubble(pick(['Whoa, zooming around fast! Playing or working?', 'Fast mouse! Where are you rushing to?', 'Ack, zoomed right past me!']), 'curious', '💨', 2800);
        spawnParticles(['❗'], 1);
      }

      // Head-rub / pet reaction
      const overHead = Math.abs(dx) < 62 * state.scale + 24 && Math.abs(dy) < 52 * state.scale + 20;
      if (overHead && !state.isDragging && state.animPriority <= PRIO.AUTO) {
        if (!state.hoverStartAt) state.hoverStartAt = now;
        if (Math.abs(moveX) > 4) {
          const dir = Math.sign(moveX);
          if (state.headpatLastDir && dir !== state.headpatLastDir) {
            if (now - state.headpatWindowAt > 1400) { state.headpatSwipes = 1; state.headpatWindowAt = now; }
            else state.headpatSwipes += 1;
          }
          state.headpatLastDir = dir;
          if (state.headpatSwipes >= 3 && now > state.headpatCooldownAt) {
            state.headpatSwipes = 0;
            state.headpatCooldownAt = now + 10000;
            glanceAt(2600);
            setMood('happy', 10000);
            showBubble(pick(HEADPAT_LINES), 'happy', '💖', 2800);
            spawnParticles(['💖', '✨'], 3);
            if (state.posture === 'floor') startAnim('jump_happy', 1500, PRIO.AUTO, false);
          }
        } else if (now - state.hoverStartAt > 1200 && now > state.hoverCooldownAt) {
          state.hoverCooldownAt = now + 14000;
          glanceAt(2400);
          setMood('curious', 7000);
          showBubble(pick(['Hey! Wanna chat or ask me something?', 'What are you pointing at?', 'Hm? Need a hand?']), 'curious', '👀', 2800);
        }
      } else {
        state.hoverStartAt = 0;
        state.headpatLastDir = 0;
      }
    } else {
      state.glanceUntil = 0;
    }
  } catch {}
}

// --- Voice and local confirmations ---


const post = (url,body) => fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
let lastWarning=0;
const listener=createListener({
  encode:encodeWav16k,state,reply:applyBackendReply,
  warning:message=>{ if(Date.now()-lastWarning>30000){lastWarning=Date.now();showBubble(message,'sad','',6000);} },
  report:info=>{
    state.micReady=info.ctxState==='running';
    if(info.phase==='mic_error'||info.phase==='off')stopLive();
    void post('/api/companion/mic-diag',{...info,liveReady}).catch(()=>{});
  },
  live:()=>liveWs?.readyState===1 && liveReady && !localSpeech && !state.paused ? liveWs : null,
  pcm:(socket,kind,input)=>{
    if(socket!==liveWs||socket.readyState!==1||!liveReady)return;
    if(kind==='start'){
      const speakerActive=Boolean(state.mediaAudio?.active&&!state.busySpeaking);
      silenceLive();
      socket.send(JSON.stringify({start:true,speakerActive}));return;
    }
    if(kind==='end'){socket.send('{"end":true}');return;}
    const bytes=new Uint8Array(Int16Array.from(input,x=>clamp(Math.round(x*32767),-32768,32767)).buffer);
    socket.send(JSON.stringify({audio:btoa(String.fromCharCode(...bytes))}));
  }
});

function speakReply(data) {
  if (!data.speak || !state.voiceEnabled || !data.reply || (liveWs&&!data.localReply) || !window.speechSynthesis) return;
  const speech=window.speechSynthesis;
  speech.cancel();
  const u=new SpeechSynthesisUtterance(data.reply);
  const local=speech.getVoices().filter(v=>v.localService);
  u.voice=local.find(v=>v.name===localStorage.getItem('chibi_voice')) || local.find(v=>/^en/i.test(v.lang)) || null;
  u.rate=Number(localStorage.getItem('chibi_speed')) || 1;
  localSpeech=u;
  u.onstart=()=>{state.busySpeaking=true;};
  u.onend=u.onerror=()=>{if(localSpeech===u){localSpeech=null;state.busySpeaking=false;}};
  speech.speak(u);
}
async function applySurface(data) {
  if(data.scale)setScale(data.scale,false);
  if(data.roamEnabled!==undefined){
    state.roamEnabled=data.roamEnabled;
    if(!data.roamEnabled){
      state.targetX=null;state.cornerMove=null;
      if(state.anim==='walk')startAnim(restingAnimForPosture(),0,PRIO.REST,true);
    }
  }
  if(data.theme)localStorage.setItem('chibi_theme',data.theme);
  if(data.voiceToggle==='off')silenceLive();
  if(data.awaitingConfirmation||data.privateTurn||data.resetHistory){
    retryAt=Date.now()+1600;
    localOnly=!!data.awaitingConfirmation;
    stopLive();
  }
  if(data.live===false||data.stopped||data.microphoneOff)state.alwaysLive=false;
  if (data.surface==='settings') await invoke('open_settings');
  if (data.overlay) await invoke('set_overlay',data.overlay);
  if (data.microphoneOff) {state.listenEnabled=false;listener.stop();stopLive();paintLive();}
  if (data.live === true){state.listenEnabled=state.voiceEnabled=state.alwaysLive=true;void listener.start();localOnly=false;retryAt=0;void startLive();}
  if (data.live === false || data.stopped) stopLive();
  if(data.interrupted)silenceLive();
  if (data.stopped || data.interrupted) {window.speechSynthesis?.cancel();localSpeech=null; state.followUpUntil=0;}
  if (data.characterId && state.characterId!==data.characterId) location.reload();
}
async function emergencyStop() {
  clearMotions();
  const busy=Boolean(state.busySpeaking || liveWs || performance.now()<state.followUpUntil);
  window.speechSynthesis?.cancel();localSpeech=null;stopLive();state.followUpUntil=0;
  if(state.alwaysLive){state.listenEnabled=state.alwaysLive=false;listener.stop();paintLive();await post('/api/companion/state',{voiceMode:false,screenSharing:false,computerControl:false});}
  const r=await post('/api/workspace/desktop/emergency-stop',{onlyIfActive:!busy,reason:'Global Escape'}).then(r=>r.json()).catch(()=>null);
  if (r?.emergencyStopped) showBubble('Stopped. Turn Voice back on from my menu.','neutral','',4000);
}
async function stopSharing(){
  state.screenSharing=false;state.shareStatus=null;stopLive();paintLive();
  await post('/api/companion/state',{screenSharing:false});
  await syncSettings();void pollVoice();
}
let liveReady=false,retryAt=0,localOnly=false,localSpeech=null,workSeq=0,workSession='',workPolling=false;
const liveBadge=document.getElementById('kc-live');
let liveWs=null,audioCtx=null,voiceAnalyser=null,voiceDataBuf=null,nextPlayTime=0;
const liveSources=new Set();
function silenceLive() {
  for(const s of liveSources) {try{s.stop();}catch{}}
  liveSources.clear(); state.busySpeaking=false; nextPlayTime=audioCtx?.currentTime || 0;
}
function stopLive() {
  liveReady=false;
  if (!liveWs && !audioCtx) return;
  silenceLive();liveWs?.close();liveWs=null;
  audioCtx?.close().catch(()=>{});audioCtx=voiceAnalyser=voiceDataBuf=null;
}
async function startLive() {
  if (!state.listenEnabled || !state.alwaysLive || !state.micReady || state.paused || liveWs || localOnly || localSpeech || Date.now()<retryAt) return;
  try {
    const ws = new WebSocket(`${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}/live`);
    liveWs = ws;
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 24000 });
      voiceAnalyser = audioCtx.createAnalyser();
      voiceAnalyser.fftSize = 256;
      voiceAnalyser.smoothingTimeConstant = 0.55;
      voiceAnalyser.connect(audioCtx.destination);
      voiceDataBuf = new Uint8Array(voiceAnalyser.frequencyBinCount);
    }
    const sink=localStorage.getItem('chibi_output');
    if (sink && audioCtx.setSinkId) void audioCtx.setSinkId(sink).catch(()=>{});
    void audioCtx.resume().catch(() => {});
    nextPlayTime = audioCtx.currentTime;
    ws.onmessage = (ev) => {
      if (liveWs!==ws) return;
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'status' && msg.status === 'connected'){
          liveReady=true;retryAt=0;paintLive();
        }
        else if (msg.type === 'error') {
          retryAt=Date.now()+Math.max(2500,msg.retryMs||4000);
          if(Date.now()-lastWarning>60000){lastWarning=Date.now();showBubble(msg.error||'Live paused.','neutral','',4000);}
          stopLive();
        }
        else if (msg.type==='result') applyBackendReply(msg.data,msg.data?.transcript);
        else if (msg.type === 'transcription' && msg.role === 'model' && msg.text) showBubble(msg.text.slice(0, 120), 'neutral', '🎤', 5200);
        else if (msg.type === 'audio' && msg.audio && audioCtx && state.voiceEnabled && !localSpeech) {
          state.busySpeaking = true;
          const raw = Uint8Array.from(atob(msg.audio), (c) => c.charCodeAt(0));
          const pcm16 = new Int16Array(raw.buffer, raw.byteOffset, Math.floor(raw.byteLength / 2));
          const f32 = new Float32Array(pcm16.length); for (let k = 0; k < pcm16.length; k++) f32[k] = pcm16[k] / 32768;
          const buf = audioCtx.createBuffer(1, f32.length, Number(msg.sampleRate) || 24000); buf.copyToChannel(f32, 0);
          const s = audioCtx.createBufferSource(); s.buffer = buf;
          // Bright, cute youthful pitch lift (~+2.4 semitones) on top of Gemini's Leda voice!
          s.playbackRate.value = Number(localStorage.getItem('chibi_speed')) || 1.05;
          liveSources.add(s);
          s.connect(voiceAnalyser || audioCtx.destination);
          const dur = buf.duration / s.playbackRate.value;
          const st = Math.max(audioCtx.currentTime + 0.02, nextPlayTime); s.start(st); nextPlayTime = st + dur;
          s.onended = () => { liveSources.delete(s); if (audioCtx && audioCtx.currentTime >= nextPlayTime - 0.05) state.busySpeaking = false; };
        } else if (msg.type === 'interrupted') silenceLive();
      } catch {}
    };
    ws.onerror=ws.onclose=()=>{if(liveWs===ws){retryAt=Math.max(retryAt,Date.now()+3000);stopLive();}};
  } catch {retryAt=Date.now()+5000;stopLive();}
}
function paintLive(){
  if(!liveBadge)return;
  liveBadge.hidden=!state.listenEnabled||state.paused||(!state.alwaysLive&&!state.workActive);
  liveBadge.dataset.ready=String(liveReady);
  const screen=state.shareStatus;
  const label=!state.micReady?'Waiting for microphone':localOnly?'Local confirmation':liveReady?'Voice':liveWs?'Connecting':'Local voice';
  const sharing=liveReady&&screen?.enabled?(screen.reason==='ready'&&screen.lastFrameAt?'Screen':'Screen paused'):'';
  liveBadge.textContent=[label,sharing,state.workActive?'Working':''].filter(Boolean).join(' · ');
}
async function pollVoice(){
  if(workPolling || state.paused)return;
  workPolling=true;
  try{
    const info=await fetch('/api/companion/live?after='+workSeq,{signal:AbortSignal.timeout(4500)}).then(r=>r.json());
    if(!info.ok||state.paused)return;
    state.shareStatus=info.screen;
    state.alwaysLive=Boolean(info.voiceMode??info.alwaysLive);
    if(!state.alwaysLive&&state.listenEnabled){state.listenEnabled=false;listener.stop();}
    localOnly=Boolean(info.localOnly);
    state.workActive=Boolean(info.work?.active?.length);
    if(localOnly||!state.alwaysLive)stopLive();
    if(info.work?.session&&workSession!==info.work.session){
      workSession=info.work.session;
      workSeq=Number(sessionStorage.getItem('chibi_results_'+workSession))||0;
    }
    if(!localOnly && !state.busySpeaking && info.work){
      if(workSeq>info.work.sequence)workSeq=0;
      const event=info.work.events.find(e=>e.seq>workSeq);
      if(event){
        workSeq=event.seq;
        sessionStorage.setItem('chibi_results_'+workSession,String(workSeq));
        applyBackendReply({...event,ok:true,speak:true,localReply:true});
      }
    }
    if(state.alwaysLive&&state.listenEnabled&&!localOnly&&!liveWs&&Date.now()>=retryAt)void startLive();
  }catch{}finally{paintLive();workPolling=false;}
}
async function setLiveMode(enabled){
  if(!enabled){state.listenEnabled=state.alwaysLive=false;listener.stop();stopLive();paintLive();}
  const r=await post('/api/companion/state',{voiceMode:enabled}).then(r=>r.json());
  if(!r?.ok)return;
  retryAt=0;state.alwaysLive=enabled;if(!enabled)stopLive();
  await syncSettings();void pollVoice();
}
window.addEventListener('pagehide',stopLive);

// Keep the native microphone and live stream in sync with pause state.
// --- Fullscreen / Game Auto-Pause (0% GPU / CPU / Mic!) ---
let rafId = null, pauseWatchdog = null;
function setFullscreenPaused(paused) {
  if (state.paused === paused) return;
  state.paused = paused;
  if (paused) {
    if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
    listener.stop();stopLive();window.speechSynthesis?.cancel();
    bubbleEl.classList.add('is-hidden');
    closeMenu(); closeChat();
    if (!pauseWatchdog) {
      pauseWatchdog = setInterval(async () => {
        try {
          const t = await invoke('get_companion_telemetry');
          if (t && !t.paused) setFullscreenPaused(false);
        } catch {}
      }, 1200);
    }
  } else {
    if (pauseWatchdog) { clearInterval(pauseWatchdog); pauseWatchdog = null; }
    void syncSettings();
    lastFrameMs = performance.now();
    reportHitRects(true);
    if (rafId === null) rafId = requestAnimationFrame(animate);
  }
}

// --- Minimal Right-Click Menu ---
function closeMenu() { state.menuOpen = false; menuEl.classList.add('is-hidden'); reportHitRects(true); }
function openMenu(clientX, clientY) {
  closeChat(); menuEl.innerHTML = '';
  const sizeRow = document.createElement('div'); sizeRow.className = 'kc-menu-row';
  const lbl = document.createElement('span'); lbl.textContent = `Size: ${Math.round(state.scale * 100)}%`;
  const minus = document.createElement('button'); minus.type = 'button'; minus.textContent = '−';
  const plus = document.createElement('button'); plus.type = 'button'; plus.textContent = '+';
  const syncSizeUi = () => {
    lbl.textContent = `Size: ${Math.round(state.scale * 100)}%`;
    minus.disabled = state.scale <= 0.485;
    plus.disabled = state.scale >= 0.995;
  };
  minus.addEventListener('click', (e) => { e.stopPropagation(); setScale(state.scale - 0.10); syncSizeUi(); });
  plus.addEventListener('click', (e) => { e.stopPropagation(); setScale(state.scale + 0.10); syncSizeUi(); });
  syncSizeUi();
  sizeRow.append(lbl, minus, plus);

  for (const item of [
    ['💬 Chat', () => openChat()],
    'size',
    [state.listenEnabled?'Turn Voice off':'Turn Voice on',()=>setLiveMode(!state.listenEnabled)],
    ...(state.screenSharing?[['Stop screen sharing',stopSharing]]:[]),

    'hr',
    ['⚙️ Settings', () => invoke('open_settings')],
    ['❌ Quit', () => invoke('quit_app')]
  ]) {
    if (item === 'hr') { menuEl.appendChild(document.createElement('hr')); continue; }
    if (item === 'size') { menuEl.appendChild(sizeRow); continue; }
    const [label, fn] = item;
    const btn = document.createElement('button'); btn.type = 'button'; btn.textContent = label;
    btn.addEventListener('click', (e) => { e.stopPropagation(); closeMenu(); fn(); });
    menuEl.appendChild(btn);
  }
  menuEl.classList.remove('is-hidden'); state.menuOpen = true;
  const mw = 166, mh = Math.min(240, menuEl.scrollHeight || 180);
  menuEl.style.left = `${clamp(clientX, 8, WIN_W - mw - 8)}px`;
  menuEl.style.top = `${clamp(clientY, 8, WIN_H - mh - 8)}px`;
  reportHitRects(true);
}

function openChat() { closeMenu(); state.chatOpen = true; chatForm.classList.remove('is-hidden'); void invoke('set_focusable', { focusable: true }); setTimeout(() => chatInput.focus(), 40); reportHitRects(true); }
function closeChat() { if (!state.chatOpen) return; state.chatOpen = false; chatForm.classList.add('is-hidden'); void invoke('set_focusable', { focusable: false }); reportHitRects(true); }
chatInput.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeChat(); });
chatForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = chatInput.value.trim(); if (!text) return;
  chatInput.value = ''; closeChat();
  // On-demand search suggestions! Only triggers when the user actually asks.
  if (/\b(any\s+suggestions?|give\s+me\s+(?:a\s+)?(?:suggestion|tip)s?|suggest\s+(?:something|me)|tip\s+for\s+(?:my|this)\s+search|what\s+(?:do\s+you|should\s+i)\s+(?:suggest|check)|help\s+with\s+(?:my|this)\s+search)\b/i.test(text) && state.lastBrowserSearch) {
    startAnim('nod', 1500, PRIO.USER, false);
    showBubble('Checking your search for a tip...', 'curious', '💡', 4000);
    void triggerSearchSuggestion(state.lastBrowserSearch.query, state.lastBrowserSearch.engine, true);
    return;
  }
  startAnim('typing', 9000, PRIO.USER, false); showBubble('Typing… ⌨️', 'work', '⌨️', 9000);
  try {
    const resp = await fetch(`${API_BASE}/api/companion/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, history: state.history.slice(-8), movieMode: state.movieMode })
    });
    applyBackendReply(await resp.json(), text);
  } catch {
    if (state.anim === 'typing') startAnim(restingAnimForPosture(), 0, PRIO.REST, true);
    showBubble('Lost connection for a sec.', 'sad', '💧', 3500);
  }
});

// --- Mouse Interaction ---
let dragState = null;
canvas.addEventListener('wheel', (e) => { e.preventDefault(); setScale(state.scale + (e.deltaY < 0 ? 0.08 : -0.08)); }, { passive: false });
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  closeMenu(); if (state.chatOpen) closeChat();
  try { canvas.setPointerCapture(e.pointerId); } catch {}
  void invoke('set_dragging', { dragging: true });
  dragState = { id: e.pointerId, startSX: e.screenX, startSY: e.screenY, startWinX: state.winX, startWinY: state.winY, lastSX: e.screenX, localY: e.clientY, moved: false, samples: [{ sx: e.screenX, sy: e.screenY, t: performance.now() }], shakeDir: 0, shakeCount: 0, shakeStart: 0, gotDizzy: false };
});
window.addEventListener('pointermove', (e) => {
  if (!dragState || e.pointerId !== dragState.id) return;
  const now = performance.now();
  const dx = e.screenX - dragState.startSX, dy = e.screenY - dragState.startSY;
  if (!dragState.moved && Math.hypot(dx, dy) > 5) {
    dragState.moved = true; state.isDragging = true;
    state.climbTarget = null; state.hopDown = null; state.fallMode = 'none'; state.vy = 0; state.vx = 0; state.targetX = null; state.queuedAction = null;
    ragdoll.active = false; ragdoll.phase = 'none';
    clearAnchor(); state.posture = 'floor';
    startAnim('drag', 0, PRIO.HARD, true);
    canvas.classList.add('is-dragging');
  }
  if (dragState.moved) {
    const moveStepX = e.screenX - dragState.lastSX;
    state.dragVelX = clamp(moveStepX * 0.14, -1.6, 1.6);
    // Real drag-shake dizzy detection: shaking CHIBI left-right rapidly!
    if (Math.abs(moveStepX) >= 12) {
      const dir = Math.sign(moveStepX);
      if (dragState.shakeDir && dir !== dragState.shakeDir) {
        if (now - dragState.shakeStart > 1200) { dragState.shakeCount = 1; dragState.shakeStart = now; }
        else dragState.shakeCount += 1;
      }
      dragState.shakeDir = dir;
      if (dragState.shakeCount >= 4 && now > state.shakeCooldownAt) {
        dragState.shakeCount = 0;
        dragState.gotDizzy = true;
        state.shakeCooldownAt = now + 5000;
        state.dizzyUntil = now + 3800;
        setMood('pouty', 9000);
        showBubble(pick(DIZZY_SHAKE_LINES), 'pouty', '💫', 3600);
        spawnParticles(['💫', '🌀'], 4);
      }
    }
    dragState.lastSX = e.screenX;
    dragState.samples.push({ sx: e.screenX, sy: e.screenY, t: now });
    while (dragState.samples.length > 10 || (dragState.samples.length > 2 && now - dragState.samples[0].t > 120)) {
      dragState.samples.shift();
    }
    state.iconTask = null; state.cornerMove = null;
    state.winX = clampWinX(dragState.startWinX + dx);
    state.winY = clampWinY(dragState.startWinY + dy, state.winX + WIN_W / 2);
    pushWindowPos(false);
  }
});
function finishPointer(e) {
  if (!dragState || e.pointerId !== dragState.id) return;
  const ds = dragState; dragState = null;
  try { canvas.releasePointerCapture(e.pointerId); } catch {}
  canvas.classList.remove('is-dragging');
  void invoke('set_dragging', { dragging: false });
  if (ds.moved) {
    state.isDragging = false; pushWindowPos(true);
    // Calculate real release throw velocity (px/sec) from last ~110ms of drag samples!
    let throwVx = 0, throwVy = 0;
    const now = performance.now();
    const s0 = ds.samples[0];
    const s1 = ds.samples[ds.samples.length - 1];
    if (s0 && s1 && now - s1.t < 110 && s1.t - s0.t >= 12) {
      const dtS = (s1.t - s0.t) / 1000;
      throwVx = clamp((s1.sx - s0.sx) / dtS, -1400, 1400);
      throwVy = clamp((s1.sy - s0.sy) / dtS, -1100, 950);
    }
    const throwSpeed = Math.hypot(throwVx, throwVy);
    const isThrow = !ds.gotDizzy && throwSpeed >= 340;

    const cx = state.winX + WIN_W / 2, hipsY = state.winY + sitEdgeHipsScreenY();
    const hitWin = !isThrow && state.windows.find((w) => !w.minimized && !w.maximized && w.w >= 180 && Math.abs(hipsY - w.y) <= 55 && cx >= w.x + 28 && cx <= w.x + w.w - 28);
    if (isThrow) {
      state.posture = 'floor';
      state.fallMode = 'thrown';
      startRagdoll({ vx: throwVx * 0.92, vy: Math.min(throwVy * 0.92, 180), thrown: true, angry: true });
      startAnim('fall', 0, PRIO.TRANS, true);
      showBubble(pick(THROW_MAD_LINES), 'angry', '💢', 4600);
      spawnParticles(['💢', '💥', '❗'], 5, true);
    } else if (hitWin && hitWin.y - sitEdgeHipsScreenY() < floorWinY() - 25) {
      const hitMon = monitorAtX(cx);
      state.winY = clamp(hitWin.y - sitEdgeHipsScreenY(), hitMon.y - sitEdgeHipsScreenY() + 10, hitMon.y + hitMon.h - WIN_H); pushWindowPos(true);
      state.anchorHwnd = hitWin.hwnd; state.anchorWinX = hitWin.x; state.anchorWinY = hitWin.y; state.anchorMissed = 0;
      state.posture = 'perch';
      startAnim('sit_edge', 0, PRIO.REST, true);
      showBubble('Comfy tab! Don’t close it~', 'cozy', '', 3000);
    } else if (state.winY < floorWinY() - 8) {
      // Gentle drop still tumbles & lands flat on her body (ragdoll!), not stiffly on feet!
      state.fallMode = 'drop';
      startRagdoll({ vx: state.dragVelX * 120, vy: 20, thrown: false, angry: false });
      startAnim('fall', 0, PRIO.TRANS, true);
      showBubble('Whoa—!', 'curious', '❗', 2000);
    } else {
      state.winY = floorWinY(); pushWindowPos(true); state.posture = 'floor';
      if (ds.gotDizzy) {
        setMood('pouty', 9000);
        startAnim('pout', 3200, PRIO.USER, true);
      } else {
        startAnim('idle', 0, PRIO.REST, true);
      }
    }
  } else {
    const headCutoff = FEET_SCREEN_Y - 102 * state.scale;
    if (ds.localY < headCutoff) {
      if (performance.now() < state.angryUntil || state.angryPrank) {
        calmDownFromAngry('Hmph... okay, fine! Apology accepted~');
      } else {
        setMood('happy', 10000); showBubble(pick(HEADPAT_LINES), 'happy', '💖', 2600); spawnParticles(['💖'], 2);
        if (state.posture === 'floor') startAnim('jump_happy', 1500, PRIO.USER, false);
      }
    } else {
      setMood('pouty', 10000); showBubble(pick(POKE_LINES), 'pouty', '😒', 2200);
      if (state.posture === 'floor') startAnim('pout', 1800, PRIO.USER, false);
    }
  }
  reportHitRects(true);
}
window.addEventListener('pointerup', finishPointer);
window.addEventListener('pointercancel', finishPointer);
canvas.addEventListener('dblclick', (e) => { e.preventDefault(); openChat(); });
canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); openMenu(e.clientX, e.clientY); });
document.addEventListener('pointerdown', (e) => { if (state.menuOpen && !menuEl.contains(e.target)) closeMenu(); });

// --- Autonomous Mood & Life Engine (STRICTLY respects active animations & edges!) ---
const IDLE_MOODS = ['neutral', 'curious', 'bored', 'sleepy', 'pouty', 'focused', 'playful'];
function pickAutonomousActivity(now) {
  if(state.roamEnabled===false)return;
  // NEVER interfere if any non-resting animation, transition, drag, chat, menu, or typing is active!
  if (state.paused || state.isDragging || state.chatOpen || state.menuOpen || state.animPriority > PRIO.REST || state.mediaKind === 'music') {
    state.idleNextAt = now + 8000;
    return;
  }
  if (now >= state.moodUntil && !state.movieMode) {
    setMood(pick(IDLE_MOODS), 24000 + Math.random() * 18000);
  }
  if (state.movieMode && state.autoMovieChair) {
    if (state.posture !== 'chair' && state.manualStandVideoKey !== state.mediaKey) {
      sitChair(state.lastChairBubbleKey === state.mediaKey, true, 0, PRIO.AUTO, state.mediaSubtype === 'movie' ? 'movie' : 'video');
    }
    state.idleNextAt = now + 26000;
    return;
  }

  // While perched on a window tab: stay cleanly seated — read, idle, or smoothly CLIMB DOWN (never walk/teleport!)
  if (state.posture === 'perch') {
    const r = Math.random();
    if (r < 0.42) readBook(false, PRIO.AUTO);
    else if (r < 0.62) { if (state.mood === 'bored') showBubble(pick(BORED_LINES), 'bored', '🥱', 3200); }
    else { startClimbDown(null, false); }
    state.idleNextAt = now + 18000 + Math.random() * 10000;
    return;
  }

  // On chair (non-movie): read a book or get up gently
  if (state.posture === 'chair') {
    const r = Math.random();
    if (r < 0.45 && state.mediaKind !== 'video' && state.mediaKind !== 'ask') readBook(false, PRIO.AUTO);
    else if (!state.movieMode) standUp(true, PRIO.AUTO);
    state.idleNextAt = now + 16000 + Math.random() * 8000;
    return;
  }

  // Sitting right on the taskbar edge: stay cozy, climb windowed tabs regularly, read, or stand up!
  if (state.posture === 'taskbar_sit') {
    const r = Math.random();
    if (state.autoClimb && r < 0.42 && climbRandomTab()) {
      state.idleNextAt = now + 22000 + Math.random() * 8000;
      return;
    }
    if (r < 0.66 && state.mediaKind !== 'video' && state.mediaKind !== 'ask') readBook(false, PRIO.AUTO);
    else if (r > 0.78) standUp(true, PRIO.AUTO);
    state.idleNextAt = now + 14000 + Math.random() * 8000;
    return;
  }

  // On floor: cross cleanly end-to-end or stay along edges — NEVER stop in the middle unless user explicitly asked!
  if (state.stayInCenter) {
    state.idleNextAt = now + 20000;
    return;
  }
  const r = Math.random();
  if (state.mediaKind === 'ask' || state.mediaKind === 'video') {
    // Never pull out a random book while watching/asking about a video!
    if (state.autoMovieChair && state.mediaKind === 'video' && state.mediaSubtype !== 'short' && state.manualStandVideoKey !== state.mediaKey) {
      sitChair(state.lastChairBubbleKey === state.mediaKey, true, 0, PRIO.AUTO, state.mediaSubtype === 'movie' ? 'movie' : 'video');
    } else if (state.posture === 'floor') sitTaskbar(true, 0, PRIO.AUTO);
    state.idleNextAt = now + 22000;
    return;
  }
  if (state.autoClimb && r < 0.46 && climbRandomTab()) {
    state.idleNextAt = now + 22000 + Math.random() * 8000;
    return;
  }
  if (r < 0.64) {
    sitTaskbar(true, 0, PRIO.AUTO);
    state.idleNextAt = now + 14000 + Math.random() * 7000;
    return;
  }
  if (r < 0.74) {
    readBook(false, PRIO.AUTO);
    state.idleNextAt = now + 20000;
    return;
  }
  if (r < 0.72) {
    // 45% of walks stroll all the way end-to-end across the taskbar (and across monitors!) without stopping in the center!
    if (Math.random() < 0.45) {
      const vb = virtualXBounds();
      const onLeft = (state.winX + WIN_W / 2) < (vb.minX + vb.maxX) / 2;
      state.targetX = pickEdgeX(onLeft ? 'right' : 'left');
    } else {
      state.targetX = pickEdgeX();
    }
    state.winY = floorWinY();
    startAnim('walk', 0, PRIO.AUTO, true);
    if (state.mood === 'bored' && Math.random() < 0.45) showBubble(pick(BORED_LINES), 'bored', '🥱', 3200);
    else if (state.mood === 'sleepy' && Math.random() < 0.45) showBubble(pick(SLEEPY_LINES), 'sleepy', '💤', 3200);
    else if (state.mood === 'pouty' && Math.random() < 0.45) showBubble(pick(POUTY_LINES), 'pouty', '😒', 3200);
    state.idleNextAt = now + 18000 + Math.random() * 8000;
    return;
  }
  // Play with desktop icons ONLY when literally on the desktop (not inside apps or covering windows!)
  if (state.iconPlay && state.onDesktop && state.posture === 'floor' && !state.movieMode && now - state.lastIconPlayAt > 180000 && Math.random() < 0.25) {
    state.lastIconPlayAt = now;
    void playIconsNow(1);
    state.idleNextAt = now + 18000;
    return;
  }
  if (r < 0.85) {
    sitChair(false, false, 15000, PRIO.AUTO);
    state.idleNextAt = now + 20000;
    return;
  }
  startAnim(state.mood === 'playful' ? pick(['play_around', 'spin', 'jump_happy']) : state.mood === 'pouty' ? 'pout' : 'wave', 2600, PRIO.AUTO, true);
  state.idleNextAt = now + 15000;
}

// --- Real-Time Music & Video Reaction Engine ---
const STYLE_INTRO_LINES = {
  bounce_hiphop: ['Heavy bass! Dropping into a groove~', 'Ooh, bass hit! Let me bounce!'],
  pop_groove: ['Catchy beat! Dancing along~', 'Ooh, love this rhythm!'],
  edm_hype: ['Drop incoming! Hype dance mode!', 'Fast beat! Jumping to this one!'],
  lofi_sway: ['Chill vibes… swaying softly~', 'Cozy beat, just vibing along.'],
  rock_headbang: ['Whoa, guitars! Headbang time!', 'Rocking out to this track!'],
  disco_twirl: ['Funky groove! Twirl time~', 'Ooh, disco mood!'],
  desi_bhangra: ['Balle balle! Beat hits hard~', 'Dhol vibes! Let’s dance!'],
  kpop_sharp: ['Sharp beat! Dance break time~', 'Ooh, fun choreography vibes!']
};
const VIDEO_REACT_LINES = [
  'Ooh! That part was intense!',
  'Whoa, did you hear that?!',
  'Getting invested in this video~',
  'Nice scene! Watching closely.'
];

async function pollDownloads() {
  if (state.paused || state.isDragging || state.chatOpen || state.menuOpen) return;
  try {
    const d = await (await fetch(`${API_BASE}/api/companion/downloads`)).json();
    if (!d?.ok) return;
    const now = performance.now();
    // Celebrate any download that just finished!
    if (Array.isArray(d.completed) && d.completed.length) {
      const c = d.completed[d.completed.length - 1];
      state.dlTracker.delete(c.id);
      if (state.animPriority <= PRIO.AUTO) {
        setMood('happy', 10000);
        const sz = c.sizeText ? ` (${c.sizeText})` : '';
        showBubble(`Download done! ${c.name}${sz} is ready~`, 'happy', '🎉', 5200);
        spawnParticles(['🎉', '✨'], 4);
      }
      return;
    }
    const active = Array.isArray(d.active) ? d.active : [];
    const alive = new Set(active.map((a) => a.id));
    for (const id of [...state.dlTracker.keys()]) {
      if (!alive.has(id)) state.dlTracker.delete(id);
    }
    if (!active.length || state.animPriority > PRIO.AUTO) return;
    const top = active[0];
    let tr = state.dlTracker.get(top.id);
    if (!tr) {
      tr = { startedAt: now, announcedStart: false, milestones: new Set(), lastUpdateAt: 0, lastBytes: top.receivedBytes };
      state.dlTracker.set(top.id, tr);
    }
    const bigEnough = top.receivedBytes >= 1048576 || top.percent !== null || top.source === 'Steam';
    if (!bigEnough) return;
    if (!tr.announcedStart) {
      tr.announcedStart = true;
      tr.lastUpdateAt = now;
      tr.lastBytes = top.receivedBytes;
      if (top.percent !== null) {
        for (const m of [25, 50, 75]) { if (top.percent >= m) tr.milestones.add(m); }
      }
      showBubble(top.text, 'focused', '⬇️', 4800);
      return;
    }
    if (top.percent !== null) {
      for (const m of [25, 50, 75]) {
        if (top.percent >= m && !tr.milestones.has(m)) {
          tr.milestones.add(m);
          tr.lastUpdateAt = now;
          showBubble(top.text, 'curious', '⬇️', 4500);
          return;
        }
      }
    } else if (now - tr.lastUpdateAt > 45000 && top.receivedBytes > tr.lastBytes + 262144) {
      tr.lastUpdateAt = now;
      tr.lastBytes = top.receivedBytes;
      showBubble(top.text, 'curious', '⬇️', 4500);
    }
  } catch {}
}

async function pollMedia() {
  if (state.paused || !state.autoMediaReact) {
    if (!state.autoMediaReact && state.mediaKind !== 'none') {
      state.mediaKind = 'none';
      if (state.anim === 'dance_music') startAnim(restingAnimForPosture(), 0, PRIO.REST, true);
    }
    return;
  }
  if (state.mediaTestOverride) {
    const ov = state.mediaTestOverride;
    state.mediaKind = ov.kind;
    state.danceStyle = ov.style || 'pop_groove';
    state.mediaAudio = { active: true, rms: 0.25, energy: ov.energy ?? 0.65, bass: ov.bass ?? 0.65, mid: ov.mid ?? 0.55, treble: ov.treble ?? 0.50, bpm: ov.bpm ?? 120, beatSeq: state.lastBeatSeq };
    return;
  }
  try {
    const m = await (await fetch(`${API_BASE}/api/companion/media`)).json();
    if (!m?.ok) return;
    const prevKind = state.mediaKind;
    const prevKey = state.mediaKey;
    const prevSubtype = state.mediaSubtype;
    state.mediaKind = m.kind || 'none';
    state.mediaSubtype = m.mediaSubtype || (m.kind === 'video' ? 'video' : '');
    state.mediaKey = m.mediaKey || '';
    if (state.mediaKey !== prevKey) state.manualStandVideoKey = '';
    state.mediaTitle = m.title || '';
    state.mediaArtist = m.artist || '';
    if (m.danceStyle) state.danceStyle = m.danceStyle;
    if (m.audio) {
      state.mediaAudio = m.audio;
      if (m.audio.beatSeq !== state.lastBeatSeq) {
        state.lastBeatSeq = m.audio.beatSeq;
        state.beatPulse = 1.0;
        // Ease the strongest part of each step toward actual loopback onsets.
        if(m.audio.active && m.audio.beatAge<350) {
          const target=1.75 + (m.audio.beatAge/1000)*(m.audio.bpm/60)*Math.PI*2;
          const delta=target-state.beatPhase;
          state.beatPhase+=clamp(Math.atan2(Math.sin(delta),Math.cos(delta))*.3,-.38,.38);
        }
        state.beatCount += 1;
        if (state.mediaKind === 'video' && (m.audio.energy || 0) > 0.52) {
          state.videoSpikeUntil = performance.now() + 900;
          if (performance.now() - state.lastVideoReactAt > 55000 && state.animPriority <= PRIO.AUTO) {
            state.lastVideoReactAt = performance.now();
            setMood('excited', 8000);
            showBubble(pick(VIDEO_REACT_LINES), 'excited', '👀', 2800);
          }
        }
      }
    }

    // Track change or music start -> dance ONLY on confirmed music; ask ONCE on ambiguous/normal browser videos!
    if (state.mediaKind === 'music') {
      if (state.posture === 'chair' || state.posture === 'taskbar_sit') {
        if (state.animPriority <= PRIO.AUTO) standUp(true, PRIO.AUTO);
      }
      if (state.mediaKey !== state.lastMediaBubbleKey) {
        state.lastMediaBubbleKey = state.mediaKey;
        state.beatCount = 0;
        const lines = STYLE_INTRO_LINES[state.danceStyle] || STYLE_INTRO_LINES.pop_groove;
        setMood('excited', 30000);
        showBubble(pick(lines), 'happy', '🎶', 3200);
        spawnParticles(['🎶', '✨'], 3);
      }
      if (state.posture === 'floor' && !state.isDragging && !state.iconTask && !state.cornerMove && state.animPriority <= PRIO.AUTO) {
        if (state.anim !== 'dance_music') startAnim('dance_music', 0, PRIO.AUTO, true);
      }
    } else if (state.mediaKind === 'ask') {
      // NEVER dance or keep holding a book on ambiguous browser media! Ask once in calm seated posture.
      if (state.anim === 'dance_music' || state.anim === 'read_book') {
        startAnim(restingAnimForPosture(), 0, PRIO.REST, true);
      }
      const rk = m.rawKey || state.mediaKey;
      if (rk && !state.askedMediaKeys.has(rk) && !state.isDragging && !state.chatOpen) {
        state.askedMediaKeys.add(rk);
        state.lastMediaBubbleKey = state.mediaKey;
        state.followUpUntil = performance.now() + 20000;
        setMood('curious', 15000);
        showMediaAskBubble(rk, state.mediaTitle);
      }
    } else if (state.mediaKind === 'video') {
      if (state.anim === 'dance_music' || state.anim === 'read_book') {
        startAnim(restingAnimForPosture(), 0, PRIO.REST, true);
      }
      if (state.mediaSubtype === 'short') {
        // Reels / YouTube Shorts / TikTok: NEVER say "Movie time!" or summon a movie chair!
        if (prevSubtype !== 'short' && state.movieMode && state.posture === 'chair' && state.anim === 'sit_chair') {
          standUp(true, PRIO.AUTO);
        }
        state.movieMode = false;
        state.videoOfferKey = '';
        state.videoStartedAt = 0;
        if (performance.now() - state.lastShortBubbleAt > 90000 && !state.isDragging && !state.chatOpen && state.animPriority <= PRIO.AUTO) {
          state.lastShortBubbleAt = performance.now();
          setMood('curious', 8000);
          showBubble(pick(SHORT_LINES), 'curious', '✨', 2800);
        }
      } else {
        const vk = state.mediaKey || state.mediaTitle || '';
        if (!state.askedVideoKeys) state.askedVideoKeys = new Set();
        if (vk && !state.askedVideoKeys.has(vk)) {
          if (!state.videoOfferKey || state.videoOfferKey !== vk) {
            state.videoOfferKey = vk;
            state.videoStartedAt = performance.now();
            state.videoOfferAt = performance.now() + 15000;
          } else if (performance.now() >= state.videoOfferAt && !state.videoReviewBusy && !state.isDragging && !state.chatOpen && state.animPriority <= PRIO.AUTO) {
            state.askedVideoKeys.add(vk);
            if (state.askedVideoKeys.size > 80) state.askedVideoKeys.clear();
            state.videoReviewBusy = true;
            void fetch(`${API_BASE}/api/companion/video-auto-review`, {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ phase: 'watching', title: state.mediaTitle || '' })
            })
              .then((r) => r.json())
              .then((d) => {
                if (d?.ok && d.review) {
                  setMood(d.sawSelf ? 'excited' : 'curious', 12000);
                  showBubble(d.review, d.sawSelf ? 'excited' : 'curious', d.sawSelf ? '✨' : '🎬', 5600);
                  if (d.sawSelf) spawnParticles(['✨', '💖'], 4);
                }
              })
              .catch(() => {})
              .finally(() => { state.videoReviewBusy = false; });
          }
        }
        state.movieMode = true;
        // Keep trying to sit cleanly on her chair whenever a movie/video plays (even if she was busy on tick 1!).
        const needsChair = state.autoMovieChair && state.posture !== 'chair' && state.manualStandVideoKey !== state.mediaKey;
        if (needsChair && state.animPriority <= PRIO.AUTO && !state.isDragging && !state.chatOpen && !state.menuOpen) {
          const alreadyAnnounced = state.lastChairBubbleKey === state.mediaKey;
          const sat = sitChair(alreadyAnnounced, true, 0, PRIO.AUTO, state.mediaSubtype === 'movie' ? 'movie' : 'video');
          if (sat) state.lastChairBubbleKey = state.mediaKey;
        }
      }
    } else {
      if (prevKind === 'video' && prevSubtype !== 'short' && state.videoOfferKey && state.videoStartedAt && (performance.now() - state.videoStartedAt) >= 25000 && !state.videoReviewBusy) {
        const prevTitle = state.mediaTitle || '';
        state.videoReviewBusy = true;
        void fetch(`${API_BASE}/api/companion/video-auto-review`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phase: 'finished', title: prevTitle })
        })
          .then((r) => r.json())
          .then((d) => {
            if (d?.ok && d.review) {
              setMood('happy', 10000);
              showBubble(d.review, 'happy', '🎬', 5200);
            }
          })
          .catch(() => {})
          .finally(() => { state.videoReviewBusy = false; });
      }
      state.videoOfferKey = '';
      state.videoStartedAt = 0;
      if (state.anim === 'dance_music') {
        startAnim(restingAnimForPosture(), 0, PRIO.REST, true);
      }
      if (prevKind === 'video' && !MOVIE_RE.test(state.movieTitle || '') && state.posture === 'chair' && state.anim === 'sit_chair') {
        standUp(true, PRIO.AUTO);
      }
      if (prevKind === 'video' && !MOVIE_RE.test(state.movieTitle || '')) state.movieMode = false;
    }
  } catch {}
}

// --- 20-Bone Smooth Animation + Full 3-Axis Human Flexibility + Spring Pigtails ---
const pigtailSpring = { lx: 0, lxv: 0, lz: 0, lzv: 0, rx: 0, rxv: 0, rz: 0, rzv: 0 };
let prevHeadVel = { x: 0, y: 0, lastY: 0, lastRootY: 0 };
function setBone(name, rx, ry, rz, lambda, dt) {
  const b = bonesByName[name]; if (!b) return;
  const ov = toyOverrides[name];
  if (ov) { rx = ov[0]; ry = ov[1]; rz = ov[2]; }
  b.rotation.x = damp(b.rotation.x, rx, lambda, dt);
  b.rotation.y = damp(b.rotation.y, ry, lambda, dt);
  b.rotation.z = damp(b.rotation.z, rz, lambda, dt);
}

let tClock = 0, lastFrameMs = performance.now();
function animate(nowMs) {
  if (state.paused) { rafId = null; return; }
  rafId = requestAnimationFrame(animate);
  const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
  lastFrameMs = nowMs; tClock += dt;

  if (nowMs - state.lastWinPollAt > 300) { state.lastWinPollAt = nowMs; void pollWindows(); }
  if (nowMs - state.lastTelemAt > 70) { state.lastTelemAt = nowMs; void pollTelemetry(); }
  if (nowMs - state.lastMediaPollAt > 180) { state.lastMediaPollAt = nowMs; void pollMedia(); }
  if (nowMs - state.lastDlPollAt > 3500) { state.lastDlPollAt = nowMs; void pollDownloads(); }
  if (nowMs - state.lastStateSyncAt > 4500) { state.lastStateSyncAt = nowMs; void syncSettings(); }
  state.beatPulse = damp(state.beatPulse, 0, 9.5, dt);
  const liveBpm = clamp(Number(state.mediaAudio?.bpm) || 112, 68, 178);
  state.beatPhase = (state.beatPhase + dt * (liveBpm / 60) * Math.PI * 2) % (Math.PI * 2048);
  if (nowMs - state.lastBodyReportAt > 1500) {
    state.lastBodyReportAt = nowMs;
    const curMon = monitorAtX(state.winX + WIN_W / 2);
    const mons = getMonitors();
    const cxNorm = (state.winX + WIN_W / 2 - curMon.x) / Math.max(1, curMon.w);
    const screenSide = cxNorm < 0.30 ? 'left edge' : cxNorm > 0.70 ? 'right edge' : 'middle';
    const monitorIndex = monitorIndexAtX(state.winX + WIN_W / 2) + 1;
    void fetch(`${API_BASE}/api/companion/debug`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ posture: state.posture, anim: state.anim, mood: state.mood, scale: Number(state.scale.toFixed(2)), screenSide, monitorIndex, monitorCount: mons.length, winX: Math.round(state.winX), winY: Math.round(state.winY) })
    }).catch(() => {});
  }

  // End timed animations cleanly back to exact posture resting pose (ZERO abrupt jumping!)
  if (state.animUntil > 0 && nowMs >= state.animUntil && state.animPriority < PRIO.TRANS) {
    state.animUntil = 0;
    startAnim(restingAnimForPosture(), 0, PRIO.REST, true);
  }
  if (nowMs >= state.idleNextAt) pickAutonomousActivity(nowMs);

  const fY = floorWinY();

  // --- Angry Mischief Mode: when mad, climbs right up to the active tab and minimizes it (or nudges icons!) ---
  const ANGRY_PRANK_LINES = [
    'Hmph! Minimized your tab! Say sorry first!',
    'Boop! No working until you apologize!',
    'Told you I was mad! Bye-bye tab!',
    'Oops, my hand slipped on minimize~'
  ];
  if (!state.angryPrank && nowMs < state.angryUntil && state.angryPranksLeft > 0 && nowMs >= state.nextAngryPrankAt &&
      !state.isDragging && !state.paused && !state.chatOpen && !state.menuOpen && !state.iconTask && !state.cornerMove &&
      state.anim !== 'fall' && state.anim !== 'climb_up' && state.anim !== 'climb_down' && state.animPriority <= PRIO.AUTO) {
    const targetWin = state.windows.find((w) => w.active && !w.minimized && w.w >= 200)
      || state.windows.find((w) => !w.minimized && w.w >= 200);
    state.angryPranksLeft -= 1;
    state.nextAngryPrankAt = nowMs + 16000;
    if (targetWin) {
      state.posture = 'floor';
      state.climbTarget = null; state.hopDown = null; state.targetX = null;
      clearAnchor();
      // Place Chibi's body/hands RIGHT beside the window's top-right minimize button (—)!
      const minBtnX = targetWin.x + targetWin.w - 110;
      const bodyTopOffset = FEET_SCREEN_Y - Math.round(125 * state.scale);
      state.angryPrank = {
        kind: 'minimize_tab',
        phase: 'travel',
        targetX: clampWinX(minBtnX - WIN_W / 2),
        targetY: clampWinY(targetWin.y - bodyTopOffset, minBtnX),
        hwnd: targetWin.hwnd,
        timer: 0,
        committed: false
      };
      showBubble('Hmph! Going to hide your tab!', 'angry', '💢', 2400);
      spawnParticles(['💢'], 2);
      startAnim('climb_up', 0, PRIO.TRANS, true);
    }
    // Never displace desktop icons just for being angry (only calm idle or explicit ask moves icons!)
  }

  // --- Spatial State 0A: Angry Tab Minimize Prank (flies/climbs to top-right -> slaps minimize!) ---
  if (state.angryPrank && !state.isDragging) {
    const ap = state.angryPrank;
    if (ap.phase === 'travel') {
      const dx = ap.targetX - state.winX;
      const dy = ap.targetY - state.winY;
      const dist = Math.hypot(dx, dy);
      const speed = 320;
      if (dist <= speed * dt + 4) {
        state.winX = ap.targetX; state.winY = ap.targetY;
        ap.phase = 'slap'; ap.timer = 0;
        state.facingYaw = 0;
        pushWindowPos(true);
        startAnim('minimize', 950, PRIO.TRANS, true);
      } else {
        state.winX = clampWinX(state.winX + (dx / dist) * speed * dt);
        state.winY = clampWinY(state.winY + (dy / dist) * speed * dt);
        // Face INTO the window/wall while climbing up toward the minimize button!
        state.facingYaw = Math.PI * 0.94;
        pushWindowPos(false);
      }
    } else if (ap.phase === 'slap') {
      ap.timer += dt;
      if (!ap.committed && ap.timer >= 0.34) {
        ap.committed = true;
        spawnParticles(['💢', '😏'], 4);
        showBubble(pick(ANGRY_PRANK_LINES), 'angry', '💢', 4000);
        void fetch(`${API_BASE}/api/companion/window-action`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'minimize_one', hwnd: String(ap.hwnd) })
        }).catch(() => {});
      }
      if (ap.timer >= 0.92) {
        state.angryPrank = null;
        state.facingYaw = 0;
        // Hop back down onto taskbar with a sassy pout (never setup_drop's happy greeting!)
        state.fallMode = 'prank_drop'; state.vy = 60; state.vx = 0;
        startAnim('fall', 0, PRIO.TRANS, true);
      }
    }
  }
  // --- Spatial State 0B: Corner Move (walks or climbs smoothly right into any of the 4 desktop corners!) ---
  else if (state.cornerMove && !state.isDragging) {
    const cm = state.cornerMove;
    const dx = cm.targetX - state.winX;
    const dy = cm.targetY - state.winY;
    const dist = Math.hypot(dx, dy);
    const speed = cm.topCorner ? 210 : 155;
    if (dist <= speed * dt + 2) {
      state.winX = cm.targetX; state.winY = cm.targetY;
      state.cornerMove = null;
      state.facingYaw = 0;
      state.posture = cm.topCorner ? 'perch' : 'floor';
      pushWindowPos(true);
      startAnim(cm.topCorner ? 'sit_edge' : 'idle', 0, PRIO.REST, true);
      showBubble(cm.topCorner ? 'Comfy up in the corner~' : 'Right in the corner!', 'cozy', '✨', 2200);
    } else {
      state.winX = clampWinX(state.winX + (dx / dist) * speed * dt);
      state.winY = cm.topCorner
        ? clampWinY(state.winY + (dy / dist) * speed * dt, state.winX + WIN_W / 2)
        : damp(state.winY, floorWinYAt(state.winX + WIN_W / 2), 14, dt);
      state.facingYaw = Math.abs(dx) > 6 ? Math.sign(dx) * (cm.topCorner ? 0.55 : Math.PI * 0.44) : 0;
      pushWindowPos(false);
    }
  }
  // --- Spatial State 0B: 2D Icon Visit & Carry (physically walks to EACH icon, reaches, carries, commits!) ---
  else if (state.iconTask && !state.isDragging) {
    const tk = state.iconTask;
    const mv = tk.queue[tk.idx];
    if (tk.phase === 'approach') {
      const dx = tk.targetX - state.winX, dy = tk.targetY - state.winY;
      const dist = Math.hypot(dx, dy);
      const speed = 235;
      if (dist <= speed * dt + 2) {
        state.winX = tk.targetX; state.winY = tk.targetY;
        tk.phase = 'reach'; tk.timer = 0;
        state.pushIconStartAt = nowMs;
        state.facingYaw = tk.faceDir * -0.45;
        startAnim('push_icon', 0, PRIO.TRANS, true);
        pushWindowPos(true);
      } else {
        state.winX = clampWinX(state.winX + (dx / dist) * speed * dt);
        state.winY = clampWinY(state.winY + (dy / dist) * speed * dt);
        state.facingYaw = Math.abs(dx) > 4 ? Math.sign(dx) * 0.65 : 0;
        pushWindowPos(false);
      }
    } else if (tk.phase === 'reach') {
      tk.timer += dt;
      state.facingYaw = tk.faceDir * -0.52;
      if (tk.timer >= 0.36) {
        const destPt = iconToWinPos(mv.x, mv.y, tk.workArea);
        tk.targetX = destPt.x; tk.targetY = destPt.y;
        tk.phase = 'carry'; tk.committed = false; tk.timer = 0;
        pushWindowPos(true);
      }
    } else if (tk.phase === 'carry') {
      const dx = tk.targetX - state.winX, dy = tk.targetY - state.winY;
      const dist = Math.hypot(dx, dy);
      const speed = 190;
      if (dist <= speed * dt + 2) {
        state.winX = tk.targetX; state.winY = tk.targetY;
        pushWindowPos(true);
        if (!tk.committed) {
          tk.committed = true;
          if (state.onDesktop) {
            spawnParticles(['✨', '🎲'], 2);
            void fetch(`${API_BASE}/api/companion/icons/commit`, {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ moves: [{ index: mv.index, x: mv.x, y: mv.y }] })
            }).catch(() => {});
          }
        }
        tk.idx += 1;
        if (tk.idx < tk.queue.length) {
          const nextMv = tk.queue[tk.idx];
          const nextPt = iconToWinPos(nextMv.fromX ?? nextMv.x, nextMv.fromY ?? nextMv.y, tk.workArea);
          tk.targetX = nextPt.x; tk.targetY = nextPt.y; tk.faceDir = nextPt.faceDir;
          tk.phase = 'approach';
          startAnim('walk', 0, PRIO.TRANS, true);
        } else {
          tk.phase = 'return'; tk.targetX = tk.returnX; tk.targetY = tk.returnY;
          startAnim('walk', 0, PRIO.TRANS, true);
        }
      } else {
        state.winX = clampWinX(state.winX + (dx / dist) * speed * dt);
        state.winY = clampWinY(state.winY + (dy / dist) * speed * dt);
        state.facingYaw = Math.abs(dx) > 4 ? Math.sign(dx) * 0.55 : tk.faceDir * -0.4;
        pushWindowPos(false);
      }
    } else if (tk.phase === 'return') {
      const dx = tk.targetX - state.winX, dy = tk.targetY - state.winY;
      const dist = Math.hypot(dx, dy);
      const speed = 215;
      if (dist <= speed * dt + 2) {
        state.winX = tk.targetX; state.winY = tk.targetY;
        state.iconTask = null; state.facingYaw = 0; state.posture = 'floor';
        pushWindowPos(true);
        startAnim('idle', 0, PRIO.REST, true);
      } else {
        state.winX = clampWinX(state.winX + (dx / dist) * speed * dt);
        state.winY = clampWinY(state.winY + (dy / dist) * speed * dt);
        state.facingYaw = Math.abs(dx) > 4 ? Math.sign(dx) * Math.PI * 0.44 : 0;
        pushWindowPos(false);
      }
    }
  }
  // --- Spatial State 1: Smooth Climb Down (prep crouch -> parabolic hop -> soft landing!) ---
  else if (state.anim === 'climb_down' && state.hopDown) {
    const hd = state.hopDown;
    hd.timer += dt;
    if (hd.phase === 'prep') {
      state.facingYaw = 0;
      if (hd.timer >= 0.36) {
        hd.phase = 'hop'; hd.timer = 0;
        const distY = Math.max(40, fY - state.winY);
        const estAirTime = Math.sqrt(2 * (distY + 35) / 1280);
        state.vy = -210; // Cute little upward push-off arc!
        state.vx = clamp((hd.destX - state.winX) / Math.max(0.42, estAirTime), -260, 260);
      }
    } else if (hd.phase === 'hop') {
      state.vy = Math.min(880, state.vy + 1280 * dt);
      state.winX = clampWinX(state.winX + state.vx * dt);
      state.winY += state.vy * dt;
      state.facingYaw = Math.abs(state.vx) > 25 ? Math.sign(state.vx) * 0.35 : 0;
      if (state.winY >= fY) {
        state.winY = fY; state.vy = 0; state.vx = 0;
        hd.phase = 'land'; hd.timer = 0;
        state.facingYaw = 0;
        pushWindowPos(true);
        spawnParticles(['✨'], 2);
      } else {
        pushWindowPos(false);
      }
    } else if (hd.phase === 'land') {
      if (hd.timer >= 0.36) {
        state.hopDown = null;
        state.posture = 'floor';
        startAnim('idle', 0, PRIO.REST, true);
        if (state.queuedAction) {
          const fn = state.queuedAction;
          state.queuedAction = null;
          fn();
        }
      }
    }
  }
  // --- Spatial State 2: Articulated Ragdoll Fall & Throw (body-crash, wall/floor bounce, slide, angry get-up!) ---
  else if (state.anim === 'fall') {
    const pad = sidePadPx();
    const vb = virtualXBounds();
    const minX = vb.minX - pad + 4;
    const maxX = vb.maxX - WIN_W + pad - 4;
    const topY = topCornerWinY();

    if (state.fallMode === 'setup_drop') {
      // Gentle cute intro drop from Setup window (still lands upright happily!)
      state.vy = Math.min(1100, state.vy + 1650 * dt);
      state.winY += state.vy * dt;
      if (state.winY >= fY) {
        state.winY = fY; state.vy = 0; state.fallMode = 'none'; pushWindowPos(true);
        startAnim('wave', 2400, PRIO.USER, true);
        showBubble("Hi! I'm all set on your taskbar~", 'happy', '✨', 3800);
        spawnParticles(['✨', '💖'], 4);
      } else pushWindowPos(false);
    } else if (state.fallMode === 'prank_drop') {
      state.vy = Math.min(1100, state.vy + 1650 * dt);
      state.winY += state.vy * dt;
      if (state.winY >= fY) {
        state.winY = fY; state.vy = 0; state.fallMode = 'none'; pushWindowPos(true);
        startAnim('angry_stomp', 2000, PRIO.USER, true);
        spawnParticles(['💢'], 2);
      } else pushWindowPos(false);
    } else if (ragdoll.active && ragdoll.phase === 'air') {
      state.vy = Math.min(1450, state.vy + 1950 * dt);
      state.vx *= Math.exp(-0.42 * dt);
      const prevY = state.winY + sitEdgeHipsScreenY();
      state.winX += state.vx * dt;
      state.winY += state.vy * dt;
      const newY = state.winY + sitEdgeHipsScreenY();

      // Bounce hard off left/right screen walls!
      if (state.winX < minX) {
        state.winX = minX;
        if (Math.abs(state.vx) > 90) {
          joltRagdoll(clamp(Math.abs(state.vx) / 420, 0.5, 1.6), 1);
          spawnParticles(['💥', '💢'], 3);
        }
        state.vx = Math.abs(state.vx) * 0.56;
      } else if (state.winX > maxX) {
        state.winX = maxX;
        if (Math.abs(state.vx) > 90) {
          joltRagdoll(clamp(Math.abs(state.vx) / 420, 0.5, 1.6), -1);
          spawnParticles(['💥', '💢'], 3);
        }
        state.vx = -Math.abs(state.vx) * 0.56;
      }
      // Bounce off top screen ceiling!
      if (state.winY < topY) {
        state.winY = topY;
        if (state.vy < -100) joltRagdoll(0.8, 0);
        state.vy = Math.abs(state.vy) * 0.45;
      }

      // Spin whole body dynamically in mid-air
      ragdoll.bodyPitchX += ragdoll.bodyPitchV * dt;
      ragdoll.bodyRollZ += ragdoll.bodyRollV * dt;
      ragdoll.bodyYaw += ragdoll.bodyYawV * dt;

      // Floor body-crash impact!
      if (state.winY >= fY) {
        state.winY = fY;
        const impactSpd = Math.hypot(state.vx, state.vy);
        if (ragdoll.bounces === 0 && (Math.abs(state.vy) > 290 || Math.abs(state.vx) > 360)) {
          // One satisfying floor bounce before slamming flat on her body!
          ragdoll.bounces = 1;
          state.vy = -Math.max(150, Math.abs(state.vy) * 0.30);
          state.vx *= 0.62;
          joltRagdoll(clamp(impactSpd / 520, 0.7, 1.6), Math.sign(state.vx));
          spawnParticles(ragdoll.thrown ? ['💥', '💢', '💫'] : ['💥', '💫'], 4, true);
          pushWindowPos(true);
        } else {
          state.vy = 0;
          ragdoll.phase = 'down';
          ragdoll.timer = 0;
          ragdoll.bounces = 2;
          joltRagdoll(0.65, Math.sign(state.vx));
          spawnParticles(ragdoll.thrown || state.fallMode === 'angry' ? ['💢', '💫', '💥'] : ['💫', '✨'], 4, true);
          pushWindowPos(true);
        }
      } else if (state.fallMode === 'drop' && !ragdoll.thrown && Math.abs(state.vx) < 160) {
        const below = findLandingWindowBelow(prevY, state.winX + WIN_W / 2);
        if (below && newY >= below.y && below.y - sitEdgeHipsScreenY() < fY - 25) {
          state.winY = below.y - sitEdgeHipsScreenY(); state.vy = 0; state.vx = 0;
          ragdoll.active = false; ragdoll.phase = 'none'; state.fallMode = 'none';
          state.anchorHwnd = below.hwnd; state.anchorWinX = below.x; state.anchorWinY = below.y; state.anchorMissed = 0;
          state.posture = 'perch';
          pushWindowPos(true);
          startAnim('sit_edge', 0, PRIO.REST, true);
        } else pushWindowPos(false);
      } else pushWindowPos(false);
    } else if (ragdoll.active && ragdoll.phase === 'down') {
      // Slide across taskbar with friction while flat on her body!
      ragdoll.timer += dt;
      state.winX = clamp(state.winX + state.vx * dt, minX, maxX);
      state.vx *= Math.exp(-5.0 * dt);
      if (Math.abs(state.vx) > 2) pushWindowPos(false);

      // Snap body angle smoothly onto flat tummy, back, or side resting ON the taskbar!
      const tPitch = ragdoll.crashKind === 'front' ? 1.44 : ragdoll.crashKind === 'back' ? -1.42 : 0.14;
      const tRoll = ragdoll.crashKind === 'side_r' ? -1.46 : ragdoll.crashKind === 'side_l' ? 1.46 : 0.12;
      const tLift = (ragdoll.crashKind === 'front' || ragdoll.crashKind === 'back') ? 0.22 : 0.20;
      ragdoll.bodyPitchX = damp(ragdoll.bodyPitchX, tPitch, 10, dt);
      ragdoll.bodyRollZ = damp(ragdoll.bodyRollZ, tRoll, 10, dt);
      ragdoll.bodyYaw = dampAngle(ragdoll.bodyYaw, 0, 6, dt);
      ragdoll.rootY = damp(ragdoll.rootY, tLift, 11, dt);

      if (ragdoll.timer >= ragdoll.downDuration) {
        ragdoll.phase = 'get_up';
        ragdoll.timer = 0;
      }
    } else if (ragdoll.active && ragdoll.phase === 'get_up') {
      ragdoll.timer += dt;
      ragdoll.bodyPitchX = damp(ragdoll.bodyPitchX, 0, 6.5, dt);
      ragdoll.bodyRollZ = damp(ragdoll.bodyRollZ, 0, 6.5, dt);
      ragdoll.bodyYaw = dampAngle(ragdoll.bodyYaw, 0, 7, dt);
      ragdoll.rootY = damp(ragdoll.rootY, 0, 7, dt);
      if (ragdoll.timer >= 0.72) {
        const wasThrown = ragdoll.thrown;
        const wasAngry = wasThrown || state.fallMode === 'angry' || nowMs < state.angryUntil;
        ragdoll.active = false; ragdoll.phase = 'none'; ragdoll.thrown = false;
        state.fallMode = 'none'; state.vx = 0; state.vy = 0;
        if (wasThrown) {
          setMood('angry', 18000);
          showBubble(pick(THROW_AFTER_LINES), 'angry', '💢', 4600);
          spawnParticles(['💢', '❗'], 4);
          startAnim('angry_stomp', 3600, PRIO.USER, true);
        } else if (wasAngry) {
          setMood('angry', 14000);
          spawnParticles(['💢', '❗'], 3);
          startAnim('angry_fall', 3000, PRIO.USER, true);
        } else {
          setMood('pouty', 8000);
          showBubble('Ow… my tummy!', 'pouty', '💫', 2800);
          startAnim('pout', 1800, PRIO.USER, true);
        }
      }
    }
  }
  // --- Spatial State 3: Walk -> Climb Up Windowed Tab ---
  else if (state.climbTarget && !state.isDragging) {
    const ct = state.climbTarget;
    if (ct.phase === 'walk_to_x') {
      const dx = ct.targetX - state.winX, step = 122 * dt;
      if (Math.abs(dx) <= step + 1) {
        state.winX = ct.targetX; ct.phase = 'ascending';
        startAnim('climb_up', 0, PRIO.TRANS, true);
        pushWindowPos(true);
      } else {
        state.winX = clampWinX(state.winX + Math.sign(dx) * step);
        state.winY = damp(state.winY, floorWinYAt(state.winX + WIN_W / 2), 14, dt);
        state.facingYaw = Math.sign(dx) * Math.PI * 0.44;
        pushWindowPos(false);
      }
    } else if (ct.phase === 'ascending') {
      const dy = ct.targetY - state.winY, step = 165 * dt;
      // Face INTO the window/wall while climbing up (realistic hands-on-surface climb!)
      state.facingYaw = Math.PI * 0.94;
      if (Math.abs(dy) <= step + 1) {
        state.winY = ct.targetY;
        state.anchorHwnd = ct.hwnd; state.anchorWinX = ct.winX; state.anchorWinY = ct.winY;
        state.anchorMissed = 0; state.climbTarget = null; state.facingYaw = 0;
        state.posture = 'perch';
        pushWindowPos(true);
        startAnim('sit_edge', 0, PRIO.REST, true);
        if (state.queuedAction) {
          const fn = state.queuedAction;
          state.queuedAction = null;
          fn();
        } else {
          showBubble('Made it up~', 'neutral', '✨', 2200);
        }
      } else {
        state.winY += Math.sign(dy) * step;
        pushWindowPos(false);
      }
    }
  }
  // --- Spatial State 4: Ground Walk (handles edge-to-edge cross, user center stop, & icon push arrival!) ---
  else if (state.anim === 'walk' && state.targetX !== null && state.posture === 'floor' && !state.isDragging) {
    const dx = state.targetX - state.winX, step = 126 * dt;
    if (Math.abs(dx) <= step + 1) {
      state.winX = state.targetX; state.targetX = null; state.facingYaw = 0; pushWindowPos(true);
      if (state.pendingIconMoves && state.iconWalkTargetX !== null) {
        state.iconWalkTargetX = null;
        state.pushIconStartAt = nowMs;
        state.pushIconCommitted = false;
        startAnim('push_icon', 1100, PRIO.USER, true);
      } else {
        startAnim('idle', 0, PRIO.REST, true);
      }
    } else {
      state.winX = clampWinX(state.winX + Math.sign(dx) * step);
      state.winY = damp(state.winY, floorWinYAt(state.winX + WIN_W / 2), 14, dt);
      state.facingYaw = Math.sign(dx) * Math.PI * 0.44;
      pushWindowPos(false);
    }
  } else if (state.posture !== 'chair' && state.anim !== 'climb_up') {
    state.facingYaw = 0;
  }

  // Trigger real icon move right at the exact frame Chibi's hand punches forward (ONLY if still on desktop!)
  if (state.anim === 'push_icon' && state.pendingIconMoves && !state.pushIconCommitted && (nowMs - state.pushIconStartAt) >= 340) {
    state.pushIconCommitted = true;
    const moves = state.pendingIconMoves;
    state.pendingIconMoves = null;
    if (state.onDesktop) {
      spawnParticles(['✨', '🎲'], 3);
      void fetch(`${API_BASE}/api/companion/icons/commit`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ moves })
      }).catch(() => {});
    }
  }

  // --- Props spring animation (ALWAYS sync props every frame so chair/book/kb can NEVER desync!) ---
  syncPropsWanted();
  const updateProp = (mesh, cur, wanted, rate = 11) => {
    const next = damp(cur, wanted ? 1 : 0, rate, dt);
    if (next < 0.01 && !wanted) { mesh.visible = false; mesh.scale.setScalar(0.001); }
    else { mesh.visible = true; mesh.scale.setScalar(Math.max(0.001, next * (wanted ? 1 + Math.sin(clamp(next, 0, 1) * Math.PI) * 0.05 : 1))); }
    return next;
  };
  state.chairScale = updateProp(chair3D, state.chairScale, state.chairWanted, state.chairWanted ? 11 : 24);
  if (chair3D.userData.ledMat) {
    chair3D.userData.ledMat.color.setHex(state.movieMode ? 0xff9f5a : 0x4ad6ff);
    chair3D.userData.ledMat.emissive.setHex(state.movieMode ? 0xff6e7f : 0x35bfff);
  }
  const sp = state.posture === 'chair' && state.movieMode && state.chairScale > 0.65;
  popcorn3D.visible = sp; if (sp) popcorn3D.scale.setScalar(1);

  state.bookScale = updateProp(book3D, state.bookScale, state.bookWanted, 11);
  if (book3D.visible) {
    // Local to chibiRoot! Moves seamlessly with floor, chair, tab perch, and torso turn.
    book3D.position.set(0, 0.345 + Math.sin(tClock * 2.0) * 0.005, 0.255);
    book3D.rotation.set(0.50, Math.PI, 0);
    // Flip page strictly inside [-0.42 .. -(Math.PI - 0.42)] on the OPEN side (+Z toward Chibi)!
    const openMin = -0.44;
    const openMax = -(Math.PI - 0.44);
    const cyc = (tClock * 0.38) % 1;
    const flipTarget = cyc < 0.38
      ? THREE.MathUtils.lerp(openMin, openMax, Math.sin((cyc / 0.38) * (Math.PI / 2)))
      : openMax;
    book3D.userData.flipPivot.rotation.y = damp(book3D.userData.flipPivot.rotation.y, flipTarget, 10, dt);
  }
  state.kbScale = updateProp(keyboard3D, state.kbScale, state.kbWanted, 13);
  if (keyboard3D.visible) {
    keyboard3D.position.set(0, 0.28 + Math.sin(tClock * 3) * 0.003, 0.30);
    keyboard3D.rotation.set(0.28, 0, 0);
    const keys = keyboard3D.userData.keys;
    const isPressEnter = state.anim === 'press_enter';
    for (let i = 0; i < keys.length; i++) {
      const pressed = !isPressEnter && Math.sin(tClock * 17 + i * 1.7) > 0.82;
      keys[i].position.y = damp(keys[i].position.y, pressed ? 0.008 : 0.014, 24, dt);
      keys[i].material.emissiveIntensity = pressed ? 1.9 : 0.48;
    }
    const ek = keyboard3D.userData.enterKey;
    const em = keyboard3D.userData.enterMat;
    if (ek && em) {
      const el = performance.now() - state.pressEnterStartAt;
      const slam = isPressEnter && el >= 360 && el <= 760;
      ek.position.y = damp(ek.position.y, slam ? 0.005 : 0.019, 30, dt);
      em.emissiveIntensity = slam ? 3.2 : (isPressEnter ? 1.6 : 0.65);
      if (slam && !state.pressEnterSparked) {
        state.pressEnterSparked = true;
        spawnParticles(['✨', '⚡'], 3);
      }
    }
  }
  state.portalScale = updateProp(portal3D, state.portalScale, state.portalWanted, 12);
  if (portal3D.visible) {
    portal3D.position.set(0.30, 0.47 + Math.sin(tClock * 3.5) * 0.014, 0.14);
    portal3D.userData.outer.rotation.z = tClock * 2.4;
    portal3D.userData.inner.rotation.x = tClock * 1.8; portal3D.userData.inner.rotation.y = tClock * 2.2;
    portal3D.userData.cube.rotation.x = tClock * 1.5; portal3D.userData.cube.rotation.y = tClock * 2.1;
  }

  const onFloor = !state.isDragging && state.anim !== 'fall' && state.anim !== 'climb_up' && !(state.anim === 'climb_down' && state.hopDown?.phase === 'hop') && state.posture !== 'perch';
  shadowDisc.material.opacity = damp(shadowDisc.material.opacity, onFloor ? (state.posture === 'chair' ? 0.95 : 0.72) : 0, 9, dt);

  // --- Full 20-Bone Poses (Explicitly Posture-Aware — Zero Seated/Walking Interference!) ---
  const breath = Math.sin(tClock * (state.mood === 'sleepy' ? 1.4 : 2.3));
  state.dragVelX = damp(state.dragVelX, 0, 8, dt);

  let rootX = 0, rootY = 0, rootZ = 0, rootYaw = MODEL_YAW_OFFSET + state.facingYaw, rootTiltZ = 0, rootTiltX = 0;
  let hipsX = 0, hipsY = 0, hipsZ = 0;
  let spineX = 0, spineY = 0, spineZ = 0;
  let chestX = 0, chestY = 0, chestZ = 0;
  let neckX = 0, neckY = 0, neckZ = 0;
  let headX = 0, headY = 0, headZ = 0;
  let laX = 0, laY = 0, laZ = -0.14, lfaX = -0.20, lfaY = 0, lfaZ = 0, lhX = 0, lhY = 0, lhZ = 0;
  let raX = 0, raY = 0, raZ = 0.14, rfaX = -0.20, rfaY = 0, rfaZ = 0, rhX = 0, rhY = 0, rhZ = 0;
  let lulX = 0, lulY = 0, lulZ = 0, lllX = 0, lllY = 0, lllZ = 0, lfX = 0, lfY = 0, lfZ = 0;
  let rulX = 0, rulY = 0, rulZ = 0, rllX = 0, rllY = 0, rllZ = 0, rfX = 0, rfY = 0, rfZ = 0;
  let lpX = breath * 0.03, lpZ = -0.04 + Math.sin(tClock * 1.5) * 0.025;
  let rpX = breath * 0.03, rpZ = 0.04 - Math.sin(tClock * 1.5) * 0.025;

  // Apply exact base leg/hip posture FIRST so secondary actions (read_book, typing, wave) stay locked cleanly!
  const applyPostureBase = () => {
    if (state.posture === 'chair') {
      // Exact chair-frame alignment (chair3D at z=-0.065, yaw=0.32; seat top y=0.322, front edge local z=+0.177)
      // At d=0.125, hips rest squarely on cushion (+0.053 clearance) and knees reach local z=+0.215 (+0.038 in front of rim!).
      const chairYaw = 0.32;
      const d = 0.125;
      rootYaw = MODEL_YAW_OFFSET + chairYaw;
      rootX = Math.sin(chairYaw) * d;
      rootZ = -0.065 + Math.cos(chairYaw) * d;
      rootY = 0.195;
      hipsX = -0.08;
      lulX = -1.52; rulX = -1.52;
      lulZ = -0.08; rulZ = 0.08;
      lllX = 1.38 + Math.sin(tClock * 2.1) * 0.07; rllX = 1.38 - Math.sin(tClock * 2.1) * 0.07;
      lfX = 0.10 + Math.sin(tClock * 2.1) * 0.09; rfX = 0.10 - Math.sin(tClock * 2.1) * 0.09;
    } else if (state.posture === 'taskbar_sit') {
      // Cute legs-out sit directly ON TOP of the taskbar line (clearance kept at all scales 0.48x..1.00x!)
      rootYaw = MODEL_YAW_OFFSET + 0.26; rootY = -0.068; rootZ = 0.04;
      hipsX = -0.10;
      lulX = -1.46; rulX = -1.46;
      lulZ = -0.16; rulZ = 0.16;
      lllX = 0.16 + Math.sin(tClock * 2.5) * 0.07; rllX = 0.16 - Math.sin(tClock * 2.5) * 0.07;
      lfX = 0.12 + Math.sin(tClock * 2.5) * 0.10; rfX = 0.12 - Math.sin(tClock * 2.5) * 0.10;
    } else if (state.posture === 'perch') {
      rootYaw = MODEL_YAW_OFFSET; rootY = -0.055; rootZ = 0.045;
      lulX = -1.38; rulX = -1.38;
      lllX = 1.38 + Math.sin(tClock * 3.0) * 0.14; rllX = 1.38 - Math.sin(tClock * 3.0) * 0.14;
    }
  };

  let allowCursorTrack = false;

  // Hard invariant: posture and anim MUST match every single frame — impossible to stand inside the 3D chair!
  if ((state.posture === 'chair' || state.posture === 'taskbar_sit') &&
      ['walk', 'climb_up', 'climb_down', 'fall', 'drag', 'dance', 'dance_music', 'spin', 'play_around'].includes(state.anim)) {
    state.posture = 'floor';
  }
  if (state.anim === 'sit_chair' && state.posture !== 'chair') state.anim = restingAnimForPosture();
  if (state.anim === 'sit_taskbar' && state.posture !== 'taskbar_sit') state.anim = restingAnimForPosture();
  if (state.anim === 'sit_edge' && state.posture !== 'perch') state.anim = restingAnimForPosture();
  syncPropsWanted();
  switch (state.anim) {
    case 'walk': {
      const spd = (state.mood === 'bored' || state.mood === 'sleepy') ? 6.5 : 9.4;
      const s = Math.sin(tClock * spd);
      const sLag = Math.sin(tClock * spd - 0.42);
      const c = Math.cos(tClock * spd);
      rootY = Math.pow(Math.abs(s), 1.35) * 0.032;
      rootX = c * 0.012;
      hipsZ = s * 0.048; hipsY = s * 0.11; hipsX = 0.04;
      spineX = 0.06; spineY = -sLag * 0.12; spineZ = -sLag * 0.035;
      chestY = -sLag * 0.09; chestZ = -sLag * 0.02;
      headX = state.mood === 'bored' ? 0.14 : -0.04 + Math.abs(sLag) * 0.03;
      headZ = -sLag * 0.035;
      lulX = -s * 0.44; rulX = s * 0.44;
      lulZ = -0.03 - Math.max(0, c) * 0.025; rulZ = 0.03 + Math.max(0, -c) * 0.025;
      lllX = Math.max(0, s * 0.58); rllX = Math.max(0, -s * 0.58);
      lfX = -lulX * 0.35; rfX = -rulX * 0.35;
      laX = sLag * 0.54; raX = -sLag * 0.54; laZ = -0.16; raZ = 0.16;
      lfaX = -0.34 - Math.max(0, -sLag * 0.36); rfaX = -0.34 - Math.max(0, sLag * 0.36);
      lpX = 0.16 + Math.abs(sLag) * 0.08; rpX = 0.16 + Math.abs(sLag) * 0.08;
      break;
    }
    case 'climb_up': {
      // Natural contralateral wall-climb / crawl:
      // Left arm reaches HIGH while right knee drives UP (and vice versa), with elbow flare,
      // hip/torso counter-twist, forearm pull lag, and eager upward gaze!
      const ph = tClock * 7.6;
      const s = Math.sin(ph);
      const c = Math.cos(ph);
      const sLag = Math.sin(ph - 0.55);
      const lReach = Math.max(0, s);
      const rReach = Math.max(0, -s);
      rootX = c * 0.028;
      rootY = Math.pow(Math.abs(s), 1.4) * 0.042;
      rootYaw = MODEL_YAW_OFFSET + Math.PI * 0.94;
      rootTiltZ = -s * 0.085;
      hipsZ = s * 0.14; hipsY = s * 0.18; hipsX = 0.06;
      spineX = 0.14; spineZ = -sLag * 0.12; spineY = -sLag * 0.18;
      chestX = 0.05; chestY = -sLag * 0.12;
      neckX = -0.10; headX = -0.26 + Math.abs(c) * 0.06; headY = sLag * 0.18; headZ = -s * 0.09;
      // Wide bent rock-climbing arms: reaching arm extends up-out, pulling arm bends tight by ribs!
      laX = -1.65 - lReach * 0.42 + rReach * 0.78;
      raX = -1.65 - rReach * 0.42 + lReach * 0.78;
      laZ = -0.44 - lReach * 0.22;
      raZ = 0.44 + rReach * 0.22;
      lfaX = -0.48 - rReach * 0.78 + Math.max(0, c) * 0.18;
      rfaX = -0.48 - lReach * 0.78 + Math.max(0, -c) * 0.18;
      lfaZ = 0.34; rfaZ = -0.34;
      lhX = 0.38 - lReach * 0.25; rhX = 0.38 - rReach * 0.25;
      // Opposite knee drive! Left arm high <-> right knee tucked high!
      lulX = -0.28 - rReach * 0.88;
      rulX = -0.28 - lReach * 0.88;
      lulZ = -0.18; rulZ = 0.18;
      lllX = 0.42 + rReach * 0.96;
      rllX = 0.42 + lReach * 0.96;
      lfX = -0.16 - rReach * 0.25; rfX = -0.16 - lReach * 0.25;
      lpX = 0.26 + Math.abs(sLag) * 0.12; rpX = 0.26 + Math.abs(sLag) * 0.12;
      lpZ = -0.14 - c * 0.10; rpZ = 0.14 - c * 0.10;
      break;
    }
    case 'climb_down': {
      const ph = state.hopDown?.phase || 'prep';
      if (ph === 'prep') {
        rootY = -0.09; rootZ = 0.05; spineX = 0.24; headX = 0.44;
        lulX = -1.48; rulX = -1.48; lllX = 1.25; rllX = 1.25;
        laX = -0.35; raX = -0.35; laZ = -0.45; raZ = 0.45;
      } else if (ph === 'hop') {
        const fl = Math.sin(tClock * 15);
        rootTiltZ = Math.sin(tClock * 8) * 0.08; spineX = 0.12; headX = 0.26;
        laZ = -1.05 - fl * 0.12; raZ = 1.05 + fl * 0.12; laX = -0.38; raX = -0.38;
        lfaX = -0.35; rfaX = -0.35;
        lulX = -0.45 + fl * 0.20; rulX = -0.45 - fl * 0.20; lllX = 0.65; rllX = 0.65;
        lpX = 0.48; rpX = 0.48; lpZ = -0.22; rpZ = 0.22;
      } else {
        // Soft landing squash crouch -> spring back up!
        const p = clamp((state.hopDown?.timer || 0) / 0.36, 0, 1);
        const sq = Math.sin(p * Math.PI);
        rootY = -sq * 0.11; spineX = sq * 0.28; headX = -sq * 0.14;
        lulX = -sq * 0.85; rulX = -sq * 0.85; lllX = sq * 1.15; rllX = sq * 1.15;
        laX = -sq * 0.55; raX = -sq * 0.55; laZ = -0.28 - sq * 0.22; raZ = 0.28 + sq * 0.22;
      }
      break;
    }
    case 'sit_chair': {
      applyPostureBase();
      const vidEnergy = state.mediaKind === 'video' ? clamp(Number(state.mediaAudio?.energy) || 0, 0, 1) : 0;
      const vidSpike = state.mediaKind === 'video' && nowMs < state.videoSpikeUntil;
      if (vidSpike) {
        // Excited forward lean on dramatic video moments!
        spineX = 0.12; chestX = 0.08; headX = -0.06; headY = Math.sin(tClock * 3.5) * 0.08;
        laX = -0.72; raX = -0.72; laZ = -0.40; raZ = 0.40; lfaX = -0.85; rfaX = -0.85;
        lllX = 1.24 + Math.sin(tClock * 9) * 0.14; rllX = 1.24 - Math.sin(tClock * 9) * 0.14;
      } else {
        spineX = (state.mediaKind === 'video' && vidEnergy < 0.14 ? -0.12 : -0.05) + breath * 0.016;
        spineZ = Math.sin(tClock * 0.7) * 0.028;
        chestY = Math.sin(tClock * 0.55) * 0.06;
        headX = state.mood === 'sleepy' ? 0.22 : (vidEnergy > 0.25 ? 0.06 + Math.sin(tClock * 4.2) * 0.04 : 0.03);
        headY = Math.sin(tClock * 0.8) * 0.11;
        headZ = Math.sin(tClock * 0.5) * 0.045;
        laX = -0.45; raX = -0.45; laZ = -0.34; raZ = 0.34;
        lfaX = -0.72; rfaX = -0.72;
        lhX = Math.sin(tClock * 1.4) * 0.08; rhX = -Math.sin(tClock * 1.4) * 0.08;
        lfX = Math.sin(tClock * 2.1) * 0.14; rfX = -Math.sin(tClock * 2.1) * 0.14;
      }
      allowCursorTrack = true;
      break;
    }
    case 'sit_taskbar': {
      applyPostureBase();
      spineX = 0.12 + breath * 0.018;
      spineZ = Math.sin(tClock * 0.8) * 0.024;
      headY = -0.16 + Math.sin(tClock * 0.78) * 0.12;
      headZ = Math.sin(tClock * 0.55) * 0.055;
      headX = state.mood === 'sleepy' ? 0.18 : 0.02;
      // Cute relaxed hands resting slightly behind/beside her hips on the taskbar!
      laX = 0.20; raX = 0.20; laZ = -0.34; raZ = 0.34;
      lfaX = -0.18; rfaX = -0.18; lhX = 0.24; rhX = 0.24;
      allowCursorTrack = true;
      break;
    }
    case 'sit_edge': {
      applyPostureBase();
      spineX = 0.04 + breath * 0.016;
      headY = Math.sin(tClock * 0.85) * 0.12;
      headX = state.mood === 'bored' ? 0.14 : 0.03;
      laX = -0.22; raX = -0.22; laZ = -0.36; raZ = 0.36;
      lfaX = -0.35; rfaX = -0.35;
      allowCursorTrack = true;
      break;
    }
    case 'read_book': {
      applyPostureBase();
      spineX = 0.06 + breath * 0.012; neckX = 0.12;
      headX = 0.20 + Math.sin(tClock * 1.4) * 0.03; headY = Math.sin(tClock * 0.9) * 0.06;
      // Arms hug the outer sides of the open hardcover cleanly with ZERO clipping!
      laX = -0.82; raX = -0.82; laZ = -0.28; raZ = 0.28;
      lfaX = -0.86; rfaX = -0.86; lfaZ = 0.30; rfaZ = -0.30;
      lhZ = 0.14; rhZ = -0.14;
      break;
    }
    case 'press_enter': {
      applyPostureBase();
      const el = performance.now() - state.pressEnterStartAt;
      // Viewer's right hand (+X, directly above the glowing green Enter keycap at +0.165!)
      if (el < 320) {
        spineX = -0.06; headX = 0.18; headY = -0.16;
        laX = -1.72; laZ = -0.34; lfaX = -0.62; lfaZ = 0.12; lhX = 0.25;
        raX = -0.42; raZ = 0.24; rfaX = -0.45;
      } else if (el < 760) {
        spineX = 0.20; headX = 0.26; headY = -0.18;
        if (state.posture === 'floor') rootY = -0.035;
        laX = -0.92; laZ = -0.26; lfaX = -0.58; lfaZ = 0.06; lhX = 0.35;
        raX = -0.45; raZ = 0.28; rfaX = -0.48;
      } else {
        spineX = 0.02; headX = 0.04;
        if (state.posture === 'floor') rootY = 0.05;
        laX = -1.25; laZ = -0.32; lfaX = -0.55;
        raZ = 0.22; rfaX = -0.32;
      }
      break;
    }
    case 'push_icon': {
      applyPostureBase();
      const pe = performance.now() - state.pushIconStartAt;
      if (pe < 280) {
        // Wind-up lean back
        rootYaw = MODEL_YAW_OFFSET + 0.35; spineX = -0.06;
        raX = -0.45; raZ = 0.52; rfaX = -0.82;
      } else if (pe < 680) {
        // Forward playful push/swat right into the desktop icon!
        rootYaw = MODEL_YAW_OFFSET + 0.52; spineX = 0.20;
        raX = -1.18; raZ = 0.35; rfaX = -0.20; rhX = -0.3;
        laZ = -0.36; lfaX = -0.45;
      } else {
        // Cheeky recoil
        rootYaw = MODEL_YAW_OFFSET + 0.18;
        raX = -0.65; raZ = 0.42; rfaX = -0.55;
      }
      break;
    }
    case 'bow': {
      applyPostureBase();
      const b = Math.sin(clamp(((state.animUntil - performance.now()) / 1900), 0, 1) * Math.PI);
      spineX = b * 0.42; chestX = b * 0.18; headX = b * 0.24;
      laZ = -0.10; raZ = 0.10; lfaX = -0.15; rfaX = -0.15;
      break;
    }
    case 'stretch': {
      applyPostureBase();
      const st = Math.sin(tClock * 3.0) * 0.5 + 0.5;
      spineX = -0.14 * st; headX = -0.18 * st;
      laZ = -1.45; raZ = 1.45; laX = -0.45; raX = -0.45;
      lfaX = -0.15; rfaX = -0.15;
      break;
    }
    case 'nod': {
      applyPostureBase();
      headX = Math.sin(tClock * 13) * 0.22;
      break;
    }
    case 'shake_head': {
      applyPostureBase();
      headY = Math.sin(tClock * 13) * 0.28;
      break;
    }
    case 'dance':
    case 'dance_music': {
      // Human-like dance engine:
      // - Hierarchical kinematic phase lag (hips -> spine -> chest -> neck/head, shoulders -> elbows -> wrists)
      // - Weighted downbeat pocket drop (no stiff linear abs(sin) piston!)
      // - Grounded rootX lateral weight transfer over the planted foot
      // - Asymmetric L/R arm timing + organic bar drift (never looks mirrored/robotic!)
      // - Smooth cross-fade blending across 8-beat phrases (zero snapping!)
      const isMusic = state.anim === 'dance_music';
      const aud = isMusic ? (state.mediaAudio || {}) : { bass: 0.55, mid: 0.48, treble: 0.42 };
      const bass = clamp(Number(aud.bass) || 0.38, 0.14, 1.0);
      const mid = clamp(Number(aud.mid) || 0.34, 0.12, 1.0);
      const treb = clamp(Number(aud.treble) || 0.28, 0.10, 1.0);
      const pulse = isMusic ? (state.beatPulse || 0) : 0;
      const p = isMusic ? state.beatPhase : (tClock * 7.2);
      const style = isMusic ? (state.danceStyle || 'pop_groove') : 'pop_groove';

      const sm = (u) => { const c = clamp(u, 0, 1); return c * c * (3 - 2 * c); };
      const pocket = (ph) => Math.pow(0.5 + 0.5 * Math.sin(ph - 0.18), 1.85);

      // Phase-delayed kinematic chain so motion ripples organically through the body!
      const pH = p;             // hips & pelvis lead the beat
      const pS = p - 0.36;      // spine follows
      const pC = p - 0.68;      // chest rolls after spine
      const pN = p - 0.96;      // head nods/tilts last (classic dancer pocket lag!)
      const pA = p - 0.52;      // shoulders follow chest turn
      const pF = p - 1.02;      // elbows/forearms whip slightly behind upper arms
      const pW = p - 1.48;      // wrists drag & flick on the off-beat

      const bH = Math.sin(pH), bcH = Math.cos(pH), halfH = Math.sin(pH * 0.5), halfCH = Math.cos(pH * 0.5);
      const bS = Math.sin(pS), halfS = Math.sin(pS * 0.5), halfCS = Math.cos(pS * 0.5);
      const bC = Math.sin(pC), halfC = Math.sin(pC * 0.5);
      const bN = Math.sin(pN), halfN = Math.sin(pN * 0.5);
      const bA = Math.sin(pA), halfA = Math.sin(pA * 0.5), bcA = Math.cos(pA * 0.5);
      const bF = Math.sin(pF), halfF = Math.sin(pF * 0.5), bcF = Math.cos(pF * 0.5);
      const bW = Math.sin(pW), halfW = Math.sin(pW * 0.5), bcW = Math.cos(pW * 0.5);
      const dbl = Math.sin(pF * 2), dblW = Math.sin(pW * 2);

      // Slow organic bar-to-bar variation so phrases feel improvised, never looped
      const drift1 = Math.sin(p * 0.125 + 0.6);
      const drift2 = Math.sin(p * 0.1875 - 1.1);
      const dropH = pocket(pH);
      const dropS = pocket(pS);
      const dropN = pocket(pN);

      const beatFloat = p / (Math.PI * 2);
      const phIdx = Math.floor(beatFloat / 8) % 4;
      const phNext = (phIdx + 1) % 4;
      const phLocal = beatFloat % 8;
      const fade = phLocal > 6.6 ? sm((phLocal - 6.6) / 1.4) : 0;

      const evalDancePose = (ph) => {
        const P = {
          rootX: 0, rootY: 0, rootYaw: MODEL_YAW_OFFSET, rootTiltZ: 0, rootTiltX: 0,
          hipsX: 0, hipsY: 0, hipsZ: 0,
          spineX: 0, spineY: 0, spineZ: 0,
          chestX: 0, chestY: 0, chestZ: 0,
          neckX: 0, neckY: 0, neckZ: 0,
          headX: 0, headY: 0, headZ: 0,
          laX: -0.18, laY: 0, laZ: -0.22, lfaX: -0.35, lfaY: 0, lfaZ: 0, lhX: 0, lhY: 0, lhZ: 0,
          raX: -0.18, raY: 0, raZ: 0.22, rfaX: -0.35, rfaY: 0, rfaZ: 0, rhX: 0, rhY: 0, rhZ: 0,
          lulX: 0, lulY: 0, lulZ: -0.05, lllX: 0.12, lllY: 0, lllZ: 0, lfX: -0.06, lfY: 0, lfZ: 0,
          rulX: 0, rulY: 0, rulZ: 0.05, rllX: 0.12, rllY: 0, rllZ: 0, rfX: -0.06, rfY: 0, rfZ: 0
        };

        if (style === 'bounce_hiphop') {
          // Real hip-hop pocket: heavy downbeat drop, grounded lateral shift, staggered chest wave, loose asymmetric swagger
          const dip = dropH * (0.06 + bass * 0.045) + pulse * 0.018;
          const wt = halfH;
          P.rootX = wt * 0.058 + drift1 * 0.01;
          P.rootY = -dip * 0.55 + Math.abs(halfCH) * 0.018;
          P.rootYaw = MODEL_YAW_OFFSET + wt * 0.22 + drift1 * 0.14;
          P.rootTiltZ = -wt * 0.045;
          P.hipsX = 0.09 + dip * 0.9;
          P.hipsY = bcH * 0.19 + wt * 0.09;
          P.hipsZ = wt * (0.14 + bass * 0.04);
          P.spineX = 0.10 + dropS * 0.08 - bS * 0.03;
          P.spineY = -halfS * 0.20;
          P.spineZ = -halfS * 0.09;
          P.chestX = 0.04 + bC * 0.05;
          P.chestY = -bcH * 0.14 + halfC * 0.10;
          P.chestZ = -halfC * 0.07;
          P.neckX = -0.08;
          P.headX = dropN * 0.20 + pulse * 0.05;
          P.headY = halfN * 0.16 + drift2 * 0.10;
          P.headZ = -halfN * 0.13 + drift1 * 0.05;
          // Staggered grounded stance: planted leg bends under weight, free knee loosens/taps!
          const lWt = Math.max(0, -wt), rWt = Math.max(0, wt);
          P.lulX = -0.24 - dip * 1.9 - lWt * 0.10;
          P.rulX = -0.18 - dip * 1.6 - rWt * 0.18;
          P.lulZ = -0.09 - wt * 0.09; P.rulZ = 0.11 - wt * 0.09;
          P.lllX = 0.36 + dip * 2.3 + rWt * 0.16;
          P.rllX = 0.36 + dip * 2.1 + lWt * 0.22;
          P.lfX = -P.lulX * 0.55; P.rfX = -P.rulX * 0.55;
          P.lfZ = -P.lulZ * 0.85; P.rfZ = -P.rulZ * 0.85;
          if (ph % 2 === 0) {
            // Loose two-step pocket arms: right leads forward, left accents slightly wider & delayed
            P.raX = -0.78 + bA * 0.26 + drift1 * 0.10;
            P.raZ = 0.36 + Math.max(0, halfA) * 0.24;
            P.rfaX = -0.92 + bF * 0.28; P.rfaZ = -0.48 - halfF * 0.16; P.rfaY = -bF * 0.28;
            P.laX = -0.62 - bF * 0.22 + drift2 * 0.12;
            P.laZ = -0.32 - Math.max(0, -halfF) * 0.20;
            P.lfaX = -0.82 - bW * 0.26; P.lfaZ = 0.42 + halfW * 0.18; P.lfaY = bW * 0.28;
          } else {
            // Cross-body groove wave with natural one-arm hang
            P.laX = -1.02 + halfA * 0.42; P.laZ = -0.42 + bA * 0.18;
            P.lfaX = -0.78 - bF * 0.18; P.lfaZ = 0.38 + halfF * 0.38;
            P.raX = -0.42 - halfF * 0.32; P.raZ = 0.48 + bcF * 0.14;
            P.rfaX = -0.68 + bW * 0.24; P.rfaZ = -0.32 + halfW * 0.24;
          }
          P.lhX = bW * 0.28; P.rhX = -bcW * 0.28;
          P.lhY = treb * 0.38 * halfW; P.rhY = -treb * 0.38 * bcW;
        } else if (style === 'lofi_sway') {
          // Dreamy figure-8 body wave, effortless shoulder float, soft trailing wrists
          const s = Math.sin(pH * 0.5);
          const sSlow = Math.sin(pH * 0.25);
          P.rootX = s * 0.052;
          P.rootY = -pocket(pH * 0.5) * 0.022 + Math.sin(pH * 0.25) * 0.008;
          P.rootYaw = MODEL_YAW_OFFSET + sSlow * 0.24 + drift1 * 0.08;
          P.hipsZ = s * 0.11; P.hipsY = Math.cos(pH * 0.25) * 0.12; P.hipsX = 0.02;
          P.spineZ = -halfS * 0.095; P.spineY = -P.hipsY * 0.65; P.spineX = 0.03 + bS * 0.025;
          P.chestZ = -halfC * 0.08; P.chestY = Math.sin(pC * 0.25) * 0.11;
          P.neckZ = halfN * 0.07; P.headZ = halfN * 0.15 + drift2 * 0.05;
          P.headY = Math.sin(pN * 0.25) * 0.20; P.headX = 0.05 + bN * 0.045;
          P.lulX = -0.10 - Math.max(0, s) * 0.11; P.rulX = -0.10 - Math.max(0, -s) * 0.11;
          P.lulZ = -0.05 - s * 0.06; P.rulZ = 0.05 - s * 0.06;
          P.lllX = 0.16 + Math.max(0, s) * 0.14; P.rllX = 0.16 + Math.max(0, -s) * 0.14;
          P.lfX = -0.06; P.rfX = -0.06; P.lfZ = -P.lulZ; P.rfZ = -P.rulZ;
          if (ph < 2) {
            // Soft floating sweep — right hand drifts higher than left
            P.raZ = 0.56 + Math.max(0, halfA) * 0.36; P.raX = -0.34 + bA * 0.16;
            P.rfaX = -0.62 + bF * 0.18; P.rfaZ = -0.18 + halfF * 0.22;
            P.laZ = -0.34 - Math.max(0, -halfF) * 0.26; P.laX = -0.22 - bF * 0.14;
            P.lfaX = -0.52 - bW * 0.16; P.lfaZ = 0.24 - halfW * 0.18;
          } else {
            // Gentle cheek-near-hand sway
            P.raZ = 0.78 + bcA * 0.22; P.raX = -0.64 + bA * 0.16; P.rfaX = -0.84 + bF * 0.18; P.rfaZ = 0.24;
            P.laZ = -0.28 + drift1 * 0.08; P.laX = -0.28 + bF * 0.12; P.lfaX = -0.66;
          }
          P.lhZ = halfW * 0.26; P.rhZ = bcW * 0.28; P.lhX = bW * 0.18; P.rhX = -bW * 0.18;
        } else if (style === 'edm_hype') {
          // Explosive spring-cushioned festival bounce, staggered fist pumps, dynamic rib bounce
          const hop = Math.pow(Math.max(0, Math.sin(pH)), 1.35) * (0.075 + bass * 0.065) + pulse * 0.025;
          const crouch = Math.pow(Math.max(0, -Math.sin(pH)), 1.6) * 0.045;
          P.rootX = halfH * 0.052;
          P.rootY = hop - crouch;
          P.rootYaw = MODEL_YAW_OFFSET + halfH * 0.30;
          P.hipsZ = halfCH * 0.11; P.hipsY = -halfH * 0.20;
          P.spineX = crouch * 1.4 - hop * 0.35; P.spineY = halfS * 0.22; P.spineZ = -halfS * 0.08;
          P.chestY = halfC * 0.18; P.chestX = 0.04;
          P.headX = 0.02 + Math.max(0, Math.sin(pN * 2)) * 0.12; P.headZ = -halfN * 0.11;
          P.headY = halfN * 0.12;
          P.lulX = -0.20 - crouch * 2.2 + Math.max(0, bH) * 0.26;
          P.rulX = -0.20 - crouch * 2.2 + Math.max(0, -bH) * 0.26;
          P.lulZ = -0.12; P.rulZ = 0.12;
          P.lllX = 0.34 + crouch * 3.0 + hop * 1.1; P.rllX = 0.34 + crouch * 3.0 + hop * 1.1;
          P.lfX = -0.14; P.rfX = -0.14;
          if (ph === 0 || ph === 2) {
            // Asymmetric high fist pump: one arm blasts up while off-arm rides mid-chest!
            const side = (ph === 0) ? 1 : -1;
            if (side > 0) {
              P.raZ = 1.72 + bA * 0.32; P.raX = -0.44 - bA * 0.24; P.rfaX = -0.34 - Math.max(0, -bF) * 0.44;
              P.laZ = -0.58 + halfF * 0.26; P.laX = -0.52 + bF * 0.28; P.lfaX = -0.82; P.lfaZ = 0.35;
            } else {
              P.laZ = -1.72 - bA * 0.32; P.laX = -0.44 - bA * 0.24; P.lfaX = -0.34 - Math.max(0, -bF) * 0.44;
              P.raZ = 0.58 - halfF * 0.26; P.raX = -0.52 + bF * 0.28; P.rfaX = -0.82; P.rfaZ = -0.35;
            }
          } else {
            // Big staggered hands-up festival wave
            P.laZ = -1.52 - Math.abs(bA) * 0.36; P.raZ = 1.52 + Math.abs(bF) * 0.36;
            P.laX = -0.38 + bcA * 0.30; P.raX = -0.38 - bcF * 0.30;
            P.lfaX = -0.30 + dbl * 0.16; P.rfaX = -0.30 - dblW * 0.16;
          }
          P.lhZ = -0.22 * bcW; P.rhZ = 0.22 * bW;
        } else if (style === 'rock_headbang') {
          // Grounded power stance, natural delayed neck whip (head stays visible!), loose air-guitar strum
          P.rootX = halfH * 0.036;
          P.rootY = -dropH * 0.032 + pulse * 0.012;
          P.rootYaw = MODEL_YAW_OFFSET - 0.22 + halfH * 0.18;
          P.hipsX = 0.07; P.hipsZ = halfH * 0.07;
          P.spineX = 0.09 + dropS * 0.08; P.spineY = 0.09 - halfS * 0.14;
          P.chestX = 0.05 + dropS * 0.06; P.chestY = 0.12 - halfC * 0.08;
          P.neckX = 0.05; P.headX = 0.06 + bN * (0.19 + mid * 0.10); P.headZ = halfN * 0.13; P.headY = 0.08;
          P.lulX = -0.22; P.rulX = -0.14; P.lulZ = -0.22; P.rulZ = 0.22;
          P.lllX = 0.32; P.rllX = 0.24; P.lfZ = 0.20; P.rfZ = -0.20; P.lfX = -0.10; P.rfX = -0.10;
          if (ph % 2 === 0) {
            P.laX = -0.92 + drift1 * 0.08; P.laZ = -0.56; P.lfaX = -0.78 + bF * 0.10; P.lfaZ = 0.36; P.lhX = 0.22;
            P.raX = -0.66 + dbl * 0.22; P.raZ = 0.44; P.rfaX = -0.84 + dblW * 0.38; P.rfaZ = -0.40; P.rhX = dblW * 0.42;
          } else {
            P.laZ = -1.72 + bA * 0.22; P.laX = -0.42; P.lfaX = -0.32 - Math.max(0, -bF) * 0.25;
            P.raX = -0.72 + halfF * 0.14; P.raZ = 0.38; P.rfaX = -0.92 + dblW * 0.24; P.rfaZ = -0.34;
          }
        } else if (style === 'disco_twirl') {
          // Real Saturday-Night hip tilt + grounded step-point + graceful spin with trailing arms
          if (ph === 3) {
            P.rootYaw = MODEL_YAW_OFFSET + ((p * 0.5) % (Math.PI * 2));
            P.rootY = Math.pow(Math.abs(bH), 1.4) * 0.055;
            P.laZ = -1.28; P.raZ = 1.18; P.laX = -0.32; P.raX = -0.42; P.lfaX = -0.32; P.rfaX = -0.44;
            P.headZ = 0.08; P.lulZ = -0.07; P.rulZ = 0.07; P.lllX = 0.18; P.rllX = 0.18;
          } else {
            const side = sm((halfH + 0.35) / 0.7); // smooth L <-> R transition instead of hard snap!
            P.rootX = halfH * 0.062;
            P.rootY = -dropH * 0.028 + Math.abs(halfCH) * 0.036 + pulse * 0.015;
            P.rootYaw = MODEL_YAW_OFFSET + halfH * 0.26;
            P.hipsZ = -halfH * 0.17; P.hipsY = halfH * 0.20;
            P.spineZ = halfS * 0.13; P.spineY = -halfS * 0.18; P.chestY = -halfC * 0.14;
            P.headZ = halfN * 0.14; P.headY = -halfN * 0.18; P.headX = dropN * 0.10;
            P.lulZ = -0.08 - Math.max(0, halfH) * 0.11; P.rulZ = 0.08 + Math.max(0, -halfH) * 0.11;
            P.lulX = -Math.max(0, -bH) * 0.20 - 0.06; P.rulX = -Math.max(0, bH) * 0.20 - 0.06;
            P.lllX = Math.max(0, -bH) * 0.34 + 0.12; P.rllX = Math.max(0, bH) * 0.34 + 0.12;
            P.lfX = -P.lulX * 0.5; P.rfX = -P.rulX * 0.5; P.lfZ = -P.lulZ; P.rfZ = -P.rulZ;
            // Smooth cross-diagonal arm sweep soaring up and across hip!
            P.raZ = THREE.MathUtils.lerp(0.32, 1.98 + bA * 0.14, side);
            P.raX = THREE.MathUtils.lerp(-0.40, -0.34, side);
            P.rfaX = THREE.MathUtils.lerp(-0.88, -0.16, side);
            P.rfaZ = THREE.MathUtils.lerp(-0.42, 0.06, side);
            P.laZ = THREE.MathUtils.lerp(-1.98 - bA * 0.14, -0.32, side);
            P.laX = THREE.MathUtils.lerp(-0.34, -0.40, side);
            P.lfaX = THREE.MathUtils.lerp(-0.16, -0.88, side);
            P.lfaZ = THREE.MathUtils.lerp(-0.06, 0.42, side);
            P.lhZ = -bW * 0.20; P.rhZ = bW * 0.20;
          }
        } else if (style === 'desi_bhangra') {
          // Joyful grounded bounce, authentic shoulder pump (chakde!), wrist light-bulb twists, organic knee lifts
          const lLift = Math.pow(Math.max(0, bH), 1.45);
          const rLift = Math.pow(Math.max(0, -bH), 1.45);
          P.rootX = halfH * 0.056;
          P.rootY = Math.pow(Math.abs(bH), 1.35) * (0.048 + bass * 0.042) + pulse * 0.02;
          P.rootYaw = MODEL_YAW_OFFSET + halfH * 0.24;
          P.hipsZ = halfH * 0.13; P.hipsY = bH * 0.14;
          P.spineZ = -halfS * 0.09 + bcA * 0.05; P.spineY = -halfS * 0.18;
          P.chestZ = Math.sin(pC * 2) * 0.075; P.chestX = -0.04;
          P.headZ = halfN * 0.14; P.headY = -halfN * 0.15; P.headX = -0.04 + bN * 0.07;
          P.lulX = -lLift * 0.56 - 0.10; P.rulX = -rLift * 0.56 - 0.10;
          P.lllX = lLift * 0.72 + 0.18; P.rllX = rLift * 0.72 + 0.18;
          P.lulZ = -0.10; P.rulZ = 0.10; P.lfX = -0.18; P.rfX = -0.18;
          if (ph % 2 === 0) {
            P.laZ = -1.74 - mid * 0.14 + drift1 * 0.10; P.raZ = 1.84 + mid * 0.14 + drift2 * 0.10;
            P.laX = -0.34 + bA * 0.18; P.raX = -0.38 - bF * 0.18;
            P.lfaX = -0.44; P.rfaX = -0.40;
            P.lfaZ = 0.34 + dbl * 0.16; P.rfaZ = -0.34 - dblW * 0.16;
            P.lfaY = dbl * 0.58; P.rfaY = -dblW * 0.58;
            P.lhY = dblW * 0.82; P.rhY = -dbl * 0.82;
          } else {
            // Energetic asymmetric shoulder bounce
            P.laZ = -1.22 - halfA * 0.14; P.raZ = 1.22 - halfF * 0.14;
            P.laX = -0.42 + dbl * 0.20; P.raX = -0.42 - dbl * 0.20;
            P.lfaX = -0.82; P.rfaX = -0.82; P.lfaZ = 0.34; P.rfaZ = -0.34;
            P.lhZ = dblW * 0.40; P.rhZ = -dblW * 0.40;
          }
        } else if (style === 'kpop_sharp') {
          // Crisp syncopated isolations WITH realistic follow-through on wrists & head!
          const snap = Math.tanh(bH * 2.5);
          const snapC = Math.tanh(bC * 2.5);
          const snapH = Math.tanh(halfH * 2.4);
          P.rootX = snapH * 0.056;
          P.rootY = -Math.pow(Math.max(0, snap), 1.5) * 0.036 + pulse * 0.018;
          P.rootYaw = MODEL_YAW_OFFSET + snapH * 0.26;
          P.hipsZ = -snapH * 0.14; P.hipsY = snap * 0.18;
          P.spineZ = snapH * 0.09; P.spineY = -snapC * 0.20; P.chestY = snapC * 0.16; P.chestZ = -snapC * 0.08;
          P.headZ = -halfN * 0.14; P.headY = bN * 0.16; P.headX = dropN * 0.09;
          P.lulZ = -0.07 - Math.max(0, snapH) * 0.11; P.rulZ = 0.07 + Math.max(0, -snapH) * 0.11;
          P.lulX = -Math.max(0, snap) * 0.20; P.rulX = -Math.max(0, -snap) * 0.20;
          P.lllX = Math.max(0, snap) * 0.32 + 0.08; P.rllX = Math.max(0, -snap) * 0.32 + 0.08;
          P.lfX = -P.lulX * 0.45; P.rfX = -P.rulX * 0.45; P.lfZ = -P.lulZ; P.rfZ = -P.rulZ;
          if (ph === 0 || ph === 2) {
            P.laX = -1.20 + Math.tanh(bA * 2.4) * 0.32; P.raX = -1.06 - Math.tanh(bF * 2.4) * 0.32;
            P.laZ = -0.44; P.raZ = 0.46;
            P.lfaX = -0.92 - halfF * 0.32; P.rfaX = -0.88 + halfF * 0.32;
            P.lfaZ = 0.46 * snapH; P.rfaZ = 0.42 * snapH;
            P.lhY = bW * 0.48; P.rhY = -bW * 0.48;
          } else {
            P.laX = -0.82 + bA * 0.14; P.laZ = -0.66 - Math.max(0, snapH) * 0.42; P.lfaX = -0.72; P.lfaZ = 0.52;
            P.raX = -1.42 + bF * 0.14; P.raZ = 0.34; P.rfaX = -0.84; P.rfaZ = -0.34;
          }
        } else {
          // pop_groove: effortless step-touch, natural weighted pocket, hip figure-8, asymmetric wave & clap!
          const wt = halfH;
          const lWt = Math.max(0, -wt), rWt = Math.max(0, wt);
          P.rootX = wt * 0.062 + drift1 * 0.01;
          P.rootY = -dropH * (0.042 + bass * 0.025) + Math.abs(halfCH) * 0.024 + pulse * 0.015;
          P.rootYaw = MODEL_YAW_OFFSET + wt * 0.22 + drift1 * 0.10;
          P.hipsZ = wt * 0.14; P.hipsY = bcH * 0.16; P.hipsX = 0.04 + dropH * 0.03;
          P.spineZ = -halfS * 0.095; P.spineY = -halfS * 0.15; P.spineX = 0.04 + dropS * 0.04;
          P.chestY = -halfC * 0.15 + drift2 * 0.05; P.chestZ = -halfC * 0.055;
          P.neckZ = halfN * 0.05;
          P.headZ = halfN * 0.11 + drift1 * 0.04; P.headY = -halfN * 0.14 + drift2 * 0.06; P.headX = dropN * 0.11;
          // True step-touch weight transfer!
          P.lulZ = -0.07 - rWt * 0.12; P.rulZ = 0.07 + lWt * 0.12;
          P.lulX = -0.08 - lWt * 0.18 - dropH * 0.16; P.rulX = -0.08 - rWt * 0.18 - dropH * 0.16;
          P.lllX = 0.16 + lWt * 0.26 + dropH * 0.22; P.rllX = 0.16 + rWt * 0.26 + dropH * 0.22;
          P.lfX = -P.lulX * 0.55; P.rfX = -P.rulX * 0.55;
          P.lfZ = -P.lulZ * 0.85; P.rfZ = -P.rulZ * 0.85;
          if (ph % 2 === 0) {
            // Natural asymmetric pop arms — right sweeps higher & wider, left keeps groovy rhythm near waist/chest!
            P.raZ = 0.72 + Math.max(0, halfA) * 0.58 + mid * 0.12;
            P.raX = -0.44 + bA * 0.28;
            P.rfaX = -0.58 + bF * 0.26; P.rfaZ = -0.18 + halfF * 0.24;
            P.laZ = -0.48 - Math.max(0, -halfF) * 0.42;
            P.laX = -0.36 - bF * 0.24;
            P.lfaX = -0.72 - bW * 0.22; P.lfaZ = 0.26 - halfW * 0.20;
          } else {
            // Playful off-center groove clap on the downbeat pocket!
            const cl = pocket(pA);
            P.laX = -0.92 + drift1 * 0.08; P.raX = -0.88 - drift1 * 0.08;
            P.laZ = -0.40 + cl * 0.28; P.raZ = 0.40 - cl * 0.28;
            P.lfaX = -0.74 - bF * 0.10; P.rfaX = -0.74 + bF * 0.10;
            P.lfaZ = 0.36 + cl * 0.28; P.rfaZ = -0.36 - cl * 0.28;
          }
          P.lhZ = bcW * 0.26; P.rhZ = -bW * 0.26;
          P.lhX = bW * 0.14; P.rhX = -bcW * 0.14;
        }
        return P;
      };

      const A = evalDancePose(phIdx);
      const B = fade > 0.001 ? evalDancePose(phNext) : A;
      const mix = (k) => (fade > 0.001 ? THREE.MathUtils.lerp(A[k], B[k], fade) : A[k]);
      rootX = mix('rootX'); rootY = mix('rootY');
      rootYaw = mix('rootYaw'); rootTiltZ = mix('rootTiltZ'); rootTiltX = mix('rootTiltX');
      hipsX = mix('hipsX'); hipsY = mix('hipsY'); hipsZ = mix('hipsZ');
      spineX = mix('spineX'); spineY = mix('spineY'); spineZ = mix('spineZ');
      chestX = mix('chestX'); chestY = mix('chestY'); chestZ = mix('chestZ');
      neckX = mix('neckX'); neckY = mix('neckY'); neckZ = mix('neckZ');
      headX = mix('headX'); headY = mix('headY'); headZ = mix('headZ');
      laX = mix('laX'); laY = mix('laY'); laZ = mix('laZ');
      lfaX = mix('lfaX'); lfaY = mix('lfaY'); lfaZ = mix('lfaZ');
      lhX = mix('lhX'); lhY = mix('lhY'); lhZ = mix('lhZ');
      raX = mix('raX'); raY = mix('raY'); raZ = mix('raZ');
      rfaX = mix('rfaX'); rfaY = mix('rfaY'); rfaZ = mix('rfaZ');
      rhX = mix('rhX'); rhY = mix('rhY'); rhZ = mix('rhZ');
      lulX = mix('lulX'); lulY = mix('lulY'); lulZ = mix('lulZ');
      lllX = mix('lllX'); lllY = mix('lllY'); lllZ = mix('lllZ');
      lfX = mix('lfX'); lfY = mix('lfY'); lfZ = mix('lfZ');
      rulX = mix('rulX'); rulY = mix('rulY'); rulZ = mix('rulZ');
      rllX = mix('rllX'); rllY = mix('rllY'); rllZ = mix('rllZ');
      rfX = mix('rfX'); rfY = mix('rfY'); rfZ = mix('rfZ');
      lpX = 0.08 + dropS * 0.08; rpX = 0.08 + dropS * 0.08;
      lpZ = -0.06 - halfS * 0.06; rpZ = 0.06 - halfS * 0.06;
      break;
    }
    case 'typing': {
      applyPostureBase();
      const tap = Math.sin(tClock * 18);
      spineX = 0.10; headX = 0.20 + Math.sin(tClock * 3.8) * 0.035;
      laX = -0.88 + tap * 0.08; raX = -0.88 - tap * 0.08; laZ = -0.22; raZ = 0.22;
      lfaX = -0.68 - tap * 0.18; rfaX = -0.68 + tap * 0.18; lfaZ = 0.34; rfaZ = -0.34;
      lhX = 0.22 + tap * 0.20; rhX = 0.22 - tap * 0.20;
      break;
    }
    case 'open_app': {
      applyPostureBase();
      if (state.posture === 'floor') rootY = Math.abs(Math.sin(tClock * 5.2)) * 0.042;
      rootYaw = MODEL_YAW_OFFSET + 0.16;
      headY = 0.22; headZ = -0.06;
      raX = -1.15; raZ = 0.56; rfaX = -0.48; rfaZ = 0.26 + Math.sin(tClock * 7) * 0.10; rhZ = 0.18;
      laZ = -0.28; lfaX = -0.38;
      break;
    }
    case 'wave': {
      applyPostureBase();
      if (state.posture === 'floor') rootY = Math.abs(Math.sin(tClock * 4.2)) * 0.024;
      neckZ = 0.05; headZ = 0.09;
      raZ = 1.42; raX = -0.38;
      rfaZ = 0.72 + Math.sin(tClock * 9.5) * 0.42; rfaX = -0.32;
      rhZ = Math.sin(tClock * 9.5) * 0.25;
      laZ = -0.18; lfaX = -0.22;
      allowCursorTrack = true;
      break;
    }
    case 'pout': {
      applyPostureBase();
      rootYaw = MODEL_YAW_OFFSET - 0.30; headY = -0.22; headZ = -0.08; neckX = 0.06;
      laX = -0.62; raX = -0.62; laZ = 0.18; raZ = -0.18;
      lfaX = -1.05; rfaX = -1.05; lfaZ = 0.52; rfaZ = -0.52;
      break;
    }
    case 'arrange': {
      applyPostureBase();
      const sw = Math.sin(tClock * 6.5); headY = sw * 0.16;
      laX = -0.78; raX = -0.78; laZ = -0.24; raZ = 0.24;
      lfaX = -0.62; rfaX = -0.62; lfaZ = -0.28 + sw * 0.38; rfaZ = 0.28 + sw * 0.38;
      break;
    }
    case 'minimize': {
      applyPostureBase();
      const push = Math.sin(tClock * 7.5);
      spineX = 0.10 + Math.max(0, push) * 0.08; headX = 0.14;
      laX = -0.78 + push * 0.32; raX = -0.78 + push * 0.32; laZ = -0.22; raZ = 0.22;
      lfaX = -0.55 + push * 0.28; rfaX = -0.55 + push * 0.28;
      break;
    }
    case 'maximize': {
      applyPostureBase();
      if (state.posture === 'floor') rootY = Math.abs(Math.sin(tClock * 5.5)) * 0.055;
      headX = -0.10;
      laZ = -1.15; raZ = 1.15; laX = -0.35; raX = -0.35; lfaZ = -0.25; rfaZ = 0.25;
      break;
    }
    case 'fall': {
      if (ragdoll.active) {
        // Real ragdoll body orientation + center-pivot compensation so her head/body NEVER clip the 340x420 window!
        if (ragdoll.phase === 'air') {
          rootTiltX = ragdoll.bodyPitchX;
          rootTiltZ = ragdoll.bodyRollZ;
          rootYaw = MODEL_YAW_OFFSET + ragdoll.bodyYaw;
          rootX = Math.sin(rootTiltZ) * 0.44;
          rootY = 0.56 - Math.cos(rootTiltZ) * Math.cos(rootTiltX) * 0.30;
          rootZ = -Math.sin(rootTiltX) * 0.28;
          const jStep = (name, tx, ty, tz, k = 32, d = 3.2) => {
            const jj = ragdoll.j[name];
            jj.xv += ((tx - jj.x) * k - jj.xv * d) * dt; jj.x = clamp(jj.x + jj.xv * dt, -2.1, 2.1);
            jj.yv += ((ty - jj.y) * k - jj.yv * d) * dt; jj.y = clamp(jj.y + jj.yv * dt, -1.0, 1.0);
            jj.zv += ((tz - jj.z) * k - jj.zv * d) * dt; jj.z = clamp(jj.z + jj.zv * dt, -2.1, 2.1);
            return jj;
          };
          const fl = Math.sin(tClock * 19);
          const s = jStep('Spine', fl * 0.24, 0, Math.cos(tClock * 13) * 0.22);
          const h = jStep('Head', -0.25 + fl * 0.22, fl * 0.25, Math.sin(tClock * 15) * 0.25);
          const la = jStep('LeftArm', -1.45 + fl * 0.55, 0, -1.15 - fl * 0.35);
          const ra = jStep('RightArm', -1.45 - fl * 0.55, 0, 1.15 + fl * 0.35);
          const lfa = jStep('LeftForeArm', -0.65 - Math.abs(fl) * 0.45, 0, 0.25);
          const rfa = jStep('RightForeArm', -0.65 - Math.abs(fl) * 0.45, 0, -0.25);
          const lul = jStep('LeftUpLeg', -0.45 + fl * 0.55, 0, -0.35);
          const rul = jStep('RightUpLeg', -0.45 - fl * 0.55, 0, 0.35);
          const lll = jStep('LeftLowLeg', 0.65 + fl * 0.45, 0, 0);
          const rll = jStep('RightLowLeg', 0.65 - fl * 0.45, 0, 0);
          spineX = s.x; spineZ = s.z; headX = h.x; headY = h.y; headZ = h.z;
          laX = la.x; laZ = la.z; raX = ra.x; raZ = ra.z;
          lfaX = lfa.x; lfaZ = lfa.z; rfaX = rfa.x; rfaZ = rfa.z;
          lulX = lul.x; lulZ = lul.z; rulX = rul.x; rulZ = rul.z;
          lllX = lll.x; rllX = rll.x;
          lpX = 0.22; rpX = 0.22; lpZ = -0.18; rpZ = 0.18;
        } else if (ragdoll.phase === 'down') {
          // Flat sprawled ragdoll pose resting ON HER BODY centered cleanly inside the taskbar window!
          rootY = ragdoll.rootY;
          rootTiltX = ragdoll.bodyPitchX;
          rootTiltZ = ragdoll.bodyRollZ;
          rootYaw = MODEL_YAW_OFFSET + ragdoll.bodyYaw;
          rootX = Math.sin(rootTiltZ) * 0.44;
          rootZ = -Math.sin(rootTiltX) * 0.30;
          const twitch = Math.sin(tClock * 11) * (ragdoll.thrown ? 0.06 : 0.025);
          spineX = ragdoll.crashKind === 'front' ? -0.10 : 0.12;
          headX = ragdoll.crashKind === 'front' ? -0.25 : 0.20;
          headY = (ragdoll.crashKind === 'side_r' ? -0.35 : 0.35) + twitch;
          headZ = twitch * 0.8;
          laX = -0.45; raX = -0.85; laZ = -1.15 - twitch; raZ = 0.92 + twitch;
          lfaX = -0.35; rfaX = -0.75;
          lulX = -0.18; rulX = -0.48; lulZ = -0.26; rulZ = 0.32;
          lllX = 0.22; rllX = 0.68;
          lpZ = -0.14; rpZ = 0.14;
        } else {
          // Pushing herself back up cleanly off her tummy/back!
          rootY = ragdoll.rootY;
          rootTiltX = ragdoll.bodyPitchX;
          rootTiltZ = ragdoll.bodyRollZ;
          rootYaw = MODEL_YAW_OFFSET + ragdoll.bodyYaw;
          rootX = Math.sin(rootTiltZ) * 0.44;
          rootZ = -Math.sin(rootTiltX) * 0.30;
          const p = clamp(ragdoll.timer / 0.72, 0, 1);
          spineX = (1 - p) * 0.35; headX = (1 - p) * -0.2;
          laX = -0.95 * (1 - p); raX = -0.95 * (1 - p); laZ = -0.28; raZ = 0.28;
          lfaX = -0.55; rfaX = -0.55;
          lulX = -0.65 * (1 - p); rulX = -0.45 * (1 - p); lllX = 0.85 * (1 - p); rllX = 0.55 * (1 - p);
        }
      } else {
        // Gentle Setup drop-in pose
        const f = Math.sin(tClock * 16);
        rootTiltZ = Math.sin(tClock * 8) * 0.10;
        laZ = -1.05; raZ = 1.05; laX = -0.35; raX = -0.35;
        lulX = -0.30 + f * 0.18; rulX = -0.30 - f * 0.18; lllX = 0.52; rllX = 0.52;
      }
      break;
    }
    case 'angry_fall':
    case 'angry_stomp': {
      applyPostureBase();
      const stomp = Math.abs(Math.sin(tClock * 12));
      if (state.posture === 'floor') {
        rootY = stomp * 0.032;
        lulX = -Math.max(0, Math.sin(tClock * 12)) * 0.22; rulX = -Math.max(0, -Math.sin(tClock * 12)) * 0.22;
      }
      spineX = 0.10; headX = 0.10; headY = Math.sin(tClock * 17) * 0.22;
      laZ = -0.62 - Math.sin(tClock * 14) * 0.14; raZ = 0.62 + Math.sin(tClock * 14) * 0.14;
      lfaX = -0.92; rfaX = -0.92; lfaZ = 0.52; rfaZ = -0.52;
      lpZ = -0.15 - Math.sin(tClock * 17) * 0.08; rpZ = 0.15 - Math.sin(tClock * 17) * 0.08;
      break;
    }
    case 'drag': {
      rootTiltZ = -state.dragVelX * 0.30;
      laZ = -0.68; raZ = 0.68; laX = -0.25; raX = -0.25; lfaX = -0.45; rfaX = -0.45;
      lulX = Math.sin(tClock * 7) * 0.20 + 0.12; rulX = -Math.sin(tClock * 7) * 0.20 + 0.12; lllX = 0.35; rllX = 0.35;
      lpZ = -0.14 - state.dragVelX * 0.20; rpZ = 0.14 - state.dragVelX * 0.20;
      break;
    }
    case 'jump_happy': {
      applyPostureBase();
      const j = Math.abs(Math.sin(tClock * 8.2));
      if (state.posture === 'floor') {
        rootY = j * 0.15;
        lllX = j * 0.36; rllX = j * 0.36;
      } else {
        // Seated cheer bounce without legs ever leaving the chair cushion!
        spineX = -0.04 - j * 0.06;
        lllX += j * 0.18; rllX += j * 0.18;
      }
      laZ = -1.25 - j * 0.35; raZ = 1.25 + j * 0.35; laX = -0.30; raX = -0.30;
      lfaZ = -0.28; rfaZ = 0.28; lfaX = -0.32; rfaX = -0.32;
      lpZ = -0.16 - j * 0.12; rpZ = 0.16 + j * 0.12;
      break;
    }
    case 'sad_pout': {
      applyPostureBase();
      spineX = 0.22; chestX = 0.08; neckX = 0.16; headX = 0.20; headY = Math.sin(tClock * 2.0) * 0.10;
      laZ = -0.05; raZ = 0.05; laX = -0.12; raX = -0.12; lfaX = -0.28; rfaX = -0.28;
      break;
    }
    case 'spin': {
      rootYaw = MODEL_YAW_OFFSET + (tClock * 5.0) % (Math.PI * 2);
      rootY = Math.abs(Math.sin(tClock * 5.8)) * 0.07;
      laZ = -1.10; raZ = 1.10; lfaX = -0.22; rfaX = -0.22; lpZ = -0.25; rpZ = 0.25;
      break;
    }
    case 'play_around': {
      const p = Math.sin(tClock * 7.5);
      rootY = Math.abs(p) * 0.095; rootYaw = MODEL_YAW_OFFSET + Math.sin(tClock * 3.2) * 0.42;
      laZ = -0.78 + p * 0.42; raZ = 0.78 + p * 0.42;
      lfaX = -0.62; rfaX = -0.62; lulX = p * 0.28; rulX = -p * 0.28;
      lpZ = -0.14 - p * 0.10; rpZ = 0.14 - p * 0.10;
      break;
    }
    default: {
      applyPostureBase();
      if (state.mood === 'bored') {
        spineX = 0.12; headX = 0.16 + breath * 0.03; headZ = 0.10;
        laZ = -0.08; raZ = 0.08; lfaX = -0.18; rfaX = -0.18;
      } else if (state.mood === 'sleepy') {
        spineX = 0.14 + breath * 0.03; headX = 0.22 + Math.sin(tClock * 0.8) * 0.06; headZ = -0.10;
        laZ = -0.06; raZ = 0.06;
      } else if (state.mood === 'pouty') {
        headY = -0.24; headZ = -0.06;
        laX = -0.58; raX = -0.58; laZ = 0.16; raZ = -0.16;
        lfaX = -0.98; rfaX = -0.98; lfaZ = 0.48; rfaZ = -0.48;
      } else {
        spineX = breath * 0.018; chestX = breath * 0.014;
        headY = Math.sin(tClock * 0.65) * 0.10;
        headZ = (state.mood === 'curious' ? 0.10 : 0) + Math.sin(tClock * 0.5) * 0.04;
        laZ = -0.20 + breath * 0.025; raZ = 0.20 - breath * 0.025;
        lfaX = -0.28; rfaX = -0.28;
      }
      hipsZ = Math.sin(tClock * 0.9) * 0.018;
      allowCursorTrack = true;
      break;
    }
  }

  // Subtle swaying dizzy wobble whenever she was just shaken dizzy!
  if (nowMs < state.dizzyUntil && state.anim !== 'fall') {
    const sw = Math.sin(tClock * 10.5);
    const sw2 = Math.cos(tClock * 7.2);
    headZ += sw * 0.22;
    headY += sw2 * 0.18;
    spineZ += sw * 0.08;
    rootTiltZ += sw * 0.09;
  }

  // ONLY glance briefly when user actually DID something with the mouse — NO nonstop staring!
  if (allowCursorTrack && state.cursorReact && performance.now() < state.glanceUntil) {
    headY = state.glanceYaw * 0.78;
    headX = state.glancePitch * 0.65;
    neckZ = -state.glanceYaw * 0.14;
  }

  // Real spring-damper physics on pigtails (lags behind head motion, jumps, spins & beats!)
  const dRootY = (rootY - prevHeadVel.lastRootY) / dt;
  const dHeadY = (headY - prevHeadVel.lastY) / dt;
  prevHeadVel.lastRootY = rootY; prevHeadVel.lastY = headY;
  const targetLpX = lpX + clamp(-dRootY * 0.22, -0.45, 0.55);
  const targetRpX = rpX + clamp(-dRootY * 0.22, -0.45, 0.55);
  const targetLpZ = lpZ + clamp(-dHeadY * 0.08 - rootTiltZ * 0.55, -0.35, 0.35);
  const targetRpZ = rpZ + clamp(-dHeadY * 0.08 - rootTiltZ * 0.55, -0.35, 0.35);
  const k = 42, dmp = 6.2;
  pigtailSpring.lxv += ((targetLpX - pigtailSpring.lx) * k - pigtailSpring.lxv * dmp) * dt;
  pigtailSpring.lx += pigtailSpring.lxv * dt;
  pigtailSpring.lzv += ((targetLpZ - pigtailSpring.lz) * k - pigtailSpring.lzv * dmp) * dt;
  pigtailSpring.lz += pigtailSpring.lzv * dt;
  pigtailSpring.rxv += ((targetRpX - pigtailSpring.rx) * k - pigtailSpring.rxv * dmp) * dt;
  pigtailSpring.rx += pigtailSpring.rxv * dt;
  pigtailSpring.rzv += ((targetRpZ - pigtailSpring.rz) * k - pigtailSpring.rzv * dmp) * dt;
  pigtailSpring.rz += pigtailSpring.rzv * dt;

  chibiRoot.position.x = damp(chibiRoot.position.x, rootX, 14, dt);
  chibiRoot.position.y = damp(chibiRoot.position.y, rootY, 12, dt);
  chibiRoot.position.z = damp(chibiRoot.position.z, rootZ, 12, dt);
  chibiRoot.rotation.x = damp(chibiRoot.rotation.x, rootTiltX, 11, dt);
  chibiRoot.rotation.y = dampAngle(chibiRoot.rotation.y, rootYaw, 10, dt);
  chibiRoot.rotation.z = damp(chibiRoot.rotation.z, rootTiltZ, 11, dt);

  if (chibiReady) {
    const isDance = state.anim === 'dance_music' || state.anim === 'dance';
    const rate = state.anim === 'fall' ? 18 : isDance ? 10.5 : 11;
    const torsoR = isDance ? 9.0 : rate;
    const headR = isDance ? 7.8 : rate;
    const armR = isDance ? 11.2 : rate;
    const foreR = isDance ? 13.0 : rate + 2;
    const handR = isDance ? 15.5 : rate + 2;
    setBone('Hips', hipsX, hipsY, hipsZ, isDance ? 11.5 : rate, dt);
    setBone('Spine', spineX, spineY, spineZ, torsoR, dt);
    setBone('Chest', chestX, chestY, chestZ, torsoR - 0.6, dt);
    setBone('Neck', neckX, neckY, neckZ, headR + 0.5, dt);
    setBone('Head', headX, headY, headZ, headR, dt);
    setBone('LeftArm', laX, laY, laZ, armR, dt);
    setBone('LeftForeArm', lfaX, lfaY, lfaZ, foreR, dt);
    setBone('LeftHand', lhX, lhY, lhZ, handR, dt);
    setBone('RightArm', raX, raY, raZ, armR, dt);
    setBone('RightForeArm', rfaX, rfaY, rfaZ, foreR, dt);
    setBone('RightHand', rhX, rhY, rhZ, handR, dt);
    setBone('LeftUpLeg', lulX, lulY, lulZ, isDance ? 11.5 : rate, dt);
    setBone('LeftLowLeg', lllX, lllY, lllZ, isDance ? 12.2 : rate, dt);
    setBone('LeftFoot', lfX, lfY, lfZ, isDance ? 13.0 : rate, dt);
    setBone('RightUpLeg', rulX, rulY, rulZ, isDance ? 11.5 : rate, dt);
    setBone('RightLowLeg', rllX, rllY, rllZ, isDance ? 12.2 : rate, dt);
    setBone('RightFoot', rfX, rfY, rfZ, isDance ? 13.0 : rate, dt);
    setBone('LeftPigtail', clamp(pigtailSpring.lx, -0.22, 0.22), 0, clamp(pigtailSpring.lz, -0.20, 0.18), 22, dt);
    setBone('RightPigtail', clamp(pigtailSpring.rx, -0.22, 0.22), 0, clamp(pigtailSpring.rz, -0.18, 0.20), 22, dt);
  }
  // --- Speaking Mouth Animation (Live Gemini Audio RMS + organic bubble syllable envelope!) ---
  let mouthTarget = 0;
  if (state.busySpeaking && voiceAnalyser && voiceDataBuf) {
    voiceAnalyser.getByteTimeDomainData(voiceDataBuf);
    let sumSq = 0;
    for (let i = 0; i < voiceDataBuf.length; i++) {
      const v = (voiceDataBuf[i] - 128) / 128;
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / voiceDataBuf.length);
    mouthTarget = clamp(rms * 5.2, 0.14, 1.0);
  } else if (nowMs < state.talkUntil && !state.paused) {
    const syl = (Math.sin(tClock * 17.5) * 0.5 + 0.5) * (0.45 + 0.55 * (Math.sin(tClock * 5.8) * 0.5 + 0.5));
    mouthTarget = clamp(0.10 + syl * 0.85, 0, 1.0);
  }
  state.mouthOpenAmount = damp(state.mouthOpenAmount, mouthTarget, mouthTarget > state.mouthOpenAmount ? 22 : 14, dt);
  mochi?.update(nowMs,state.mouthOpenAmount,state.mood);
  if (mouthGroup) {
    if (state.mouthOpenAmount < 0.06) {
      mouthGroup.visible = false;
    } else {
      mouthGroup.visible = true;
      mouthGroup.scale.set(0.84 + state.mouthOpenAmount * 0.24, 0.18 + state.mouthOpenAmount * 1.02, 1.0);
    }
  }

  reportHitRects(false);
  renderer.render(scene, camera);
}

async function playIconsNow(count = 2) {
  if (!state.onDesktop) {
    showBubble("I can only play with icons when we're on the desktop!", 'curious', '🖥️', 3200);
    return { ok: false, notOnDesktop: true };
  }
  try {
    const plan = await (await fetch(`${API_BASE}/api/companion/icons/plan`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ count })
    })).json();
    if (plan?.ok && Array.isArray(plan.moves) && plan.moves.length) {
      startIconPushSequence(plan.moves, plan.workArea || null);
      showBubble(`Going over to push ${plan.moves.map((m) => m.name).slice(0, 2).join(', ')}!`, 'excited', '🎲', 3800);
    } else if (plan?.notOnDesktop) {
      showBubble("I can only play with icons when we're on the desktop!", 'curious', '🖥️', 3200);
    }
    return plan;
  } catch { return { ok: false }; }
}

async function restoreIconsNow() {
  try {
    const plan = await (await fetch(`${API_BASE}/api/companion/icons/restore-plan`, { method: 'POST' })).json();
    if (plan?.ok) {
      if (plan.alreadyNeat || !plan.moves?.length) {
        startAnim('arrange', 1800, PRIO.USER, false);
        showBubble('Icons are already neat!', 'happy', '✨', 3000);
      } else {
        startIconPushSequence(plan.moves, plan.workArea || null);
        showBubble(`Walking over to arrange ${plan.moves.length} icon(s) back!`, 'happy', '✨', 3400);
      }
    }
    return plan;
  } catch { return { ok: false }; }
}

// --- Toy Control & Verification API ---
window.__kira = {
  emergencyStop, setLiveMode, stopSharing,
  bones: () => Object.keys(bonesByName),
  setJoint: (name, rx = 0, ry = 0, rz = 0) => { toyOverrides[name] = [rx, ry, rz]; },
  pose: (map) => { Object.assign(toyOverrides, map); },
  resetPose: () => { for (const k of Object.keys(toyOverrides)) delete toyOverrides[k]; },
  openChat,
  sitChair: () => sitChair(false, false, 16000, PRIO.USER),
  sitTaskbar: () => sitTaskbar(false, 0, PRIO.USER),
  readBook: () => readBook(false, PRIO.USER),
  typeWork: () => startAnim('typing', 8000, PRIO.USER, false),
  openAppAnim: () => startAnim('open_app', 4500, PRIO.USER, false),
  pressEnterAnim: () => { state.pressEnterStartAt = performance.now(); state.pressEnterSparked = false; startAnim('press_enter', 1150, PRIO.USER, true); },
  dance: () => startAnim('dance', 4200, PRIO.USER, true),
  bow: () => startAnim('bow', 1900, PRIO.USER, true),
  stretch: () => startAnim('stretch', 2400, PRIO.USER, true),
  moveTo: (where) => moveToWhere(where),
  getMonitors: () => getMonitors(),
  wave: () => startAnim('wave', 4500, PRIO.USER, false),
  climbRandomTab,
  climbDown: () => startClimbDown(null, false),
  dropInFromAbove: () => {
    state.posture = 'floor';
    ragdoll.active = false; ragdoll.phase = 'none';
    state.climbTarget = null; state.hopDown = null; state.targetX = null;
    state.winX = pickEdgeX('right');
    state.winY = state.screen.y - 240;
    state.fallMode = 'setup_drop'; state.vy = 100; state.vx = 0;
    pushWindowPos(true);
    startAnim('fall', 0, PRIO.TRANS, true);
  },
  throwHer: (vx = -780, vy = -420) => {
    state.posture = 'floor';
    state.climbTarget = null; state.hopDown = null; state.targetX = null;
    state.winY = Math.min(state.winY, floorWinY() - 120);
    state.fallMode = 'thrown';
    startRagdoll({ vx, vy, thrown: true, angry: true });
    startAnim('fall', 0, PRIO.TRANS, true);
    showBubble(pick(THROW_MAD_LINES), 'angry', '💢', 4600);
    spawnParticles(['💢', '💥', '❗'], 5, true);
  },
  testFall: (crashKind = 'back') => {
    state.posture = 'floor';
    state.climbTarget = null; state.hopDown = null; state.targetX = null;
    state.winY = Math.min(state.winY, floorWinY() - 160);
    state.fallMode = 'drop';
    startRagdoll({ vx: 90, vy: 20, thrown: false, angry: false, crashKind });
    startAnim('fall', 0, PRIO.TRANS, true);
  },
  playWithIcons: (c = 2) => playIconsNow(c),
  restoreIcons: () => restoreIconsNow(),
  resetToTaskbar,
  setFullscreenPaused,
  setScale: (s) => setScale(s, true),
  setMood,
  testMusic: (style = 'pop_groove', bpm = 122) => {
    state.mediaTestOverride = { kind: 'music', style, bpm, bass: 0.72, mid: 0.58, treble: 0.48, energy: 0.72 };
    state.mediaKind = 'music'; state.danceStyle = style;
    state.posture = 'floor'; startAnim('dance_music', 0, PRIO.USER, true);
    showBubble(pick(STYLE_INTRO_LINES[style] || STYLE_INTRO_LINES.pop_groove), 'happy', '🎶', 3200);
  },
  testVideo: (title = 'Video', subtype = 'movie') => {
    state.mediaTestOverride = { kind: 'video', energy: 0.65, bpm: 96 };
    state.mediaKind = 'video'; state.mediaSubtype = subtype; state.movieMode = subtype !== 'short'; state.movieTitle = title;
    state.videoSpikeUntil = performance.now() + 2600;
    if (subtype !== 'short') sitChair(false, true, 0, PRIO.USER, subtype);
  },
  stopMediaTest: () => {
    state.mediaTestOverride = null; state.mediaKind = 'none'; state.mediaSubtype = ''; state.movieMode = false;
    startAnim('idle', 0, PRIO.REST, true);
  },
  speakTest: (ms = 2400) => { state.talkUntil = performance.now() + ms; },
  testSearchSuggest: (query, engine = 'Google') => triggerSearchSuggestion(query, engine, true),
  testAngryPrank: () => {
    state.angryUntil = performance.now() + 42000;
    state.angryPranksLeft = 1;
    state.nextAngryPrankAt = 0;
    state.animPriority = PRIO.REST;
    state.anim = 'idle';
  },
  climbAnimTest: () => {
    state.facingYaw = Math.PI * 0.94;
    state.posture = 'floor';
    startAnim('climb_up', 0, PRIO.USER, true);
  },
  say: (text, mood = 'neutral', emoji = '') => showBubble(text, mood, emoji, 4800),
  state: () => ({
    posture: state.posture,
    anim: state.anim,
    animPriority: state.animPriority,
    mood: state.mood,
    scale: Number(state.scale.toFixed(2)),
    facingYaw: Number(state.facingYaw.toFixed(2)),
    winX: Math.round(state.winX),
    winY: Math.round(state.winY),
    monitorIndex: monitorIndexAtX(state.winX + WIN_W / 2) + 1,
    monitorCount: getMonitors().length,
    monitors: getMonitors(),
    paused: state.paused,
    onDesktop: state.onDesktop,
    hopPhase: state.hopDown?.phase || null,
    iconPhase: state.iconTask?.phase || null,
    cornerMove: Boolean(state.cornerMove),
    mouthOpen: Number(state.mouthOpenAmount.toFixed(2)),
    mediaKind: state.mediaKind,
    danceStyle: state.danceStyle,
    bpm: state.mediaAudio?.bpm || 0,
    audioAvailable: Boolean(state.mediaAudio?.available),
    bookVisible: book3D.visible,
    kbVisible: keyboard3D.visible,
    chairVisible: chair3D.visible,
    anchorHwnd: state.anchorHwnd,
    chibiReady, characterId:state.characterId, listening:state.listenEnabled, liveReady
  })
};

(async function init() {
  try { const scr = await invoke('get_screen_info'); if (scr && scr.w > 200) state.screen = scr; } catch {}
  await syncSettings();
  void pollVoice();setInterval(pollVoice,1600);
  state.winX = pickEdgeX('right');
  state.winY = floorWinY();
  pushWindowPos(true); reportHitRects(true);
  void loadChibiModel();
  void pollWindows();
  void listener.start();
  // Save original desktop icon positions once on boot (never overwrites existing baseline!)
  void fetch(`${API_BASE}/api/companion/icons/snapshot`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ force: false }) }).catch(() => {});
  rafId = requestAnimationFrame(animate);
})();
