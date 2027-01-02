import * as T from '../../../guides/equinox/vendor/three.js';
const { OrbitControls } = T;

const $ = id => document.getElementById(id);
const res = async name => { const r = await fetch(new URL(name, import.meta.url)); if (!r.ok) throw Error(name + ' ' + r.status); return r; };

const view = $('viewport');
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(36, 1, .5, 4000);
const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.outputColorSpace = T.SRGBColorSpace;
view.appendChild(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.minDistance = 15; controls.maxDistance = 1200;
scene.add(new T.HemisphereLight(0xeaf3ff, 0x6d7a84, 1.6));
for (const [x, y, z, p] of [[-120, 260, 160, 1.8], [180, 120, -180, 1], [0, -260, 60, 1.3]]) { const l = new T.DirectionalLight(0xffffff, p); l.position.set(x, y, z); scene.add(l); }

const amber = new T.Color(0xffb347), black = new T.Color(0);
const material = (color, kind, flat = false) => new T.MeshStandardMaterial({ color, flatShading: flat, roughness: kind === 'metal' ? .35 : kind === 'pcb' ? .8 : .6, metalness: kind === 'metal' ? .75 : .05, side: T.DoubleSide, transparent: true });

// ---------------------------------------------------------------- model
// Fusion case frame (STEP x, y, z -> three x, z, -y). The two halves interlock in the source data, so the right
// half is drawn GAP mm further right to keep them apart on screen.
const GAP = 34;
const world = new T.Group(); scene.add(world);
const sides = { L: new T.Group(), R: new T.Group() };
sides.R.position.x = GAP; world.add(sides.L, sides.R);
world.position.set(-(180 + GAP / 2), 0, -55);
const parts = {};   // ref -> { holder, meshes, illustrative }
const sideOf = ref => /_R$/.test(ref) || ref === 'J5' ? 'R' : 'L';
function holder(ref, side = sideOf(ref)) {
  if (!parts[ref]) { const g = new T.Group(); sides[side].add(g); parts[ref] = { holder: g, meshes: [] }; }
  return parts[ref];
}
const templates = {}; // TPL_* -> [{ geo, color, kind }]

// Board and accessories come from the 3D guide of the current case; the new case and its trackball module have their own files.
const KEEP = ['PCB_', 'SMD_', 'U2', 'J5', 'RST_', 'XIAO_', 'PWR_', 'BOOST_', 'BAT_', 'DIAL', 'PSW_', 'COVER_', 'TPL_'];
async function loadFile(base, keep, flat) {
  const [meta, packed] = await Promise.all([res(base + '.json').then(r => r.json()), res(base + '.bin.gz')]);
  const raw = await packed.arrayBuffer(), head = new Uint8Array(raw, 0, 2);
  const data = head[0] === 31 && head[1] === 139 ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : raw;
  for (const item of meta) {
    if (keep && !keep.some(p => item.ref.startsWith(p))) continue;
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(new Float32Array(data, item.offset, item.vertices * 3), 3));
    geo.setIndex(new T.BufferAttribute(new Uint32Array(data, item.offset + item.vertices * 12, item.indices), 1));
    if (item.ref === 'DIAL') geo.translate(0, .7, 0);      // sits on the 1.5 mm plate
    geo.computeVertexNormals();
    const color = new T.Color(...item.color);
    if (item.ref.startsWith('TPL_')) { (templates[item.ref] ||= []).push({ geo, color, kind: item.kind }); continue; }
    const p = holder(item.ref), m = new T.Mesh(geo, material(color, item.kind, flat));
    p.holder.add(m); p.meshes.push(m);
  }
}
const loadMeshes = () => Promise.all([loadFile('../../../guides/equinox/assets/equinox-mesh', KEEP, false), loadFile('case-mesh', null, true), loadFile('module-mesh', null, false)]);

