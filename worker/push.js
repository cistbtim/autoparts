// Phone notices. Once a minute the database says who has to be told what (ws_push_take, docs/ws_phase5.sql);
// this file encrypts each notice for that phone (RFC 8291) and hands it to Google, Apple, Mozilla or Microsoft.
// PUSH_KEYS is a Worker secret made by scripts/setup-push.mjs: {"jwk":{...},"db":"password for ws_push_take"}.

const PUSH_HOSTS = ["fcm.googleapis.com", "android.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"];
const PUSH_HOST_ENDS = [".push.apple.com", ".notify.windows.com"];
const PER_MINUTE = 10; // the free Cloudflare plan allows 10 ms of computing per run
const KINDS = ["auto", "message", "late", "day", "week", "month", "goal", "debt"]; // late = cars that waited too long; the others are for the owner: reports, month behind its target, old debts
const TTL = 12 * 3600; // seconds a phone that is off can still get it
const CONTACT = "https://velgenius.com";

const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; parts.forEach((p) => { out.set(p, i); i += p.length; }); return out; };

const TEXT = {
  en: {
    checked: "Inspection finished: get supplier prices", checked_no_parts: "Inspection finished, no parts needed: make the quotation", to_quote: "All supplier prices are in: make the quotation",
    agreed: "The customer agreed to the quotation", declined: "The customer declined the quotation", deposit: "A deposit was received", go: "The job can go ahead",
    parts_in: "The parts have arrived: start the repair", done: "The repair is finished", found_more: "More work was found: get prices and quote again", declined_fee: "The customer declined: invoice the inspection fee",
    message: "New message from {name}", late: "{n} cars have waited too long", late1: "This car has waited too long", day: "Today's report is ready", week: "This week's report is ready", month: "Last month's report is ready",
    goal: "This month is behind its target. See why", debt: "Some customers have owed for too long",
    other: "Something is waiting for you", test: "Notices work on this phone.",
  },
  zh: {
    checked: "检查完成，请向供应商询价", checked_no_parts: "检查完成，不用零件，请做报价", to_quote: "供应商已全部回价，请做报价",
    agreed: "客人已同意报价", declined: "客人不同意报价", deposit: "已收到定金", go: "可以开工",
    parts_in: "零件已到货，可以维修", done: "维修已完工", found_more: "维修中发现新问题，请询价并再报价", declined_fee: "客人不做，请开检查费发票",
    message: "{name} 发来新留言", late: "有 {n} 台车停留太久", late1: "这台车停留太久", day: "今天的日报可以看了", week: "这周的周报可以看了", month: "上个月的月报可以看了",
    goal: "这个月的营业额落后，请看原因", debt: "有客人欠款太久，请查看",
    other: "有工单等你处理", test: "这台手机可以收到通知。",
  },
};

// What the phone shows: the registration number and what to do. Never an amount or the words of a message.
export function noticeOf(row) {
  const t = TEXT[row.lang] || TEXT.en;
  const { kind } = row;
  // Several late cars, or a report: no single job to name, so a tap opens the page that lists them
  const page = ["day", "week", "month", "goal", "debt"].includes(kind) || (kind === "late" && !row.job_id) ? kind : undefined;
  const body = kind === "message" ? t.message.replace("{name}", () => row.detail || "?")
    : kind === "late" ? (page ? t.late.replace("{n}", () => row.n) : t.late1)
      : page || kind === "test" ? t[kind] : (kind === "auto" && t[row.detail]) || t.other;
  return { title: row.reg && !page ? `🚗 ${row.reg}` : "VelGenius", body, page, job: row.job_id || undefined, tag: row.job_id ? `job-${row.job_id}-${row.detail || kind}` : kind };
}

export const allowedEndpoint = (endpoint) => {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && !u.port && (PUSH_HOSTS.includes(u.hostname) || PUSH_HOST_ENDS.some((h) => u.hostname.endsWith(h)));
  } catch { return false; }
};

const hkdf = async (salt, ikm, info, len) => new Uint8Array(await crypto.subtle.deriveBits(
  { name: "HKDF", hash: "SHA-256", salt, info }, await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]), len * 8));

