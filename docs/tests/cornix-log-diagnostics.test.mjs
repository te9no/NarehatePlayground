import test from 'node:test';
import assert from 'node:assert/strict';
import { diagnoseLog } from '../src/lib/cornix-log-diagnostics.mjs';

const peer = '00:11:22:33:44:55 (random)';
const status = (role, c, p, n = c + p) =>
  'LINK status role=' + role + ' connections=' + n + ' local_central=' + c + ' local_peripheral=' + p;
const sample = status('central', 2, 1);
const lost = 'LINK disconnected peer=' + peer + ' reason=0x08';
const connected = 'LINK connected peer=' + peer + ' err=0x00';
const active = 'LINK host_profile index=0 active=1 open=0 connected=1 peer=' + peer;

test('Central counts the local central links separately from the host, not all connections', () => {
  const report = diagnoseLog('\r\n\x1b[32m[00:00:02.014,556] <inf> cornix_ble_link: ' + sample +
    '\x1b[0m\r\n' + active + '\r\n' + active.replace('index=0 active=1', 'index=1 active=0'), 'central');
  assert.deepEqual(report.map(item => item.line), [2, 3]);
  assert.match(report[0].title, /分割側のリンク：2件/);
  assert.match(report[0].detail, /計3件/);
  assert.match(report[1].title, /index=0.*接続中/);
  assert.doesNotMatch(JSON.stringify(report), /00:11|random/);
  assert.match(diagnoseLog(status('central', 1, 1), 'central')[0].detail, /どちら.*分かりません/);
});

test('Peripheral reports the local peripheral count, without inferring which half', () => {
  for (const half of ['left', 'right']) {
    const [offline] = diagnoseLog(status('peripheral', 0, 0), half);
    assert.match(offline.title, /中央側のリンク：0件/);
    assert.match(diagnoseLog(status('peripheral', 0, 1), half)[0].title, /中央側のリンク：1件/);
    assert.match(diagnoseLog(sample + '\n' + active, half)[0].title, /一致しません/);
  }
  assert.match(diagnoseLog(status('peripheral', 0, 1), 'central')[0].title, /一致しません/);
  assert.deepEqual(diagnoseLog(status('peripheral', 0, 0) + '\n' + sample, 'central'), [
    { ...diagnoseLog(sample, 'central')[0], line: 2 },
  ]);
});

test('only the last snapshot, active profile and subsequently observed event count', () => {
  const offline = active.replace('connected=1', 'connected=0');
  assert.match(diagnoseLog(offline, 'central')[0].title, /未接続/);
  assert.match(diagnoseLog(offline.replace('open=0', 'open=1'), 'central')[0].title, /未登録/);
  const capture = [sample, offline, lost, connected, sample, active].join('\n');
  const report = diagnoseLog(capture, 'central');
  assert.deepEqual(report.map(item => item.line), [5, 6]);
  assert.doesNotMatch(JSON.stringify(report), /切断|未接続|00:11/);
  assert.deepEqual(diagnoseLog(capture + '\n' + lost, 'central').map(item => item.line), [7]);
  assert.match(diagnoseLog(lost, 'right')[0].title, /切断.*reason=0x08/);
  assert.match(diagnoseLog(lost + '\r' + connected, 'left')[0].title, /接続成功/);
  assert.match(diagnoseLog(connected.replace('0x00', '0x3e'), 'left')[0].title, /失敗.*0x3E/);
  assert.deepEqual(diagnoseLog(capture + '\n*** Booting Zephyr OS build v4 ***', 'central'), []);
});

test('invalid, incomplete and unrelated fields do not become normal link counts', () => {
  for (const unrelated of ['', null, 'PMW3610 missing?', 'LINK detail peer=' + peer + ' local_role=central state=0 security=L1',
    'LINK identity id=0 addr=' + peer, 'LINK connected peer=' + peer,
    status('central', 1, 1, 1), status('central', 99, 0), sample + '9', sample + ' token=abc']) {
    assert.deepEqual(diagnoseLog(unrelated, 'central'), []);
  }
  assert.deepEqual(diagnoseLog(sample, 'foo'), []);
  assert.match(diagnoseLog(status('central', 0, 0, 1), 'central')[0].title, /役割が不明/);
});

test('cleanup summary preserves a prior error and never exposes the peer', () => {
  const report = diagnoseLog('Failed to remove split bond for ' + peer +
    ': -5\nSplit cleanup complete: removed=1; host profiles preserved', 'central');
  assert.equal(report.length, 2);
  assert.match(report[0].title, /エラー/);
  assert.match(report[1].detail, /ホスト.*保持/);
  assert.doesNotMatch(JSON.stringify(report), /00:11|random/);
});

test('PMW diagnostic stream is optional, with readiness distinct from read errors', () => {
  const ready = 'PMW_DIAG device=private-name zephyr_ready=1 async_ready=1 init_err=0 runtime_err=0';
  const failed = ready.replace('init_err=0', 'init_err=-5');
  const motion = 'PMW_DIAG motion read_err=-5 status=0x00 x=0 y=0';
  const reg = 'PMW_DIAG reg=product_id address=0x00 ';
  const captures = [failed, ready, motion, reg + 'read_err=-5', 'PMW_DIAG surface read_err=-5'];
  assert.match(diagnoseLog(failed, 'central')[0].title, /初期化エラー/);
  assert.match(diagnoseLog(ready.replace('runtime_err=0', 'runtime_err=-1'), 'central')[0].title, /設定取得エラー/);
  const report = diagnoseLog(captures.join('\n'), 'central');
  assert.deepEqual(report.map(item => item.line), [2, 3, 4, 5]);
  assert.match(report[0].title, /準備完了を確認$/);
  assert.doesNotMatch(JSON.stringify(report), /private-name/);
  captures.push(motion.replace('read_err=-5', 'read_err=0'), reg + 'value=0x3e',
    'PMW_DIAG surface squal=1 shutter=2 pixel=1/2/3');
  assert.deepEqual(diagnoseLog(captures.join('\n'), 'central'), [report[0]]);
  assert.deepEqual(diagnoseLog('PMW_DIAG runtime cpi=400 force_awake=0', 'central'), []);
});

test('reports exclude arbitrary input, even when it is in the peer or device field', () => {
  const token = '<script>private-id</script>';
  const report = diagnoseLog([active, connected, lost].join('\n').replaceAll(peer, token), 'central');
  assert.equal(report.length, 1);
  assert.deepEqual(Object.keys(report[0]), ['title', 'detail', 'line']);
  assert.doesNotMatch(JSON.stringify(report), /private-id|script/);
});
