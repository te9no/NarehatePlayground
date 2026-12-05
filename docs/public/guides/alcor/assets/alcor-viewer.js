import * as T from '../../equinox/vendor/three.js';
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
// Case CAD frame (x, y, z up) -> three (x, z, -y). The right half is already shifted in the mesh data.
const world = new T.Group(); scene.add(world);
const parts = {};   // ref -> { holder, meshes, illustrative, glass }
const ILLUS = ['SPACER_', 'SWITCH_', 'DIODE_', 'FPC_', 'RST_', 'BOOST_', 'TPS_'];
function holder(ref) {
  if (!parts[ref]) { const g = new T.Group(); world.add(g); parts[ref] = { holder: g, meshes: [], illustrative: ILLUS.some(p => ref.startsWith(p)) }; }
  return parts[ref];
}
const templates = {};

async function loadMeshes() {
  const [meta, packed] = await Promise.all([res('alcor-mesh.json').then(r => r.json()), res('alcor-mesh.bin.gz')]);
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
    m.userData.base = item.kind === 'glass' ? .35 : 1;
    p.holder.add(m); p.meshes.push(m);
  }
}

// Key switches: the Choc V2 model stands at each keycap position, on the tilted top face of the main board.
function placeKeys(keys) {
  for (const s of 'LR') {
    const p = holder('SWITCH_' + s);
    for (const k of keys[s]) {
      const g = new T.Group(); g.position.set(k.x, k.z, -k.y); g.rotation.x = keys.tilt;
      for (const t of templates.TPL_SWITCH) { const m = new T.Mesh(t.geo, material(t.color, t.kind)); m.userData.base = 1; g.add(m); p.meshes.push(m); }
      p.holder.add(g);
    }
  }
  const b = new T.Box3().setFromObject(world), c = b.getCenter(new T.Vector3());
  world.position.set(-c.x, 0, -c.z);
}

// ---------------------------------------------------------------- chapters
const BOARD = ['PCB_', 'DIODE_', 'FPC_', 'RST_', 'SOCKET_', 'XIAO_', 'PWR_', 'BOOST_', 'OLED_', 'HDR_', 'SPACER_', 'BATPCB_', 'BATHOLD_'];
const CASEALL = ['CASE_', 'LID_', 'INSERT_', 'SMAG_', 'RECV_', 'RECVHW_', 'KNOB_', 'KRET_', 'KHW_', 'WINF_', 'WINA_', 'WINHW_', 'PLATE_', 'BOLT_', 'SWITCH_', 'KEYCAP_', 'MKCAR_', 'MK_', 'TPSBASE_', 'TPSCOVER_', 'TPS_', 'AA_'];
const MODULE = { tps: ['TPSBASE_', 'TPSCOVER_', 'TPS_'], mk: ['MKCAR_', 'MK_'] };
const ORDER = ['kit', 'overview', 'print', 'bend', 'smd', 'sockets', 'xiao', 'boost', 'oled', 'battpcb', 'batt', 'pretest',
  'c-insert', 'c-recv', 'c-board', 'c-knob', 'c-window', 'c-plate', 'c-switch', 'c-module', 'c-keycap', 'c-battery', 'done'];
// a part only appears from this chapter on (prefix match)
const APPEAR = { SOCKET_: 'sockets', XIAO_: 'xiao', PWR_: 'xiao', BOOST_: 'boost', OLED_: 'oled', HDR_: 'batt', SPACER_: 'batt', BATPCB_: 'battpcb', BATHOLD_: 'battpcb',
  CASE_: 'c-insert', INSERT_: 'c-insert', SMAG_: 'c-insert', RECV_: 'c-recv', RECVHW_: 'c-recv', KNOB_: 'c-knob', KRET_: 'c-knob', KHW_: 'c-knob',
  WINF_: 'c-window', WINA_: 'c-window', WINHW_: 'c-window', PLATE_: 'c-window', BOLT_: 'c-plate', SWITCH_: 'c-switch',
  MKCAR_: 'c-module', MK_: 'c-module', TPSBASE_: 'c-module', TPSCOVER_: 'c-module', TPS_: 'c-module', KEYCAP_: 'c-keycap', AA_: 'c-battery', LID_: 'c-battery' };
