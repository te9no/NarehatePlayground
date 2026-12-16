export const maxLogBytes = 256 * 1024;

// Called only after an explicit user gesture. The browser, not the page,
// chooses which port to grant. Never probe a port with a write or use 1200 bps.
export async function readSerialLog(serial, signal, onStart, durationMs = 12000) {
  signal.throwIfAborted();
  const port = await serial.requestPort();
  signal.throwIfAborted();
  await port.open({ baudRate: 115200 });
  let reader;
  let timer;
  let doneByTimer = false;
  const cancel = () => { reader.cancel().catch(() => {}); };
  try {
    signal.throwIfAborted();
    reader = port.readable.getReader();
    signal.addEventListener('abort', cancel, { once: true });
    timer = setTimeout(() => { doneByTimer = true; cancel(); }, durationMs);
    onStart();
    const decoder = new TextDecoder();
    let text = '';
    let bytes = 0;
    while (!doneByTimer) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) {
        if (!doneByTimer) throw new Error('Disconnected');
        break;
      }
      bytes += value.byteLength;
      if (bytes > maxLogBytes) throw new RangeError('Size limit');
      text += decoder.decode(value, { stream: true });
    }
    // A recording can start/end inside a line. The first partial line is
    // handled by the parser; discard an unterminated final record.
    text += decoder.decode();
    return text.slice(0, Math.max(text.lastIndexOf('\n'), text.lastIndexOf('\r')) + 1);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
    reader?.releaseLock();
    await port.close();
  }
}
