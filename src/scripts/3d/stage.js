// The live 3D scene behind the home page: one fixed canvas, one camera, every shoe in it.
//
//   hero   : the hero shoe floats over the wordmark (drag to turn, leans to the cursor);
//            three more shoes drift behind it at different depths.
//   piece  : as you scroll, the hero shoe flies across and turns: side, sole, top.
//   arc    : it lands in the arc of 3D pieces, which you fling left and right.
//   wall   : every pair hangs on a curved wall you drag; tap one and it comes forward.
//
// 3D objects follow DOM boxes ([data-anchor]) so the layout stays in CSS. Each frame reads
// those boxes first, then writes (transforms, labels), so there's one layout read per frame.
// Motion is damped toward targets, so everything has a little weight and can be interrupted.
import {
  WebGLRenderer, Scene, PerspectiveCamera, PMREMGenerator, Mesh, PlaneGeometry, MeshBasicMaterial,
  CanvasTexture, TextureLoader, SRGBColorSpace, NeutralToneMapping, Raycaster, Vector2, Vector3,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadShoe } from './shoe.js';

const TAU = Math.PI * 2;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, l, dt) => lerp(a, b, 1 - Math.exp(-l * dt));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const smooth = (t) => t * t * (3 - 2 * t);
const wrap = (d, n) => { d = ((d % n) + n) % n; return d >= n / 2 ? d - n : d; };
const mod = (i, n) => ((i % n) + n) % n;