const FROM_BELOW = ['SMAG_', 'SOCKET_', 'BOOST_', 'AA_', 'LID_'];
const PRINTED = ['CASE_', 'LID_', 'RECV_', 'KNOB_', 'KRET_', 'WINF_', 'SPACER_', 'PLATE_'];
const C = {
  overview: { label: 'Alcor', refs: [], board: true, view: 'whole', final: true, note: '完成状態（設計データ）。左右に交換式のモジュール、奥にOLEDとマイコンの窓があります。ドラッグで回転、ホイール・ピンチで拡大できます。' },
  kit: { label: '部品の位置', refs: [], board: true, view: 'whole', final: true, note: '基板、ケース、プレート、モジュールを、組み上がった位置で表示しています。' },
  print: { label: '3Dプリントする部品', refs: [], board: true, only: PRINTED, module: true, force: true, view: 'whole', note: 'ボトムケース、電池フタ、モジュールの受けとキャリアー、波形ノブ、窓枠、ヘッダー用の下駄、PETGプレートを印刷します。' },
  bend: { label: 'PETGプレートの曲げ', refs: ['PLATEFLAT_'], board: true, only: ['PLATEFLAT_', 'PLATE_'], force: true, offset: { PLATEFLAT_: [0, 34, 0] }, view: 'whole', note: '上が印刷したままの平板、下が曲げた後の形です。60°の曲げを2か所入れ、奥側を6 mm持ち上げます。' },
  smd: { label: '実装済みの部品', refs: ['DIODE_', 'FPC_', 'RST_'], move: 'none', view: 'bottom', note: 'ダイオード、FFCコネクター、リセットスイッチは、実装サービスで付く部品です。図では箱で示しています。' },
  sockets: { label: 'キースイッチソケット（裏面）', refs: ['SOCKET_'], move: 'drop', view: 'bottom', note: 'Choc V2用のソケットを、主基板の裏面に左25個・右24個はんだ付けします。' },
  xiao: { label: 'XIAO · 電源スイッチ', refs: ['XIAO_', 'PWR_'], move: 'drop', view: 'detail', note: 'XIAOは基板の上面、奥の角に載せます。USB端子は奥向きです。電源のスライドスイッチは奥の縁に付けます。' },
  boost: { label: '昇圧基板（裏面）', refs: ['BOOST_'], move: 'drop', view: 'bottom', note: '昇圧基板はピンヘッダーを使わず、主基板の裏面に直接はんだ付けします。図の箱は位置を示す説明用です。' },
  oled: { label: 'OLED', refs: ['OLED_'], move: 'drop', view: 'detail', note: 'OLEDは高さ3.35 mmの下駄をピンヘッダーに通してから、主基板にはんだ付けします。' },
  battpcb: { label: '電池基板の組み立て', refs: ['BATHOLD_'], only: ['BATPCB_', 'BATHOLD_'], force: true, below: ['BATHOLD_'], move: 'drop', view: 'detail', note: '電池基板に、電池の金具を2個はんだ付けします。金具は基板の下へ向けて付けます。' },
  batt: { label: '電池基板を主基板へ', refs: ['HDR_', 'SPACER_', 'BATPCB_', 'BATHOLD_'], move: 'drop', view: 'detail', note: '4ピンのヘッダー2本に高さ1.84 mmの下駄（橙色、説明用の形）を通し、その上に組み立てた電池基板を載せます。' },
  pretest: { label: '仮通電テスト', refs: [], board: true, view: 'whole', note: 'ケースに入れる前に、基板の状態でファームウェアを書き込み、キーと表示を確認します。' },
  'c-insert': { label: 'M3インサート · 収納用マグネット', refs: ['INSERT_', 'SMAG_'], only: ['CASE_', 'INSERT_', 'SMAG_'], move: 'drop', view: 'whole', note: '左右の耳4か所にM3インサートを熱圧入し、底面の4か所にφ6×3 mmのマグネットを接着します。' },
  'c-recv': { label: 'モジュールの受け', refs: ['RECV_', 'RECVHW_'], only: ['CASE_', 'INSERT_', 'SMAG_', 'RECV_', 'RECVHW_'], move: 'drop', view: 'detail', note: 'ケースにM3ナットを入れ、受けをM3×8の低頭ボルト4本で留めます。' },
  'c-board': { label: '基板をケースへ', refs: BOARD, move: 'drop', view: 'whole', note: 'はんだ付けを終えた主基板を、ケースに収めます。電池の金具が底の開口に入ります。' },
  'c-knob': { label: '波形ノブ', refs: ['KNOB_', 'KRET_', 'KHW_'], move: 'drop', view: 'detail', note: 'ノブを電源スイッチのレバーに合わせ、ツバ付きスペーサーを通して、中心のM2×8で軽く留めます。' },
  'c-window': { label: 'アクリル窓 · 窓枠', refs: ['WINF_', 'WINA_', 'WINHW_'], only: ['PLATE_', 'WINF_', 'WINA_', 'WINHW_'], move: 'drop', view: 'detail', note: 'アクリル窓と窓枠を、M3×8・ワッシャー・ナットでプレートに留めます。ケースに付ける前に済ませます。' },
  'c-plate': { label: 'プレート', refs: ['PLATE_', 'WINF_', 'WINA_', 'WINHW_', 'BOLT_'], move: 'drop', view: 'whole', note: '窓を付けたプレートをケースに載せ、M3×6のボタンボルト4本で、耳のインサートに留めます。' },
  'c-switch': { label: 'キースイッチ', refs: ['SWITCH_'], move: 'drop', view: 'whole', note: 'プレートの穴からスイッチを1個ずつ差し込み、裏のソケットにはめます。スイッチはKailh Choc V2のモデルで、位置は説明用です。' },
  'c-module': { label: 'モジュール', refs: [...MODULE.tps, ...MODULE.mk], move: 'drop', view: 'detail', note: '' },
  'c-keycap': { label: 'キーキャップ', refs: ['KEYCAP_'], move: 'drop', view: 'whole', note: 'キーキャップを取り付けます。手前の向きを全部のキーでそろえます。' },
  'c-battery': { label: '電池 · 電池フタ', refs: ['AA_', 'LID_'], move: 'drop', view: 'bottom', note: '底面から単3形電池を入れます。フタは差し込み側のくさびを先に入れ、ツメ側を押し込みます。' },
  done: { label: '完成状態', refs: [], board: true, view: 'whole', final: true, note: 'Alcorの完成状態（設計データ）です。' },
};
const MODULE_NOTE = {
  tps: 'TPS43をカバーの裏に貼り、FFCをベースに通して、M2の皿ねじ4本で閉じます。組んだキャリアーを、上から受けに差し込みます。緑の板はTPS43の外形で、説明用です。',
  mk: 'MeKaBuをキャリアーにM2ねじ4本で固定し、キャリアーごと上から受けに差し込みます。',
};

