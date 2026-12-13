// In-app purchases (iOS) with Apple StoreKit 2 directly, no third-party billing service.
//
// Flow: the user buys in the App Store sheet -> StoreKit hands back a signed
// transaction (JWS, signed by Apple) -> we send it to /api/iap with the user's
// Firebase ID token -> the server verifies Apple's signature and records the plan
// in Firestore (iap/{uid}) -> /api/claude reads that plan to apply daily limits.
//
// App Store Connect product ids (must match exactly):
//   com.fairfamily.journal.annual    auto-renewable subscription, 1 year
//   com.fairfamily.journal.lifetime  non-consumable
import { Capacitor } from "@capacitor/core";
import { NativePurchases, PURCHASE_TYPE } from "@capgo/native-purchases";
import { auth } from "../firebase";

const API_BASE = (process.env.REACT_APP_API_BASE || "https://fairfamily.site").replace(/\/$/, "");
const ANNUAL_ID = "com.fairfamily.journal.annual";
const LIFETIME_ID = "com.fairfamily.journal.lifetime";
const OURS = new Set([ANNUAL_ID, LIFETIME_ID]);

// Purchases only exist inside the iOS app.
export const purchasesAvailable = () => Capacitor.getPlatform() === "ios";

// Sends one signed transaction to our server. -> "annual" | "lifetime" | null
async function submit(jws) {
  const user = auth.currentUser;
  if (!user || !jws) return null;
  const idToken = await user.getIdToken();
  const res = await fetch(`${API_BASE}/api/iap`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ jws }),
  });
  if (!res.ok) throw new Error(`iap ${res.status}`);
  const j = await res.json();
  return j.plan || null;
}

// Current App Store entitlements on this device -> best plan the server accepts.
// Lifetime beats annual. Returns "annual" | "lifetime" | null.
async function syncFromStore() {
  const { purchases } = await NativePurchases.getPurchases({ productType: PURCHASE_TYPE.SUBS });
  const ours = (purchases || []).filter((t) => OURS.has(t.productIdentifier) && t.jwsRepresentation);
  // Newest first, so a renewed subscription is sent before an old expired one.
  ours.sort((a, b) => Date.parse(b.purchaseDate || 0) - Date.parse(a.purchaseDate || 0));
  let best = null;
  for (const t of ours) {
    try {
      const plan = await submit(t.jwsRepresentation);
      if (plan === "lifetime") return "lifetime";
      if (plan && !best) best = plan;
    } catch { /* try the next one */ }
  }
  return best;
}

// Silent refresh: tells the server about renewals and restored purchases.
export async function syncPurchases() {
  if (!purchasesAvailable() || !auth.currentUser) return null;
  try { return await syncFromStore(); } catch { return null; }
}

// -> { annual, lifetime }; each is { productId, product: { priceString } } or undefined.
// Prices come from the App Store, never hard-coded.
export async function loadPlans() {
  const { products } = await NativePurchases.getProducts({
    productIdentifiers: [ANNUAL_ID, LIFETIME_ID],
    productType: PURCHASE_TYPE.SUBS,
  });
  const wrap = (id) => {
    const p = (products || []).find((x) => x.identifier === id);
    return p ? { productId: id, product: { priceString: p.priceString } } : undefined;
  };
  const annual = wrap(ANNUAL_ID);
  const lifetime = wrap(LIFETIME_ID);
  return annual || lifetime ? { annual, lifetime } : null;
}

// -> "ok" (bought and verified), "pending" (bought, server not confirmed), "cancelled".
// Throws on a real error.
export async function buy(plan) {
  try {
    const tx = await NativePurchases.purchaseProduct({
      productIdentifier: plan.productId,
      productType: plan.productId === LIFETIME_ID ? PURCHASE_TYPE.INAPP : PURCHASE_TYPE.SUBS,
    });
    const got = await submit(tx?.jwsRepresentation);
    return got ? "ok" : "pending";
  } catch (e) {
    const m = String((e && (e.message || e.code)) || "").toLowerCase();
    if (e?.userCancelled || m.includes("cancel")) return "cancelled";
    throw e;
  }
}

// -> true if a paid plan was found for this Apple ID
export async function restore() {
  try { await NativePurchases.restorePurchases(); } catch { /* getPurchases below still works */ }
  return !!(await syncFromStore());
}
