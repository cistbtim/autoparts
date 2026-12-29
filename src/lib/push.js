// Notices on this phone, also when the app is closed. The server side is worker/push.js, the tables are in docs/ws_phase5.sql.
import { SUPABASE_KEY, SUPABASE_URL } from "./api.js";

const FLAG = "ws_push_user"; // who turned notices on, on this phone
const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private window */ } };

export const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const isInstalled = () => window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true;
export const canPush = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

// Chrome's own "install" question, kept until the user presses our button
let installEvent = null;
export const canInstall = () => !!installEvent;
export async function install() { const e = installEvent; installEvent = null; if (e) { e.prompt(); await e.userChoice.catch(() => {}); } }

// What a tapped notice is about: { job } or { page: "late" | "day" | "week" | "month" | "goal" | "debt" }. Kept here, because the user may have to sign in first.
let wanted = null;
export const wantedNotice = () => wanted;
export const takeNotice = () => { const w = wanted; wanted = null; return w; };
const want = (w) => { wanted = w; window.dispatchEvent(new Event("ws-notice")); };

export function startPush() {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvent = e; window.dispatchEvent(new Event("ws-can-install")); });
  const url = new URL(window.location.href), job = url.searchParams.get("wsjob"), page = url.searchParams.get("wspage");
  if (job || page) { wanted = job ? { job } : { page }; url.searchParams.delete("wsjob"); url.searchParams.delete("wspage"); window.history.replaceState(null, "", url); }
  navigator.serviceWorker?.addEventListener("message", (e) => { const d = e.data; if (d?.type === "open-job" && d.job) want({ job: d.job }); else if (d?.type === "open-page" && d.page) want({ page: d.page }); });
}

// The server's public key; null where there is no server for it (local copy, GitHub address) or it is not set up yet
let keyAsked = null;
export function pushKey() {
  keyAsked ??= fetch("/api/push/key").then((r) => (r.ok ? r.json() : null)).then((d) => d?.key || null).catch(() => null);
  return keyAsked.then((k) => { if (!k) keyAsked = null; return k; });
}

async function rpc(fn, args) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify(args) });
  if (!r.ok) throw new Error(`Database said ${r.status}`);
  return r.status === 204 ? null : r.json().catch(() => null);
}

const swUrl = () => `${import.meta.env.BASE_URL}sw.js`;
const current = async () => { const reg = await navigator.serviceWorker.getRegistration(swUrl()); return reg ? reg.pushManager.getSubscription() : null; };
const idOf = (who) => `${who.wsId}|${who.username}`;
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function save(sub, who, lang) {
  const { endpoint, keys } = sub.toJSON();
  const ok = await rpc("ws_push_save", { p_ws: String(who.wsId), p_user: who.username, p_name: who.name, p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth, p_lang: lang });
  if (ok !== true) throw new Error("The workshop was not found");
}

// Must run straight from a tap: phones only ask for permission then. key was read before.
export async function turnOn(who, key, lang) {
  if ((await Notification.requestPermission()) !== "granted") return "denied";
  await navigator.serviceWorker.register(swUrl());
  const reg = await navigator.serviceWorker.ready, opt = { userVisibleOnly: true, applicationServerKey: bytes(key) };
  let sub;
  try { sub = await reg.pushManager.subscribe(opt); } catch (e) { // left over from an older server key
    const old = await reg.pushManager.getSubscription();
    if (!old) throw e;
    await old.unsubscribe();
    sub = await reg.pushManager.subscribe(opt);
  }
  await save(sub, who, lang);
  put(FLAG, idOf(who));
  return "on";
}

export async function turnOff() {
  if (!get(FLAG)) return;
  put(FLAG, null);
  if (!canPush()) return;
  const sub = await current();
  if (!sub) return;
  const { endpoint } = sub;
  await sub.unsubscribe().catch(() => {}); // the phone stops at once, also without internet
  await rpc("ws_push_remove", { p_endpoint: endpoint }).catch(() => {});
}

// "on" for this user, "off", or "denied" (blocked in the phone's settings). Also tells the server the phone is still in use.
export async function pushState(who, lang) {
  const flag = get(FLAG);
  if (flag && flag !== idOf(who)) await turnOff(); // somebody else signed in on this phone
  if (Notification.permission === "denied") return "denied";
  if (get(FLAG) !== idOf(who) || Notification.permission !== "granted") return "off";
  const sub = await current();
  if (!sub) { put(FLAG, null); return "off"; }
  save(sub, who, lang).catch(() => {});
  return "on";
}

export async function sendTest(lang) {
  const sub = await current();
  if (!sub) return false;
  const { endpoint, keys } = sub.toJSON();
  const r = await fetch("/api/push/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint, p256dh: keys.p256dh, auth: keys.auth, lang }) });
  return r.ok && (await r.json()).ok === true;
}
