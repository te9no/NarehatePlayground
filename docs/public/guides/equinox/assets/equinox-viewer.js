import * as T from '../vendor/three.js';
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
const material = (color, kind) => new T.MeshStandardMaterial({ color, roughness: kind === 'metal' ? .35 : kind === 'pcb' ? .8 : .6, metalness: kind === 'metal' ? .75 : .05, side: T.DoubleSide, transparent: true });

// ---------------------------------------------------------------- model
// Fusion case frame (STEP x, y, z -> three x, z, -y). The two halves interlock in the source data, so the right
// half is drawn GAP mm further right to keep them apart on screen.
const GAP = 34;
const world = new T.Group(); scene.add(world);
const sides = { L: new T.Group(), R: new T.Group() };
sides.R.position.x = GAP; world.add(sides.L, sides.R);
world.position.set(-(180 + GAP / 2), 0, -55);
const parts = {};   // ref -> { holder, meshes, illustrative }
const sideOf = ref => /_R$/.test(ref) || ['J5', 'FFC'].includes(ref) ? 'R' : 'L';
function holder(ref, side = sideOf(ref)) {
  if (!parts[ref]) { const g = new T.Group(); sides[side].add(g); parts[ref] = { holder: g, meshes: [] }; }
  return parts[ref];
}
const templates = {}; // TPL_* -> [{ geo, color, kind }]

async function loadMeshes() {
  const [meta, packed] = await Promise.all([res('equinox-mesh.json?v=20270102c').then(r => r.json()), res('equinox-mesh.bin.gz?v=20270102c')]);
  const raw = await packed.arrayBuffer(), head = new Uint8Array(raw, 0, 2);
  const data = head[0] === 31 && head[1] === 139 ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : raw;
  for (const item of meta) {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(new Float32Array(data, item.offset, item.vertices * 3), 3));
    geo.setIndex(new T.BufferAttribute(new Uint32Array(data, item.offset + item.vertices * 12, item.indices), 1));
    geo.computeVertexNormals();
    const color = new T.Color(...item.color);
    if (item.ref.startsWith('TPL_')) { (templates[item.ref] ||= []).push({ geo, color, kind: item.kind }); continue; }
    const p = holder(item.ref), m = new T.Mesh(geo, material(color, item.kind));
    p.holder.add(m); p.meshes.push(m);
  }
  // FFC (6-pin, 0.5 mm pitch) from the sensor board's connector out of the module's +Y end, round the
  // corner and into J5 on the right PCB. Path and twist are illustrative; the ribbon is flat with blue tabs.
  const S = (x, y, z) => new T.Vector3(x, z, -y);            // STEP (Z up) -> viewer
  // Leaves the slot tilted with the board, twists flat while draping down, then lies flat with folded
  // (mitred) corners into J5.
  const W2 = 2.0, H2 = .1, pos = [], lens = [0], up = S(0, 0, 1), tilted = S(-.866, 0, .5);
  const push = (p, w, nrm, s = 1) => {
    for (const [sw, sn] of [[-1, -1], [1, -1], [1, 1], [-1, 1]])
      pos.push(p.clone().addScaledVector(w, sw * W2 * s).addScaledVector(nrm, sn * H2));
  };
  const drape = new T.CubicBezierCurve3(S(246.9, -89.5, 3.84), S(246.9, -84.5, 3.84), S(246.85, -81.5, 3.0), S(246.85, -78.5, 3.0));
  const dl = drape.getLength();
  for (let i = 0; i <= 40; i++) {
    const u = i / 40, p = drape.getPointAt(u), tan = drape.getTangentAt(u).normalize();
    const nrm0 = tilted.clone().lerp(up, T.MathUtils.smoothstep(u * dl, 4.5, 10)).normalize();
    const w = new T.Vector3().crossVectors(nrm0, tan).normalize();
    push(p, w, new T.Vector3().crossVectors(tan, w).normalize());
    if (i) lens.push(lens[lens.length - 1] + dl / 40);
  }
  const flat = [S(246.85, -78.5, 3.0), S(246.85, -76.5, 3.0), S(258.6, -76.5, 3.0), S(258.6, -94.6, 2.62), S(262.4, -94.6, 2.62)];
  const wOf = d => new T.Vector3().crossVectors(up, d).normalize();
  for (let i = 0; i < flat.length - 1; i++) {                 // straight runs, sampled so the tabs can be cut
    const d = flat[i + 1].clone().sub(flat[i]), L = d.length(); d.normalize();
    const prev = i ? flat[i].clone().sub(flat[i - 1]).normalize() : d;
    const next = i < flat.length - 2 ? flat[i + 2].clone().sub(flat[i + 1]).normalize() : d;
    const n = Math.max(2, Math.ceil(L / 1.5));
    for (let j = i ? 0 : 1; j <= n; j++) {
      const corner = j === 0 ? prev : j === n ? next : null;
      let w = wOf(d), s = 1;
      if (corner && corner !== d) { const wm = wOf(d).add(wOf(corner)).normalize(); s = 1 / wm.dot(wOf(d)); w = wm; }
      push(flat[i].clone().addScaledVector(d, L * j / n), w, up, s);
      lens.push(lens[lens.length - 1] + (j ? L / n : 0));
    }
  }
  const N = lens.length - 1, len = lens[N];
  const ffc = holder('FFC'); ffc.illustrative = true;
  const strip = (i0, i1, color) => {
    const v = [], idx = [];
    for (let i = i0; i <= i1; i++) for (let c = 0; c < 4; c++) v.push(pos[i * 4 + c].x, pos[i * 4 + c].y, pos[i * 4 + c].z);
    for (let i = 0; i < i1 - i0; i++) for (let c = 0; c < 4; c++) {
      const a = i * 4 + c, b = i * 4 + (c + 1) % 4;
      idx.push(a, b, b + 4, a, b + 4, a + 4);
    }
    idx.push(0, 2, 1, 0, 3, 2); const e = (i1 - i0) * 4; idx.push(e, e + 1, e + 2, e, e + 2, e + 3);
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setIndex(idx);
    g.computeVertexNormals();
    const m = new T.Mesh(g, material(new T.Color(color), 'plastic')); ffc.holder.add(m); ffc.meshes.push(m);
  };
  const a4 = lens.findIndex(l => l >= 4), b4 = lens.findIndex(l => l >= len - 4);   // 4 mm blue stiffeners
  strip(0, a4, 0x2f6fd0); strip(a4, b4, 0xeceae4); strip(b4, N, 0x2f6fd0);
}

