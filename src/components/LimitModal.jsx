import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useLanguage } from "../hooks/useLanguage";
import { purchasesAvailable, loadPlans, buy, restore, syncPurchases } from "../lib/purchases";

// Shown when an AI call is refused. Three situations (`reason`):
//   "limit" → today's allowance is used up. On the iOS app, a free user sees the
//             paid plans (annual / lifetime); everyone else sees a plain message.
//   "login" → guests can't use AI; point them to account linking in Settings.
//   "busy"  → the service-wide daily safety cap was hit; try again later.
// Prices come from the App Store (priceString), never hard-coded here.
const COPY = {
  ko: {
    limitTitle: "오늘 AI 사용을 다 썼어요",
    limitBody: (n) => `오늘은 ${n}회까지 쓸 수 있어요. 내일 다시 쓸 수 있어요.`,
    payTitle: "AI를 더 쓰고 싶다면",
    payIntro: "무료는 하루 조언 3회, 기록 정리 10회예요.",
    annual: "연간 구독",
    annualPerk: "AI 조언 하루 5회 · 기록 정리 하루 50회",
    perYear: "/ 년",
    lifetime: "평생 이용",
    lifetimePerk: "한 번만 결제 · 조언 하루 1회 · 기록 정리 하루 50회 (서비스 운영 기간 동안)",
    restore: "구매 복원",
    later: "나중에",
    close: "닫기",
    loading: "불러오는 중…",
    plansFail: "결제 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.",
    buyFail: "결제를 완료하지 못했어요. 다시 시도해 주세요.",
    pending: "결제가 확인되는 중이에요. 잠시 후 다시 시도해 주세요.",
    thanks: "결제됐어요! 이제 다시 해 보세요.",
    restored: "구매를 복원했어요! 이제 다시 해 보세요.",
    restoreNone: "복원할 구매 내역이 없어요.",
    fine: "연간 구독은 해지하지 않으면 매년 자동으로 갱신되고, 결제는 Apple 계정으로 청구돼요. 설정 > Apple 계정 > 구독에서 언제든 해지할 수 있어요.",
    terms: "이용약관",
    privacy: "개인정보처리방침",
    loginTitle: "AI를 쓰려면 로그인이 필요해요",
    loginBody: "Google이나 Apple 계정을 연결하면 바로 쓸 수 있어요. 지금까지의 기록은 그대로 유지돼요.",
    loginBtn: "계정 연결하러 가기",
    busyTitle: "지금 AI 사용이 몰려 있어요",
    busyBody: "잠시 후에 다시 시도해 주세요.",
  },
  en: {
    limitTitle: "You've used today's AI",
    limitBody: (n) => `Your plan includes ${n} per day. It resets tomorrow.`,
    payTitle: "Want more AI?",
    payIntro: "Free includes 3 advice and 10 log scans per day.",
    annual: "Annual",
    annualPerk: "5 AI advice + 50 log scans per day",
    perYear: "/ year",
    lifetime: "Lifetime",
    lifetimePerk: "Pay once · 1 AI advice + 50 log scans per day (for as long as the service runs)",
    restore: "Restore purchases",
    later: "Not now",
    close: "Close",
    loading: "Loading…",
    plansFail: "Couldn't load purchase options. Please try again in a moment.",
    buyFail: "The purchase didn't go through. Please try again.",
    pending: "Your purchase is being confirmed. Please try again shortly.",
    thanks: "Thank you! You can try again now.",
    restored: "Purchases restored! You can try again now.",
    restoreNone: "No purchases to restore.",
    fine: "The annual subscription renews automatically every year unless cancelled, and is charged to your Apple account. Cancel anytime in Settings > Apple Account > Subscriptions.",
    terms: "Terms of Use",
    privacy: "Privacy Policy",
    loginTitle: "Sign in to use AI",
    loginBody: "Link a Google or Apple account and you're set. Your records stay as they are.",
    loginBtn: "Link an account",
    busyTitle: "AI is busy right now",
    busyBody: "Please try again in a little while.",
  },
};

const sheet = {
  position: "fixed", inset: 0, zIndex: 1000, background: "rgba(30,15,60,0.45)",
  display: "flex", alignItems: "flex-end", justifyContent: "center",
};
const panel = {
  width: "100%", maxWidth: 480, background: "#fff", borderRadius: "24px 24px 0 0",
  padding: "26px 22px 30px", fontFamily: "'DM Sans', sans-serif", color: "#1e0f3c",
  boxShadow: "0 -10px 40px rgba(124,58,237,0.2)", maxHeight: "92vh", overflowY: "auto",
};
const note = { background: "#fff1f7", borderRadius: 14, padding: "12px 14px", marginBottom: 16 };
const primaryBtn = {
  width: "100%", padding: 13, borderRadius: 14, border: "none", cursor: "pointer",
  background: "#7C3AED", color: "#fff", fontSize: 15, fontWeight: 700, fontFamily: "'DM Sans', sans-serif",
};
const softBtn = {
  width: "100%", padding: 12, borderRadius: 14, border: "none", cursor: "pointer",
  background: "rgba(124,58,237,0.1)", color: "#7C3AED", fontSize: 15, fontWeight: 700, fontFamily: "'DM Sans', sans-serif",
};
const linkBtn = {
  background: "none", border: "none", cursor: "pointer", color: "#6b5a9e",
  fontSize: 13, textDecoration: "underline", fontFamily: "'DM Sans', sans-serif", padding: 6,
};

