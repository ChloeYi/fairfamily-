// Vercel serverless function: co-parenting (공동육아) invite codes.
//
// Two parents share one family record. The data always lives under the OWNER's
// uid (users/{ownerUid}/children/...). A partner who redeems a 6-digit code
// gets `dataUid = ownerUid` written onto their own user doc, and the app then
// reads and writes under the owner's uid (see src/lib/family.js).
//
// This has to be server-side. A 6-digit code is only safe if it is one-time
// use, expiring and rate-limited, and none of that can be enforced by code
// running on the user's phone. Redemption runs as a single Firestore commit
// with an exists precondition on the code document, so two people racing on
// the same code can never both get in.
//
// Reads/writes Firestore with the service account (same FIREBASE_SERVICE_ACCOUNT
// env var as api/claude.js and api/admin-stats.js), so no Firestore security
// rule has to open the invite collection to clients.
//
// Vercel env vars:
//   FIREBASE_SERVICE_ACCOUNT  service-account JSON
//   FIREBASE_PROJECT_ID       (or REACT_APP_FIREBASE_PROJECT_ID)
//
// POST body: { action: "get" | "invite" | "join" | "leave" | "remove", ... }
// Errors come back as { error: "<key>" } matching t.family.errors in the app.

const MAX_MEMBERS = 4;          // owner + 3
const CODE_TTL_HOURS = 24;
const CODE_LENGTH = 6;
const JOIN_WINDOW_MS = 60 * 60 * 1000;  // rate-limit window for wrong codes
const JOIN_MAX_ATTEMPTS = 5;

const FIREBASE_JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
let jwks;
let saToken = { value: null, exp: 0 };

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

async function verifyUser(idToken, projectId) {
  if (!idToken) return null;
  const { createRemoteJWKSet, jwtVerify } = await import("jose");
  jwks ||= createRemoteJWKSet(new URL(FIREBASE_JWKS_URL));
  try {
    const { payload } = await jwtVerify(idToken, jwks, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      algorithms: ["RS256"],
    });
    return payload.sub ? { uid: payload.sub, email: payload.email || null } : null;
  } catch {
    return null;
  }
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

// ---------------------------------------------------------------------------
// Firestore REST
// ---------------------------------------------------------------------------

// Firestore REST value → plain JS
function val(v) {
  if (!v) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("nullValue" in v) return null;
  if ("mapValue" in v) {
    const o = {};
    for (const [k, x] of Object.entries(v.mapValue.fields || {})) o[k] = val(x);
    return o;
  }
  return null;
}

const plain = fields => {
  const o = {};
  for (const [k, v] of Object.entries(fields || {})) o[k] = val(v);
  return o;
};

const str = s => ({ stringValue: String(s) });
const ts = d => ({ timestampValue: new Date(d).toISOString() });
const int = n => ({ integerValue: String(Math.trunc(n)) });

