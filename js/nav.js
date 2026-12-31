// タブの切り替えと「その日のウィンドウ」を、どの画面からでも頼めるようにする小さな窓口
// （画面どうしが直接読み込み合わないようにするため）

let handler = null;

export function setNavigator(fn) {
  handler = fn;
}

// tab: 'diary' | 'meditation' | 'workout' | 'calendar'
export function go(tab, params) {
  if (handler) handler(tab, params);
}

let dayOpener = null;

export function setDayOpener(fn) {
  dayOpener = fn;
}

// その日の記録をまとめて見るウィンドウを開く（中身は js/views/day.js）
export function openDay(date) {
  if (dayOpener) dayOpener(date);
}
