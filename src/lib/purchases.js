// In-app purchases (iOS) through RevenueCat.
//
// RevenueCat setup this file expects:
//   - env REACT_APP_REVENUECAT_IOS_KEY  the iOS *public* SDK key ("appl_...")
//   - entitlement id "pro"
//   - an offering marked "current" with an annual package and a lifetime package
// The RevenueCat app user id is the Firebase uid, so the server (api/claude.js)
// can look the plan up with the same uid.
import { Capacitor } from "@capacitor/core";
import { Purchases } from "@revenuecat/purchases-capacitor";
import { auth } from "../firebase";

const IOS_KEY = process.env.REACT_APP_REVENUECAT_IOS_KEY;

// Purchases only exist inside the iOS app (and only once the key is configured).
export const purchasesAvailable = () => Capacitor.getPlatform() === "ios" && !!IOS_KEY;

let configuredFor = null;
async function ready() {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("not-signed-in");
  if (configuredFor === null) {
    await Purchases.configure({ apiKey: IOS_KEY, appUserID: uid });
  } else if (configuredFor !== uid) {
    await Purchases.logIn({ appUserID: uid });
  }
  configuredFor = uid;
}

const hasPro = (info) => !!info?.entitlements?.active?.pro;

// → { annual, lifetime } (RevenueCat packages; price text is pkg.product.priceString) or null
export async function loadPlans() {
  await ready();
  const { current } = await Purchases.getOfferings();
  if (!current) return null;
  const pick = (re) => current.availablePackages.find((p) => re.test(p.identifier) || re.test(p.product?.identifier || ""));
  const annual = current.annual || pick(/annual|year/i);
  const lifetime = current.lifetime || pick(/lifetime/i);
  return annual || lifetime ? { annual, lifetime } : null;
}

// → "ok" (bought), "cancelled", or throws on a real error
export async function buy(pkg) {
  await ready();
  try {
    const { customerInfo } = await Purchases.purchasePackage({ aPackage: pkg });
    return hasPro(customerInfo) ? "ok" : "pending";
  } catch (e) {
    if (e && e.userCancelled) return "cancelled";
    throw e;
  }
}

// → true if a paid plan was found for this Apple ID
export async function restore() {
  await ready();
  const { customerInfo } = await Purchases.restorePurchases();
  return hasPro(customerInfo);
}
