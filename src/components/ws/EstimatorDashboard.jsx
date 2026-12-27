import { useEffect, useMemo, useState } from "react";
import { ImgLightbox } from "../shared.jsx";
import { tk } from "../../lib/i18n.js";
import { openJobs } from "../../lib/jobActivity.js";
import { estimatorQueue, overdueDays } from "../../lib/jobQueue.js";
import { CarThumb } from "./CarThumb.jsx";
import { QueueList } from "./QueueList.jsx";
import { carPhotos } from "./wsUtil.js";
import { STAGES, fmtStay, stageDef, stageLabelKey, stageOf } from "../../lib/jobStages.js";

const days = (ts) => (ts ? Math.max(0, Math.floor((Date.now() - new Date(ts).getTime()) / 864e5)) : null);
const agoText = (n) => (n === null || Number.isNaN(n) ? "" : n === 0 ? tk("edToday") : tk("edDays").replace("{n}", n));
const card = { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, padding: 12 };

// One customer may be linked to the job, or only typed on the invoice
const customerKey = (inv, job) => job?.workshop_customer_id || (inv.invoice_customer || job?.customer_name || inv.id).trim().toLowerCase();

// The estimator's start page: open jobs, customers who still owe, supplier prices still awaited, jobs ready to quote.
export function EstimatorDashboard({ view, setView, jobs, wsVehicles, loading, invoices, requests, supplierQuotes, replies, orders, payOf, profile, full, fmt, onOpenJob, onRefresh }) {
  const [stage, setStage] = useState("");
  const [busy, setBusy] = useState(false);
  const [photos, setPhotos] = useState(null); // photos of one car, shown large

  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden) onRefresh(); }, 60000);
    return () => clearInterval(id);
  }, [onRefresh]);

  const d = useMemo(() => {
    const byId = new Map(jobs.map((j) => [j.id, j]));
    const since = (j) => new Date(j.stage_since || j.date_in || j.created_at || 0).getTime();
    const open = openJobs(jobs, invoices)
      .sort((a, b) => since(a) - since(b) || new Date(a.date_in || 0) - new Date(b.date_in || 0));

    const owing = new Map();
    invoices.forEach((inv) => {
      const bal = (+inv.total || 0) - (+inv.paid_amount || 0);
      if (bal <= 0.005) return;
      const job = byId.get(inv.job_id), key = customerKey(inv, job);
      const c = owing.get(key) || { key, name: inv.invoice_customer || job?.customer_name || "—", total: 0, rows: [] };
      c.total += bal;
      c.rows.push({ inv, job, bal });
      owing.set(key, c);
    });
    const unpaid = [...owing.values()].sort((a, b) => b.total - a.total);
    unpaid.forEach((c) => c.rows.sort((a, b) => new Date(a.inv.invoice_date || 0) - new Date(b.inv.invoice_date || 0)));

    // A supplier asked twice for the same job counts once, and has answered if any of the requests was answered
    const answered = new Set([...replies, ...supplierQuotes].map((r) => r.request_id));
    const asked = new Map();
    requests.forEach((r) => {
      const who = String(r.supplier_id || r.supplier_name || r.supplier_phone || r.id);
      if (!asked.has(r.job_id)) asked.set(r.job_id, new Map());
      const list = asked.get(r.job_id), s = list.get(who) || { who, name: r.supplier_name || r.supplier_phone || tk("edSupplier"), sent: r.sent_at, answered: false };
      s.answered = s.answered || answered.has(r.id);
      if (r.sent_at && (!s.sent || new Date(r.sent_at) < new Date(s.sent))) s.sent = r.sent_at;
      list.set(who, s);
    });
    const waiting = [], ready = [];
    open.forEach((job) => {
      const all = [...(asked.get(job.id)?.values() || [])], left = all.filter((s) => !s.answered);
      if (left.length) waiting.push({ job, all, left, first: Math.min(...left.map((s) => new Date(s.sent || Date.now()).getTime())) });
      const st = stageOf(job);
      if (st === "to_quote" || (all.length && !left.length && ["to_check", "checking", "sourcing"].includes(st))) ready.push({ job, all });
    });
    waiting.sort((a, b) => a.first - b.first);
    const todo = full ? estimatorQueue({ open, jobs, invoices, orders, payOf, asked: (id) => [...(asked.get(id)?.values() || [])] }) : [];
    return { todo, open, unpaid, waiting, ready, owed: unpaid.reduce((s, c) => s + c.total, 0), left: waiting.reduce((s, w) => s + w.left.length, 0) };
  }, [jobs, invoices, requests, supplierQuotes, replies, orders, payOf, full]);

  const stages = STAGES.map((s) => ({ ...s, n: d.open.filter((j) => stageOf(j) === s.key).length })).filter((s) => s.n);
  const picked = stages.some((s) => s.key === stage) ? stage : "";
  const shown = picked ? d.open.filter((j) => stageOf(j) === picked) : d.open;
  const refresh = async () => { setBusy(true); try { await onRefresh(); } finally { setBusy(false); } };

  const late = d.todo.filter((r) => overdueDays(r.job, profile)).length;
  const tiles = [
    ...(full ? [["todo", "👉", "qTitle", d.todo.length, late ? tk("qLate").replace("{n}", late) : ""]] : []),
    ["open", "🔧", "edOpen", d.open.length, ""],
    ["unpaid", "💳", "edUnpaid", d.unpaid.length, d.unpaid.length ? tk("edOwing").replace("{amount}", fmt(d.owed)) : ""],
    ["waiting", "⏳", "edWaiting", d.left, d.waiting.length ? tk("edOnJobs").replace("{n}", d.waiting.length) : ""],
    ["ready", "📝", "edReady", d.ready.length, ""],
  ];
  const empty = (key) => <div style={{ ...card, padding: 24, textAlign: "center", color: "var(--text3)" }}>{tk(loading ? "edLoading" : key)}</div>;

  const vehById = useMemo(() => new Map(wsVehicles.map((v) => [v.id, v])), [wsVehicles]);
  const photosOf = (job) => carPhotos(vehById.get(job?.workshop_vehicle_id));
  const plain = { padding: 0, border: "none", background: "none", fontFamily: "inherit", cursor: "pointer" };
  const jobRow = (job, extra, right, supplier) => { const pics = photosOf(job); return (
    <div key={job.id} style={{ ...card, display: "flex", alignItems: "center", gap: 12 }}>
    {pics.length
      ? <button type="button" style={{ ...plain, display: "flex" }} aria-label={tk("edPhotos").replace("{car}", job.vehicle_reg || job.id)} onClick={() => setPhotos(pics)}><CarThumb url={pics[0]} /></button>
      : <CarThumb />}
    <button type="button" onClick={() => onOpenJob(job, supplier)}
      style={{ ...plain, flex: 1, minWidth: 0, minHeight: 54, display: "flex", alignItems: "center", gap: 12, textAlign: "left", color: "var(--text)" }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <b style={{ fontSize: 14 }}>{job.vehicle_reg || job.id}</b>
        <span style={{ fontSize: 12, color: "var(--text2)" }}> · {[job.customer_name, [job.vehicle_make, job.vehicle_model].filter(Boolean).join(" ")].filter(Boolean).join(" · ")}</span>
        <span style={{ display: "block", fontSize: 12, color: "var(--text2)", marginTop: 4, overflowWrap: "anywhere" }}>{extra}</span>
      </span>
      {right && <b style={{ fontSize: 12, color: "var(--text2)", whiteSpace: "nowrap" }}>{right}</b>}
      <span aria-hidden="true" style={{ color: "var(--text3)" }}>›</span>
    </button>
    </div>
  ); };
  const stageText = (j) => `${j.is_problem ? "⚠️ " : ""}${tk(stageLabelKey(stageDef(stageOf(j)).key, full))}`;
  const stay = (j) => (j.stage_since ? fmtStay(Date.now() - new Date(j.stage_since).getTime()) : agoText(days(j.date_in)));

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12, marginBottom: 16 }}>
        {tiles.map(([key, icon, label, n, note]) => (
          <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}
            style={{ ...card, display: "flex", flexDirection: "column", textAlign: "left", color: "var(--text)", cursor: "pointer", fontFamily: "inherit", borderColor: view === key ? "var(--accent)" : "var(--border)" }}>
            <span style={{ flex: 1, fontSize: 12, fontWeight: 700, color: "var(--text2)" }}>{icon} {tk(label)}</span>
            <span style={{ display: "block", fontFamily: "Rajdhani,sans-serif", fontWeight: 700, fontSize: 28, lineHeight: 1.2 }}>{loading && !jobs.length ? "…" : n}</span>
            <span style={{ display: "block", fontSize: 12, color: key === "todo" ? "var(--red)" : "var(--text3)", minHeight: 16 }}>{note}</span>
          </button>
        ))}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
        <h2 style={{ flex: 1, margin: 0, fontSize: 16 }}>{tk(tiles.find((x) => x[0] === view)[2])}</h2>
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={refresh}>🔄 {tk("edRefresh")}</button>
      </div>

      {view === "open" && stages.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
          {[{ key: "", n: d.open.length }, ...stages].map((s) => (
            <button key={s.key || "all"} type="button" className="btn btn-ghost btn-sm" aria-pressed={picked === s.key} onClick={() => setStage(s.key)}
              style={picked === s.key ? { borderColor: "var(--accent)", color: "var(--accent)", fontWeight: 700 } : undefined}>
              {s.key ? tk(stageLabelKey(s.key, full)) : tk("edAll")} {s.n}
            </button>
          ))}
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {view === "todo" && <QueueList rows={d.todo} profile={profile} wsVehicles={wsVehicles} onOpenJob={onOpenJob} empty={tk(loading && !jobs.length ? "edLoading" : "qNone")} />}
        {view === "open" && (shown.length ? shown.map((j) => jobRow(j, stageText(j), stay(j))) : empty("edNoOpen"))}

        {view === "unpaid" && (d.unpaid.length ? d.unpaid.map((c) => (
          <div key={c.key} style={card}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 14 }}>
              <b style={{ minWidth: 0, overflowWrap: "anywhere" }}>{c.name}</b><b style={{ color: "var(--red)", whiteSpace: "nowrap" }}>{fmt(c.total)}</b>
            </div>
            {c.rows.map(({ inv, job, bal }) => (
              <button key={inv.id} type="button" disabled={!job} onClick={() => onOpenJob(job)}
                style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", minHeight: 40, marginTop: 8, padding: "8px 0 0", border: "none", borderTop: "1px solid var(--border)", background: "none", color: "var(--text2)", textAlign: "left", fontFamily: "inherit", fontSize: 12, cursor: job ? "pointer" : "default" }}>
                <CarThumb url={photosOf(job)[0]} w={56} h={42} />
                <span style={{ flex: 1, minWidth: 0 }}>{job?.vehicle_reg || inv.id} · {inv.invoice_date} · {agoText(days(inv.invoice_date))}{+inv.paid_amount > 0 ? ` · ${tk("edPaid").replace("{amount}", fmt(inv.paid_amount))}` : ""}</span>
                <b style={{ whiteSpace: "nowrap" }}>{fmt(bal)}</b>{job && <span aria-hidden="true" style={{ color: "var(--text3)" }}>›</span>}
              </button>
            ))}
          </div>
        )) : empty("edNoUnpaid"))}

        {view === "waiting" && (d.waiting.length ? d.waiting.map((w) => jobRow(w.job,
          `${tk("edReplied").replace("{a}", w.all.length - w.left.length).replace("{b}", w.all.length)} · ${tk("edStillWaiting")}: ${w.left.map((s) => s.name).join(", ")}`,
          `⏳ ${fmtStay(Date.now() - w.first)}`, true)) : empty("edNoWaiting"))}

        {view === "ready" && (d.ready.length ? d.ready.map((r) => jobRow(r.job, r.all.length ? tk("edReplied").replace("{a}", r.all.filter((s) => s.answered).length).replace("{b}", r.all.length) : stageText(r.job), stay(r.job))) : empty("edNoReady"))}
      </div>
      {photos && <ImgLightbox urls={photos} onClose={() => setPhotos(null)} />}
    </div>
  );
}
