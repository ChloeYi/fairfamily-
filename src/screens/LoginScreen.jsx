import { useState } from "react";
import { signInWithPopup, signInWithCredential, GoogleAuthProvider, OAuthProvider, signInWithEmailAndPassword, createUserWithEmailAndPassword, signInAnonymously } from "firebase/auth";
import { doc, setDoc, getDoc, serverTimestamp } from "firebase/firestore";
import { Capacitor } from "@capacitor/core";
import { FirebaseAuthentication } from "@capacitor-firebase/authentication";
import { auth, db, googleProvider } from "../firebase";
import { useLanguage } from "../hooks/useLanguage";

// Sign in with Apple: iOS app only (Apple requires it next to Google there; Android/web have no Apple setup).
const SHOW_APPLE_LOGIN = Capacitor.getPlatform() === "ios";


// How this person first found us (set by /ff-track.js on the website: UTM tags or referring site).
const readFirstTouch = () => {
  try {
    const v = JSON.parse(localStorage.getItem("ff_first_touch") || "null");
    if (v && typeof v === "object") return v;
  } catch (e) { /* ignore */ }
  return { source: Capacitor.isNativePlatform() ? "android-app" : "direct", medium: "none" };
};

const saveUserToFirestore = async (user) => {
  const ref = doc(db, "users", user.uid);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    await setDoc(ref, {
      uid: user.uid, email: user.email,
      displayName: user.displayName || "",
      photoURL: user.photoURL || "",
      createdAt: serverTimestamp(),
      onboardingComplete: false,
      acquisition: readFirstTouch(),
    });
  }
};

