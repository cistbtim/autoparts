import { useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api.js";
import { tk } from "../../lib/i18n.js";
import { fmtStay, stageLabelKey } from "../../lib/jobStages.js";
import { MIN_CARS, moneyByMonth, periodRange, receivedRows, stageTimes } from "../../lib/reports.js";

const PERIODS = ["week", "lastWeek", "month", "lastMonth"];

// How long cars wait in each stage, so the slowest one stands out
export function StageTimes({ wsId, jobs, full, onOpenJob }) {
  const [period, setPeriod] = useState("week");
  const [log, setLog] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    const since = new Date(periodRange("lastMonth")[0].getTime() - 90 * 864e5).toISOString(); // earlier stays of the same car count too
    api.fresh("ws_job_stage_log", `workshop_id=eq.${encodeURIComponent(wsId)}&backfilled=is.false&left_at=gte.${since}&select=id,job_id,stage,entered_at,left_at&order=id.asc`)
      .then((r) => { if (live) { setFailed(!Array.isArray(r)); if (Array.isArray(r)) setLog(r); } })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [wsId, period]);
  const { rows, slowest } = useMemo(() => stageTimes(log || [], periodRange(period)), [log, period]);
  const jobById = useMemo(() => new Map(jobs.map((j) => [j.id, j])), [jobs]);
  const max = Math.max(1, ...rows.map((r) => r.avg || 0));

  return (
    <section style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, padding: 14, marginBottom: 16 }} aria-label={tk("otTitle")}>
      <span style={{ display: "block", fontSize: 12, fontWeight: 700, color: "var(--text2)", marginBottom: 8 }}>⏳ {tk("otTitle")}</span>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 6 }}>
        {PERIODS.map((p) => <button key={p} type="button" className="btn btn-ghost btn-sm" aria-pressed={period === p} onClick={() => setPeriod(p)}
          style={period === p ? { borderColor: "var(--accent)", color: "var(--accent)", fontWeight: 700 } : undefined}>{tk(`ot_${p}`)}</button>)}
      </div>
      <p style={{ fontSize: 12, color: "var(--text3)", marginBottom: 4 }}>{tk("otHint")}</p>
      {failed && <p style={{ fontSize: 13, color: "var(--red)" }}>{tk("cdLoadFail")}</p>}
      {!failed && !rows.length && <p style={{ fontSize: 13, color: "var(--text3)", padding: "8px 0" }}>{log ? tk("otNone") : tk("edLoading")}</p>}
      {rows.map((r) => {
        const job = r.longest && jobById.get(r.longest.jobId), slow = r.key === slowest;
        return (
          <div key={r.key} style={{ padding: "10px 0", borderTop: "1px solid var(--border)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline" }}>
              <b style={{ fontSize: 14, minWidth: 0 }}>{tk(stageLabelKey(r.key, full))}{slow && <span style={{ color: "var(--red)", fontSize: 12, marginLeft: 8 }}>🐌 {tk("otSlowest")}</span>}</b>
              {r.avg !== null
                ? <b style={{ fontFamily: "Rajdhani,sans-serif", fontSize: 18, whiteSpace: "nowrap", color: slow ? "var(--red)" : "var(--text)" }}>{fmtStay(r.avg)}</b>
                : <span style={{ fontSize: 12, color: "var(--text3)", textAlign: "right" }}>{tk("otFew").replace("{n}", r.cars).replace("{min}", MIN_CARS)}</span>}
            </div>
            {r.avg !== null && <div style={{ height: 6, margin: "6px 0", background: "var(--surface2)", borderRadius: 3, overflow: "hidden" }}><div style={{ width: `${Math.max(1, (r.avg / max) * 100)}%`, height: "100%", background: r.color, borderRadius: 3 }} /></div>}
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "2px 12px", fontSize: 12, color: "var(--text2)" }}>
              <span>{tk("otCars").replace("{n}", r.cars)}</span>
              <button type="button" disabled={!job} onClick={() => onOpenJob(job)} style={{ padding: "6px 0", border: "none", background: "none", fontFamily: "inherit", fontSize: 12, color: job ? "var(--blue)" : "var(--text2)", cursor: job ? "pointer" : "default", textAlign: "left" }}>
                {tk("otLongest").replace("{t}", fmtStay(r.longest.ms)).replace("{car}", job?.vehicle_reg || r.longest.jobId)}{job ? " ›" : ""}
              </button>
            </div>
          </div>
        );
      })}
    </section>
  );
}

// Invoiced and received per month, counted the same way as "Today's money"
export function MonthlyMoney({ wsId, invoices, quotes, jobs, thisMonth, fmt }) {
  const [log, setLog] = useState(undefined); // undefined = loading, null = not available
  const paid = invoices.reduce((s, i) => s + (+i.paid_amount || 0), 0); // read the log again only when a payment came in
  useEffect(() => {
    let live = true;
    (wsId ? api.fresh("ws_invoice_payment_log", `workshop_id=eq.${encodeURIComponent(wsId)}&select=id,paid_on,amount&order=id.asc`) : Promise.resolve(null))
      .then((r) => { if (live) setLog(Array.isArray(r) ? r : null); }).catch(() => { if (live) setLog(null); });
    return () => { live = false; };
  }, [wsId, paid]);
  const months = useMemo(() => moneyByMonth(invoices, receivedRows({ log, invoices, quotes, jobs })).slice(0, 12), [log, invoices, quotes, jobs]);
  if (!months.length) return null;
  const num = { textAlign: "right", fontFamily: "Rajdhani,sans-serif" }, right = { textAlign: "right" };
  return (
    <div className="card" style={{ overflow: "auto", margin: "14px 0" }}>
      <div style={{ padding: "10px 14px", borderBottom: "1px solid var(--border)" }}>
        <b style={{ fontSize: 13 }}>📅 {tk("omTitle")}</b>
        <span style={{ display: "block", fontSize: 12, color: "var(--text3)", marginTop: 2 }}>{tk("omHint")}</span>
      </div>
      <table className="tbl" style={{ width: "100%" }}>
        <thead><tr><th>{tk("omMonth")}</th><th style={right}>{tk("omCount")}</th><th style={right}>{tk("omInvoiced")}</th><th style={right}>{tk("omReceived")}</th><th style={right}>{tk("omOwed")}</th></tr></thead>
        <tbody>
          {months.map((m) => (
            <tr key={m.month}>
              <td style={m.month === thisMonth ? { fontWeight: 700, color: "var(--accent)" } : undefined}>{m.month}</td>
              <td style={right}>{m.count}</td>
              <td style={{ ...num, fontWeight: 700 }}>{fmt(m.invoiced)}</td>
              <td style={{ ...num, color: "var(--green)" }}>{log === undefined ? "…" : fmt(m.received)}</td>
              <td style={{ ...num, color: m.owed ? "var(--red)" : "var(--text3)" }}>{fmt(m.owed)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
