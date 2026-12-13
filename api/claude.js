// Vercel serverless function: the ONLY place the Anthropic API key lives.
// The app sends { messages, max_tokens } plus the user's Firebase ID token;
// this function verifies the token, then calls Claude with the server-side key.
//
// Vercel → Project → Settings → Environment Variables:
//   ANTHROPIC_API_KEY              your Claude API key (NO "REACT_APP_" prefix)
//   REACT_APP_FIREBASE_PROJECT_ID  already set for the web build; reused here

const Anthropic = require("@anthropic-ai/sdk").default;

// Model per feature, fixed server-side so clients can't pick pricier models.
// scan = "write it all at once" parsing + photo scan (simple extraction) → the cheapest model.
// advice = parenting advice → a stronger model.
const MODELS = { scan: "claude-haiku-5-5", advice: "claude-sonnet-5-5" };
const MAX_TOKENS_CAP = 1500;
const MAX_MESSAGES = 20;

// Free-tier daily limits per user (Korea time). The app sends `feature` with
// each call; anything unknown counts as "advice" (the expensive one).
// Daily limits per plan. "free" is checked first; only when a user is past the
// free limit do we look up whether they hold a paid plan (Firestore iap/{uid}).
//   free     advice 3  / scan 10
//   annual   advice 5  / scan 50
//   lifetime advice 1  / scan 50   (lifetime keeps advice light on purpose: AI costs recur)
const PLAN_LIMITS = {
  free: { advice: 3, scan: 10 },
  annual: { advice: 5, scan: 50 },
  lifetime: { advice: 1, scan: 50 },
};
// Emergency brake for the whole service per day (all users together), so a bug
// or abuse can never run up an unbounded bill. Override with env vars.
const GLOBAL_DAILY_CAP = {
  advice: Number(process.env.GLOBAL_ADVICE_CAP) || 400, // ~ $5/day at ~$0.012 per call
  scan: Number(process.env.GLOBAL_SCAN_CAP) || 5000,
};

// Usage counters live in Firestore at aiUsage/{uid}_{YYYY-MM-DD}_{feature},
// written with a service account so users can't reset them.
// Vercel env var: FIREBASE_SERVICE_ACCOUNT = the whole service-account JSON
// (Firebase console → Project settings → Service accounts → Generate new private key).
// If it's not set, a per-server-instance counter is used instead: less exact
// (it resets when Vercel starts a new instance) but limits are never fully off.
let saToken = { value: null, exp: 0 };
const memoryUsage = new Map(); // fallback counter: key → count

function serviceAccount() {
  try {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (!raw) return null;
    const sa = JSON.parse(raw);
    return sa.client_email && sa.private_key ? sa : null;
  } catch {
    return null;
  }
}

async function googleAccessToken(sa) {
  const now = Math.floor(Date.now() / 1000);
  if (saToken.value && saToken.exp - 60 > now) return saToken.value;
  const { SignJWT, importPKCS8 } = await import("jose");
  const key = await importPKCS8(sa.private_key.replace(/\\n/g, "\n"), "RS256");
  const assertion = await new SignJWT({ scope: "https://www.googleapis.com/auth/datastore" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(sa.client_email)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key);
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!r.ok) throw new Error(`token ${r.status}`);
  const j = await r.json();
  saToken = { value: j.access_token, exp: now + (j.expires_in || 3600) };
  return saToken.value;
}

