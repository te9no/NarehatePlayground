// Default Base layer in config/cornix.keymap and config/madula.keymap.
// Codes are only indicators of events delivered to the focused browser tab.
export const testKeys = { left: ['Q', 'A'], right: ['P', 'J'] };
export const directions = { right: '右', left: '左', up: '上', down: '下', none: '動かない' };

export function keyFinding(left, right) {
  if (left === 1 || right === 1) return 'partial';
  if (left === 0 && right === 0) return 'neither';
  if (left === 0) return 'left';
  if (right === 0) return 'right';
  return 'both';
}

// Ignore small shakes. Ask for a retry rather than guessing on diagonals.
// clientY increases downwards. Use a displacement, not acceleration-sensitive movementX/Y.
export function direction(dx, dy) {
  const major = Math.max(Math.abs(dx), Math.abs(dy));
  if (major < 24) return null;
  if (major < 1.7 * Math.min(Math.abs(dx), Math.abs(dy))) return 'unclear';
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'down' : 'up';
}

export function pointerFinding(right, up) {
  if (!directions[right] || !directions[up]) return 'pending';
  if (right === 'none' || up === 'none') return 'missing';
  const xVertical = right === 'up' || right === 'down';
  const yHorizontal = up === 'right' || up === 'left';
  if (xVertical && yHorizontal) return 'swapped';
  if (xVertical || yHorizontal) return 'retry';
  if (right === 'left') return up === 'down' ? 'both' : 'horizontal';
  return up === 'down' ? 'vertical' : 'ok';
}

export function offerSplitRecovery(central, finding) {
  return ['trackball', 'trackpoint', 'iqs'].includes(central)
    && ['left', 'right'].includes(finding);
}
