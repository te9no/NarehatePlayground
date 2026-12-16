import { getFirmwareSet, firmwareUrl } from './cornix-firmware-guide.mjs';
import { testKeys, directions, keyFinding, direction, pointerFinding, offerSplitRecovery } from './cornix-diagnostics.mjs';

const keyTitles = {
  left: '左からの入力を確認できません', right: '右からの入力を確認できません',
  both: '左右の入力を確認しました', neither: '両側とも入力を確認できません',
  partial: '反応しなかったキーがあります',
};
const pointerTitles = {
  ok: '右・上とも操作どおりです', both: '左右・上下とも逆です',
  horizontal: '左右が逆です', vertical: '上下が逆です',
  swapped: '縦と横の軸が入れ替わっています', missing: '動かない方向があります',
  retry: '同じ軸に動きました。再測定してください',
};

export function setupInputCheck() {
  const byId = id => document.getElementById(id);
  const device = byId('check-device');
  const keys = byId('check-keys');
  const finish = byId('finish-keys');
  const manualKeys = byId('manual-keys');
  const pad = byId('pad');
  const measure = byId('measure');
  const manualAxes = [byId('manual-axis-0'), byId('manual-axis-1')];
  const points = [...byId('input-check').querySelectorAll('[data-code]')];
  const allowed = new Map(points.map(k => [k.dataset.code, k]));
  const findings = { keys: '', pointer: '' };
  const seen = new Set();
  const report = byId('observations');
  const split = byId('split-help');
  const keyStatus = byId('key-state');
  const pointerStatus = byId('pointer-state');
  const keyIntro = keyStatus.textContent;
  const pointerIntro = pointerStatus.textContent;
  let origin = null;
  let nextAxis = 0;
  let listening = false;
  function updateReport() {
    const lines = Object.values(findings).filter(Boolean);
    byId('diagnosis-report').hidden = !lines.length;
    report.value = lines.length ? [getFirmwareSet(device.value).central.name, ...lines].join('\n') : '';
    byId('copy-state').textContent = '';
  }
  function result(id, title, detail) {
    const box = byId(id);
    box.querySelector('strong').textContent = title;
    box.querySelector('p').textContent = detail;
    box.hidden = false;
  }
  function stopKeys() {
    if (!listening) return;
    listening = false;
    keys.classList.remove('active');
    keys.textContent = 'キーを調べる';
    keyStatus.textContent = '測定を停止しました。4つとも試した場合は「判定する」を押してください。';
  }
  function clearKeys() {
    stopKeys();
    seen.clear();
    points.forEach(el => el.classList.remove('hit'));
    finish.disabled = true;
    manualKeys.value = '';
    keys.textContent = 'キーを調べる';
    keyStatus.textContent = keyIntro;
    byId('key-result').hidden = true;
    split.open = false;
    split.hidden = true;
    findings.keys = '';
    updateReport();
  }
  function showKeys(finding, counts) {
    const half = finding === 'left' ? '左' : '右';
    const details = {
      left: '', right: '',
      neither: '中央機器をデータ通信対応のUSBケーブルでPCに直接つなぎ、出力先をUSBにして再確認します。ポインターが動くなら、左右の電源と通常版ファームを確認。左右を直接PCに登録する必要はありません。',
      partial: 'キーの割り当てとレイヤーを確認。別の文字キーでも試し、同じ1キーだけならスイッチやキーマップから調べます。接続設定は消さないでください。',
      both: '試したキーの入力が届いています。ポインターだけの問題なら、左右の接続を消さずに方向を調べてください。',
    };
    const oneSide = finding === 'left' || finding === 'right';
    const advice = oneSide
      ? half + 'の電源・充電とキー割り当てを確認。中央機器は1台だけにし、左右を近づけて3台とも電源を入れ直します。次に上の3ファイルと左右の書き込み先を照合。別の文字キーでも試し、PCとの接続登録は残してください。'
      : details[finding];
    result('key-result', keyTitles[finding], advice);
    byId('tps-help').hidden = !oneSide || device.value !== 'tps43';
    split.open = false;
    split.hidden = !offerSplitRecovery(device.value, finding);
    findings.keys = (counts ? '自動：' + counts : '手動：') + keyTitles[finding];
    updateReport();
  }
  function finishKeys() {
    stopKeys();
    const count = side => testKeys[side].filter(k => seen.has('Key' + k)).length;
    const left = count('left');
    const right = count('right');
    const counts = '左 ' + left + '/2・右 ' + right + '/2　';
    finish.disabled = true;
    keyStatus.textContent = counts + '標準配列での結果です。';
    showKeys(keyFinding(left, right), counts);
  }
  keys.addEventListener('click', () => {
    clearKeys();
    keys.focus({ preventScroll: true });
    listening = true;
    keys.classList.add('active');
    keys.textContent = 'キーを測定中';
    finish.disabled = false;
    keyStatus.textContent = 'このボタンにフォーカスがある間だけ測定します。Escまたは枠外で停止。';
  });
  keys.addEventListener('keydown', event => {
    if (!listening) return;
    if (event.key === 'Escape') return stopKeys();
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    const key = allowed.get(event.code);
    if (!key) return;
    event.preventDefault();
    key.classList.add('hit');
    seen.add(event.code);
    if (seen.size === allowed.size) finishKeys();
  });
  keys.addEventListener('blur', stopKeys);
  finish.addEventListener('click', finishKeys);
  manualKeys.addEventListener('change', () => {
    const finding = manualKeys.value;
    clearKeys();
    manualKeys.value = finding;
    if (finding) showKeys(finding);
  });

  function stopPointer() {
    if (!origin) return;
    origin = null;
    pad.classList.remove('active');
    pointerStatus.textContent = '測定を止めました。中央のボタンからやり直してください。';
  }
  function clearPointer() {
    stopPointer();
    nextAxis = 0;
    manualAxes.forEach(select => { select.value = ''; });
    measure.textContent = '→ 右へ';
    pointerStatus.textContent = pointerIntro;
    byId('pointer-result').hidden = true;
    findings.pointer = '';
    updateReport();
  }
  function showDirection(mode) {
    const [x, y] = manualAxes.map(select => select.value);
    const finding = pointerFinding(x, y);
    const observed = '右へ → ' + (directions[x] || '未測定') + ' ／ 上へ → ' + (directions[y] || '未測定');
    pointerStatus.textContent = observed;
    byId('pointer-result').hidden = true;
    findings.pointer = '';
    if (finding === 'pending') return updateReport();
    const hints = {
      ok: '今回の操作で方向のずれは見られません。',
      retry: '他のポインティング機器から手を離し、2回とも指定された方向だけに動かしてください。',
      missing: 'キー入力が届くか、使用中のモジュールと中央機器用のファームが一致するかを確認します。配線を確認するときはUSBと電池を外してください。',
    };
    const tb = device.value === 'trackball' && !hints[finding];
    byId('tb-help').hidden = !tb;
    result('pointer-result', pointerTitles[finding], hints[finding] ||
      (tb ? '左右のキー接続を消去せず、ポインターの設定から調べます。' :
        '再測定して同じなら、中央機器の種類と通常版のファイル名、ポインターの方向設定を確認します。左右の登録は消さないでください。'));
    findings.pointer = mode + '：' + observed + '　' + pointerTitles[finding];
    updateReport();
  }
  measure.addEventListener('click', event => {
    if ((event.pointerType && event.pointerType !== 'mouse') || !event.detail || event.sourceCapabilities?.firesTouchEvents) {
      pointerStatus.textContent = 'マウスのクリックが必要です。難しい場合は「手動で入力」から選んでください。';
      return;
    }
    if (!nextAxis) clearPointer();
    origin = { x: event.clientX, y: event.clientY };
    pad.classList.add('active');
    pointerStatus.textContent = nextAxis ? '上方向に動かしてください。' : '右方向に動かしてください。';
  });
  pad.addEventListener('pointermove', event => {
    if (!origin || event.pointerType !== 'mouse' || event.buttons) return;
    const axis = direction(event.clientX - origin.x, event.clientY - origin.y);
    if (!axis) return;
    stopPointer();
    if (axis === 'unclear') {
      pointerStatus.textContent = '斜めに動きました。中央をもう一度クリックして、まっすぐ動かしてください。';
      return;
    }
    manualAxes[nextAxis].value = axis;
    nextAxis = 1 - nextAxis;
    measure.textContent = nextAxis ? '↑ 上へ' : '再測定 → 右へ';
    showDirection('自動');
  });
  pad.addEventListener('pointerleave', stopPointer);
  pad.addEventListener('pointercancel', stopPointer);
  measure.addEventListener('blur', stopPointer);
  manualAxes.forEach(select => select.addEventListener('change', () => {
    stopPointer();
    nextAxis = 0;
    measure.textContent = '→ 右へ';
    showDirection('手動');
  }));

  function reset() {
    clearKeys();
    clearPointer();
    const { central } = getFirmwareSet(device.value);
    byId('central-restore').textContent = central.normal;
    byId('central-restore').href = firmwareUrl(central.normal);
    byId('pointer-name').textContent = central.id === 'trackball' ? 'Madulaのボール' : central.description;
  }
  function syncFromGuide() {
    const selection = document.querySelector('#central-choice input:checked');
    if (selection) device.value = selection.value;
    reset();
  }
  document.getElementById('central-choice')?.addEventListener('change', syncFromGuide);
  device.addEventListener('change', () => {
    const radio = [...document.querySelectorAll('#central-choice input')].find(el => el.value === device.value);
    if (radio) {
      radio.checked = true;
      radio.dispatchEvent(new Event('change', { bubbles: true }));
    } else reset();
  });
  window.addEventListener('blur', () => { stopKeys(); stopPointer(); });
  window.addEventListener('pagehide', reset);
  byId('clear-result').addEventListener('click', () => { reset(); device.focus(); });
  byId('copy-result').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(report.value);
      byId('copy-state').textContent = 'コピーしました。';
    } catch {
      report.select();
      byId('copy-state').textContent = '選択した文字列を手動でコピーしてください。';
    }
  });
  syncFromGuide();
  document.getElementById('input-check-fallback').hidden = true;
  document.getElementById('input-check').hidden = false;
}