function koreaDate() {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

// Atomically adds 1 to today's counter and returns the new count,
// or null if counting isn't configured / failed (fail open).
async function bumpUsage(projectId, uid, feature) {
  const sa = serviceAccount();
  if (!sa) {
    console.warn("FIREBASE_SERVICE_ACCOUNT not set — using in-memory AI limits");
    const key = `${uid}_${koreaDate()}_${feature}`;
    const n = (memoryUsage.get(key) || 0) + 1;
    memoryUsage.set(key, n);
    if (memoryUsage.size > 5000) memoryUsage.clear(); // keep memory bounded
    return n;
  }
  try {
    const token = await googleAccessToken(sa);
    const db = `projects/${projectId}/databases/(default)`;
    const doc = `${db}/documents/aiUsage/${uid}_${koreaDate()}_${feature}`;
    const r = await fetch(`https://firestore.googleapis.com/v1/${db}/documents:commit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        writes: [{
          update: { name: doc, fields: { uid: { stringValue: uid }, feature: { stringValue: feature }, date: { stringValue: koreaDate() } } },
          updateMask: { fieldPaths: ["uid", "feature", "date"] },
          updateTransforms: [{ fieldPath: "count", increment: { integerValue: "1" } }],
        }],
      }),
    });
    if (!r.ok) throw new Error(`firestore ${r.status} ${await r.text()}`);
    const j = await r.json();
    const v = j.writeResults?.[0]?.transformResults?.[0]?.integerValue;
    return v != null ? Number(v) : null;
  } catch (e) {
    console.error("usage counter failed", e.message);
    return null;
  }
}

// Paid-plan lookup. api/iap.js verifies Apple's signed transaction and stores the
// plan in Firestore at iap/{uid}; here we only read it (service account, so users
// can't write it themselves). Annual plans count only until their expiry time.
const planCache = new Map(); // uid -> { plan, at }
async function paidPlan(uid, projectId) {
  const sa = serviceAccount();
  if (!sa) return null;
  const hit = planCache.get(uid);
  if (hit && hit.plan && Date.now() - hit.at < 5 * 60 * 1000) return hit.plan; // cache only positives
  try {
    const token = await googleAccessToken(sa);
    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/iap/${encodeURIComponent(uid)}`;
    const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`firestore ${r.status}`);
    const f = (await r.json()).fields || {};
    const kind = f.plan?.stringValue;
    let plan = null;
    if (kind === "lifetime") plan = "lifetime";
    else if (kind === "annual" && Number(f.expiresMs?.integerValue || 0) > Date.now()) plan = "annual";
    if (plan) { planCache.set(uid, { plan, at: Date.now() }); if (planCache.size > 5000) planCache.clear(); }
    return plan;
  } catch (e) {
    console.error("plan lookup failed", e.message);
    return null; // on error treat as free
  }
}

// Firebase ID tokens are RS256 JWTs signed by Google's securetoken service.
const FIREBASE_JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

let client;
let jwks;

function setCors(res) {
  // Auth is by Bearer token (no cookies), so any origin is fine — this also
  // covers the Capacitor app, whose origin is https://localhost.
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
}

// Verifies signature, issuer, audience and expiry of a Firebase ID token.
// Returns { uid, anonymous }, or null if the token is missing/invalid/expired.
async function verifyFirebaseToken(idToken, projectId) {
  if (!idToken) return null;
  const { createRemoteJWKSet, jwtVerify } = await import("jose");
  jwks ||= createRemoteJWKSet(new URL(FIREBASE_JWKS_URL));
  try {
    const { payload } = await jwtVerify(idToken, jwks, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      algorithms: ["RS256"],
    });
    if (typeof payload.sub !== "string" || !payload.sub) return null;
    return { uid: payload.sub, anonymous: payload.firebase?.sign_in_provider === "anonymous" };
  } catch {
    return null;
  }
}

module.exports = async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "method_not_allowed" });

  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.REACT_APP_FIREBASE_PROJECT_ID;
  if (!process.env.ANTHROPIC_API_KEY || !projectId) {
    return res.status(500).json({ error: "server_not_configured" });
  }

  const idToken = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const who = await verifyFirebaseToken(idToken, projectId);
  if (!who) return res.status(401).json({ error: "unauthorized" });
  const { uid } = who;
  // AI needs a real account (Google/Apple/email): limits and purchases attach to it.
  // Guests would get fresh free quota every time they reinstall.
  if (who.anonymous) return res.status(403).json({ error: "login_required" });

  let body;
  try {
    body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
  } catch {
    return res.status(400).json({ error: "bad_request" });
  }
  const { messages, max_tokens } = body;
  const feature = body.feature === "scan" ? "scan" : "advice";
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES) {
    return res.status(400).json({ error: "bad_request" });
  }

  const used = await bumpUsage(projectId, uid, feature);
  let plan = "free";
  if (used != null && used > PLAN_LIMITS.free[feature]) {
    plan = (await paidPlan(uid, projectId)) || "free";
    const limit = PLAN_LIMITS[plan][feature];
    if (used > limit) {
      return res.status(429).json({ error: "daily_limit", feature, limit, plan });
    }
  }
  const total = await bumpUsage(projectId, "_global", feature);
  if (total != null && total > GLOBAL_DAILY_CAP[feature]) {
    console.error("GLOBAL DAILY CAP HIT", feature, total);
    return res.status(429).json({ error: "service_busy" });
  }

  client ||= new Anthropic(); // reads ANTHROPIC_API_KEY
  try {
    const message = await client.messages.create({
      model: MODELS[feature],
      max_tokens: Math.min(Number(max_tokens) || 1024, MAX_TOKENS_CAP),
      messages,
      metadata: { user_id: uid },
    });
    // Token usage goes to the Vercel logs so real per-call cost can be measured.
    console.log("ai-usage", JSON.stringify({ feature, plan, in: message.usage?.input_tokens, out: message.usage?.output_tokens }));
    return res.status(200).json({ content: message.content });
  } catch (e) {
    if (e instanceof Anthropic.BadRequestError) {
      return res.status(400).json({ error: "bad_request" });
    } else if (e instanceof Anthropic.RateLimitError) {
      return res.status(429).json({ error: "rate_limited" });
    } else if (e instanceof Anthropic.APIError) {
      console.error("Anthropic error", e.status, e.message);
    } else {
      console.error("Claude proxy failure", e);
    }
    return res.status(502).json({ error: "upstream_error" });
  }
};
