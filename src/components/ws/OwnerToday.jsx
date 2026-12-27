import { useCallback, useEffect, useMemo, useState } from "react";
import { ImgLightbox, MHead, Overlay } from "../shared.jsx";
import { api } from "../../lib/api.js";
import { tk } from "../../lib/i18n.js";
import { lastUpdates, openJobs } from "../../lib/jobActivity.js";
import { overdueDays, stageLimit } from "../../lib/jobQueue.js";
import { JOB_MSG_TABLE } from "../../lib/jobMessages.js";
import { STAGES, stageDef, stageLabelKey, stageOf } from "../../lib/jobStages.js";
import { CarThumb } from "./CarThumb.jsx";
import { carPhotos } from "./wsUtil.js";

const DAY = 864e5;
const FORGOTTEN_MS = DAY / 2; // a timer running longer than this was most likely never stopped
const TOP = 3;
const card = { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, padding: 14 };
const plain = { padding: 0, border: "none", background: "none", fontFamily: "inherit", cursor: "pointer", textAlign: "left", color: "var(--text)" };
const big = { fontFamily: "Rajdhani,sans-serif", fontWeight: 700, fontSize: 28, lineHeight: 1.2, fontVariantNumeric: "tabular-nums" };
const label = { fontSize: 12, fontWeight: 700, color: "var(--text2)" };

const localDay = (ts) => new Date(ts).toLocaleDateString("en-CA"); // YYYY-MM-DD
// The day an invoice was made. Its invoice_date is often the day the car came in, so the time inside the id comes first.
const madeOn = (inv) => { const m = /-(\d{13})(-|$)/.exec(inv.id || ""); return m ? localDay(+m[1]) : String(inv.invoice_date || "").slice(0, 10); };
const mechOf = (job) => (job.assigned_to || job.mechanic || "").trim();

