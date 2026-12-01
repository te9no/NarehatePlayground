import * as T from '../vendor/three.js';
const { OrbitControls } = T;

const $ = id => document.getElementById(id);
const res = async name => { const r = await fetch(new URL(name, import.meta.url)); if (!r.ok) throw Error(name + ' ' + r.status); return r; };

// Fold axis between the two PCBs (centre of the U102/U103 header pair) and
// the board gap set by the header's plastic spacer (2.5 mm).
const FOLD_X = -11.75, FOLD_Y = -1.25;

const view = $('viewport');
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(36, 1, .1, 2000);
const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.outputColorSpace = T.SRGBColorSpace;
view.appendChild(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.minDistance = 12; controls.maxDistance = 420;
scene.add(new T.HemisphereLight(0xeaf3ff, 0x6d7a84, 1.6));
for (const [x, y, z, p] of [[-60, 160, 80, 1.8], [90, 70, -90, 1], [0, -140, 30, 1.3]]) { const l = new T.DirectionalLight(0xffffff, p); l.position.set(x, y, z); scene.add(l); }

const world = new T.Group(); scene.add(world);
const mainGroup = new T.Group(); world.add(mainGroup);
const foldPivot = new T.Group(); foldPivot.position.set(FOLD_X, FOLD_Y, 0); world.add(foldPivot);
const keysGroup = new T.Group(); keysGroup.position.set(-FOLD_X, -FOLD_Y, 0); foldPivot.add(keysGroup);

const parts = {};   // ref -> { holder, meshes, home }
const amber = new T.Color(0xffb347);
function holder(ref, group) {
  if (!parts[ref]) { const g = new T.Group(); g.userData.ref = ref; (group === 'keys' ? keysGroup : mainGroup).add(g); parts[ref] = { holder: g, meshes: [] }; }
  return parts[ref];
}
function material(color, kind) {
  return new T.MeshStandardMaterial({ color, roughness: kind === 'metal' ? .35 : kind === 'pcb' ? .8 : .6, metalness: kind === 'metal' ? .8 : .05, side: T.DoubleSide, transparent: true });
}

// ---- illustrative parts that are not in the EasyEDA model ----
const S = { silver: 0xc9d0d6, tape: 0xd9a514, pin: 0xd8c27a, black: 0x15171a };
function addMesh(ref, group, geo, color, kind, pos, rot) {
  const p = holder(ref, group), m = new T.Mesh(geo, material(color, kind));
  if (pos) m.position.set(...pos); if (rot) m.rotation.set(...rot);
  p.holder.add(m); p.meshes.push(m); p.illustrative = true; return m;
}
// Battery contacts: Takachi IT-4SM (AAA minus, spring) at the XIAO end and IT-4SP (AAA plus) at the far end.
// Dimensions from the Takachi IT-series drawing: plate t0.3, IT-4SP W9 x H9.5 (contact 4 mm below the top),
// IT-4SM W9 x H11 (spring centre 5.5 mm below the top, free length 6, wire φ0.5), tab 3 wide x 6 long.
// Mounting (per the builder): each contact stands tab-up just inside the end of the main PCB's battery window,
// its lower edge on the taped 3-key PCB. The tab is bent into a コ shape over the window edge and pushed
// into the slot (y ≈ -13.5 / -67.6). Bend lengths are drawn to fit and are illustrative.
// three.js: X = x, Y = z, Z = -y.  Window centre x ≈ 0.1; window ends at y ≈ -15.3 / -66.2.
const BAT_X = 0.1, PCB_TOP = 1.6, PLATE_BOTTOM = -2.3;
const BAT_CENTER = PLATE_BOTTOM + 9.5 - 4;   // IT-4SP contact sits 4 mm from its tab-side edge
for (const [ref, z, slot, dir, h] of [['IT-4SM', 15.5, 13.5, 1, 11], ['IT-4SP', 66.0, 67.6, -1, 9.5]]) {
  const top = PLATE_BOTTOM + h, bend = top + .7;
  addMesh(ref, 'main', new T.BoxGeometry(9, h, .3), S.silver, 'metal', [BAT_X, PLATE_BOTTOM + h / 2, z]);
  // コ-shaped tab: up from the plate, across the window edge, down into the slot
  addMesh(ref, 'main', new T.BoxGeometry(3, .7, .3), S.silver, 'metal', [BAT_X, top + .35, z]);
  addMesh(ref, 'main', new T.BoxGeometry(3, .3, Math.abs(z - slot) + .3), S.silver, 'metal', [BAT_X, bend, (z + slot) / 2]);
  addMesh(ref, 'main', new T.BoxGeometry(3, bend + .3, .3), S.silver, 'metal', [BAT_X, (bend - .3) / 2, slot]);
  if (ref === 'IT-4SM') {
    const pts = []; for (let i = 0; i <= 160; i++) { const q = i / 160, a = q * Math.PI * 10, r = 3.3 - q * 1.6; pts.push(new T.Vector3(BAT_X + r * Math.cos(a), BAT_CENTER + r * Math.sin(a), z + dir * (.4 + q * 5.6))); }
    addMesh(ref, 'main', new T.TubeGeometry(new T.CatmullRomCurve3(pts), 320, .25, 6), S.silver, 'metal');
  } else {
    const dome = new T.SphereGeometry(2, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2); dome.scale(1, .6, 1);
    addMesh(ref, 'main', dome, S.silver, 'metal', [BAT_X, BAT_CENTER, z + dir * .15], [dir * Math.PI / 2, 0, 0]);
  }
}
// Insulating tape on the 3-key PCB under the lower edge of each contact (STEP z < 0 faces the main PCB once folded).
for (const z of [17, 64.5]) addMesh('TAPE', 'keys', new T.BoxGeometry(9, .2, 5), S.tape, 'plastic', [-23.6, -.12, z]);
// Support pins between the boards (holes at x = 8 on the main PCB).
for (const z of [31.8, 50.7]) addMesh('PINS', 'main', new T.CylinderGeometry(.32, .32, 11, 10), S.pin, 'metal', [8, -2.6, z]);

// ---- chapters ----
const C = {
  overview: { label: 'Madula', refs: [], board: true, fold: 0, view: 'whole', note: '右がメインPCB、左が3キーPCB。EasyEDAの基板データから表示しています。' },
  parts: { label: '部品の位置', refs: [], board: true, fold: 0, view: 'whole', note: 'ドラッグで回転、ホイール・ピンチで拡大。工程ごとに部品を強調します。' },
  xiao: { label: 'U101 · XIAO nRF52840', refs: ['U101'], move: 'drop', fold: 0, view: 'detail', hide: ['H4'], note: 'USB Type-Cは基板の外周側。対角2か所を仮止めしてから全周をはんだ付けします。' },
  pcba: { label: 'U105 · J4 · QL5 · RL5', refs: ['U105', 'J4', 'QL5', 'RL5'], move: 'none', fold: 0, view: 'bottom', note: 'XIAOの裏側にあるRGB LED（U105）とFFCコネクタ（J4）。実装済みなら追加のはんだ付けは不要です。H4はXIAOに重なる昇圧基板です。' },
  switches: { label: 'SW3〜SW5 · ULPキースイッチ', refs: ['SW3', 'SW4', 'SW5'], move: 'drop', fold: 0, view: 'detail', note: '3個を基板に密着させ、片側を仮止め→反対側→仮止め側の順に。最後に裏から中央パッドもはんだ付けします。' },
  power: { label: 'SW_BATL1 · 電源スイッチ', refs: ['SW_BATL1'], move: 'drop', fold: 0, view: 'detail', note: '外形と印字に合わせて差し込み、1か所を仮止めして傾きとつまみの動きを確認します。' },
  headers: { label: 'U102 · 基板接続用ピン', refs: ['U102', 'PINS'], move: 'rise', fold: 0, view: 'detail', note: 'はんだ付けはメインPCB側だけ。3キーPCBは位置合わせに使い、ここでは固定しません。' },
  battery: { label: '電池端子 · IT-4SM / IT-4SP', refs: ['IT-4SM', 'IT-4SP'], move: 'drop', fold: 0, view: 'detail', note: 'IT-4SM（マイナス・ばね）はXIAO寄り、IT-4SP（プラス）は反対側。足をコの字に曲げて窓の縁にかけ、スロットへはめ込みます。曲げの寸法は説明用です。' },
  stack: { label: '2枚を組み合わせる', refs: ['KEYS', 'SW3', 'SW4', 'SW5', 'U103', 'TAPE'], move: 'fold', fold: 1, view: 'front', board: true, note: '3キーPCBを裏返し、ピンをまっすぐ通してメインPCBの下に重ねます。キースイッチは外側を向きます。黄色は電池端子の足が当たる位置の絶縁テープです（説明用）。' },
  ffc: { label: 'J4 · FFCコネクタ', refs: ['J4'], move: 'none', fold: 1, view: 'bottom', note: '組み合わせた後も、J4はXIAO側の端から差し込めます。ラッチを開き、まっすぐ奥まで。' },
  done: { label: '完成状態', refs: [], board: true, fold: 1, view: 'whole', note: 'メインPCBの下に3キーPCBが重なった状態です。' },
};

let chapter = 'overview', t = 1, playing = false, last = 0, dim = true;

function bounds(refs) {
  const box = new T.Box3();
  world.updateMatrixWorld(true);
  for (const r of refs) if (parts[r]) for (const m of parts[r].meshes) box.expandByObject(m);
  if (box.isEmpty()) box.setFromObject(world);
  return box;
}
function frame(mode) {
  const c = C[chapter];
  const all = new T.Box3().setFromObject(world);
  const target = mode === 'whole' || mode === 'front' || !c.refs.length ? all : bounds(c.refs);
  const center = target.getCenter(new T.Vector3());
  const radius = Math.max(target.getBoundingSphere(new T.Sphere()).radius, 9) * (mode === 'whole' ? 1.05 : mode === 'front' ? .75 : 1.5);
  const half = T.MathUtils.degToRad(camera.fov / 2), fit = Math.min(half, Math.atan(Math.tan(half) * camera.aspect));
  const r = radius / Math.sin(fit) / 1.6;
  controls.target.copy(center);
  const dir = { whole: [0.15, 1, .75], detail: [.35, 1, .9], top: [0, 1, .001], bottom: [0, -1, .001], keysback: [.2, -1, .6], front: [.6, .55, 1] }[mode] || [.3, 1, .8];
  camera.up.set(0, 1, 0);
  camera.position.copy(center).add(new T.Vector3(...dir).normalize().multiplyScalar(r * 1.6));
  controls.update(); invalidate();
}

function apply() {
  const c = C[chapter];
  // fold state: chapters after stacking start folded; the stack chapter animates it.
  const fold = c.move === 'fold' ? T.MathUtils.smoothstep(t, 0, 1) : c.fold;
  foldPivot.rotation.z = Math.PI * fold;
  for (const [ref, p] of Object.entries(parts)) {
    const focus = c.refs.includes(ref) || (ref === 'KEYS' && c.move === 'fold') || (ref === 'MAIN' && false);
    p.holder.visible = !(c.hide || []).includes(ref);
    p.holder.position.set(0, 0, 0);
    if (focus && c.move !== 'fold' && c.move !== 'none') {
      const k = 1 - T.MathUtils.smoothstep(t, 0, 1);
      const back = parts[ref].group === 'keys' ? -1 : 1;
      p.holder.position.y = (c.move === 'rise' ? -14 : c.move === 'drop-back' ? -14 : 16) * k * (back === -1 && c.move === 'drop' ? 1 : 1);
    }
    for (const m of p.meshes) {
      const fade = dim && c.refs.length && !focus && !c.board;
      const glow = focus && (!c.board || c.move === 'fold');
      m.material.opacity = fade ? .22 : 1;
      m.material.depthWrite = !fade;
      m.material.emissive.copy(glow ? amber : new T.Color(0)).multiplyScalar(glow ? .18 : 0);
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
  $('modelType').textContent = c.refs.some(r => parts[r]?.illustrative) ? '一部は説明用の形状' : 'EasyEDA STEPモデル';
  apply(); frame(c.view);
  if (animated) { playing = true; $('play').textContent = '一時停止'; last = performance.now(); invalidate(); }
}

function resize() { const w = view.clientWidth, h = view.clientHeight; if (!w || !h) return; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); invalidate(); }
new ResizeObserver(resize).observe(view);
let pending = false;
function invalidate() { if (!pending) { pending = true; requestAnimationFrame(loop); } }
function loop(ms) {
  pending = false;
  if (playing) { t = Math.min(1, t + Math.min(ms - last, 50) / 2600); last = ms; apply(); if (t >= 1) { playing = false; $('play').textContent = '再生'; } else invalidate(); }
  controls.update(); renderer.render(scene, camera);
}
controls.addEventListener('change', invalidate);

$('play').onclick = () => { if (t >= 1) t = 0; playing = !playing; last = performance.now(); $('play').textContent = playing ? '一時停止' : '再生'; invalidate(); };
$('restart').onclick = () => { t = 0; playing = true; last = performance.now(); $('play').textContent = '一時停止'; apply(); };
$('timeline').oninput = () => { playing = false; $('play').textContent = '再生'; t = $('timeline').value / 1000; apply(); };
$('focus').onclick = () => frame(C[chapter].view === 'whole' ? 'whole' : C[chapter].view);
$('whole').onclick = () => frame('whole');
$('top').onclick = () => frame('top');
$('bottom').onclick = () => frame('bottom');
$('dim').onchange = () => { dim = $('dim').checked; apply(); };
document.addEventListener('guide-chapter', e => choose(e.detail));
document.addEventListener('guide-pause', () => { playing = false; $('play').textContent = '再生'; });

try {
  const [meta, packed] = await Promise.all([res('madula-mesh.json').then(r => r.json()), res('madula-mesh.bin.gz')]);
  const raw = await packed.arrayBuffer();
  const head = new Uint8Array(raw, 0, 2);
  const data = head[0] === 31 && head[1] === 139 ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : raw;
  for (const item of meta) {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(new Float32Array(data, item.offset, item.vertices * 3), 3));
    geo.setIndex(new T.BufferAttribute(new Uint32Array(data, item.offset + item.vertices * 12, item.indices), 1));
    geo.computeVertexNormals();
    const m = new T.Mesh(geo, material(new T.Color(...item.color), item.kind));
    const p = holder(item.ref, item.group); p.group = item.group; p.holder.add(m); p.meshes.push(m);
  }
  // centre the panel on the origin
  world.position.set(12, 0, -30);
  resize();
  $('status').textContent = '';
  document.body.dataset.ready = 'true';
  document.dispatchEvent(new Event('guide-ready'));
} catch (e) {
  $('status').textContent = '3Dを表示できません。WebGLに対応したブラウザーで開いてください。（' + e.message + '）';
  console.error(e);
}
