export const verdictLabel = { normal: '正常', abnormal: '異常', pending: '判定保留' };
export const names = { central: '中央', left: '左', right: '右' };

function verdict(state, symptom, evidence, cause, ...steps) {
  return { state, symptom, evidence, cause, steps };
}
const splitPower = '中央機器は1台にし、左右の電源と充電を確認します。3台を近づけて電源を入れ直してください。';
const splitFirmware = '中央・左・右の通常版ファームと書き込み先を照合し、数秒待ってログとキーをもう一度確認します。';

export function splitHint(role, observation) {
  if (observation?.issue) {
    const why = {
      role: ['役割が一致しません', '選んだ機器とログの役割が異なります。', '中央機器用と左右用で、USBポートまたはログを取り違えた可能性があります。'],
      mixed: ['ログ内で状態が変化しています', '集計が揃わない、または最後の集計後に接続・切断の記録があります。', '起動直後や接続切り替え中、または別機器のログが混在した可能性があります。'],
      unclear: ['想定と異なる接続数です', '役割が不明な接続、または通常構成の上限を超える記録があります。', '集計時点で接続が移行中か、通常とは別の構成で動いている可能性があります。'],
      empty: ['ログが空です', 'LINK status を確認できません。', 'ログ用ではないUSBポート、充電専用ケーブル、通常版以外のファームなどが考えられます。'],
    }[observation.issue];
    if (why) return verdict('pending', ...why, 'COM番号の見分け方に戻り、機器1台のZMKログを10〜15秒分採り直してください。');
  }
  if (observation?.count == null) {
    return verdict('pending', '分割接続は未確認', '役割と件数が揃った LINK status がありません。', 'ログが短い、ログ用ポートではない、または対応するログを出さないファームの可能性があります。',
      'USBポートと通常版ファームを確認し、10〜15秒分を採り直してください。');
  }
  const central = role === 'central';
  const target = central ? 2 : 1;
  const side = names[role];
  const count = observation.count;
  const evidence = (central ? 'local_central=' : 'local_peripheral=') + count + '（期待値 ' + target + '）';
  if (count === target) {
    return verdict('normal', central ? '左右2台分の接続を集計' : side + 'から中央への接続を集計', evidence,
      'このログ時点の分割リンク数は期待どおりです。キー入力やPCへの出力までは分かりません。',
      '左右のキーを入力テストで確認してください。反応しないキーがあれば配列・レイヤーを先に確認します。');
  }
  return verdict('abnormal', central ? '中央から見た子機の接続が不足' : side + 'から中央への接続がない', evidence,
    (central ? '中央の件数だけでは、どちらが未接続か分かりません。' : '') +
      '電源・充電、起動直後、距離、通常版ファームの取り違え、以前の分割ペアリング情報が候補です。',
    splitPower, splitFirmware);
}

export function keyHint(finding, counts = '') {
  const evidence = counts || '左右の文字キーを試した結果（手動入力）';
  if (finding === 'both') return verdict('normal', '左右の入力を確認しました', evidence,
    '試したキーは届いています。すべてのキーやポインターを確認したわけではありません。',
    'ポインターだけの問題なら、接続登録を変更せず方向テストを行ってください。');
  if (finding === 'left' || finding === 'right') {
    const side = names[finding];
    return verdict('abnormal', side + 'からの入力を確認できません', evidence,
      side + 'の電源・分割無線、キー割り当てやスイッチ・マトリクスが候補です。キー入力だけでは切り分けできません。',
      '基本レイヤーに戻し、' + side + 'の別の文字キーでも試してください。',
      '中央と左右のログを診断します。接続がなければ電源・再起動・距離から、接続が揃うなら配列とスイッチの確認から。');
  }
  if (finding === 'partial') return verdict('abnormal', '反応しなかったキーがあります', evidence,
    'キー割り当て・レイヤーや、特定のキーだけならスイッチやマトリクスが候補です。',
    '基本レイヤーで同じキーと他の文字キーを再確認します。接続設定は消さずに切り分けてください。');
  return verdict(counts ? 'pending' : 'abnormal', '両側とも入力を確認できません', evidence,
    '測定中に試せていない、別レイヤー、PCへの出力先が違う、または左右とも接続していない可能性があります。',
    '中央機器を通信対応のUSBでPCへ直接つなぎ、出力先をUSBにして、テキストエディターで確認します。',
    'まだ反応しなければ、左右の電源とログを確認してください。左右を個別にPCに登録する必要はありません。');
}