// Top of the owner's start page: cars nobody has touched, and today's money (owner login only).
export function OwnerToday({ wsId, isOwner, jobs, invoices, quotes, requests, supplierQuotes, replies, wsVehicles, profile, full, loading, today, fmt, listOpen, setListOpen, onSaveDays, onOpenJob, onShowOwing, onRefresh, wsLocked }) {
  const [x, setX] = useState(null); // messages, timers and payments; null until loaded
  const [failed, setFailed] = useState(false);
  const [stage, setStage] = useState("");
  const [photos, setPhotos] = useState(null);
  const [draft, setDraft] = useState(null); // number of days being edited
  const [now, setNow] = useState(() => Date.now());

  const reload = useCallback(async () => {
    const ws = `workshop_id=eq.${encodeURIComponent(wsId)}`;
    const get = (table, query) => api.getFirst(table, `${ws}&${query}`, 1000).catch(() => null);
    const [messages, entries, log, payments] = await Promise.all([
      get(JOB_MSG_TABLE, "select=job_id,created_at,from_role&order=created_at.desc"),
      get("ws_time_entries", "select=job_id,started_at,ended_at&order=started_at.desc"),
      get("ws_job_stage_log", "left_at=is.null&backfilled=is.true&select=job_id,backfilled"),
      isOwner ? get("ws_invoice_payment_log", `paid_on=eq.${today}&select=amount`) : null,
    ]);
    const ok = Array.isArray(messages) && Array.isArray(entries);
    if (ok) setX({ messages, entries, backfilled: (Array.isArray(log) ? log : []).filter((r) => r.backfilled).map((r) => r.job_id), payments: Array.isArray(payments) ? payments : null });
    setFailed(!ok);
    setNow(Date.now());
  }, [wsId, isOwner, today]);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden) { reload(); onRefresh(); } }, 60000);
    return () => clearInterval(id);
  }, [reload, onRefresh]);

  const limit = Math.max(1, Math.round(+profile?.stuck_days) || 1);
  const canEdit = isOwner && !wsLocked && !!profile && "stuck_days" in profile; // the column comes with the SQL

  const stuck = useMemo(() => {
    if (!x) return [];
    const last = lastUpdates({ jobs, ...x, quotes, requests, supplierQuotes, replies });
    const working = new Set(x.entries.filter((e) => !e.ended_at && now - new Date(e.started_at).getTime() < FORGOTTEN_MS).map((e) => e.job_id));
    const answered = new Set([...replies, ...supplierQuotes].map((r) => r.request_id));
    const office = tk(full ? "stgRole_estimator" : "cdTo_reception");
    const waitsFor = (job, st) => {
      if (st === "await_customer") return tk("odCustomer");
      if (st === "parts") return tk("edSupplier");
      if (st === "sourcing") {
        const mine = requests.filter((r) => r.job_id === job.id);
        const who = (r) => String(r.supplier_id || r.supplier_name || r.supplier_phone || r.id);
        const done = new Set(mine.filter((r) => answered.has(r.id)).map(who));
        const left = [...new Map(mine.filter((r) => !done.has(who(r))).map((r) => [who(r), r.supplier_name || r.supplier_phone || tk("edSupplier")])).values()];
        return left.length ? left.slice(0, 2).join(", ") + (left.length > 2 ? ` +${left.length - 2}` : "") : office;
      }
      if (st === "to_quote") return office;
      return mechOf(job) || (st === "to_check" && !full ? office : tk(`stgRole_${stageDef(st).owner}`));
    };
    return openJobs(jobs, invoices)
      .filter((j) => !working.has(j.id))
      .map((job) => { const st = stageOf(job); return { job, st, idle: now - last.get(job.id), who: waitsFor(job, st) }; })
      .filter((r) => r.idle > limit * DAY)
      .sort((a, b) => b.idle - a.idle);
  }, [x, jobs, invoices, quotes, requests, supplierQuotes, replies, full, limit, now]);

  const money = useMemo(() => {
    const isToday = (d) => String(d || "").slice(0, 10) === today;
    const sum = (list, f) => list.reduce((s, r) => s + (+f(r) || 0), 0);
    // Without the payment log only the running total and the last payment date are known
    const paid = x?.payments ? sum(x.payments, (p) => p.amount) : sum(invoices.filter((i) => isToday(i.payment_date)), (i) => i.paid_amount);
    // A deposit sits on the quotation, or on the job, until it becomes the first payment on the invoice
    const moved = new Set(invoices.filter((i) => +i.paid_amount > 0).map((i) => i.job_id));
    const deposits = sum(quotes.filter((q) => isToday(q.deposit_date) && !moved.has(q.job_id)), (q) => q.deposit_paid) + sum(jobs.filter((j) => isToday(j.deposit_date) && !moved.has(j.id)), (j) => j.deposit_paid);
    const made = invoices.filter((i) => madeOn(i) === today);
    const owing = invoices.map((i) => (+i.total || 0) - (+i.paid_amount || 0)).filter((b) => b > 0.005);
    return { received: paid + deposits, invoiced: sum(made, (i) => i.total), made: made.length, owed: sum(owing, (b) => b), owing: owing.length };
  }, [x, jobs, invoices, quotes, today]);

  const stages = STAGES.map((s) => ({ key: s.key, n: stuck.filter((r) => r.st === s.key).length })).filter((s) => s.n);
  const picked = stages.some((s) => s.key === stage) ? stage : "";
  const shown = picked ? stuck.filter((r) => r.st === picked) : stuck;
  const waiting = !x || (loading && !jobs.length);
  const vehById = useMemo(() => new Map(wsVehicles.map((v) => [v.id, v])), [wsVehicles]);
  const open = (key) => { setStage(key); setListOpen(true); };

  const chips = (onPick, all) => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {[...(all ? [{ key: "", n: stuck.length }] : []), ...stages].map((s) => {
        const on = all && picked === s.key;
        return <button key={s.key || "all"} type="button" className="btn btn-ghost btn-sm" aria-pressed={all ? on : undefined} onClick={() => onPick(s.key)}
          style={on ? { borderColor: "var(--accent)", color: "var(--accent)", fontWeight: 700 } : undefined}>{s.key ? tk(stageLabelKey(s.key, full)) : tk("edAll")} {s.n}</button>;
      })}
    </div>
  );
  const row = ({ job, st, idle, who }) => {
    const pics = carPhotos(vehById.get(job.workshop_vehicle_id)), car = job.vehicle_reg || job.id;
    return (
      <div key={job.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderTop: "1px solid var(--border)" }}>
        {pics.length
          ? <button type="button" style={{ ...plain, display: "flex" }} aria-label={tk("edPhotos").replace("{car}", car)} onClick={() => setPhotos(pics)}><CarThumb url={pics[0]} /></button>
          : <CarThumb />}
        <button type="button" onClick={() => onOpenJob(job)} style={{ ...plain, flex: 1, minWidth: 0, minHeight: 54 }}>
          <span style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
            <b style={{ fontSize: 14, minWidth: 0, overflowWrap: "anywhere" }}>{job.is_problem ? "⚠️ " : ""}{car}</b>
            <b style={{ fontSize: 13, color: "var(--red)", whiteSpace: "nowrap" }}>{tk("odIdle").replace("{n}", Math.floor(idle / DAY))}</b>
          </span>
          <span style={{ display: "block", fontSize: 12, color: "var(--text2)", overflowWrap: "anywhere" }}>{[job.customer_name, [job.vehicle_make, job.vehicle_model].filter(Boolean).join(" ")].filter(Boolean).join(" · ")}</span>
          <span style={{ display: "block", fontSize: 12, marginTop: 2, overflowWrap: "anywhere" }}><b>{tk(stageLabelKey(st, full))}</b> · {tk("odWaitsFor").replace("{who}", who)}{full && overdueDays(job, profile, now) > 0 && <b style={{ color: "var(--red)" }}> · ⏰ {tk("qOver").replace("{n}", stageLimit(profile, st))}</b>}</span>
        </button>
      </div>
    );
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,300px),1fr))", gap: 12, marginBottom: 16, alignItems: "start" }}>
      <section style={card} aria-label={tk("odStuck")}>
        <button type="button" style={{ ...plain, display: "block", width: "100%" }} disabled={!stuck.length} onClick={() => open("")}>
          <span style={{ ...label, display: "block" }}>🐌 {tk("odStuck")}</span>
          <span style={{ ...big, display: "block", color: stuck.length ? "var(--red)" : "var(--text)" }}>{waiting ? "…" : stuck.length}</span>
        </button>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text2)", marginBottom: 10 }}>
          {draft === null
            ? <><span>{tk("odRule").replace("{n}", limit)}</span>{canEdit && <button type="button" className="btn btn-ghost btn-xs" onClick={() => setDraft(String(limit))}>{tk("odChange")}</button>}</>
            : <form style={{ display: "flex", alignItems: "center", gap: 6 }} onSubmit={async (e) => { e.preventDefault(); const n = Math.round(+draft); if (n >= 1 && n <= 90) { await onSaveDays(n); setDraft(null); } }}>
                <label htmlFor="od-days">{tk("odDays")}</label>
                <input id="od-days" className="inp" type="number" min="1" max="90" inputMode="numeric" autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} style={{ width: 72, textAlign: "center" }} />
                <button className="btn btn-primary btn-sm">{tk("cdSave")}</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDraft(null)}>{tk("cdCancel")}</button>
              </form>}
        </div>
        {failed && <p style={{ fontSize: 12, color: "var(--red)", marginBottom: 8 }}>{tk("cdLoadFail")}</p>}
        {!waiting && !stuck.length && <p style={{ fontSize: 13, color: "var(--text3)" }}>{tk("odNone")}</p>}
        {stuck.length > 0 && <>
          {chips(open, false)}
          <div style={{ marginTop: 10 }}>{stuck.slice(0, TOP).map(row)}</div>
          {stuck.length > TOP && <button type="button" className="btn btn-ghost btn-sm" style={{ width: "100%", marginTop: 4 }} onClick={() => open("")}>{tk("odSeeAll").replace("{n}", stuck.length)}</button>}
        </>}
      </section>

      {isOwner && (
        <section style={card} aria-label={tk("odMoney")}>
          <span style={{ ...label, display: "block", marginBottom: 6 }}>💰 {tk("odMoney")}</span>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            {[["odReceived", money.received, "var(--green)", ""], ["odInvoiced", money.invoiced, "var(--text)", tk("odInvoices").replace("{n}", money.made)]].map(([key, v, color, sub]) => (
              <div key={key} style={{ minWidth: 0 }}>
                <span style={{ ...label, display: "block" }}>{tk(key)}</span>
                <span style={{ ...big, fontSize: 26, display: "block", color, overflowWrap: "anywhere" }}>{waiting ? "…" : fmt(v)}</span>
                <span style={{ display: "block", fontSize: 12, color: "var(--text3)" }}>{sub}</span>
              </div>
            ))}
          </div>
          <button type="button" style={{ ...plain, display: "block", width: "100%", minHeight: 40, marginTop: 8, paddingTop: 10, borderTop: "1px solid var(--border)", fontSize: 12, color: "var(--text2)" }} disabled={!money.owing} onClick={onShowOwing}>
            {waiting ? "…" : tk("odOwing").replace("{amount}", fmt(money.owed)).replace("{n}", money.owing)}{money.owing ? " ›" : ""}
          </button>
        </section>
      )}

      {listOpen && (
        <Overlay onClose={() => setListOpen(false)} maxWidth={640}>
          <MHead title={`🐌 ${tk("odStuck")} (${stuck.length})`} sub={tk("odRule").replace("{n}", limit)} onClose={() => setListOpen(false)} />
          {stages.length > 1 && <div style={{ marginBottom: 12 }}>{chips(setStage, true)}</div>}
          {shown.map(row)}
          {!shown.length && <p style={{ fontSize: 13, color: "var(--text3)" }}>{waiting ? tk("edLoading") : tk("odNone")}</p>}
        </Overlay>
      )}
      {photos && <ImgLightbox urls={photos} onClose={() => setPhotos(null)} />}
    </div>
  );
}
