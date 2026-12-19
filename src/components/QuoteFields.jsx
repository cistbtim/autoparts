import { NOTES_MAX, PART_NO_MAX } from "../lib/quoteForm.js";

// The quote inputs shown by both supplier portals. 16px text stops phones zooming in on focus.
export function QuoteFields({ idPrefix, value, errors = {}, onChange, vatHint }) {
  const set = (k) => (e) => onChange(k, e.target.value);
  const needsLead = +value.stock > 0;

  const field = (key, label, control, hint) => (
    <div style={{ marginBottom: 14 }}>
      <label className="lbl" htmlFor={`${idPrefix}-${key}`}>{label}</label>
      {control({
        id: `${idPrefix}-${key}`,
        className: "inp",
        value: value[key],
        onChange: set(key),
        "aria-invalid": !!errors[key],
        style: { fontSize: 16, minHeight: 44, ...(errors[key] ? { borderColor: "var(--red)" } : {}) },
      })}
      {errors[key]
        ? <div role="alert" style={{ fontSize: 13, color: "var(--red)", marginTop: 4 }}>{errors[key]}</div>
        : hint && <div style={{ fontSize: 12, color: "var(--text3)", marginTop: 4 }}>{hint}</div>}
    </div>
  );

  return (
    <>
      {field("partNo", "Your Part Number / Reference", (p) =>
        <input {...p} maxLength={PART_NO_MAX} placeholder="Your internal part number or reference code" style={{ ...p.style, fontFamily: "DM Mono,monospace" }} />,
        "Check this and correct it if needed. We save it for future orders.")}
      {field("price", "Your Price *", (p) => <input {...p} inputMode="decimal" placeholder="0.00" />)}
      {field("vat", "Prices are *", (p) =>
        <select {...p}>
          <option value="" disabled>Choose one</option>
          <option value="excl">Excluding VAT</option>
          <option value="incl">Including VAT</option>
        </select>, vatHint)}
      {field("stock", "Available stock *", (p) => <input {...p} inputMode="numeric" placeholder="e.g. 5" />, "Quantity you have. 0 means no stock.")}
      {field("lead", `Lead time (days)${needsLead ? " *" : ""}`, (p) => <input {...p} inputMode="numeric" placeholder="e.g. 3" />, "0 = same day")}
      {field("notes", "Notes (MOQ, conditions...)", (p) => <textarea {...p} maxLength={NOTES_MAX} />)}
    </>
  );
}