export function pointerHint(finding, observed, isTrackball) {
  const symptoms = {
    ok: '右・上とも操作どおりです', both: '左右・上下とも逆です',
    horizontal: '左右が逆です', vertical: '上下が逆です', swapped: '縦と横の軸が入れ替わっています',
    missing: '動かない方向があります', retry: '操作と移動方向が揃いません', pending: '2方向の測定がまだ揃っていません',
  };
  const v = (state, cause, ...steps) => verdict(state, symptoms[finding], observed, cause, ...steps);
  if (finding === 'pending' || finding === 'retry') return v('pending',
    '2方向を別々に測定できていないか、別の機器の操作が混じった可能性があります。',
    '他のポインティング機器から手を離し、ボタンの矢印どおりに1方向ずつ試してください。');
  if (finding === 'ok') return v('normal', '今回の操作で方向のずれは見られません。', '日常操作でも右・上・斜めを確認してください。');
  if (finding === 'missing') return v('abnormal', '中央機器との接続、通常版ファームとモジュールの不一致、センサーや配線が候補です。',
    'まずキー入力が届くかを試し、搭載モジュールと通常版のファイル名を照合してください。',
    '配線を確認するときはUSBと電池を外してください。');
  if (isTrackball) return v('abnormal', '標準ファームの取り付け方向補正に加わるDYA Studioの方向設定や、モジュールの取り付け向きが候補です。',
    'DYA Studioの現設定を控え、追加の反転・軸入れ替えを元に戻して再測定します。',
    '変わらなければ、使用中の通常版が madula_trackball.uf2 か、モジュールが指定の向きかを確認します。左右の接続は消去しません。');
  return v('abnormal', '方向設定、搭載モジュールとファームの不一致、取り付け向きが候補です。',
    '再測定して同じなら、モジュールに合う通常版かと方向設定を確認します。左右の接続は消去しません。');
}

export function compareLinks(logs, comparable, key = '') {
  const values = ['central', 'left', 'right'].map(role => logs.get(role)?.count);
  const evidence = values.map((n,i) => ['中央', '左', '右'][i] + (n == null ? ' 未確認' : ' ' + n)).join(' ／ ');
  if (values.some(n => n == null)) return verdict('pending', '3台分の有効な集計がまだありません', evidence,
    '中央の件数だけでは左右を特定できません。', '表示されたCOM番号を確認しながら、中央・左・右を順に測定してください。');
  const [c, l, r] = values;
  if (c !== l + r) return verdict('pending', '中央と左右の集計が一致しません', evidence,
    '取得の間に接続が変わったか、古いログ・別の機器が混ざった可能性があります。',
    '3台をつないだまま、同じ条件で中央・左・右のログを採り直してください。消去は不要です。');
  if (!comparable) return verdict('pending', '接続台数は整合。採取条件は未確認', evidence,
    '別々の時点のログなので、数が合っていても同じ接続状態とは限りません。',
    '同じ条件で続けて採ったログならチェックを入れ、切り分け結果を確認してください。');
  if (c === 2) {
    const inputProblem = ['left', 'right', 'partial', 'neither'].includes(key);
    return verdict('normal', '分割接続は3台とも期待どおり', evidence,
      inputProblem ? 'キー未入力と分割リンクは別です。配列、レイヤー、スイッチやマトリクスを先に確認してください。' :
        '採ったログは互いに整合しています。キー入力・PCへの出力や長時間の安定性は未確認です。',
      inputProblem ? '反応しない側の基本レイヤーと他の文字キーを試し、対応するDYA Studioならスイッチ診断を確認します。接続登録は消去しません。' :
        '左右のキーを入力テストで確認してください。');
  }
  const side = c === 0 ? '左右' : l === 0 ? '左' : '右';
  return verdict('abnormal', side + 'の分割接続が不足している可能性があります', evidence,
    '集計は一致していますが故障とは断定できません。該当側の電源・充電、起動・距離、通常版ファーム、以前の分割ペアリング情報が候補です。',
    splitPower, splitFirmware,
    '同じ結果が続く場合は、使用中の中央機器に合う分割接続の復旧をガイドで確認します。MadulaではPCとの登録を残す手順が先です。');
}

export function resultText(scope, result) {
  return scope + '【' + verdictLabel[result.state] + '】' + result.symptom +
    '\n確認できたこと：' + result.evidence + '\n見立て：' + result.cause +
    '\n対策：' + result.steps.map((s,i) => (i + 1) + '. ' + s).join('\n　　　');
}

// Keep only the small input verdict inside this page. No raw key or log data.
export const inputState = new EventTarget();
export function publishKeys(finding) {
  inputState.dispatchEvent(new CustomEvent('keys', { detail: finding }));
}

export function renderResult(box, result) {
  box.dataset.state = result.state;
  box.querySelector('[data-badge]').textContent = verdictLabel[result.state];
  box.querySelector('[data-symptom]').textContent = result.symptom;
  box.querySelector('[data-evidence]').textContent = result.evidence;
  box.querySelector('[data-cause]').textContent = result.cause;
  const list = box.querySelector('[data-steps]');
  list.replaceChildren();
  for (const step of result.steps) {
    const li = document.createElement('li');
    li.textContent = step;
    list.append(li);
  }
  box.hidden = false;
}
