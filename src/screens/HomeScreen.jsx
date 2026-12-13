import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { GearSix, PencilSimple, CaretRight } from "@phosphor-icons/react";
import { auth } from "../firebase";
import { useLanguage } from "../hooks/useLanguage";
import useFamilyData, { CATS } from "../lib/useFamilyData";
import { recordOpen, recordFirstLog } from "../lib/activity";
import {
  reminderSupported, reminderAsked, markReminderAsked,
  enableWeeklyReminder, refreshWeeklyReminder,
} from "../lib/notifications";
import WatercolorRadar from "../components/WatercolorRadar";
import AgeCompareTable from "../components/AgeCompareTable";
import CuteIcon from "../components/CuteIcon";
import { fetchFamily } from "../lib/family";
import { getDemoChildren, getDemoLife } from "../lib/demoFamily";
import LifeLineGraph from "./LifeLineGraph";
import KidAvatar from "../components/KidAvatar";


const hasBatchim = (s) => {
  const c = (s || "").trim().slice(-1).charCodeAt(0);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0;
};

const avgScore = (c) => Object.values(c.scores).reduce((a, b) => a + b, 0) / CATS.length;

const card = {
  background: "rgba(255,255,255,0.86)", border: "1px solid var(--line)", borderRadius: 22,
  padding: "18px 20px", marginBottom: 12, boxShadow: "0 6px 22px rgba(120,90,70,0.07)",
  position: "relative", zIndex: 1,
};

