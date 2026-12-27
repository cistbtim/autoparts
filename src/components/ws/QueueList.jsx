import { useEffect, useMemo, useState } from "react";
import { ImgLightbox } from "../shared.jsx";
import { tk } from "../../lib/i18n.js";
import { overdueDays, stageLimit } from "../../lib/jobQueue.js";
import { fmtStay, stageLabelKey, stageOf } from "../../lib/jobStages.js";
import { CarThumb } from "./CarThumb.jsx";
import { carPhotos } from "./wsUtil.js";

const plain = { padding: 0, border: "none", background: "none", fontFamily: "inherit", cursor: "pointer" };

// "Waiting for me": one row per job with what to do next, the longest wait first. rows = [{ job, todo, n }]
export function QueueList({ rows, profile, wsVehicles, onOpenJob, empty }) {
  const [photos, setPhotos] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(id); }, []);
  const vehById = useMemo(() => new Map(wsVehicles.map((v) => [v.id, v])), [wsVehicles]);
  if (!rows.length) return <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, padding: 24, textAlign: "center", color: "var(--text3)" }}>{empty}</div>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {rows.map(({ job, todo, n }) => {
        const pics = carPhotos(vehById.get(job.workshop_vehicle_id)), car = job.vehicle_reg || job.id, over = overdueDays(job, profile, now);
        return (
          <div key={job.id} style={{ display: "flex", alignItems: "center", gap: 12, background: "var(--surface)", border: "1px solid var(--border)", borderLeft: `4px solid ${over ? "var(--red)" : "var(--border2)"}`, borderRadius: 14, padding: 12 }}>
            {pics.length
              ? <button type="button" style={{ ...plain, display: "flex" }} aria-label={tk("edPhotos").replace("{car}", car)} onClick={() => setPhotos(pics)}><CarThumb url={pics[0]} /></button>
              : <CarThumb />}
            <button type="button" onClick={() => onOpenJob(job)} style={{ ...plain, flex: 1, minWidth: 0, minHeight: 54, textAlign: "left", color: "var(--text)" }}>
              <span style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
                <b style={{ fontSize: 14, minWidth: 0, overflowWrap: "anywhere" }}>{job.is_problem ? "⚠️ " : ""}{car}</b>
                {job.stage_since && <b style={{ fontSize: 12, whiteSpace: "nowrap", color: over ? "var(--red)" : "var(--text2)" }}>⏳ {fmtStay(now - new Date(job.stage_since).getTime())}</b>}
              </span>
              <span style={{ display: "block", fontSize: 12, color: "var(--text2)", overflowWrap: "anywhere" }}>{[job.customer_name, [job.vehicle_make, job.vehicle_model].filter(Boolean).join(" "), job.assigned_to ? `👤 ${job.assigned_to}` : ""].filter(Boolean).join(" · ")}</span>
              <span style={{ display: "block", fontSize: 14, fontWeight: 700, marginTop: 4, overflowWrap: "anywhere" }}>👉 {tk(todo).replace("{n}", n ?? "")}</span>
              <span style={{ display: "block", fontSize: 12, color: over ? "var(--red)" : "var(--text3)", marginTop: 2 }}>{tk(stageLabelKey(stageOf(job), true))}{over ? ` · ${tk("qOver").replace("{n}", stageLimit(profile, stageOf(job)))}` : ""}</span>
            </button>
          </div>
        );
      })}
      {photos && <ImgLightbox urls={photos} onClose={() => setPhotos(null)} />}
    </div>
  );
}
