import { useEffect, useMemo, useState } from "react";
import { tk } from "../../lib/i18n.js";
import { openJobs } from "../../lib/jobActivity.js";
import { mechanicQueue } from "../../lib/jobQueue.js";
import { QueueList } from "./QueueList.jsx";

const same = (a, b) => (a || "").trim().toLowerCase() === (b || "").trim().toLowerCase();

// The mechanic's start page (full workflow): cars to check or repair. Own cars first, then cars nobody has yet. No prices.
export function MechanicDashboard({ jobs, invoices, wsVehicles, loading, profile, me, payOf, onOpenJob, onRefresh }) {
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden) onRefresh(); }, 60000);
    return () => clearInterval(id);
  }, [onRefresh]);

  const q = useMemo(() => {
    const rows = mechanicQueue(openJobs(jobs, invoices).filter((j) => !j.is_problem), payOf);
    const who = (r) => (r.job.assigned_to || r.job.mechanic || "").trim();
    return { mine: rows.filter((r) => same(who(r), me.name)), free: rows.filter((r) => !who(r)), others: rows.filter((r) => who(r) && !same(who(r), me.name)) };
  }, [jobs, invoices, payOf, me.name]);

  const list = (title, rows, empty) => (
    <section style={{ marginBottom: 20 }}>
      <h2 style={{ fontSize: 16, margin: "0 0 10px" }}>{title} ({rows.length})</h2>
      <QueueList rows={rows} profile={profile} wsVehicles={wsVehicles} onOpenJob={onOpenJob} empty={tk(loading && !jobs.length ? "edLoading" : empty)} />
    </section>
  );
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginBottom: 8 }}>
        {q.others.length > 0 && <button type="button" className="btn btn-ghost btn-sm" aria-pressed={all} onClick={() => setAll(!all)}>{tk(all ? "qmHideOthers" : "qmShowOthers").replace("{n}", q.others.length)}</button>}
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={async () => { setBusy(true); try { await onRefresh(); } finally { setBusy(false); } }}>🔄 {tk("edRefresh")}</button>
      </div>
      {list(`👤 ${tk("qmMine")}`, q.mine, "qmNoMine")}
      {list(`🆓 ${tk("qmFree")}`, q.free, "qmNoFree")}
      {all && q.others.length > 0 && list(`👥 ${tk("qmOthers")}`, q.others, "qmNoFree")}
    </div>
  );
}
