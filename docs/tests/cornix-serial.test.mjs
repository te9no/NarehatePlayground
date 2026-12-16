import test from 'node:test';
import assert from 'node:assert/strict';
import { readSerialLog, maxLogBytes } from '../src/lib/cornix-serial.mjs';

function fixture(onStream) {
  const actions = [];
  const port = {
    open: async opts => {
      actions.push(opts);
      port.readable = new ReadableStream({ start: onStream });
    },
    get writable() { assert.fail('diagnosis must never access the write stream'); },
    close: async () => {
      assert.equal(port.readable.locked, false);
      actions.push('close');
    },
  };
  const serial = { requestPort: async () => { actions.push('pick'); return port; } };
  return { actions, serial, controller: new AbortController() };
}
const expected = ['pick', { baudRate: 115200 }, 'close'];

test('one explicit picker, 115200, reads split UTF-8 records and drops partial trailing lines', async () => {
  const { actions, serial, controller } = fixture(stream => {
    const bytes = new TextEncoder().encode('機器：LINK sta');
    stream.enqueue(bytes.slice(0,2));
    stream.enqueue(bytes.slice(2));
    stream.enqueue(new TextEncoder().encode('tus\nLINK truncated'));
  });
  assert.equal(await readSerialLog(serial,controller.signal,() => {},20), '機器：LINK status\n');
  assert.deepEqual(actions, expected);
});

test('canceling port selection cannot open a device', async () => {
  const { actions, serial, controller } = fixture();
  controller.abort();
  await assert.rejects(readSerialLog(serial, controller.signal, () => {}), { name: 'AbortError' });
  assert.deepEqual(actions, []);
  const picker = { requestPort: async () => { throw new DOMException('cancel', 'NotFoundError'); } };
  await assert.rejects(readSerialLog(picker, new AbortController().signal, () => {}), { name:'NotFoundError' });
});

test('stopping a pending read or unplugging releases the reader and closes the port', async () => {
  const { actions, serial, controller } = fixture();
  await assert.rejects(readSerialLog(serial, controller.signal, () => setTimeout(() => controller.abort(),5)), { name:'AbortError' });
  assert.deepEqual(actions, expected);
  for (const halt of [stream => stream.close(), stream => stream.error(new Error('unplugged'))]) {
    const s = fixture(halt);
    await assert.rejects(readSerialLog(s.serial, s.controller.signal, () => {}));
    assert.deepEqual(s.actions, expected);
  }
});

test('excessive output stops recording, even with no newlines', async () => {
  const s = fixture(stream => stream.enqueue(new Uint8Array(maxLogBytes + 1)));
  await assert.rejects(readSerialLog(s.serial,s.controller.signal,() => {}), RangeError);
  assert.deepEqual(s.actions, expected);
});
