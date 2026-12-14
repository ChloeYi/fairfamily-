import { getDataUid } from "../lib/family";
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { collection, onSnapshot, addDoc, deleteDoc, updateDoc, doc, getDocs, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";
import KidAvatar from "../components/KidAvatar";
import { useLanguage } from "../hooks/useLanguage";
import { Trash, CaretRight, PencilSimple } from "@phosphor-icons/react";

const BG = "transparent";

const css = `
  @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600&display=swap');
  * { margin: 0; padding: 0; box-sizing: border-box; }

  @keyframes fadeUp {
    from { opacity: 0; transform: translateY(22px); }
    to   { opacity: 1; transform: translateY(0); }
  }
  @keyframes titleShake {
    0%,100% { transform: translateX(0); }
    15%     { transform: translateX(-7px) rotate(-1deg); }
    30%     { transform: translateX(7px) rotate(1deg); }
    45%     { transform: translateX(-5px); }
    60%     { transform: translateX(5px); }
    75%     { transform: translateX(-2px); }
    90%     { transform: translateX(2px); }
  }
  @keyframes popIn {
    0%   { transform: scale(0.85); opacity: 0; }
    70%  { transform: scale(1.03); }
    100% { transform: scale(1); opacity: 1; }
  }
  @keyframes spin {
    from { transform: rotate(0deg); }
    to   { transform: rotate(360deg); }
  }

  .title-text {
    color: #2b2540;
    display: inline-block;
    text-shadow: 0 4px 18px rgba(30,15,60,0.18), 0 2px 6px rgba(0,0,0,0.10);
    animation: titleShake 0.45s ease 2;
  }

  .kid-card {
    display: block;
    background: rgba(255,255,255,0.72);
    backdrop-filter: blur(24px);
    -webkit-backdrop-filter: blur(24px);
    border: 1px solid rgba(255,255,255,0.95);
    border-radius: 24px; padding: 18px 20px; margin-bottom: 12px;
    cursor: pointer; transition: all 0.25s;
    animation: popIn 0.4s ease both;
    box-shadow: 0 8px 28px rgba(140,134,230,0.1), inset 0 1px 0 rgba(255,255,255,1);
    position: relative; z-index: 1;
  }
  .kid-card-top {
    display: flex; align-items: center; gap: 14px;
  }
  .kid-card-actions {
    display: flex; align-items: center; gap: 8px;
    flex-shrink: 0; margin-left: auto;
  }
  .kid-card-meta {
    margin-top: 12px; font-size: 15px; color: #6f6786; line-height: 1.5;
  }
  .kid-card-row {
    display: flex; gap: 8px; align-items: center; margin-top: 12px;
  }
  .kid-card-row input {
    flex: 1 1 auto; min-width: 0;
  }
  .kid-card:hover {
    background: rgba(255,255,255,0.9);
    transform: translateY(-3px);
    box-shadow: 0 16px 40px rgba(140,134,230,0.16);
  }

  .glass-input {
    width: 100%;
    background: rgba(255,255,255,0.8);
    backdrop-filter: blur(16px);
    border: 1px solid rgba(255,255,255,0.95);
    border-radius: 14px;
    padding: 15px 16px;
    color: #2b2540;
    font-size: 16px; outline: none;
    font-family: 'DM Sans', sans-serif;
    margin-bottom: 12px; box-sizing: border-box;
    transition: border-color 0.2s, box-shadow 0.2s;
    box-shadow: 0 2px 12px rgba(140,134,230,0.08);
  }
  .glass-input:focus {
    border-color: rgba(217,86,127,0.4);
    box-shadow: 0 0 0 3px rgba(217,86,127,0.1);
  }
  .glass-input::placeholder { color: #8b7fc0; }
`;

const EMOJIS = ["🌸", "⚡", "🌻", "🦋", "🌈", "⭐", "🎯", "🔥"];
const COLORS = ["#E8648F", "#D9567F", "#EA580C", "#10B981", "#8C86E6", "#EF4444", "#06B6D4", "#84CC16"];

export default function KidsScreen() {
  const navigate = useNavigate();
  const { t, titleFont } = useLanguage();
  const [children, setChildren] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: "", birthYear: "" });
  const [saving, setSaving] = useState(false);

  const uid = getDataUid();

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(collection(db, "users", uid, "children"), snap => {
      const kids = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      kids.sort((a, b) => (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0));
      setChildren(kids);
      setLoading(false);
    });
  }, [uid]);

  const deleteChild = async (childId, childName) => {
    if (!window.confirm(`Delete ${childName}? This cannot be undone.`)) return;
    await deleteDoc(doc(db, "users", uid, "children", childId));
  };

  // Kids created from free-text logs have no birth year yet — let the parent add it here.
  const [yearDraft, setYearDraft] = useState({});
  const saveBirthYear = async (childId) => {
    const y = parseInt(yearDraft[childId]);
    const now = new Date().getFullYear();
    if (!y || y < now - 30 || y > now) return;
    await updateDoc(doc(db, "users", uid, "children", childId), { birthYear: y, age: Math.max(0, now - y) });
    // Logs written before the birthday was known have no age — fill it from each log's date.
    const logs = await getDocs(collection(db, "users", uid, "children", childId, "logs"));
    await Promise.all(logs.docs
      .filter(d => d.data().age == null)
      .map(d => {
        const ts = d.data().createdAt;
        const year = ts?.toDate ? ts.toDate().getFullYear() : now;
        return updateDoc(d.ref, { age: Math.max(0, year - y) });
      }));
    setYearDraft(d => { const n = { ...d }; delete n[childId]; return n; });
  };

  // Rename (kids created from a log may be called "우리 아이" until the parent names them).
  const [nameDraft, setNameDraft] = useState({});
  const saveName = async (childId) => {
    const n = (nameDraft[childId] || "").trim();
    if (!n) return;
    await updateDoc(doc(db, "users", uid, "children", childId), { name: n.slice(0, 20) });
    setNameDraft(d => { const x = { ...d }; delete x[childId]; return x; });
  };

  const addChild = async () => {
    if (!form.name.trim() || !form.birthYear || !uid || saving) return;
    setSaving(true);
    try {
      const idx = children.length;
      const birthYear = parseInt(form.birthYear);
      const age = Math.max(0, new Date().getFullYear() - birthYear);
      await addDoc(collection(db, "users", uid, "children"), {
        name: form.name.trim(),
        birthYear,
        age, // derived from birthYear at creation; recomputed live where shown
        emoji: EMOJIS[idx % EMOJIS.length],
        color: COLORS[idx % COLORS.length],
        totalSpent: 0, giftCount: 0, experienceCount: 0, milestoneCount: 0,
        createdAt: serverTimestamp(),
      });
      setForm({ name: "", birthYear: "" });
      setShowForm(false);
    } catch (e) {
      console.error("Add child error:", e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{
      minHeight: "100vh", background: BG,
      fontFamily: "'DM Sans', sans-serif",
      color: "#2b2540", paddingBottom: 90, position: "relative", zIndex: 1,
    }}>
      <style>{css}</style>

      <div style={{ padding: "36px 24px 20px", display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 13, letterSpacing: 3, color: "#6f6786", fontWeight: 700, textTransform: "uppercase", marginBottom: 8 }}>
            {t.kids.subtitle}
          </div>
          <h1 style={{ fontFamily: titleFont, fontSize: 36, fontWeight: 400, lineHeight: 1.1, letterSpacing: 0 }}>
            <span className="title-text">{t.kids.title}</span>
          </h1>
          <div style={{ fontSize: 15, color: "#6f6786", marginTop: 10, lineHeight: 1.5 }}>
            {t.kids.addHint}
          </div>
        </div>
        <button onClick={() => setShowForm(v => !v)} style={{
          flexShrink: 0, padding: "12px 16px", borderRadius: 14, cursor: "pointer", border: "none",
          background: showForm ? "rgba(232,100,143,0.14)" : "linear-gradient(135deg, #D9567F, #E8648F)",
          color: showForm ? "#E8648F" : "#fff",
          fontSize: 15, fontWeight: 700, fontFamily: "'DM Sans', sans-serif",
          display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap",
          boxShadow: showForm ? "none" : "0 6px 22px rgba(217,86,127,0.34)",
          transition: "all 0.2s",
        }}>
          {showForm ? "✕" : <>＋ {t.kids.addBtn}</>}
        </button>
      </div>

      <div style={{ padding: "0 20px" }}>

        {showForm && (
          <div style={{
            background: "rgba(255,255,255,0.75)",
            border: "1px solid rgba(232,100,143,0.2)",
            borderRadius: 24, padding: 22, marginBottom: 16,
            animation: "fadeUp 0.3s ease both",
            boxShadow: "0 8px 32px rgba(232,100,143,0.1), inset 0 1px 0 rgba(255,255,255,1)",
            position: "relative", zIndex: 1,
          }}>
            <div style={{ fontSize: 13, letterSpacing: 3, color: "#E8648F", textTransform: "uppercase", marginBottom: 16 }}>
              {t.kids.add}
            </div>
            <input className="glass-input" value={form.name}
              onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
              onKeyDown={e => e.key === "Enter" && addChild()}
              placeholder={t.kids.namePlaceholder} />
            <input className="glass-input" value={form.birthYear}
              onChange={e => setForm(p => ({ ...p, birthYear: e.target.value }))}
              onKeyDown={e => e.key === "Enter" && addChild()}
              placeholder={t.kids.birthYearPlaceholder} type="number"
              style={{ marginBottom: 16 }} />
            {form.birthYear && Number(form.birthYear) > 1900 && (
              <div style={{ fontSize: 15, color: "#6f6786", margin: "-6px 0 14px 4px" }}>
                {t.kids.agePreview(Math.max(0, new Date().getFullYear() - Number(form.birthYear)))}
              </div>
            )}
            <button onClick={addChild} disabled={saving} style={{
              width: "100%", padding: "15px",
              borderRadius: 14, border: "none",
              background: saving ? "rgba(140,134,230,0.08)" : "linear-gradient(135deg, #E8648F, #8C86E6)",
              color: saving ? "#a394c8" : "#fff",
              fontWeight: 700, fontSize: 16, cursor: saving ? "not-allowed" : "pointer",
              fontFamily: "'DM Sans', sans-serif",
              boxShadow: saving ? "none" : "0 4px 20px rgba(232,100,143,0.35)",
            }}>
              {saving ? t.kids.adding : t.kids.add}
            </button>
          </div>
        )}

        {loading && (
          <div style={{ textAlign: "center", padding: "80px 0" }}>
            <div style={{
              width: 32, height: 32, borderRadius: "50%",
              border: "2px solid rgba(217,86,127,0.15)", borderTopColor: "#D9567F",
              animation: "spin 0.8s linear infinite", margin: "0 auto",
            }} />
          </div>
        )}

        {!loading && children.length === 0 && (
          <div style={{ textAlign: "center", padding: "80px 20px", animation: "fadeUp 0.5s ease both", position: "relative", zIndex: 1 }}>
            <div style={{ marginBottom: 20, display: "flex", justifyContent: "center" }}>
              <img src={`${process.env.PUBLIC_URL || ""}/img/empty/kids.webp`} alt="" width={180} height={180}
                style={{ width: 180, height: 180, borderRadius: "50%", objectFit: "cover", boxShadow: "0 8px 30px rgba(255,61,146,0.15)" }} />
            </div>
            <div style={{ fontFamily: titleFont, fontSize: 28, fontWeight: 400, marginBottom: 12, color: "#2b2540" }}>
              {t.kids.noChildren}
            </div>
            <div style={{ color: "#6f6786", fontSize: 16, lineHeight: 1.7 }}>{t.kids.noChildrenHint}</div>
          </div>
        )}

        {children.map((c, i) => {
          const total = c.totalSpent || 0;
          const giftCount = c.giftCount || 0;
          const expCount = c.experienceCount || 0;
          return (
            <div key={c.id} className="kid-card"
              style={{ animationDelay: `${i * 0.07}s`, borderColor: `${c.color}30` }}
              onClick={() => navigate(`/child/${c.id}`)}>
              <div className="kid-card-top">
              <div style={{ flexShrink: 0 }}><KidAvatar emoji={c.emoji} name={c.name} size={62} color={c.color} /></div>
              <div style={{ flex: 1, minWidth: 0 }}>
                {nameDraft[c.id] !== undefined ? (
                  <div onClick={e => e.stopPropagation()} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <input autoFocus value={nameDraft[c.id]} maxLength={20}
                      onChange={e => setNameDraft(d => ({ ...d, [c.id]: e.target.value }))}
                      onKeyDown={e => { if (e.key === "Enter") saveName(c.id); }}
                      style={{
                        width: 0, flex: "1 1 auto", minWidth: 0, padding: "8px 12px", borderRadius: 10,
                        fontSize: 17, fontWeight: 600, border: `1.5px solid ${c.color}88`, color: "#2b2540",
                      }} />
                    <button onClick={() => saveName(c.id)} style={{
                      padding: "7px 12px", borderRadius: 10, border: "none", fontSize: 13, fontWeight: 700,
                      background: c.color, color: "#fff", cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0,
                    }}>{t.kids.addBirthYear}</button>
                  </div>
                ) : (
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <div style={{ fontWeight: 600, fontSize: 20, letterSpacing: -0.2, color: "#2b2540" }}>{c.name}</div>
                    <button aria-label={t.kids.rename} onClick={e => { e.stopPropagation(); setNameDraft(d => ({ ...d, [c.id]: c.name })); }} style={{
                      border: "none", background: "transparent", cursor: "pointer", padding: 4, color: "#a394c8",
                      display: "flex", alignItems: "center",
                    }}><PencilSimple size={16} weight="bold" /></button>
                  </div>
                )}
              </div>
              {nameDraft[c.id] === undefined && (
                <div className="kid-card-actions">
                  <button onClick={e => { e.stopPropagation(); deleteChild(c.id, c.name); }} style={{
                    width: 36, height: 36, borderRadius: 12,
                    background: "rgba(232,100,143,0.08)", border: "1px solid rgba(232,100,143,0.2)",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    color: "#E8648F", fontSize: 16, cursor: "pointer",
                  }}><Trash size={16} weight="bold" /></button>
                  <div style={{
                    width: 36, height: 36, borderRadius: 12,
                    background: `${c.color}12`, border: `1px solid ${c.color}28`,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    color: c.color, fontSize: 18,
                  }}><CaretRight size={18} weight="bold" /></div>
                </div>
              )}
              </div>

              <div className="kid-card-meta">
                {c.birthYear ? t.childRoom.ageAt(Math.max(0, new Date().getFullYear() - Number(c.birthYear))) : t.kids.noBirthYear}
                {giftCount > 0 && ` · ${t.kids.gifts(giftCount)}`}
                {expCount > 0 && ` · ${t.kids.experiences(expCount)}`}
                {total > 0 && (
                  <div style={{ fontSize: 14, color: "#D9567F", marginTop: 4, fontWeight: 600 }}>
                    {t.kids.spent(total)}
                  </div>
                )}
              </div>

              {!c.birthYear && (
                <div className="kid-card-row" onClick={e => e.stopPropagation()}>
                  <input value={yearDraft[c.id] || ""} type="number" inputMode="numeric"
                    onChange={e => setYearDraft(d => ({ ...d, [c.id]: e.target.value }))}
                    placeholder={t.kids.birthYearShort}
                    style={{
                      padding: "10px 12px", borderRadius: 12, fontSize: 15,
                      border: `1.5px dashed ${c.color}66`, background: "rgba(255,255,255,0.8)", color: "#2b2540",
                    }} />
                  <button onClick={() => saveBirthYear(c.id)} style={{
                    padding: "10px 16px", borderRadius: 12, border: "none", fontSize: 14, fontWeight: 700,
                    background: c.color, color: "#fff", cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0,
                  }}>{t.kids.addBirthYear}</button>
                </div>
              )}
            </div>
          );
        })}

      </div>
    </div>
  );
}
