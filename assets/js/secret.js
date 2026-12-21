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

const modal = document.getElementById("search-modal");
const cache = new Map();
let generation = 0;
modal.style.display = "block";
function dateText(value) { return value?.toDate?.().toLocaleString("ja-JP") ?? "—"; }
async function profile(uid) {
    if (!uid) return {};
    if (!cache.has(uid)) cache.set(uid, getDoc(doc(db,"users",uid)).then(s => s.data() ?? {}).catch(() => ({})));
    return cache.get(uid);
}
async function render(snapshot, target, editorial, token) {
    const rows = await Promise.all(snapshot.docs.map(async item => {
        const data = item.data();
        const author = await profile(data.creator);
        const row = document.createElement("tr");
        const name = document.createElement("span");
        name.className = "name " + (author.color ?? "");
        name.textContent = author.username ?? "***";
        const badge = document.createElement("span");
        badge.className = "submitted";
        badge.textContent = editorial ? "解説承認待ち" : "submitted";
        for (const value of [name,data.title ?? "",dateText(editorial ? data.explanationRequestedAt : data.createdAt),badge]) {
            const cell = row.insertCell();
            if (typeof value === "string") cell.textContent = value; else cell.append(value);
        }
        row.tabIndex = 0;
        const go = () => location.href = (editorial ? "editorial-request.html?review=1&id=" : "demonstrate.html?id=") + encodeURIComponent(item.id);
        row.addEventListener("click",go);
        row.addEventListener("keydown",event => { if (event.key === "Enter") go(); });
        return row;
    }));
    if (token !== generation) return;
    target.replaceChildren(...rows);
    if (!rows.length) { const row = target.insertRow(); const cell = row.insertCell(); cell.colSpan = 4; cell.textContent = "申請はありません．"; }
}
onAuthStateChanged(auth, async user => {
    const token = ++generation;
    modal.style.display = "block";
    document.getElementById("tbody").replaceChildren();
    document.getElementById("editorial-tbody").replaceChildren();
    try {
        if (!user) { location.replace("index.html"); return; }
        const admin = await profile(user.uid);
        if (token !== generation) return;
        if (admin.authorization !== true) { location.replace("index.html"); return; }
        document.getElementById("login-btn").style.display = "none";
        document.getElementById("user-name").textContent = "ようこそ，" + (admin.username ?? "");
        const [problems, editorials] = await Promise.allSettled([
            getDocs(query(collection(db,"posts"),where("status","==","submitted"),orderBy("createdAt","asc"))),
            getDocs(query(collection(db,"posts"),where("explanationRequestStatus","==","submitted")))
        ]);
        if (token !== generation) return;
        if (problems.status === "fulfilled") await render(problems.value,document.getElementById("tbody"),false,token);
        if (editorials.status === "fulfilled") {
            const docs = editorials.value.docs.filter(item => item.data().status === "approved").sort((a,b)=>(a.data().explanationRequestedAt?.toMillis?.() ?? 0)-(b.data().explanationRequestedAt?.toMillis?.() ?? 0));
            await render({docs},document.getElementById("editorial-tbody"),true,token);
        }
        document.getElementById("admin-load-error").textContent = problems.status === "rejected" || editorials.status === "rejected" ? "一部の申請を読み込めませんでした．アクセス権限を確認してください．" : "";
    } catch (e) { console.error(e); if (token === generation) document.getElementById("admin-load-error").textContent = "管理画面を読み込めませんでした．"; }
    finally { if (token === generation) modal.style.display = "none"; }
});
