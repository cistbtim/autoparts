import { useEffect, useState } from "react";
import { MHead, Overlay } from "../shared.jsx";
import { tk } from "../../lib/i18n.js";

// Supplier prices side by side: one row per part, one column per supplier (a card per part on a phone).
// Compared after discount and excluding VAT; the cost that is saved stays the price including VAT.
// data = compareOffers(...) from lib/supplierPrices.js

const usable = (o) => !!o && !o.noStock && o.incl > 0;

export function PriceCompare({ data, taxRate, fmt, locked, onPick, onConfirmVat, onAsk, onClose }) {
  const [narrow, setNarrow] = useState(() => window.innerWidth < 700);
  const [how, setHow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [vatFor, setVatFor] = useState(null); // supplier column whose VAT basis is being confirmed
  useEffect(() => {
    const f = () => setNarrow(window.innerWidth < 700);
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, []);
  const { cols, rows, asked, answered } = data;
  const run = async (fn) => {
    if (busy) return;
    setBusy(true); setErr("");
    try { await fn(); } catch (e) { setErr(`${tk("cdSaveFail")}: ${e.message}`); }
    setBusy(false);
  };
  const pick = (row, o) => run(() => onPick(row.item, o));
  const best = rows.filter((r) => r.best && r.chosen !== r.best.col.key);
  const pickBest = () => {
    const changes = best.filter((r) => r.item.price_locked);
    if (changes.length && !window.confirm(tk("pcBestConfirm").replace("{names}", changes.map((r) => r.item.description).join(", ")))) return;
    run(async () => { for (const r of best) await onPick(r.item, r.best); });
  };
  const explain = (o) => [
    fmt(o.entered),
    o.discount > 0 && `− ${o.discount}%`,
    o.vatExcluded ? tk("pcWasExcl") : `${tk("pcWasIncl")} ÷ ${1 + (+taxRate || 0) / 100}`,
  ].filter(Boolean).join(" ");
  const nowPay = (o) => tk("pcPay").replace("{price}", fmt(o.incl));
  const vatButton = (c, o) => o.vatUnsure && !locked && (
    <button className="btn btn-ghost btn-sm" disabled={busy} style={{ color: "var(--yellow)", borderColor: "var(--yellow)", marginTop: 4 }} onClick={() => setVatFor(c)}>⚠️ {tk("pcVatAsk")}</button>
  );
  const extra = (o) => (<>
    {o.toOrder && <div style={{ fontSize: 11, color: "var(--text3)" }}>📦 {tk("pcToOrder")}</div>}
    {o.note && <div style={{ fontSize: 11, color: "var(--text3)", overflowWrap: "anywhere" }}>{o.note}</div>}
    {how && <div style={{ fontSize: 11, color: "var(--text2)" }}>{explain(o)}<br />{nowPay(o)}</div>}
  </>);
  const priceButton = (row, c, o, isBest) => {
    const on = row.chosen === c.key;
    return (
      <button aria-pressed={on} disabled={busy || locked} onClick={() => pick(row, { col: c, offer: o })}
        aria-label={`${row.item.description}: ${c.name} ${fmt(o.ex)}`}
        style={{ width: "100%", minHeight: 44, padding: "6px 10px", borderRadius: 8, textAlign: narrow ? "right" : "left", fontFamily: "inherit", color: "var(--text)", cursor: busy || locked ? "default" : "pointer",
          background: o.vatUnsure ? "rgba(217,119,6,.14)" : on ? "rgba(255,122,46,.12)" : "var(--surface2)", border: on ? "2px solid var(--accent)" : `1px solid ${o.vatUnsure ? "var(--yellow)" : "var(--border)"}` }}>
        <span style={{ fontFamily: "Rajdhani,sans-serif", fontSize: 17, fontWeight: 700 }}>{fmt(o.ex)}</span>
        {isBest && <span style={{ fontSize: 11, fontWeight: 700, color: "var(--green)", marginLeft: 6, display: "inline-block", whiteSpace: "nowrap" }}>★ {tk("pcBest")}</span>}
        {on && <div style={{ fontSize: 11, fontWeight: 700, color: "var(--accent)" }}>✓ {tk("pcChosen")}</div>}
      </button>
    );
  };
  const none = (row, c) => {
    const o = c.offers[row.item.id];
    if (o?.noStock) return <span style={{ color: "var(--red)", fontSize: 12, fontWeight: 600 }}>{tk("pcNoStock")}</span>;
    if (c.answered) return <span style={{ color: "var(--text3)", fontSize: 12 }}>{c.asked.has(row.item.id) ? tk("pcNoPrice") : "—"}</span>;
    return <span style={{ color: "var(--text3)", fontSize: 12 }}>{c.asked.has(row.item.id) ? tk("pcWaiting") : "—"}</span>;
  };
  const isBest = (row, c) => row.offers.length > 1 && row.best && Math.abs(row.best.offer.ex - c.offers[row.item.id].ex) < 0.005;
  const cell = { padding: 8, borderBottom: "1px solid var(--border)", verticalAlign: "top" };
  const stick = { position: "sticky", left: 0, background: "var(--surface)", zIndex: 1 };
  return (
    <Overlay onClose={onClose} maxWidth={narrow ? undefined : Math.min(1200, 320 + cols.length * 190)}>
      <MHead title={`⚖️ ${tk("pcTitle")}`} sub={`${tk("pcCount").replace("{asked}", asked).replace("{answered}", answered)} · ${tk("pcBasis")}`} onClose={onClose} />
      {asked < 3 && !locked && (
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", fontSize: 13, color: "var(--text2)", marginBottom: 12 }}>
          <span style={{ flex: 1, minWidth: 180 }}>{tk("ssFewer")}</span>
          {onAsk && <button className="btn btn-ghost btn-sm" style={{ minHeight: 36 }} onClick={onAsk}>📲 {tk("pcAskMore")}</button>}
        </div>
      )}
      {err && <div role="alert" style={{ color: "var(--red)", fontSize: 13, marginBottom: 10 }}>{err}</div>}
      {vatFor && (
        <div role="alertdialog" aria-label={tk("pcVatAsk")} style={{ border: "1px solid var(--yellow)", background: "rgba(217,119,6,.1)", borderRadius: 10, padding: 12, marginBottom: 12 }}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>{tk("pcVatQuestion").replace("{name}", vatFor.name)}</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {[["scVatIncl", true], ["scVatExcl", false]].map(([k, v]) => (
              <button key={k} className="btn btn-primary btn-sm" style={{ minHeight: 40 }} disabled={busy} onClick={() => run(async () => { await onConfirmVat(vatFor, v); setVatFor(null); })}>{tk(k)}</button>
            ))}
            <button className="btn btn-ghost btn-sm" style={{ minHeight: 40 }} disabled={busy} onClick={() => setVatFor(null)}>{tk("cfCancel")}</button>
          </div>
        </div>
      )}
      {narrow ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {rows.map((row) => {
            const rest = cols.filter((c) => !usable(c.offers[row.item.id]) && (c.offers[row.item.id] || c.asked.has(row.item.id)));
            return (
              <div key={row.item.id} style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 12 }}>
                <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8, overflowWrap: "anywhere" }}>{row.item.description}{+row.item.qty > 1 ? ` ×${+row.item.qty}` : ""}</div>
                {row.offers.map(({ col, offer }) => (
                  <div key={col.key} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1.2fr)", gap: 8, alignItems: "start", marginBottom: 6 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, paddingTop: 6, overflowWrap: "anywhere" }}>{col.name}{extra(offer)}{vatButton(col, offer)}</div>
                    {priceButton(row, col, offer, isBest(row, col))}
                  </div>
                ))}
                {!row.offers.length && !rest.length && <div style={{ fontSize: 13, color: "var(--text3)" }}>{tk("pcNotAsked")}</div>}
                {rest.map((c) => <div key={c.key} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13, padding: "4px 0", color: "var(--text3)" }}><span>{c.name}</span>{none(row, c)}</div>)}
              </div>
            );
          })}
        </div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", fontSize: 13 }}>
            <thead><tr>
              <th style={{ ...cell, ...stick, textAlign: "left", minWidth: 170 }}>{tk("pcPart")}</th>
              {cols.map((c) => <th key={c.key} style={{ ...cell, textAlign: "left", minWidth: 160 }}>{c.name}{c.supplier?.discount_pct > 0 && <span style={{ fontWeight: 600, color: "var(--text3)" }}> −{+c.supplier.discount_pct}%</span>}</th>)}
            </tr></thead>
            <tbody>{rows.map((row) => (
              <tr key={row.item.id}>
                <td style={{ ...cell, ...stick, fontWeight: 700, overflowWrap: "anywhere" }}>{row.item.description}{+row.item.qty > 1 ? ` ×${+row.item.qty}` : ""}</td>
                {cols.map((c) => { const o = c.offers[row.item.id]; return <td key={c.key} style={cell}>{usable(o) ? <>{priceButton(row, c, o, isBest(row, c))}{extra(o)}{vatButton(c, o)}</> : none(row, c)}</td>; })}
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
        <button className="btn btn-ghost" style={{ minHeight: 44 }} aria-pressed={how} onClick={() => setHow(!how)}>{tk(how ? "pcHideHow" : "pcShowHow")}</button>
        {!locked && best.length > 0 && <button className="btn btn-primary" style={{ minHeight: 44, flex: "1 1 220px" }} disabled={busy} onClick={pickBest}>{busy ? "⏳" : `★ ${tk("pcPickBest")}`}</button>}
      </div>
      <div style={{ fontSize: 12, color: "var(--text3)", marginTop: 8 }}>{tk(locked ? "pcLocked" : "pcHint")}</div>
    </Overlay>
  );
}
