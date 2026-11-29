// Co-parenting (공동육아) UI.
//
//   <FamilyCard />    settings card: invite a partner, or leave a family you joined
//   <JoinCodeBox />   just the 6-digit code input (used on onboarding too)
//
// All of the logic lives in src/lib/family.js and api/family.js — this file
// only renders state and calls those. Every error from the server comes back
// as a key into t.family.errors, so nothing here has to know error strings.
import { useState, useEffect, useCallback } from "react";
import {
  fetchFamily, createInvite, joinFamily, leaveFamily, removeMember,
  normalizeCode, isCompleteCode, formatCode, hoursUntil, FamilyError,
} from "../lib/family";
import { useLanguage } from "../hooks/useLanguage";
import { UsersThree, Copy, Check, ShareNetwork, ArrowClockwise, UserMinus, SignOut } from "@phosphor-icons/react";

const card = {
  background: "rgba(255,255,255,0.72)", backdropFilter: "blur(24px)",
  border: "1px solid rgba(255,255,255,0.95)", borderRadius: 24, padding: 22, marginBottom: 16,
  boxShadow: "0 8px 32px rgba(139,92,246,0.1), inset 0 1px 0 rgba(255,255,255,1)",
  position: "relative", zIndex: 1,
};
const cardTitle = {
  display: "flex", alignItems: "center", gap: 9, fontSize: 20, fontWeight: 700,
  color: "#1e0f3c", marginBottom: 10,
};
const cardSub = { fontSize: 15, color: "#5b4899", marginBottom: 16, lineHeight: 1.65 };

const primaryBtn = {
  width: "100%", padding: "14px 18px", borderRadius: 16, border: "none", cursor: "pointer",
  background: "linear-gradient(135deg, #8B5CF6 0%, #7C3AED 100%)", color: "#fff",
  fontSize: 16, fontWeight: 700, display: "flex", alignItems: "center",
  justifyContent: "center", gap: 8,
};
const ghostBtn = {
  flex: 1, padding: "11px 12px", borderRadius: 13, cursor: "pointer",
  border: "1px solid rgba(124,58,237,0.25)", background: "rgba(255,255,255,0.8)",
  color: "#6d28d9", fontSize: 14.5, fontWeight: 650,
  display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
};
const linkBtn = {
  background: "none", border: "none", cursor: "pointer", color: "#6d28d9",
  fontSize: 14.5, fontWeight: 600, textDecoration: "underline", padding: 0,
};
const errorText = { fontSize: 14, color: "#b91c1c", marginTop: 10, lineHeight: 1.55 };

const disabled = { opacity: 0.6, cursor: "default" };

// Any thrown value → a key in t.family.errors.
const errKey = e => (e instanceof FamilyError && e.code ? e.code : "generic");

