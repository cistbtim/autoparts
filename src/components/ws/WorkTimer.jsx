import { useCallback, useEffect, useState } from "react";
import { Overlay, MHead, FL, DriveImg, ImgLightbox } from "../shared.jsx";
import { api, tolerantWrite } from "../../lib/api.js";
import { makeId } from "../../lib/helpers.js";
import { sendJobMessage } from "../../lib/jobMessages.js";
import { defaultKind, hasStages, stageOf } from "../../lib/jobStages.js";
import { tk } from "../../lib/i18n.js";
import { isPayLock, payLockText } from "../../lib/payLock.js";
import { SetupNotice } from "./wsSetup.jsx";
import { WorkKind } from "./WorkKind.jsx";
import { carPhotos, fmtDur, isDbError, isMissingTable } from "./wsUtil.js";

const TABLE = "ws_time_entries";
const READS = "ws_note_reads"; // one row per pause note and login that has read it
const POLL_MS = 30000;
const FORGOTTEN_MIN = 12 * 60; // a timer running longer than this was most likely never stopped
const ACTIVE = ["Pending", "Checkup", "In Progress", "Quoting", "Ordered"];
const RECENT_DAYS = 14; // a car not worked on yet stays on the main list this long after it came in
const PAUSE_REASONS = ["Waiting for parts", "Waiting for customer approval", "Moved to another car", "Lunch / break", "End of day", "Work finished"];
const NOTIFY = [["reception", "🛎️ Reception"], ["owner", "👑 Owner"], ["parts", "🔩 Parts buyer"]];

// Who most likely needs to know, by pause reason. Only a starting choice: it can be changed before sending.
const SUGGEST = { "Waiting for parts": "parts", "Waiting for customer approval": "reception" };
const suggestFor = (note) => SUGGEST[Object.keys(SUGGEST).find((r) => (note || "").startsWith(r))] || "owner";
const realNote = (e) => (e?.note && e.note !== "manual" ? e.note : "");

const noteAt = (e) => e.note_at || e.ended_at;
const isMine = (e, me) => (e.note_by ? e.note_by === me.key : same(e.mechanic_name, me.name)); // older notes only have the mechanic's name

