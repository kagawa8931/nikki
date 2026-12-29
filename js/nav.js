// タブの切り替えを、どの画面からでも頼めるようにする小さな窓口
// （画面どうしが直接読み込み合わないようにするため）

let handler = null;

export function setNavigator(fn) {
  handler = fn;
}

// tab: 'today' | 'meditation' | 'workout' | 'calendar'
export function go(tab, params) {
  if (handler) handler(tab, params);
}