// Switches, sockets and stabilizers are placed per layout from keys.json.
let keys = null;
function placeKeys(layout) {
  for (const ref of ['SWITCH', 'SOCKET', 'STAB']) for (const s of 'LR') {
    const id = ref + '_' + s;
    if (parts[id]) { parts[id].holder.removeFromParent(); for (const m of parts[id].meshes) m.material.dispose(); delete parts[id]; }
  }
  for (const s of 'LR') for (const k of keys[layout + s]) {
    const put = (ref, tpl, extra = {}) => {
      const p = holder(ref + '_' + s, s); p.illustrative = ref !== 'SWITCH';
      const g = new T.Group(); g.position.set(k.x, extra.y || 0, -k.y); g.rotation.y = T.MathUtils.degToRad(k.rot + (k.flip ? 180 : 0) + (extra.turn || 0));
      for (const t of templates[tpl]) { const m = new T.Mesh(t.geo, material(t.color, t.kind)); g.add(m); p.meshes.push(m); }
      p.holder.add(g);
    };
    put('SWITCH', 'TPL_SWITCH', { y: 2.1 });
    put('SOCKET', 'TPL_SOCKET');
    const stab = s === 'L' ? k.w >= 2 : k.w === 2;
    if (stab) put('STAB', 'TPL_STAB');
    if (k.h >= 2) put('STAB', 'TPL_STAB', { turn: 90 });
  }
}

// ---------------------------------------------------------------- chapters
const PCB = ['PCB_', 'SMD_', 'U2', 'J5', 'RST_', 'XIAO_', 'PWR_', 'BOOST_', 'BAT_', 'SOCKET_', 'STAB_'];
const BASE = ['N_BOTTOM_', 'N_LID_'], IN = [...BASE, 'N_MAG_', ...PCB, 'MODULE'];
const CAPS = ['N_CAP_', 'N_CLIP_', 'PSW_', 'N_RBTN_'], COVERS = ['DIAL', 'N_COVER_', 'N_SMALL_'];
// offsets [x, y, z] at the start of a step; `out` = away from the other half (L -x, R +x)
const STACK = { N_LID_: 22, PCB_: 48, SMD_: 48, U2: 48, J5: 48, RST_: 48, XIAO_: 48, PWR_: 48, BOOST_: 48, BAT_: 48, SOCKET_: 48, STAB_: 48, MODULE: 70,
  N_PLATE_: 78, N_CAP_: 108, N_CLIP_: 108, PSW_: 96, N_RBTN_: 96, DIAL: 102, N_COVER_: 122, N_SMALL_: 122, SWITCH_: 142 };
// trackball module taken apart
const EXPLODE = { MODULE_BODY: [0, 20, 0], MODULE_PTFE: [0, 32, 0], MODULE_BALL: [0, 44, 0], MODULE_RING: [0, 58, 0], MODULE_BOLTTOP: [0, 68, 0], MODULE_BOLTLOW: [0, -14, 0], MODULE_COVERA: [16, 0, 0], MODULE_COVERB: [0, 0, -12] };
const C = {
  intro: { label: '新しいケース', refs: [], view: 'whole', note: '組み上がった状態です。ドラッグで回転、ホイール・ピンチで拡大できます。' },
  kit: { label: '部品の重なり方', refs: [], move: 'stack', view: 'whole', note: '下から、ボトムと床のふた、基板、金属プレート、キャップとカバー、スイッチの順に重なります。つまみを動かすと分解・組み立てできます。' },
  lid: { label: '床のふた（黄色）', refs: ['N_LID_'], only: BASE, move: 'drop', view: 'whole', note: '溝の上にふたを載せて接着します。左は2枚、右は1枚です。' },
  clip: { label: 'つめ（オレンジ）', refs: ['N_CLIP_', 'N_SMALL_'], only: ['N_CAP_', 'N_CLIP_', 'N_COVER_', 'N_SMALL_'], move: 'clips', view: 'bottom', note: '裏側から見た図です。キャップのつめは左右の外側から、ダイヤルカバーのつめは奥から、FFCカバーのつめはトラックボール側から溝に入れます。' },
  magnet: { label: 'マグネット 3×6 mm', refs: ['N_MAG_'], only: [...BASE, 'N_MAG_'], move: 'side', view: 'whole', note: 'ボトムの左右の外側面から、片側2個ずつ横向きに入れます。' },
  knob: { label: 'ノブ', refs: ['DIAL'], only: ['DIAL'], move: 'none', view: 'detail', note: '取り付け部品の中央の穴に、裏からねじを通してノブを留めます。ねじは締め切りません。' },
  module: { label: 'トラックボールモジュール', refs: ['MODULE'], only: ['MODULE'], move: 'explode', view: 'detail', note: 'センサー基板をホルダー2個で挟み、PTFEチューブを入れたボール受けを重ねて裏からねじ止め。ボールを載せ、カバーをねじで留めます。FFCケーブルは表示していません。' },
  board: { label: '基板 · トラックボールモジュール', refs: [...PCB, 'MODULE'], only: IN, move: 'drop', view: 'front', note: 'どちらも真上から下ろします。FFCケーブルは、実際の通り道を確認できていないため表示していません。' },
  plate: { label: '金属プレート', refs: ['N_PLATE_'], only: [...IN, 'N_PLATE_'], move: 'plate', view: 'plate', note: '手前を先に差し込み、奥を下ろし、最後に少し奥へ戻します。' },
  cap: { label: 'キャップ · 操作部品', refs: CAPS, only: [...IN, 'N_PLATE_', ...CAPS], move: 'drop', view: 'whole', note: '操作部品を裏から入れたキャップを、真上から押し込みます。' },
  cover: { label: 'ノブ · ダイヤルカバー · FFCカバー', refs: COVERS, only: [...IN, 'N_PLATE_', ...CAPS, ...COVERS], move: 'covers', view: 'whole', note: '左はノブを置いてからダイヤルカバー、右はFFCカバーをはめます。' },
  switch: { label: 'キースイッチ', refs: ['SWITCH_'], hide: ['COVER_'], move: 'drop', view: 'whole', note: 'プレートの上からソケットへ差し込みます。配列は上のボタンで切り替わります。' },
  battery: { label: 'バッテリーカバー', refs: ['COVER_'], move: 'side', view: 'whole', note: '電池を入れてから、左右の外側からカバーを合わせます。' },
  done: { label: '完成', refs: [], view: 'whole', note: '組み上がった状態です。キーキャップは表示していません。' },
};