const pad = (n) => String(n).padStart(2, "0");
const clock = (min) => { const s = Math.max(0, Math.floor(min * 60)); return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`; };
const since = (ts) => new Date(ts).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
// Whole days since the car came in, by calendar date
const daysOpen = (dateIn, now) => {
  const [y, m, d] = String(dateIn || "").slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  const t = new Date(now);
  return Math.max(0, Math.round((Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) - Date.UTC(y, m - 1, d)) / 86400000));
};
const localDay = (ts) => new Date(ts).toLocaleDateString("en-CA"); // YYYY-MM-DD
const openText = (n) => (n === 0 ? "Opened today" : `${n} day${n === 1 ? "" : "s"} open`);
const LONG_OPEN_DAYS = 30; // shown in red from here on
const runMin = (e, now) => Math.max(0, (now - new Date(e.started_at).getTime()) / 60000);
const same = (a, b) => (a || "").trim().toLowerCase() === (b || "").trim().toLowerCase();

// The note left when a timer was paused. mode: "new" = this login has not read it yet, "read" = grey, "plain" = own note or read status not available.
function PauseNote({ e, mode, onRead, onMessage }) {
  const grey = mode === "read";
  return (
    <div style={{ marginTop: 10, padding: "10px 12px", borderRadius: 8, borderLeft: `4px solid ${grey ? "var(--border2)" : "var(--accent)"}`, background: grey ? "var(--surface2)" : "rgba(251,191,36,.22)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12, color: "var(--text2)" }}>
        <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>💬 {e.note_by_name || e.mechanic_name || "—"} · {since(noteAt(e))}</span>
        {mode === "new" && <span className="badge" style={{ background: "var(--red)", color: "var(--surface)", fontWeight: 800, padding: "2px 9px", flexShrink: 0 }}>{tk("wtNew")}</span>}
      </div>
      <div style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.4, margin: "4px 0 0", color: grey ? "var(--text2)" : "var(--text)", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{realNote(e)}</div>
      {(mode === "new" || onMessage) && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
          {mode === "new" && <button className="btn btn-ghost btn-sm" style={{ fontWeight: 700, background: "var(--surface)" }} onClick={onRead}>{tk("wtRead")}</button>}
          {onMessage && <button className="btn btn-ghost btn-sm" style={{ fontWeight: 700, background: "var(--surface)" }} onClick={onMessage}>💬 Message</button>}
        </div>
      )}
    </div>
  );
}

function Chips({ options, isOn, onPick }) {
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
      {options.map(([k, label]) => (
        <button key={k} type="button" className="btn btn-ghost btn-sm" aria-pressed={isOn(k)} onClick={() => onPick(k)}
          style={isOn(k) ? { borderColor: "var(--accent)", color: "var(--accent)", fontWeight: 700 } : undefined}>{label}</button>
      ))}
    </div>
  );
}

function StartModal({ job, full, pay, me, names, running, jobName, onSave, onClose }) {
  const [name, setName] = useState(job.assigned_to || job.mechanic || (me.role === "mechanic" ? me.name : ""));
  const [kind, setKind] = useState(() => defaultKind(full && hasStages(job), stageOf(job), job));
  const [busy, setBusy] = useState(false);
  const busyOn = running.filter((e) => same(e.mechanic_name, name) && name.trim());
  const already = busyOn.some((e) => e.job_id === job.id);
  const blocked = !!pay?.locked && kind === "repair"; // a check may always start
  return (
    <Overlay onClose={onClose} maxWidth={440}>
      <MHead title={`▶ Start work: ${job.vehicle_reg || "job"}`} onClose={onClose} />
      <FL label="Mechanic *" />
      <input className="inp" list="ws-timer-names" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" />
      <datalist id="ws-timer-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
      {full && hasStages(job) && <div style={{ marginTop: 12 }}><WorkKind value={kind} onChange={setKind} refit={"declined_at" in job} /></div>}
      {blocked && <p style={{ fontSize: 14, fontWeight: 700, padding: "10px 12px", borderRadius: 8, background: "rgba(251,191,36,.16)", marginBottom: 8 }}>{payLockText(pay)} {tk("plCheckOk")}</p>}
      {busyOn.length > 0 && (
        <p style={{ fontSize: 13, color: already ? "var(--red)" : "#b45309", marginTop: 8 }}>
          {already ? `${name.trim()} already has a timer running on this car.` : `${name.trim()} still has a timer running on ${busyOn.map((e) => jobName(e.job_id)).join(", ")}.`}
        </p>
      )}
      <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
        <button className="btn btn-ghost" style={{ flex: 1 }} onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" style={{ flex: 2 }} disabled={busy || !name.trim() || already || blocked}
          onClick={async () => { setBusy(true); if (!(await onSave(name.trim(), kind))) setBusy(false); }}>{busy ? "Starting…" : "▶ Start timer"}</button>
      </div>
    </Overlay>
  );
}

// One form for "Pause" (entry given) and "Memo / notify" (no entry; `about` is the earlier pause it is about).
function NoteModal({ job, car, entry, about, now, onSave, onClose }) {
  const forgotten = entry && runMin(entry, now) > FORGOTTEN_MIN;
  const [reason, setReason] = useState("");
  const [text, setText] = useState(about || "");
  const [to, setTo] = useState(about ? [suggestFor(about)] : []);
  const [h, setH] = useState("");
  const [m, setM] = useState("");
  const [busy, setBusy] = useState(false);
  const note = [reason, text.trim()].filter(Boolean).join(" – ");
  const typedMin = (+h || 0) * 60 + (+m || 0);
  const ready = entry ? (!forgotten || typedMin > 0) && (!to.length || note) : !!text.trim();
  return (
    <Overlay onClose={onClose} maxWidth={480}>
      <MHead title={`${entry ? "⏸ Pause" : about ? "💬 Send message" : "📝 Memo / notify"}: ${job?.vehicle_reg || "job"}`} onClose={onClose} />
      {forgotten && (
        <div style={{ background: "rgba(251,191,36,.15)", border: "1px solid rgba(251,191,36,.5)", borderRadius: 8, padding: "10px 12px", marginBottom: 14, fontSize: 13 }}>
          <div style={{ marginBottom: 8 }}>⚠️ This timer has been running since {since(entry.started_at)}. How long did {entry.mechanic_name || "the mechanic"} really work?</div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input className="inp" aria-label="Hours worked" type="number" min="0" inputMode="numeric" value={h} onChange={(e) => setH(e.target.value)} style={{ width: 76, textAlign: "center" }} /> h
            <input className="inp" aria-label="Minutes worked" type="number" min="0" max="59" inputMode="numeric" value={m} onChange={(e) => setM(e.target.value)} style={{ width: 76, textAlign: "center" }} /> min
          </div>
        </div>
      )}
      {entry && <><FL label="Why (optional)" /><Chips options={PAUSE_REASONS.map((r) => [r, r])} isOn={(k) => k === reason} onPick={(k) => setReason(k === reason ? "" : k)} /></>}
      <FL label={entry ? "Memo (optional)" : about ? "Message *" : "Memo *"} />
      <textarea className="inp" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Rear pads fitted, sensor still needed" style={{ marginBottom: 12 }} />
      <FL label={about ? "Send to" : "Notify (optional)"} />
      <Chips options={NOTIFY} isOn={(k) => to.includes(k)} onPick={(k) => setTo((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]))} />
      {entry && to.length > 0 && !note && <p style={{ fontSize: 12, color: "var(--red)", marginBottom: 8 }}>Choose a reason or type a memo so they know what it is about.</p>}
      {note && (
        <a className="btn btn-ghost btn-sm" style={{ marginBottom: 10, textDecoration: "none" }} target="_blank" rel="noreferrer"
          href={`https://wa.me/?text=${encodeURIComponent([[job?.vehicle_reg, car].filter(Boolean).join(" · "), note].filter(Boolean).join("\n"))}`}>📲 Also send by WhatsApp (choose the contact there)</a>
      )}
      <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
        <button className="btn btn-ghost" style={{ flex: 1 }} onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" style={{ flex: 2 }} disabled={busy || !ready}
          onClick={async () => { setBusy(true); if (!(await onSave({ note, to, minutes: forgotten ? typedMin : null }))) setBusy(false); }}>
          {busy ? "Saving…" : entry ? "⏸ Pause timer" : to.length ? (about ? "💬 Send message" : "Save & notify") : "💾 Save memo"}
        </button>
      </div>
    </Overlay>
  );
}