// Switches, sockets and stabilizers are placed per layout from equinox-keys.json.
let keys = null;
function placeKeys(layout) {
  for (const ref of ['SWITCH', 'SOCKET', 'STAB']) for (const s of 'LR') {
    const id = ref + '_' + s;
    if (parts[id]) { parts[id].holder.removeFromParent(); for (const m of parts[id].meshes) m.material.dispose(); delete parts[id]; }
  }
  for (const s of 'LR') for (const k of keys[layout + s]) {
    const put = (ref, tpl, extra = {}) => {
      const p = holder(ref + '_' + s, s); p.illustrative = ref !== 'SWITCH';
      const g = new T.Group(); g.position.set(k.x + (extra.dx || 0), extra.y || 0, -k.y); g.rotation.y = T.MathUtils.degToRad(k.rot + (extra.turn || 0));
      for (const t of templates[tpl]) { const m = new T.Mesh(t.geo, material(t.color, t.kind)); g.add(m); p.meshes.push(m); }
      p.holder.add(g);
    };
    put('SWITCH', 'TPL_SWITCH', { y: 1.6 });
    put('SOCKET', 'TPL_SOCKET', { turn: k.st, dx: k.sx });   // alternate US/JIS pads are turned on the PCB
    const stab = s === 'L' ? k.w >= 2 : k.w === 2;
    if (stab) put('STAB', 'TPL_STAB');
    if (k.h >= 2) put('STAB', 'TPL_STAB', { turn: 90 });
  }
}