const match = (ref, list) => list.some(p => ref.startsWith(p));
let chapter = 'intro', t = 1, playing = false, last = 0, dim = true, layout = 'US';

function frame(mode) {
  const c = C[chapter];
  world.updateMatrixWorld(true);
  const target = new T.Box3();
  if (!['whole', 'front', 'plate'].includes(mode) && c.refs.length)
    for (const [ref, p] of Object.entries(parts)) if (match(ref, c.refs) && p.holder.visible) for (const m of p.meshes) target.expandByObject(m);
  if (target.isEmpty()) for (const p of Object.values(parts)) if (p.holder.visible) target.expandByObject(p.holder);
  const center = target.getCenter(new T.Vector3());
  const radius = Math.max(target.getBoundingSphere(new T.Sphere()).radius, 14) * (['whole', 'front', 'plate'].includes(mode) || (mode === 'bottom' && chapter === 'clip') ? Math.max(.74, .96 / Math.max(1, camera.aspect)) : 1.25);
  const half = T.MathUtils.degToRad(camera.fov / 2), fit = Math.min(half, Math.atan(Math.tan(half) * camera.aspect));
  controls.target.copy(center);
  const dir = { whole: [0, 1, .62], detail: [.2, 1, .75], top: [0, 1, .001], bottom: [.15, -1, .45], front: [.25, .8, 1], plate: [-.75, .55, .8], side: [1, .4, .35] }[mode] || [.2, 1, .7];
  camera.position.copy(center).add(new T.Vector3(...dir).normalize().multiplyScalar(radius / Math.sin(fit)));
  controls.update(); invalidate();
}

