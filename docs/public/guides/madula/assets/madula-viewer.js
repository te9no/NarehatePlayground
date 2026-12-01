import * as T from '../vendor/three.js';
const { OrbitControls } = T;

const $ = id => document.getElementById(id);
const res = async name => { const r = await fetch(new URL(name, import.meta.url)); if (!r.ok) throw Error(name + ' ' + r.status); return r; };

const view = $('viewport');
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(36, 1, .1, 2000);
const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.outputColorSpace = T.SRGBColorSpace;
view.appendChild(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.minDistance = 12; controls.maxDistance = 480;
scene.add(new T.HemisphereLight(0xeaf3ff, 0x6d7a84, 1.6));
for (const [x, y, z, p] of [[-60, 160, 80, 1.8], [90, 70, -90, 1], [0, -140, 30, 1.3]]) { const l = new T.DirectionalLight(0xffffff, p); l.position.set(x, y, z); scene.add(l); }

const amber = new T.Color(0xffb347), black = new T.Color(0);
const S = { silver: 0xc9d0d6, tape: 0xd9a514, pin: 0xd8c27a };
function material(color, kind) {
  return new T.MeshStandardMaterial({ color, roughness: kind === 'metal' ? .35 : kind === 'pcb' ? .8 : .6, metalness: kind === 'metal' ? .8 : .05, side: T.DoubleSide, transparent: true });
}

// ---------------------------------------------------------------- models
// Each variant has its own world: { world, parts: ref -> {holder, meshes, illustrative}, groups }.
function makeModel() {
  const world = new T.Group(); world.visible = false; scene.add(world);
  return { world, parts: {}, groups: { main: world } };
}
function holder(model, ref, group = 'main') {
  if (!model.parts[ref]) { const g = new T.Group(); model.groups[group].add(g); model.parts[ref] = { holder: g, meshes: [] }; }
  return model.parts[ref];
}
function addMesh(model, ref, group, geo, color, kind, pos, rot) {
  const p = holder(model, ref, group), m = new T.Mesh(geo, material(color, kind));
  if (pos) m.position.set(...pos); if (rot) m.rotation.set(...rot);
  p.holder.add(m); p.meshes.push(m); p.illustrative = true; return m;
}
async function loadMeshes(model, base, groupOf = () => 'main') {
  const [meta, packed] = await Promise.all([res(base + '.json').then(r => r.json()), res(base + '.bin.gz')]);
  const raw = await packed.arrayBuffer(), head = new Uint8Array(raw, 0, 2);
  const data = head[0] === 31 && head[1] === 139 ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : raw;
  for (const item of meta) {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(new Float32Array(data, item.offset, item.vertices * 3), 3));
    geo.setIndex(new T.BufferAttribute(new Uint32Array(data, item.offset + item.vertices * 12, item.indices), 1));
    geo.computeVertexNormals();
    const p = holder(model, item.ref, groupOf(item)), m = new T.Mesh(geo, material(new T.Color(...item.color), item.kind));
    p.holder.add(m); p.meshes.push(m);
  }
}

