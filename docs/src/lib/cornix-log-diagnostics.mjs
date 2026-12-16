// te9no/zmk-keyboard-cornix 5d38f8a: src/{ble_link_monitor,split_bond_reset,
// pmw3610_diagnostics}.c. Never copy log text, device names or peers to a report.
function snapshot(isCentral, total, central, peripheral) {
  // bt_conn_foreach enumerates LE objects, not just connected, usable links.
  // A failed bt_conn_get_info adds to total but to neither role.
  const counts = '無線リンクの集計：計' + total + '件（local_central=' + central +
    '、local_peripheral=' + peripheral + '）。';
  if (total > central + peripheral) {
    return ['役割が不明なリンクがあります', counts + '情報を取得できなかった接続があります。次の LINK status を確認してください。'];
  }
  if (isCentral) {
    const hint = [
      '左右の電源と通常版ファームを確認し、起動後にもう一度採取してください。',
      'どちらの側かは件数だけでは分かりません。左右それぞれのログとキー入力を確認してください。',
      '左右が両方使えるとは限りません。キー入力を左右別に試してください。',
    ][central] ?? '通常の左右2台より多い集計です。次の LINK status と見比べてください。';
    return ['中央機器から見た分割側のリンク：' + central + '件', counts +
      '通常、local_peripheral はPCなどのホスト側で、USBは含みません。' + hint];
  }
  return ['ペリフェラルから見た中央側のリンク：' + peripheral + '件', counts +
    (peripheral ? '中央機器側の集計とキー入力も確認してください。'
      : '中央機器とこの側の電源を確認し、数秒待ってもう一度採取してください。') +
    'ログの役割だけでは左右を区別できません。'];
}