const lerp = (a, b, k) => a + (b - a) * k, phase = (a, b) => T.MathUtils.smoothstep(t, a, b);
function apply() {
  const c = C[chapter], k = 1 - phase(0, 1);
  for (const [ref, p] of Object.entries(parts)) {
    const focus = match(ref, c.refs), h = p.holder, out = sideOf(ref) === 'L' ? -1 : 1;
    h.visible = !(c.only && !match(ref, c.only)) && !(c.hide && match(ref, c.hide));
    h.position.set(0, 0, 0); h.quaternion.identity();
    if (c.move === 'stack') { const e = Object.entries(STACK).find(([pre]) => ref.startsWith(pre)); if (e) h.position.y = e[1] * k; if (ref.startsWith('COVER_')) h.position.x = out * 45 * k; if (ref.startsWith('N_MAG_')) h.position.x = out * 20 * k; }
    else if (!focus) { /* stays in place */ }
    else if (c.move === 'explode') { const e = Object.entries(EXPLODE).find(([pre]) => ref.startsWith(pre)); if (e) h.position.fromArray(e[1]).multiplyScalar(k); }
    else if (c.move === 'drop') h.position.y = 38 * k;
    else if (c.move === 'side') h.position.x = out * 34 * k;
    else if (c.move === 'clips') { if (ref === 'N_SMALL_L') h.position.z = -26 * k; else if (ref === 'N_SMALL_R') h.position.x = -26 * k; else h.position.x = out * 28 * k; }
    else if (c.move === 'covers') h.position.y = 40 * (1 - (ref === 'DIAL' ? phase(0, .5) : phase(.45, 1)));
    else if (c.move === 'plate') {                            // front edge in, rear edge down, then 0.45 mm back
      const s1 = phase(0, .5), s2 = phase(.5, .85), s3 = phase(.88, 1), pv = new T.Vector3(180, 2.8, 108.5);
      const q = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), T.MathUtils.degToRad(lerp(lerp(9, 5, s1), 0, s2)));
      h.quaternion.copy(q); h.position.copy(pv).sub(pv.clone().applyQuaternion(q));
      h.position.y += 34 * (1 - s1); h.position.z += lerp(lerp(-12, .45, s1), 0, s3);
    }
    for (const m of p.meshes) {
      const fade = dim && c.refs.length && !focus;
      const glow = focus && c.move !== 'explode';
      m.material.opacity = fade ? .2 : 1;
      m.material.depthWrite = !fade;
      m.material.emissive.copy(glow ? amber : black).multiplyScalar(glow ? .2 : 0);
    }
  }
  $('timeline').value = String(Math.round(t * 1000));
  $('progress').textContent = c.move && c.move !== 'none' ? Math.round(t * 100) + '%' : '';
  invalidate();
}

function choose(id) {
  if (!C[id]) id = 'done';
  chapter = id; playing = false; $('play').textContent = '再生';
  const c = C[id], animated = c.move && c.move !== 'none';
  t = animated ? 0 : 1;
  for (const el of ['play', 'restart', 'timeline', 'progress']) $(el).hidden = !animated;
  $('badgeRef').textContent = c.label;
  $('detail').textContent = c.note;
  $('modelType').textContent = '新ケースの設計データから表示';
  apply(); frame(c.view);
  if (animated) { playing = true; $('play').textContent = '一時停止'; last = performance.now(); invalidate(); }
}

function resize() { const w = view.clientWidth, h = view.clientHeight; if (!w || !h) return; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); invalidate(); }
new ResizeObserver(resize).observe(view);
let pending = false;
function invalidate() { if (!pending) { pending = true; requestAnimationFrame(loop); } }
function loop(ms) {
  pending = false;
  if (playing) { t = Math.min(1, t + Math.min(ms - last, 50) / (C[chapter].move === 'plate' ? 5200 : 2800)); last = ms; apply(); if (t >= 1) { playing = false; $('play').textContent = '再生'; } else invalidate(); }
  controls.update(); renderer.render(scene, camera);
}
controls.addEventListener('change', invalidate);

$('play').onclick = () => { if (t >= 1) t = 0; playing = !playing; last = performance.now(); $('play').textContent = playing ? '一時停止' : '再生'; invalidate(); };
$('restart').onclick = () => { t = 0; playing = true; last = performance.now(); $('play').textContent = '一時停止'; apply(); };
$('timeline').oninput = () => { playing = false; $('play').textContent = '再生'; t = $('timeline').value / 1000; apply(); };
$('focus').onclick = () => frame(C[chapter].view);
$('whole').onclick = () => frame('whole');
$('top').onclick = () => frame('top');
$('bottom').onclick = () => frame('bottom');
$('dim').onchange = () => { dim = $('dim').checked; apply(); };
document.addEventListener('guide-chapter', e => {
  const { id, variant } = e.detail, v = variant === 'jis' ? 'JIS' : 'US';
  if (v !== layout) { layout = v; placeKeys(layout); }
  choose(id);
});
document.addEventListener('guide-pause', () => { playing = false; $('play').textContent = '再生'; });

try {
  const [, k] = await Promise.all([loadMeshes(), res('keys.json').then(r => r.json())]);
  keys = k; placeKeys(layout);
  resize();
  $('status').textContent = '';
  document.body.dataset.ready = 'true';
  document.dispatchEvent(new Event('guide-ready'));
} catch (e) {
  $('status').textContent = '3Dを表示できません。WebGLに対応したブラウザーで開いてください。（' + e.message + '）';
  console.error(e);
}
