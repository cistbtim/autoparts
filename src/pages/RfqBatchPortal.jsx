// Public supplier page ?rfqb=<batch_token>: quote every part in one batch.
// Reads and writes only through the two security definer RPCs in docs/supplier_batch_quote.sql.
import { useState, useEffect, useCallback } from "react";
import { api, SUPABASE_URL, SUPABASE_KEY } from "../lib/api.js";
import { CSS } from "../styles.js";
import { ShopHeader } from "../components/ShopHeader.jsx";
import { PORTAL_BG, CARD_TINTS } from "../lib/portalColors.js";
import { PartPhoto } from "../components/PartPhoto.jsx";
import { readVat, saveVat } from "../lib/vatMemory.js";
import { VatGate, VatBar } from "../components/VatChoice.jsx";
import { QuoteFields } from "../components/QuoteFields.jsx";
import { validateQuote, quoteValues, hasQuoteInput } from "../lib/quoteForm.js";

const rpc = async (fn, args) => {
  const resp = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  if (!resp.ok) throw new Error(`${fn} failed (${resp.status})`);
  return resp.json();
};

const str = (v) => (v === null || v === undefined ? "" : String(v));

// Which table the token belongs to: Procurement inquiries, or Branch Transfer / RFQ quotes.
const SOURCES = {
  inquiries: { get: "get_rfq_batch", submit: "submit_rfq_batch_line", idArg: "p_inquiry_id", open: ["pending", "replied"] },
  quotes: { get: "get_rfq_quote_batch", submit: "submit_rfq_quote_batch_line", idArg: "p_quote_id", open: ["pending", "quoted", "not_available"] },
};

const toCard = (line, source) => ({
  line,
  savedVat: str(line.reply_vat), // what the stored quote says
  form: {
    partNo: str(line.supplier_part_no), price: str(line.reply_price), stock: str(line.reply_stock),
    lead: str(line.reply_lead_days), vat: "", notes: str(line.reply_notes),
  },
  quoted: line.reply_price !== null && line.reply_price !== undefined,
  locked: !SOURCES[source].open.includes(line.status),
  dirty: false,
  saving: false,
  saved: false,
  errors: {},
  error: "",
});

const Shell = ({ branchId, children }) => (
  <div style={{ background: PORTAL_BG, minHeight: "100vh", padding: 16 }}>
    <style>{CSS}</style>
    <div className="portal-wrap">
      <ShopHeader branchId={branchId} />
      {children}
    </div>
  </div>
);

const Message = ({ title, text, children }) => (
  <Shell>
    <div className="card" style={{ padding: 28, textAlign: "center" }}>
      <h1 style={{ fontSize: 20, marginBottom: 8 }}>{title}</h1>
      <p style={{ color: "var(--text2)", fontSize: 14 }}>{text}</p>
      {children}
    </div>
  </Shell>
);

