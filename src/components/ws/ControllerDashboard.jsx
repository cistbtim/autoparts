import { useCallback, useEffect, useMemo, useState } from "react";
import { FL, ImgLightbox, MHead, Overlay } from "../shared.jsx";
import { api } from "../../lib/api.js";
import { tk } from "../../lib/i18n.js";
import { JOB_MSG_TABLE, isForMe, sendJobMessage } from "../../lib/jobMessages.js";
import { STAGES, stageLabelKey, stageOf } from "../../lib/jobStages.js";
import { CarThumb } from "./CarThumb.jsx";
import { MessageRow } from "./JobMessages.jsx";
import { carPhotos, isDbError } from "./wsUtil.js";

const STUCK_DAYS = 3;
const AGES = [["a", STUCK_DAYS, 14], ["b", 15, 60], ["c", 61, Infinity]]; // groups in the "no update" list
const QUICK = ["work", "parts", "cust", "test", "ready"];
const SEND_TO = ["memo", "reception", "parts", "owner", "mechanic"];
const card = { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, padding: 12 };
const plain = { padding: 0, border: "none", background: "none", fontFamily: "inherit", cursor: "pointer" };

const ymd = (v) => String(v || "").slice(0, 10);
const localDay = (ts) => new Date(ts).toLocaleDateString("en-CA"); // YYYY-MM-DD
// Whole calendar days from one YYYY-MM-DD to another; null when a date is missing
const dayDiff = (from, to) => { const n = Math.round((Date.parse(ymd(to)) - Date.parse(ymd(from))) / 864e5); return Number.isNaN(n) ? null : n; };
const addDays = (day, n) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);
const mechOf = (job) => (job.assigned_to || job.mechanic || "").trim();
const agoText = (n) => (n <= 0 ? tk("edToday") : tk("cdAgo").replace("{n}", n));

const EMPTY = { messages: [], entries: [], backfilled: [], contacts: [] };

// Set the mechanic, the promised date and a short note for one job, all in one place
function UpdateModal({ job, names, today, onSave, onClose }) {
  const [mech, setMech] = useState(mechOf(job));
  const [due, setDue] = useState(ymd(job.due_date));
  const [note, setNote] = useState("");
  const [to, setTo] = useState("memo");
  const [busy, setBusy] = useState(false);
  const changed = mech.trim() !== mechOf(job) || due !== ymd(job.due_date) || !!note.trim();
  const chips = (list) => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, margin: "8px 0 16px" }}>
      {list.map(([key, label, on, pick]) => (
        <button key={key} type="button" className="btn btn-ghost btn-sm" aria-pressed={on} onClick={pick}
          style={on ? { borderColor: "var(--accent)", color: "var(--accent)", fontWeight: 700 } : undefined}>{label}</button>
      ))}
    </div>
  );
  const dates = [[0, tk("edToday")], [1, tk("cdTomorrow")], [3, tk("cdPlus").replace("{n}", 3)], [7, tk("cdPlus").replace("{n}", 7)]].map(([n, label]) => [n, label, addDays(today, n)]);
  return (
    <Overlay onClose={onClose} maxWidth={520}>
      <MHead title={`✏️ ${job.vehicle_reg || job.id}`} sub={[job.customer_name, job.vehicle_make, job.vehicle_model].filter(Boolean).join(" · ")} onClose={onClose} />
      <FL label={tk("cdMechanic")} />
      <input className="inp" value={mech} aria-label={tk("cdMechanic")} placeholder={tk("cdMechPh")} onChange={(e) => setMech(e.target.value)} />
      {chips(names.map((n) => [n, n, n === mech.trim(), () => setMech(n)]))}
      <FL label={tk("cdPromised")} />
      <input className="inp" type="date" value={due} aria-label={tk("cdPromised")} onChange={(e) => setDue(e.target.value)} />
      {chips([...dates.map(([n, label, day]) => [n, label, due === day, () => setDue(day)]), ...(due ? [["x", tk("cdClear"), false, () => setDue("")]] : [])])}
      <FL label={tk("cdNote")} />
      <textarea className="inp" rows={2} value={note} aria-label={tk("cdNote")} placeholder={tk("cdNotePh")} onChange={(e) => setNote(e.target.value)} />
      {chips(QUICK.map((k) => [k, tk(`cdQ_${k}`), note === tk(`cdQ_${k}`), () => setNote(tk(`cdQ_${k}`))]))}
      {note.trim() && <>
        <FL label={tk("cdSendTo")} />
        <select className="inp" value={to} aria-label={tk("cdSendTo")} onChange={(e) => setTo(e.target.value)}>
          {SEND_TO.map((k) => <option key={k} value={k}>{tk(`cdTo_${k}`)}</option>)}
        </select>
      </>}
      <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
        <button type="button" className="btn btn-ghost" style={{ flex: 1 }} onClick={onClose}>{tk("cdCancel")}</button>
        <button type="button" className="btn btn-primary" style={{ flex: 2 }} disabled={busy || !changed}
          onClick={async () => { setBusy(true); if (!(await onSave({ mech: mech.trim(), due, note: note.trim(), to }))) setBusy(false); }}>{tk(busy ? "cdSaving" : "cdSave")}</button>
      </div>
    </Overlay>
  );
}

