import { useEffect, useState } from "react";
import { api } from "../../lib/api.js";
import { feeAmount, feeItemOf, feeLine, isWaived } from "../../lib/checkFee.js";
import { sendJobMessage } from "../../lib/jobMessages.js";
import { fmtStay, isFullFlow, quotingMore, stageOf } from "../../lib/jobStages.js";
import { tk } from "../../lib/i18n.js";
import { FL, MHead, Overlay } from "../shared.jsx";
import { CheckFindings } from "./CheckFindings.jsx";

const box = { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, padding: "10px 12px", marginBottom: 8 };

// Charge or waive the inspection fee on this job. Hidden until the owner sets an amount (or the job already has a fee).
export function FeeBar({ jobId, items, profile, locked, fmt, onSave }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const item = feeItemOf(items), amount = item ? feeAmount(item) : +profile?.check_fee || 0;
  if (!(amount > 0) || !profile || !("check_fee" in profile)) return null;
  const on = item ? (isWaived(item) ? "waive" : "charge") : "";
  const set = async (charge) => {
    setBusy(true); setErr("");
    try { await onSave(feeLine({ jobId, existing: item, amount, charge })); } catch (e) { setErr(`${tk("cdSaveFail")}: ${e.message}`); }
    setBusy(false);
  };
  return (
    <div style={{ ...box, marginBottom: 14, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
      <span style={{ flex: "1 1 160px", fontSize: 14, fontWeight: 700 }}>🔎 {tk("ckTitle")}: {fmt(amount)}
        {!item && <span style={{ display: "block", fontSize: 12, fontWeight: 400, color: "var(--text3)" }}>{tk("ckNotYet")}</span>}</span>
      <div style={{ display: "flex", gap: 6 }}>
        {[["charge", "ckCharge"], ["waive", "ckWaive"]].map(([k, label]) => (
          <button key={k} type="button" className="btn btn-ghost btn-sm" aria-pressed={on === k} disabled={busy || locked || on === k} onClick={() => set(k === "charge")}
            style={{ minHeight: 36, ...(on === k ? { borderColor: "var(--accent)", color: "var(--accent)", fontWeight: 700, opacity: 1 } : {}) }}>{on === k ? "✓ " : ""}{tk(label)}</button>
        ))}
      </div>
      {err && <div role="alert" style={{ flexBasis: "100%", fontSize: 12, color: "var(--red)" }}>{err}</div>}
    </div>
  );
}

// Owner setting: the usual inspection fee. Empty = not used
export function FeeSetting({ value, onChange }) {
  return (
    <div>
      <FL label={tk("ckTitle")} />
      <input className="inp" type="number" min="0" step="0.01" inputMode="decimal" aria-label={tk("ckTitle")} value={value ?? ""} style={{ width: 140 }}
        onChange={(e) => onChange(e.target.value === "" ? null : Math.max(0, +e.target.value))} />
      <div style={{ fontSize: 12, color: "var(--text2)", marginTop: 4 }}>{tk("ckSetHint")}</div>
    </div>
  );
}

function DeclineModal({ job, items, profile, wsId, me, partsOff, onSaveItem, onDecline, onClose }) {
  const item = feeItemOf(items);
  const [reason, setReason] = useState("");
  const [amount, setAmount] = useState(() => { const n = feeAmount(item) || +profile?.check_fee || 0; return n > 0 ? String(n) : ""; });
  const [refit, setRefit] = useState(partsOff);
  const [mins, setMins] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    api.fresh("ws_time_entries", `workshop_id=eq.${encodeURIComponent(wsId)}&job_id=eq.${encodeURIComponent(job.id)}&kind=eq.check`)
      .then((r) => { if (live && Array.isArray(r)) setMins(r.reduce((s, e) => s + (e.ended_at ? +e.minutes || 0 : (Date.now() - new Date(e.started_at)) / 60000), 0)); }).catch(() => {});
    return () => { live = false; };
  }, [job.id, wsId]);
  const save = async (charge) => {
    setBusy(true); setErr("");
    try {
      if (+amount > 0) await onSaveItem(feeLine({ jobId: job.id, existing: item, amount, charge }));
      if (!(await onDecline(job.id, { reason: reason.trim(), charge }))) throw new Error(tk("stgMoveFailed"));
    } catch (e) { setErr(`${tk("cdSaveFail")}: ${e.message}`); setBusy(false); return; }
    // The job is already closed; if the message fails, say so instead of losing it silently
    if (refit) await sendJobMessage({ wsId, jobId: job.id, me, to: "mechanic", body: `🔩 ${tk("dcRefitMsg")}` }).catch((e) => alert(`${tk("dcMsgFail")}: ${e.message}`));
    onClose();
  };
  const ok = !busy && !!reason.trim();
  return (
    <Overlay onClose={onClose} maxWidth={460}>
      <MHead title={`${tk("dcBtn")}: ${job.vehicle_reg || job.id}`} onClose={onClose} />
      {mins != null && <p style={{ fontSize: 14, marginBottom: 12 }}>🔎 {tk("dcTime")}: <b>{fmtStay(mins * 60000)}</b></p>}
      <FL label={`${tk("dcReason")} *`} />
      <textarea className="inp" rows={2} aria-label={tk("dcReason")} value={reason} onChange={(e) => setReason(e.target.value)} />
      <div style={{ marginTop: 12 }}><FL label={tk("ckTitle")} />
        <input className="inp" type="number" min="0" step="0.01" inputMode="decimal" aria-label={tk("ckTitle")} placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} style={{ width: 160 }} /></div>
      <label style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 44, marginTop: 8, fontSize: 14, cursor: "pointer" }}>
        <input type="checkbox" checked={refit} onChange={(e) => setRefit(e.target.checked)} style={{ width: 20, height: 20, flexShrink: 0 }} />{tk("dcRefit")}
      </label>
      {err && <p role="alert" style={{ fontSize: 13, color: "var(--red)", marginTop: 8 }}>{err}</p>}
      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
        <button type="button" className="btn btn-primary" style={{ minHeight: 46 }} disabled={!ok || !(+amount > 0)} onClick={() => save(true)}>{tk("dcCharge")}</button>
        <div style={{ fontSize: 12, color: "var(--text3)" }}>{tk("dcChargeHint")}</div>
        <button type="button" className="btn btn-ghost" style={{ minHeight: 46 }} disabled={!ok} onClick={() => save(false)}>{tk("dcWaive")}</button>
      </div>
    </Overlay>
  );
}

