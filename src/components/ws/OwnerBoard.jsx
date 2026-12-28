import { useMemo, useState } from "react";
import { MHead, Overlay } from "../shared.jsx";
import { tk } from "../../lib/i18n.js";
import { openJobs } from "../../lib/jobActivity.js";
import { longestFirst, overdueDays } from "../../lib/jobQueue.js";
import { fmtStay, stageLabelKey, stageOf, visibleStages } from "../../lib/jobStages.js";
import { CarThumb } from "./CarThumb.jsx";
import { carPhotos } from "./wsUtil.js";

const plain = { padding: 0, border: "none", background: "none", fontFamily: "inherit", cursor: "pointer", textAlign: "left", color: "var(--text)" };

// Where every car is now: how many per stage, how long they have been there and how many are overdue. No amounts.
// "Done" shows the finished cars that still have no invoice.
export function OwnerBoard({ jobs, invoices, wsVehicles, profile, full, backfilled, waiting, now, onOpenJob, onPhotos }) {
  const [open, setOpen] = useState("");
  const tiles = useMemo(() => {
    const billed = new Set(invoices.map((i) => i.job_id)), unsure = new Set(backfilled);
    const cars = [...openJobs(jobs, invoices), ...jobs.filter((j) => !j.is_cancelled && stageOf(j) === "done" && j.status !== "Delivered" && !billed.has(j.id))];
    const by = new Map();
    cars.forEach((job) => {
      const st = stageOf(job);
      // Cars that were already there when stages were switched on have no real start time
      const known = !!job.stage_since && (st === "done" ? !!job.closed_at : !unsure.has(job.id));
      const row = { job, stay: known ? now - new Date(job.stage_since).getTime() : null, late: full && (st !== "done" || known) && overdueDays(job, profile, now) > 0 };
      by.set(st, [...(by.get(st) || []), row]);
    });
    return visibleStages(full, [...by.keys()]).map((s) => {
      const rows = (by.get(s.key) || []).sort((a, b) => longestFirst(a.job, b.job)), known = rows.filter((r) => r.stay !== null);
      return { ...s, rows, late: rows.filter((r) => r.late).length, avg: known.length ? known.reduce((t, r) => t + r.stay, 0) / known.length : null };
    });
  }, [jobs, invoices, backfilled, profile, full, now]);
  const vehById = useMemo(() => new Map(wsVehicles.map((v) => [v.id, v])), [wsVehicles]);
  const label = (key) => (key === "done" ? tk("obDone") : tk(stageLabelKey(key, full)));
  const picked = tiles.find((s) => s.key === open);

  return (
    <section style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, padding: 14, marginBottom: 16 }} aria-label={tk("obTitle")}>
      <span style={{ display: "block", fontSize: 12, fontWeight: 700, color: "var(--text2)", marginBottom: 10 }}>🚦 {tk("obTitle")}</span>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(min(100%,138px),1fr))", gap: 8 }}>
        {tiles.map((s) => (
          <button key={s.key} type="button" disabled={waiting || !s.rows.length} onClick={() => setOpen(s.key)}
            style={{ ...plain, cursor: s.rows.length ? "pointer" : "default", border: "1px solid var(--border)", borderTop: `3px solid ${s.color}`, borderRadius: 10, padding: "8px 10px", minHeight: 92, display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text2)", lineHeight: 1.25 }}>{label(s.key)}</span>
            <span style={{ fontFamily: "Rajdhani,sans-serif", fontWeight: 700, fontSize: 26, lineHeight: 1.2, fontVariantNumeric: "tabular-nums", color: s.rows.length ? "var(--text)" : "var(--text3)" }}>{waiting ? "…" : s.rows.length}</span>
            {!waiting && s.avg !== null && <span style={{ fontSize: 12, color: "var(--text2)" }}>{tk("obAvg").replace("{t}", fmtStay(s.avg))}</span>}
            {!waiting && s.late > 0 && <b style={{ fontSize: 12, color: "var(--red)" }}>{tk("obLate").replace("{n}", s.late)}</b>}
          </button>
        ))}
      </div>
      {picked && (
        <Overlay onClose={() => setOpen("")} maxWidth={640}>
          <MHead title={`${label(picked.key)} (${picked.rows.length})`} sub={picked.avg !== null ? tk("obAvg").replace("{t}", fmtStay(picked.avg)) : ""} onClose={() => setOpen("")} />
          {picked.rows.map(({ job, stay, late }) => {
            const pics = carPhotos(vehById.get(job.workshop_vehicle_id)), car = job.vehicle_reg || job.id;
            return (
              <div key={job.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderTop: "1px solid var(--border)" }}>
                {pics.length
                  ? <button type="button" style={{ ...plain, display: "flex" }} aria-label={tk("edPhotos").replace("{car}", car)} onClick={() => onPhotos(pics)}><CarThumb url={pics[0]} /></button>
                  : <CarThumb />}
                <button type="button" onClick={() => onOpenJob(job)} style={{ ...plain, flex: 1, minWidth: 0, minHeight: 54 }}>
                  <span style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
                    <b style={{ fontSize: 14, minWidth: 0, overflowWrap: "anywhere" }}>{job.is_problem ? "⚠️ " : ""}{car}</b>
                    <b style={{ fontSize: 13, color: late ? "var(--red)" : "var(--text2)", whiteSpace: "nowrap" }}>{stay === null ? tk("obNoTime") : fmtStay(stay)}</b>
                  </span>
                  <span style={{ display: "block", fontSize: 12, color: "var(--text2)", overflowWrap: "anywhere" }}>{[job.customer_name, [job.vehicle_make, job.vehicle_model].filter(Boolean).join(" ")].filter(Boolean).join(" · ")}</span>
                </button>
              </div>
            );
          })}
        </Overlay>
      )}
    </section>
  );
}
