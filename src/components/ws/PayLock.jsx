import { useState } from "react";
import { FG, FL, MHead, Overlay } from "../shared.jsx";
import { api } from "../../lib/api.js";
import { tk } from "../../lib/i18n.js";
import { payLockText } from "../../lib/payLock.js";
import { RELEASES } from "../../lib/useReleases.js";
import { sendJobMessage } from "../../lib/jobMessages.js";
import { isDbError } from "./wsUtil.js";

const METHODS = ["Cash", "Card", "EFT / Bank Transfer", "Cheque", "Other"];

// "The customer agreed and paid a deposit", noted down in one go
function RecordModal({ quote, pay, fmt, onSave, onClose }) {
  const had = +quote.deposit_paid || 0;
  const [agreed, setAgreed] = useState(true);
  const [amount, setAmount] = useState("") /* never filled in for them: a quick Save must not record money that was not received */;
  const [method, setMethod] = useState(quote.deposit_method || METHODS[2]);
  const [date, setDate] = useState(() => new Date().toLocaleDateString("en-CA"));
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const paid = Math.max(0, parseFloat(amount) || 0), over = had + paid > (+quote.total || 0) + 0.01;
  const save = async () => {
    setBusy(true); setErr("");
    try {
      await onSave({
        ...(agreed && !pay.agreed ? { status: "accepted", ...(quote.confirm_status === "declined" ? { confirm_status: "confirmed", confirmed_at: new Date().toISOString() } : {}) } : {}),
        ...(paid ? { deposit_paid: Math.round((had + paid) * 100) / 100, deposit_method: method, deposit_date: date || null, deposit_ref: [quote.deposit_ref, ref.trim()].filter(Boolean).join(", ") || null } : {}),
      });
    } catch (e) { setErr(`${tk("cdSaveFail")}: ${e.message}`); setBusy(false); }
  };
  return (
    <Overlay onClose={onClose} maxWidth={460}>
      <MHead title={`✅ ${tk("plRecord")}`} onClose={onClose} />
      <p style={{ fontSize: 13, color: "var(--text2)", marginBottom: 12 }}>{tk("plTotal").replace("{total}", fmt(quote.total))}{had > 0 ? ` · ${tk("edPaid").replace("{amount}", fmt(had))}` : ""}</p>
      {!pay.agreed && <label style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 40, fontSize: 14, fontWeight: 700, marginBottom: 12, cursor: "pointer" }}>
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} style={{ width: 20, height: 20 }} />{tk("plAgreed")}
      </label>}
      <FG>
        <div><FL label={tk("plAmount")} /><input className="inp" type="number" min="0" step="0.01" inputMode="decimal" aria-label={tk("plAmount")} placeholder={pay.need > 0.01 ? String(Math.ceil(pay.need * 100) / 100) : "0"} value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
        <div><FL label={tk("plMethod")} /><select className="inp" aria-label={tk("plMethod")} value={method} onChange={(e) => setMethod(e.target.value)}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select></div>
      </FG>
      <FG>
        <div><FL label={tk("plDate")} /><input className="inp" type="date" aria-label={tk("plDate")} value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div><FL label={tk("plRef")} /><input className="inp" aria-label={tk("plRef")} value={ref} onChange={(e) => setRef(e.target.value)} /></div>
      </FG>
      {over && <p style={{ fontSize: 12, color: "var(--red)", marginTop: 8 }}>{tk("plTooMuch")}</p>}
      {err && <p style={{ fontSize: 13, color: "var(--red)", marginTop: 8 }}>{err}</p>}
      <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
        <button type="button" className="btn btn-ghost" style={{ flex: 1 }} onClick={onClose}>{tk("cdCancel")}</button>
        <button type="button" className="btn btn-primary" style={{ flex: 2 }} disabled={busy || over || (!paid && (pay.agreed || !agreed))} onClick={save}>{tk(busy ? "cdSaving" : "cdSave")}</button>
      </div>
    </Overlay>
  );
}

function ReleaseModal({ job, pay, onSave, onClose }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <Overlay onClose={onClose} maxWidth={440}>
      <MHead title={`🔓 ${tk("plRelease")}: ${job.vehicle_reg || job.id}`} onClose={onClose} />
      <p style={{ fontSize: 14, marginBottom: 12 }}>{tk(`plWhy_${pay.reason}`)} {tk("plReleaseHint")}</p>
      <FL label={`${tk("plReason")} *`} />
      <textarea className="inp" rows={2} aria-label={tk("plReason")} value={reason} onChange={(e) => setReason(e.target.value)} />
      {err && <p style={{ fontSize: 13, color: "var(--red)", marginTop: 8 }}>{err}</p>}
      <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
        <button type="button" className="btn btn-ghost" style={{ flex: 1 }} onClick={onClose}>{tk("cdCancel")}</button>
        <button type="button" className="btn btn-primary" style={{ flex: 2 }} disabled={busy || !reason.trim()}
          onClick={async () => { setBusy(true); try { await onSave(reason.trim()); } catch (e) { setErr(`${tk("cdSaveFail")}: ${e.message}`); setBusy(false); } }}>{tk(busy ? "cdSaving" : "plRelease")}</button>
      </div>
    </Overlay>
  );
}

// On the job screen: what is still missing before repair and ordering, and the two ways to go on
export function PayPanel({ job, pay, wsId, me, canSeeMoney, wsLocked, fmt, onSaved, onReleased }) {
  const [modal, setModal] = useState("");
  if (!pay.ready || pay.ok || !pay.before || (!pay.locked && !pay.quote)) return null;
  const isOwner = me?.role === "main";
  const record = async (patch) => {
    const res = await api.patch("workshop_quotes", "id", pay.quote.id, patch);
    if (isDbError(res)) throw new Error(res.message || res.code);
    setModal("");
    await onSaved();
  };
  const release = async (reason) => {
    const res = await api.insert(RELEASES, { workshop_id: String(wsId), job_id: job.id, released_by: me.name, reason });
    if (isDbError(res)) throw new Error(res.message || res.code);
    // Also shown in the job's messages; the release itself is already saved, so a failure here changes nothing
    await sendJobMessage({ wsId, jobId: job.id, me, to: "memo", body: `🔓 ${tk("plReleased")}: ${reason}` }).catch(() => {});
    setModal("");
    await onReleased();
  };
  return (
    <div role="status" style={{ background: pay.locked ? "rgba(251,191,36,.16)" : "var(--surface)", border: `1px solid ${pay.locked ? "rgba(251,191,36,.5)" : "var(--border)"}`, borderRadius: 10, padding: "10px 12px", marginBottom: 8 }}>
      <div style={{ fontSize: 14, fontWeight: 700, overflowWrap: "anywhere" }}>{pay.locked ? payLockText(pay) : tk(`plWhy_${pay.reason}`)}{canSeeMoney && pay.reason === "deposit" ? ` ${tk("plNeed").replace("{amount}", fmt(Math.ceil(pay.need * 100) / 100))}` : ""}</div>
      {!wsLocked && (canSeeMoney || isOwner) && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
          {canSeeMoney && pay.quote && <button type="button" className="btn btn-primary btn-sm" onClick={() => setModal("record")}>✅ {tk("plRecord")}</button>}
          {isOwner && pay.locked && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setModal("release")}>🔓 {tk("plRelease")}</button>}
        </div>
      )}
      {modal === "record" && <RecordModal quote={pay.quote} pay={pay} fmt={fmt} onSave={record} onClose={() => setModal("")} />}
      {modal === "release" && <ReleaseModal job={job} pay={pay} onSave={release} onClose={() => setModal("")} />}
    </div>
  );
}