function MoreModal({ job, items, quote, by, makeSku, stock, onSaveItem, onDeleteItem, onSend, onClose }) {
  const [busy, setBusy] = useState(false);
  const source = { id: `more:${quote?.id || ""}`, photos: [] }; // each round follows another quotation
  // New = listed here, or on the job but not on the last quotation the customer saw
  let quoted = null;
  try { quoted = quote?.selected_item_ids ? new Set(JSON.parse(quote.selected_item_ids).map(String)) : null; } catch { /* older quotation without a list */ }
  const others = quoted ? items.filter((i) => (i.description || "").trim() && !i.is_check_fee && i.found_in !== source.id && !quoted.has(String(i.id))) : [];
  const any = others.length > 0 || items.some((i) => i.found_in === source.id);
  return (
    <Overlay onClose={onClose} maxWidth={480}>
      <MHead title={`${tk("fmBtn")}: ${job.vehicle_reg || job.id}`} onClose={onClose} />
      <p style={{ fontSize: 14, marginBottom: 12 }}>{tk("fmHint")}</p>
      {others.map((i) => <div key={i.id} style={{ fontSize: 13, padding: "6px 10px", marginBottom: 6, borderRadius: 8, background: "var(--surface2)", border: "1px solid var(--border)", overflowWrap: "anywhere" }}>{i.type === "labour" ? "🔧" : "🔩"} <b>{i.description}</b>{+i.qty > 1 ? ` ×${+i.qty}` : ""}</div>)}
      <CheckFindings jobId={job.id} source={source} items={items} by={by} makeSku={makeSku} stock={stock} onSave={onSaveItem} onDelete={onDeleteItem} />
      {!any && <p style={{ fontSize: 12, color: "var(--text3)", marginTop: 10 }}>{tk("fmNone")}</p>}
      <button type="button" className="btn btn-primary" style={{ width: "100%", minHeight: 48, marginTop: 14 }} disabled={busy || !any}
        onClick={async () => { setBusy(true); if (await onSend()) onClose(); else setBusy(false); }}>{busy ? "⏳" : tk("fmSend")}</button>
    </Overlay>
  );
}

// Under the stage steps (full workflow): "Customer declined" before the repair, "Found more work" during it, and what was recorded
export function FlowPanel({ job, items, invoice, quote, profile, wsId, me, mechanic, wsLocked, partsOff, makeSku, stock, onSaveItem, onDeleteItem, onDecline, onMoveStage }) {
  const [modal, setModal] = useState("");
  if (!isFullFlow(profile) || !("declined_at" in job)) return null;
  const st = stageOf(job), more = quotingMore(job);
  const free = !wsLocked && !invoice && !job.is_cancelled && !job.declined_at;
  const canDecline = free && !mechanic && !more && !!onDecline && ["sourcing", "to_quote", "await_customer"].includes(st);
  const canMore = free && "found_more_at" in job && !!onMoveStage && ["parts", "repair"].includes(st);
  if (!job.declined_at && !canDecline && !canMore && !more) return null;
  return (
    <div style={{ ...(job.declined_at || more ? box : { marginBottom: 8 }) }}>
      {job.declined_at && <div style={{ fontSize: 14, overflowWrap: "anywhere" }}><b style={{ color: "var(--red)" }}>{tk("dcBtn")}</b>{job.decline_reason ? `: ${job.decline_reason}` : ""}</div>}
      {!job.declined_at && more && <div style={{ fontSize: 14, fontWeight: 700 }}>🔧 {tk("fmNow")}</div>}
      {canDecline && <button type="button" className="btn btn-ghost btn-sm" style={{ minHeight: 40 }} onClick={() => setModal("decline")}>✕ {tk("dcBtn")}</button>}
      {canMore && <button type="button" className="btn btn-ghost btn-sm" style={{ minHeight: 40 }} onClick={() => setModal("more")}>＋ {tk("fmBtn")}</button>}
      {modal === "decline" && <DeclineModal job={job} items={items} profile={profile} wsId={wsId} me={me} partsOff={partsOff} onSaveItem={onSaveItem} onDecline={onDecline} onClose={() => setModal("")} />}
      {modal === "more" && <MoreModal job={job} items={items} quote={quote} by={me?.name || ""} makeSku={makeSku} stock={stock} onSaveItem={onSaveItem} onDeleteItem={onDeleteItem}
        onSend={() => onMoveStage(job.id, "sourcing", false, { found_more_at: new Date().toISOString() })} onClose={() => setModal("")} />}
    </div>
  );
}
