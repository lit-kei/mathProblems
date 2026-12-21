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
const answerBtn = document.getElementById("answer-btn");

const params = new URLSearchParams(window.location.search);
const problemID = params.get("id");
let userID = "";
let ans = "";
let problemCreatorID = "";
let attemptState = null;
let authReady = false;
let problemReady = false;
let submitting = false;
const panel = document.getElementById("explanation-panel");
const giveupDialog = document.getElementById("giveup-dialog");
const giveupConfirm = document.getElementById("giveup-confirm");
const giveupCancel = document.getElementById("giveup-cancel");
const giveupError = document.getElementById("giveup-error");
let explanation = "";

modal.style.display = "block";

answerBtn.addEventListener('click', () => {
    window.location.href = `answer.html?id=${problemID}`;
});

const subjects = {
    "A": {text: "A (代数)", color: "#c85151"},
    "N": {text: "N (整数)", color: "#c56b11"},
    "G": {text: "G (幾何)", color: "#268f97"},
    "C": {text: "C (組合せ)", color: "#269733"}
};


onAuthStateChanged(auth, async (user) => {
    authReady = false;
    attemptState = null;
    userID = user?.uid ?? "";
    panel.open = false;
    document.getElementById("explanation-content").replaceChildren();
    delete document.getElementById("explanation-content").dataset.rendered;
    if (user) {
        // ログイン済み
        message.style.display = "none";
        submitBtn.disabled = false;
        answer.disabled = false;
        submitBtn.classList.remove("NA");
        submitBtn.formNoValidate = false;
        login.style.display = "none";
        userID = user.uid;
        const solvedRef = doc(db, "users", user.uid, "solved", problemID);
        const solvedSnap = await getDoc(solvedRef);

        if (solvedSnap.exists()) {
            attemptState = solvedSnap.data().result === "ギブアップ" ? "ギブアップ" : "正解";
            message.textContent = attemptState === "ギブアップ" ? "この問題はギブアップ済みです。" : "この問題はすでに解答済みです。";
            submitBtn.disabled = true;
            answer.disabled = true;
            submitBtn.classList.add("NA");

            message.style.display = "block";
        }
        await getDoc(doc(db, "users", user.uid)).then(async snapshot => {
            const data = snapshot.data();
            userName.innerHTML = `ようこそ，<span class="name ${data.color}">${data.username}</span>`;
        });
        updateCreatorSolvedState();

    } else {
        // 未ログイン
        login.style.display = "flex";
        userName.textContent = "";
        message.style.display = "block";
        submitBtn.classList.add("NA");
        submitBtn.formNoValidate = true;
    }
    authReady = true;
});

await getDoc(doc(db, "posts", problemID)).then(async snapshot => {
    if (!snapshot.exists()) {
        window.location.href = "index.html";
        return;
    }

    const data = snapshot.data();

    // 承認されていない問題は表示しない
    if (data.status !== "approved"/* && data.status !== "partial-approved"*/) {
        alert("承認されていません。")
        window.location.href = "index.html";
        
        return;
    }

    const explanationContent = document.getElementById("explanation-content");
    explanation = typeof data.explanation === "string" ? data.explanation.trim() : "";
    panel.hidden = false;
    panel.querySelector("summary").addEventListener("click", event => {
        if (panel.open || !explanation) return;
        if (!authReady || !problemReady || submitting) { event.preventDefault(); return; }
        if (userID && (attemptState || userID === problemCreatorID)) return;
        event.preventDefault();
        if (!userID) { alert("解説を見るにはログインが必要です．"); return; }
        giveupError.textContent = "";
        giveupDialog.showModal();
    });
    panel.addEventListener("toggle", async () => {
        if (!panel.open || explanationContent.dataset.rendered) return;
        if (explanation && (!authReady || !userID || (!attemptState && userID !== problemCreatorID))) { panel.open = false; return; }
        explanationContent.dataset.rendered = "true";
        if (!explanation) {
            explanationContent.textContent = "この問題にはまだ解説がありません．";
            return;
        }
        explanationContent.innerHTML = DOMPurify.sanitize(marked.parse(explanation));
        explanationContent.querySelectorAll("a").forEach(a => {
            a.target = "_blank";
            a.rel = "noopener noreferrer";
        });
        await window.MathJax?.startup?.promise;
        await window.MathJax?.typesetPromise?.([explanationContent]);
    });

    ans = data.answer;
    problemCreatorID = data.creator;
    problemReady = true;
    updateRate(data);
    updateCreatorSolvedState();

    await getDoc(doc(db, "users", data.creator)).then(creator => {
        if (!creator.exists()) {
            name.textContent = "***";
        } else {
            const creatorData = creator.data();
            name.textContent = creatorData.username;
            name.classList.add(creatorData.color);
        }
        title.textContent = data.title;
        problem.innerHTML = DOMPurify.sanitize(marked.parse(data.content));
        problem.querySelectorAll("a").forEach(a => {
            a.target = "_blank";
            a.rel = "noopener noreferrer";
        });
        category.textContent = subjects[data.category].text;
        category.style.backgroundColor = subjects[data.category].color;

        MathJax.typeset();
    });
});

modal.style.display = "none";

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
        panel.open = true;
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
