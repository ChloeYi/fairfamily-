import { useState, useEffect } from "react";
import { reminderSupported, reminderEnabled, enableWeeklyReminder, disableWeeklyReminder, markReminderAsked } from "../lib/notifications";
import { useNavigate, useLocation } from "react-router-dom";
import { collection, getDocs, deleteDoc, doc, updateDoc } from "firebase/firestore";
import {
  deleteUser, reauthenticateWithCredential, reauthenticateWithPopup,
  GoogleAuthProvider, EmailAuthProvider, OAuthProvider, linkWithPopup, linkWithCredential, revokeAccessToken,
} from "firebase/auth";
import { Capacitor } from "@capacitor/core";
import { FirebaseAuthentication } from "@capacitor-firebase/authentication";
import { auth, db, googleProvider } from "../firebase";
import { useLanguage } from "../hooks/useLanguage";
import FamilyCard from "../components/FamilyCard";
import { ArrowLeft, Clock, CurrencyDollar, Gift, GraduationCap, UsersThree, Heart, Sparkle, Heartbeat, Trash, BookOpen, Lightbulb, UserMinus } from "@phosphor-icons/react";

const BG = "transparent";

const CAT_ICONS = {
  time: Clock, money: CurrencyDollar, gifts: Gift, school: GraduationCap,
  oneOnOne: UsersThree, emotional: Heart, experiences: Sparkle, health: Heartbeat,
};
const CAT_COLORS = {
  time: "#7F7AE0", money: "#EA580C", gifts: "#FF6B6B", school: "#F59E0B",
  oneOnOne: "#14B8A6", emotional: "#E8648F", experiences: "#4ECDC4", health: "#22C55E",
};
const CAT_ORDER = ["time", "money", "gifts", "school", "oneOnOne", "emotional", "experiences", "health"];

const card = {
  border: "1px solid rgba(255,255,255,0.95)", borderRadius: 24, padding: 22, marginBottom: 16,
  boxShadow: "0 8px 32px rgba(140,134,230,0.1), inset 0 1px 0 rgba(255,255,255,1)",
  position: "relative", zIndex: 1,
};
const cardTitle = { display: "flex", alignItems: "center", gap: 9, fontSize: 20, fontWeight: 700, color: "#2b2540", marginBottom: 10 };
const cardSub = { fontSize: 15, color: "#5b4899", marginBottom: 16, lineHeight: 1.65 };


// Deletes every child + log under users/{uid}, then the user doc itself.
async function deleteUserData(uid) {
  const kids = await getDocs(collection(db, "users", uid, "children"));
  for (const kid of kids.docs) {
    const logs = await getDocs(collection(db, "users", uid, "children", kid.id, "logs"));
    for (const lg of logs.docs) await deleteDoc(lg.ref);
    await deleteDoc(kid.ref);
  }
  // Deleting users/{uid} does not remove its subcollections, so clear them here
  // too — the account-deletion page promises nothing is left behind.
  const meta = await getDocs(collection(db, "users", uid, "meta"));
  for (const m of meta.docs) await deleteDoc(m.ref);
}

// Firebase only lets a user delete their account if they signed in recently.
// Re-verify identity up front so we never end up with data deleted but account alive.
async function appleCredential() {
  const res = await FirebaseAuthentication.signInWithApple({ skipNativeAuth: true });
  const idToken = res.credential?.idToken;
  if (!idToken) throw Object.assign(new Error("cancelled"), { code: "cancelled" });
  return {
    credential: new OAuthProvider("apple.com").credential({ idToken, rawNonce: res.credential?.nonce }),
    authorizationCode: res.credential?.authorizationCode || null,
  };
}

// Returns { appleAuthCode } when the account signs in with Apple: Apple requires the
// app to revoke the Sign in with Apple token when the account is deleted.
async function reauthenticate(user, t) {
  const providerId = user.providerData[0]?.providerId;

  if (providerId === "apple.com") {
    // Always a fresh Apple sign-in: we need a new authorization code to revoke the token.
    const { credential, authorizationCode } = await appleCredential();
    await reauthenticateWithCredential(user, credential);
    return { appleAuthCode: authorizationCode };
  }

  const RECENT_MS = 4 * 60 * 1000;
  const last = Date.parse(user.metadata?.lastSignInTime || 0);
  if (Date.now() - last < RECENT_MS) return {};

  if (providerId === "google.com") {
    if (Capacitor.isNativePlatform()) {
      const res = await FirebaseAuthentication.signInWithGoogle();
      const idToken = res.credential?.idToken;
      if (!idToken) throw Object.assign(new Error("cancelled"), { code: "cancelled" });
      await reauthenticateWithCredential(user, GoogleAuthProvider.credential(idToken));
    } else {
      await reauthenticateWithPopup(user, googleProvider);
    }
  } else if (providerId === "password") {
    const pw = window.prompt(t.settings.reauthPassword);
    if (!pw) throw Object.assign(new Error("cancelled"), { code: "cancelled" });
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, pw));
  }
  return {};
}

