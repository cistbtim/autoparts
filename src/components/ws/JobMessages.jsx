import { useCallback, useEffect, useMemo, useState } from "react";
import { Overlay, MHead, FL } from "../shared.jsx";
import { api } from "../../lib/api.js";
import { useBackupPoll, useLiveMessages } from "../../lib/live.js";
import { tk } from "../../lib/i18n.js";
import { JOB_MSG_TABLE as TABLE, isAuto, isForMe, messageText, sendJobMessage } from "../../lib/jobMessages.js";
import { stageLabelKey } from "../../lib/jobStages.js";
import { SetupNotice } from "./wsSetup.jsx";
import { isDbError, isMissingTable } from "./wsUtil.js";

const POLL_MS = 60000; // backup only, while live updates work

// Who a message can be sent to. These are jobs in the workshop, not separate logins:
// the owner and manager logins also see what is meant for reception and the parts buyer.
const TARGETS = [
  ["reception", "🛎️"], ["estimator", "🧮"], ["parts", "🔩"], ["owner", "👑"], ["controller", "📋"], ["mechanic", "🔧"], ["all", "👥"], ["memo", "📝"],
];
const targetLabel = (k) => { const x = TARGETS.find(([id]) => id === k); return x ? `${x[1]} ${tk(`cdTo_${k}`)}` : k; };
const ROLE_LABEL = { main: "Owner", manager: "Manager", estimator: "Estimator", controller: "Job controller", mechanic: "Mechanic" };
const REPLY_TO = { main: "owner", manager: "reception", estimator: "estimator", controller: "controller", mechanic: "mechanic" };

const when = (ts) => new Date(ts).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// Loads messages now, when someone writes one (live updates), and on a timer as backup.
function useMessages(query, jobId) {
  const [rows, setRows] = useState([]);
  const [missing, setMissing] = useState(false);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    if (!query) { setRows([]); return; }
    const res = await api.getFirst(TABLE, query, 300).catch((e) => ({ message: e.message }));
    if (Array.isArray(res)) { setRows(res); setMissing(false); setFailed(false); }
    else if (isMissingTable(res)) setMissing(true);
    else setFailed(true);
  }, [query]);
  useEffect(() => { reload(); }, [reload]);
  useLiveMessages(jobId, reload);
  useBackupPoll(reload, POLL_MS, { on: !missing });
  return { rows, missing, failed, reload };
}

async function markDone(m, me, done) {
  const res = await api.patch(TABLE, "id", m.id, { done_at: done ? new Date().toISOString() : null, done_by: done ? me.name : null });
  if (isDbError(res)) throw new Error(res.message || "Could not update the message");
}

