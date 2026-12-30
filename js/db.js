// 端末内の保存先（IndexedDB）の薄いラッパー。
// 読書記録アプリから取り込んだ本（写し）は、meta の「library」に丸ごと1件で入れている（js/library.js）。
// books / readingLogs は、以前の版で日記アプリに直接入れていた本とページ数の入れ物。

const DB_NAME = 'nikki';
const DB_VERSION = 1;

// 入れ物の名前 → キーにする項目
export const STORES = {
  diary: 'date', // 日記の本文（1日1件）
  photos: 'date', // その日の写真（1日1枚）
  meditations: 'id', // 瞑想の記録
  workouts: 'id', // 運動の記録
  plans: 'date', // 以前の版で取り込んだトレーナーのメニュー（いまは画面に出さない。バックアップで持ち運ぶだけ）
  books: 'id', // 以前の版で登録した本
  readingLogs: 'id', // 以前の版で入れた、読んだページ数（日付と本にひもづく）
  meta: 'key', // 設定、読書記録アプリから取り込んだ本
};

let opening = null;

export function open() {
  if (opening) return opening;
  const mine = new Promise((resolve, reject) => {
    let req;
    try {
      req = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (e) {
      reject(e);
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const [name, keyPath] of Object.entries(STORES)) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // 接続が閉じたら、次に使うときに開き直す。
      // iPhone では、アプリをしばらく裏に置いておくと接続が切れることがある
      const forget = () => {
        if (opening === mine) opening = null;
      };
      db.onversionchange = () => {
        db.close();
        forget();
      };
      db.onclose = forget;
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('データベースを開けませんでした'));
  });
  opening = mine;
  mine.catch(() => {
    if (opening === mine) opening = null;
  });
  return mine;
}

// 接続が切れていたときに出るエラーかどうか
function lostConnection(err) {
  if (!err) return false;
  return err.name === 'InvalidStateError' || err.name === 'UnknownError' || /connection|closed|closing/i.test(err.message || '');
}

function tx(names, mode, fn, retried = false) {
  const connection = open();
  return connection.then((db) =>
    new Promise((resolve, reject) => {
      const t = db.transaction(names, mode);
      let result;
      t.oncomplete = () => resolve(result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error('保存を完了できませんでした'));
      try {
        fn(t, (v) => {
          result = v;
        });
      } catch (err) {
        // 途中で失敗したら、そこまでの分も書き込まない（全部成功か全部なし）
        try {
          t.abort();
        } catch (e) {
          // すでに止まっている
        }
        reject(err);
      }
    }).catch((err) => {
      if (retried || !lostConnection(err)) throw err;
      // 接続が切れていたら、開き直してもう一度だけ試す。
      // （途中で止まった書き込みは何も残らないので、同じ内容をやり直してよい）
      if (opening === connection) opening = null;
      try {
        db.close();
      } catch (e) {
        // すでに閉じている
      }
      return tx(names, mode, fn, true);
    })
  );
}

export function getAll(store) {
  return tx([store], 'readonly', (t, done) => {
    t.objectStore(store).getAll().onsuccess = (e) => done(e.target.result);
  });
}

export function getAllKeys(store) {
  return tx([store], 'readonly', (t, done) => {
    t.objectStore(store).getAllKeys().onsuccess = (e) => done(e.target.result);
  });
}

export function get(store, key) {
  return tx([store], 'readonly', (t, done) => {
    t.objectStore(store).get(key).onsuccess = (e) => done(e.target.result);
  });
}

export function put(store, value) {
  return tx([store], 'readwrite', (t) => {
    t.objectStore(store).put(value);
  });
}

export function del(store, key) {
  return tx([store], 'readwrite', (t) => {
    t.objectStore(store).delete(key);
  });
}

// 複数の入れ物への書き込みを、ひとまとまり（全部成功か全部なし）で行う
// ops: [{ store, put: value } | { store, del: key } | { store, clear: true }]
export function batch(ops) {
  if (!ops.length) return Promise.resolve();
  const names = [...new Set(ops.map((o) => o.store))];
  return tx(names, 'readwrite', (t) => {
    for (const o of ops) {
      const s = t.objectStore(o.store);
      if (o.clear) s.clear();
      else if ('del' in o) s.delete(o.del);
      else s.put(o.put);
    }
  });
}
