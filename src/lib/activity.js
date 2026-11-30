import { doc, getDoc, updateDoc, arrayUnion, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";

// Lightweight usage tracking, stored on the user's own document so it can be
// read in the Firebase console (no extra SDK, no extra permissions):
//   lastOpenAt   - last time the app was opened
//   openDays     - list of "YYYY-MM-DD" days the app was opened (retention)
//   firstLogAt   - when the first record was saved (activation)
// Every call is best-effort: a failure here must never affect the app.

const dayKey = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

export async function recordOpen(uid) {
  try {
    const k = `ff_open_${uid}_${dayKey()}`;
    if (localStorage.getItem(k)) return;          // once per day per device
    await updateDoc(doc(db, "users", uid), { lastOpenAt: serverTimestamp(), openDays: arrayUnion(dayKey()) });
    localStorage.setItem(k, "1");
  } catch (e) { /* ignore */ }
}

export async function recordFirstLog(uid) {
  try {
    const k = `ff_firstlog_${uid}`;
    if (localStorage.getItem(k)) return;
    const ref = doc(db, "users", uid);
    const snap = await getDoc(ref);
    if (snap.exists() && !snap.data().firstLogAt) await updateDoc(ref, { firstLogAt: serverTimestamp() });
    localStorage.setItem(k, "1");
  } catch (e) { /* ignore */ }
}