// ---------------------------------------------------------------- chapters
const PCB = ['PCB_', 'SMD_', 'U2', 'J5', 'RST_', 'XIAO_', 'PWR_', 'BOOST_', 'BAT_', 'SOCKET_', 'STAB_', 'MODULE', 'FFC'];
const BELOW = ['BOTTOM_', 'PLATE_', 'SUPPORT_', 'FOAM_'];
const CASEALL = [...BELOW, 'PSCREW_', 'PNUT_', 'MAGNET_', 'MID_', 'TOP_', 'DIAL', 'PSW_', 'RBTN_', 'BUCKLE', 'COVER_', 'SWITCH_'];
const ORDER = ['kit', 'overview', 'smd', 'xiao', 'boost', 'battery', 'sockets', 'stabs', 'sensor', 'pretest',
  'c-plate', 'c-foam', 'c-knob', 'c-controls', 'c-switch', 'c-magnet', 'c-module', 'c-buckle', 'c-cover', 'done'];
// a part only appears from this chapter on (prefix match)
const APPEAR = { XIAO_: 'xiao', PWR_: 'xiao', BOOST_: 'boost', BAT_: 'battery', SOCKET_: 'sockets', STAB_: 'stabs', MODULE: 'sensor', FFC: 'sensor',
  BOTTOM_: 'c-plate', PLATE_: 'c-plate', SUPPORT_: 'c-plate', FOAM_: 'c-foam', DIAL: 'c-knob', TOP_: 'c-knob', SWITCH_: 'c-switch',
  PSW_: 'c-controls', RBTN_: 'c-controls', MID_: 'c-magnet', MAGNET_: 'c-magnet', PSCREW_: 'c-plate', PNUT_: 'c-plate', BUCKLE: 'c-buckle', COVER_: 'c-cover' };
const EXPLODE = { MODULE_BODY: [0, 20, 0], MODULE_PTFE: [0, 32, 0], MODULE_BALL: [0, 44, 0], MODULE_RING: [0, 58, 0], MODULE_BOLTTOP: [0, 68, 0], MODULE_BOLTLOW: [0, -14, 0],
  MODULE_COVERA: [16, 0, 0], MODULE_COVERB: [0, 0, -12], COVER_L: [-30, 0, 0], COVER_R: [30, 0, 0], PLATE_: [0, -22, 0], SUPPORT_: [0, 20, 0], PSCREW_: [0, -34, 0], PNUT_: [0, 30, 0] };