export default function LimitModal({ open, onClose, limit, reason = "limit", plan = "free" }) {
  const { lang } = useLanguage();
  const navigate = useNavigate();
  const c = COPY[lang === "ko" ? "ko" : "en"];

  // Paid plans are offered only to free users on the iOS app.
  const showPlans = open && reason === "limit" && plan === "free" && purchasesAvailable();
  const [plans, setPlans] = useState(null);
  const [state, setState] = useState("idle"); // idle | loading | busy | done
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!showPlans) return;
    let alive = true;
    setState("loading"); setMsg(""); setPlans(null);
    // A renewed or restored purchase may not have reached the server yet: sync first.
    syncPurchases()
      .then((paid) => {
        if (paid) { if (alive) { setState("done"); setMsg(c.restored); } return null; }
        return loadPlans().then((p) => { if (!alive) return; setPlans(p); setState("idle"); if (!p) setMsg(c.plansFail); });
      })
      .catch(() => { if (alive) { setState("idle"); setMsg(c.plansFail); } });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showPlans]);

  if (!open) return null;

  const onBuy = async (pkg) => {
    setState("busy"); setMsg("");
    try {
      const r = await buy(pkg);
      if (r === "ok") { setState("done"); setMsg(c.thanks); return; }
      if (r === "pending") { setState("done"); setMsg(c.pending); return; }
      setState("idle");
    } catch { setState("idle"); setMsg(c.buyFail); }
  };
  const onRestore = async () => {
    setState("busy"); setMsg("");
    try {
      const ok = await restore();
      setState(ok ? "done" : "idle"); setMsg(ok ? c.restored : c.restoreNone);
    } catch { setState("idle"); setMsg(c.buyFail); }
  };

  const planCard = (pkg, title, perk, suffix) => pkg && (
    <button key={title} disabled={state === "busy"} onClick={() => onBuy(pkg)} style={{
      width: "100%", textAlign: "left", padding: "14px 16px", borderRadius: 16, marginBottom: 10, cursor: "pointer",
      border: "2px solid rgba(124,58,237,0.25)", background: "#faf7ff", fontFamily: "'DM Sans', sans-serif", color: "#1e0f3c",
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <span style={{ fontWeight: 700, fontSize: 16 }}>{title}</span>
        <span style={{ fontWeight: 800, fontSize: 17, color: "#7C3AED" }}>
          {pkg.product?.priceString}{suffix ? ` ${suffix}` : ""}
        </span>
      </div>
      <div style={{ fontSize: 13, color: "#6b5a9e", marginTop: 4 }}>{perk}</div>
    </button>
  );

  let body;
  if (reason === "login") {
    body = (<>
      <div style={note}>
        <div style={{ fontWeight: 700, color: "#db2777", marginBottom: 4 }}>{c.loginTitle}</div>
        <div style={{ fontSize: 14, color: "#6b5a9e" }}>{c.loginBody}</div>
      </div>
      <button onClick={() => { onClose(); navigate("/settings"); }} style={{ ...primaryBtn, marginBottom: 10 }}>{c.loginBtn}</button>
      <button onClick={onClose} style={softBtn}>{c.close}</button>
    </>);
  } else if (reason === "busy") {
    body = (<>
      <div style={note}>
        <div style={{ fontWeight: 700, color: "#db2777", marginBottom: 4 }}>{c.busyTitle}</div>
        <div style={{ fontSize: 14, color: "#6b5a9e" }}>{c.busyBody}</div>
      </div>
      <button onClick={onClose} style={softBtn}>{c.close}</button>
    </>);
  } else if (showPlans) {
    body = (<>
      <div style={note}>
        <div style={{ fontWeight: 700, color: "#db2777", marginBottom: 4 }}>{c.payTitle}</div>
        <div style={{ fontSize: 14, color: "#6b5a9e" }}>{c.payIntro}</div>
      </div>
      {state === "loading" && <div style={{ textAlign: "center", color: "#6b5a9e", padding: 14 }}>{c.loading}</div>}
      {plans && state !== "done" && (<>
        {planCard(plans.annual, c.annual, c.annualPerk, c.perYear)}
        {planCard(plans.lifetime, c.lifetime, c.lifetimePerk)}
      </>)}
      {msg && <div style={{ textAlign: "center", fontSize: 14, color: state === "done" ? "#16a34a" : "#db2777", margin: "8px 0 12px" }}>{msg}</div>}
      {state !== "done" && (
        <div style={{ textAlign: "center", marginBottom: 6 }}>
          <button disabled={state === "busy"} onClick={onRestore} style={linkBtn}>{c.restore}</button>
        </div>
      )}
      <button onClick={onClose} style={softBtn}>{state === "done" ? c.close : c.later}</button>
      <p style={{ fontSize: 11, color: "#8b7db3", lineHeight: 1.6, margin: "14px 0 4px" }}>{c.fine}</p>
      <p style={{ fontSize: 12, textAlign: "center", margin: 0 }}>
        <a href="https://fairfamily.site/terms.html" target="_blank" rel="noopener noreferrer" style={{ color: "#6b5a9e" }}>{c.terms}</a>
        <span style={{ color: "#6b5a9e", margin: "0 8px" }}>·</span>
        <a href="https://fairfamily.site/privacy.html" target="_blank" rel="noopener noreferrer" style={{ color: "#6b5a9e" }}>{c.privacy}</a>
      </p>
    </>);
  } else {
    body = (<>
      <div style={note}>
        <div style={{ fontWeight: 700, color: "#db2777", marginBottom: 4 }}>{c.limitTitle}</div>
        <div style={{ fontSize: 14, color: "#6b5a9e" }}>{c.limitBody(limit || 3)}</div>
      </div>
      <button onClick={onClose} style={softBtn}>{c.close}</button>
    </>);
  }

  return (
    <div onClick={onClose} style={sheet}>
      <div onClick={(e) => e.stopPropagation()} style={panel}>{body}</div>
    </div>
  );
}
