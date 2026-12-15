import { useState, useEffect, useMemo } from "react";
import { fmtAmt } from "../lib/helpers.js";
import { quoteHistoryForPart, partNoKind, normPartNo } from "../lib/partNo.js";
import { FL } from "./shared.jsx";

const fmtD = (iso) => (iso ? String(iso).slice(0, 10) : "—");

// Every supplier quote line (Return Quote) saved against this library part, lowest price marked.
export function PartQuoteHistory({ partId }) {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    let alive = true;
    setRows(null);
    quoteHistoryForPart(partId).then(r => { if (alive) setRows(r); }).catch(() => { if (alive) setRows([]); });
    return () => { alive = false; };
  }, [partId]);
  const lowest = useMemo(() => {
    const priced = (rows || []).filter(r => !r.no_stock && +r.price_incl_vat > 0);
    return priced.length ? Math.min(...priced.map(r => +r.price_incl_vat)) : null;
  }, [rows]);
  if (rows === null) return <div style={{ fontSize: 12, color: "var(--text3)", padding: "8px 0" }}>Loading quote history…</div>;
  return (
    <div style={{ marginBottom: 18 }}>
      <FL label={`💰 Supplier Quote History (${rows.length})`} />
      {!rows.length ? (
        <div style={{ fontSize: 12, color: "var(--text3)", padding: "6px 0" }}>
          No quotes yet. Prices appear here when a Return Quote from CS Auto Spares, Jabu or Grandmark is saved with this part's number.
        </div>
      ) : (
        <div style={{ border: "1px solid var(--border)", borderRadius: 10, overflow: "hidden" }}>
          {rows.map(r => {
            const isLow = lowest != null && !r.no_stock && +r.price_incl_vat === lowest;
            return (
              <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "7px 12px", borderBottom: "1px solid var(--border)", background: isLow ? "rgba(52,211,153,.10)" : "transparent" }}>
                <div style={{ flex: "1 1 140px", minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{r.supplier_name || "—"}</div>
                  <div style={{ fontSize: 11, color: "var(--text3)" }}>
                    {fmtD(r.quoted_at)}{r.quote_ref ? ` · Quote ${r.quote_ref}` : ""}
                  </div>
                </div>
                <span style={{ fontFamily: "DM Mono,monospace", fontSize: 12, color: "var(--green)" }}>{r.supplier_part_no || "—"}</span>
                <div style={{ textAlign: "right", minWidth: 110 }}>
                  {r.no_stock
                    ? <span style={{ fontSize: 12, color: "var(--red)", fontWeight: 700 }}>No stock</span>
                    : <>
                        <div style={{ fontWeight: 800, fontSize: 14, fontFamily: "Rajdhani,sans-serif" }}>{fmtAmt(r.price_incl_vat)} <span style={{ fontSize: 10, color: "var(--text3)", fontWeight: 600 }}>incl VAT</span></div>
                        <div style={{ fontSize: 10, color: "var(--text3)" }}>{fmtAmt(r.price_ex_vat)} ex VAT</div>
                      </>}
                </div>
                {isLow && <span style={{ fontSize: 10, fontWeight: 800, color: "var(--green)", background: "rgba(52,211,153,.18)", borderRadius: 5, padding: "2px 7px" }}>🏆 LOWEST</span>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const isMitGroup = (n) => /^(MIT|MITCT)$/i.test((n || "").trim());
const isGmGroup = (n) => /^(GR|GRCT)$/i.test((n || "").trim());
const CopyBtn = ({ text, label = "📋 Copy" }) => {
  const [ok, setOk] = useState(false);
  return (
    <button type="button" className="btn btn-ghost btn-xs" onClick={() => { navigator.clipboard?.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500); }}>
      {ok ? "✓ Copied" : label}
    </button>
  );
};

// "Generate inquiry": one block per ticked supplier, using the number THAT supplier understands
// (MIT / CS / Jabu → the MIT number, Grandmark → the Grandmark number). Phone and message are shown and copied separately.
// Nothing is sent automatically.
export function PartRfqGenerator({ part, partSuppliers = [], suppliers = [] }) {
  const [qty, setQty] = useState(1);
  const [sel, setSel] = useState(null);   // {supplierId: bool}, null = defaults

  const model = useMemo(() => {
    const nameOf = (id) => (suppliers.find(s => String(s.id) === String(id))?.name) || "";
    const numbers = partSuppliers
      .filter(ps => (ps.supplier_part_no || "").trim())
      .map(ps => ({ ps, name: ps.supplier?.name || nameOf(ps.supplier_id) }));
    // numbering systems present on this part
    const mitNo = (numbers.find(x => isMitGroup(x.name)) || numbers.find(x => partNoKind(x.name) === "cs" || partNoKind(x.name) === "jabu"))?.ps.supplier_part_no || "";
    const out = [];
    const seen = new Set();
    const add = (sup, number, def) => {
      if (!sup || seen.has(String(sup.id))) return;
      seen.add(String(sup.id));
      out.push({ id: String(sup.id), name: sup.name, phone: sup.phone || "", number: normPartNo(number) ? number : "", def });
    };
    numbers.forEach(({ ps, name }) => {
      const sup = ps.supplier || suppliers.find(s => String(s.id) === String(ps.supplier_id));
      if (!sup) return;
      const k = partNoKind(name);
      const own = ps.supplier_part_no;
      const number = isGmGroup(name) ? own : (isMitGroup(name) || k === "cs" || k === "jabu") ? (mitNo || own) : own;
      add(sup, number, isMitGroup(name) || isGmGroup(name));
    });
    // CS / Jabu are quoted by the MIT number even when they have no link of their own yet
    if (mitNo) suppliers.filter(s => ["cs", "jabu"].includes(partNoKind(s.name))).forEach(s => add(s, mitNo, false));
    return out;
  }, [partSuppliers, suppliers]);

  const checked = (m) => (sel ? !!sel[m.id] : m.def);
  const toggle = (m) => setSel(prev => ({ ...(prev || Object.fromEntries(model.map(x => [x.id, x.def]))), [m.id]: !checked(m) }));
  const vehicle = [part?.make, part?.model].filter(Boolean).join(" ");
  const msgFor = (m) => [
    "Hi, please quote price and availability:",
    "",
    `${m.number || part?.sku || ""} — ${part?.name || ""}`,
    vehicle ? `Vehicle: ${vehicle}` : "",
    `Qty: ${qty || 1}`,
    "",
    "Thank you",
  ].filter((l, i, a) => l !== "" || (i > 0 && a[i - 1] !== "")).join("\n");

  if (!model.length) return (
    <div style={{ background: "var(--surface2)", borderRadius: 10, padding: "10px 12px", marginBottom: 14, fontSize: 12, color: "var(--text3)" }}>
      ✉️ <b>Generate inquiry</b> — link suppliers with part numbers on the Suppliers tab first (MIT, GR, GRCT, CS, Jabu …).
    </div>
  );
  const picked = model.filter(checked);
  return (
    <div style={{ border: "1px solid var(--border)", borderRadius: 12, padding: "10px 12px", marginBottom: 16, background: "var(--surface2)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
        <div style={{ fontWeight: 800, fontSize: 14 }}>✉️ Generate inquiry <span style={{ fontSize: 11, color: "var(--text3)", fontWeight: 600 }}>(copy only — nothing is sent)</span></div>
        <label style={{ marginLeft: "auto", fontSize: 12, display: "flex", alignItems: "center", gap: 6 }}>Qty
          <input className="inp" type="number" min="1" value={qty} onChange={e => setQty(e.target.value)} style={{ width: 70, padding: "3px 8px" }} />
        </label>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
        {model.map(m => (
          <label key={m.id} style={{ display: "flex", alignItems: "center", gap: 6, padding: "4px 10px", borderRadius: 99, cursor: "pointer", fontSize: 12, fontWeight: 700,
            border: `1px solid ${checked(m) ? "var(--accent)" : "var(--border)"}`, background: checked(m) ? "rgba(255,122,46,.12)" : "transparent" }}>
            <input type="checkbox" checked={checked(m)} onChange={() => toggle(m)} style={{ accentColor: "var(--accent)" }} />
            {m.name}
            <span style={{ fontFamily: "DM Mono,monospace", fontWeight: 600, fontSize: 11, color: "var(--green)" }}>{m.number}</span>
          </label>
        ))}
      </div>
      {!picked.length && <div style={{ fontSize: 12, color: "var(--text3)" }}>Tick at least one supplier.</div>}
      {picked.map(m => (
        <div key={m.id} style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, padding: "9px 11px", marginBottom: 8 }}>
          <div style={{ fontWeight: 800, fontSize: 13, marginBottom: 6 }}>{m.name}</div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
            <span style={{ fontSize: 11, color: "var(--text3)", width: 44 }}>Phone</span>
            <span style={{ fontFamily: "DM Mono,monospace", fontWeight: 700, flex: 1, fontSize: 13 }}>{m.phone || <span style={{ color: "var(--yellow)", fontFamily: "inherit", fontWeight: 600 }}>⚠ no phone saved for this supplier</span>}</span>
            {m.phone && <CopyBtn text={m.phone.replace(/[^\d+]/g, "")} label="📋 Copy number" />}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
            <span style={{ fontSize: 11, color: "var(--text3)", width: 44, paddingTop: 6 }}>Text</span>
            <pre style={{ flex: 1, margin: 0, whiteSpace: "pre-wrap", fontFamily: "inherit", fontSize: 12, background: "var(--surface2)", borderRadius: 8, padding: "6px 9px" }}>{msgFor(m)}</pre>
            <CopyBtn text={msgFor(m)} label="📋 Copy text" />
          </div>
        </div>
      ))}
    </div>
  );
}
