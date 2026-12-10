// LG webOS remote key codes (+ keyboard equivalents for testing in a browser)
export function keyName(e) {
  switch (e.keyCode) {
    case 37: return 'left';
    case 38: return 'up';
    case 39: return 'right';
    case 40: return 'down';
    case 13: return 'enter';
    case 461: case 27: case 10009: return 'back';
    case 8: return 'del';
    case 415: return 'play';
    case 19: return 'pause';
    case 179: case 463: return 'playpause';
    case 413: return 'stop';
    case 417: return 'ff';
    case 412: return 'rw';
    case 33: return 'chup';
    case 34: return 'chdown';
    case 403: return 'red';
    case 1082: return 'menu';   // Fire TV / Android TV Menu (three lines) button
    case 404: return 'green';
    case 405: return 'yellow';
    case 406: return 'blue';
  }
  if (e.key === 'MediaPlayPause') return 'playpause';
  if (e.key === 'MediaPlay') return 'play';
  if (e.key === 'MediaPause') return 'pause';
  if (e.key === 'MediaStop') return 'stop';
  return null;
}
