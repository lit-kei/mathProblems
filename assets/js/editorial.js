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

const params = new URLSearchParams(location.search);
const problemID = params.get("id");
const encodedID = encodeURIComponent(problemID ?? "");
const $ = id => document.getElementById(id);
$("problem-tab").href = `solve.html?id=${encodedID}`;
$("history-tab").href = `answer.html?id=${encodedID}`;
$("editorial-tab").href = `editorial.html?id=${encodedID}`;
const dialog = $("giveup-dialog");
const note = $("editorial-note");
const content = $("editorial-content");
const open = $("giveup-open");
const confirm = $("giveup-confirm");
const cancel = $("giveup-cancel");
const error = $("giveup-error");
let generation = 0;
let busy = false;
let current = null;

function setNote(text) {
    note.textContent = text;
    note.hidden = false;
}
async function reveal(post, generationAtStart) {
    if (generationAtStart !== generation) return;
    open.hidden = true;
    note.hidden = true;
    content.innerHTML = DOMPurify.sanitize(marked.parse(post.explanation));
    content.querySelectorAll("a").forEach(a => {
        a.target = "_blank";
        a.rel = "noopener noreferrer";
    });
    content.hidden = false;
    await window.MathJax?.startup?.promise;
    if (generationAtStart === generation) await window.MathJax?.typesetPromise?.([content]);
}
onAuthStateChanged(auth, async user => {
    const token = ++generation;
    current = null;
    if (dialog.open) dialog.close();
    content.hidden = true;
    content.replaceChildren();
    open.hidden = true;
    $("login-btn").style.display = user ? "none" : "flex";
    $("user-name").textContent = "";
    setNote("読み込み中です．");
    $("search-modal").style.display = "block";
    try {
        if (!problemID) { setNote("問題が指定されていません．"); return; }
        const snapshot = await getDoc(doc(db, "posts", problemID));
        if (token !== generation) return;
        if (!snapshot.exists() || snapshot.data().status !== "approved") {
            setNote("公開されている問題が見つかりません．"); return;
        }
        const post = snapshot.data();
        $("title").textContent = post.title;
        document.title = post.title + " - 解説 | 数楽問題倉庫";
        const subjects = { A: ["A (代数)", "#c85151"], N: ["N (整数)", "#c56b11"], G: ["G (幾何)", "#268f97"], C: ["C (組合せ)", "#269733"] };
        const subject = subjects[post.category];
        if (subject) { $("category").textContent = subject[0]; $("category").style.backgroundColor = subject[1]; $("category").hidden = false; }
        if (typeof post.explanation !== "string" || !post.explanation.trim()) {
            setNote("この問題にはまだ解説がありません．"); return;
        }
        if (!user) { setNote("解説を見るにはログインが必要です．"); return; }
        const uid = user.uid;
        const marker = doc(db, "users", uid, "solved", problemID);
        const [state, profile] = await Promise.all([getDoc(marker), getDoc(doc(db, "users", uid))]);
        if (token !== generation) return;
        if (profile.exists()) {
            const name = document.createElement("span");
            name.className = "name " + (profile.data().color ?? "");
            name.textContent = profile.data().username ?? "";
            $("user-name").append("ようこそ，", name);
        }
        if (uid === post.creator || state.exists()) {
            await reveal(post, token);
        } else {
            current = { uid, marker, post, token };
            setNote("解説を閲覧するには，問題に正解するかギブアップする必要があります．");
            open.hidden = false;
        }
    } catch (e) {
        console.error(e);
        if (token === generation) setNote("解説を読み込めませんでした．もう一度お試しください．");
    } finally {
        if (token === generation) $("search-modal").style.display = "none";
    }
});
open.addEventListener("click", () => {
    if (!current || busy) return;
    error.textContent = "";
    dialog.showModal();
});
cancel.addEventListener("click", () => dialog.close());
dialog.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
confirm.addEventListener("click", async () => {
    if (busy || !current || current.uid !== auth.currentUser?.uid) return;
    const {uid, marker, post, token} = current;
    busy = true;
    confirm.disabled = cancel.disabled = true;
    error.textContent = "";
    try {
        const answerRef = doc(collection(db, "answers"));
        await runTransaction(db, async tx => {
            const state = await tx.get(marker);
            if (state.exists()) return;
            tx.set(marker, {timestamp: serverTimestamp(), result: "ギブアップ"});
            tx.set(answerRef, {input: "—", problemID, result: "ギブアップ", timestamp: serverTimestamp(), userID: uid});
        });
        if (token !== generation) return;
        current = null;
        dialog.close();
        await reveal(post, token);
    } catch (e) {
        console.error(e);
        if (token === generation) error.textContent = "記録できませんでした．もう一度お試しください．";
    } finally {
        busy = false;
        confirm.disabled = cancel.disabled = false;
    }
});
