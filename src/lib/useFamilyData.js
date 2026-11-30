import { useState, useEffect, useMemo } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";
import { getDataUid } from "./family";

export const CATS = ["time", "money", "gifts", "school", "oneOnOne", "emotional", "experiences", "health"];
const LEGACY = { gift: "gifts", experience: "experiences", milestone: "experiences", note: "experiences" };
// With only a handful of logs, don't blow tiny differences up into a "gap".
const COUNT_FLOOR = 3;

export const ageOf = (c) =>
  c.birthYear ? Math.max(0, new Date().getFullYear() - Number(c.birthYear)) : Number(c.age) || 0;

/** Live children + their logs, with per-axis scores (0..100) for the radar. */
export default function useFamilyData() {
  const [rawChildren, setRawChildren] = useState([]);
  const [childLogs, setChildLogs] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const uid = getDataUid();
    if (!uid) { setLoading(false); return; }
    return onSnapshot(collection(db, "users", uid, "children"), (snap) => {
      const kids = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      kids.sort((a, b) => (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0));
      setRawChildren(kids);
      setLoading(false);
    });
  }, []);

  const idsKey = rawChildren.map((c) => c.id).sort().join(",");
  useEffect(() => {
    const uid = getDataUid();
    if (!uid || !idsKey) return;
    const unsubs = idsKey.split(",").filter(Boolean).map((cid) =>
      onSnapshot(collection(db, "users", uid, "children", cid, "logs"), (snap) => {
        setChildLogs((prev) => ({ ...prev, [cid]: snap.docs.map((d) => ({ id: d.id, ...d.data() })) }));
      }),
    );
    return () => unsubs.forEach((u) => u());
  }, [idsKey]);

  const children = useMemo(() => {
    if (!rawChildren.length) return [];
    const metrics = rawChildren.map((c) => {
      const logs = childLogs[c.id] || [];
      const counts = Object.fromEntries(CATS.map((k) => [k, 0]));
      let totalSpent = 0;
      logs.forEach((l) => {
        const cat = l.category || LEGACY[l.type] || l.type;
        if (counts[cat] !== undefined) counts[cat] += Number(l.times) || 1;
        totalSpent += Number(l.amount) || 0;
      });
      return { ...c, age: ageOf(c), logs, counts, totalSpent, logCount: logs.length };
    });
    const maxCount = {};
    CATS.forEach((k) => { maxCount[k] = Math.max(...metrics.map((m) => m.counts[k]), COUNT_FLOOR); });
    const maxSpent = Math.max(...metrics.map((m) => m.totalSpent), 1);
    return metrics.map((c) => ({
      ...c,
      scores: Object.fromEntries(CATS.map((k) => [
        k,
        k === "money"
          ? Math.round((c.totalSpent / maxSpent) * 100)
          : Math.round((c.counts[k] / maxCount[k]) * 100),
      ])),
    }));
  }, [rawChildren, childLogs]);

  const totalLogs = children.reduce((s, c) => s + c.logCount, 0);

  const fairness = useMemo(() => {
    if (children.length < 2 || totalLogs === 0) return 100;
    const avgs = children.map((c) => Object.values(c.scores).reduce((a, b) => a + b, 0) / CATS.length);
    const maxAvg = Math.max(...avgs);
    if (maxAvg === 0) return 100;
    return Math.round((Math.min(...avgs) / maxAvg) * 100);
  }, [children, totalLogs]);

  return { loading, children, totalLogs, fairness };
}
