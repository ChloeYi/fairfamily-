// Client for Claude that goes through our own server (/api/claude).
// The Anthropic API key is NOT in the app — it lives only in Vercel env vars.
//
// REACT_APP_API_BASE: the deployed site URL, e.g. https://fairfamily.site
//   - Required for the Android/iOS app (its origin is https://localhost).
//   - Falls back to the production domain if the env var is missing at build
//     time, so a bad build can never ship with a broken API address again.
import { auth } from "../firebase";

const FALLBACK_API_BASE = "https://fairfamily.site";
const API_BASE = (process.env.REACT_APP_API_BASE || FALLBACK_API_BASE).replace(/\/$/, "");

// Abort requests that hang (bad network, stuck proxy) so the UI never waits
// forever. Generous because real AI responses can take tens of seconds.
const REQUEST_TIMEOUT_MS = 60000;

// Thrown when the server refuses an AI call for a plan reason:
//   reason "limit" → today's allowance is used up (plan = "free" | "annual" | "lifetime")
//   reason "login" → guests can't use AI; they need a real account
//   reason "busy"  → the service-wide daily safety cap was hit
export class DailyLimitError extends Error {
  constructor(feature, limit, reason = "limit", plan = "free") {
    super("daily-limit");
    this.name = "DailyLimitError";
    this.feature = feature;
    this.limit = limit;
    this.reason = reason;
    this.plan = plan;
  }
}

// feature: "advice" (AI advice) or "scan" (photo/text logging). Daily limits depend on the plan; see api/claude.js.
async function create({ messages, max_tokens, feature = "advice" }) {
  const user = auth.currentUser;
  if (!user) throw new Error("not-signed-in");
  const idToken = await user.getIdToken();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${API_BASE}/api/claude`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ messages, max_tokens, feature }),
      signal: controller.signal,
    });
    if (res.status === 429 || res.status === 403) {
      const j = await res.json().catch(() => ({}));
      if (j.error === "daily_limit") throw new DailyLimitError(j.feature || feature, j.limit, "limit", j.plan || "free");
      if (j.error === "login_required") throw new DailyLimitError(feature, 0, "login");
      if (j.error === "service_busy") throw new DailyLimitError(feature, 0, "busy");
    }
    if (!res.ok) throw new Error(`claude-proxy-${res.status}`);
    return await res.json(); // { content: [{ type: "text", text }] } — same shape as the SDK
  } catch (e) {
    if (e && e.name === "AbortError") throw new Error("network-timeout");
    throw e;
  } finally {
    clearTimeout(timeoutId);
  }
}

// The reply is a list of blocks and a text block is not always first — some
// models put another block (e.g. thinking) ahead of it. Always pick the text
// blocks out by type rather than reaching for content[0].
export function textOf(msg) {
  return ((msg && msg.content) || [])
    .filter(b => b && b.type === "text")
    .map(b => b.text)
    .join("");
}

// Minimal stand-in for the SDK's messages.stream(): delivers the full text in one
// "text" event once the response arrives (no token-by-token streaming).
function stream(params) {
  const handlers = [];
  const done = create(params).then(msg => {
    const text = textOf(msg);
    handlers.forEach(h => h(text));
    return msg;
  });
  return {
    on(event, cb) { if (event === "text") handlers.push(cb); return this; },
    finalMessage: () => done,
  };
}

export const claude = { messages: { create, stream } };
