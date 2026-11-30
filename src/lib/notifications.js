import { Capacitor } from "@capacitor/core";

// Weekly "reflection" reminder: ONE local notification, Sunday evening.
// Local = scheduled on the phone itself, so there is no server, no push
// service, and no cost. It only exists in the native app; on the web every
// function here quietly does nothing.

const WEEKLY_ID = 4101;
const KEY_ENABLED = "ff_weekly_reminder";
const KEY_ASKED = "ff_weekly_reminder_asked";
const SUNDAY = 1;        // Capacitor weekday numbering: 1 = Sunday
const HOUR = 20;         // 8 pm

const isNative = () => Capacitor.isNativePlatform();
const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };

const plugin = async () => (await import("@capacitor/local-notifications")).LocalNotifications;

export const reminderSupported = () => isNative();
export const reminderEnabled = () => get(KEY_ENABLED) === "1";
export const reminderAsked = () => get(KEY_ASKED) === "1";
export const markReminderAsked = () => set(KEY_ASKED, "1");

async function schedule(copy) {
  const LN = await plugin();
  await LN.cancel({ notifications: [{ id: WEEKLY_ID }] });
  await LN.schedule({
    notifications: [{
      id: WEEKLY_ID,
      title: copy.title,
      body: copy.body,
      schedule: { on: { weekday: SUNDAY, hour: HOUR, minute: 0 }, allowWhileIdle: true },
    }],
  });
}

/** Ask for permission (if needed) and turn the weekly reminder on. */
export async function enableWeeklyReminder(copy) {
  if (!isNative()) return { ok: false, reason: "unsupported" };
  try {
    const LN = await plugin();
    let perm = await LN.checkPermissions();
    if (perm.display !== "granted") perm = await LN.requestPermissions();
    if (perm.display !== "granted") return { ok: false, reason: "denied" };
    await schedule(copy);
    set(KEY_ENABLED, "1");
    return { ok: true };
  } catch (e) {
    console.error("enableWeeklyReminder failed:", e);
    return { ok: false, reason: "error" };
  }
}

export async function disableWeeklyReminder() {
  set(KEY_ENABLED, "0");
  if (!isNative()) return;
  try {
    const LN = await plugin();
    await LN.cancel({ notifications: [{ id: WEEKLY_ID }] });
  } catch (e) { console.error("disableWeeklyReminder failed:", e); }
}

/** Call on app start: keeps the schedule (and its language) fresh when enabled. */
export async function refreshWeeklyReminder(copy) {
  if (!isNative() || !reminderEnabled()) return;
  try { await schedule(copy); } catch (e) { console.error("refreshWeeklyReminder failed:", e); }
}