const match = (ref, list) => list.some(p => ref.startsWith(p));
let chapter = 'overview', t = 1, playing = false, last = 0, dim = true, variant = 'tps';

function frame(mode) {
  const c = C[chapter];
  world.updateMatrixWorld(true);
  const target = new T.Box3();
  if (mode !== 'whole' && c.refs.length)
    for (const [ref, p] of Object.entries(parts)) if (match(ref, c.refs) && p.holder.visible) for (const m of p.meshes) target.expandByObject(m);
  if (target.isEmpty()) for (const p of Object.values(parts)) if (p.holder.visible) target.expandByObject(p.holder);
  const center = target.getCenter(new T.Vector3());
  const radius = Math.max(target.getBoundingSphere(new T.Sphere()).radius, 14) * (mode === 'whole' ? 1.0 : 1.25);
  const half = T.MathUtils.degToRad(camera.fov / 2), fit = Math.min(half, Math.atan(Math.tan(half) * camera.aspect));
  controls.target.copy(center);
  const dir = { whole: [0, 1, .62], detail: [.2, 1, .75], top: [0, 1, .001], bottom: [.15, -1, .45] }[mode] || [.2, 1, .7];
  camera.position.copy(center).add(new T.Vector3(...dir).normalize().multiplyScalar(radius / Math.sin(fit)));
  controls.update(); invalidate();
}