// An old job card whose car comes back: same card, day count starts again from the chosen date.
function ReuseModal({ job, days, now, onSave, onClose }) {
  const today = localDay(now);
  const earliest = localDay(now - (RECENT_DAYS - 1) * 86400000); // further back and it would still count as an older job
  const [date, setDate] = useState(today);
  const [busy, setBusy] = useState(false);
  const cameIn = String(job.date_in).slice(0, 10);
  const ok = date > cameIn && date >= earliest && date <= today;
  return (
    <Overlay onClose={onClose} maxWidth={440}>
      <MHead title={`🔄 Use again: ${job.vehicle_reg || "job"}`} onClose={onClose} />
      <p style={{ fontSize: 14, marginBottom: 12 }}>This job card came in on <b>{cameIn}</b> ({days} days ago). The days will be counted again from the new date, and the car goes back to the Current list.</p>
      <FL label="New date in *" />
      <input className="inp" type="date" aria-label="New date in" value={date} min={earliest} max={today} onChange={(e) => setDate(e.target.value)} />
      {!ok && <p style={{ fontSize: 12, color: "var(--red)", marginTop: 6 }}>Choose a date from {earliest} up to today.</p>}
      <p style={{ fontSize: 13, color: "var(--text2)", marginTop: 12 }}>Quotes, photos, parts and messages all stay on the card. The old date is saved as a memo.</p>
      <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
        <button className="btn btn-ghost" style={{ flex: 1 }} onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" style={{ flex: 2 }} disabled={busy || !ok}
          onClick={async () => { setBusy(true); if (!(await onSave(date))) setBusy(false); }}>{busy ? "Saving…" : "🔄 Restart day count"}</button>
      </div>
    </Overlay>
  );
}

