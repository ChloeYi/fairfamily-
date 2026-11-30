import { useState } from "react";
import { collection, addDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "../firebase";
import { useLanguage } from "../hooks/useLanguage";
import { getDataUid } from "../lib/family";
import { JoinCodeBox } from "../components/FamilyCard";

// The only "onboarding" left: two fields, ten seconds. Everything else
// (more children, photos, categories) happens later from the home screen.
const FIRST_COLOR = "#E8648F";

export default function FirstChildScreen({ onDone }) {
  const { t, titleFont } = useLanguage();
  const [showJoin, setShowJoin] = useState(false);
  const s = t.start;
  const thisYear = new Date().getFullYear();
  const [name, setName] = useState("");
  const [year, setYear] = useState("");
  const [month, setMonth] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (saving) return;
    const cleanName = name.trim();
    const y = parseInt(year, 10);
    if (!cleanName) return setError(s.needName);
    if (!y || y > thisYear || y < thisYear - 25) return setError(s.needYear);
    const user = auth.currentUser;
    if (!user) return;
    setError(""); setSaving(true);
    try {
      await addDoc(collection(db, "users", getDataUid(), "children"), {
        name: cleanName,
        age: Math.max(0, thisYear - y),
        birthYear: y,
        ...(month ? { birthMonth: parseInt(month, 10) } : {}),
        emoji: "🌸",
        color: FIRST_COLOR,
        totalSpent: 0, giftCount: 0, experienceCount: 0, milestoneCount: 0,
        createdAt: serverTimestamp(),
      });
      await onDone();
    } catch (e) {
      console.error("Failed to save first child:", e);
      setError(s.failed);
      setSaving(false);
    }
  };

  const field = {
    width: "100%", padding: "16px 18px", borderRadius: 16,
    border: "1px solid var(--line)", background: "var(--paper-2)",
    color: "var(--ink)", fontSize: 17, outline: "none", boxSizing: "border-box",
    fontFamily: "'DM Sans','Nanum Gothic',sans-serif",
  };

  return (
    <div style={{
      minHeight: "100vh", display: "flex", flexDirection: "column",
      alignItems: "center", justifyContent: "center", padding: "40px 28px",
      fontFamily: "'DM Sans','Nanum Gothic',sans-serif", position: "relative", zIndex: 1,
    }}>
      <div style={{ width: "100%", maxWidth: 340, animation: "fadeUp 0.5s ease both" }}>
        <h1 style={{ fontFamily: titleFont, fontSize: 44, fontWeight: 700, lineHeight: 1.1, margin: 0, color: "var(--ink)", textAlign: "center" }}>
          {s.welcome}
        </h1>
        <p style={{ textAlign: "center", color: "var(--ink-2)", fontSize: 17, margin: "10px 0 34px" }}>{s.sub}</p>

        <label style={{ display: "block", fontSize: 13, color: "var(--ink-2)", fontWeight: 600, marginBottom: 6 }}>{s.name}</label>
        <input
          value={name} onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          autoFocus autoComplete="off" maxLength={20}
          style={{ ...field, marginBottom: 16 }}
        />

        <div style={{ display: "flex", gap: 12, marginBottom: 6 }}>
          <div style={{ flex: 1.4 }}>
            <label style={{ display: "block", fontSize: 13, color: "var(--ink-2)", fontWeight: 600, marginBottom: 6 }}>{s.year}</label>
            <input
              value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, "").slice(0, 4))}
              onKeyDown={(e) => e.key === "Enter" && submit()}
              inputMode="numeric" placeholder={String(thisYear - 5)}
              style={field}
            />
          </div>
          <div style={{ flex: 1 }}>
            <label style={{ display: "block", fontSize: 13, color: "var(--ink-2)", fontWeight: 600, marginBottom: 6 }}>{s.month}</label>
            <select value={month} onChange={(e) => setMonth(e.target.value)} style={field}>
              <option value="">—</option>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
        </div>

        {error && (
          <div role="alert" style={{ marginTop: 12, color: "#a53a5f", fontSize: 14, textAlign: "center" }}>{error}</div>
        )}

        <button onClick={submit} disabled={saving} style={{
          width: "100%", marginTop: 26, padding: "17px 20px", borderRadius: 999, border: "none",
          background: "linear-gradient(135deg, #ee7aa0 0%, #e8648f 55%, #d9567f 100%)",
          color: "#fff", fontSize: 17, fontWeight: 700, cursor: saving ? "default" : "pointer",
          opacity: saving ? 0.7 : 1, boxShadow: "0 10px 28px rgba(232,100,143,0.35)",
          fontFamily: "'DM Sans','Nanum Gothic',sans-serif",
        }}>
          {saving ? s.saving : s.next}
        </button>

        {/* 공동육아: 배우자에게 초대 코드를 받았다면 아이 입력 없이 바로 참여 */}
        <div style={{ marginTop: 24, textAlign: "center" }}>
          {showJoin ? (
            <JoinCodeBox />
          ) : (
            <button onClick={() => setShowJoin(true)} style={{
              background: "none", border: "none", cursor: "pointer", color: "#d9567f",
              fontSize: 15, fontWeight: 600, textDecoration: "underline",
              fontFamily: "'DM Sans','Nanum Gothic',sans-serif",
            }}>
              {t.family.haveCode}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