export default function SettingsScreen() {
  const navigate = useNavigate();
  const { hash } = useLocation();
  useEffect(() => {
    if (hash !== "#family") return;
    const id = setTimeout(() => document.getElementById("family")?.scrollIntoView({ behavior: "smooth", block: "start" }), 250);
    return () => clearTimeout(id);
  }, [hash]);
  const { t, titleFont } = useLanguage();
  const [deleting, setDeleting] = useState(false);
  const [done, setDone] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [accountError, setAccountError] = useState("");

  const deleteAccount = async () => {
    if (!window.confirm(t.settings.confirmDeleteAccount)) return;
    const user = auth.currentUser;
    if (!user) return;
    setAccountError("");
    setDeletingAccount(true);
    try {
      const { appleAuthCode } = await reauthenticate(user, t);
      if (appleAuthCode) {
        try { await revokeAccessToken(auth, appleAuthCode); } catch (err) { console.warn("Apple token revoke failed", err); }
      }
      await deleteUserData(user.uid);
      await deleteDoc(doc(db, "users", user.uid));
      await deleteUser(user);
      if (Capacitor.isNativePlatform()) {
        try { await FirebaseAuthentication.signOut(); } catch (_) {}
      }
      // onAuthStateChanged now fires with null → App routes to /login.
      navigate("/welcome", { replace: true });
    } catch (e) {
      console.error("Delete account error:", e);
      const msg = (e?.message || "").toLowerCase();
      const cancelled = e?.code === "cancelled" || e?.code === "auth/popup-closed-by-user" || msg.includes("cancel");
      if (!cancelled) {
        setAccountError(e?.code === "auth/requires-recent-login" ? t.settings.reauthNeeded : t.settings.deleteAccountFailed);
      }
      setDeletingAccount(false);
    }
  };

  const [remOn, setRemOn] = useState(reminderEnabled());
  const [remMsg, setRemMsg] = useState("");
  const toggleReminder = async () => {
    setRemMsg("");
    if (remOn) { await disableWeeklyReminder(); setRemOn(false); return; }
    const r = await enableWeeklyReminder({ title: t.notif.title, body: t.notif.body });
    markReminderAsked();
    if (r.ok) setRemOn(true); else setRemMsg(t.notif.blocked);
  };

  const deleteAllData = async () => {
    if (!window.confirm(t.settings.confirmDelete)) return;
    setDeleting(true);
    try {
      await deleteUserData(auth.currentUser?.uid);
      setDone(true);
      setTimeout(() => navigate("/dashboard"), 1300);
    } catch (e) {
      console.error("Delete all error:", e);
      setDeleting(false);
    }
  };

  return (
    <div style={{
      minHeight: "100vh", background: BG, fontFamily: "'DM Sans', sans-serif",
      color: "#2b2540", paddingBottom: 100, position: "relative", zIndex: 1,
    }}>
      {/* Header */}
      <div style={{ padding: "36px 20px 16px", display: "flex", alignItems: "center", gap: 14 }}>
        <button onClick={() => navigate(-1)} aria-label="back" style={{
          width: 44, height: 44, borderRadius: 14, cursor: "pointer",
          background: "rgba(255,255,255,0.75)", border: "1px solid rgba(255,255,255,0.95)",
          display: "flex", alignItems: "center", justifyContent: "center",
          boxShadow: "0 4px 16px rgba(140,134,230,0.12)",
        }}><ArrowLeft size={20} color="#7c6faa" weight="bold" /></button>
        <div>
          <div style={{ fontSize: 13, letterSpacing: 2, color: "#5b4899", fontWeight: 700, textTransform: "uppercase" }}>
            {t.settings.subtitle}
          </div>
          <h1 style={{ fontFamily: titleFont, fontSize: 30, fontWeight: 400, color: "#2b2540", lineHeight: 1.1 }}>
            {t.settings.title}
          </h1>
        </div>
      </div>

      <div style={{ padding: "0 20px" }}>

        {/* Weekly reminder (native app only) */}
        {reminderSupported() && (
          <div style={card}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ flex: 1 }}>
                <div style={cardTitle}>{t.notif.settingsTitle}</div>
                <div style={{ ...cardSub, marginBottom: 0 }}>{t.notif.settingsDesc}</div>
              </div>
              <button onClick={toggleReminder} role="switch" aria-checked={remOn} style={{
                width: 52, height: 30, borderRadius: 999, border: "none", cursor: "pointer", position: "relative",
                background: remOn ? "#E8648F" : "#d9d2e6", transition: "background .2s", flexShrink: 0,
              }}>
                <span style={{ position: "absolute", top: 3, left: remOn ? 25 : 3, width: 24, height: 24, borderRadius: "50%", background: "#fff", transition: "left .2s", boxShadow: "0 1px 4px rgba(0,0,0,.2)" }} />
              </button>
            </div>
            {remMsg && <div style={{ fontSize: 13, color: "#a53a5f", marginTop: 10 }}>{remMsg}</div>}
          </div>
        )}

        {/* Co-parenting: share one family record with your partner */}
        {auth.currentUser?.isAnonymous && <LinkAccountCard />}
        <div id="family"><FamilyCard /></div>

        {/* About */}
        <div style={card}>
          <div style={cardTitle}><Lightbulb size={22} weight="duotone" color="#D9567F" /> {t.settings.aboutTitle}</div>
          {t.settings.about.map((p, i) => (
            <p key={i} style={{ fontSize: 15, color: "#3d3555", lineHeight: 1.7, marginBottom: i < t.settings.about.length - 1 ? 12 : 0 }}>{p}</p>
          ))}
        </div>

        {/* How to use */}
        <div style={card}>
          <div style={cardTitle}><BookOpen size={20} weight="duotone" color="#D9567F" /> {t.settings.howtoTitle}</div>
          <div style={cardSub}>{t.settings.howtoSub}</div>
          {t.settings.howto.map((step, i) => (
            <div key={i} style={{ display: "flex", gap: 12, marginBottom: 12, alignItems: "flex-start" }}>
              <div style={{
                flexShrink: 0, width: 24, height: 24, borderRadius: 8,
                background: "linear-gradient(135deg, #D9567F, #E8648F)", color: "#fff",
                fontSize: 13, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center",
              }}>{i + 1}</div>
              <div style={{ fontSize: 16, color: "#3d3555", lineHeight: 1.65, paddingTop: 2 }}>{step}</div>
            </div>
          ))}
        </div>

        {/* Category guide */}
        <div style={card}>
          <div style={cardTitle}><Lightbulb size={20} weight="duotone" color="#FF3D92" /> {t.settings.guideTitle}</div>
          <div style={cardSub}>{t.settings.guideSub}</div>
          {CAT_ORDER.map(key => {
            const Icon = CAT_ICONS[key];
            const color = CAT_COLORS[key];
            return (
              <div key={key} style={{ display: "flex", gap: 12, padding: "10px 0", borderTop: "1px solid rgba(217,86,127,0.08)", alignItems: "flex-start" }}>
                <div style={{
                  flexShrink: 0, width: 34, height: 34, borderRadius: 10,
                  background: `${color}18`, border: `1px solid ${color}33`,
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}><Icon size={18} weight="duotone" color={color} /></div>
                <div>
                  <div style={{ fontSize: 17, fontWeight: 700, color: "#2b2540", marginBottom: 2 }}>{t.categories[key]}</div>
                  <div style={{ fontSize: 15, color: "#5b4899", marginTop: 2, lineHeight: 1.6 }}>{t.settings.catExamples[key]}</div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Danger zone — delete all data */}
        <div style={{ ...card, border: "1px solid rgba(232,100,143,0.25)", background: "rgba(255,245,250,0.7)" }}>
          <div style={{ ...cardTitle, color: "#be123c" }}><Trash size={20} weight="duotone" color="#E8648F" /> {t.settings.dangerTitle}</div>
          <div style={cardSub}>{t.settings.deleteDesc}</div>
          <button onClick={deleteAllData} disabled={deleting} style={{
            width: "100%", padding: "15px", borderRadius: 16, border: "none",
            background: done ? "linear-gradient(135deg, #10B981, #06B6D4)" : "linear-gradient(135deg, #E8648F, #BE123C)",
            color: "#fff", fontSize: 16, fontWeight: 700, cursor: deleting ? "default" : "pointer",
            fontFamily: "'DM Sans', sans-serif", opacity: deleting && !done ? 0.6 : 1,
          }}>
            {done ? t.settings.deleted : deleting ? t.settings.deleting : t.settings.deleteData}
          </button>
        </div>

        {/* Danger zone — delete account (required by Google Play / App Store) */}
        <div style={{ ...card, border: "1px solid rgba(190,18,60,0.3)", background: "rgba(255,240,244,0.75)" }}>
          <div style={{ ...cardTitle, color: "#be123c" }}><UserMinus size={20} weight="duotone" color="#BE123C" /> {t.settings.accountTitle}</div>
          <div style={cardSub}>{t.settings.accountDesc}</div>
          <button onClick={deleteAccount} disabled={deletingAccount} style={{
            width: "100%", padding: "15px", borderRadius: 16,
            border: "1.5px solid #BE123C", background: "transparent",
            color: "#BE123C", fontSize: 16, fontWeight: 700, cursor: deletingAccount ? "default" : "pointer",
            fontFamily: "'DM Sans', sans-serif", opacity: deletingAccount ? 0.6 : 1,
          }}>
            {deletingAccount ? t.settings.deletingAccount : t.settings.deleteAccount}
          </button>
          {accountError && (
            <div role="alert" style={{ marginTop: 12, fontSize: 14, color: "#be123c", lineHeight: 1.5 }}>{accountError}</div>
          )}
        </div>

        {/* Legal links — privacy policy must be reachable inside the app (Google Play requirement) */}
        <div style={{ textAlign: "center", padding: "4px 0 28px", fontSize: 14, lineHeight: 2 }}>
          <a href="https://fairfamily.site/privacy.html" target="_blank" rel="noopener noreferrer"
             style={{ color: "#8C86E6", fontWeight: 600, textDecoration: "underline" }}>
            {t.login.privacyLink}
          </a>
          <span style={{ color: "#9b8ac4", margin: "0 10px" }}>·</span>
          <a href="https://fairfamily.site/terms.html" target="_blank" rel="noopener noreferrer"
             style={{ color: "#8C86E6", fontWeight: 600, textDecoration: "underline" }}>
            {t.login.termsLink}
          </a>
        </div>

      </div>
    </div>
  );
}


// 둘러보기(익명) 모드에서만 보이는 계정 연결 카드. Google을 연결하면 같은 uid가
// 정식 계정이 되어 지금까지의 기록이 전부 그대로 유지된다.
function LinkAccountCard() {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const linkApple = async () => {
    setBusy(true); setError("");
    try {
      const { credential } = await appleCredential();
      await linkWithCredential(auth.currentUser, credential);
      const u = auth.currentUser;
      await updateDoc(doc(db, "users", u.uid), { email: u.email || null }).catch(() => {});
      window.location.reload();
    } catch (e) {
      const code = e?.code || "";
      const cancelled = code === "cancelled" || (e?.message || "").toLowerCase().includes("cancel");
      setError(cancelled ? "" : code.includes("credential-already-in-use") || code.includes("email-already-in-use")
        ? t.linkAccount.conflict : t.linkAccount.failed);
      setBusy(false);
    }
  };

  const link = async () => {
    setBusy(true); setError("");
    try {
      if (Capacitor.isNativePlatform()) {
        const res = await FirebaseAuthentication.signInWithGoogle({ skipNativeAuth: true });
        const idToken = res.credential?.idToken;
        if (!idToken) throw new Error("no-id-token");
        await linkWithCredential(auth.currentUser, GoogleAuthProvider.credential(idToken));
      } else {
        await linkWithPopup(auth.currentUser, googleProvider);
      }
      const u = auth.currentUser;
      await updateDoc(doc(db, "users", u.uid), {
        email: u.email || null, displayName: u.displayName || "", photoURL: u.photoURL || "",
      }).catch(() => {});
      window.location.reload();
    } catch (e) {
      const code = e?.code || "";
      setError(code.includes("credential-already-in-use") || code.includes("email-already-in-use")
        ? t.linkAccount.conflict : t.linkAccount.failed);
      setBusy(false);
    }
  };

  return (
    <div style={{
      border: "1px solid rgba(255,255,255,0.95)", borderRadius: 24, padding: 22, marginBottom: 16,
      background: "var(--rose-soft)", boxShadow: "0 8px 32px rgba(140,134,230,0.1)",
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 20, fontWeight: 700, color: "#2b2540", marginBottom: 8 }}>
        ✨ {t.linkAccount.title}
      </div>
      <div style={{ fontSize: 15, color: "#5b4899", lineHeight: 1.65, marginBottom: 14 }}>{t.linkAccount.sub}</div>
      <button onClick={link} disabled={busy} style={{
        width: "100%", padding: "13px 16px", borderRadius: 999, border: "none", cursor: "pointer",
        background: "linear-gradient(135deg, #ee7aa0 0%, #e8648f 55%, #d9567f 100%)",
        color: "#fff", fontWeight: 700, fontSize: 15.5, fontFamily: "inherit",
        boxShadow: "0 8px 22px rgba(232,100,143,0.3)", opacity: busy ? 0.6 : 1,
      }}>{t.linkAccount.google}</button>
      {Capacitor.getPlatform() === "ios" && (
        <button onClick={linkApple} disabled={busy} style={{
          width: "100%", padding: "13px 16px", borderRadius: 999, border: "none", cursor: "pointer", marginTop: 10,
          background: "#000", color: "#fff", fontWeight: 700, fontSize: 15.5, fontFamily: "inherit", opacity: busy ? 0.6 : 1,
        }}>{t.linkAccount.apple}</button>
      )}
      {error && <div style={{ fontSize: 14, color: "#a53a5f", marginTop: 10, lineHeight: 1.55 }}>{error}</div>}
    </div>
  );
}
