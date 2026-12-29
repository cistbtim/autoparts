// Workshop report: what each type of work (work group) brings in. Uses the work_group set on job items.
import { useState } from "react";
import { fmtAmt } from "../../lib/helpers.js";
import { tk } from "../../lib/i18n.js";
import { madeOn } from "../../lib/reports.js";
import { BarRows } from "./Charts.jsx";

const PERIODS = [["month", "This month"], ["last", "Last month"], ["90", "Last 90 days"], ["all", "All time"]];
const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const NONE = "Not grouped";

export function WorkTypeReport({ jobs = [], jobItems = [], invoices = [] }) {
  const [period, setPeriod] = useState("month");
  const now = new Date();
  const thisM = monthKey(now);
  const lastM = monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const since = new Date(now.getTime() - 90 * 86400000).toISOString().slice(0, 10);
  const inPeriod = (d) => {
    return period === "all" || (period === "month" && d.startsWith(thisM)) || (period === "last" && d.startsWith(lastM)) || (period === "90" && d >= since);
  };

  // Only jobs that have been invoiced count as work done and billed.
  const madeDay = new Map(invoices.map((i) => [i.job_id, madeOn(i)])); // counted on the day the invoice was made, like the monthly table
  const jobOk = new Set(jobs.filter((j) => madeDay.has(j.id) && inPeriod(madeDay.get(j.id))).map((j) => j.id));
  const rows = {};
  jobItems.forEach((it) => {
    if (!jobOk.has(it.job_id)) return;
    const g = (it.work_group || "").trim() || NONE;
    const r = rows[g] || (rows[g] = { group: g, jobs: new Set(), labour: 0, parts: 0, cost: 0 });
    const total = +it.total || (+it.qty || 1) * (+it.unit_price || 0);
    r.jobs.add(it.job_id);
    if (it.type === "labour") r.labour += total;
    else { r.parts += total; r.cost += (+it.cost_price || 0) * (+it.qty || 1); }
  });
  const list = Object.values(rows).map((r) => ({ ...r, total: r.labour + r.parts, profit: r.labour + r.parts - r.cost })).sort((a, b) => (a.group === NONE) - (b.group === NONE) || b.total - a.total);
  const grand = list.reduce((s, r) => s + r.total, 0);
  const num = { textAlign: "right", fontFamily: "Rajdhani,sans-serif", fontWeight: 700 };

  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "10px 14px", borderBottom: "1px solid var(--border)" }}>
        <div style={{ fontWeight: 700, fontSize: 13, flex: 1 }}>🗂 By work type</div>
        <select className="inp" value={period} onChange={(e) => setPeriod(e.target.value)} style={{ width: "auto" }}>
          {PERIODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
      {list.length === 0
        ? <div style={{ padding: 24, textAlign: "center", color: "var(--text3)", fontSize: 13 }}>No invoiced jobs in this period.</div>
        : (<>
          <div style={{ padding: "10px 14px", borderBottom: "1px solid var(--border)" }}>
            <BarRows color="var(--chart-invoiced)" rows={list.slice(0, 10).map((r) => ({ key: r.group, label: r.group, value: r.total, text: `${grand ? Math.round((r.total / grand) * 100) : 0}%`, sub: `${fmtAmt(r.total)} · ${tk("rcProfit").replace("{v}", fmtAmt(r.profit))}` }))} />
            {list.length > 10 && <p style={{ fontSize: 12, color: "var(--text2)", marginTop: 4 }}>{tk("rcTop10")}</p>}
          </div>
          <div style={{ overflowX: "auto" }}><table className="tbl" style={{ width: "100%" }}>
            <thead><tr><th>Work type</th><th style={{ textAlign: "right" }}>Jobs</th><th style={{ textAlign: "right" }}>Labour</th><th style={{ textAlign: "right" }}>Parts</th><th style={{ textAlign: "right" }}>Total</th><th style={{ textAlign: "right" }}>Profit</th><th style={{ textAlign: "right" }}>Share</th></tr></thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.group}>
                  <td style={{ fontWeight: 600, color: r.group === NONE ? "var(--text3)" : undefined }}>{r.group}</td>
                  <td style={num}>{r.jobs.size}</td>
                  <td style={num}>{fmtAmt(r.labour)}</td>
                  <td style={num}>{fmtAmt(r.parts)}</td>
                  <td style={{ ...num, color: "var(--accent)" }}>{fmtAmt(r.total)}</td>
                  <td style={{ ...num, color: r.profit >= 0 ? "var(--green)" : "var(--red)" }}>{fmtAmt(r.profit)}</td>
                  <td style={{ ...num, color: "var(--text3)" }}>{grand ? Math.round((r.total / grand) * 100) : 0}%</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </>)}
      <div style={{ padding: "8px 14px", fontSize: 11, color: "var(--text3)", borderTop: "1px solid var(--border)" }}>
        Invoiced jobs only, by the day the invoice was made. A job can appear in several work types. Profit = total minus the cost of parts.
      </div>
    </div>
  );
}
