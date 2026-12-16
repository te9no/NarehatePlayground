import { analyzeLog } from './cornix-log-diagnostics.mjs';
import { compareLinks, inputState, renderResult, resultText, splitHint } from './cornix-results.mjs';
import { maxLogBytes, readSerialLog } from './cornix-serial.mjs';

export function setupLogCheck() {
  const el = id => document.getElementById(id);
  const role = () => el('log-role').querySelector(':checked').value;
  const boxes = [...el('log-findings').querySelectorAll('[data-log-role]')];
  const boxFor = selected => boxes.find(b => b.dataset.logRole === selected);
  const text = el('log-text');
  const file = el('log-file');
  const read = el('read-log');
  const stop = el('stop-log');
  const status = el('log-status');
  const copied = el('log-copy-status');
  const fallback = el('log-copy-text');
  const records = new Map();
  const logs = new Map();
  const confirm = el('compare-confirm');
  let active = null;
  let keys = '';
  function showComparison() {
    const allAvailable = ['central', 'left', 'right'].every(r => logs.get(r)?.count != null);
    el('compare-label').hidden = !allAvailable;
    const result = compareLinks(logs, confirm.checked, keys);
    renderResult(el('split-verdict'), result);
    el('log-findings').hidden = records.size === 0;
    return result;
  }
  confirm.addEventListener('change', () => {
    clearCopy();
    showComparison();
  });
  inputState.addEventListener('keys', event => {
    keys = event.detail;
    clearCopy();
    showComparison();
  });

  function clearCopy() {
    copied.textContent = '';
    fallback.value = '';
    fallback.hidden = true;
  }
  function clearReading(selected) {
    clearCopy();
    const box = boxFor(selected);
    box.querySelector('ul').replaceChildren();
    box.hidden = true;
    records.delete(selected);
    logs.delete(selected);
    confirm.checked = false;
    showComparison();
  }
  function clearAll() {
    active?.abort();
    text.value = '';
    file.value = '';
    status.textContent = '';
    boxes.forEach(b => clearReading(b.dataset.logRole));
  }
  function chooseRole() {
    status.textContent = '';
    text.value = '';
    file.value = '';
    el('log-label').textContent = boxFor(role()).dataset.name + 'のログを貼り付け';
    text.placeholder = '例：LINK status role=' + (role() === 'central' ? 'central' : 'peripheral') + ' connections=…';
  }
  function diagnose(raw, selected) {
    clearReading(selected);
    if (new TextEncoder().encode(raw).length > maxLogBytes) throw new RangeError('Size limit');
    // Keep only fixed parser messages and normalized counts, never the log itself.
    const { rows, observation } = analyzeLog(raw, selected);
    const box = boxFor(selected);
    const result = splitHint(selected, observation);
    renderResult(el('log-verdict-' + selected), result);
    const summary = [resultText(box.dataset.name + 'の分割接続', result)];
    box.querySelector('[data-evidence-details]').hidden = rows.length === 0;
    box.querySelector('[data-evidence-details]').open =
      Boolean(observation?.issue && rows.length) || rows.some(row => /エラー|失敗/.test(row.title));
    for (const row of rows) {
      const line = document.createElement('li');
      const title = document.createElement('strong');
      title.textContent = row.title + '（' + row.line + '行目）';
      line.append(title, row.detail);
      box.querySelector('ul').append(line);
      summary.push(title.textContent);
    }
    logs.set(selected, observation);
    records.set(selected, summary.join('\n'));
    box.hidden = false;
    showComparison();
    status.textContent = box.dataset.name + 'の結果を下に表示しました。';
  }
  function lock(busy) {
    for (const id of ['log-role', 'read-log', 'parse-log', 'file-log', 'log-text']) {
      el(id).disabled = busy;
    }
  }
  async function collect(mode, input) {
    if (active) return;
    const selected = role();
    const controller = new AbortController();
    active = controller;
    lock(true);
    clearReading(selected);
    try {
      let raw;
      if (mode === 'serial') {
        status.textContent = '選択した機器のZMKログ用ポートを選んでください。';
        raw = await readSerialLog(navigator.serial, controller.signal, () => {
          status.textContent = boxFor(selected).dataset.name + 'のログを読み取り中（12秒）…';
          stop.hidden = false;
        });
      } else if (mode === 'file') {
        if (input.size > maxLogBytes) throw new RangeError('Size limit');
        raw = await input.text();
      } else {
        raw = text.value;
      }
      if (!controller.signal.aborted) diagnose(raw, selected);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof RangeError) {
        status.textContent = '256 KiBを超えています。直近の10〜15秒分に絞ってください。';
      } else if (mode === 'serial' && error?.name === 'NotFoundError') {
        status.textContent = 'ポートの選択をキャンセルしました。';
      } else if (mode === 'serial') {
        status.textContent = '読み取れませんでした。USB接続・ポートの使用状況を確認するか、ログを貼り付けてください。';
      } else {
        status.textContent = 'UTF-8のテキストか確認し、ログを貼り付けてください。';
      }
    } finally {
      text.value = '';
      file.value = '';
      active = null;
      stop.hidden = true;
      lock(false);
    }
  }
  el('log-role').addEventListener('change', chooseRole);
  el('parse-log').addEventListener('click', () => collect('text'));
  el('file-log').addEventListener('click', () => file.click());
  file.addEventListener('change', () => {
    if (file.files[0]) collect('file', file.files[0]);
  });
  if (window.isSecureContext && navigator.serial?.requestPort) {
    read.hidden = false;
    el('serial-info').textContent = 'ZMKログ用のポートを選択。115200 bps・読み取り専用（実機検証前）';
    read.addEventListener('click', () => collect('serial'));
    stop.addEventListener('click', () => {
      active?.abort();
      status.textContent = '読み取りを中止しました。';
    });
  }
  el('copy-log').addEventListener('click', async () => {
    const summary = [resultText('3台の照合', showComparison()), ...records.values()].join('\n\n');
    try {
      await navigator.clipboard.writeText(summary);
      copied.textContent = '判定結果だけをコピーしました。';
    } catch {
      fallback.value = summary;
      fallback.hidden = false;
      fallback.select();
      copied.textContent = '下の判定結果を手動でコピーしてください。';
    }
  });
  el('clear-logs').addEventListener('click', clearAll);
  window.addEventListener('pagehide', clearAll);
  chooseRole();
  document.getElementById('log-check-fallback').hidden = true;
  document.getElementById('log-check').hidden = false;
}