export function MessageRow({ m, me, job, onOpenJob, onReply, onChanged }) {
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    setBusy(true);
    try { await markDone(m, me, !m.done_at); await onChanged(); } catch (e) { alert(e.message); }
    setBusy(false);
  };
  return (
    <div style={{ padding: "10px 12px", border: "1px solid var(--border)", borderRadius: 8, marginBottom: 8, background: m.done_at ? "var(--surface2)" : "var(--surface)", opacity: m.done_at ? 0.7 : 1 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", fontSize: 11, color: "var(--text3)", marginBottom: 4 }}>
        <span>{isAuto(m) ? <b style={{ color: "var(--text2)" }}>🔔 {tk("jmAuto")}</b> : <><b style={{ color: "var(--text2)" }}>{m.from_name}</b> ({ROLE_LABEL[m.from_role] || m.from_role})</>} → {targetLabel(m.to_role)}</span>
        <span>{when(m.created_at)}</span>
      </div>
      {onOpenJob && (
        <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 3 }}>🚗 {job ? [job.vehicle_reg, job.customer_name].filter(Boolean).join(" · ") : m.job_id}</div>
      )}
      <div style={{ fontSize: 14, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{messageText(m)}</div>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
        <button className="btn btn-ghost btn-xs" disabled={busy} onClick={toggle}>{m.done_at ? "↩ Reopen" : "✓ Done"}</button>
        {onReply && !isAuto(m) && <button className="btn btn-ghost btn-xs" onClick={() => onReply(REPLY_TO[m.from_role] || "all")}>↪ Reply</button>}
        {onOpenJob && job && <button className="btn btn-primary btn-xs" onClick={() => onOpenJob(job)}>Open job</button>}
        {m.done_at && <span style={{ fontSize: 11, color: "var(--text3)" }}>{isAuto(m) && m.done_by === "Automatic" ? tk("jmAutoDone") : `Done by ${m.done_by || "—"}`}, {when(m.done_at)}</span>}
      </div>
    </div>
  );
}

// Tile on the job screen: messages about this one car.
export function JobMessagesCard({ job, wsId, me, full = false }) {
  const { rows, missing, failed, reload } = useMessages(job?.id ? `job_id=eq.${encodeURIComponent(job.id)}&order=created_at.desc` : "", job?.id);
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState("reception");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [log, setLog] = useState([]); // stage changes, shown between the messages
  const jobId = job?.id, stage = job?.stage;
  useEffect(() => {
    if (!open || !jobId || !stage) return undefined;
    let live = true;
    api.fresh("ws_job_stage_log", `job_id=eq.${encodeURIComponent(jobId)}&order=entered_at.desc`).then((r) => { if (live && Array.isArray(r)) setLog(r); }).catch(() => {});
    return () => { live = false; };
  }, [open, jobId, stage]);
  const timeline = useMemo(() => [...rows.map((m) => ({ m, at: m.created_at })), ...log.filter((r) => !r.backfilled).map((r) => ({ r, at: r.entered_at }))]
    .sort((a, b) => new Date(b.at) - new Date(a.at)), [rows, log]);
  if (!job || !me) return null;
  const openCount = rows.filter((m) => !m.done_at && m.to_role !== "memo").length;

  const send = async () => {
    if (!body.trim()) return;
    setSending(true);
    try {
      await sendJobMessage({ wsId: wsId || job.workshop_id, jobId: job.id, me, to, body });
      setBody("");
      await reload();
    } catch (e) { alert(e.message); }
    setSending(false);
  };

  return (
    <>
      <button onClick={() => { setOpen(true); reload(); }}
        style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", padding: "14px 18px", borderRadius: 14, cursor: "pointer", textAlign: "left", WebkitTapHighlightColor: "transparent",
          border: `1px ${openCount ? "solid" : "dashed"} rgba(37,99,235,.45)`, background: "rgba(37,99,235,.07)", color: "var(--text)" }}>
        <span style={{ fontSize: 26, lineHeight: 1 }}>💬</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: "var(--blue)", marginBottom: 2 }}>Job messages{openCount ? ` (${openCount} open)` : ""}</div>
          <div style={{ fontSize: 12, color: "var(--text3)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {missing ? "One-time setup needed" : rows[0] ? `${isAuto(rows[0]) ? `🔔 ${tk("jmAuto")}` : rows[0].from_name}: ${messageText(rows[0])}` : "Message reception, the parts buyer or the owner about this car"}
          </div>
        </div>
        <span style={{ fontSize: 20, color: "var(--blue)" }}>›</span>
      </button>
      {open && (
        <Overlay onClose={() => setOpen(false)} maxWidth={520}>
          <MHead title={`💬 ${job.vehicle_reg || "Job"} messages`} onClose={() => setOpen(false)} />
          {missing ? <SetupNotice what="Job messages" /> : (
            <>
              <FL label="Send to" />
              <select className="inp" value={to} onChange={(e) => setTo(e.target.value)} style={{ marginBottom: 8 }}>
                {TARGETS.map(([k]) => <option key={k} value={k}>{targetLabel(k)}</option>)}
              </select>
              <textarea className="inp" rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="e.g. Brake discs are worn, please get a price" />
              <button className="btn btn-primary" style={{ width: "100%", margin: "8px 0 16px" }} disabled={sending || !body.trim()} onClick={send}>{sending ? "Sending…" : "Send message"}</button>
              {failed && <p style={{ color: "var(--red)", fontSize: 12, marginBottom: 8 }}>Could not load the latest messages. Check the connection.</p>}
              {timeline.length === 0 && !failed && <p style={{ textAlign: "center", color: "var(--text3)", fontSize: 13 }}>No messages yet.</p>}
              {timeline.map(({ m, r }) => (m
                ? <MessageRow key={m.id} m={m} me={me} onReply={setTo} onChanged={reload} />
                : <div key={`s${r.id}`} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12, color: "var(--text2)", padding: "4px 12px 12px" }}>
                    <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>➡️ <b>{tk(stageLabelKey(r.stage, full))}</b>{r.entered_by ? ` · ${r.entered_by === "Automatic" ? tk("jmAuto") : r.entered_by}` : ""}</span>
                    <span style={{ color: "var(--text3)", whiteSpace: "nowrap" }}>{when(r.entered_at)}</span>
                  </div>))}
            </>
          )}
        </Overlay>
      )}
    </>
  );
}

