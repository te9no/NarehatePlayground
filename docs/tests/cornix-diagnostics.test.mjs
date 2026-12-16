import test from 'node:test';
import assert from 'node:assert/strict';
import { testKeys, keyFinding, direction, pointerFinding, offerSplitRecovery } from '../src/lib/cornix-diagnostics.mjs';

test('only the four default keys are considered; partial input is not a split outage', () => {
  assert.deepEqual(testKeys, { left: ['Q', 'A'], right: ['P', 'J'] });
  assert.equal(keyFinding(0,2), 'left');
  assert.equal(keyFinding(2,0), 'right');
  assert.equal(keyFinding(0,0), 'neither');
  assert.equal(keyFinding(2,2), 'both');
  for (const n of [0,1,2]) {
    assert.equal(keyFinding(n,1), 'partial');
    assert.equal(keyFinding(1,n), 'partial');
  }
});

test('selective split recovery only applies to a missing half on known Madula versions', () => {
  for (const model of ['iqs','trackball','trackpoint','tps43','unknown']) {
    for (const finding of ['left','right','partial','neither','both',null]) {
      assert.equal(offerSplitRecovery(model, finding),
        !['tps43','unknown'].includes(model) && ['left','right'].includes(finding));
    }
  }
});

test('short movements and diagonals cannot trigger an inversion; browser Y is positive down', () => {
  assert.equal(direction(-23,6), null);
  assert.equal(direction(0,0), null);
  assert.equal(direction(24,23), 'unclear');
  assert.equal(direction(24,4), 'right');
  assert.equal(direction(-40,12), 'left');
  assert.equal(direction(-6,40), 'down');
  assert.equal(direction(6,-40), 'up');
});

test('rightward and upward pointer tests distinguish both inversions and swapped axes', () => {
  assert.equal(pointerFinding('right','up'), 'ok');
  assert.equal(pointerFinding('left','up'), 'horizontal');
  assert.equal(pointerFinding('right','down'), 'vertical');
  assert.equal(pointerFinding('left','down'), 'both');
  assert.equal(pointerFinding('up','left'), 'swapped');
  assert.equal(pointerFinding('right','left'), 'retry');
  assert.equal(pointerFinding('right','none'), 'missing');
  assert.equal(pointerFinding('none','none'), 'missing');
  assert.equal(pointerFinding('left',''), 'pending');
});