// fixed = { salt, pair } only for checking against the example in the standard
export async function encrypt(text, p256dh, auth, fixed) {
  const ec = { name: "ECDH", namedCurve: "P-256" }, ua = unb64(p256dh);
  const pair = fixed?.pair || await crypto.subtle.generateKey(ec, true, ["deriveBits"]);
  const salt = fixed?.salt || crypto.getRandomValues(new Uint8Array(16));
  const mine = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", ua, ec, false, []) }, pair.privateKey, 256));
  const ikm = await hkdf(unb64(auth), shared, join(enc.encode("WebPush: info\0"), ua, mine), 32);
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const iv = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, join(enc.encode(text), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, mine.length]), mine, body);
}

export const publicKeyOf = (jwk) => b64(join(new Uint8Array([4]), unb64(jwk.x), unb64(jwk.y)));

const tokens = new Map(); // one signature per push service, used again until it is nearly out of date
async function authHeader(endpoint, jwk) {
  const aud = new URL(endpoint).origin, now = Math.floor(Date.now() / 1000), old = tokens.get(aud);
  if (old && old.k === jwk.x && old.exp - now > 3600) return old.header;
  const exp = now + 12 * 3600, part = (o) => b64(enc.encode(JSON.stringify(o)));
  const body = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud, exp, sub: CONTACT })}`;
  const key = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, d: jwk.d }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const header = `vapid t=${body}.${b64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(body)))}, k=${publicKeyOf(jwk)}`;
  tokens.set(aud, { k: jwk.x, exp, header });
  return header;
}

// The answer of the push service; 404 and 410 mean the phone no longer wants notices
async function send(row, jwk) {
  if (!allowedEndpoint(row.endpoint)) return 410;
  const body = await encrypt(JSON.stringify(noticeOf(row)), row.p256dh, row.auth);
  const res = await fetch(row.endpoint, { method: "POST", body, headers: { Authorization: await authHeader(row.endpoint, jwk), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: String(TTL), Urgency: "high" } });
  return res.status;
}

const keysOf = (env) => { try { const k = JSON.parse(env.PUSH_KEYS); return k?.jwk?.d && k.db ? k : null; } catch { return null; } };

export async function pushRun(env, db) {
  const keys = keysOf(env);
  if (!keys) return;
  const rpc = (fn, args) => fetch(`${db.url}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: db.key, Authorization: `Bearer ${db.key}`, "Content-Type": "application/json" }, body: JSON.stringify(args) });
  const res = await rpc("ws_push_take", { p_secret: keys.db, p_max: PER_MINUTE, p_kinds: KINDS });
  if (!res.ok) { console.error("push: database said", res.status); return; }
  const rows = await res.json();
  const results = await Promise.all(rows.map(async (row) => {
    try {
      const status = await send(row, keys.jwk);
      if (status === 404 || status === 410) await rpc("ws_push_remove", { p_endpoint: row.endpoint });
      return status;
    } catch { return 0; }
  }));
  if (rows.length) console.log("push:", results.join(" "));
}

const reply = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

// /api/push/key: what a phone needs to turn notices on. /api/push/test: sends the test notice to the phone that asks.
export async function handlePush(request, env, path) {
  const keys = keysOf(env);
  if (!keys) return reply({ ok: false, error: "Notices are not set up" }, 503);
  if (path === "/api/push/key" && request.method === "GET") return reply({ ok: true, key: publicKeyOf(keys.jwk) });
  if (path === "/api/push/test" && request.method === "POST") {
    const b = await request.json().catch(() => null);
    if (typeof b?.p256dh !== "string" || typeof b.auth !== "string" || !allowedEndpoint(b.endpoint)) return reply({ ok: false, error: "Bad request" }, 400);
    try {
      const status = await send({ endpoint: b.endpoint, p256dh: b.p256dh, auth: b.auth, lang: b.lang, kind: "test" }, keys.jwk);
      return reply({ ok: status >= 200 && status < 300, status });
    } catch { return reply({ ok: false, error: "Could not send" }, 502); }
  }
  return reply({ ok: false, error: "Not found" }, 404);
}
