import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api.js";
import { tk } from "../../lib/i18n.js";
import { MECHANIC_STAGES, fmtStay, stageDef, stageLabelKey, stageOf, visibleStages } from "../../lib/jobStages.js";

const when = (ts) => new Date(ts).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// The stage steps on the job screen, who has to act now, and how long the car has been waiting there.
export function StageBar({ job, full, mechanicOnly, locked, moneyLabel, onMove, children }) {
  const [log, setLog] = useState([]);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const cur = stageOf(job);

  useEffect(() => {
    let live = true;
    api.fresh("ws_job_stage_log", `job_id=eq.${encodeURIComponent(job.id)}&order=entered_at.asc,id.asc`)
      .then((r) => { if (live) { setFailed(!Array.isArray(r)); setLog(Array.isArray(r) ? r : []); setNow(Date.now()); } })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [job.id, job.stage, job.stage_since, job.is_cancelled, job.status]);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(id); }, []);

  // On a phone the steps scroll sideways: bring the current one into view
  const stripRef = useRef(null);
  useEffect(() => {
    const strip = stripRef.current, el = strip?.querySelector("[aria-current=step]");
    if (el) strip.scrollLeft += el.getBoundingClientRect().left - strip.getBoundingClientRect().left - (strip.clientWidth - el.offsetWidth) / 2;
  }, [cur, log.length, full]);

  const steps = visibleStages(full, [cur, ...log.map((r) => r.stage)]);
  const curIdx = steps.findIndex((s) => s.key === cur);
  const label = (key) => tk(stageLabelKey(key, full));
  const def = stageDef(cur);
  const openRow = log.find((r) => !r.left_at);
  const finished = cur === "done" || job.is_cancelled || job.status === "Delivered";
  const tech = def.owner !== "estimator" ? (job.assigned_to || job.mechanic) : "";
  const canPick = (key) => !locked && !busy && key !== cur && !job.is_cancelled && (!mechanicOnly || MECHANIC_STAGES.includes(key));
  const pick = async (key) => { setBusy(true); await onMove(key); setBusy(false); };

  return (
    <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, padding: "8px 12px", marginBottom: 8 }}>
      <div style={{ display: "flex", alignItems: "flex-start" }}>
        <div ref={stripRef} style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "flex-start", overflowX: "auto", scrollbarWidth: "none", paddingBottom: 2 }}>
          {steps.map((s, i) => {
            const active = s.key === cur, done = i < curIdx;
            return (
              <span key={s.key} style={{ display: "contents" }}>
                {i > 0 && <div style={{ flex: 1, height: 2, minWidth: 6, maxWidth: 28, marginTop: 11, background: done || active ? steps[i - 1].color : "var(--border)" }} />}
                <button type="button" disabled={!canPick(s.key)} onClick={() => pick(s.key)} title={label(s.key)} aria-current={active ? "step" : undefined}
                  style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3, flexShrink: 0, width: 58, padding: 0, border: "none", background: "none", cursor: canPick(s.key) ? "pointer" : "default", fontFamily: "inherit" }}>
                  <span style={{ width: 24, height: 24, borderRadius: "50%", border: `2px solid ${active || done ? s.color : "var(--border2)"}`, background: active || done ? s.color : "var(--surface2)", color: active || done ? "#fff" : "var(--text3)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 700 }}>{done ? "✓" : i + 1}</span>
                  <span style={{ fontSize: 10, fontWeight: active ? 700 : 500, color: active ? "var(--text)" : done ? "var(--text2)" : "var(--text3)", textAlign: "center", lineHeight: 1.15, overflowWrap: "anywhere" }}>{label(s.key)}</span>
                </button>
              </span>
            );
          })}
        </div>
        {children}
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 12px", marginTop: 8, paddingTop: 8, borderTop: "1px solid var(--border)", fontSize: 12, color: "var(--text2)" }}>
        {moneyLabel && <b style={{ color: "var(--text)" }}>{moneyLabel}</b>}
        {full && !finished && <span>👤 {tk("stgOwner")}: <b style={{ color: "var(--text)" }}>{tk(`stgRole_${def.owner}`)}{tech ? ` (${tech})` : ""}</b></span>}
        {!finished && job.stage_since && <span>⏳ {tk("stgHere")}: <b style={{ color: "var(--text)" }}>{fmtStay(now - new Date(job.stage_since).getTime())}</b>{openRow?.backfilled ? ` (${tk("stgSinceStart")})` : ""}</span>}
        <button type="button" className="btn btn-ghost btn-xs" style={{ marginLeft: "auto" }} aria-expanded={open} onClick={() => setOpen(!open)}>🕘 {tk("stgHistory")}</button>
      </div>
      {open && (
        <div style={{ marginTop: 8, fontSize: 12 }}>
          {failed && <p style={{ color: "var(--red)" }}>{tk("stgLoadFailed")}</p>}
          {!failed && !log.length && <p style={{ color: "var(--text3)" }}>{tk("stgNoHistory")}</p>}
          {log.map((r) => (
            <div key={r.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 0", borderBottom: "1px solid var(--border)" }}>
              <span style={{ minWidth: 0 }}>
                <b>{label(r.stage)}</b>
                <span style={{ display: "block", color: "var(--text3)" }}>
                  {r.backfilled ? tk("stgSinceStart") : `${when(r.entered_at)}${r.entered_by ? ` · ${r.entered_by}` : ""}`}{r.left_at ? ` → ${when(r.left_at)}${r.left_by ? ` · ${r.left_by}` : ""}` : ""}
                </span>
              </span>
              <b style={{ whiteSpace: "nowrap" }}>{!r.left_at && finished ? "" : fmtStay((r.left_at ? new Date(r.left_at).getTime() : now) - new Date(r.entered_at).getTime())}</b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