export default function LoginScreen() {
  const { t, titleFont, lang } = useLanguage();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showEmail, setShowEmail] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // 가입 없이 바로 시작: 익명 계정. 기록은 전부 이 uid로 쌓이고, 나중에
  // 설정에서 Google을 연결하면 같은 uid가 정식 계정이 되어 기록이 그대로 남는다.
  const handleGuest = async () => {
    setError(""); setLoading(true);
    try {
      const withTimeout = (p, ms, label) => Promise.race([
        p,
        new Promise((_, rej) => setTimeout(() => rej(new Error(`${label}-timeout-${ms}ms`)), ms)),
      ]);
      const result = await withTimeout(signInAnonymously(auth), 15000, "anon-signin");
      // Firestore 저장은 로그인 자체를 막지 않도록 fire-and-forget으로 돌린다 —
      // 일부 환경(iOS 시뮬레이터 등)에서 Firestore 클라이언트의 첫 네트워크
      // 초기화가 느리거나 멈추는 경우가 있어서, 로그인 흐름이 그것 때문에
      // 막히면 안 된다. 실패해도 onAuthStateChanged가 이미 로그인 상태로
      // 화면을 넘긴 뒤이므로 앱 사용에는 지장이 없고, 다음 접속 때 다시
      // 시도된다(saveUserToFirestore가 getDoc으로 exists 체크 후에만 쓰기
      // 때문에 멱등적).
      withTimeout(saveUserToFirestore(result.user), 10000, "save-user").catch((e) => {
        console.error("saveUserToFirestore background error:", e);
      });
      setLoading(false);
      // onAuthStateChanged in App.jsx will swap the screen.
    } catch (e) {
      console.error("Guest sign-in error:", e);
      setError(`${t.login.signInFailed} (${e?.code || e?.message || "unknown"})`);
      setLoading(false);
    }
  };

  const handleApple = async () => {
    setError(""); setLoading(true);
    try {
      // Native Apple sheet → Firebase credential (skipNativeAuth: the JS SDK owns the session).
      const res = await FirebaseAuthentication.signInWithApple({ skipNativeAuth: true });
      const idToken = res.credential?.idToken;
      const rawNonce = res.credential?.nonce;
      if (!idToken) throw new Error("no-id-token");
      const credential = new OAuthProvider("apple.com").credential({ idToken, rawNonce });
      const result = await signInWithCredential(auth, credential);
      await saveUserToFirestore(result.user);
    } catch (e) {
      const msg = (e?.message || "").toLowerCase();
      const canceled = msg.includes("cancel") || e?.code === "1001" || e?.code === "auth/cancelled-popup-request";
      console.error("Apple sign-in error:", e);
      if (!canceled) setError(`${t.login.appleFailed} (${e?.code || e?.message || "unknown"})`);
    } finally { setLoading(false); }
  };

  const handleGoogle = async () => {
    setError(""); setLoading(true);
    try {
      let result;
      if (Capacitor.isNativePlatform()) {
        // Native app (Android/iOS): popups don't work in the WebView, so use the
        // native Google Sign-In, then sign into the Firebase JS SDK with the credential.
        const res = await FirebaseAuthentication.signInWithGoogle();
        const idToken = res.credential?.idToken;
        if (!idToken) throw new Error("no-id-token");
        const credential = GoogleAuthProvider.credential(idToken);
        result = await signInWithCredential(auth, credential);
      } else {
        // Web: popup flow.
        result = await signInWithPopup(auth, googleProvider);
      }
      await saveUserToFirestore(result.user);
    } catch (e) {
      const msg = (e?.message || "").toLowerCase();
      const canceled = e.code === "auth/popup-closed-by-user" || msg.includes("cancel");
      console.error("Google sign-in error:", e);
      if (!canceled)
        setError(e.code === "auth/popup-blocked"
          ? t.login.popupBlocked
          : `${t.login.googleFailed} (${e.code || e.message || "unknown"})`);
    } finally { setLoading(false); }
  };

  const handleEmail = async () => {
    if (!email.trim() || !password) return;
    setError(""); setLoading(true);
    try {
      const result = await signInWithEmailAndPassword(auth, email, password);
      await saveUserToFirestore(result.user);
    } catch (e) {
      if (e.code === "auth/user-not-found" || e.code === "auth/invalid-credential") {
        try {
          const result = await createUserWithEmailAndPassword(auth, email, password);
          await saveUserToFirestore(result.user);
        } catch (ce) {
          setError(ce.code === "auth/weak-password" ? t.login.weakPassword : t.login.createFailed);
        }
      } else if (e.code === "auth/wrong-password") setError(t.login.wrongPassword);
      else if (e.code === "auth/invalid-email") setError(t.login.invalidEmail);
      else setError(t.login.signInFailed);
    } finally { setLoading(false); }
  };

  const primaryBtn = {
    width: "100%", padding: "17px 20px", borderRadius: 999, border: "none",
    background: "linear-gradient(135deg, #ee7aa0 0%, #e8648f 55%, #d9567f 100%)",
    color: "#fff", fontSize: 17, fontWeight: 700, cursor: "pointer",
    display: "flex", alignItems: "center", justifyContent: "center", gap: 12,
    fontFamily: "'DM Sans','Nanum Gothic',sans-serif",
    boxShadow: "0 10px 28px rgba(232,100,143,0.35)",
    transition: "transform 0.15s, box-shadow 0.15s",
  };

  const inputStyle = {
    width: "100%", padding: "16px 18px", borderRadius: 16,
    border: "1px solid var(--line)", background: "var(--paper-2)",
    color: "var(--ink)", fontSize: 16, outline: "none",
    fontFamily: "'DM Sans','Nanum Gothic',sans-serif",
    marginBottom: 12, boxSizing: "border-box",
  };

  return (
    <div style={{
      minHeight: "100vh",
      display: "flex", flexDirection: "column",
      alignItems: "center", justifyContent: "center",
      padding: "40px 28px",
      fontFamily: "'DM Sans','Nanum Gothic',sans-serif",
      position: "relative", overflow: "hidden", zIndex: 1,
    }}>
      {/* Logo: the FairFamily mark (scale with three kids) */}
      <div style={{ textAlign: "center", marginBottom: 44, animation: "fadeUp 0.6s ease both" }}>
        <img
          src={`${process.env.PUBLIC_URL}/img/logo-mark.png`}
          alt=""
          width="128" height="128"
          style={{
            display: "block", margin: "0 auto 18px", borderRadius: "50%",
            boxShadow: "0 12px 32px rgba(232,100,143,0.28), 0 0 0 6px rgba(255,255,255,0.75)",
          }}
        />
        <h1 style={{ fontFamily: titleFont, fontSize: 48, fontWeight: 700, lineHeight: 1, margin: 0, color: "var(--ink)" }}>
          {lang === "ko" ? "페어패밀리" : "FairFamily"}
        </h1>
        {lang === "ko" && (
          <div style={{ marginTop: 10, fontSize: 13, letterSpacing: 4, color: "var(--gold)", fontWeight: 600 }}>FAIRFAMILY</div>
        )}
      </div>

      <div style={{ width: "100%", maxWidth: 340, animation: "fadeUp 0.6s 0.15s ease both", opacity: 0 }}>
        <button onClick={handleGuest} disabled={loading} style={{ ...primaryBtn, opacity: loading ? 0.6 : 1 }}>
          ✨ {t.login.guest}
        </button>
        <div style={{ fontSize: 13, color: "var(--ink-2)", textAlign: "center", margin: "10px 2px 16px", lineHeight: 1.6 }}>
          {t.login.guestNote}
        </div>

        <button onClick={handleGoogle} disabled={loading} style={{
          ...primaryBtn, opacity: loading ? 0.6 : 1,
          background: "rgba(255,255,255,0.9)", color: "var(--ink)",
          border: "1px solid rgba(217,86,127,0.3)", boxShadow: "0 4px 14px rgba(140,134,230,0.12)",
        }}>
          <span style={{ width: 28, height: 28, borderRadius: "50%", background: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
            </svg>
          </span>
          {t.login.google}
        </button>

        {/* Sign in with Apple — shown on iOS only. Same size as the Google button (Apple's HIG). */}
        {SHOW_APPLE_LOGIN && (
          <button onClick={handleApple} disabled={loading} style={{
            ...primaryBtn, marginTop: 12, opacity: loading ? 0.6 : 1,
            background: "#000", color: "#fff", border: "1px solid #000", boxShadow: "0 4px 14px rgba(0,0,0,0.18)",
          }}>
            <svg width="18" height="20" viewBox="0 0 814 1000" aria-hidden="true" fill="#fff">
              <path d="M788.1 340.9c-5.8 4.5-108.2 62.2-108.2 190.5 0 148.4 130.3 200.9 134.2 202.2-.6 3.2-20.7 71.9-68.7 141.9-42.8 61.6-87.5 123.1-155.5 123.1s-85.5-39.5-164-39.5c-76.5 0-103.7 40.8-165.9 40.8s-105.6-57-155.5-127C46.7 790.7 0 663 0 541.8c0-194.4 126.4-297.5 250.8-297.5 66.1 0 121.2 43.4 162.7 43.4 39.5 0 101.1-46 176.3-46 28.5 0 130.9 2.6 198.3 99.2zm-234-181.5c31.1-36.9 53.1-88.1 53.1-139.3 0-7.1-.6-14.3-1.9-20.1-50.6 1.9-110.8 33.7-147.1 75.8-28.5 32.4-55.1 83.6-55.1 135.5 0 7.8 1.3 15.6 1.9 18.1 3.2.6 8.4 1.3 13.6 1.3 45.4 0 102.5-30.4 135.5-71.3z"/>
            </svg>
            {t.login.apple}
          </button>
        )}

        <div style={{ textAlign: "center", marginTop: 22 }}>
          {showEmail ? (
            <div style={{ textAlign: "left", animation: "fadeUp 0.3s ease both" }}>
              <input value={email} onChange={e => setEmail(e.target.value)}
                placeholder={t.login.emailPlaceholder} type="email" autoComplete="email" style={inputStyle} />
              <input value={password} onChange={e => setPassword(e.target.value)}
                onKeyDown={e => e.key === "Enter" && handleEmail()}
                placeholder={t.login.passwordPlaceholder} type="password" autoComplete="current-password" style={inputStyle} />
              <button onClick={handleEmail} disabled={loading} style={{
                ...primaryBtn,
                background: loading ? "var(--line)" : "linear-gradient(135deg, #8c86e6, #7a74d8)",
                boxShadow: loading ? "none" : "0 8px 22px rgba(140,134,230,0.35)",
                color: loading ? "var(--ink-2)" : "#fff",
              }}>
                {loading ? t.login.signing : t.login.submit}
              </button>
            </div>
          ) : (
            <button onClick={() => setShowEmail(true)} style={{
              background: "none", border: "none", cursor: "pointer", padding: "8px 12px",
              color: "var(--ink-2)", fontSize: 15, fontFamily: "'DM Sans','Nanum Gothic',sans-serif",
              textDecoration: "underline", textUnderlineOffset: 4,
            }}>
              {t.login.email}
            </button>
          )}
        </div>

        {error && (
          <div role="alert" style={{
            marginTop: 14, padding: "12px 16px",
            background: "var(--rose-soft)", border: "1px solid rgba(232,100,143,0.3)",
            borderRadius: 14, color: "#a53a5f", fontSize: 14, textAlign: "center",
          }}>
            {error}
          </div>
        )}

        <p style={{ textAlign: "center", color: "var(--ink-2)", fontSize: 13, marginTop: 30, lineHeight: 1.7, whiteSpace: "pre-line" }}>
          {t.login.terms}
        </p>
        <p style={{ textAlign: "center", fontSize: 13, marginTop: 6, lineHeight: 1.7 }}>
          <a href="https://fairfamily.site/terms.html" target="_blank" rel="noopener noreferrer"
             style={{ color: "var(--ink-2)", fontWeight: 600, textDecoration: "underline" }}>
            {t.login.termsLink}
          </a>
          <span style={{ color: "var(--ink-2)", margin: "0 8px" }}>·</span>
          <a href="https://fairfamily.site/privacy.html" target="_blank" rel="noopener noreferrer"
             style={{ color: "var(--ink-2)", fontWeight: 600, textDecoration: "underline" }}>
            {t.login.privacyLink}
          </a>
        </p>
      </div>
    </div>
  );
}
