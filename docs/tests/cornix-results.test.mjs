import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeLog } from '../src/lib/cornix-log-diagnostics.mjs';
import { keyHint, pointerHint, splitHint, compareLinks, resultText } from '../src/lib/cornix-results.mjs';

function snapshot(role, childCount, hostCount = 0) {
  const c = role === 'central' ? childCount : 0;
  const p = role === 'central' ? hostCount : childCount;
  return 'LINK status role=' + (role === 'central' ? 'central' : 'peripheral') +
    ' connections=' + (c + p) + ' local_central=' + c + ' local_peripheral=' + p;
}
function samples(c, l, r) {
  return new Map([['central', c], ['left', l], ['right', r]].map(([role, n]) => [
    role, analyzeLog(snapshot(role, n, 1), role).observation,
  ]));
}
test('one split link, left down, right up: uncertain until comparable; then isolate left, not a fault verdict', () => {
  const logs = samples(1, 0, 1);
  assert.equal(splitHint('central', logs.get('central')).state, 'abnormal');
  assert.match(splitHint('central', logs.get('central')).cause, /どちらが未接続か分かりません/);
  assert.equal(splitHint('left', logs.get('left')).state, 'abnormal');
  assert.equal(splitHint('right', logs.get('right')).state, 'normal');
  assert.equal(compareLinks(logs, false, 'left').state, 'pending');
  const report = compareLinks(logs, true, 'left');
  assert.equal(report.state, 'abnormal');
  assert.match(report.symptom, /左の分割接続が不足している可能性/);
  assert.match(report.steps[0], /電源と充電.*近づけて電源を入れ直/);
  assert.match(report.steps[2], /PCとの登録を残す/);
  assert.match(report.cause, /故障とは断定できません/);
});
test('central two and both one with no left keys: link verdict normal only; work on keymap and matrix', () => {
  const logs = samples(2, 1, 1);
  const report = compareLinks(logs, true, 'left');
  assert.equal(report.state, 'normal');
  assert.match(report.cause, /キー未入力と分割リンクは別/);
  assert.match(report.cause, /配列、レイヤー、スイッチやマトリクス/);
  assert.match(report.steps[0], /接続登録は消去しません/);
  assert.equal(keyHint('left', '左 0/2・右 2/2').state, 'abnormal');
  assert.equal(keyHint('both', '左 2/2・右 2/2').state, 'normal');
  assert.equal(keyHint('neither', '左 0/2・右 0/2').state, 'pending');
});
test('missing/role mismatch, mixed and inconsistent captures are never marked healthy or investigated as hardware', () => {
  const [c2, c1, l1] = [snapshot('central', 2), snapshot('central', 1), snapshot('left', 1)];
  for (const [role, log] of [
    ['central',''], ['central', 'LINK identity id=0 addr=ab'],
    ['left', c2], ['right', c1 + '\n' + l1], ['central', c2 + '\n' + c1],
    ['central', c2 + '\nLINK disconnected peer=AA:BB reason=0x3e'],
    ['central', snapshot('central', 3)],
  ]) {
    const { observation } = analyzeLog(log, role);
    const report = splitHint(role, observation);
    assert.equal(report.state, 'pending', log);
    assert.doesNotMatch(resultText(role, report), /AA:BB|addr=ab|全消去|故障です/);
  }
  assert.equal(compareLinks(samples(2,0,1), true).state, 'pending');
  assert.equal(compareLinks(new Map([['central', {count:2}]]), true).state, 'pending');
});
test('both cursor axes inverted: direction adjustment before checking firmware or physical orientation', () => {
  const report = pointerHint('both', '右へ → 左 ／ 上へ → 下', true);
  assert.equal(report.state, 'abnormal');
  assert.match(report.symptom, /左右・上下とも逆/);
  assert.match(report.steps[0], /^DYA Studio/);
  assert.match(report.steps[1], /madula_trackball\.uf2.*指定の向き/);
  assert.match(report.steps[1], /接続は消去しません/);
  assert.equal(pointerHint('ok','',true).state, 'normal');
  assert.equal(pointerHint('retry','',true).state, 'pending');
});