export function RfqBatchPortalPage({ token }) {
  const [state, setState] = useState("loading"); // loading | ok | invalid | expired | error
  const [supplier, setSupplier] = useState("");
  const [branchId, setBranchId] = useState(null);
  const [cards, setCards] = useState([]);
  const [summary, setSummary] = useState(null);
  const [busy, setBusy] = useState(false);
  const [vat, setVat] = useState(""); // one "Prices are" setting for the whole page
  const [photos, setPhotos] = useState({}); // part SKU -> image_url
  const [source, setSource] = useState("inquiries"); // "inquiries" | "quotes"

  const load = useCallback(async () => {
    if (!token || token.length < 12) { setState("invalid"); return; }
    setState("loading");
    try {
      // inquiries first, then Branch Transfer / RFQ quotes
      let src = "inquiries";
      let res = await rpc(SOURCES.inquiries.get, { p_token: token });
      if (res?.state === "invalid") {
        try { res = await rpc(SOURCES.quotes.get, { p_token: token }); src = "quotes"; }
        catch { /* function not installed yet: the token is simply invalid */ }
      }
      if (res?.state !== "ok") { setState(res?.state === "expired" ? "expired" : "invalid"); return; }
      setSource(src);
      setSupplier(res.supplier_name || "");
      setBranchId(res.branch_id || null);
      // Already on this request, else their last quote (the RPC may not be installed yet), else this phone.
      setVat((res.lines || []).find((l) => l.reply_vat)?.reply_vat
        || (await rpc("get_rfq_default_vat", { p_token: token }).catch(() => null))
        || readVat(res.supplier_name));
      setCards((res.lines || []).map((l) => toCard(l, src)));
      setState("ok");
      // Photos are extra: the form works without them.
      const skus = (res.lines || []).map((l) => l.part_sku).filter(Boolean);
      if (skus.length) {
        const list = skus.map((s) => encodeURIComponent(`"${s.replace(/["\\]/g, "")}"`)).join(",");
        api.get("parts", `sku=in.(${list})&select=sku,image_url`)
          .then((rows) => { if (Array.isArray(rows)) setPhotos(Object.fromEntries(rows.map((p) => [p.sku, p.image_url]))); })
          .catch(() => {});
      }
    } catch { setState("error"); }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const patchCard = (id, patch) => setCards((cs) => cs.map((c) => (c.line.id === id ? { ...c, ...patch } : c)));

  const change = (id, key, val) => {
    setSummary(null);
    setCards((cs) => cs.map((c) => {
      if (c.line.id !== id) return c;
      const errors = { ...c.errors };
      delete errors[key];
      return { ...c, form: { ...c.form, [key]: val }, errors, error: "", dirty: true, saved: false };
    }));
  };

  const chooseVat = (val) => {
    setSummary(null);
    setVat(val);
    saveVat(supplier, val);
    setCards((cs) => cs.map((c) => ({ ...c, saved: false })));
  };

  // A stored quote whose VAT setting differs from the one now chosen at the top.
  const vatChanged = (c) => !c.locked && c.quoted && !!c.savedVat && c.savedVat !== vat;

  // Saves one card. Returns true when it was stored.
  const saveCard = async (card) => {
    const id = card.line.id;
    const form = { ...card.form, vat };
    const errors = validateQuote(form);
    if (Object.keys(errors).length) { patchCard(id, { errors, error: "" }); return false; }
    const v = quoteValues(form);
    patchCard(id, { saving: true, errors: {}, error: "" });
    try {
      const res = await rpc(SOURCES[source].submit, {
        p_token: token, [SOURCES[source].idArg]: id, p_part_no: v.partNo, p_price: v.price,
        p_stock: v.stock, p_lead_days: v.lead, p_vat: v.vat, p_notes: v.notes,
      });
      if (!res?.ok) {
        if (res?.error === "expired") setState("expired");
        else patchCard(id, { saving: false, error: res?.error || "This quote could not be saved." });
        return false;
      }
      saveVat(supplier, v.vat);
      patchCard(id, { saving: false, saved: true, dirty: false, quoted: true, savedVat: v.vat });
      return true;
    } catch {
      patchCard(id, { saving: false, error: "Not saved. Check your connection and try again." });
      return false;
    }
  };

  // Empty and unchanged cards are skipped; they keep whatever they had.
  const submitAll = async () => {
    setBusy(true);
    setSummary(null);
    const todo = cards.filter((c) => !c.locked && ((c.dirty && hasQuoteInput(c.form)) || vatChanged(c)));
    let failed = 0;
    const nowQuoted = new Set(cards.filter((c) => c.quoted).map((c) => c.line.id));
    for (const card of todo) {
      if (await saveCard(card)) nowQuoted.add(card.line.id);
      else failed++;
    }
    const open = cards.filter((c) => !c.locked && !nowQuoted.has(c.line.id)).length;
    setSummary({ quoted: nowQuoted.size, total: cards.length, open, failed, sent: todo.length });
    setBusy(false);
  };

  if (state === "loading") return <Message title="Loading..." text="Fetching your quotation request." />;
  if (state === "invalid") return <Message title="This link is not valid" text="Please check that you opened the full link we sent you." />;
  if (state === "expired") return <Message title="This quotation request has expired" text="No more changes can be made. Please contact us if you still want to quote." />;
  if (state === "error") return (
    <Message title="We could not load this page" text="Please check your connection and try again.">
      <button className="btn btn-primary" style={{ marginTop: 16, minHeight: 44 }} onClick={load}>Try again</button>
    </Message>
  );

  if (!vat) return <Shell branchId={branchId}><VatGate onChoose={chooseVat} /></Shell>;

  const toUpdate = cards.filter(vatChanged).length;

  return (
    <Shell branchId={branchId}>
      <VatBar value={vat} onChange={chooseVat}
        note={toUpdate ? `${toUpdate} saved ${toUpdate === 1 ? "quote uses" : "quotes use"} the other setting. Press "Submit all quotes" to update.` : ""} />
      <div style={{ textAlign: "center", marginBottom: 18 }}>
        <h1 style={{ fontSize: 20 }}>Request for Quotation</h1>
        <div style={{ color: "var(--text2)", fontSize: 14, marginTop: 4 }}>{supplier}</div>
        <div style={{ color: "var(--text3)", fontSize: 13, marginTop: 4 }}>{cards.length} {cards.length === 1 ? "part" : "parts"}</div>
      </div>

      {cards.map((card, index) => {
        const { line } = card;
        const tint = CARD_TINTS[index % CARD_TINTS.length];
        const vehicle = [line.part_make, line.part_model, line.part_year].filter(Boolean).join(" / ");
        return (
          // --surface2 is the input fill: white inputs stay readable on the tinted card
          <section key={line.id} className="card" style={{ padding: 16, marginBottom: 20, background: tint.bg, border: `2px solid ${tint.edge}`, "--surface2": "var(--surface)" }}>
            <div className="portal-cols">
            <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text2)", marginBottom: 6 }}>Part {index + 1} of {cards.length}</div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start" }}>
              <h2 style={{ fontSize: 15, lineHeight: 1.35, overflowWrap: "anywhere" }}>{line.part_name}</h2>
              {card.quoted && <span style={{ flexShrink: 0, fontSize: 12, fontWeight: 700, color: "var(--green)", border: "1px solid var(--green)", borderRadius: 999, padding: "2px 10px" }}>Quoted</span>}
            </div>
            <div style={{ marginTop: 10 }}><PartPhoto url={photos[line.part_sku]} name={line.part_name} /></div>
            <dl style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "4px 12px", fontSize: 13, margin: "10px 0 14px" }}>
              <dt style={{ color: "var(--text3)" }}>Our SKU</dt>
              <dd style={{ margin: 0, fontFamily: "DM Mono,monospace", overflowWrap: "anywhere" }}>{line.part_sku || "—"}</dd>
              <dt style={{ color: "var(--text3)" }}>Vehicle</dt>
              <dd style={{ margin: 0 }}>{vehicle || "—"}</dd>
              <dt style={{ color: "var(--text3)" }}>Qty requested</dt>
              <dd style={{ margin: 0, fontFamily: "Rajdhani,sans-serif", fontWeight: 700, fontSize: 18 }}>{line.qty_requested}</dd>
            </dl>
            </div>
            <div>

            {card.locked
              ? <p style={{ fontSize: 13, color: "var(--text3)" }}>This item is closed and can no longer be changed.</p>
              : <>
                <QuoteFields idPrefix={line.id} value={card.form} errors={card.errors} onChange={(k, v) => change(line.id, k, v)} />
                {card.error && <p role="alert" style={{ color: "var(--red)", fontSize: 13, marginBottom: 10 }}>{card.error}</p>}
                <button className="btn btn-ghost" style={{ width: "100%", minHeight: 44 }} disabled={card.saving || busy} onClick={() => saveCard(card)}>
                  {card.saving ? "Saving..." : card.saved ? "Saved" : "Save this quote"}
                </button>
              </>}
            </div>
            </div>
          </section>
        );
      })}

      {summary && (
        <div role="status" className="card" style={{ padding: 16, marginBottom: 14, textAlign: "center" }}>
          <div style={{ fontWeight: 700, fontSize: 16 }}>{summary.quoted} of {summary.total} quoted, {summary.open} still open</div>
          {summary.failed > 0 && <div style={{ color: "var(--red)", fontSize: 13, marginTop: 6 }}>{summary.failed} {summary.failed === 1 ? "part was" : "parts were"} not saved. Please check the messages above.</div>}
          {summary.sent === 0 && <div style={{ color: "var(--text3)", fontSize: 13, marginTop: 6 }}>There was nothing new to submit.</div>}
          {summary.sent > 0 && summary.failed === 0 && <div style={{ color: "var(--text3)", fontSize: 13, marginTop: 6 }}>Thank you. You can change your answers on this link until it expires.</div>}
        </div>
      )}

      {cards.some((c) => !c.locked) && (
        <button className="btn btn-primary" style={{ width: "100%", padding: 14, minHeight: 48, marginBottom: 32 }} disabled={busy || cards.some((c) => c.saving)} onClick={submitAll}>
          {busy ? "Submitting..." : "Submit all quotes"}
        </button>
      )}
    </Shell>
  );
}
