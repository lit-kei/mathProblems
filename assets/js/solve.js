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

const login = document.getElementById("login-btn");
const userName = document.getElementById("user-name");
const modal = document.getElementById('search-modal');
const message = document.getElementById("message");
const title = document.getElementById("title");
const problem = document.getElementById("problem");
const category = document.getElementById("category");
const name = document.getElementById("name");
const rate = document.getElementById("rate");
const answer = document.getElementById("answer");
const submitBtn = document.getElementById("submit-btn");
const form = document.getElementById("form");
const historyTab = document.getElementById("history-tab");
const editorialTab = document.getElementById("editorial-tab");

const params = new URLSearchParams(window.location.search);
const problemID = params.get("id");
let userID = "";
let ans = "";
let problemCreatorID = "";
let attemptState = null;
let authReady = false;
let problemReady = false;
let submitting = false;
const editorialURL = `editorial.html?id=${encodeURIComponent(problemID ?? "")}`;
const giveupDialog = document.getElementById("giveup-dialog");
const giveupConfirm = document.getElementById("giveup-confirm");
const giveupCancel = document.getElementById("giveup-cancel");
const giveupError = document.getElementById("giveup-error");
let explanation = "";

modal.style.display = "block";

document.getElementById("problem-tab").href = `solve.html?id=${encodeURIComponent(problemID ?? "")}`;
historyTab.href = `answer.html?id=${encodeURIComponent(problemID ?? "")}`;
editorialTab.addEventListener("click", () => {
    if (!authReady || !problemReady || submitting) return;
    if (!explanation || (userID && (attemptState || userID === problemCreatorID))) {
        window.location.href = editorialURL;
        return;
    }
    if (!userID) { alert("解説を見るにはログインが必要です．"); return; }
    giveupError.textContent = "";
    giveupDialog.showModal();
});

const subjects = {
    "A": {text: "A (代数)", color: "#c85151"},
    "N": {text: "N (整数)", color: "#c56b11"},
    "G": {text: "G (幾何)", color: "#268f97"},
    "C": {text: "C (組合せ)", color: "#269733"}
};


// Wait for Firebase Auth before reading protected documents.
let authGeneration = 0;
onAuthStateChanged(auth, async user => {
    const generation = ++authGeneration;
    authReady = false;
    problemReady = false;
    attemptState = null;
    userID = user?.uid ?? "";
    submitBtn.disabled = true;
    answer.disabled = true;
    editorialTab.disabled = true;
    modal.style.display = "block";
    try {
        if (!problemID) throw new Error("問題IDが指定されていません。");
        const snapshot = await getDoc(doc(db, "posts", problemID));
        if (generation !== authGeneration) return;
        if (!snapshot.exists() || snapshot.data().status !== "approved") throw new Error("公開されている問題が見つかりません。");
        const data = snapshot.data();
        explanation = typeof data.explanation === "string" ? data.explanation.trim() : "";
        ans = data.answer == null ? "" : String(data.answer);
        problemCreatorID = data.creator;
        title.textContent = data.title ?? "";
        const subject = subjects[data.category] ?? {text: data.category || "未分類", color: "#5f86c9"};
        category.textContent = subject.text;
        category.style.backgroundColor = subject.color;
        const raw = typeof data.content === "string" ? data.content : "";
        if (window.DOMPurify && window.marked) {
            problem.innerHTML = DOMPurify.sanitize(marked.parse(raw));
            problem.querySelectorAll("a").forEach(a => { a.target = "_blank"; a.rel = "noopener noreferrer"; });
        } else {
            problem.textContent = raw;
        }
        updateRate(data);
        problemReady = true;
        login.style.display = user ? "none" : "flex";
        userName.textContent = "";
        name.textContent = "***";
        // An unavailable profile must not prevent the problem itself from displaying.
        if (data.creator) getDoc(doc(db, "users", data.creator)).then(creator => {
            if (generation !== authGeneration || !creator.exists()) return;
            const profile = creator.data();
            name.textContent = profile.username ?? "***";
            name.className = "name " + (profile.color ?? "");
        }).catch(console.warn);
        if (user) {
            const [solvedSnap, profile] = await Promise.all([
                getDoc(doc(db, "users", user.uid, "solved", problemID)),
                getDoc(doc(db, "users", user.uid)).catch(() => null)
            ]);
            if (generation !== authGeneration) return;
            if (profile?.exists()) {
                const span = document.createElement("span");
                span.className = "name " + (profile.data().color ?? "");
                span.textContent = profile.data().username ?? "";
                userName.append("ようこそ，", span);
            }
            message.style.display = "none";
            submitBtn.formNoValidate = false;
            if (solvedSnap.exists()) lockAttempt(solvedSnap.data().result === "ギブアップ" ? "ギブアップ" : "正解");
            else if (user.uid === problemCreatorID) updateCreatorSolvedState();
            else {
                submitBtn.disabled = false;
                answer.disabled = false;
                submitBtn.classList.remove("NA");
            }
        } else {
            message.textContent = "問題に解答するにはログインが必要です。";
            message.style.display = "block";
            submitBtn.classList.add("NA");
        }
        authReady = true;
        editorialTab.disabled = false;
    } catch (error) {
        console.error("Problem loading failed:", error);
        if (generation === authGeneration) {
            message.textContent = problemReady ? "解答状態を確認できませんでした。再読み込みしてください。" : "問題を読み込めませんでした。再読み込みしてください。";
            message.style.display = "block";
        }
    } finally {
        if (generation === authGeneration) {
            modal.style.display = "none";
            // MathJax may load after the Firestore request; never block the page on it.
            const typeset = async () => {
                try {
                    await window.MathJax?.startup?.promise;
                    if (generation === authGeneration) await window.MathJax?.typesetPromise?.([problem]);
                } catch (error) { console.warn("MathJax:", error); }
            };
            if (window.MathJax?.typesetPromise || window.MathJax?.startup?.promise) void typeset();
            else document.getElementById("MathJax-script")?.addEventListener("load", typeset, {once:true});
        }
    }
});