function apply() {
  const c = C[chapter], k = 1 - T.MathUtils.smoothstep(t, 0, 1), at = ORDER.indexOf(chapter);
  const other = MODULE[variant === 'tps' ? 'mk' : 'tps'];
  for (const [ref, p] of Object.entries(parts)) {
    const focus = match(ref, c.refs);
    const appear = Object.entries(APPEAR).find(([pre]) => ref.startsWith(pre));
    let shown = c.final || !appear || ORDER.indexOf(appear[1]) <= at;
    if (!c.final && at < ORDER.indexOf('c-insert') && match(ref, CASEALL)) shown = false;
    if (!c.final && at >= ORDER.indexOf('c-insert') && at < ORDER.indexOf('c-board') && match(ref, BOARD)) shown = false;
    if (c.only) shown = c.force ? match(ref, c.only) || (c.module && match(ref, MODULE[variant]) && !ref.startsWith('TPS_') && !ref.startsWith('MK_')) : shown && match(ref, c.only);
    if (ref.startsWith('PLATEFLAT_') && chapter !== 'bend') shown = false;
    if (match(ref, other)) shown = false;
    p.holder.visible = !!shown;
    p.holder.position.set(0, 0, 0);
    const off = c.offset && Object.entries(c.offset).find(([pre]) => ref.startsWith(pre));
    if (off) p.holder.position.set(...off[1]);
    else if (focus && c.move === 'drop') p.holder.position.y = (match(ref, c.below || FROM_BELOW) ? -24 : 28) * k;
    for (const m of p.meshes) {
      const fade = dim && c.refs.length && !focus && !c.board;
      const glow = focus && !c.board;
      m.material.opacity = fade ? .2 * m.userData.base : m.userData.base;
      m.material.depthWrite = !fade && m.userData.base === 1;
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
  $('badgeRef').textContent = id === 'c-module' ? (variant === 'tps' ? 'TPS43トラックパッド' : 'MeKaBuモジュール') : c.label;
  $('detail').textContent = id === 'c-module' ? MODULE_NOTE[variant] : c.note;
  const illus = Object.entries(parts).some(([r, p]) => match(r, c.refs) && p.illustrative && !match(r, MODULE[variant === 'tps' ? 'mk' : 'tps']));
  $('modelType').textContent = illus ? '一部は説明用の形状' : 'ケースと基板の設計データ（CAD）';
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
document.addEventListener('guide-chapter', e => { variant = e.detail.variant === 'mk' ? 'mk' : 'tps'; choose(e.detail.id); });
document.addEventListener('guide-pause', () => { playing = false; $('play').textContent = '再生'; });

try {
  const [, keys] = await Promise.all([loadMeshes(), res('alcor-keys.json').then(r => r.json())]);
  placeKeys(keys);
  resize();
  $('status').textContent = '';
  document.body.dataset.ready = 'true';
  document.dispatchEvent(new Event('guide-ready'));
} catch (e) {
  $('status').textContent = '3Dを表示できません。WebGLに対応したブラウザーで開いてください。（' + e.message + '）';
  console.error(e);
}