export function WorkTimerPage({ wsId, jobs = [], wsVehicles = [], me, wsLocked, modelOf, statusOf, full = false, payOf, onOpenJob, onMoveStage, onRefresh }) {
  const [entries, setEntries] = useState([]);
  const [state, setState] = useState("loading"); // loading | ok | missing | failed
  const [now, setNow] = useState(() => Date.now());
  const [filter, setFilter] = useState("current");
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState(null); // {type:"start"|"note"|"reuse", job, entry, about, days}

  const [reads, setReads] = useState(null); // Set of note ids this login has read; null while unknown or before the table exists
  const [photos, setPhotos] = useState(null); // photos of one car, shown large

  const userKey = me?.key;
  const reload = useCallback(async () => {
    if (!wsId) return;
    // Loaded before the notes are shown, so a read note never flashes up as NEW
    if (userKey) {
      const rd = await api.getFirst(READS, `workshop_id=eq.${encodeURIComponent(wsId)}&user_key=eq.${encodeURIComponent(userKey)}&select=entry_id&order=read_at.desc`, 1000).catch(() => null);
      // Added to what is known already: a note just marked here may not be in this answer yet
      if (Array.isArray(rd)) setReads((p) => new Set([...(p || []), ...rd.map((r) => r.entry_id)]));
    }
    const res = await api.getFirst(TABLE, `workshop_id=eq.${encodeURIComponent(wsId)}&order=started_at.desc`, 1000).catch((e) => ({ message: e.message }));
    if (Array.isArray(res)) { setEntries(res); setState("ok"); }
    else setState(isMissingTable(res) ? "missing" : "failed");
  }, [wsId, userKey]);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) reload(); }, POLL_MS); return () => clearInterval(t); }, [reload]);
  const running = entries.filter((e) => !e.ended_at);
  useEffect(() => {
    if (!running.length) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running.length]);

  if (!wsId || !me) return <div className="card" style={{ padding: 24, textAlign: "center", color: "var(--text3)" }}>Choose a workshop first to see its work timers.</div>;
  if (state === "missing") return <SetupNotice what="Work Timer" />;

  const carOf = (job) => [job.vehicle_make, modelOf(job)].filter(Boolean).join(" ");
  const vehById = Object.fromEntries(wsVehicles.map((v) => [v.id, v]));
  const photosOf = (job) => carPhotos(vehById[job.workshop_vehicle_id]);
  const isUnread = (e) => !!reads && !!e.ended_at && !!realNote(e) && !isMine(e, me) && !reads.has(e.id);
  const byJob = {};
  entries.forEach((e) => { (byJob[e.job_id] ||= []).push(e); });
  const jobName = (id) => jobs.find((j) => j.id === id)?.vehicle_reg || "another car";
  const recentFrom = new Date(now - RECENT_DAYS * 86400000).toISOString().slice(0, 10);
  const rows = jobs
    .filter((j) => ACTIVE.includes(j.status) || running.some((e) => e.job_id === j.id))
    .map((job) => {
      const list = byJob[job.id] || [];
      const run = list.filter((e) => !e.ended_at);
      // Main list: being worked on, paused, marked In Progress, or just arrived. Problem jobs and older ones are kept off it.
      const current = run.length > 0 || (!job.is_problem && !job.is_cancelled && (list.length > 0 || job.status === "In Progress" || String(job.date_in || "") >= recentFrom));
      return { job, current, list, run, unread: job.is_cancelled ? [] : list.filter(isUnread), kind: run.length ? "working" : list.length ? "paused" : "new", last: list.find((e) => e.ended_at), total: list.reduce((s, e) => s + (e.ended_at ? +e.minutes || 0 : runMin(e, now)), 0) };
    });
  const isOlder = (r) => !r.current && !r.job.is_problem && !r.job.is_cancelled;
  const q = search.trim().toLowerCase();
  const order = { working: 0, paused: 1, new: 2 };
  const shown = rows
    // A search looks through every open job, whatever filter is chosen
    .filter((r) => (q ? true : filter === "unread" ? r.unread.length > 0 : filter === "older" ? isOlder(r) : r.current && (filter === "current" || r.kind === filter)))
    .filter((r) => !q || [r.job.vehicle_reg, r.job.customer_name, r.job.vehicle_make, modelOf(r.job), r.job.assigned_to, ...r.list.map((e) => e.mechanic_name)].some((v) => String(v || "").toLowerCase().includes(q)))
    // Cards with an unread note first. Then working, then paused, then not started. Most time worked first; with no time yet, jobs marked In Progress first.
    .sort((a, b) => (b.unread.length > 0) - (a.unread.length > 0) || order[a.kind] - order[b.kind] || Math.round(b.total) - Math.round(a.total)
      || (b.job.status === "In Progress") - (a.job.status === "In Progress") || String(b.job.date_in || "").localeCompare(String(a.job.date_in || "")));
  const count = (k) => rows.filter((r) => r.current && r.kind === k).length;
  const names = [...new Set([...jobs.map((j) => j.assigned_to), ...entries.map((e) => e.mechanic_name)].filter(Boolean))];

  const markRead = async (e) => {
    setReads((p) => new Set([...(p || []), e.id]));
    const res = await api.upsert(READS, { entry_id: e.id, user_key: userKey, workshop_id: String(wsId), read_at: new Date().toISOString() }).catch((err) => ({ message: err.message }));
    if (isDbError(res)) {
      setReads((p) => new Set([...(p || [])].filter((id) => id !== e.id)));
      alert(`${tk("wtReadFail")}: ${res.message || res.code}`);
    }
  };
  const start = async (job, name, kind) => {
    const res = await api.insert(TABLE, { id: makeId("TE"), workshop_id: String(wsId), job_id: job.id, mechanic_name: name, started_at: new Date().toISOString(), ...(hasStages(job) ? { kind } : {}) }).catch((e) => ({ message: e.message }));
    if (isPayLock(res)) { alert(tk("plBlocked")); onRefresh?.(); return false; }
    if (isDbError(res)) { alert("Could not start the timer: " + (res.message || res.code)); return false; }
    setModal(null); setNow(Date.now());
    await reload();
    if (kind !== "refit") await onMoveStage?.(job.id, kind === "check" ? "checking" : "repair", true);
    return true;
  };
  const reuse = async (job, date) => {
    const res = await api.patch("workshop_jobs", "id", job.id, { date_in: date }).catch((e) => ({ message: e.message }));
    if (isDbError(res)) { alert("Could not restart the day count: " + (res.message || res.code)); return false; }
    const old = String(job.date_in).slice(0, 10);
    try {
      await sendJobMessage({ wsId, jobId: job.id, me, to: "memo", body: `🔄 Job card used again from ${date}. It first came in on ${old}.` });
    } catch (e) {
      alert(`The day count is restarted, but the old date (${old}) could not be saved as a memo: ${e.message}`);
    }
    setFilter("current"); setSearch(""); setModal(null);
    await onRefresh?.();
    return true;
  };
  const save = async (job, entry, { note, to, minutes }) => {
    if (entry) {
      const startMs = new Date(entry.started_at).getTime();
      const end = minutes ? startMs + minutes * 60000 : Date.now();
      // tolerantWrite: the timer still pauses on a database that has no note_by columns yet
      const res = await tolerantWrite((d) => api.patch(TABLE, "id", entry.id, d), {
        ended_at: new Date(end).toISOString(), minutes: Math.round((end - startMs) / 6000) / 10, note: note || null,
        ...(note ? { note_by: me.key, note_by_name: me.name, note_at: new Date().toISOString() } : {}),
      }).catch((e) => ({ message: e.message }));
      if (isDbError(res)) { alert("Could not pause the timer: " + (res.message || res.code)); return false; }
    }
    try {
      for (const t of to.length ? to : entry ? [] : ["memo"]) {
        await sendJobMessage({ wsId, jobId: entry?.job_id || job.id, me, to: t, body: `${entry ? `⏸ ${entry.mechanic_name || "Work"} paused: ` : ""}${note}` });
      }
    } catch (e) {
      alert((entry ? "The timer is paused, but the message was not sent: " : "Could not save: ") + e.message);
      if (!entry) return false;
    }
    setModal(null);
    await reload();
    return true;
  };

  const TONE = { working: ["var(--green)", "● Working"], paused: ["#b45309", "⏸ Paused"], new: ["var(--text3)", "Not started"] };

  return (
    <div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
        {[["current", "Current", rows.filter((r) => r.current).length], ["working", "● Working", count("working")], ["paused", "⏸ Paused", count("paused")], ["new", "Not started", count("new")], ["older", "Older", rows.filter(isOlder).length], ...(reads ? [["unread", tk("wtUnread"), rows.filter((r) => r.unread.length).length]] : [])].map(([k, label, n]) => (
          <button key={k} className="btn btn-ghost btn-sm" aria-pressed={filter === k} onClick={() => setFilter(k)}
            style={{ fontWeight: 700, borderColor: filter === k ? "var(--accent)" : undefined, color: filter === k ? "var(--accent)" : undefined }}>{label} {n}</button>
        ))}
        <button className="btn btn-ghost btn-sm" onClick={() => { reload(); onRefresh?.(); }} title="Refresh">↻</button>
      </div>
      <input className="inp" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="🔍 Registration, customer or mechanic" style={{ marginBottom: 14, maxWidth: 420 }} />
      {state === "failed" && <p style={{ color: "var(--red)", fontSize: 13, marginBottom: 10 }}>Could not load the timers. Check the connection and press ↻.</p>}
      {state === "loading" && <p style={{ color: "var(--text3)", fontSize: 13 }}>Loading…</p>}
      {state === "ok" && shown.length === 0 && <div className="card" style={{ padding: 24, textAlign: "center", color: "var(--text3)" }}>{filter === "unread" && !q ? tk("wtNoUnread") : "No jobs here."}</div>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(min(100%,320px),1fr))", gap: 12 }}>
        {state !== "loading" && shown.map(({ job, list, run, unread, kind, last, total }) => {
          const pics = photosOf(job);
          const st = statusOf(job);
          const days = daysOpen(job.date_in, now);
          return (
            <div key={job.id} className="card" style={{ padding: 14, borderLeft: `3px solid ${TONE[kind][0]}` }}>
              <div style={{ display: "flex", gap: 12 }}>
              <button type="button" disabled={!pics.length} onClick={() => setPhotos(pics)} aria-label={pics.length ? `Photos of ${job.vehicle_reg || "this car"}` : "No photo"}
                style={{ width: 96, height: 72, flexShrink: 0, padding: 0, border: "none", borderRadius: 8, overflow: "hidden", background: "var(--surface2)", cursor: pics.length ? "zoom-in" : "default", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 28 }}>
                {pics.length ? <DriveImg key={pics[0]} url={pics[0]} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} /> : <span style={{ opacity: 0.4 }}>🚗</span>}
              </button>
              <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
                <b style={{ fontSize: 16, fontFamily: "DM Mono,monospace" }}>{job.vehicle_reg || "—"}</b>
                <span style={{ fontSize: 12, fontWeight: 700, color: TONE[kind][0], whiteSpace: "nowrap" }}>{TONE[kind][1]}</span>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "5px 0" }}>
                <span className="badge" title="Job card status" style={{ background: st.bg, color: "var(--text)", padding: "2px 9px" }}>{st.label}</span>
                {days !== null && <span className="badge" title={`Came in ${job.date_in}`} style={{ background: "var(--surface2)", color: days >= LONG_OPEN_DAYS ? "var(--red)" : "var(--text2)", padding: "2px 9px" }}>📅 {openText(days)}</span>}
              </div>
              <div style={{ fontSize: 13, color: "var(--text2)" }}>{[job.customer_name, carOf(job)].filter(Boolean).join(" · ")}</div>
              {job.complaint && <div style={{ fontSize: 13, marginTop: 4, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{job.complaint}</div>}
              </div>
              </div>

              {run.map((e) => {
                const min = runMin(e, now), forgot = min > FORGOTTEN_MIN;
                return (
                  <div key={e.id} style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10, padding: "8px 10px", borderRadius: 8, background: forgot ? "rgba(251,191,36,.15)" : "rgba(52,211,153,.12)" }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 700 }}>👷 {e.mechanic_name || "—"}{e.kind ? ` · ${tk(`tmKind_${e.kind}`)}` : ""}</div>
                      {forgot
                        ? <div style={{ fontSize: 12, color: "#b45309" }}>⚠️ Running since {since(e.started_at)}. Forgot to stop?</div>
                        : <div style={{ fontFamily: "Rajdhani,sans-serif", fontWeight: 700, fontSize: 24, lineHeight: 1.1, fontVariantNumeric: "tabular-nums" }}>{clock(min)}</div>}
                    </div>
                    {!wsLocked && <button className="btn btn-ghost btn-sm" style={{ fontWeight: 700 }} onClick={() => setModal({ type: "note", job, entry: e })}>⏸ Pause</button>}
                  </div>
                );
              })}
              {/* The note of the last pause, plus every unread note, also when work has started again */}
              {list.filter((e) => unread.includes(e) || (kind === "paused" && e === last && realNote(e))).map((e) => (
                <PauseNote key={e.id} e={e} mode={isUnread(e) ? "new" : reads?.has(e.id) ? "read" : "plain"} onRead={() => markRead(e)}
                  onMessage={wsLocked ? null : () => setModal({ type: "note", job, about: realNote(e) })} />
              ))}
              {kind === "paused" && last && (
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10, padding: "8px 10px", borderRadius: 8, background: "var(--surface2)" }}>
                  <div style={{ flex: 1, minWidth: 0, fontSize: 12, color: "var(--text2)" }}>
                    {last.mechanic_name || "—"}, stopped {since(last.ended_at)}
                  </div>
                </div>
              )}
              {list.length > 0 && !run.some((e) => runMin(e, now) > FORGOTTEN_MIN) && <div style={{ fontSize: 12, color: "var(--text3)", marginTop: 6 }}>Total worked: <b>{fmtDur(total)}</b>{["check", "repair", "refit"].map((k) => [k, list.filter((e) => e.kind === k).reduce((s, e) => s + (e.ended_at ? +e.minutes || 0 : runMin(e, now)), 0)]).filter(([, m]) => m > 0).map(([k, m]) => ` · ${tk(`tmKind_${k}`)} ${fmtDur(m)}`).join("")}</div>}

              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 12 }}>
                {!wsLocked && !job.is_cancelled && <button className={`btn btn-sm ${run.length ? "btn-ghost" : "btn-primary"}`} style={{ flex: "1 1 auto" }} onClick={() => setModal({ type: "start", job })}>{run.length ? "+ Mechanic" : list.length ? "▶ Resume" : "▶ Start"}</button>}
                {!wsLocked && <button className="btn btn-ghost btn-sm" style={{ flex: "1 1 auto" }} onClick={() => setModal({ type: "note", job })}>📝 Memo / notify</button>}
                {!wsLocked && !run.length && !job.is_cancelled && !job.is_problem && days > RECENT_DAYS && <button className="btn btn-ghost btn-sm" style={{ flex: "1 1 auto" }} title="The car is back: count the days again from a new date" onClick={() => setModal({ type: "reuse", job, days })}>🔄 Use again</button>}
                <button className="btn btn-ghost btn-sm" style={{ flex: "1 1 auto" }} onClick={() => onOpenJob(job)}>Open job</button>
              </div>
            </div>
          );
        })}
      </div>

      {modal?.type === "start" && <StartModal job={modal.job} pay={payOf?.(modal.job)} full={full} me={me} names={names} running={running} jobName={jobName} onSave={(name, kind) => start(modal.job, name, kind)} onClose={() => setModal(null)} />}
      {modal?.type === "note" && <NoteModal job={modal.job} car={carOf(modal.job)} entry={modal.entry} about={modal.about} now={now} onSave={(v) => save(modal.job, modal.entry, v)} onClose={() => setModal(null)} />}
      {modal?.type === "reuse" && <ReuseModal job={modal.job} days={modal.days} now={now} onSave={(date) => reuse(modal.job, date)} onClose={() => setModal(null)} />}
      {photos && <ImgLightbox urls={photos} onClose={() => setPhotos(null)} />}
    </div>
  );
}
