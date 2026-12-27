import { useMemo } from "react";
import { tk } from "../../lib/i18n.js";
import { jobMatches, jobYear } from "../../lib/jobHistory.js";
import { CarThumb } from "./CarThumb.jsx";
import { carPhotos } from "./wsUtil.js";

const PAGE = 20;
const KINDS = [["all", "jhAll"], ["paid", "jhPaid"], ["cancelled", "jhCancelled"], ["unpaid", "jhUnpaid"]];

// Every job card ever made, one year at a time. A search looks through all years.
// value = { year, q, kind, page } is kept by the parent, so Back from a job returns to the same place.
export function JobHistory({ jobs, invoices, wsVehicles, modelOf, statusOf, value, onChange, onOpenJob }) {
  const { q = "", kind = "all", page = 0 } = value;
  const thisYear = new Date().toLocaleDateString("en-CA").slice(0, 4);
  const year = value.year || thisYear;
  const set = (patch) => onChange({ ...value, page: 0, ...patch });

  const invByJob = useMemo(() => new Map([...invoices].reverse().map((i) => [i.job_id, i])), [invoices]);
  const vehById = useMemo(() => new Map(wsVehicles.map((v) => [v.id, v])), [wsVehicles]);
  const perYear = useMemo(() => {
    const m = new Map([[thisYear, 0]]);
    jobs.forEach((j) => { const y = jobYear(j); if (y) m.set(y, (m.get(y) || 0) + 1); });
    return [...m].sort((a, b) => b[0].localeCompare(a[0]));
  }, [jobs, thisYear]);

  const searching = !!q.trim();
  const base = jobs.filter((j) => (searching ? jobMatches(j, q, modelOf(j)) : year === "all" || jobYear(j) === year));
  const kindOf = (j) => (j.is_cancelled ? "cancelled" : invByJob.get(j.id)?.status === "paid" ? "paid" : "unpaid");
  const count = { all: base.length, paid: 0, cancelled: 0, unpaid: 0 };
  base.forEach((j) => { count[kindOf(j)]++; });
  const rows = base.filter((j) => kind === "all" || kindOf(j) === kind).sort((a, b) => String(b.date_in || "").localeCompare(String(a.date_in || "")));
  const last = Math.max(0, Math.ceil(rows.length / PAGE) - 1), at = Math.min(page, last);

  const chip = (on, label, n, onClick, key) => (
    <button key={key} type="button" aria-pressed={on} onClick={onClick} className={`btn btn-sm ${on ? "btn-primary" : "btn-ghost"}`} style={{ minHeight: 40 }}>
      {label} <span style={{ opacity: 0.75 }}>{n}</span>
    </button>
  );

  return (
    <div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        {perYear.map(([y, n]) => chip(!searching && year === y, y, n, () => set({ year: y, q: "" }), y))}
        {chip(!searching && year === "all", tk("jhAllYears"), jobs.length, () => set({ year: "all", q: "" }), "all")}
      </div>
      <div style={{ position: "relative", maxWidth: 420, marginBottom: 12 }}>
        <input className="inp" value={q} onChange={(e) => set({ q: e.target.value })} placeholder={tk("jhSearch")} aria-label={tk("jhSearch")} style={{ width: "100%", fontSize: 16, paddingRight: 40 }} />
        {q && <button type="button" aria-label={tk("jhClear")} onClick={() => set({ q: "" })} style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 40, background: "none", border: "none", cursor: "pointer", color: "var(--text3)", fontSize: 16 }}>✕</button>}
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        {KINDS.map(([k, label]) => chip(kind === k, tk(label), count[k], () => set({ kind: k }), k))}
      </div>
      {rows.length === 0 && <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, padding: 24, textAlign: "center", color: "var(--text3)" }}>{tk(searching ? "jhNoMatch" : "jhNone")}</div>}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {rows.slice(at * PAGE, (at + 1) * PAGE).map((job) => {
          const st = statusOf(job);
          return (
            <button key={job.id} type="button" onClick={() => onOpenJob(job)} style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", textAlign: "left", fontFamily: "inherit", cursor: "pointer", color: "var(--text)", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, padding: 12 }}>
              <CarThumb url={carPhotos(vehById.get(job.workshop_vehicle_id))[0]} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
                  <b style={{ fontSize: 14, fontFamily: "DM Mono,monospace", minWidth: 0, overflowWrap: "anywhere" }}>{job.vehicle_reg || job.id}</b>
                  <span style={{ fontSize: 12, whiteSpace: "nowrap", color: "var(--text2)" }}>{job.date_in}</span>
                </span>
                <span style={{ display: "block", fontSize: 12, color: "var(--text2)", overflowWrap: "anywhere" }}>{[job.customer_name, [job.vehicle_make, modelOf(job)].filter(Boolean).join(" ")].filter(Boolean).join(" · ")}</span>
                {job.complaint && <span style={{ display: "block", fontSize: 12, color: "var(--text3)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{job.complaint}</span>}
                <span className="badge" style={{ display: "inline-block", marginTop: 4, background: st.bg, color: st.color, fontWeight: 600 }}>{st.label}</span>
              </span>
            </button>
          );
        })}
      </div>
      {rows.length > PAGE && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 12, marginTop: 16 }}>
          <button type="button" className="btn btn-ghost btn-sm" style={{ minHeight: 40 }} disabled={at === 0} onClick={() => set({ page: at - 1 })}>← {tk("jhPrev")}</button>
          <span style={{ fontSize: 12, color: "var(--text2)" }}>{at * PAGE + 1}–{Math.min((at + 1) * PAGE, rows.length)} / {rows.length}</span>
          <button type="button" className="btn btn-ghost btn-sm" style={{ minHeight: 40 }} disabled={at >= last} onClick={() => set({ page: at + 1 })}>{tk("jhNext")} →</button>
        </div>
      )}
    </div>
  );
}