// The job controller's start page: which jobs need following up. No prices here: this login never sees money.
export function ControllerDashboard({ view, setView, jobs, wsVehicles, loading, invoices, full, wsId, me, today, wsLocked, onOpenJob, onRefresh }) {
  const [stage, setStage] = useState("");
  const [age, setAge] = useState("");
  const [busy, setBusy] = useState(false);
  const [photos, setPhotos] = useState(null); // photos of one car, shown large
  const [editing, setEditing] = useState(null); // job being updated
  const [x, setX] = useState(EMPTY);
  const [state, setState] = useState("loading"); // loading | ok | failed

  const reload = useCallback(async () => {
    const ws = `workshop_id=eq.${encodeURIComponent(wsId)}`;
    const get = (table, query) => api.getFirst(table, `${ws}&${query}`, 1000).catch(() => null);
    const [messages, entries, log, contacts] = await Promise.all([
      get(JOB_MSG_TABLE, "order=created_at.desc"),
      get("ws_time_entries", "order=started_at.desc"),
      get("ws_job_stage_log", "left_at=is.null&backfilled=is.true&select=job_id,backfilled"),
      get("workshop_contacts", "select=name,role"),
    ]);
    // Messages and timers are needed for the counts. The stage log and contacts only add detail, so the page works without them.
    const ok = Array.isArray(messages) && Array.isArray(entries), list = (v) => (Array.isArray(v) ? v : []);
    if (ok) setX({ messages, entries, backfilled: list(log).filter((r) => r.backfilled).map((r) => r.job_id), contacts: list(contacts) });
    setState(ok ? "ok" : "failed");
  }, [wsId]);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden) { reload(); onRefresh(); } }, 60000);
    return () => clearInterval(id);
  }, [reload, onRefresh]);

  const d = useMemo(() => {
    const billed = new Set(invoices.map((i) => i.job_id)), backfilled = new Set(x.backfilled);
    const note = new Map(), touched = new Map(), working = new Map();
    const touch = (id, ts) => { const t = new Date(ts || 0).getTime(); if (t > (touched.get(id) || 0)) touched.set(id, t); };
    x.messages.forEach((m) => { if (!note.has(m.job_id)) note.set(m.job_id, m); touch(m.job_id, m.created_at); });
    x.entries.forEach((e) => {
      touch(e.job_id, e.ended_at || e.started_at);
      if (!e.ended_at) working.set(e.job_id, [...(working.get(e.job_id) || []), e.mechanic_name || "—"]);
    });
    const info = (job) => {
      // The stage date of older cards is only the day stages were switched on, so it does not count as an update
      if (job.stage_since && !backfilled.has(job.id)) touch(job.id, job.stage_since);
      const last = touched.has(job.id) ? localDay(touched.get(job.id)) : ymd(job.date_in || job.created_at);
      return { job, idle: dayDiff(last, today) ?? 0, here: dayDiff(job.date_in, today), late: job.due_date ? dayDiff(job.due_date, today) : null, note: note.get(job.id), working: working.get(job.id) || [] };
    };
    const newest = (a, b) => ymd(b.job.date_in).localeCompare(ymd(a.job.date_in));
    const open = jobs.filter((j) => !j.is_cancelled && stageOf(j) !== "done" && !billed.has(j.id)).map(info).sort(newest);
    return {
      open,
      due: open.filter((r) => r.late !== null && r.late >= 0).sort((a, b) => b.late - a.late),
      stuck: open.filter((r) => r.idle >= STUCK_DAYS && !r.working.length).sort((a, b) => a.idle - b.idle),
      nomech: open.filter((r) => !mechOf(r.job) && !r.working.length),
      problem: jobs.filter((j) => j.is_problem && !j.is_cancelled).map(info).sort(newest),
    };
  }, [jobs, invoices, x, today]);

  const mine = x.messages.filter((m) => !m.done_at && m.to_role !== "memo" && isForMe(m, me));
  const late = d.due.filter((r) => r.late > 0).length;
  const tiles = [
    ["open", "🔧", "edOpen", d.open.length, ""],
    ["msgs", "💬", "cdMsgs", mine.length, ""],
    ["due", "⏰", "cdDue", d.due.length, late ? tk("cdDueNote").replace("{n}", late) : ""],
    ["stuck", "🐌", "cdStuck", d.stuck.length, ""],
    ["nomech", "👤", "cdNoMech", d.nomech.length, ""],
    ["problem", "⚠️", "cdProblem", d.problem.length, ""],
  ];
  const needsExtra = (key) => (key === "msgs" || key === "stuck") && state !== "ok"; // counts not known yet
  const EMPTY_TEXT = { open: "edNoOpen", due: "cdNoDue", stuck: "cdNoStuck", nomech: "cdNoNoMech", problem: "cdNoProblem", msgs: "cdNoMsgs" };

  const stages = STAGES.map((s) => ({ key: s.key, label: tk(stageLabelKey(s.key, full)), n: d.open.filter((r) => stageOf(r.job) === s.key).length })).filter((s) => s.n);
  const inAge = (r, key) => { const a = AGES.find((g) => g[0] === key); return !a || (r.idle >= a[1] && r.idle <= a[2]); };
  const ages = AGES.map(([key, a, b]) => ({ key, label: b === Infinity ? tk("cdOver").replace("{n}", a - 1) : tk("cdDays").replace("{a}", a).replace("{b}", b), n: d.stuck.filter((r) => inAge(r, key)).length })).filter((g) => g.n);
  const [groups, chosen, choose] = view === "open" ? [stages, stage, setStage] : view === "stuck" ? [ages, age, setAge] : [[], "", null];
  const picked = groups.some((g) => g.key === chosen) ? chosen : "";
  const list = view === "msgs" ? [] : d[view].filter((r) => !picked || (view === "open" ? stageOf(r.job) === picked : inAge(r, picked)));

  const jobById = useMemo(() => new Map(jobs.map((j) => [j.id, j])), [jobs]);
  const vehById = useMemo(() => new Map(wsVehicles.map((v) => [v.id, v])), [wsVehicles]);
  const names = useMemo(() => [...new Set([...x.contacts.map((c) => c.name), ...jobs.map(mechOf), ...x.entries.map((e) => e.mechanic_name)].map((n) => (n || "").trim()).filter(Boolean))].slice(0, 12), [x, jobs]);

  const refresh = async () => { setBusy(true); try { await Promise.all([reload(), onRefresh()]); } finally { setBusy(false); } };
  const save = async (job, { mech, due, note, to }) => {
    const patch = {}, lines = [];
    if (mech !== mechOf(job)) { patch.assigned_to = mech || null; if (!mech) patch.mechanic = null; lines.push(`👤 ${tk("cdMechanic")}: ${mech || "—"}`); }
    if (due !== ymd(job.due_date)) { patch.due_date = due || null; lines.push(`📅 ${tk("cdPromised")}: ${due || "—"}`); }
    if (lines.length) {
      const res = await api.patch("workshop_jobs", "id", job.id, patch).catch((e) => ({ message: e.message }));
      if (isDbError(res)) { alert(`${tk("cdSaveFail")}: ${res.message || res.code}`); return false; }
    }
    try {
      await sendJobMessage({ wsId, jobId: job.id, me, to: note ? to : "memo", body: [note, ...lines].filter(Boolean).join("\n") });
    } catch (e) {
      alert(`${tk(lines.length ? "cdNoteFail" : "cdSaveFail")}: ${e.message}`);
      if (!lines.length) return false;
    }
    setEditing(null);
    await refresh();
    return true;
  };

  const tag = (text, tone) => <span style={{ fontSize: 12, fontWeight: 700, padding: "2px 8px", borderRadius: 6, background: "var(--surface2)", color: tone || "var(--text2)" }}>{text}</span>;
  const row = ({ job, idle, here, late: over, note, working }) => {
    const pics = carPhotos(vehById.get(job.workshop_vehicle_id)), car = job.vehicle_reg || job.id;
    return (
      <div key={job.id} style={{ ...card, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
        {pics.length
          ? <button type="button" style={{ ...plain, display: "flex" }} aria-label={tk("edPhotos").replace("{car}", car)} onClick={() => setPhotos(pics)}><CarThumb url={pics[0]} /></button>
          : <CarThumb />}
        <button type="button" onClick={() => onOpenJob(job)} style={{ ...plain, flex: "1 1 200px", minWidth: 0, minHeight: 54, textAlign: "left", color: "var(--text)" }}>
          <b style={{ fontSize: 14 }}>{car}</b>
          <span style={{ fontSize: 12, color: "var(--text2)" }}> · {[job.customer_name, [job.vehicle_make, job.vehicle_model].filter(Boolean).join(" ")].filter(Boolean).join(" · ")}</span>
          <span style={{ display: "block", fontSize: 12, color: "var(--text2)", margin: "4px 0", overflowWrap: "anywhere" }}>
            {job.is_problem ? "⚠️ " : ""}{[tk(stageLabelKey(stageOf(job), full)), here === null ? "" : tk("cdInShop").replace("{n}", here), (job.complaint || "").trim().slice(0, 90)].filter(Boolean).join(" · ")}
          </span>
          <span style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {working.length > 0 && tag(`● ${tk("cdWorking").replace("{names}", working.join(", "))}`, "var(--green)")}
            {mechOf(job) ? tag(`👤 ${mechOf(job)}`) : !working.length && tag(`👤 ${tk("cdNoMech")}`, "var(--red)")}
            {over === null ? tag(`📅 ${tk("cdNoDate")}`, "var(--text3)") : tag(`📅 ${tk("cdDueOn").replace("{date}", ymd(job.due_date))}${over > 0 ? ` · ${tk("cdLate").replace("{n}", over)}` : ""}`, over >= 0 ? "var(--red)" : undefined)}
          </span>
          {state === "ok" && <span style={{ display: "block", fontSize: 12, color: "var(--text3)", marginTop: 4, overflowWrap: "anywhere" }}>
            {tk("cdLast").replace("{when}", agoText(idle))}{note ? `: ${note.body.replace(/\n/g, " · ").slice(0, 140)}` : ""}
          </span>}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" style={{ marginLeft: "auto" }} disabled={wsLocked} aria-label={`${tk("cdUpdate")} ${car}`} onClick={() => setEditing(job)}>✏️ {tk("cdUpdate")}</button>
      </div>
    );
  };
  const empty = (key) => <div style={{ ...card, padding: 24, textAlign: "center", color: "var(--text3)" }}>{tk(key)}</div>;

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(max(150px,30%),1fr))", gap: 12, marginBottom: 16 }}>
        {tiles.map(([key, icon, label, n, sub]) => (
          <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}
            style={{ ...card, display: "flex", flexDirection: "column", textAlign: "left", color: "var(--text)", cursor: "pointer", fontFamily: "inherit", borderColor: view === key ? "var(--accent)" : "var(--border)" }}>
            <span style={{ flex: 1, fontSize: 12, fontWeight: 700, color: "var(--text2)" }}>{icon} {tk(label)}</span>
            <span style={{ display: "block", fontFamily: "Rajdhani,sans-serif", fontWeight: 700, fontSize: 28, lineHeight: 1.2 }}>{(loading && !jobs.length) || needsExtra(key) ? "…" : n}</span>
            <span style={{ display: "block", fontSize: 12, color: "var(--red)", minHeight: 16 }}>{sub}</span>
          </button>
        ))}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
        <h2 style={{ flex: 1, margin: 0, fontSize: 16 }}>{tk(tiles.find((t) => t[0] === view)[2])}</h2>
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={refresh}>🔄 {tk("edRefresh")}</button>
      </div>
      {state === "failed" && <p style={{ fontSize: 13, color: "var(--red)", marginBottom: 12 }}>{tk("cdLoadFail")}</p>}

      {groups.length > 1 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
          {[{ key: "", label: tk("edAll"), n: d[view].length }, ...groups].map((g) => (
            <button key={g.key || "all"} type="button" className="btn btn-ghost btn-sm" aria-pressed={picked === g.key} onClick={() => choose(g.key)}
              style={picked === g.key ? { borderColor: "var(--accent)", color: "var(--accent)", fontWeight: 700 } : undefined}>{g.label} {g.n}</button>
          ))}
        </div>
      )}

      {view === "msgs" && mine.map((m) => <MessageRow key={m.id} m={m} me={me} job={jobById.get(m.job_id)} onOpenJob={onOpenJob} onChanged={reload} />)}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {!needsExtra(view) && list.map(row)}
        {(loading && !jobs.length) || (needsExtra(view) && state === "loading") ? empty("edLoading") : !needsExtra(view) && !(view === "msgs" ? mine : list).length && empty(EMPTY_TEXT[view])}
      </div>

      {editing && <UpdateModal key={editing.id} job={editing} names={names} today={today} onSave={(v) => save(editing, v)} onClose={() => setEditing(null)} />}
      {photos && <ImgLightbox urls={photos} onClose={() => setPhotos(null)} />}
    </div>
  );
}
