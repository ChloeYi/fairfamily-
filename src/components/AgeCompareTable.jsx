// The "나이별 비교" table from the old dashboard (/compare), extracted so the
// home screen can show it inline — no tap needed. Same logic and strings,
// restyled just enough to sit on the watercolor paper background.
//
// `children` is the array from useFamilyData: each child carries its logs.
import { useState, useMemo } from "react";
import { useLanguage } from "../hooks/useLanguage";
import KidAvatar from "./KidAvatar";

const reBirthday = /birthday|생일/i;
const reChristmas = /christmas|크리스마스|성탄/i;
const reClothes = /cloth|옷|dress|jacket|coat|shirt|pants|shoe|신발|패딩|니트|바지|치마|점퍼/i;
const reEducation = /education|학원|교육|tuition|학비|lesson|레슨|academy|과외|수업|문제집/i;
const sumAmt = (logs) => logs.reduce((s, l) => s + (Number(l.amount) || 0), 0);
const sumTimes = (logs) => logs.reduce((s, l) => s + (Number(l.times) || 1), 0);
const LEGACY = { gift: "gifts", experience: "experiences", milestone: "experiences", note: "experiences" };
const catOf = (l) => l.category || LEGACY[l.type] || l.type;

const CMP_COLORS = {
  all: "#D9567F", money: "#EA580C", birthday: "#E8648F", time: "#7F7AE0",
  oneOnOne: "#14B8A6", school: "#F59E0B", christmas: "#DC2626",
  clothes: "#F43F5E", education: "#3B82F6",
};

const COMPARE_METRICS = [
  { key: "all",       money: false, calc: () => 0 },
  { key: "money",     money: true,  calc: (logs) => sumAmt(logs) },
  { key: "birthday",  money: false, calc: (logs) => sumTimes(logs.filter(l => catOf(l) === "gifts" && reBirthday.test(l.desc || ""))) },
  { key: "time",      money: false, calc: (logs) => sumTimes(logs.filter(l => catOf(l) === "time")) },
  { key: "oneOnOne",  money: false, calc: (logs) => sumTimes(logs.filter(l => catOf(l) === "oneOnOne")) },
  { key: "school",    money: false, calc: (logs) => sumTimes(logs.filter(l => catOf(l) === "school")) },
  { key: "christmas", money: false, calc: (logs) => sumTimes(logs.filter(l => catOf(l) === "gifts" && reChristmas.test(l.desc || ""))) },
  { key: "clothes",   money: true,  calc: (logs) => sumAmt(logs.filter(l => reClothes.test(l.desc || ""))) },
  { key: "education", money: true,  calc: (logs) => sumAmt(logs.filter(l => reEducation.test(l.desc || ""))) },
];

const ageBadge = {
  background: "rgba(217,86,127,0.1)", border: "1px solid rgba(217,86,127,0.25)",
  borderRadius: 8, padding: "3px 10px", fontSize: 13, color: "#D9567F", fontWeight: 600,
};