function makeDb(projectId, token) {
  const dbPath = `projects/${projectId}/databases/(default)`;
  const base = `${dbPath}/documents`;
  const url = path => `https://firestore.googleapis.com/v1/${base}/${path}`;
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };

  return {
    base,

    // null when the document does not exist.
    async get(path) {
      const r = await fetch(url(path), { headers });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`get ${path} ${r.status} ${await r.text()}`);
      const j = await r.json();
      return plain(j.fields);
    },

    // Upsert: only the named fields are touched, the rest of the doc is kept.
    async patch(path, fields) {
      const mask = Object.keys(fields).map(f => `updateMask.fieldPaths=${encodeURIComponent(f)}`).join("&");
      const r = await fetch(`${url(path)}?${mask}`, {
        method: "PATCH", headers, body: JSON.stringify({ fields }),
      });
      if (!r.ok) throw new Error(`patch ${path} ${r.status} ${await r.text()}`);
      return plain((await r.json()).fields);
    },

    // Removes the named fields, leaving the document itself in place.
    async clearFields(path, fieldPaths) {
      const mask = fieldPaths.map(f => `updateMask.fieldPaths=${encodeURIComponent(f)}`).join("&");
      const r = await fetch(`${url(path)}?${mask}`, {
        method: "PATCH", headers, body: JSON.stringify({ fields: {} }),
      });
      if (!r.ok) throw new Error(`clear ${path} ${r.status} ${await r.text()}`);
    },

    async delete(path) {
      const r = await fetch(url(path), { method: "DELETE", headers });
      if (!r.ok && r.status !== 404) throw new Error(`delete ${path} ${r.status} ${await r.text()}`);
    },

    // Top-level `users` docs whose dataUid equals ownerUid — i.e. the partners
    // sharing that family. Returns [{ uid, ...fields }].
    async membersOf(ownerUid) {
      const r = await fetch(`https://firestore.googleapis.com/v1/${base}:runQuery`, {
        method: "POST", headers,
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: "users" }],
            where: {
              fieldFilter: { field: { fieldPath: "dataUid" }, op: "EQUAL", value: str(ownerUid) },
            },
            select: { fields: [{ fieldPath: "displayName" }, { fieldPath: "email" }] },
            limit: MAX_MEMBERS + 2,
          },
        }),
      });
      if (!r.ok) throw new Error(`membersOf ${r.status} ${await r.text()}`);
      const rows = await r.json();
      return rows
        .filter(x => x.document)
        .map(x => ({ uid: x.document.name.split("/").pop(), ...plain(x.document.fields) }))
        .filter(m => m.uid !== ownerUid);
    },

    // Outstanding invite codes issued by this owner.
    async invitesOf(ownerUid) {
      const r = await fetch(`https://firestore.googleapis.com/v1/${base}:runQuery`, {
        method: "POST", headers,
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: "familyInvites" }],
            where: {
              fieldFilter: { field: { fieldPath: "ownerUid" }, op: "EQUAL", value: str(ownerUid) },
            },
            limit: 20,
          },
        }),
      });
      if (!r.ok) throw new Error(`invitesOf ${r.status} ${await r.text()}`);
      const rows = await r.json();
      return rows
        .filter(x => x.document)
        .map(x => ({ code: x.document.name.split("/").pop(), ...plain(x.document.fields) }));
    },

    // One atomic commit. `writes` are Firestore REST Write objects.
    // Returns false when a precondition failed (someone else got there first).
    async commit(writes) {
      const r = await fetch(`https://firestore.googleapis.com/v1/${dbPath}/documents:commit`, {
        method: "POST", headers, body: JSON.stringify({ writes }),
      });
      if (r.ok) return true;
      if (r.status === 400 || r.status === 409 || r.status === 404) {
        const text = await r.text();
        if (/precondition|NOT_FOUND|ALREADY_EXISTS/i.test(text)) return false;
        throw new Error(`commit ${r.status} ${text}`);
      }
      throw new Error(`commit ${r.status} ${await r.text()}`);
    },
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function randomCode() {
  // Crypto-random so codes can't be guessed from a previous one. Leading zeros
  // are fine — the client treats a code as a 6-character digit string.
  const buf = require("crypto").randomBytes(4).readUInt32BE(0);
  return String(buf % 10 ** CODE_LENGTH).padStart(CODE_LENGTH, "0");
}

function displayName(profile, fallbackEmail) {
  const name = profile?.displayName || profile?.name;
  if (name) return String(name);
  const email = profile?.email || fallbackEmail;
  return email ? String(email).split("@")[0] : null;
}

const expired = iso => {
  const t = Date.parse(iso);
  return !Number.isFinite(t) || t <= Date.now();
};

// The uid whose data this user sees. Equal to their own uid unless they joined.
const ownerUidOf = (uid, profile) =>
  profile?.dataUid && profile.dataUid !== uid ? String(profile.dataUid) : uid;

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

async function actionGet(db, me, profile) {
  const ownerUid = ownerUidOf(me.uid, profile);

  if (ownerUid !== me.uid) {
    const owner = await db.get(`users/${ownerUid}`);
    return {
      role: "member",
      owner: { uid: ownerUid, name: displayName(owner) },
    };
  }

  const [members, invites] = await Promise.all([
    db.membersOf(me.uid),
    db.invitesOf(me.uid),
  ]);

  // Surface the newest live code so reopening the screen shows the same one
  // instead of silently issuing another.
  const live = invites
    .filter(i => !expired(i.expiresAt))
    .sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0))[0];

  return {
    role: "owner",
    members: members.map(m => ({ uid: m.uid, name: displayName(m) })),
    invite: live ? { code: live.code, expiresAt: live.expiresAt } : null,
    maxMembers: MAX_MEMBERS,
  };
}

async function actionInvite(db, me, profile) {
  if (ownerUidOf(me.uid, profile) !== me.uid) return { error: "not_owner" };

  const members = await db.membersOf(me.uid);
  if (members.length + 1 >= MAX_MEMBERS) return { error: "family_full" };

  // A new code replaces the old ones, so a code that was texted around and
  // then regenerated stops working.
  const old = await db.invitesOf(me.uid);
  await Promise.all(old.map(i => db.delete(`familyInvites/${i.code}`)));

  const expiresAt = new Date(Date.now() + CODE_TTL_HOURS * 3600 * 1000).toISOString();
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = randomCode();
    const ok = await db.commit([
      {
        update: {
          name: `${db.base}/familyInvites/${code}`,
          fields: { ownerUid: str(me.uid), expiresAt: ts(expiresAt), createdAt: ts(Date.now()) },
        },
        currentDocument: { exists: false },   // never clobber a live code
      },
    ]);
    if (ok) return { code, expiresAt };
  }
  throw new Error("could not allocate an unused code");
}

