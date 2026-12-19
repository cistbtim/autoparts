// "Prices are" for the whole supplier page: VatGate asks before the quote opens, VatBar stays on top of it.
const OPTIONS = [["excl", "Excluding VAT"], ["incl", "Including VAT"]];

const Buttons = ({ value, onChange }) => (
  <div style={{ display: "flex", gap: 8 }}>
    {OPTIONS.map(([v, label]) => (
      <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
        className={value === v ? "btn btn-primary" : "btn btn-ghost"}
        style={{ flex: 1, minHeight: 48, justifyContent: "center", fontSize: 15, fontWeight: 700 }}>
        {value === v ? "✓ " : ""}{label}
      </button>
    ))}
  </div>
);

export const VatGate = ({ onChoose }) => (
  <div className="card" style={{ padding: 28, textAlign: "center", maxWidth: 480, margin: "0 auto 32px" }}>
    <h1 style={{ fontSize: 20, marginBottom: 8 }}>Are your prices excluding or including VAT?</h1>
    <p style={{ color: "var(--text2)", fontSize: 14, marginBottom: 18 }}>Choose one to open the quotation. We will remember it for next time.</p>
    <Buttons value="" onChange={onChoose} />
  </div>
);

export const VatBar = ({ value, onChange, note }) => (
  <div className="card" style={{ position: "sticky", top: 0, zIndex: 20, padding: 12, marginBottom: 16, border: "2px solid var(--accent)" }}>
    <div style={{ fontSize: 13, fontWeight: 700, color: "var(--text2)", marginBottom: 8, textAlign: "center" }}>Your prices are</div>
    <Buttons value={value} onChange={onChange} />
    {note && <p role="status" style={{ fontSize: 13, color: "var(--red)", marginTop: 8, textAlign: "center" }}>{note}</p>}
  </div>
);