const ACTIVE = ["Pending", "Checkup", "In Progress", "Quoting", "Ordered"];

// Strip above the jobs board. Everyone sees messages meant for them;
// the job controller also sees which cars need attention.
export function JobControlStrip({ wsId, jobs = [], me, today, onOpenJob }) {
  const { rows, reload } = useMessages(wsId ? `workshop_id=eq.${encodeURIComponent(wsId)}&done_at=is.null&to_role=neq.memo&order=created_at.desc` : "");
  const [open, setOpen] = useState(null);
  if (!wsId || !me) return null;
  const mine = rows.filter((m) => isForMe(m, me));
  const isController = me.role === "controller";
  if (!isController && !mine.length) return null;

  const active = jobs.filter((j) => ACTIVE.includes(j.status) && !j.is_cancelled);
  const lists = isController ? [
    ["late",    "⏰ Overdue",            active.filter((j) => j.due_date && String(j.due_date).slice(0, 10) < today)],
    ["nomech",  "👤 No mechanic",        active.filter((j) => !j.assigned_to)],
    ["parts",   "📦 Waiting for parts",  active.filter((j) => j.status === "Ordered")],
    ["problem", "⚠️ Problem jobs",       jobs.filter((j) => j.is_problem && !j.is_cancelled)],
  ] : [];
  const shown = lists.find(([k]) => k === open);
  const pill = (k, label, n) => (
    <button key={k} className="btn btn-ghost btn-sm" onClick={() => setOpen(open === k ? null : k)}
      style={{ fontWeight: 700, borderColor: open === k ? "var(--accent)" : undefined, color: n ? "var(--text)" : "var(--text3)" }}>
      {label} <b style={{ marginLeft: 4, color: n ? "var(--accent)" : "inherit" }}>{n}</b>
    </button>
  );

  return (
    <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, padding: "10px 12px", marginBottom: 14 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {pill("msgs", `💬 ${tk("cdMsgs")}`, mine.length)}
        {lists.map(([k, label, list]) => pill(k, label, list.length))}
      </div>
      {open === "msgs" && (
        <div style={{ marginTop: 10, maxHeight: 360, overflowY: "auto" }}>
          {mine.length === 0 && <p style={{ fontSize: 13, color: "var(--text3)" }}>{tk("cdNoMsgs")}</p>}
          {mine.map((m) => <MessageRow key={m.id} m={m} me={me} job={jobs.find((j) => j.id === m.job_id)} onOpenJob={onOpenJob} onChanged={reload} />)}
        </div>
      )}
      {shown && (
        <div style={{ marginTop: 10, maxHeight: 360, overflowY: "auto" }}>
          {shown[2].length === 0 && <p style={{ fontSize: 13, color: "var(--text3)" }}>None right now.</p>}
          {shown[2].map((j) => (
            <button key={j.id} onClick={() => onOpenJob(j)}
              style={{ display: "flex", justifyContent: "space-between", gap: 10, width: "100%", textAlign: "left", padding: "9px 12px", marginBottom: 6, border: "1px solid var(--border)", borderRadius: 8, background: "var(--surface2)", color: "var(--text)", cursor: "pointer", fontSize: 13 }}>
              <span><b>{j.vehicle_reg || "—"}</b> · {j.customer_name || "No name"}</span>
              <span style={{ color: "var(--text3)", whiteSpace: "nowrap" }}>{j.assigned_to || "No mechanic"} · {j.status}{j.due_date ? ` · due ${String(j.due_date).slice(0, 10)}` : ""}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