export function analyzeLog(text, role) {
  if (typeof text !== 'string' || !['central', 'left', 'right'].includes(role)) {
    return { rows: [], observation: null };
  }
  let observation = text.trim() ? null : { issue: 'empty' };
  let previousCount;
  let mixed = false;
  const results = new Map();
  let recordedRole;
  let line = 0;
  function put(kind, title, detail) {
    results.set(kind, { title, detail, line });
  }

  // Preserve capture order. Zephyr timestamps are relative to each boot.
  for (const raw of text.split(/\r\n?|\n/)) {
    line++;
    if (raw.length > 2048) continue;
    const row = raw.replace(/\x1b\[[\d;]*m/g, '').trim();
    if (/^\*{3} Booting (?:Zephyr|ZMK)\b/.test(row)) {
      results.clear();
      recordedRole = undefined;
      observation = null;
      previousCount = undefined;
      mixed = false;
      continue;
    }
    const status = row.match(/\bLINK status role=(central|peripheral) connections=(\d{1,2}) local_central=(\d{1,2}) local_peripheral=(\d{1,2})$/);
    if (status) {
      const [, observed, total, central, peripheral] = status;
      if (+total > 16 || +central + +peripheral > +total) continue;
      if (recordedRole && recordedRole !== observed) {
        mixed = true;
        results.clear();
      }
      recordedRole = observed;
      results.delete('event');
      results.delete('profile'); // active profile is logged after each status
      const isCentral = observed === 'central';
      const count = isCentral ? +central : +peripheral;
      if (previousCount != null && previousCount !== count) mixed = true;
      previousCount = count;
      if (isCentral !== (role === 'central')) {
        observation = { issue: 'role' };
        put('role', 'ログの役割と入力欄が一致しません',
          isCentral ? '中央機器（Central）のログです。中央の欄で確認してください。'
            : 'ペリフェラルのログです。接続した実機に合わせて左か右の欄で確認してください。');
      } else {
        observation = mixed ? { issue: 'mixed' } :
          +total !== +central + +peripheral || count > (isCentral ? 2 : 1) || (!isCentral && +central)
            ? { issue: 'unclear' } : { count };
        put('status', ...snapshot(isCentral, +total, +central, +peripheral));
      }
      continue;
    }
    if (results.has('role')) continue;

    const event = row.match(/\bLINK (?:connected peer=.+? err|disconnected peer=.+? reason)=0x([\da-fA-F]{2})$/);
    if (event) {
      const code = '0x' + event[1].toUpperCase();
      const disconnect = event[0].startsWith('LINK disconnected');
      put('event', disconnect ? '無線の切断を記録（reason=' + code + '）'
        : code === '0x00' ? '無線の接続成功を記録' : '無線の接続失敗を記録（err=' + code + '）',
      '1件の接続イベントです。現在の接続数や原因は分かりません。次の LINK status まで記録してください。');
      if (observation) observation = { issue: 'mixed' };
      results.delete('status');
      results.delete('profile');
      continue;
    }
    const profile = row.match(/\bLINK host_profile index=(\d{1,2}) active=1 open=([01]) connected=([01]) peer=.+$/);
    if (profile && role === 'central' && +profile[1] < 16) {
      const state = profile[3] === '1' ? '接続中' : profile[2] === '1' ? '未登録' : '未接続';
      put('profile', '選択中のホスト設定（index=' + Number(profile[1]) + '）：' + state,
        'PCなどとの無線接続の情報です。左右間の接続やUSB出力とは別です。');
      continue;
    }

    // The summary is emitted even after individual unpair/delete failures.
    if (/\bFailed to (?:load saved split peripheral addresses|remove split bond for .+|read split address setting .+|delete ble\/peripheral_addresses\/\d+): -?\d{1,4}$/.test(row)) {
      put('cleanupError', '分割側の接続情報の処理でエラー', '完了行があっても一部の処理は失敗しています。設定を消し直す前にこの結果を共有してください。');
    }
    const cleanup = row.match(/\bSplit cleanup complete: removed=([0-2]); host profiles preserved$/);
    if (cleanup) {
      put('cleanup', '分割側の整理処理が終了（removed=' + Number(cleanup[1]) + '）',
        'ホストの登録情報は保持されています。通常版に戻してから、左右の再接続を確認してください。');
    }

    // PMW_DIAG is optional. An absent diagnostic stream is not a sensor error.
    if (!row.includes('PMW_DIAG ')) continue;
    const device = row.match(/\bPMW_DIAG device=.+? zephyr_ready=([01]) async_ready=([01]) init_err=(-?\d{1,4}) runtime_err=(-?\d{1,4})$/);
    if (device) {
      const [, zephyr, asyncReady, init, runtime] = device;
      const ready = zephyr === '1' && asyncReady === '1' && !+init && !+runtime;
      put('sensor', +init ? 'PMW3610の初期化エラー' : +runtime ? 'PMW3610の設定取得エラー'
        : ready ? 'PMW3610の準備完了を確認' : 'PMW3610の準備完了を確認できません',
      'zephyr_ready=' + zephyr + '、async_ready=' + asyncReady + '、init_err=' + Number(init) +
        '、runtime_err=' + Number(runtime) + '。' +
        (ready ? '実際の移動はポインターのテストで確認してください。' : '次の診断周期でも同じ結果か確認してください。'));
    } else if (/\bPMW_DIAG no PMW3610 devicetree instances$/.test(row)) {
      put('sensor', 'PMW3610の定義がありません', 'ファームの対象機種を確認してください。実機の故障を示すログではありません。');
    }
    const read = row.match(/\bPMW_DIAG (motion|surface|reg=(?:product_id|revision_id|observation|performance) address=0x[\da-fA-F]{2}) read_err=(-?\d{1,4})(?: status=0x[\da-fA-F]{2} x=-?\d{1,4} y=-?\d{1,4})?$/);
    if (read) {
      const kind = read[1].split(' ')[0];
      const part = kind === 'motion' ? '動き' : kind === 'surface' ? '表面情報' : 'レジスター';
      if (+read[2]) {
        put(kind, 'PMW3610：' + part + 'の読み取りエラー', 'read_err=' + Number(read[2]) +
          '。繰り返す場合は電源を切ってセンサーの接続を確認してください。');
      } else {
        results.delete(kind);
      }
    }
    const ok = row.match(/\bPMW_DIAG (surface|reg=(?:product_id|revision_id|observation|performance)) (?:squal=\d+ shutter=\d+ pixel=\d+\/\d+\/\d+|address=0x[\da-fA-F]{2} value=0x[\da-fA-F]{2})$/);
    if (ok) results.delete(ok[1]);
  }
  return { rows: [...results.values()].sort((a, b) => a.line - b.line), observation };
}

export function diagnoseLog(text, role) {
  return analyzeLog(text, role).rows;
}