const C = {
  overview: { label: 'GeaconEquinox', refs: [], board: true, view: 'whole', final: true, note: '完成状態。左手に光学ダイヤル、右手にトラックボール。ドラッグで回転、ホイール・ピンチで拡大できます。' },
  kit: { label: '部品の位置', refs: [], board: true, view: 'whole', final: true, note: '左右の基板・ケース・センサーモジュールを、組み上がった位置で表示しています。' },
  smd: { label: '実装済みの小型部品', refs: ['SMD_', 'U2', 'J5', 'RST_'], move: 'none', view: 'top', note: 'ダイオード、LED、リセットボタン、左手のPAT9125EL（U2）、右手のFFCコネクタ（J5）は実装済み。欠けや浮きがないかを見るだけです。' },
  xiao: { label: 'XIAO nRF52840 Plus · 電源スイッチ', refs: ['XIAO_', 'PWR_'], move: 'drop', view: 'detail', note: 'USB端子は基板の外周側。電源スイッチのつまみは基板の縁から外へ向けます。' },
  boost: { label: '昇圧基板（裏面）', refs: ['BOOST_'], move: 'rise', view: 'bottom', note: '昇圧基板はピンヘッダーを使わず、裏面のH4の5穴に基板の端の穴を重ねて直接はんだ付けします。基板はXIAO側へ伸ばし、電池端子にかからない向きに。図の板は位置を示す説明用です。' },
  battery: { label: '電池端子（単3形）', refs: ['BAT_'], move: 'drop', view: 'detail', note: '左右各2個。基板の切り欠きに沿って置き、極性は基板の表示に合わせます。' },
  sockets: { label: 'キースイッチソケット', refs: ['SOCKET_'], move: 'rise', view: 'bottom', note: '裏面に取り付けます。上の切り替えでUS／JISを選ぶと、使う位置が変わります。ソケットの形は説明用です。' },
  stabs: { label: 'スタビライザー', refs: ['STAB_'], move: 'drop', view: 'detail', note: '付属の2個を、左手のShiftと右手のBackspace（US）または縦長Enter（JIS）に。形は説明用です。' },
  sensor: { label: 'トラックボールモジュール · FFC', refs: ['MODULE', 'FFC', 'J5'], move: 'explode', view: 'detail', note: 'センサー基板をホルダー2個で挟み、PTFEチューブを入れたボール受けを重ねて裏からねじ止め。ボールを載せ、カバーを留めたら、FFCで右手のJ5へつなぎます。ケーブルの経路は説明用です。' },
  pretest: { label: '仮通電テスト', refs: [], board: true, view: 'whole', note: 'ケースに入れる前に、基板の状態でファームウェアを書き込み、キーとセンサーを確認します。' },
  'c-plate': { label: '底板 · 銘板 · 固定部品', refs: ['PLATE_', 'SUPPORT_', 'PSCREW_', 'PNUT_'], only: ['BOTTOM_', 'PLATE_', 'SUPPORT_', 'PSCREW_', 'PNUT_'], move: 'explode', view: 'whole', note: '銘板を底板の窓に外側から合わせ、外側からFLA-0305Eを通し、内側の固定部品の上でM3ナットを締めます。片側6か所です。' },
  'c-foam': { label: 'TPUフォーム', refs: ['FOAM_'], only: BELOW, move: 'drop', view: 'whole', note: '底板の内側にフォームを重ね、切り欠きと固定部品の位置を合わせます。' },
  'c-knob': { label: 'ノブ', refs: ['DIAL'], only: ['TOP_L', 'DIAL'], move: 'drop', view: 'detail', note: 'ネジは締め切らず、ノブが抵抗なく回る状態で止めます。左手の上側ケースの四角い開口部に、組み立てたノブを取り付けます。下に光学ダイヤルのセンサー（U2）があります。' },
  'c-switch': { label: 'キースイッチ', refs: ['SWITCH_'], only: [...PCB, 'TOP_', 'DIAL', 'PSW_', 'RBTN_', 'SWITCH_'], move: 'drop', view: 'detail', note: '基板に上側ケースを重ね、スイッチを1個ずつソケットへ。ケースに組み込む前に済ませます。' },
  'c-controls': { label: '電源スイッチ · リセットボタンの操作部品', refs: ['PSW_', 'RBTN_'], only: ['TOP_', 'PSW_', 'RBTN_', 'DIAL'], move: 'rise', view: 'bottom', note: '上側ケースの内側から、丸形（電源）と長方形（リセット）の部品を差し込みます。キースイッチより先に済ませます。' },
  'c-magnet': { label: 'マグネット（3×6 mm）', refs: ['MAGNET_'], only: ['MID_', 'MAGNET_', ...BELOW], move: 'drop', view: 'whole', note: '片側6個を、ケースのくぼみに接着します。4個はバックルの位置、2個はバッテリーカバーのねじの位置で、カバーのマグネットと引き合う向きに入れます。' },
  'c-module': { label: 'モジュールと基板をケースへ', refs: PCB, hide: ['TOP_', 'SWITCH_', 'DIAL', 'PSW_', 'RBTN_'], move: 'drop', view: 'front', note: 'FFCをつないだモジュールを右手の台座に差し込み、基板をケースに収めます。' },
  'c-buckle': { label: 'バックル', refs: ['BUCKLE'], move: 'hinge', view: 'whole', note: '短いほうの爪をケース上面に引っ掛け、そこを軸に回して長いほうを底面側へはめます。内側のFF-0304Eの頭がケースのマグネットに付きます。左右4個ずつ、合計8個です。' },
  'c-cover': { label: 'バッテリーカバー', refs: ['COVER_'], move: 'explode', view: 'bottom', note: '電池を入れ、組み立てたカバーを合わせます。耳の皿穴付きマグネット（M2ネジで留める）が、ケース側のマグネットに付いて固定されます。' },
  done: { label: '完成状態', refs: [], board: true, view: 'whole', final: true, note: 'GeaconEquinoxの完成状態です。' },
};

const match = (ref, list) => list.some(p => ref.startsWith(p));
let chapter = 'overview', t = 1, playing = false, last = 0, dim = true, layout = 'US';

