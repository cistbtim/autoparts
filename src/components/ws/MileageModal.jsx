import { useState } from "react";
import { Overlay, MHead, FL } from "../shared.jsx";
import { jobKmProblem, kmProblem, lastKnownKm } from "../../lib/mileage.js";

export function MileageModal({ job, jobs, what, onSave, onSkip, onClose }) {
  const lastKm = lastKnownKm(job, jobs);
  const [km, setKm] = useState("");
  const [sure, setSure] = useState(0); // the odd-looking value the user was already warned about
  const [busy, setBusy] = useState(false);
  const value = parseInt(km, 10) || 0;
  const warn = value > 0 ? kmProblem(value, lastKm) : "";
  const save = async () => {
    if (warn && sure !== value) { setSure(value); return; }
    setBusy(true);
    try { await onSave(value, !!warn); } catch (e) { alert("Save failed: " + e.message); setBusy(false); }
  };
  return (
    <Overlay onClose={onClose} maxWidth={440}>
      <MHead title="🛣️ Enter the current mileage" onClose={onClose} />
      <p style={{ fontSize: 13, color: "var(--text2)", marginBottom: 14 }}>
        <b style={{ color: "var(--text)" }}>{job.vehicle_reg || "This car"}:</b> {jobKmProblem(job, jobs)} Please read it from the dashboard before you start the {what}.
      </p>
      <FL label="Current mileage (km) *" />
      <input className="inp" type="number" min="0" inputMode="numeric" autoFocus value={km} onChange={(e) => setKm(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && value && !busy) save(); }} placeholder="e.g. 144555" style={{ fontSize: 18, fontWeight: 700 }} />
      {lastKm > 0 && <div style={{ fontSize: 12, color: "var(--text3)", marginTop: 6 }}>Earlier visit: {lastKm.toLocaleString()} km</div>}
      {warn && sure === value && <div style={{ fontSize: 13, color: "var(--red)", marginTop: 8 }}>⚠️ {warn} Press again if it is really correct.</div>}
      <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
        <button className="btn btn-ghost" style={{ flex: 1 }} disabled={busy} onClick={onSkip}>Car not here, skip</button>
        <button className="btn btn-primary" style={{ flex: 1 }} disabled={busy || !value} onClick={save}>
          {busy ? "Saving…" : warn && sure === value ? "Yes, it is correct" : "💾 Save & continue"}
        </button>
      </div>
    </Overlay>
  );
}