export default function AgeCompareTable({ children }) {
  const { t } = useLanguage();
  const [compareMetric, setCompareMetric] = useState("all");
  const [expandedCells, setExpandedCells] = useState({});
  const toggleCell = (key) => setExpandedCells((p) => ({ ...p, [key]: !p[key] }));

  const ageGridAges = useMemo(() => {
    const ageSet = new Set();
    children.forEach((c) => {
      (c.logs || []).forEach((l) => { if (l.age) ageSet.add(Math.floor(Number(l.age))); });
      if (c.age) ageSet.add(Number(c.age));
    });
    return [...ageSet].sort((a, b) => a - b);
  }, [children]);

  if (children.length === 0 || ageGridAges.length === 0) return null;

  const metric = COMPARE_METRICS.find((m) => m.key === compareMetric) || COMPARE_METRICS[0];
  const showVal = (v) => (metric.money ? t.money(v) : t.dashboard.times(v));

  return (
    <div>
      <div style={{ fontSize: 13.5, fontWeight: 700, letterSpacing: 0.5, color: "var(--ink-2)", margin: "4px 0 12px" }}>
        {t.dashboard.ageGrid}
      </div>

      {/* Metric chips — "all" shows every entry; tap one to compare a single item */}
      <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 8, marginBottom: 10 }}>
        {COMPARE_METRICS.map((m) => {
          const active = compareMetric === m.key;
          const c = CMP_COLORS[m.key] || "#D9567F";
          return (
            <button key={m.key} onClick={() => setCompareMetric(m.key)} style={{
              flex: "0 0 auto", padding: "8px 15px", borderRadius: 13,
              border: `1px solid ${active ? c + "cc" : c + "44"}`,
              background: active
                ? `linear-gradient(135deg, ${c}33, ${c}1f)`
                : `linear-gradient(135deg, ${c}1c, ${c}0c)`,
              color: c,
              fontSize: 14, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap",
              fontFamily: "'DM Sans','Nanum Gothic',sans-serif", transition: "all 0.2s",
              boxShadow: active
                ? `0 4px 16px ${c}40, inset 0 1px 0 rgba(255,255,255,0.6)`
                : `0 2px 8px ${c}1f, inset 0 1px 0 rgba(255,255,255,0.5)`,
              transform: active ? "translateY(-1px)" : "none",
            }}>{t.dashboard.cmp[m.key]}</button>
          );
        })}
      </div>

      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={{ color: "var(--ink-2)", fontSize: 14, textAlign: "left", padding: "4px 8px", fontWeight: 500 }}>
                {t.dashboard.ageCol}
              </th>
              {children.map((c) => (
                <th key={c.id} style={{ color: c.color, fontSize: 14, textAlign: "center", padding: "4px 6px", fontWeight: 600 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <KidAvatar name={c.name} emoji={c.emoji} color={c.color} size={24} /> {c.name}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ageGridAges.map((age) => {
              const vals = children.map((c) =>
                metric.calc((c.logs || []).filter((l) => Math.floor(Number(l.age)) === age)));
              const maxVal = Math.max(...vals, 0);
              return (
                <tr key={age} style={{ borderTop: "1px solid var(--line)" }}>
                  <td style={{ padding: "10px 8px" }}>
                    <span style={ageBadge}>{age}</span>
                  </td>
                  {children.map((c, ci) => {
                    const logs = (c.logs || []).filter((l) => Math.floor(Number(l.age)) === age);
                    const isCurrent = c.age === age;
                    if (compareMetric === "all") {
                      const cellKey = `${c.id}-${age}`;
                      const expanded = expandedCells[cellKey];
                      const shown = expanded ? logs : logs.slice(0, 3);
                      const extra = logs.length - 3;
                      return (
                        <td key={c.id} style={{ textAlign: "center", padding: "6px 4px" }}>
                          {logs.length > 0
                            ? <>
                                {shown.map((l, i) => (
                                  <div key={i} style={{
                                    background: `${c.color}14`, border: `1px solid ${c.color}28`,
                                    borderRadius: 8, padding: "4px 7px",
                                    fontSize: 14, color: "#3d3555", marginBottom: 3,
                                  }}>{l.desc}</div>
                                ))}
                                {extra > 0 && (
                                  <button onClick={() => toggleCell(cellKey)} style={{
                                    marginTop: 2, padding: "3px 10px", borderRadius: 8,
                                    border: `1px solid ${c.color}44`, background: `${c.color}10`,
                                    color: c.color, fontSize: 13, fontWeight: 600, cursor: "pointer",
                                    fontFamily: "'DM Sans','Nanum Gothic',sans-serif",
                                  }}>{expanded ? t.dashboard.collapse : t.dashboard.showMoreN(extra)}</button>
                                )}
                              </>
                            : isCurrent
                              ? <span style={{ fontSize: 16 }}>⚠️</span>
                              : <span style={{ color: "var(--ink-2)", fontSize: 13 }}>—</span>
                          }
                        </td>
                      );
                    }
                    const v = vals[ci];
                    const isMax = v > 0 && v === maxVal;
                    return (
                      <td key={c.id} style={{ textAlign: "center", padding: "8px 4px" }}>
                        {v > 0
                          ? <span style={{ fontSize: 15, fontWeight: isMax ? 700 : 500, color: isMax ? c.color : "var(--ink-2)" }}>{showVal(v)}</span>
                          : <span style={{ color: "var(--ink-2)", fontSize: 13 }}>—</span>}
                      </td>
                    );
                  })}
                </tr>
              );
            })}

            {compareMetric !== "all" && (() => {
              const totals = children.map((c) => metric.calc(c.logs || []));
              const maxT = Math.max(...totals, 0);
              return (
                <tr style={{ borderTop: "2px solid var(--line)" }}>
                  <td style={{ padding: "11px 8px", fontSize: 14, color: "var(--ink-2)", fontWeight: 600 }}>
                    {t.dashboard.cmpTotal}
                  </td>
                  {children.map((c, ci) => {
                    const v = totals[ci];
                    const isMax = v > 0 && v === maxT;
                    return (
                      <td key={c.id} style={{ textAlign: "center", padding: "11px 4px" }}>
                        <span style={{ fontSize: 14, fontWeight: 700, color: isMax ? c.color : "var(--ink-2)" }}>
                          {v > 0 ? showVal(v) : "—"}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              );
            })()}
          </tbody>
        </table>
      </div>
    </div>
  );
}
