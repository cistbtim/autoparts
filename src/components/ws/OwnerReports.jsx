import { useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api.js";
import { tk } from "../../lib/i18n.js";
import { fmtStay, stageLabelKey } from "../../lib/jobStages.js";
import { MIN_CARS, moneyByMonth, monthsInRow, periodRange, receivedRows, stageTimes } from "../../lib/reports.js";
import { BarRows, ColumnChart, LineChart } from "./Charts.jsx";

const PERIODS = ["week", "lastWeek", "month", "lastMonth"];

// How long cars wait in each stage, so the slowest one stands out
export function StageTimes({ wsId, jobs, full, onOpenJob }) {
  const [period, setPeriod] = useState("week");
  const [log, setLog] = useState(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState("");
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
      <BarRows rows={rows.map((r) => ({
        key: r.key, value: r.avg || 0, color: r.color, open: open === r.key, onClick: () => setOpen(open === r.key ? "" : r.key),
        label: <>{tk(stageLabelKey(r.key, full))}{r.key === slowest && <span style={{ color: "var(--red)", fontSize: 12, marginLeft: 8 }}>🐌 {tk("otSlowest")}</span>}</>,
        text: r.avg === null ? "–" : fmtStay(r.avg),
        sub: `${r.avg === null ? tk("otFew").replace("{n}", r.cars).replace("{min}", MIN_CARS) : tk("otCars").replace("{n}", r.cars)} · ${tk("otLongest").replace("{t}", fmtStay(r.longest.ms)).replace("{car}", jobById.get(r.longest.jobId)?.vehicle_reg || r.longest.jobId)}`,
        detail: (
          <div style={{ paddingLeft: 12, marginBottom: 8 }}>
            <span style={{ display: "block", fontSize: 12, color: "var(--text2)", padding: "4px 0" }}>{tk("rcLongest")}</span>
            {r.top.map((c) => {
              const job = jobById.get(c.jobId);
              return (
                <button key={c.jobId} type="button" disabled={!job} onClick={() => onOpenJob(job)} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, width: "100%", minHeight: 44, padding: "6px 0", border: "none", borderTop: "1px solid var(--border)", background: "none", fontFamily: "inherit", fontSize: 13, color: "var(--text)", textAlign: "left", cursor: job ? "pointer" : "default" }}>
                  <span style={{ minWidth: 0, overflowWrap: "anywhere" }}><b>{job?.vehicle_reg || c.jobId}</b>{job?.customer_name ? ` · ${job.customer_name}` : ""}</span>
                  <span style={{ fontFamily: "Rajdhani,sans-serif", fontWeight: 700, fontSize: 15, whiteSpace: "nowrap" }}>{fmtStay(c.ms)}{job ? " ›" : ""}</span>
                </button>
              );
            })}
          </div>
        ),
      }))} />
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
  const all = useMemo(() => moneyByMonth(invoices, receivedRows({ log, invoices, quotes, jobs })), [log, invoices, quotes, jobs]), months = all.slice(0, 12);
  const row = useMemo(() => monthsInRow(all, thisMonth), [all, thisMonth]);
  if (!months.length) return null;
  const num = { textAlign: "right", fontFamily: "Rajdhani,sans-serif" }, right = { textAlign: "right" };
  return (
    <div className="card" style={{ margin: "14px 0" }}>
      <div style={{ padding: "10px 14px", borderBottom: "1px solid var(--border)" }}>
        <b style={{ fontSize: 13 }}>📅 {tk("omTitle")}</b>
        <span style={{ display: "block", fontSize: 12, color: "var(--text3)", marginTop: 2 }}>{tk("omHint")}</span>
      </div>
      {log !== undefined && row.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,340px),1fr))", gap: 16, padding: "10px 14px", borderBottom: "1px solid var(--border)" }}>
          <div style={{ minWidth: 0 }}>
            <b style={{ fontSize: 13 }}>{tk("rcMonths")}</b>
            <ColumnChart label={tk("rcMonths")} fmt={fmt} points={row.map((m) => ({ key: m.month, label: m.month, short: m.month.slice(2), values: [m.invoiced, m.received] }))}
              series={[{ label: tk("omInvoiced"), color: "var(--chart-invoiced)" }, { label: tk("omReceived"), color: "var(--chart-received)" }]} />
          </div>
          <div style={{ minWidth: 0 }}>
            <b style={{ fontSize: 13 }}>{tk("rcOwedMonths")}</b>
            {row.length > 1
              ? <LineChart label={tk("rcOwedMonths")} color="var(--chart-owed)" points={row.map((m) => ({ key: m.month, label: m.month, short: m.month.slice(2), value: m.owed, text: fmt(m.owed) }))} />
              : <p style={{ fontSize: 13, color: "var(--text3)", padding: "8px 0" }}>{tk("rcFew")}</p>}
          </div>
        </div>
      )}
      <div style={{ overflowX: "auto" }}><table className="tbl" style={{ width: "100%" }}>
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
      </table></div>
    </div>
  );
}
