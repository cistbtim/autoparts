import { useEffect, useRef } from "react";
import { SUPABASE_KEY, SUPABASE_URL, api } from "./api.js";

// Live updates for one workshop (docs/ws_realtime.sql). When a job, item, quote, invoice or message changes,
// the database sends a signal with only the table and job number; the screen then reads those jobs again.
// Without a working connection everything falls back to the ordinary timers.
const LIVE_BACKUP_MS = 300000; // timer while the connection works
const BEAT_MS = 20000;         // the server drops a connection that is silent for longer than 25 s
const HIDDEN_MS = 60000;       // phone locked or another tab: disconnect after this long
const RETRY_MS = [2000, 5000, 15000, 30000, 60000];
const NOT_SET_UP_MS = 900000;  // the database has no live signals yet: look again later

let live = false;
const listeners = new Set();
export const isLive = () => live;
const emit = (signal) => listeners.forEach((fn) => { try { fn(signal); } catch (e) { console.warn("live update", e); } });

const safeId = (v) => (typeof v === "string" && v.length < 100 && !/["\\]/.test(v) ? v : null);

// Opens the connection and keeps it open. Returns a function that closes it.
export function startLive(wsId) {
  if (!SUPABASE_URL || !SUPABASE_KEY || typeof WebSocket === "undefined") return () => {};
  const topic = `realtime:ws-live-${wsId}`;
  let ws = null, beat = null, retry = null, hide = null, tries = 0, ref = 0, lastHeard = 0, tag = "", stopped = false;

  const drop = () => {
    clearInterval(beat); clearTimeout(retry); live = false;
    if (ws) { const old = ws; ws = null; old.onopen = old.onmessage = old.onclose = old.onerror = null; try { old.close(); } catch { /* already closed */ } }
  };
  const again = (ms) => { drop(); if (!stopped && !document.hidden) retry = setTimeout(open, ms ?? RETRY_MS[Math.min(tries++, RETRY_MS.length - 1)] * (0.8 + Math.random() * 0.4)); };
  const say = (t, event, payload) => ws?.send(JSON.stringify({ topic: t, event, payload, ref: String(++ref), join_ref: t === topic ? "1" : undefined }));

  // The connection only counts once a signal has gone through the database and come back
  const ask = async () => {
    const mine = ws;
    tag = Math.random().toString(36).slice(2);
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/ws_live_ping`, { method: "POST", headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ p_ws: String(wsId), p_tag: tag }) }).catch(() => null);
    if (ws !== mine || stopped) return;
    if (res?.status === 404) again(NOT_SET_UP_MS);
    else if (!res?.ok) again();
  };

  function open() {
    drop();
    if (stopped || document.hidden) return;
    try { ws = new WebSocket(`${SUPABASE_URL.replace(/^http/, "ws")}/realtime/v1/websocket?vsn=1.0.0&apikey=${encodeURIComponent(SUPABASE_KEY)}`); } catch { again(); return; }
    lastHeard = Date.now(); ref = 0; // the join below must be message 1
    beat = setInterval(() => {
      if (Date.now() - lastHeard > BEAT_MS * 2.2) { again(); return; }
      if (ws?.readyState === 1) say("phoenix", "heartbeat", {});
    }, BEAT_MS);
    ws.onopen = () => say(topic, "phx_join", { config: { broadcast: { ack: false, self: false }, presence: { key: "" }, postgres_changes: [], private: false } });
    ws.onclose = () => again();
    ws.onerror = () => {};
    ws.onmessage = (e) => {
      lastHeard = Date.now();
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.topic !== topic) return;
      if (m.event === "phx_reply" && m.ref === "1") { if (m.payload?.status === "ok") ask(); else again(); return; }
      if (m.event === "phx_close" || m.event === "phx_error") { again(); return; }
      if (m.event !== "broadcast") return;
      const body = m.payload?.payload || {};
      if (m.payload?.event === "ping") {
        if (body.tag === tag && !live) { live = true; tries = 0; emit({ table: "*" }); } // catch up on what was missed
      } else if (m.payload?.event === "change" && typeof body.t === "string") {
        const jobs = Array.isArray(body.jobs) ? body.jobs.map(safeId) : null;
        emit({ table: body.t, jobs: jobs && !jobs.includes(null) ? jobs : null });
      }
    };
  }

  const onShow = () => {
    clearTimeout(hide);
    if (document.hidden) hide = setTimeout(drop, HIDDEN_MS);
    else if (!ws || Date.now() - lastHeard > BEAT_MS * 2.2) { tries = 0; open(); }
  };
  const onNet = () => { tries = 0; open(); };
  document.addEventListener("visibilitychange", onShow);
  window.addEventListener("online", onNet);
  open();
  return () => {
    stopped = true; clearTimeout(hide); drop();
    document.removeEventListener("visibilitychange", onShow);
    window.removeEventListener("online", onNet);
  };
}

// ── Jobs on screen ───────────────────────────────────────────────────────────
export const LIVE_JOB_TABLES = ["workshop_jobs", "workshop_job_items", "workshop_quotes", "workshop_invoices"];

// Someone is in the middle of something: an open job, a card being edited or dragged. Updates wait until this is false.
const holds = new Set();
export const holdLive = (key, on) => { if (on) holds.add(key); else holds.delete(key); };
const isHeld = () => holds.size > 0 || !!document.querySelector(".overlay");

const MERGE_MS = 500, GAP_MS = 1500, FAIL_MS = 5000;

// Collects signals and hands them to apply(table, jobs) — jobs is a list of job numbers, or null for the whole table.
export function useLiveJobs(wsId, apply) {
  const applyRef = useRef(apply);
  useEffect(() => { applyRef.current = apply; });
  useEffect(() => {
    if (!wsId) return undefined;
    let stopped = false, timer = null, busy = false, nextAt = 0;
    const waiting = new Map(); // table → Set of job numbers, or null for all
    const add = (table, jobs) => {
      if (!jobs || waiting.get(table) === null) waiting.set(table, null);
      else { const set = waiting.get(table) || new Set(); jobs.forEach((j) => set.add(j)); waiting.set(table, set.size > 40 ? null : set); }
    };
    const plan = (ms) => { if (!timer && !stopped) timer = setTimeout(run, Math.max(ms, nextAt - Date.now())); };
    const run = async () => {
      timer = null;
      if (stopped || busy || !waiting.size) return;
      if (isHeld()) { plan(700); return; }
      busy = true;
      const now = [...waiting]; waiting.clear();
      const ok = await Promise.all(now.map(([table, set]) => applyRef.current(table, set && [...set], () => stopped).catch(() => false)));
      busy = false; nextAt = Date.now() + GAP_MS;
      let failed = false;
      ok.forEach((good, i) => { if (good === false) { failed = true; add(now[i][0], now[i][1] && [...now[i][1]]); } });
      if (failed) nextAt = Date.now() + FAIL_MS;
      if (waiting.size) plan(MERGE_MS);
    };
    const onSignal = ({ table, jobs }) => {
      if (table === "*") LIVE_JOB_TABLES.forEach((t) => add(t, null));
      else if (LIVE_JOB_TABLES.includes(table)) add(table, jobs);
      else return;
      plan(MERGE_MS);
    };
    listeners.add(onSignal);
    const stop = startLive(wsId);
    return () => { stopped = true; clearTimeout(timer); listeners.delete(onSignal); stop(); };
  }, [wsId]);
}

// Rows of these jobs, or null when they could not be read (never an empty list by mistake)
export async function readJobRows(table, jobs, filter) {
  const list = jobs.map((j) => `"${encodeURIComponent(j)}"`).join(",");
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?select=*&${table === "workshop_jobs" ? "id" : "job_id"}=in.(${list})${filter}`, { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } });
  if (!res.ok) return null;
  const rows = await res.json();
  api.cacheInvalidate(table);
  return Array.isArray(rows) && rows.length < 1000 ? rows : null;
}

// Puts the newly read rows in the list: changed ones in place, removed ones out, new ones in date order (newest first)
export function mergeJobRows(old, rows, table, jobs, dateKey) {
  const fresh = new Map(rows.map((r) => [String(r.id), r])), of = new Set(jobs);
  const next = [];
  old.forEach((o) => {
    const id = String(o.id), r = fresh.get(id);
    if (r) { next.push(r); fresh.delete(id); }
    else if (!of.has(table === "workshop_jobs" ? id : String(o.job_id))) next.push(o);
  });
  if (!fresh.size) return next;
  if (!dateKey) return [...next, ...fresh.values()];
  const day = (r) => r[dateKey] || "9999";
  return [...fresh.values(), ...next].sort((a, b) => (day(a) < day(b) ? 1 : day(a) > day(b) ? -1 : 0));
}

// ── Other parts of the screen ────────────────────────────────────────────────
// Reload when messages change. With jobId: only for that job. Not held back, so a chat stays live while typing.
export function useLiveMessages(jobId, reload) {
  const ref = useRef(reload);
  useEffect(() => { ref.current = reload; });
  useEffect(() => {
    let timer = null, nextAt = 0;
    const onSignal = ({ table, jobs }) => {
      if (table !== "*" && table !== "workshop_job_messages") return;
      if (jobId && jobs && !jobs.includes(String(jobId))) return;
      if (!timer) timer = setTimeout(() => { timer = null; nextAt = Date.now() + GAP_MS; ref.current(); }, Math.max(300, nextAt - Date.now()));
    };
    listeners.add(onSignal);
    return () => { clearTimeout(timer); listeners.delete(onSignal); };
  }, [jobId]);
}

// The ordinary refresh timer. While live updates work it runs every 5 minutes only;
// between those, light() still reads what live updates do not cover.
export function useBackupPoll(full, ms, { on = true, light } = {}) {
  const ref = useRef({ full, light });
  useEffect(() => { ref.current = { full, light }; });
  useEffect(() => {
    if (!on) return undefined;
    let last = Date.now();
    const id = setInterval(() => {
      if (document.hidden) return;
      if (live && Date.now() - last < LIVE_BACKUP_MS) { ref.current.light?.(); return; }
      last = Date.now(); ref.current.full();
    }, ms);
    return () => clearInterval(id);
  }, [on, ms]);
}
