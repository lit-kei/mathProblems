import { initializeApp } from "https://www.gstatic.com/firebasejs/12.12.1/firebase-app.js";
import { getAnalytics } from "https://www.gstatic.com/firebasejs/12.12.1/firebase-analytics.js";
import {
    getAuth,
    onAuthStateChanged,
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    signOut
} from "https://www.gstatic.com/firebasejs/12.12.1/firebase-auth.js";
import { 
    getFirestore, 
    initializeFirestore,
    CACHE_SIZE_UNLIMITED,
    collection, 
    doc,
    getDocs,
    getDoc,
    deleteDoc,
    where,
    limit,
    query,
    orderBy,
    updateDoc,
    startAt,
    endAt,
    startAfter,
    setDoc,
    addDoc,
    Timestamp,
    serverTimestamp,
    runTransaction,
    increment} from "https://www.gstatic.com/firebasejs/12.12.1/firebase-firestore.js";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyDMjeO6E7oA5k5HzXcVgxjRcOSZ-mhrWas",
  authDomain: "mathproblems-4cba9.firebaseapp.com",
  projectId: "mathproblems-4cba9",
  storageBucket: "mathproblems-4cba9.firebasestorage.app",
  messagingSenderId: "369391393653",
  appId: "1:369391393653:web:387cb86c7e09757d4d513c",
  measurementId: "G-HB13BRJ476"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);
const auth = getAuth(app);
const db = initializeFirestore(app, {
  localCache: {
    memory: true,        // メモリキャッシュ
    persistence: true,   // IndexedDBによる永続キャッシュ
    cacheSizeBytes: CACHE_SIZE_UNLIMITED, // キャッシュサイズの上限
  }
});

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const id = params.get("id");
const review = params.get("review") === "1";
const text = $("request-text");
const status = $("request-status");
const error = $("request-error");
const buttons = [...document.querySelectorAll(".editorial-review-actions button")];
let loaded = null;
let busy = false;
let generation = 0;
$("request-back").addEventListener("click", () => { location.href = review ? "secret.html" : "myProblems.html"; });
$("request-problem").addEventListener("click", () => { location.href = id ? "solve.html?id=" + encodeURIComponent(id) : "index.html"; });
$("request-heading").textContent = review ? "解説吟味" : "公開済み問題の解説";
const labels = {draft:"下書き", submitted:"承認待ち", rejected:"差し戻し", approved:"承認済み"};
async function render(el, value) {
    window.MathJax?.typesetClear?.([el]);
    el.innerHTML = DOMPurify.sanitize(marked.parse(value || ""));
    el.querySelectorAll("a").forEach(a => { a.target="_blank"; a.rel="noopener noreferrer"; });
    try { await window.MathJax?.startup?.promise; await window.MathJax?.typesetPromise?.([el]); } catch(e) { console.warn(e); }
}
function updateUI(data) {
    $("request-title").textContent = data.title ?? "";
    status.textContent = "解説の状態： " + (labels[data.explanationRequestStatus] ?? (data.explanation?.trim() ? "解説あり" : "未登録"));
    $("published-box").hidden = false;
    if (data.explanation?.trim()) void render($("published-explanation"),data.explanation);
    else $("published-explanation").textContent = "まだ公開されている解説はありません．";
    text.value = typeof data.explanationRequestText === "string" && data.explanationRequestStatus !== "approved" ? data.explanationRequestText : (data.explanation ?? "");
    const pending = data.explanationRequestStatus === "submitted";
    text.readOnly = review ? !pending : pending;
    $("request-editor").hidden = false;
    $("author-actions").hidden = review || pending;
    $("review-actions").hidden = !review || !pending;
    void render($("request-preview"),text.value);
}
onAuthStateChanged(auth, async user => {
    const token = ++generation;
    loaded = null;
    $("request-editor").hidden = true;
    $("published-box").hidden = true;
    $("search-modal").style.display = "block";
    try {
        if (!user || !id) { status.textContent = "ログインまたは問題の指定が必要です．"; return; }
        const postRef = doc(db,"posts",id);
        const [profile,post] = await Promise.all([getDoc(doc(db,"users",user.uid)),getDoc(postRef)]);
        if (token !== generation) return;
        if (!post.exists() || post.data().status !== "approved" || (review ? profile.data()?.authorization !== true : post.data().creator !== user.uid)) {
            status.textContent = "この解説を編集・審査する権限がありません．"; return;
        }
        $("login-btn").style.display = "none";
        $("user-name").textContent = "ようこそ，" + (profile.data()?.username ?? "");
        loaded = {uid:user.uid,postRef,token,data:post.data()};
        updateUI(post.data());
    } catch(e) { console.error(e); status.textContent = "読み込めませんでした．再読み込みしてください．"; }
    finally { if (token === generation) $("search-modal").style.display = "none"; }
});
$("request-preview-btn").addEventListener("click",()=>render($("request-preview"),text.value));
async function save(action) {
    if (busy || !loaded || auth.currentUser?.uid !== loaded.uid) return;
    const current = loaded;
    const value = text.value.trim();
    if (value.length > 5000 || (["submitted","approved"].includes(action) && !value)) { error.textContent = "解説を1〜5000文字で入力してください．"; return; }
    busy = true; buttons.forEach(b=>b.disabled=true); error.textContent="";
    try {
        await runTransaction(db, async tx => {
            const [post,profile] = await Promise.all([tx.get(current.postRef),tx.get(doc(db,"users",current.uid))]);
            if (!post.exists() || post.data().status !== "approved") throw Error("問題の状態が変わりました．");
            const data = post.data();
            if (review) {
                if (profile.data()?.authorization !== true || !["approved","rejected"].includes(action) || data.explanationRequestStatus !== "submitted") throw Error("審査できない状態です．");
                if (data.explanationRequestText !== current.data.explanationRequestText || data.explanationRequestedAt?.toMillis?.() !== current.data.explanationRequestedAt?.toMillis?.()) throw Error("申請が更新されました．");
                const changes = {explanationRequestStatus:action,explanationReviewedAt:serverTimestamp(),explanationReviewedBy:current.uid};
                if (action === "approved") { changes.explanation=value; changes.explanationRequestText=value; }
                tx.update(current.postRef,changes);
            } else {
                if (data.creator !== current.uid || !["draft","submitted"].includes(action) || data.explanationRequestStatus === "submitted") throw Error("編集できない状態です．");
                if (data.explanationRequestStatus !== current.data.explanationRequestStatus || data.explanationRequestText !== current.data.explanationRequestText) throw Error("別の画面で更新されました．");
                tx.update(current.postRef,{explanationRequestText:value,explanationRequestStatus:action,explanationRequestedAt:serverTimestamp()});
            }
        });
        if (current.token !== generation) return;
        location.href = review ? "secret.html" : "myProblems.html";
    } catch(e) { console.error(e); error.textContent = "保存できませんでした．状態やアクセス権限を確認してください．"; }
    finally { busy=false; buttons.forEach(b=>b.disabled=false); }
}
$("request-save").addEventListener("click",()=>save("draft"));
$("request-submit").addEventListener("click",()=>save("submitted"));
$("request-approve").addEventListener("click",()=>save("approved"));
$("request-reject").addEventListener("click",()=>save("rejected"));
