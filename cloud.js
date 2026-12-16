// Google ログインとクラウド保存（Firebase Authentication ＋ Firestore）。英語アプリ（09_英語やり直し塾/app/cloud.js）と同じ作り。
// 記録は toshi_users/{ログインした人のID} に1件だけ保存する。本人しか読み書きできない（Firestore のルールで制限）。
// Firebase は英語アプリと同じプロジェクトを使うが、保存場所（コレクション）が別なので、英語の記録とは混ざらない。
// ネットにつながらないときはこのファイルが動かないだけで、アプリ本体は今まで通り端末の中で動く。
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const COLLECTION = "toshi_users";
const cfg = window.FIREBASE_CONFIG;
if (cfg && window.App) {
  const app = initializeApp(cfg);
  const auth = getAuth(app);
  const db = getFirestore(app);
  const provider = new GoogleAuthProvider();
  let timer = null;

  const Cloud = window.Cloud = {
    ready: false, user: null, lastSync: null, busy: false, error: "",
    async login() {
      Cloud.error = "";
      try { await signInWithPopup(auth, provider); }
      catch (e) {
        if (["auth/popup-blocked", "auth/operation-not-supported-in-this-environment", "auth/cancelled-popup-request"].includes(e.code)) {
          await signInWithRedirect(auth, provider);
        } else if (e.code !== "auth/popup-closed-by-user") { Cloud.error = "ログインできませんでした（" + e.code + "）"; App.refreshAccount(); }
      }
    },
    async logout() { await signOut(auth); },
    // 今の記録をクラウドへ
    async push() {
      if (!Cloud.user) return;
      const s = App.getState();
      try {
        Cloud.busy = true; App.refreshAccount();
        await setDoc(doc(db, COLLECTION, Cloud.user.uid), { data: JSON.stringify(s), updatedAt: s.updatedAt || Date.now(), app: "toshi-manabi" });
        Cloud.lastSync = new Date(); Cloud.error = "";
      } catch (e) { Cloud.error = "クラウドに保存できませんでした（" + (e.code || e.message) + "）"; }
      finally { Cloud.busy = false; App.refreshAccount(); }
    },
    schedulePush() { if (!Cloud.user) return; clearTimeout(timer); timer = setTimeout(Cloud.push, 1500); },
    async fetchCloud() {
      const snap = await getDoc(doc(db, COLLECTION, Cloud.user.uid));
      return snap.exists() ? JSON.parse(snap.data().data) : null;
    },
    // ほかの端末で進めた記録のほうが新しければ取り込む（ホーム画面にいるときだけ）
    async pullIfNewer() {
      if (!Cloud.user || !App.isHome()) return;
      try {
        const c = await Cloud.fetchCloud();
        if (c && (c.updatedAt || 0) > (App.getState().updatedAt || 0)) { App.setState(c, Cloud.user.uid); Cloud.lastSync = new Date(); App.rerenderHome(); }
      } catch (e) { /* オフラインなど。次の機会に */ }
    }
  };

  // ログインした直後：この端末の記録とクラウドの記録を合わせる
  async function syncOnLogin(uid) {
    try {
      Cloud.busy = true; App.refreshAccount();
      const local = App.getState(), c = await Cloud.fetchCloud();
      if (!c) { App.markSynced(uid); await Cloud.push(); }
      else if (local.syncUid === uid) {
        if ((c.updatedAt || 0) > (local.updatedAt || 0)) App.setState(c, uid); else await Cloud.push();
      } else if (!App.hasProgress()) {
        App.setState(c, uid);
      } else if (await App.ask("この端末にも記録があります。どちらを使いますか？", "クラウドの記録を使う", "この端末の記録をクラウドに保存する")) {
        App.setState(c, uid);
      } else { App.markSynced(uid); await Cloud.push(); }
      Cloud.lastSync = new Date();
    } catch (e) { Cloud.error = "同期できませんでした（" + (e.code || e.message) + "）"; }
    finally { Cloud.busy = false; App.rerenderHome(); }
  }

  getRedirectResult(auth).catch(e => { Cloud.error = "ログインできませんでした（" + e.code + "）"; });
  onAuthStateChanged(auth, user => {
    Cloud.user = user; Cloud.ready = true;
    if (user) syncOnLogin(user.uid); else App.refreshAccount();
  });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") Cloud.pullIfNewer(); });
  window.addEventListener("online", () => Cloud.schedulePush());
}