// Battery contacts (Takachi IT-4SM: AAA minus, spring / IT-4SP: AAA plus), drawn in main-PCB-local
// coordinates (three.js: X = x, Y = z, Z = -y of the EasyEDA board).
// Plates W9 x H11 / W9 x H9.5, t0.3, tab 3 wide (Takachi IT-series drawing). Each plate stands tab-up just
// inside the end of the battery window; the tab is bent into a コ over the window edge into the slot
// (y ≈ -13.5 / -67.6). Bend lengths are illustrative.
function addTerminals(model, group, plateBottom) {
  const X = 0.1, center = plateBottom + 9.5 - 4;
  for (const [ref, z, slot, dir, h] of [['IT-4SM', 15.5, 13.5, 1, 11], ['IT-4SP', 66.0, 67.6, -1, 9.5]]) {
    const top = plateBottom + h, bend = top + .7;
    addMesh(model, ref, group, new T.BoxGeometry(9, h, .3), S.silver, 'metal', [X, plateBottom + h / 2, z]);
    addMesh(model, ref, group, new T.BoxGeometry(3, .7, .3), S.silver, 'metal', [X, top + .35, z]);
    addMesh(model, ref, group, new T.BoxGeometry(3, .3, Math.abs(z - slot) + .3), S.silver, 'metal', [X, bend, (z + slot) / 2]);
    addMesh(model, ref, group, new T.BoxGeometry(3, bend + .3, .3), S.silver, 'metal', [X, (bend - .3) / 2, slot]);
    if (ref === 'IT-4SM') {
      const pts = []; for (let i = 0; i <= 160; i++) { const q = i / 160, a = q * Math.PI * 10, r = 3.3 - q * 1.6; pts.push(new T.Vector3(X + r * Math.cos(a), center + r * Math.sin(a), z + dir * (.4 + q * 5.6))); }
      addMesh(model, ref, group, new T.TubeGeometry(new T.CatmullRomCurve3(pts), 320, .25, 6), S.silver, 'metal');
    } else {
      const dome = new T.SphereGeometry(2, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2); dome.scale(1, .6, 1);
      addMesh(model, ref, group, dome, S.silver, 'metal', [X, center, z + dir * .15], [dir * Math.PI / 2, 0, 0]);
    }
  }
}

// --- ULP: panel layout; the 3-key PCB folds under the main PCB around the header pair.
const FOLD_X = -11.75, FOLD_Y = -1.25;
const ulp = makeModel();
{
  const fold = new T.Group(); fold.position.set(FOLD_X, FOLD_Y, 0); ulp.world.add(fold);
  const keys = new T.Group(); keys.position.set(-FOLD_X, -FOLD_Y, 0); fold.add(keys);
  ulp.groups.keys = keys; ulp.fold = fold;
  ulp.world.position.set(12, 0, -30);
  addTerminals(ulp, 'main', -2.3);
  for (const z of [17, 64.5]) addMesh(ulp, 'TAPE', 'keys', new T.BoxGeometry(9, .2, 5), S.tape, 'plastic', [-23.6, -.12, z]);
  for (const z of [31.8, 50.7]) addMesh(ulp, 'PINS', 'main', new T.CylinderGeometry(.32, .32, 11, 10), S.pin, 'metal', [8, -2.6, z]);
}

// --- Choc V2: case frame from Madula/ChocV2 (main PCB flipped, cut-off Choc PCB above it).
const PCB_OFFSET_Y = 54.50605;
const choc = makeModel();
{
  const local = new T.Group(); local.rotation.z = Math.PI; local.position.set(60.5, 6.6, -PCB_OFFSET_Y);
  choc.world.add(local); choc.groups.local = local;
  choc.world.position.set(-60, 0, 40);
  addTerminals(choc, 'local', -2.3);
}
const CASE = ['base', 'battery_cover', 'mcu_cover', 'choc_v2_middle', 'choc_v2_top'];
// exploded offsets of the case parts (STEP x, y, z of preview-site parts.json -> three.js x, z, -y)
const EXPLODE = { base: [0, 0, 0], battery_cover: [-18, -24, 0], mcu_cover: [18, -24, 0], choc_v2_middle: [0, 36, 0], choc_v2_top: [0, 72, 0] };