export function start({ canvas, phone, pieces, products, heroId, floaterIds, onReady, onArc, onWallPick, onFail }) {
  // ---------- renderer ----------
  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: devicePixelRatio < 2, alpha: true, powerPreference: 'high-performance' });
  } catch (e) { onFail?.(e); return null; }
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.setClearColor(0x000000, 0);
  let dpr = Math.min(devicePixelRatio || 1, phone ? 1.5 : 1.75);
  renderer.setPixelRatio(dpr);

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  const CZ = 12;
  const camera = new PerspectiveCamera(28, 1, 0.1, 60);
  camera.position.set(0, 0, CZ);

  // ---------- screen ↔ world ----------
  let vw = 1, vh = 1, u = 0.01; // u = world units per CSS pixel on the z = 0 plane
  function resize() {
    vw = canvas.clientWidth || innerWidth;
    vh = canvas.clientHeight || innerHeight;
    renderer.setSize(vw, vh, false);
    camera.aspect = vw / vh;
    camera.updateProjectionMatrix();
    u = (2 * CZ * Math.tan((camera.fov * Math.PI) / 360)) / vh;
  }
  resize();
  addEventListener('resize', resize);
  const toWorld = (x, y, z = 0) => { const k = (CZ - z) / CZ; return [(x - vw / 2) * u * k, (vh / 2 - y) * u * k, z]; };
  const lenAt = (px, z = 0) => px * u * ((CZ - z) / CZ);

  // ---------- soft shadow (a squashed blob that sits under each floating shoe) ----------
  const blob = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'); const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(0,0,0,1)'); r.addColorStop(0.45, 'rgba(0,0,0,.45)'); r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    return new CanvasTexture(c);
  })();
  const shadowGeo = new PlaneGeometry(1, 0.2);
  function makeShadow() {
    const m = new Mesh(shadowGeo, new MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, opacity: 0, color: 0x000000 }));
    m.renderOrder = -1;
    scene.add(m);
    return m;
  }

  // A shoe in the scene: a pose is damped toward each frame.
  function actor(root) {
    root.rotation.order = 'YZX'; // roll about the toe axis, then pitch, then yaw
    root.visible = false;
    scene.add(root);
    const a = { root, shadow: makeShadow(), cur: null, appear: 0, kick: { a: 0, v: 0, h: 0, hv: 0, hover: 0, hot: false } };
    actors.push(a);
    return a;
  }
  const actors = [];
  // pose: { x, y, z, len, rx, ry, rz, float (0..1 gap under the shoe), shade (0..1) }
  function apply(a, pose, dt, l = 12) {
    const c = a.cur ?? (a.cur = { ...pose });
    for (const k of ['x', 'y', 'z', 'len', 'rx', 'ry', 'rz']) c[k] = damp(c[k], pose[k], l, dt);
    a.appear = damp(a.appear, 1, 5, dt);
    const s = c.len * (0.85 + 0.15 * a.appear);
    const r = a.root;
    const k = stepKick(a.kick, dt);
    r.position.set(c.x, c.y + (k.h + k.hover * 0.05) * c.len, c.z);
    r.rotation.set(c.rx - k.hover * 0.12 - k.h * 0.6, c.ry + k.a, c.rz + k.h * 0.25);
    r.scale.setScalar(s * (1 + k.hover * 0.04));
    const h = (r.userData.height ?? 0.35) * s;
    const gap = (pose.float ?? 0.12) * s;
    a.shadow.position.set(c.x, c.y - h * 0.55 - gap, c.z - 0.05);
    a.shadow.scale.set(s * 0.95, s * 0.95, 1);
    a.shadow.material.opacity = (pose.shade ?? 0.22) * a.appear;
  }
  function show(a, on) { a.root.visible = on; a.shadow.visible = on; }

  // ---------- poke: every shoe answers a tap or click ----------
  // A tap gives the shoe a spin (the way you flicked it) and a little hop; it then settles back
  // into whatever it was doing (floating, turning over, sitting in the arc).
  function stepKick(k, dt) {
    k.a += k.v * dt;
    k.v *= Math.exp(-1.7 * dt);
    if (Math.abs(k.v) < 0.6) k.a = damp(k.a, Math.round(k.a / TAU) * TAU, 3, dt); // come back facing the same way
    k.hv += (-70 * k.h - 7 * k.hv) * dt; // springy hop
    k.h += k.hv * dt;
    k.hover = damp(k.hover, k.hot ? 1 : 0, 10, dt);
    return k;
  }
  function kick(a, dir = 1) {
    const k = a.kick;
    k.v += dir * (k.v * dir > 4 ? 5 : 9); // tap again while it spins: it spins faster
    k.hv += 2.6;
    navigator.vibrate?.(8);
  }
  // Which shoe is under a screen point: forgiving, so a finger hits as easily as a mouse.
  function shoeAt(x, y) {
    let best = null, bz = -Infinity;
    for (const a of actors) {
      if (!a.root.visible || !a.cur || a.appear < 0.5) continue;
      tmpV.set(a.cur.x, a.cur.y, a.cur.z).project(camera);
      const sx = (tmpV.x + 1) * 0.5 * vw, sy = (1 - tmpV.y) * 0.5 * vh;
      const lenPx = a.cur.len / (u * ((CZ - a.cur.z) / CZ));
      if (lenPx < 30) continue;
      const dx = (x - sx) / (lenPx * 0.55), dy = (y - sy) / (lenPx * 0.32);
      if (dx * dx + dy * dy <= 1 && a.cur.z > bz) { best = { a, sx }; bz = a.cur.z; }
    }
    return best;
  }
  const tap = { id: null, x: 0, y: 0, t: 0 };
  const skip = (el) => el.closest?.('a, button, input, label, select, textarea, dialog, [data-sheet], .hdr, [data-wall-drag]');
  addEventListener('pointerdown', (e) => {
    if (e.button > 0 || skip(e.target)) return;
    tap.id = e.pointerId; tap.x = e.clientX; tap.y = e.clientY; tap.t = performance.now();
  }, { passive: true });
  addEventListener('pointerup', (e) => {
    if (e.pointerId !== tap.id) return;
    tap.id = null;
    if (Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 10 || performance.now() - tap.t > 450) return;
    const hit = shoeAt(e.clientX, e.clientY);
    if (hit) { kick(hit.a, e.clientX < hit.sx ? -1 : 1); wake(); }
  }, { passive: true });
  addEventListener('pointercancel', () => { tap.id = null; }, { passive: true });
  // desktop: shoes lift a little under the cursor and the cursor shows they're clickable
  let hot = null;
  function hoverShoes() {
    if (ptr.cx < 0) return;
    const el = document.elementFromPoint(ptr.cx, ptr.cy);
    const hit = el && !skip(el) ? shoeAt(ptr.cx, ptr.cy) : null;
    const a = hit?.a ?? null;
    if (a === hot) return;
    if (hot) hot.kick.hot = false;
    if (a) a.kick.hot = true;
    hot = a;
    document.documentElement.classList.toggle('shoe-hot', !!a);
  }

  // ---------- pointer (fine pointers only: the hero shoe leans toward it) ----------
  const ptr = { x: 0, y: 0, tx: 0, ty: 0, cx: -1, cy: -1 };
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    ptr.tx = (e.clientX / vw) * 2 - 1; ptr.ty = (e.clientY / vh) * 2 - 1; ptr.cx = e.clientX; ptr.cy = e.clientY;
  }, { passive: true });

  // Horizontal drag helper: vertical swipes still scroll the page (CSS touch-action: pan-y).
  function dragOn(el, { start, move, end }) {
    let id = null, x0 = 0, y0 = 0, lx = 0, lt = 0, v = 0, moved = false;
    el.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      id = e.pointerId; x0 = lx = e.clientX; y0 = e.clientY; lt = performance.now(); v = 0; moved = false;
      start?.(e);
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - lx, now = performance.now();
      if (!moved && Math.abs(e.clientX - x0) > 6 && Math.abs(e.clientX - x0) > Math.abs(e.clientY - y0)) {
        moved = true; try { el.setPointerCapture(id); } catch {}
      }
      if (moved) { v = dx / Math.max(1, now - lt) * 16; move(dx); }
      lx = e.clientX; lt = now;
    });
    const up = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      end({ moved, v, x: e.clientX, y: e.clientY, cancel: e.type === 'pointercancel' });
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  const $ = (s) => document.querySelector(s);
  const anchorEl = (n) => $(`[data-anchor="${n}"]`);
  const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, top: r.top, bottom: r.bottom }; };
  const secEl = { hero: $('#top'), piece: $('#piece'), arc: $('#pieces'), wall: $('#wall') };
  const pieceById = new Map(pieces.map((p) => [p.id, p]));

  // ---------- hero shoe (the traveller) ----------
  const heroPiece = pieceById.get(heroId);
  let hero = null;
  const heroSpin = { v: 0, a: 0, held: false };
  dragOn($('[data-hero-drag]'), {
    start: () => { heroSpin.held = true; },
    move: (dx) => { heroSpin.a += dx * 0.012; },
    end: ({ v }) => { heroSpin.held = false; heroSpin.v = v * 0.012 * 60; },
  });

  // The three turns in the piece section: side, sole, top.
  const STEPS = [
    { rx: 0.08, ry: 0, rz: 0.02 },
    { rx: -1.2, ry: -0.25, rz: 0.12 },
    { rx: 1.02, ry: -0.35, rz: -0.05 },
  ];
  function stepPose(p) {
    const q = clamp01(p) * 2; const i = Math.min(1, Math.floor(q)); const f = smooth(clamp01((q - i - 0.2) / 0.6));
    const a = STEPS[i], b = STEPS[i + 1];
    return { rx: lerp(a.rx, b.rx, f), ry: lerp(a.ry, b.ry, f), rz: lerp(a.rz, b.rz, f) };
  }

  // ---------- floaters ----------
  const floaters = [];
  const DEPTH = [-3.5, -6, -2.2];

  // ---------- arc ----------
  const heroIndex = Math.max(0, pieces.findIndex((p) => p.id === heroId));
  const arc = { items: [], pos: heroIndex, target: heroIndex, held: false, n: pieces.length, last: heroIndex, loaded: false };
  pieces.forEach((p, i) => arc.items.push({ piece: p, i, a: null, spin: 0, d: 0 }));
  const arcEl = $('[data-arc-drag]');
  // Sized each frame so every shoe that shows is whole: on narrow screens one shoe at a time,
  // wider screens the front shoe plus one either side, all inside the window.
  const ARC_STEP = 0.5;
  const arcGeo = { L: 400, S: 500, single: false };
  function layoutArc(ab) {
    const margin = Math.max(16, vw * 0.03);
    const H = vw / 2 - margin;
    arcGeo.single = vw < 700;
    if (arcGeo.single) {
      arcGeo.L = Math.min(vw * 0.78, vh * 0.42, ab.h * 1.7);
      arcGeo.S = H + arcGeo.L * 0.6; // neighbours wait just off screen
    } else {
      arcGeo.L = Math.min(H / 1.5, vh * 0.46, ab.h * 1.5, 520);
      arcGeo.S = H - arcGeo.L * 0.47; // neighbours end inside the margin
    }
  }
  let arcSnapT;
  arcEl.addEventListener('wheel', (e) => {
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
    if (!d) return;
    e.preventDefault();
    arc.target += d / arcGeo.S;
    clearTimeout(arcSnapT);
    arcSnapT = setTimeout(() => { arc.target = Math.round(arc.target); }, 140);
  }, { passive: false });
  dragOn(arcEl, {
    start: () => { arc.held = true; },
    move: (dx) => { arc.pos -= dx / arcGeo.S; arc.target = arc.pos; },
    end: ({ moved, v, x }) => {
      arc.held = false;
      if (moved) { arc.target = Math.round(arc.pos - (v / arcGeo.S) * 7); return; }
      // a tap: bring the tapped shoe forward
      let best = null, bd = Infinity;
      for (const it of arc.items) {
        if (!it.a?.root.visible) continue;
        const sx = projectX(it.a.root.position);
        if (Math.abs(sx - x) < bd) { bd = Math.abs(sx - x); best = it; }
      }
      if (best && Math.abs(best.d) > 0.5 && bd < arcGeo.L * 0.5) goArc(best.i);
    },
  });
  const tmpV = new Vector3();
  const projectX = (p) => { tmpV.copy(p).project(camera); return (tmpV.x + 1) * 0.5 * vw; };
  function goArc(i) {
    const base = Math.round(arc.target);
    arc.target = base + wrap(i - base, arc.n);
  }
  function arcPose(it, centre, dt, t) {
    const d = wrap(it.i - arc.pos, arc.n);
    it.d = d;
    const th = d * ARC_STEP;
    const frontLen = lenAt(arcGeo.L);
    const R = lenAt(arcGeo.S) / Math.sin(ARC_STEP);
    const w = clamp01(1 - Math.abs(d));
    it.spin += dt * 0.45 * w * w;
    // shoes beyond the ones that fit shrink away instead of hanging off the edge
    const vis = arcGeo.single ? clamp01((1.2 - Math.abs(d)) / 0.45) : clamp01((1.55 - Math.abs(d)) / 0.4);
    it.vis = vis;
    return {
      x: centre[0] + Math.sin(th) * R,
      y: centre[1] + Math.sin(t * 1.2 + it.i * 1.9) * frontLen * 0.025,
      z: (Math.cos(th) - 1) * R,
      len: frontLen * (1 - Math.min(Math.abs(d), 2) * 0.06) * Math.max(0.001, smooth(vis)),
      rx: 0.28, ry: -0.6 + th * 0.85 + it.spin, rz: 0.1,
      float: 0.16, shade: 0.24 * (1 - Math.min(1, Math.abs(d) * 0.5)) * vis,
    };
  }

  // ---------- wall ----------
  const wall = { items: [], pan: 0, target: 0, held: false, focus: null, f: 0, show: true, loaded: false, order: [], hover: null };
  const wallEl = $('[data-wall-drag]');
  const labelEls = new Map([...document.querySelectorAll('[data-w-label]')].map((el) => [el.dataset.wLabel, el]));
  let cellPx = 260, maxPan = 0;
  products.forEach((p, i) => {
    const mat = new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    const mesh = new Mesh(new PlaneGeometry(1, 1), mat);
    mesh.visible = false; mesh.userData.id = p.id;
    scene.add(mesh);
    const shadow = makeShadow();
    shadow.visible = false;
    wall.items.push({ p, i, mesh, mat, shadow, aspect: 0.66, ready: false, on: true, cur: null, label: labelEls.get(p.id) });
  });
  wall.order = wall.items.slice();
  dragOn(wallEl, {
    start: () => { wall.held = true; },
    move: (dx) => {
      const over = wall.target > 0 || wall.target < -maxPan ? 0.35 : 1;
      wall.target += dx * over; wall.pan = wall.target;
    },
    end: ({ moved, v, x, y }) => {
      wall.held = false;
      if (moved) { wall.target = snapPan(wall.target + v * 14); return; }
      const hit = pick(x, y);
      onWallPick(hit ? hit.p.id : null);
    },
  });
  wallEl.addEventListener('wheel', (e) => {
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
    if (!d || wall.focus) return;
    e.preventDefault();
    wall.target = Math.max(-maxPan, Math.min(0, wall.target - d));
    clearTimeout(wallSnapT);
    wallSnapT = setTimeout(() => { wall.target = snapPan(wall.target); }, 160);
  }, { passive: false });
  let wallSnapT;
  // at rest the wall always shows whole columns: it snaps to a column edge
  const snapPan = (v) => Math.max(-maxPan, Math.min(0, Math.round(v / colPx) * colPx));
  const track = $('[data-w-track]');
  const thumb = track?.querySelector('i');
  const prevBtn = $('[data-w-prev]'), nextBtn = $('[data-w-next]');
  let colPx = 300;
  let perView = 1;
  const wallStep = (dir) => { wall.target = snapPan(wall.target - dir * colPx * Math.max(1, perView - 1)); };
  prevBtn?.addEventListener('click', () => wallStep(-1));
  nextBtn?.addEventListener('click', () => wallStep(1));
  const ray = new Raycaster(), ndc = new Vector2();
  function pick(x, y) {
    ndc.set((x / vw) * 2 - 1, -(y / vh) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const meshes = wall.items.filter((it) => it.mesh.visible && it.on && it.mat.opacity > 0.3).map((it) => it.mesh);
    const hit = ray.intersectObjects(meshes, false)[0];
    return hit ? wall.items.find((it) => it.mesh === hit.object) : null;
  }
  function loadWall() {
    if (wall.loaded) return; wall.loaded = true;
    const tl = new TextureLoader();
    for (const it of wall.items) {
      const url = it.p.image.startsWith('poster:') ? `/posters/${it.p.image.slice(7)}${phone ? '-sm' : ''}.webp` : `/products/${it.p.image}${phone ? '-sm' : ''}.webp`;
      tl.load(url, (tex) => {
        tex.colorSpace = SRGBColorSpace;
        tex.anisotropy = 4;
        it.mat.map = tex; it.mat.needsUpdate = true;
        it.aspect = tex.image.height / tex.image.width;
        it.ready = true;
      });
    }
  }

  // ---------- sections in view (the loop only runs while one is) ----------
  const near = { hero: true, piece: false, arc: false, wall: false };
  const io = new IntersectionObserver((es) => {
    for (const e of es) near[e.target.dataset.worldSec] = e.isIntersecting;
    if (near.arc) loadArc();
    if (near.wall) loadWall();
    const any = near.hero || near.piece || near.arc || (near.wall && wall.show);
    canvas.classList.toggle('off', !any);
    if (any) wake(); else { running = false; renderer.clear(); }
  }, { rootMargin: '60% 0px 60% 0px' });
  Object.values(secEl).forEach((el) => el && io.observe(el));

  // ---------- loading ----------
  async function setVariant(root, piece, name) {
    if (name && root.userData.variants) await root.userData.variants.select(name);
  }
  loadShoe(heroPiece, phone).then(async (root) => {
    await setVariant(root, heroPiece, heroPiece.variants[0].name);
    hero = actor(root);
    arc.items[heroIndex].a = hero; // the hero shoe *is* its slot in the arc
    onReady?.();
    // then the shoes drifting behind it
    floaterIds.forEach((id, i) => {
      const p = pieceById.get(id);
      loadShoe(p, phone).then(async (r) => { await setVariant(r, p, p.variants[0].name); floaters[i] = actor(r); }).catch(() => {});
    });
  }).catch((e) => onFail?.(e));
  function loadArc() {
    if (arc.loaded) return; arc.loaded = true;
    arc.items.forEach((it) => {
      if (it.i === heroIndex) return;
      loadShoe(it.piece, phone).then(async (r) => { await setVariant(r, it.piece, it.piece.variants[0].name); it.a = actor(r); }).catch(() => {});
    });
  }

  // ---------- the frame ----------
  let t = 0;
  function update(dt) {
    t += dt;
    ptr.x = damp(ptr.x, ptr.tx, 4, dt); ptr.y = damp(ptr.y, ptr.ty, 4, dt);

    // read every box first
    const hb = box(anchorEl('hero')), pb = box(anchorEl('piece')), ab = box(anchorEl('arc'));
    const ps = secEl.piece.getBoundingClientRect(), as = secEl.arc.getBoundingClientRect();
    const fb = floaterIds.map((_, i) => box(anchorEl(`float-${i}`)));
    const wb = near.wall ? box(anchorEl('wall')) : null;

    const h = clamp01(1 - ps.top / vh); // hero → piece flight
    const p = clamp01(-ps.top / Math.max(1, ps.height - vh)); // turns inside the piece section
    const a = clamp01(1 - as.top / vh); // piece → arc landing

    // ----- arc state -----
    layoutArc(ab);
    if (!arc.held) arc.pos = damp(arc.pos, arc.target, 7, dt);
    const idx = mod(Math.round(arc.pos), arc.n);
    if (idx !== arc.last) { arc.last = idx; onArc?.(idx); }
    const arcCentre = toWorld(ab.x, ab.y);
    const arcVisible = near.arc || a > 0;

    // ----- hero shoe -----
    if (hero) {
      if (!heroSpin.held) { heroSpin.a += heroSpin.v * dt; heroSpin.v = damp(heroSpin.v, 0, 2.2, dt); heroSpin.a = damp(heroSpin.a, Math.round(heroSpin.a / TAU) * TAU, heroSpin.v ? 0.4 : 1.2, dt); }
      const hw = toWorld(hb.x, hb.y);
      const heroPose = {
        x: hw[0], y: hw[1] + Math.sin(t * 1.3) * lenAt(hb.w) * 0.02, z: 0,
        len: lenAt(Math.min(hb.w, hb.h * 1.7) * 0.92),
        rx: 0.34 + ptr.y * 0.18, ry: -0.55 + ptr.x * 0.38 + Math.sin(t * 0.5) * 0.08 + heroSpin.a, rz: 0.1 + Math.sin(t * 0.7) * 0.03,
        float: 0.2, shade: 0.2,
      };
      const pw = toWorld(pb.x, pb.y);
      const sp = stepPose(p);
      const piecePose = {
        x: pw[0], y: pw[1] + Math.sin(t * 1.1) * lenAt(pb.w) * 0.015, z: 0,
        len: lenAt(Math.min(pb.w, pb.h * 1.6) * 0.9), ...sp, float: 0.22, shade: 0.18,
      };
      const eh = ease(h), ea = ease(a);
      const mix = (k) => lerp(heroPose[k], piecePose[k], eh);
      let pose = { x: mix('x'), y: mix('y'), z: mix('z'), len: mix('len'), rx: mix('rx'), ry: mix('ry') + eh * TAU, rz: mix('rz'), float: 0.2, shade: lerp(0.2, 0.18, eh) };
      // one full turn and a lift while it flies across
      pose.z += Math.sin(eh * Math.PI) * 2.2;
      if (a > 0) {
        const slot = arcPose(arc.items[heroIndex], arcCentre, dt, t);
        const m = (k) => lerp(pose[k], slot[k], ea);
        pose = { x: m('x'), y: m('y'), z: m('z') + Math.sin(ea * Math.PI) * 1.6, len: m('len'), rx: m('rx'), ry: m('ry') - ea * TAU, rz: m('rz'), float: slot.float, shade: m('shade') };
      }
      const hidden = a >= 0.999 && (arc.items[heroIndex].vis ?? 1) < 0.01;
      show(hero, (near.hero || near.piece || arcVisible) && !hidden);
      apply(hero, pose, dt, 10);
    }

    // ----- floaters -----
    floaters.forEach((f, i) => {
      if (!f) return;
      const b = fb[i];
      show(f, near.hero && b.bottom > -b.h);
      const z = DEPTH[i] ?? -3;
      const lift = -Math.max(0, -hb.top) * 0.35 * (i + 1); // they leave faster than the page
      const w = toWorld(b.x - ptr.x * 24 * (1 + i * 0.4), b.y + lift - ptr.y * 14, z);
      apply(f, {
        x: w[0], y: w[1] + Math.sin(t * (0.9 + i * 0.2) + i * 2) * lenAt(b.w, z) * 0.05, z,
        len: lenAt(b.w, z) * 0.9,
        rx: 0.3 + Math.sin(t * 0.4 + i) * 0.25, ry: t * 0.24 * (i % 2 ? 1 : -1) + i * 1.7, rz: Math.sin(t * 0.33 + i * 2) * 0.18,
        float: 0.3, shade: 0.12,
      }, dt, 8);
    });

    // ----- arc pieces -----
    for (const it of arc.items) {
      if (it.i === heroIndex || !it.a) continue;
      const pose = arcPose(it, arcCentre, dt, t);
      show(it.a, arcVisible && (it.vis ?? 0) > 0.01 && a > 0.02);
      apply(it.a, pose, dt, 12);
    }

    // ----- wall -----
    updateWall(dt, wb);
  }

  function updateWall(dt, wb) {
    const live = wb && wall.show;
    for (const it of wall.items) { it.mesh.visible = !!live && it.ready; it.shadow.visible = !!live && it.ready; }
    if (!live) { for (const it of wall.items) if (it.label) it.label.style.opacity = '0'; return; }
    wall.f = damp(wall.f, wall.focus ? 1 : 0, 6, dt);
    // Every pair gets the same cell: a picture box with its label under it, two rows that
    // always fit inside the stage. The picture is fitted into its box whatever its shape.
    const shown = wall.order.filter((it) => it.on);
    const rows = 2, cols = Math.max(1, Math.ceil(shown.length / rows));
    const LABEL = phone ? 46 : 50;
    const rowH = wb.h / rows;
    const imgH = Math.max(80, rowH - LABEL - 14);
    const want = Math.min(phone ? vw * 0.44 : Math.max(200, vw / 4.8), imgH * 1.5, 360) * 1.06;
    const margin = phone ? 14 : Math.max(24, vw * 0.04);
    const view = vw - margin * 2;
    perView = Math.max(1, Math.round(view / want));
    const colW = view / perView; // a whole number of columns fills the width exactly
    cellPx = colW / 1.06;
    colPx = colW;
    const total = cols * colW;
    maxPan = Math.max(0, total - view);
    const start = margin + colW / 2 + Math.max(0, (view - total) / 2);
    if (!wall.held) {
      if (wall.target > 0) wall.target = damp(wall.target, 0, 10, dt);
      if (wall.target < -maxPan) wall.target = damp(wall.target, -maxPan, 10, dt);
      wall.pan = damp(wall.pan, wall.target, 8, dt);
    }
    if (thumb) {
      const frac = Math.min(1, view / total), pos = maxPan ? -wall.pan / maxPan : 0;
      thumb.style.transform = `translateX(${(clamp01(pos) * (1 - frac) * 100 / frac).toFixed(2)}%) scaleX(1)`;
      thumb.style.width = `${(frac * 100).toFixed(2)}%`;
      track.parentElement.toggleAttribute('data-static', maxPan < 2);
      prevBtn.disabled = wall.target >= -2;
      nextBtn.disabled = wall.target <= -maxPan + 2;
    }
    const halfW = lenAt(vw / 2);
    const k = 1.1 / (halfW * halfW); // curve: the wall bends away toward the edges

    // hover lift (fine pointers, nothing held or focused)
    let hover = null;
    if (!wall.held && !wall.focus && ptr.cx >= 0 && ptr.cy > wb.top && ptr.cy < wb.bottom) hover = pick(ptr.cx, ptr.cy);
    wallEl.style.cursor = hover ? 'pointer' : '';

    const f = ease(wall.f);
    for (const it of wall.items) {
      const slot = shown.indexOf(it);
      const on = slot >= 0;
      const c = on ? Math.floor(slot / rows) : 0, r = on ? slot % rows : 0;
      const sx = start + c * colW + wall.pan;
      const rowTop = wb.top + r * rowH;
      const sy = rowTop + 6 + imgH / 2;
      // pairs near the window edge fade out rather than being cut off
      const edge = clamp01(1 + (Math.min(sx, vw - sx) - margin - colW / 2 + 2) / (colW * 0.35));
      let [x, y] = toWorld(sx, sy);
      const ly = toWorld(sx, rowTop + 6 + imgH + 6)[1]; // label line, the same for every pair in a row
      let z = -k * x * x;
      let w = lenAt(Math.min(cellPx * 0.92, imgH / it.aspect));
      let ry = Math.atan(2 * k * x) * 0.9, rx = 0;
      const bob = Math.sin(t * 1.1 + it.i * 1.7);
      y += bob * lenAt(5);
      let rz = Math.sin(t * 0.7 + it.i) * 0.02;
      if (hover === it) {
        z += 0.45; w *= 1.06;
        const hx = (ptr.cx - sx) / cellPx, hy = (ptr.cy - sy) / cellPx;
        ry += hx * 0.5; rx += hy * 0.35;
      }
      let op = on ? edge : 0;
      if (wall.focus) {
        if (it.p.id === wall.focus) {
          const fx = phone ? vw / 2 : vw * 0.34, fy = phone ? vh * 0.3 : vh * 0.5;
          const fw = phone ? Math.min(vw * 0.86, vh * 0.5) : Math.min(vw * 0.44, vh * 0.85);
          const fz = 1.2;
          const [X, Y] = toWorld(fx, fy, fz);
          x = lerp(x, X, f); y = lerp(y, Y + Math.sin(t * 1.4) * lenAt(8, fz), f); z = lerp(z, fz, f);
          const fh = phone ? vh * 0.34 : vh * 0.68;
          w = lerp(w, Math.min(lenAt(fw, fz), lenAt(fh, fz) / it.aspect), f);
          ry = lerp(ry, Math.sin(t * 0.6) * 0.14, f); rx = lerp(rx, Math.sin(t * 0.5) * 0.06, f); rz = lerp(rz, -0.06, f);
        } else { op *= lerp(1, 0.06, f); z -= f * 1.2; }
      } else if (wall.f > 0.01 && it.p.id !== wall.last) { op *= lerp(1, 0.06, f); z -= f * 1.2; }
      const cur = it.cur ?? (it.cur = { x, y, z, w, rx, ry, rz, op: 0, ly });
      const L = wall.held ? 30 : 10;
      cur.x = damp(cur.x, x, L, dt); cur.y = damp(cur.y, y, L, dt); cur.z = damp(cur.z, z, 9, dt); cur.w = damp(cur.w, w, 9, dt);
      cur.rx = damp(cur.rx, rx, 8, dt); cur.ry = damp(cur.ry, ry, 8, dt); cur.rz = damp(cur.rz, rz, 8, dt);
      cur.op = damp(cur.op, it.ready ? op : 0, 7, dt);
      cur.ly = damp(cur.ly, ly, L, dt);
      const hgt = cur.w * it.aspect;
      it.mesh.position.set(cur.x, cur.y, cur.z);
      it.mesh.rotation.set(cur.rx, cur.ry, cur.rz);
      it.mesh.scale.set(cur.w, hgt, 1);
      it.mat.opacity = cur.op;
      it.mesh.renderOrder = it.p.id === wall.focus ? 2 : 1;
      it.shadow.position.set(cur.x, cur.y - hgt * 0.5 - cur.w * (0.08 + bob * 0.015), cur.z - 0.1);
      it.shadow.scale.set(cur.w * 0.8, cur.w * 0.8, 1);
      it.shadow.material.opacity = 0.2 * cur.op * (1 - 0.3 * (bob * 0.5 + 0.5));
      // label under the pair, placed on screen
      if (it.label) {
        tmpV.set(cur.x, cur.ly, cur.z).project(camera);
        const lx = (tmpV.x + 1) * 0.5 * vw, ly = (1 - tmpV.y) * 0.5 * vh;
        const lop = (it.ready ? 1 : 0) * Math.min(cur.op, edge) * (1 - f) * (on ? 1 : 0);
        it.label.style.transform = `translate3d(${lx.toFixed(1)}px, ${ly.toFixed(1)}px, 0) translateX(-50%)`;
        it.label.style.opacity = lop.toFixed(2);
        it.label.tabIndex = lop > 0.5 ? 0 : -1;
        it.label.style.pointerEvents = lop > 0.5 ? 'auto' : 'none';
      }
    }
  }

  // ---------- loop ----------
  let running = false, last = 0, acc = 0, frames = 0;
  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    update(dt);
    hoverShoes();
    renderer.render(scene, camera);
    // if frames are slow, render fewer pixels
    acc += dt; frames++;
    if (frames === 60) {
      if (acc / 60 > 1 / 32 && dpr > 1) { dpr = Math.max(1, dpr - 0.25); renderer.setPixelRatio(dpr); resize(); }
      acc = 0; frames = 0;
    }
  }
  function wake() {
    if (running || document.hidden) return;
    running = true; last = performance.now() - 16; frame(performance.now()); // draw now, so a stale frame never shows
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) running = false; else wake(); });
  wake();

  return {
    arcGo: goArc,
    arcStep: (d) => goArc(mod(Math.round(arc.target) + d, arc.n)),
    async arcVariant(i, name) { const it = arc.items[i]; if (it?.a) await setVariant(it.a.root, it.piece, name); },
    wallFocus(id) { if (id) wall.last = id; wall.focus = id; },
    wallFilter(ids) { const set = new Set(ids); for (const it of wall.items) it.on = set.has(it.p.id); wall.target = 0; },
    wallShow(on) { wall.show = on; canvas.classList.toggle('off', !(near.hero || near.piece || near.arc || (near.wall && on))); if (on) wake(); },
    get arcIndex() { return mod(Math.round(arc.target), arc.n); },
    get motion() { return actors.map((x) => +(Math.abs(x.kick.v) + Math.abs(x.kick.hv)).toFixed(2)); }, // for tests
  };
}