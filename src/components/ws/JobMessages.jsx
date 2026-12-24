import { useCallback, useEffect, useState } from "react";
import { Overlay, MHead, FL } from "../shared.jsx";
import { api } from "../../lib/api.js";
import { makeId } from "../../lib/helpers.js";
import { SetupNotice } from "./wsSetup.jsx";
import { isDbError, isMissingTable } from "./wsUtil.js";

const TABLE = "workshop_job_messages";
const POLL_MS = 60000;

// Who a message can be sent to. These are jobs in the workshop, not separate logins:
// the owner and manager logins also see what is meant for reception and the parts buyer.
const TARGETS = [
  ["reception",  "🛎️ Reception"],
  ["parts",      "🔩 Parts buyer"],
  ["owner",      "👑 Owner"],
  ["controller", "📋 Job controller"],
  ["mechanic",   "🔧 Mechanics"],
  ["all",        "👥 Everyone"],
];
const targetLabel = (k) => TARGETS.find(([id]) => id === k)?.[1] || k;
const FOR_ROLE = {
  main:       ["owner", "reception", "parts", "all"],
  manager:    ["reception", "parts", "all"],
  controller: ["controller", "all"],
  mechanic:   ["mechanic", "all"],
};
const ROLE_LABEL = { main: "Owner", manager: "Manager", controller: "Job controller", mechanic: "Mechanic" };
const REPLY_TO = { main: "owner", manager: "reception", controller: "controller", mechanic: "mechanic" };

const isForMe = (m, me) => (FOR_ROLE[me.role] || ["all"]).includes(m.to_role) && !(m.from_name === me.name && m.from_role === me.role);
const when = (ts) => new Date(ts).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// Loads messages now and again every minute while the page is on screen.
function useMessages(query) {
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
  useEffect(() => {
    if (missing) return;
    const id = setInterval(() => { if (!document.hidden) reload(); }, POLL_MS);
    return () => clearInterval(id);
  }, [missing, reload]);
  return { rows, missing, failed, reload };
}

async function markDone(m, me, done) {
  const res = await api.patch(TABLE, "id", m.id, { done_at: done ? new Date().toISOString() : null, done_by: done ? me.name : null });
  if (isDbError(res)) throw new Error(res.message || "Could not update the message");
}

function MessageRow({ m, me, job, onOpenJob, onReply, onChanged }) {
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    setBusy(true);
    try { await markDone(m, me, !m.done_at); await onChanged(); } catch (e) { alert(e.message); }
    setBusy(false);
  };
  return (
    <div style={{ padding: "10px 12px", border: "1px solid var(--border)", borderRadius: 8, marginBottom: 8, background: m.done_at ? "var(--surface2)" : "var(--surface)", opacity: m.done_at ? 0.7 : 1 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", fontSize: 11, color: "var(--text3)", marginBottom: 4 }}>
        <span><b style={{ color: "var(--text2)" }}>{m.from_name}</b> ({ROLE_LABEL[m.from_role] || m.from_role}) → {targetLabel(m.to_role)}</span>
        <span>{when(m.created_at)}</span>
      </div>
      {onOpenJob && (
        <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 3 }}>🚗 {job ? [job.vehicle_reg, job.customer_name].filter(Boolean).join(" · ") : m.job_id}</div>
      )}
      <div style={{ fontSize: 14, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{m.body}</div>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
        <button className="btn btn-ghost btn-xs" disabled={busy} onClick={toggle}>{m.done_at ? "↩ Reopen" : "✓ Done"}</button>
        {onReply && <button className="btn btn-ghost btn-xs" onClick={() => onReply(REPLY_TO[m.from_role] || "all")}>↪ Reply</button>}
        {onOpenJob && job && <button className="btn btn-primary btn-xs" onClick={() => onOpenJob(job)}>Open job</button>}
        {m.done_at && <span style={{ fontSize: 11, color: "var(--text3)" }}>Done by {m.done_by || "—"}, {when(m.done_at)}</span>}
      </div>
    </div>
  );
}

// Tile on the job screen: messages about this one car.
export function JobMessagesCard({ job, wsId, me }) {
  const { rows, missing, failed, reload } = useMessages(job?.id ? `job_id=eq.${encodeURIComponent(job.id)}&order=created_at.desc` : "");
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState("reception");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  if (!job || !me) return null;
  const openCount = rows.filter((m) => !m.done_at).length;

  const send = async () => {
    if (!body.trim()) return;
    setSending(true);
    try {
      const res = await api.insert(TABLE, {
        id: makeId("JM"), workshop_id: String(wsId || job.workshop_id || ""), job_id: job.id,
        from_name: me.name, from_role: me.role, to_role: to, body: body.trim(),
      });
      if (isDbError(res)) throw new Error(res.message || "Could not send the message");
      setBody("");
      await reload();
    } catch (e) { alert(e.message); }
    setSending(false);
  };

  return (
    <>
      <button onClick={() => setOpen(true)}
        style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", padding: "14px 18px", borderRadius: 14, cursor: "pointer", textAlign: "left", WebkitTapHighlightColor: "transparent",
          border: `1px ${openCount ? "solid" : "dashed"} rgba(37,99,235,.45)`, background: "rgba(37,99,235,.07)", color: "var(--text)" }}>
        <span style={{ fontSize: 26, lineHeight: 1 }}>💬</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: "var(--blue)", marginBottom: 2 }}>Job messages{openCount ? ` (${openCount} open)` : ""}</div>
          <div style={{ fontSize: 12, color: "var(--text3)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {missing ? "One-time setup needed" : rows[0] ? `${rows[0].from_name}: ${rows[0].body}` : "Message reception, the parts buyer or the owner about this car"}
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
                {TARGETS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
              <textarea className="inp" rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="e.g. Brake discs are worn, please get a price" />
              <button className="btn btn-primary" style={{ width: "100%", margin: "8px 0 16px" }} disabled={sending || !body.trim()} onClick={send}>{sending ? "Sending…" : "Send message"}</button>
              {failed && <p style={{ color: "var(--red)", fontSize: 12, marginBottom: 8 }}>Could not load the latest messages. Check the connection.</p>}
              {rows.length === 0 && !failed && <p style={{ textAlign: "center", color: "var(--text3)", fontSize: 13 }}>No messages yet.</p>}
              {rows.map((m) => <MessageRow key={m.id} m={m} me={me} onReply={setTo} onChanged={reload} />)}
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
  const { rows, reload } = useMessages(wsId ? `workshop_id=eq.${encodeURIComponent(wsId)}&done_at=is.null&order=created_at.desc` : "");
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
        {pill("msgs", "💬 Messages for you", mine.length)}
        {lists.map(([k, label, list]) => pill(k, label, list.length))}
      </div>
      {open === "msgs" && (
        <div style={{ marginTop: 10, maxHeight: 360, overflowY: "auto" }}>
          {mine.length === 0 && <p style={{ fontSize: 13, color: "var(--text3)" }}>No open messages for you.</p>}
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