async function actionJoin(db, me, profile, rawCode) {
  if (!profile) return { error: "no_profile" };

  const code = String(rawCode || "").replace(/[^0-9]/g, "");
  if (code.length !== CODE_LENGTH) return { error: "invalid_code" };

  if (ownerUidOf(me.uid, profile) !== me.uid) return { error: "already_joined" };

  // An owner with partners can't become someone else's member — their partners
  // would silently lose the record they were sharing.
  const myMembers = await db.membersOf(me.uid);
  if (myMembers.length > 0) return { error: "has_members" };

  // Rate-limit wrong guesses: 6 digits is only 1,000,000 combinations.
  // Kept in its own top-level collection, not under users/{uid}, because no
  // security rule covers familyJoinAttempts — so the client cannot reset its
  // own counter, while the service account here still can.
  const limiterPath = `familyJoinAttempts/${me.uid}`;
  const limiter = await db.get(limiterPath);
  const windowStart = Date.parse(limiter?.windowStart || 0);
  const inWindow = Number.isFinite(windowStart) && Date.now() - windowStart < JOIN_WINDOW_MS;
  const attempts = inWindow ? Number(limiter?.attempts || 0) : 0;
  if (attempts >= JOIN_MAX_ATTEMPTS) return { error: "too_many_attempts" };

  const fail = async (error) => {
    await db.patch(limiterPath, {
      attempts: int(attempts + 1),
      windowStart: ts(inWindow ? windowStart : Date.now()),
    });
    return { error };
  };

  const invite = await db.get(`familyInvites/${code}`);
  if (!invite || expired(invite.expiresAt)) return fail("invalid_code");

  const ownerUid = String(invite.ownerUid || "");
  if (!ownerUid) return fail("invalid_code");
  if (ownerUid === me.uid) return { error: "own_code" };

  const owner = await db.get(`users/${ownerUid}`);
  if (!owner) return fail("invalid_code");
  // The owner must not themselves be sharing someone else's family, or the
  // chain of dataUid pointers would need following and could loop.
  if (owner.dataUid && owner.dataUid !== ownerUid) return fail("invalid_code");

  const ownerMembers = await db.membersOf(ownerUid);
  if (ownerMembers.length + 1 >= MAX_MEMBERS) return { error: "family_full" };

  // Atomic: burn the code and join in the same commit. If someone else
  // redeemed it a moment ago, the exists precondition fails and nothing
  // happens — the code really is single-use.
  const ok = await db.commit([
    { delete: `${db.base}/familyInvites/${code}`, currentDocument: { exists: true } },
    {
      update: {
        name: `${db.base}/users/${me.uid}`,
        fields: { dataUid: str(ownerUid), joinedFamilyAt: ts(Date.now()) },
      },
      updateMask: { fieldPaths: ["dataUid", "joinedFamilyAt"] },
    },
  ]);
  if (!ok) return fail("invalid_code");

  // Clean slate for the next time they need to join something.
  await db.delete(limiterPath).catch(() => {});

  return { owner: { uid: ownerUid, name: displayName(owner) } };
}

async function actionLeave(db, me, profile) {
  if (ownerUidOf(me.uid, profile) === me.uid) return { error: "not_member" };
  await db.clearFields(`users/${me.uid}`, ["dataUid", "joinedFamilyAt"]);
  return { ok: true };
}

async function actionRemove(db, me, profile, targetUid) {
  if (ownerUidOf(me.uid, profile) !== me.uid) return { error: "not_owner" };

  const uid = String(targetUid || "");
  if (!uid || uid === me.uid) return { error: "not_member" };

  const target = await db.get(`users/${uid}`);
  if (!target || target.dataUid !== me.uid) return { error: "not_member" };

  await db.clearFields(`users/${uid}`, ["dataUid", "joinedFamilyAt"]);
  return { ok: true };
}

// ---------------------------------------------------------------------------

module.exports = async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "generic" });

  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.REACT_APP_FIREBASE_PROJECT_ID;
  const sa = serviceAccount();
  if (!projectId || !sa) {
    console.error("family: FIREBASE_SERVICE_ACCOUNT or project id missing");
    return res.status(500).json({ error: "server_not_configured" });
  }

  const idToken = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const me = await verifyUser(idToken, projectId);
  if (!me) return res.status(401).json({ error: "no_profile" });

  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
  const action = String(body.action || "");

  try {
    const token = await googleAccessToken(sa);
    const db = makeDb(projectId, token);
    const profile = await db.get(`users/${me.uid}`);

    let out;
    switch (action) {
      case "get":    out = await actionGet(db, me, profile); break;
      case "invite": out = await actionInvite(db, me, profile); break;
      case "join":   out = await actionJoin(db, me, profile, body.code); break;
      case "leave":  out = await actionLeave(db, me, profile); break;
      case "remove": out = await actionRemove(db, me, profile, body.uid); break;
      default:       return res.status(400).json({ error: "generic" });
    }

    res.setHeader("Cache-Control", "no-store");
    if (out && out.error) return res.status(400).json(out);
    return res.status(200).json(out);
  } catch (e) {
    console.error("family failed", action, e.message);
    return res.status(502).json({ error: "generic" });
  }
};
