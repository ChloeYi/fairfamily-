// Vercel serverless function: records an Apple in-app purchase for a user.
//
// The app sends the signed transaction (StoreKit 2 JWS) it got from Apple, plus
// the user's Firebase ID token. We check the JWS really comes from Apple (its
// certificate chain must end at Apple Root CA - G3, pinned below), that it is
// for THIS app and one of OUR products, and then store the plan in Firestore at
// iap/{uid}. api/claude.js reads that document to decide the daily AI limits.
//
// Env vars (same as api/claude.js): FIREBASE_SERVICE_ACCOUNT, FIREBASE_PROJECT_ID.
// No Apple keys are needed: Apple's own signature is the proof.

const { X509Certificate, createPublicKey } = require("crypto");

const BUNDLE_ID = "com.fairfamily.journal";
const PRODUCTS = {
  "com.fairfamily.journal.annual": "annual",
  "com.fairfamily.journal.lifetime": "lifetime",
};
// SHA-256 fingerprint of "Apple Root CA - G3" (published by Apple, support.apple.com root list).
const APPLE_ROOT_G3_SHA256 =
  "63:34:3A:BF:B8:9A:6A:03:EB:B5:7E:9B:3F:5F:A7:BE:7C:4F:5C:75:6F:30:17:B3:A8:C4:88:C3:65:3E:91:79";

const FIREBASE_JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
let jwks;
let saToken = { value: null, exp: 0 };

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
}

function serviceAccount() {
  try {
    const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || "");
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

// Verifies an Apple-signed JWS and returns its payload, or throws.
async function verifyAppleJws(jws) {
  const { compactVerify, decodeProtectedHeader, importX509 } = await import("jose");
  const header = decodeProtectedHeader(jws);
  if (header.alg !== "ES256" || !Array.isArray(header.x5c) || header.x5c.length < 3) throw new Error("bad header");
  const certs = header.x5c.map((c) => new X509Certificate(Buffer.from(c, "base64")));
  const [leaf, ...rest] = certs;
  const root = certs[certs.length - 1];
  if (root.fingerprint256 !== APPLE_ROOT_G3_SHA256) throw new Error("untrusted root");
  // Each certificate must be signed by the next one up the chain.
  for (let i = 0; i < certs.length - 1; i++) {
    if (!certs[i].verify(certs[i + 1].publicKey)) throw new Error("chain broken");
  }
  if (!root.verify(root.publicKey)) throw new Error("root not self-signed");
  // Apple's leaf certs are short-lived: judge them at "now" for validity window.
  const now = Date.now();
  for (const c of certs) {
    if (now < Date.parse(c.validFrom) || now > Date.parse(c.validTo)) throw new Error("cert expired");
  }
  void rest;
  const pem = `-----BEGIN CERTIFICATE-----\n${header.x5c[0]}\n-----END CERTIFICATE-----`;
  const key = await importX509(pem, "ES256");
  const { payload } = await compactVerify(jws, key);
  void createPublicKey;
  return JSON.parse(Buffer.from(payload).toString("utf8"));
}

function fsFields(obj) {
  const f = {};
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === "number") f[k] = { integerValue: String(Math.trunc(v)) };
    else if (typeof v === "boolean") f[k] = { booleanValue: v };
    else f[k] = { stringValue: String(v) };
  }
  return f;
}

module.exports = async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "method_not_allowed" });

  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.REACT_APP_FIREBASE_PROJECT_ID;
  const sa = serviceAccount();
  if (!projectId || !sa) return res.status(500).json({ error: "server_not_configured" });

  const who = await verifyFirebaseToken((req.headers.authorization || "").replace(/^Bearer\s+/i, ""), projectId);
  if (!who) return res.status(401).json({ error: "unauthorized" });
  if (who.anonymous) return res.status(403).json({ error: "login_required" });

  let body;
  try {
    body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
  } catch {
    return res.status(400).json({ error: "bad_request" });
  }
  if (typeof body.jws !== "string" || body.jws.length > 20000) return res.status(400).json({ error: "bad_request" });

  let tx;
  try {
    tx = await verifyAppleJws(body.jws);
  } catch (e) {
    console.warn("iap: jws rejected", e.message);
    return res.status(400).json({ error: "invalid_receipt" });
  }

  const plan = PRODUCTS[tx.productId];
  if (tx.bundleId !== BUNDLE_ID || !plan) return res.status(400).json({ error: "wrong_product" });

  // Refunded / revoked, or an annual subscription that already ended -> not active.
  const expiresMs = plan === "annual" ? Number(tx.expiresDate || 0) : 0;
  const active = !tx.revocationDate && (plan === "lifetime" || expiresMs > Date.now());
  if (!active) return res.json({ plan: null });

  try {
    const token = await googleAccessToken(sa);
    const db = `projects/${projectId}/databases/(default)`;
    const origId = String(tx.originalTransactionId || tx.transactionId);
    const headers = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
    const writes = [{
      update: {
        name: `${db}/documents/iap/${who.uid}`,
        fields: fsFields({
          plan, productId: tx.productId, originalTransactionId: origId,
          expiresMs, environment: String(tx.environment || ""), updatedMs: Date.now(),
        }),
      },
    }, {
      update: { name: `${db}/documents/iapTx/${origId}`, fields: fsFields({ uid: who.uid, updatedMs: Date.now() }) },
    }];
    // One purchase belongs to one account: if it was linked to another uid before, that uid loses it.
    const prev = await fetch(`https://firestore.googleapis.com/v1/${db}/documents/iapTx/${origId}`, { headers });
    if (prev.ok) {
      const pj = await prev.json();
      const prevUid = pj.fields?.uid?.stringValue;
      if (prevUid && prevUid !== who.uid) {
        writes.push({
          update: { name: `${db}/documents/iap/${prevUid}`, fields: fsFields({ plan: "free", updatedMs: Date.now() }) },
        });
      }
    }
    const r = await fetch(`https://firestore.googleapis.com/v1/${db}/documents:commit`, {
      method: "POST", headers, body: JSON.stringify({ writes }),
    });
    if (!r.ok) throw new Error(`firestore ${r.status} ${await r.text()}`);
    return res.json({ plan });
  } catch (e) {
    console.error("iap save failed", e.message);
    return res.status(500).json({ error: "save_failed" });
  }
};
