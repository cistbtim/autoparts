import { useState } from "react";
import { Overlay, MHead, FL } from "../shared.jsx";
import { checkQuoteInfo } from "../../lib/quoteInfo.js";

const Line = ({ color, children }) => (
  <li style={{ fontSize: 13, color, lineHeight: 1.6 }}>{children}</li>
);

// Small reminder shown inside the Create / Edit Quotation form.
export function QuoteInfoNotice({ job, quote, items, today }) {
  const { required, recommended } = checkQuoteInfo({ job, quote, items, today });
  if (!required.length && !recommended.length) return null;
  return (
    <div style={{ background: "rgba(251,191,36,.15)", border: "1px solid rgba(251,191,36,.5)", borderRadius: 8, padding: "9px 12px", marginBottom: 14, fontSize: 12, lineHeight: 1.6 }}>
      <div style={{ fontWeight: 700 }}>⚠️ Fill in before you send this quote to the customer</div>
      {required.length > 0 && <div><b>Needed:</b> {required.join(" · ")}</div>}
      {recommended.length > 0 && <div style={{ color: "var(--text2)" }}>Better to have: {recommended.join(" · ")}</div>}
    </div>
  );
}

// Opens when the user presses a Send button while needed information is missing.
export function QuoteInfoCheckModal({ job, quote, items, today, locked, onSaveJob, onSendAnyway, onClose }) {
  const { gaps, required, recommended } = checkQuoteInfo({ job, quote, items, today });
  const [f, setF] = useState({});
  const [saving, setSaving] = useState(false);
  // After a save the waiting message still holds the old details, so the user presses Send again.
  const [saved, setSaved] = useState(false);
  const typed = Object.entries(f).filter(([, v]) => v.trim());

  const save = async () => {
    setSaving(true);
    try {
      await onSaveJob({ ...job, ...Object.fromEntries(typed.map(([k, v]) => [k, v.trim()])) });
      setF({}); setSaved(true);
    } catch (e) { alert("Save failed: " + e.message); }
    setSaving(false);
  };

  const fieldLabels = new Set(gaps.map((g) => g.label));
  const otherNeeded = required.filter((r) => !fieldLabels.has(r));
  const otherAdvice = recommended.filter((r) => !fieldLabels.has(r));

  return (
    <Overlay onClose={onClose} maxWidth={480}>
      <MHead title="📋 Check before you quote" onClose={onClose} />
      {required.length === 0 ? (
        <div style={{ padding: "10px 12px", borderRadius: 8, background: "rgba(52,211,153,.12)", border: "1px solid rgba(52,211,153,.35)", color: "var(--green)", fontSize: 13, fontWeight: 600, marginBottom: 14 }}>
          ✅ All needed information is in. Close this and press Send again.
        </div>
      ) : (
        <p style={{ fontSize: 13, color: "var(--text2)", marginBottom: 12 }}>Some information is missing. Please fill it in before the customer gets this quote.</p>
      )}

      {gaps.length > 0 && !locked && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
          {gaps.map((g) => (
            <div key={g.key}>
              <FL label={`${g.label}${g.advice ? " (optional)" : " *"}`} />
              <input className="inp" inputMode={g.inputMode} value={f[g.key] || ""} onChange={(e) => setF((p) => ({ ...p, [g.key]: e.target.value }))} />
            </div>
          ))}
        </div>
      )}
      {gaps.length > 0 && locked && <p style={{ fontSize: 13, marginBottom: 12 }}>Missing: {gaps.map((g) => g.label).join(", ")}</p>}

      {(otherNeeded.length > 0 || otherAdvice.length > 0) && (
        <ul style={{ margin: "0 0 14px", paddingLeft: 18 }}>
          {otherNeeded.map((r) => <Line key={r} color="var(--red)"><b>{r}</b></Line>)}
          {otherAdvice.map((r) => <Line key={r} color="var(--text3)">{r}</Line>)}
        </ul>
      )}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className="btn btn-ghost" style={{ flex: 1 }} onClick={onClose}>{saved ? "Close" : "Cancel"}</button>
        {!saved && <button className="btn btn-ghost" style={{ flex: 1 }} onClick={onSendAnyway}>Send anyway</button>}
        {gaps.length > 0 && !locked && (
          <button className="btn btn-primary" style={{ flex: 1 }} disabled={saving || !typed.length} onClick={save}>{saving ? "Saving…" : "💾 Save"}</button>
        )}
      </div>
    </Overlay>
  );
}