async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall through to the textarea trick */ }
  try {
    const el = document.createElement("textarea");
    el.value = text;
    el.setAttribute("readonly", "");
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// 6-digit code input
// ---------------------------------------------------------------------------

// `onJoined` is optional — without it a successful join reloads the app, which
// is the simplest correct way to re-resolve which family's data to show.
export function JoinCodeBox({ onJoined, compact = false }) {
  const { t } = useLanguage();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const submit = async () => {
    if (!isCompleteCode(code) || busy) return;
    if (!window.confirm(t.family.joinConfirm)) return;
    setBusy(true);
    setError(null);
    try {
      const res = await joinFamily(code);
      if (onJoined) onJoined(res);
      else window.location.reload();
    } catch (e) {
      setError(errKey(e));
      setBusy(false);
    }
  };

  return (
    <div>
      {!compact && (
        <>
          <div style={{ fontSize: 16, fontWeight: 700, color: "#1e0f3c", marginBottom: 6 }}>
            {t.family.joinTitle}
          </div>
          <div style={{ ...cardSub, marginBottom: 12 }}>{t.family.joinSub}</div>
        </>
      )}
      <div style={{ display: "flex", gap: 8 }}>
        <input
          value={code}
          onChange={e => { setCode(normalizeCode(e.target.value)); setError(null); }}
          onKeyDown={e => { if (e.key === "Enter") submit(); }}
          placeholder={t.family.codePlaceholder}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          disabled={busy}
          style={{
            flex: 1, minWidth: 0, padding: "13px 16px", borderRadius: 14,
            border: "1px solid rgba(124,58,237,0.25)", background: "rgba(255,255,255,0.9)",
            fontSize: 20, fontWeight: 700, letterSpacing: 4, color: "#1e0f3c",
            textAlign: "center", outline: "none",
          }}
        />
        <button
          onClick={submit}
          disabled={busy || !isCompleteCode(code)}
          style={{
            ...primaryBtn, width: "auto", padding: "13px 20px", fontSize: 15.5,
            ...(busy || !isCompleteCode(code) ? disabled : null),
          }}
        >
          {busy ? t.family.joining : t.family.join}
        </button>
      </div>
      {error && <div style={errorText}>{t.family.errors[error] || t.family.errors.generic}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Owner view
// ---------------------------------------------------------------------------

function InviteCode({ invite, onRegenerate, regenerating }) {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);
  const hours = hoursUntil(invite.expiresAt);

  // Reset the "Copied" flash whenever a new code is issued.
  useEffect(() => { setCopied(false); }, [invite.code]);

  const onCopy = async () => {
    if (await copyText(invite.code)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const onShare = async () => {
    const text = t.family.shareText(invite.code);
    try {
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
    } catch {
      // User dismissed the share sheet, or the platform refused it.
      return;
    }
    await copyText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div>
      <div style={{
        background: "rgba(124,58,237,0.07)", border: "1px dashed rgba(124,58,237,0.35)",
        borderRadius: 18, padding: "16px 18px", textAlign: "center",
      }}>
        <div style={{ fontSize: 13, fontWeight: 650, color: "#6d28d9", letterSpacing: 0.4 }}>
          {t.family.codeLabel}
        </div>
        <div style={{
          fontSize: 34, fontWeight: 800, color: "#1e0f3c", letterSpacing: 6,
          margin: "6px 0 4px", fontVariantNumeric: "tabular-nums",
        }}>
          {formatCode(invite.code)}
        </div>
        <div style={{ fontSize: 13.5, color: "#5b4899" }}>{t.family.expiresIn(hours)}</div>
      </div>

      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <button onClick={onCopy} style={ghostBtn}>
          {copied
            ? <><Check size={17} weight="bold" /> {t.family.copied}</>
            : <><Copy size={17} weight="bold" /> {t.family.copy}</>}
        </button>
        <button onClick={onShare} style={ghostBtn}>
          <ShareNetwork size={17} weight="bold" /> {t.family.share}
        </button>
        <button
          onClick={onRegenerate}
          disabled={regenerating}
          style={{ ...ghostBtn, ...(regenerating ? disabled : null) }}
        >
          <ArrowClockwise size={17} weight="bold" /> {t.family.newCode}
        </button>
      </div>
    </div>
  );
}

function OwnerView({ state, reload }) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [showJoin, setShowJoin] = useState(false);

  const members = state.members || [];
  const full = members.length + 1 >= (state.maxMembers || 4);

  const issue = async () => {
    setBusy(true);
    setError(null);
    try {
      await createInvite();
      await reload();
    } catch (e) {
      setError(errKey(e));
    } finally {
      setBusy(false);
    }
  };

  const kick = async (member) => {
    const who = member.name || t.family.partner;
    if (!window.confirm(t.family.removeConfirm(who))) return;
    setBusy(true);
    setError(null);
    try {
      await removeMember(member.uid);
      await reload();
    } catch (e) {
      setError(errKey(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={card}>
      <div style={cardTitle}>
        <UsersThree size={22} weight="duotone" color="#7C3AED" /> {t.family.title}
      </div>
      <div style={cardSub}>{t.family.sub}</div>

      {state.invite
        ? <InviteCode invite={state.invite} onRegenerate={issue} regenerating={busy} />
        : !full && (
          <button onClick={issue} disabled={busy} style={{ ...primaryBtn, ...(busy ? disabled : null) }}>
            <UsersThree size={19} weight="bold" />
            {busy ? t.family.creating : t.family.invite}
          </button>
        )}

      {members.length > 0 && (
        <div style={{ marginTop: 18 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700, color: "#6d28d9", marginBottom: 8 }}>
            {t.family.members}
          </div>
          {members.map(m => (
            <div key={m.uid} style={{
              display: "flex", alignItems: "center", justifyContent: "space-between",
              gap: 10, padding: "10px 0", borderTop: "1px solid rgba(124,58,237,0.12)",
            }}>
              <span style={{ fontSize: 15.5, color: "#1e0f3c", fontWeight: 600, overflowWrap: "anywhere" }}>
                {m.name || t.family.partner}
              </span>
              <button
                onClick={() => kick(m)}
                disabled={busy}
                style={{
                  ...linkBtn, color: "#b91c1c", textDecoration: "none",
                  display: "flex", alignItems: "center", gap: 5, flexShrink: 0,
                  ...(busy ? disabled : null),
                }}
              >
                <UserMinus size={16} weight="bold" /> {t.family.remove}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* An owner with nobody sharing yet can still join their partner's family
          instead — whoever started logging first does not have to be the owner. */}
      {members.length === 0 && (
        <div style={{ marginTop: 18, paddingTop: 16, borderTop: "1px solid rgba(124,58,237,0.12)" }}>
          {showJoin
            ? <JoinCodeBox />
            : <button onClick={() => setShowJoin(true)} style={linkBtn}>{t.family.haveCode}</button>}
        </div>
      )}

      {error && <div style={errorText}>{t.family.errors[error] || t.family.errors.generic}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Member view
// ---------------------------------------------------------------------------

function MemberView({ state }) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const who = state.owner?.name || t.family.partner;

  const leave = async () => {
    if (!window.confirm(t.family.leaveConfirm)) return;
    setBusy(true);
    setError(null);
    try {
      await leaveFamily();
      // Reload so every screen re-resolves which uid owns the data.
      window.location.reload();
    } catch (e) {
      setError(errKey(e));
      setBusy(false);
    }
  };

  return (
    <div style={card}>
      <div style={cardTitle}>
        <UsersThree size={22} weight="duotone" color="#7C3AED" /> {t.family.title}
      </div>
      <div style={cardSub}>{t.family.memberOf(who)}</div>
      <button
        onClick={leave}
        disabled={busy}
        style={{
          ...ghostBtn, width: "100%", flex: "none", padding: "13px 16px",
          color: "#b91c1c", borderColor: "rgba(185,28,28,0.25)", ...(busy ? disabled : null),
        }}
      >
        <SignOut size={17} weight="bold" /> {t.family.leave}
      </button>
      {error && <div style={errorText}>{t.family.errors[error] || t.family.errors.generic}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------

export default function FamilyCard() {
  const { t } = useLanguage();
  const [state, setState] = useState(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetchFamily();
      setState(res);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (failed) {
    return (
      <div style={card}>
        <div style={cardTitle}>
          <UsersThree size={22} weight="duotone" color="#7C3AED" /> {t.family.title}
        </div>
        <div style={cardSub}>{t.family.loadFailed}</div>
        <button onClick={() => { setFailed(false); load(); }} style={{ ...ghostBtn, width: "100%", flex: "none" }}>
          <ArrowClockwise size={17} weight="bold" /> {t.family.retry}
        </button>
      </div>
    );
  }

  if (!state) {
    return (
      <div style={card}>
        <div style={cardTitle}>
          <UsersThree size={22} weight="duotone" color="#7C3AED" /> {t.family.title}
        </div>
        <div style={{ ...cardSub, marginBottom: 0 }}>{t.family.loading}</div>
      </div>
    );
  }

  return state.role === "member"
    ? <MemberView state={state} />
    : <OwnerView state={state} reload={load} />;
}
