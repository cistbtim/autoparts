import { useState } from "react";
import { tk } from "../../lib/i18n.js";

// What an inspection found: work to do and parts to order, listed right under the problem.
// They are ordinary job items (found_in = the checklist line, damage or removed part they came from),
// so the supplier inquiry, quotation and order use them without typing anything again.
// Prices are never shown here: mechanics fill this in.

const newItem = (jobId, type, name, qty, note, source, by, makeSku) => ({
  job_id: jobId, type, description: name, qty, unit_price: 0, total: 0, remark: note,
  ...(type === "part" ? { part_sku: makeSku(name) } : {}),
  found_in: source.id, photo_urls: source.photos, added_by: by,
});

// source = { id, photos, name? }. quick: one tap turns `source.name` into a part to order.
export function CheckFindings({ jobId, source, items, by, makeSku, stock = [], locked, quick = false, onSave, onDelete }) {
  const [form, setForm] = useState(null); // { type, name, qty, note }
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const mine = items.filter((i) => i.found_in === source.id);
  const add = async (f) => {
    const name = f.name.trim();
    if (!name || busy) return;
    setBusy(true); setErr("");
    try {
      // A part already in stock keeps its own number, so it is not listed twice under two numbers
      const known = f.type === "part" && stock.find((s) => (s.name || "").trim().toLowerCase() === name.toLowerCase());
      await onSave(newItem(jobId, f.type, name, Math.max(1, Math.round(+f.qty || 1)), f.note.trim(), source, by, known?.sku ? () => known.sku : makeSku));
      setForm(null);
    } catch (e) { setErr(`${tk("cdSaveFail")}: ${e.message}`); }
    setBusy(false);
  };
  const remove = async (i) => {
    if (busy || !window.confirm(tk("cfRemove").replace("{name}", i.description))) return;
    setBusy(true); setErr("");
    try { await onDelete(i.id); } catch (e) { setErr(`${tk("cdSaveFail")}: ${e.message}`); }
    setBusy(false);
  };
  const open = (type) => setForm({ type, name: type === "part" || !source.name ? "" : source.name, qty: 1, note: "" });
  if (locked && !mine.length) return null;
  const listId = `cf-${source.id}`;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {mine.map((i) => (
        <div key={i.id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, padding: "6px 10px", borderRadius: 8, background: "var(--surface2)", border: "1px solid var(--border)" }}>
          <span aria-hidden="true">{i.type === "labour" ? "🔧" : "🔩"}</span>
          <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}><b>{i.description}</b>{+i.qty > 1 ? ` ×${+i.qty}` : ""}
            {i.remark ? <span style={{ color: "var(--text3)" }}> · {i.remark}</span> : null}</span>
          {!locked && <button className="btn btn-ghost btn-sm" disabled={busy} aria-label={`${tk("cfRemove").replace("{name}", i.description)}`} onClick={() => remove(i)}>✕</button>}
        </div>
      ))}
      {!locked && !form && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {quick
            ? !mine.length && <button className="btn btn-ghost btn-sm" style={{ minHeight: 36 }} disabled={busy} onClick={() => add({ type: "part", name: source.name, qty: 1, note: "" })}>🔩 {tk("cfOrderNew")}</button>
            : <>
              <button className="btn btn-ghost btn-sm" style={{ minHeight: 36 }} onClick={() => open("labour")}>+ {tk("cfWork")}</button>
              <button className="btn btn-ghost btn-sm" style={{ minHeight: 36 }} onClick={() => open("part")}>+ {tk("cfPart")}</button>
            </>}
        </div>
      )}
      {form && (
        <form onSubmit={(e) => { e.preventDefault(); add(form); }} style={{ display: "flex", flexDirection: "column", gap: 6, padding: 10, borderRadius: 8, border: "1px solid var(--accent)" }}>
          <div style={{ fontSize: 12, fontWeight: 700 }}>{tk(form.type === "part" ? "cfPart" : "cfWork")}</div>
          <div style={{ display: "flex", gap: 6 }}>
            <input className="inp" autoFocus style={{ flex: 1, minWidth: 0 }} list={form.type === "part" ? listId : undefined} value={form.name}
              placeholder={tk(form.type === "part" ? "cfPartName" : "cfWorkName")} aria-label={tk(form.type === "part" ? "cfPartName" : "cfWorkName")} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            {form.type === "part" && <input className="inp" type="number" min="1" step="1" inputMode="numeric" style={{ width: 64, textAlign: "center" }} value={form.qty} aria-label={tk("cfQty")} onChange={(e) => setForm({ ...form, qty: e.target.value })} />}
          </div>
          {form.type === "part" && form.name.trim().length > 1 && <datalist id={listId}>
            {stock.filter((s) => (s.name || "").toLowerCase().includes(form.name.trim().toLowerCase())).slice(0, 8).map((s) => <option key={s.id} value={s.name} />)}
          </datalist>}
          <input className="inp" value={form.note} placeholder={tk("cfNote")} aria-label={tk("cfNote")} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          {source.photos.length > 0 && <div style={{ fontSize: 12, color: "var(--text3)" }}>📷 {tk("cfPhotos").replace("{n}", source.photos.length)}</div>}
          <div style={{ display: "flex", gap: 6 }}>
            <button type="button" className="btn btn-ghost btn-sm" style={{ flex: 1, minHeight: 40 }} onClick={() => { setForm(null); setErr(""); }}>{tk("cfCancel")}</button>
            <button className="btn btn-primary btn-sm" style={{ flex: 2, minHeight: 40 }} disabled={busy || !form.name.trim()}>{busy ? "⏳" : tk("cfAdd")}</button>
          </div>
        </form>
      )}
      {err && <div role="alert" style={{ fontSize: 12, color: "var(--red)" }}>{err}</div>}
    </div>
  );
}

// "Inspection finished": the job moves on and the estimator is told
export function SubmitFindings({ items, issues, unchecked, onSubmit }) {
  const [busy, setBusy] = useState(false);
  const parts = items.filter((i) => i.type !== "labour" && (i.description || "").trim()).length;
  const work = items.filter((i) => i.type === "labour" && (i.description || "").trim()).length;
  const listed = new Set(items.map((i) => i.found_in).filter(Boolean));
  const empty = issues.filter((i) => !listed.has(i.key));
  const go = async () => {
    if (!parts && !work && !window.confirm(tk("cfNoProblem"))) return;
    setBusy(true);
    await onSubmit(parts ? "sourcing" : "to_quote");
    setBusy(false);
  };
  return (
    <div style={{ borderTop: "6px solid var(--bg)", padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ fontSize: 14, fontWeight: 700 }}>{tk("cfListed").replace("{parts}", parts).replace("{work}", work)}</div>
      {empty.length > 0 && <div style={{ fontSize: 13, color: "var(--yellow)", fontWeight: 600 }}>⚠️ {tk("cfEmpty").replace("{names}", empty.map((i) => i.label).join(", "))}</div>}
      {unchecked > 0 && <div style={{ fontSize: 12, color: "var(--text3)" }}>{tk("cfUnchecked").replace("{n}", unchecked)}</div>}
      <button className="btn btn-primary" style={{ minHeight: 48, fontSize: 15 }} disabled={busy} onClick={go}>{busy ? "⏳" : `✅ ${tk("cfSubmit")}`}</button>
      <div style={{ fontSize: 12, color: "var(--text3)" }}>{tk(parts ? "cfThenPrices" : "cfThenQuote")}</div>
    </div>
  );
}