function updateRate(data) {
    const answerCount = Number(data.answerCount ?? 0);
    const correctCount = Number(data.correctCount ?? 0);
    const correctRate = Number(data.correctRate);

    if (answerCount <= 0 || !Number.isFinite(correctRate)) {
        rate.textContent = "--";
        return;
    }

    rate.textContent = `${correctRate.toFixed(1)}% ( ${correctCount} / ${answerCount} )`;
}

function updateCreatorSolvedState() {
    if (!userID || !problemCreatorID || userID !== problemCreatorID) return;

    message.textContent = "この問題の作成者なので，正解扱いです。";
    submitBtn.disabled = true;
    answer.disabled = true;
    submitBtn.classList.add("NA");
    message.style.display = "block";
}


// The terminal marker and answer record are committed together so that two tabs
// cannot both submit after a correct answer or a give-up.
async function recordAttempt(input, result) {
    const uid = userID;
    const marker = doc(db, "users", uid, "solved", problemID);
    const answerRef = doc(collection(db, "answers"));
    return runTransaction(db, async tx => {
        const existing = await tx.get(marker);
        if (existing.exists()) return existing.data().result === "ギブアップ" ? "ギブアップ" : "正解";
        if (result === "正解" || result === "ギブアップ") {
            tx.set(marker, result === "正解" ? {timestamp: serverTimestamp()} : {
                timestamp: serverTimestamp(), result: "ギブアップ"
            });
        }
        tx.set(answerRef, {input, problemID, result, timestamp: serverTimestamp(), userID: uid});
        return result;
    });
}

function lockAttempt(state) {
    attemptState = state;
    answer.disabled = true;
    submitBtn.disabled = true;
    submitBtn.classList.add("NA");
    message.textContent = state === "ギブアップ" ? "この問題はギブアップ済みです。" : "この問題はすでに解答済みです。";
    message.style.display = "block";
}

giveupCancel.addEventListener("click", () => giveupDialog.close());
giveupDialog.addEventListener("cancel", event => { if (submitting) event.preventDefault(); });
giveupConfirm.addEventListener("click", async () => {
    if (submitting || !authReady || !problemReady || !userID || !explanation || userID === problemCreatorID) return;
    submitting = true;
    giveupConfirm.disabled = giveupCancel.disabled = true;
    giveupError.textContent = "";
    try {
        const state = await recordAttempt("—", "ギブアップ");
        lockAttempt(state);
        giveupDialog.close();
        window.location.href = editorialURL;
        // Statistics are updated asynchronously by the existing answers trigger.
    } catch (error) {
        console.error(error);
        giveupError.textContent = "記録できませんでした．もう一度お試しください．";
    } finally {
        submitting = false;
        giveupConfirm.disabled = giveupCancel.disabled = false;
    }
});

form.addEventListener("submit", async event => {
    event.preventDefault();
    if (submitting || !authReady || !problemReady || !userID || !ans || attemptState || userID === problemCreatorID) return;
    submitting = true;
    modal.style.display = "block";
    try {
        const input = answer.value;
        const result = input == ans ? "正解" : "不正解";
        const state = await recordAttempt(input, result);
        if (state !== "不正解") lockAttempt(state);
        window.location.href = `answer.html?id=${encodeURIComponent(problemID)}`;
    } catch (error) {
        console.error(error);
        alert("解答を記録できませんでした．もう一度お試しください．");
    } finally {
        submitting = false;
        modal.style.display = "none";
    }
});
