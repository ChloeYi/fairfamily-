// Co-parenting (공동육아): two parents share ONE family record.
//
// How it works
// ------------
// Every child/log in Firestore lives under users/{ownerUid}/children/...
// When a partner joins a family, their own user doc gets `dataUid = ownerUid`,
// and from then on every screen reads and writes under the OWNER's uid instead
// of their own. Their original records are untouched — just not shown while
// they share. Leaving clears `dataUid` and everything comes back.
//
// So the whole app only needs one rule: never use auth.currentUser.uid to
// address data. Use getDataUid().
//
// App.jsx calls setDataUid() once on auth state change, before any screen
// mounts, so getDataUid() is always correct by the time a screen reads it.
//
// Invite codes are issued and redeemed by /api/family (a Vercel function with
// the service account). They are never created on the client: a 6-digit code
// has to be one-time-use, expiring and rate-limited, and none of that can be
// enforced from code that runs on the user's phone.
import { auth } from "../firebase";

const FALLBACK_API_BASE = "https://fairfamily.site";
const API_BASE = (process.env.REACT_APP_API_BASE || FALLBACK_API_BASE).replace(/\/$/, "");

const REQUEST_TIMEOUT_MS = 20000;

// Max people in one family, owner included. Mirrors the server's limit — the
// server is the one that enforces it.
export const FAMILY_MAX_MEMBERS = 4;

export const CODE_LENGTH = 6;

// ---------------------------------------------------------------------------
// Which uid the app reads and writes
// ---------------------------------------------------------------------------

// Set by App.jsx on every auth state change. null when signed out.
let dataUid = null;

export function setDataUid(uid) {
  dataUid = uid || null;
}

// The uid that owns the data this user should see. Falls back to the signed-in
// user so a screen rendered before App.jsx resolves the profile still works.
export function getDataUid() {
  return dataUid || auth.currentUser?.uid || null;
}

// True when the signed-in user is looking at someone else's family record.
export function isSharingPartnersFamily() {
  const me = auth.currentUser?.uid;
  return !!(me && dataUid && dataUid !== me);
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

// `code` is one of the keys in t.family.errors, so a caller can show the right
// message with t.family.errors[err.code] and never has to parse strings.
export class FamilyError extends Error {
  constructor(code) {
    super(code);
    this.name = "FamilyError";
    this.code = code;
  }
}

const KNOWN_ERRORS = new Set([
  "invalid_code", "too_many_attempts", "own_code", "already_joined",
  "family_full", "has_members", "not_owner", "not_member", "no_profile",
  "server_not_configured", "network", "generic",
]);

function familyError(code) {
  return new FamilyError(KNOWN_ERRORS.has(code) ? code : "generic");
}

// ---------------------------------------------------------------------------
// API calls
// ---------------------------------------------------------------------------

async function call(action, body) {
  const user = auth.currentUser;
  if (!user) throw familyError("no_profile");

  let idToken;
  try {
    idToken = await user.getIdToken();
  } catch {
    throw familyError("network");
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(`${API_BASE}/api/family`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ action, ...body }),
      signal: controller.signal,
    });
  } catch {
    // Aborted, offline, DNS, blocked — all the same to the user.
    throw familyError("network");
  } finally {
    clearTimeout(timeoutId);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw familyError(data.error);
  return data;
}

// Current sharing state for the signed-in user.
//   { role: "owner", members: [{ uid, name }], invite: { code, expiresAt } | null }
//   { role: "member", owner: { uid, name } }
export function fetchFamily() {
  return call("get");
}

// Owner only. Issues a fresh 6-digit code and invalidates any previous one.
//   → { code, expiresAt }
export function createInvite() {
  return call("invite");
}

// Redeem a partner's code. On success the caller must re-read the profile
// (or just reload) so getDataUid() points at the owner.
//   → { owner: { uid, name } }
export function joinFamily(code) {
  return call("join", { code: normalizeCode(code) });
}

// Member only. Stop sharing and go back to your own records.
export function leaveFamily() {
  return call("leave");
}

// Owner only. Kick a member out of the family.
export function removeMember(uid) {
  return call("remove", { uid });
}

// ---------------------------------------------------------------------------
// Code helpers
// ---------------------------------------------------------------------------

// People paste codes with spaces, dashes and the odd letter O for zero.
export function normalizeCode(raw) {
  return String(raw || "").replace(/[^0-9]/g, "").slice(0, CODE_LENGTH);
}

export function isCompleteCode(raw) {
  return normalizeCode(raw).length === CODE_LENGTH;
}

// "123456" → "123 456", easier to read aloud over the phone.
export function formatCode(code) {
  const c = normalizeCode(code);
  return c.length === CODE_LENGTH ? `${c.slice(0, 3)} ${c.slice(3)}` : c;
}

// Whole hours left until the code dies, at least 1 so the UI never says "0 hours".
export function hoursUntil(expiresAt) {
  const ms = Date.parse(expiresAt) - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.max(1, Math.round(ms / 3600000));
}