// ---------------------------------------------------------------- chapters
const ULP = {
  overview: { label: 'Madula · ULP版', refs: [], board: true, fold: 0, view: 'whole', note: '右がメインPCB、左が3キーPCB。EasyEDAの基板データから表示しています。' },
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
// Choc V2 chapters; `after` = parts that only appear from that chapter on.
const CHOC_ORDER = ['overview', 'parts', 'c-cut', 'xiao', 'pcba', 'power', 'headers', 'battery', 'c-switches', 'c-stack', 'ffc', 'c-case', 'done'];
const APPEAR = { switch_carrier: 'c-switches', SW7: 'c-switches', SW8: 'c-switches', SW9: 'c-switches', SUP: 'c-stack', MODULE: 'ffc' };
for (const k of CASE) APPEAR[k] = 'c-case';
const CHOCV = {
  overview: { label: 'Madula · Choc V2版', refs: [], board: true, view: 'whole', note: '下が裏返したメインPCB、上がパネルから切り離したChoc V2用PCB。完成時の向きで表示しています。' },
  parts: { label: '部品の位置', refs: [], board: true, view: 'whole', note: 'ドラッグで回転、ホイール・ピンチで拡大。工程ごとに部品を強調します。' },
  'c-cut': { label: 'Choc V2用PCB', refs: ['CHOC'], move: 'none', view: 'detail', note: 'パネルの一番端の基板です。2か所のブリッジを切り、残りを基板の端面まで整えます。' },
  xiao: { label: 'U101 · XIAO nRF52840', refs: ['U101'], move: 'rise', view: 'bottom', hide: ['H4'], note: '完成時はメインPCBを裏返すため、XIAOは下を向きます。取り付け方はULP版と同じです。' },
  pcba: { label: 'U105 · J4 · QL5 · RL5', refs: ['U105', 'J4', 'QL5', 'RL5'], move: 'none', view: 'detail', note: 'RGB LED（U105）とFFCコネクタ（J4）。完成時はこの面が上（Choc PCB側）を向きます。' },
  power: { label: 'SW_BATL1 · 電源スイッチ', refs: ['SW_BATL1'], move: 'rise', view: 'detail', note: '外形と印字に合わせて差し込み、1か所を仮止めして傾きとつまみの動きを確認します。' },
  headers: { label: 'U102 · 基板接続用ピン', refs: ['U102'], move: 'drop', view: 'detail', note: 'メインPCBにはんだ付けします。ピンの先はChoc PCBのJ5の穴に通ります。図ではピンの上端を10.7 mmまで短くしています。' },
  battery: { label: '電池端子 · IT-4SM / IT-4SP', refs: ['IT-4SM', 'IT-4SP'], move: 'drop', view: 'bottom', note: '付け方はULP版と同じ（コの字に曲げてスロットへ）。完成時は端子が下を向き、電池はケースのベースが受けます。' },
  'c-switches': { label: 'SW7〜SW9 · Choc V2', refs: ['SW7', 'SW8', 'SW9', 'switch_carrier'], move: 'drop', view: 'detail', note: 'スイッチを独立スイッチプレートに差し込み、Choc PCBを合わせてはんだ付けします。' },
  'c-stack': { label: 'Choc PCBを重ねる', refs: ['CHOC', 'SW7', 'SW8', 'SW9', 'switch_carrier', 'SUP'], move: 'drop', view: 'front', board: true, note: 'SUP1/SUP2にスペーサーと支持ピンを置き、U102のピンをJ5の穴に通して重ねます。支持ピンは組み付け案です。' },
  ffc: { label: 'J4 · モジュール', refs: ['J4', 'MODULE'], move: 'drop', view: 'detail', note: 'モジュールのFFCをJ4へ。ラッチを開き、まっすぐ奥まで差し込んでから閉じます。モジュールの形はLPPSの参照モデルです。' },
  'c-case': { label: '3Dプリントケース', refs: CASE, move: 'explode', view: 'whole', board: true, note: 'ベースに基板を収め、電池カバーとMCUカバー、中間フレーム、上蓋の順に重ねます。ケースは試作設計です。' },
  done: { label: '完成状態', refs: [], board: true, view: 'whole', note: 'Choc V2版の完成状態です。上蓋を外すと、モジュールを持ち上げてFFCを抜き差しできます。' },
};

let variant = 'ulp', model = ulp, C = ULP, chapter = 'overview', t = 1, playing = false, last = 0, dim = true;

function bounds(refs) {
  const box = new T.Box3(); model.world.updateMatrixWorld(true);
  for (const r of refs) if (model.parts[r]?.holder.visible) for (const m of model.parts[r].meshes) box.expandByObject(m);
  if (box.isEmpty()) box.setFromObject(model.world);
  return box;
}
function frame(mode) {
  const c = C[chapter];
  const target = mode === 'whole' || mode === 'front' || !c.refs.length ? new T.Box3().setFromObject(model.world) : bounds(c.refs);
  const center = target.getCenter(new T.Vector3());
  const radius = Math.max(target.getBoundingSphere(new T.Sphere()).radius, 9) * (mode === 'whole' ? 1.05 : mode === 'front' ? .75 : 1.5);
  const half = T.MathUtils.degToRad(camera.fov / 2), fit = Math.min(half, Math.atan(Math.tan(half) * camera.aspect));
  const r = radius / Math.sin(fit);
  controls.target.copy(center);
  const dir = { whole: [0.15, 1, .75], detail: [.35, 1, .9], top: [0, 1, .001], bottom: [.2, -1, .5], front: [.6, .55, 1] }[mode] || [.3, 1, .8];
  camera.up.set(0, 1, 0);
  camera.position.copy(center).add(new T.Vector3(...dir).normalize().multiplyScalar(r));
  controls.update(); invalidate();
}

function apply() {
  const c = C[chapter], k = 1 - T.MathUtils.smoothstep(t, 0, 1);
  if (model === ulp) ulp.fold.rotation.z = Math.PI * (c.move === 'fold' ? 1 - k : c.fold);
  const at = CHOC_ORDER.indexOf(chapter);
  for (const [ref, p] of Object.entries(model.parts)) {
    const focus = c.refs.includes(ref) || (ref === 'KEYS' && c.move === 'fold');
    const hiddenUntil = model === choc && APPEAR[ref] && CHOC_ORDER.indexOf(APPEAR[ref]) > at;
    p.holder.visible = !hiddenUntil && !(c.hide || []).includes(ref);
    p.holder.position.set(0, 0, 0);
    if (focus && c.move === 'explode' && EXPLODE[ref]) p.holder.position.set(...EXPLODE[ref]).multiplyScalar(k);
    else if (focus && ['drop', 'rise'].includes(c.move)) p.holder.position.y = (c.move === 'rise' ? -14 : 16) * k;
    for (const m of p.meshes) {
      const fade = dim && c.refs.length && !focus && !c.board;
      const glow = focus && (!c.board || c.move === 'fold');
      m.material.opacity = fade ? .22 : 1;
      m.material.depthWrite = !fade;
      m.material.emissive.copy(glow ? amber : black).multiplyScalar(glow ? .18 : 0);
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
  $('modelType').textContent = c.refs.some(r => model.parts[r]?.illustrative) ? '一部は説明用の形状' : model === choc && (c.refs.some(r => CASE.includes(r) || r === 'switch_carrier')) ? 'ChocV2ケースのSTEP' : 'EasyEDA STEPモデル';
  apply(); frame(c.view);
  if (animated) { playing = true; $('play').textContent = '一時停止'; last = performance.now(); invalidate(); }
}

let chocLoading = null;
async function setVariant(v) {
  if (v === 'choc' && !chocLoading) {
    $('status').textContent = 'Choc V2版のモデルを読み込んでいます…';
    chocLoading = loadMeshes(choc, 'madula-choc-mesh').then(() => { $('status').textContent = ''; });
  }
  if (v === 'choc') await chocLoading;
  variant = v; model = v === 'choc' ? choc : ulp; C = v === 'choc' ? CHOCV : ULP;
  ulp.world.visible = model === ulp; choc.world.visible = model === choc;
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
$('focus').onclick = () => frame(C[chapter].view);
$('whole').onclick = () => frame('whole');
$('top').onclick = () => frame('top');
$('bottom').onclick = () => frame('bottom');
$('dim').onchange = () => { dim = $('dim').checked; apply(); };
let request = 0;
document.addEventListener('guide-chapter', async e => {
  const { id, variant: v } = e.detail, mine = ++request;
  try { await setVariant(v); } catch (err) { $('status').textContent = '3Dを読み込めませんでした（' + err.message + '）'; return; }
  if (mine === request) choose(id);
});
document.addEventListener('guide-pause', () => { playing = false; $('play').textContent = '再生'; });

try {
  await loadMeshes(ulp, 'madula-mesh', item => item.group);
  resize();
  $('status').textContent = '';
  document.body.dataset.ready = 'true';
  document.dispatchEvent(new Event('guide-ready'));
} catch (e) {
  $('status').textContent = '3Dを表示できません。WebGLに対応したブラウザーで開いてください。（' + e.message + '）';
  console.error(e);
}