function frame(mode) {
  const c = C[chapter];
  world.updateMatrixWorld(true);
  const target = new T.Box3();
  if (mode !== 'whole' && mode !== 'front' && c.refs.length)
    for (const [ref, p] of Object.entries(parts)) if (match(ref, c.refs) && p.holder.visible) for (const m of p.meshes) target.expandByObject(m);
  if (target.isEmpty()) for (const p of Object.values(parts)) if (p.holder.visible) target.expandByObject(p.holder);
  const center = target.getCenter(new T.Vector3());
  const radius = Math.max(target.getBoundingSphere(new T.Sphere()).radius, 14) * (mode === 'whole' ? 1.0 : mode === 'front' ? .8 : 1.25);
  const half = T.MathUtils.degToRad(camera.fov / 2), fit = Math.min(half, Math.atan(Math.tan(half) * camera.aspect));
  controls.target.copy(center);
  const dir = { whole: [0, 1, .62], detail: [.2, 1, .75], top: [0, 1, .001], bottom: [.15, -1, .45], front: [.25, .5, 1], side: [1, .4, .35] }[mode] || [.2, 1, .7];
  camera.position.copy(center).add(new T.Vector3(...dir).normalize().multiplyScalar(radius / Math.sin(fit)));
  controls.update(); invalidate();
}

function apply() {
  const c = C[chapter], k = 1 - T.MathUtils.smoothstep(t, 0, 1), at = ORDER.indexOf(chapter);
  for (const [ref, p] of Object.entries(parts)) {
    const focus = match(ref, c.refs);
    const appear = Object.entries(APPEAR).find(([pre]) => ref.startsWith(pre));
    let shown = c.final || !appear || ORDER.indexOf(appear[1]) <= at;
    if (!c.final && at < ORDER.indexOf('c-plate') && match(ref, CASEALL)) shown = false;
    if (c.only && !match(ref, c.only)) shown = false;
    if (c.hide && match(ref, c.hide)) shown = false;
    p.holder.visible = shown;
    p.holder.position.set(0, 0, 0); p.holder.quaternion.identity();
    const ex = Object.entries(EXPLODE).find(([pre]) => ref.startsWith(pre));
    if (focus && c.move === 'explode' && ex) p.holder.position.set(...ex[1]).multiplyScalar(k);
    else if (focus && ['drop', 'rise'].includes(c.move)) p.holder.position.y = (c.move === 'rise' ? -22 : 26) * k;
    else if (focus && c.move === 'hinge') {                  // swing about the claw hooked on the top face
      if (!p.hinge) {
        const b = new T.Box3();
        for (const m of p.meshes) { m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox); }
        const front = (b.min.z + b.max.z) / 2 > 53.5;          // front edge of the case is +z in the viewer
        p.hinge = { pivot: [(b.min.x + b.max.x) / 2, b.max.y - 1, front ? b.max.z - 2.9 : b.min.z + 2.9], angle: front ? -45 : 45 };
      }
      const pv = new T.Vector3(...p.hinge.pivot), q = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), T.MathUtils.degToRad(p.hinge.angle * k));
      p.holder.quaternion.copy(q); p.holder.position.copy(pv).sub(pv.clone().applyQuaternion(q));
    }
    for (const m of p.meshes) {
      const fade = dim && c.refs.length && !focus && !c.board;
      const glow = focus && !c.board;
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
  const illus = Object.entries(parts).some(([r, p]) => match(r, c.refs) && p.illustrative);
  $('modelType').textContent = illus ? '一部は説明用の形状' : c.refs.includes('SWITCH_') ? 'Kailh PG1353モデル／位置はケースのスイッチ穴' : c.refs.some(r => match(r, CASEALL)) ? 'ケースの設計データ（Fusion）' : '基板：EasyEDA STEPモデル';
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
  const [, k] = await Promise.all([loadMeshes(), res('equinox-keys.json?v=20261229').then(r => r.json())]);
  keys = k; placeKeys(layout);
  resize();
  $('status').textContent = '';
  document.body.dataset.ready = 'true';
  document.dispatchEvent(new Event('guide-ready'));
} catch (e) {
  $('status').textContent = '3Dを表示できません。WebGLに対応したブラウザーで開いてください。（' + e.message + '）';
  console.error(e);
}