export default function HomeScreen() {
  const navigate = useNavigate();
  const { t, lang, titleFont } = useLanguage();
  const h = t.home;
  const { loading, children, totalLogs, fairness } = useFamilyData();

  // 공동육아: 홈 맨 위에 크게 노출. 아직 아무와도 공유하지 않는 소유자에게는 초대 카드,
  // 이미 공유 중이면 "○○님과 함께 쓰는 중" 표시. 카드를 닫으면 3일 뒤 다시 보여줌.
  const SNOOZE_KEY = "familyInviteSnoozeUntil";
  const [fam, setFam] = useState(null);
  const [snoozed, setSnoozed] = useState(() => {
    try { return Number(localStorage.getItem(SNOOZE_KEY) || 0) > Date.now(); } catch { return false; }
  });
  useEffect(() => {
    let on = true;
    fetchFamily().then((f) => { if (on) setFam(f); }).catch(() => {});
    return () => { on = false; };
  }, []);
  const snoozeInvite = () => {
    setSnoozed(true);
    try { localStorage.setItem(SNOOZE_KEY, String(Date.now() + 3 * 24 * 3600 * 1000)); } catch {}
  };
  const alone = fam?.role === "owner" && !(fam.members || []).length;
  const inviteBanner = alone && !snoozed;
  const sharedWith = fam?.role === "member"
    ? fam.owner?.name
    : fam?.role === "owner" && (fam.members || []).length
      ? fam.members.map((m) => m.name).filter(Boolean).join(", ")
      : "";
  const [askVisible, setAskVisible] = useState(false);
  const [askMsg, setAskMsg] = useState("");

  // usage tracking + keep the weekly reminder (and its language) fresh
  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (uid) recordOpen(uid);
    refreshWeeklyReminder({ title: t.notif.title, body: t.notif.body });
  }, [t]);

  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (uid && totalLogs > 0) recordFirstLog(uid);
    // ask about the weekly reminder only after the first real record
    setAskVisible(totalLogs > 0 && reminderSupported() && !reminderAsked());
  }, [totalLogs]);

  const sample = children.length === 0 && totalLogs === 0;
  // 예시 가족(서아 16, 이준 12): 아이도 기록도 없는 동안 모든 그래프를 채우고,
  // 진짜 아이를 추가(또는 기록)하는 순간 통째로 사라진다. 화면에는 반드시 "예시 데이터"로 표시.
  const view = sample ? getDemoChildren(lang) : children;
  const axes = t.dashboard.radarCats;

  const series = useMemo(() => view.map((c) => ({
    id: c.id, name: c.name, color: c.color,
    values: c.scores,
  })), [view]);

  const insight = useMemo(() => {
    const none = { summary: sample ? h.summaryEmpty : "", suggestion: "", lowId: null };
    if (!children.length) return none;
    if (sample) return none;
    if (children.length === 1) return { summary: h.summaryOne(children[0].name), suggestion: "", lowId: null };
    if (fairness >= 85) return { summary: h.summaryBalanced, suggestion: "", lowId: null };
    const sorted = [...children].sort((a, b) => avgScore(a) - avgScore(b));
    const low = sorted[0];
    const top = sorted[sorted.length - 1];
    let best = null;
    CATS.filter((k) => k !== "money").forEach((k) => {
      const gap = top.counts[k] - low.counts[k];
      if (gap > 0 && (!best || gap > best.gap)) best = { k, gap };
    });
    const label = best ? axes.find((a) => a.key === best.k)?.label : "";
    return {
      summary: h.summaryGap(low.name),
      suggestion: best ? h.suggestGap(label, top.name, top.counts[best.k], low.name, low.counts[best.k]) : "",
      lowId: low.id,
    };
  }, [children, fairness, sample, h, axes]);

  // "When <older> was <age>…": what was done for an older sibling at the age the youngest is now.
  const sameAge = useMemo(() => {
    if (children.length < 2) return null;
    const youngest = [...children].sort((a, b) => a.age - b.age)[0];
    let pick = null;
    children.forEach((o) => {
      if (o.id === youngest.id || o.age <= youngest.age) return;
      const descs = [...new Set(
        o.logs.filter((l) => Math.floor(Number(l.age)) === youngest.age && (l.desc || "").trim()).map((l) => l.desc.trim()),
      )];
      if (descs.length && (!pick || descs.length > pick.items.length)) pick = { older: o, items: descs.slice(0, 3) };
    });
    return pick ? { ...pick, younger: youngest } : null;
  }, [children]);

  const enableReminder = async () => {
    const r = await enableWeeklyReminder({ title: t.notif.title, body: t.notif.body });
    markReminderAsked();
    if (r.ok) setAskVisible(false); else setAskMsg(t.notif.blocked);
  };
  const laterReminder = () => { markReminderAsked(); setAskVisible(false); };

  const now = new Date();
  const loc = lang === "ko" ? "ko-KR" : "en-US";
  const dateLine = now.toLocaleDateString(loc, { month: "long", day: "numeric" });
  const weekday = now.toLocaleDateString(loc, { weekday: "long" });

  if (loading) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", position: "relative", zIndex: 1 }}>
        <div style={{ width: 32, height: 32, borderRadius: "50%", border: "2px solid var(--line)", borderTopColor: "var(--rose)", animation: "spin 0.8s linear infinite" }} />
      </div>
    );
  }

  const subject = (name) => (lang === "ko" ? name + (hasBatchim(name) ? "이" : "가") : name);

  return (
    <div style={{ maxWidth: 520, margin: "0 auto", padding: "54px 20px 190px", fontFamily: "'DM Sans','Nanum Gothic',sans-serif", color: "var(--ink)", position: "relative", zIndex: 1 }}>
      {/* header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 6 }}>
        <div>
          <div style={{ fontSize: 14, color: "var(--ink-2)" }}>{h.greeting}</div>
          <h1 style={{ fontFamily: titleFont, fontSize: 40, fontWeight: 700, lineHeight: 1.1, margin: "2px 0 0" }}>{h.title}</h1>
        </div>
        <div style={{ textAlign: "right" }}>
          <button onClick={() => navigate("/settings")} aria-label={t.nav.settings}
            style={{ background: "none", border: "none", padding: 4, cursor: "pointer", color: "var(--ink-2)" }}>
            <GearSix size={24} />
          </button>
          <div style={{ fontSize: 13, color: "var(--ink-2)", marginTop: 2 }}>{dateLine}</div>
          <div style={{ fontSize: 13, color: "var(--ink-2)" }}>{weekday}</div>
        </div>
      </div>

      {/* co-parenting: top of the home screen so it is the first thing seen */}
      {inviteBanner && (
        <div style={{
          ...card, marginTop: 10, marginBottom: 6, padding: "20px 20px 18px", position: "relative",
          background: "linear-gradient(160deg, #fff1f6 0%, var(--rose-soft) 100%)",
          border: "1px solid rgba(232,100,143,0.35)", boxShadow: "0 10px 30px rgba(232,100,143,0.16)",
        }}>
          <button onClick={snoozeInvite} aria-label={t.family.homeInviteLater} style={{
            position: "absolute", top: 8, right: 10, background: "none", border: "none",
            cursor: "pointer", color: "#c24a73", fontSize: 13, padding: 6, fontFamily: "inherit",
          }}>{t.family.homeInviteLater} ×</button>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <CuteIcon name="misc-coparent" size={60} />
            <div style={{ flex: 1, minWidth: 0, paddingTop: 10 }}>
              <div style={{ fontFamily: titleFont, fontWeight: 700, fontSize: 21, lineHeight: 1.25, marginBottom: 4 }}>{t.family.homeInviteTitle}</div>
              <div style={{ fontSize: 14.5, color: "var(--ink-2)", lineHeight: 1.55 }}>{t.family.homeInviteBody}</div>
            </div>
          </div>
          <button onClick={() => navigate("/settings#family")} style={{
            marginTop: 14, width: "100%", padding: "14px 16px", borderRadius: 999, border: "none",
            background: "linear-gradient(135deg, #ee7aa0 0%, #e8648f 55%, #d9567f 100%)",
            color: "#fff", fontWeight: 700, fontSize: 16, cursor: "pointer", fontFamily: "inherit",
            boxShadow: "0 8px 22px rgba(232,100,143,0.32)",
          }}>{t.family.invite}</button>
        </div>
      )}
      {sharedWith && (
        <button onClick={() => navigate("/settings#family")} style={{
          display: "flex", alignItems: "center", gap: 8, margin: "8px auto 2px", padding: "7px 14px",
          borderRadius: 999, border: "1px solid rgba(232,100,143,0.3)", background: "var(--rose-soft)",
          color: "#b53e69", fontSize: 14, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
        }}>
          <CuteIcon name="misc-coparent" size={22} />{t.family.homeShared(sharedWith)}
        </button>
      )}

      {/* radar */}
      <div style={{ position: "relative", margin: "6px 0 0" }}>
        <WatercolorRadar axes={axes} series={series} size={340} faded={sample} />
        {sample && (
          <div style={{
            position: "absolute", left: "50%", top: "50%", transform: "translate(-50%,-50%)",
            background: "rgba(255,255,255,0.9)", border: "1px solid var(--line)", borderRadius: 999,
            padding: "6px 16px", fontSize: 14, fontWeight: 700, color: "var(--ink-2)", fontFamily: titleFont,
          }}>{h.sampleTag}</div>
        )}
      </div>

      {/* legend */}
      {view.length > 0 && (
        <div style={{ display: "flex", justifyContent: "center", gap: 18, margin: "2px 0 14px", fontSize: 14, color: "var(--ink-2)", opacity: sample ? 0.75 : 1 }}>
          {view.map((c) => (
            <span key={c.id} style={{ display: "inline-flex", alignItems: "center", gap: 6, color: c.color, fontWeight: 700 }}>
              <KidAvatar name={c.name} emoji={c.emoji} color={c.color} size={26} />{c.name}
            </span>
          ))}
        </div>
      )}

      {/* one-line conclusion */}
      {insight.summary && (
        <div style={{ textAlign: "center", fontFamily: titleFont, fontSize: 26, fontWeight: 700, margin: "6px 12px 14px", lineHeight: 1.25 }}>
          {insight.summary}
        </div>
      )}
      {sample && <div style={{ textAlign: "center", fontSize: 14, color: "var(--ink-2)", margin: "-6px 16px 16px" }}>{h.sampleNote}</div>}

      {insight.suggestion && (
        <div style={card}><p style={{ margin: 0, fontSize: 15.5, lineHeight: 1.65, color: "var(--ink)" }}>{insight.suggestion}</p></div>
      )}

      {/* weekly reminder opt-in (only after the first record, native app only) */}
      {askVisible && (
        <div style={{ ...card, background: "var(--lav-soft)", border: "1px solid rgba(140,134,230,0.3)" }}>
          <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 4 }}>{t.notif.askTitle}</div>
          <div style={{ fontSize: 14, color: "var(--ink-2)", lineHeight: 1.6 }}>{t.notif.askBody}</div>
          {askMsg && <div style={{ fontSize: 13, color: "#a53a5f", marginTop: 8 }}>{askMsg}</div>}
          <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
            <button onClick={enableReminder} style={{ flex: 1, padding: "11px 14px", borderRadius: 999, border: "none", background: "var(--lav)", color: "#fff", fontWeight: 700, fontSize: 14, cursor: "pointer", fontFamily: "inherit" }}>{t.notif.yes}</button>
            <button onClick={laterReminder} style={{ padding: "11px 16px", borderRadius: 999, border: "1px solid var(--line)", background: "#fff", color: "var(--ink-2)", fontWeight: 600, fontSize: 14, cursor: "pointer", fontFamily: "inherit" }}>{t.notif.later}</button>
          </div>
        </div>
      )}

      {/* same-age memory: the core idea of the app */}
      {sameAge && (
        <div style={{ ...card, background: "var(--gold-soft)", border: "1px solid rgba(217,154,28,0.3)" }}>
          <div style={{ fontFamily: titleFont, fontSize: 24, fontWeight: 700, color: "#8a5f0c", marginBottom: 4 }}>
            {h.sameAgeTitle(subject(sameAge.older.name), sameAge.younger.age)}
          </div>
          <div style={{ fontSize: 14, color: "var(--ink-2)", lineHeight: 1.6, marginBottom: 10 }}>
            {h.sameAgeSub(sameAge.older.name, sameAge.younger.name)}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
            {sameAge.items.map((d) => (
              <span key={d} style={{ padding: "6px 12px", borderRadius: 999, background: "rgba(255,255,255,0.7)", border: "1px solid rgba(217,154,28,0.35)", fontSize: 14, color: "#7a5410" }}>{d}</span>
            ))}
          </div>
          <button onClick={() => navigate("/photo-log")} style={{ padding: "11px 18px", borderRadius: 999, border: "none", background: "#e7b04a", color: "#fff", fontWeight: 700, fontSize: 14, cursor: "pointer", fontFamily: "inherit" }}>
            {h.doItToo(sameAge.younger.name)}
          </button>
        </div>
      )}

      {/* children */}
      {children.map((c) => (
        <div key={c.id} onClick={() => navigate(`/child/${c.id}`)} style={{ ...card, display: "flex", alignItems: "center", gap: 14, cursor: "pointer", padding: "14px 18px" }}>
          <KidAvatar name={c.name} emoji={c.emoji} color={c.color} size={52} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 17 }}>{c.name}</div>
            <div style={{ fontSize: 14, color: "var(--ink-2)", marginTop: 2 }}>
              {c.logCount > 0 ? h.childMeta(c.age, c.logCount) : h.childMetaNone(c.age)}
            </div>
          </div>
          {insight.lowId === c.id && (
            <span style={{ padding: "5px 11px", borderRadius: 999, background: "var(--rose-soft)", border: "1px solid rgba(232,100,143,0.3)", color: "#c24a73", fontSize: 13, fontWeight: 700, whiteSpace: "nowrap" }}>{h.needsMore}</span>
          )}
          <CaretRight size={18} color="#9a93ad" />
        </div>
      ))}

      <div style={{ display: "flex", justifyContent: "space-between", margin: "6px 4px 0", fontSize: 14 }}>
        <button onClick={() => navigate("/kids")} style={{ background: "none", border: "none", color: "var(--ink-2)", cursor: "pointer", fontFamily: "inherit", fontSize: 14, padding: 4 }}>{h.addChild}</button>
      </div>

      {/* detailed comparison, always visible — no tap needed */}
      {view.length > 0 && (() => {
        const children = view;   // shadow: demo family while sample
        return (
          <div style={{ ...card, marginTop: 14, padding: "18px 16px", position: "relative", opacity: sample ? 0.8 : 1 }}>
            {sample && <SampleBadge label={h.sampleData} />}
            <div style={{ fontFamily: titleFont, fontSize: 22, fontWeight: 700, marginBottom: 12 }}>{h.cmpTitle}</div>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14.5 }}>
              <thead>
                <tr>
                  <th style={{ textAlign: "left", padding: "6px 4px", color: "var(--ink-2)", fontWeight: 600, borderBottom: "1px solid var(--line)" }} />
                  {children.map((c) => (
                    <th key={c.id} style={{ padding: "6px 4px", borderBottom: "1px solid var(--line)" }}>
                      <span style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", gap: 3, fontWeight: 700, color: c.color }}>
                        <KidAvatar name={c.name} emoji={c.emoji} color={c.color} size={34} />
                        {c.name}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {CATS.map((k) => {
                  const vals = children.map((c) => (k === "money" ? c.totalSpent : c.counts[k]));
                  const max = Math.max(...vals);
                  return (
                    <tr key={k}>
                      <td style={{ padding: "8px 4px", color: "var(--ink-2)", borderBottom: "1px solid var(--line)", whiteSpace: "nowrap" }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          <CuteIcon name={`cat-${k.toLowerCase()}`} size={22} />{t.categories[k]}
                        </span>
                      </td>
                      {children.map((c, i) => {
                        const v = vals[i];
                        const lead = max > 0 && v === max;
                        return (
                          <td key={c.id} style={{
                            padding: "8px 4px", textAlign: "center", borderBottom: "1px solid var(--line)",
                            fontWeight: lead ? 700 : 400, color: lead ? "#c24a73" : "var(--ink)",
                            background: lead ? "var(--rose-soft)" : "transparent",
                          }}>
                            {k === "money" ? (v > 0 ? v.toLocaleString() : "–") : (v > 0 ? t.dashboard.times(v) : "–")}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
                <tr>
                  <td style={{ padding: "9px 4px", fontWeight: 700, color: "var(--ink)" }}>{t.dashboard.cmpTotal}</td>
                  {children.map((c) => (
                    <td key={c.id} style={{ padding: "9px 4px", textAlign: "center", fontWeight: 700, color: "var(--ink)" }}>
                      {t.dashboard.times(c.logCount)}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        );
      })()}

      {/* life graph — same block the old dashboard had */}
      {view.length > 0 && (
        <div style={{ ...card, marginTop: 14, padding: "18px 16px", position: "relative", opacity: sample ? 0.8 : 1 }}>
          {sample && <SampleBadge label={h.sampleData} />}
          <LifeLineGraph sample={sample ? getDemoLife(lang) : null} data={sample ? null : children} />
        </div>
      )}

      {/* the previous detailed comparison (나이별 비교), all visible at once */}
      {view.length > 0 && (
        <div style={{ ...card, marginTop: 14, padding: "18px 16px", position: "relative", opacity: sample ? 0.8 : 1 }}>
          {sample && <SampleBadge label={h.sampleData} />}
          <AgeCompareTable children={view} />
        </div>
      )}

      {/* quick log entry */}
      <div style={{ position: "fixed", left: 0, right: 0, bottom: 84, zIndex: 40, padding: "0 20px", pointerEvents: "none" }}>
        <button onClick={() => navigate("/photo-log")} style={{
          pointerEvents: "auto", display: "flex", alignItems: "center", gap: 10, width: "100%", maxWidth: 480, margin: "0 auto",
          padding: "15px 18px", borderRadius: 999, border: "1.5px dashed #d7c8bb", background: "rgba(255,250,244,0.96)",
          color: "var(--ink)", fontSize: 16.5, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", textAlign: "left",
          boxShadow: "0 8px 24px rgba(120,90,70,0.1)",
        }}>
          <PencilSimple size={21} weight="bold" /> {h.askBar}
        </button>
      </div>
    </div>
  );
}


// 희미한 "예시 데이터" 표시 — 예시 가족이 그려진 카드마다 오른쪽 위에 붙는다.
function SampleBadge({ label }) {
  return (
    <div style={{
      position: "absolute", top: 12, right: 14, zIndex: 2,
      background: "rgba(255,255,255,0.92)", border: "1px dashed rgba(217,86,127,0.45)",
      borderRadius: 999, padding: "4px 12px", fontSize: 12.5, fontWeight: 700,
      color: "#c24a73", letterSpacing: 0.3,
    }}>{label}</div>
  );
}
