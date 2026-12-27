// Prices a supplier fills in on the quote link (ws_sq_replies) are entered the way that page asks for them:
// excluding VAT unless the request says the supplier quotes including VAT. Every other price in the workshop
// (saved quotes, costs, orders) includes VAT, so link prices must go through here before being compared or used.

export const parseLines = v => {
  if (Array.isArray(v)) return v;
  try { const p = JSON.parse(v || "[]"); return Array.isArray(p) ? p : []; } catch { return []; }
};
const nameKey = s => (s || "").toLowerCase().trim();

export const replyExVat = req => !!req && !req.supplier_vat_inclusive;

export const replyPrice = (price, req, taxRate) => {
  const p = +price || 0;
  return replyExVat(req) ? Math.round(p * (100 + (+taxRate || 0))) / 100 : p;
};

// Lines of one link reply with `price` including VAT (`entered_price` = what the supplier typed).
// A part that was since saved as a quote for the same request is left out: the saved quote is the checked version.
export const supplierReplyLines = (reply, req, quotes, taxRate) => {
  const saved = new Set((quotes || []).filter(q => q.request_id === reply.request_id)
    .flatMap(q => parseLines(q.line_items))
    .filter(l => +l.price > 0 || l.available === "No stock").map(l => nameKey(l.name)));
  return parseLines(reply.items).filter(l => !saved.has(nameKey(l.description)))
    .map(l => ({ ...l, entered_price: l.price, price: replyPrice(l.price, req, taxRate) }));
};

const r2 = n => Math.round(((+n || 0) + Number.EPSILON) * 100) / 100;

// What a typed-in price really costs: the supplier's fixed discount comes off first, then VAT is added or taken out.
export const netPrice = (price, { vatExcluded, discount = 0, taxRate = 0 }) => {
  const net = (+price || 0) * (100 - (+discount || 0)) / 100, vat = 1 + (+taxRate || 0) / 100;
  return vatExcluded ? { incl: r2(net * vat), ex: r2(net) } : { incl: r2(net), ex: r2(net / vat) };
};

// A saved quote worked out again after learning whether this supplier's prices include VAT
export const requote = (quote, vatExcluded, taxRate) => {
  const lines = parseLines(quote.line_items).map(l => {
    const p = netPrice(l.price, { vatExcluded, discount: quote.discount_pct, taxRate });
    return { ...l, vat_incl_price: p.incl, price_ex_vat: p.ex };
  });
  return { ...quote, vat_excluded: vatExcluded, line_items: JSON.stringify(lines), total: r2(lines.reduce((s, l) => s + l.vat_incl_price, 0)) };
};

// The columns of docs/ws_phase3.sql: false until it has been run, and the app then works without them
export const hasSupplierTerms = suppliers => (suppliers || []).some(s => "discount_pct" in s);

// Which supplier a part's price was chosen from. Saved with every price picked by hand, so an order goes to the right one.
export const pickedBy = (item, supplier) => (item && "picked_supplier_id" in item
  ? { picked_supplier_id: supplier?.id ? String(supplier.id) : null, picked_supplier_name: supplier?.name || null } : {});

export const supplierKey = r => (r.supplier_id ? `id:${r.supplier_id}` : `n:${nameKey(r.supplier_name || r.supplier_phone)}`);

// Every supplier's latest answer per part, side by side. Offers are compared on `ex` (after discount, excluding VAT);
// `incl` is what the workshop pays and what is saved as the cost.
// shop = [{ itemId, price }] from the linked spare shop.
export function compareOffers({ items, requests, quotes, replies, suppliers, shop = [], taxRate }) {
  const parts = items.filter(i => i.type !== "labour" && (i.description || "").trim());
  const cols = new Map();
  const col = r => {
    const key = supplierKey(r);
    if (!cols.has(key)) cols.set(key, { key, id: r.supplier_id || null, name: r.supplier_name || r.supplier_phone || "Supplier",
      supplier: (suppliers || []).find(s => r.supplier_id && String(s.id) === String(r.supplier_id)) || null, answered: false, asked: new Set(), offers: {} });
    return cols.get(key);
  };
  const itemsFor = (sku, name) => {
    const s = nameKey(sku), bySku = s ? parts.filter(i => nameKey(i.part_sku) === s) : [];
    return bySku.length ? bySku : parts.filter(i => nameKey(i.description) === nameKey(name));
  };
  requests.forEach(r => {
    const c = col(r), lines = parseLines(r.items_json);
    if (lines.length) lines.forEach(l => itemsFor(l.sku, l.label || l.description).forEach(i => c.asked.add(i.id)));
    else parseLines(r.parts_list).forEach(p => itemsFor("", p).forEach(i => c.asked.add(i.id)));
  });
  const reqOf = id => requests.find(r => r.id === id);
  const answers = [
    ...quotes.map(q => ({ at: q.quoted_at, from: col(q), lines: parseLines(q.line_items).map(l => ({
      sku: l.sku, name: l.name, incl: r2(l.vat_incl_price || l.price), entered: +l.price || 0, noStock: l.available === "No stock",
      discount: +q.discount_pct || 0, vatExcluded: !!q.vat_excluded, typed: true, note: l.available === "No stock" ? "" : l.available || "" })) })),
    ...replies.filter(r => reqOf(r.request_id)).map(r => { const req = reqOf(r.request_id); return { at: r.submitted_at, from: col(req),
      lines: supplierReplyLines(r, req, quotes, taxRate).map(l => ({ sku: l.sku, name: l.description, incl: r2(l.price), entered: +l.entered_price || 0,
        noStock: l.condition === "no_stock", discount: 0, vatExcluded: replyExVat(req), typed: false, toOrder: l.condition === "can_order", note: l.notes || "" })) }; }),
  ].sort((a, b) => String(a.at || "").localeCompare(String(b.at || "")));
  const vat = 1 + (+taxRate || 0) / 100;
  answers.forEach(({ from, lines }) => {
    from.answered = true;
    lines.filter(l => l.incl > 0 || l.noStock).forEach(l => itemsFor(l.sku, l.name).forEach(i => {
      from.offers[i.id] = { ...l, ex: r2(l.incl / vat), vatUnsure: l.typed && !l.noStock && from.supplier?.vat_confirmed === false };
    }));
  });
  const all = [...cols.values()];
  const asked = all.length, answered = all.filter(c => c.answered).length;
  const shopOffers = shop.filter(s => s.price > 0);
  if (shopOffers.length) {
    const c = { key: "shop", id: null, name: "Spare Shop", supplier: null, answered: true, asked: new Set(), offers: {} };
    shopOffers.forEach(s => { c.offers[s.itemId] = { incl: r2(s.price), ex: r2(s.price / vat), entered: +s.price, discount: 0, vatExcluded: false }; });
    all.push(c);
  }
  const usable = o => !!o && !o.noStock && o.incl > 0;
  const rows = parts.map(item => {
    const offers = all.filter(c => usable(c.offers[item.id])).map(c => ({ col: c, offer: c.offers[item.id] })).sort((a, b) => a.offer.ex - b.offer.ex);
    const named = !!item.picked_supplier_name;
    const chosen = item.price_locked ? offers.find(o => (named
      ? (item.picked_supplier_id ? String(o.col.id) === String(item.picked_supplier_id) : nameKey(o.col.name) === nameKey(item.picked_supplier_name))
      : Math.abs(o.offer.incl - (+item.cost_price || 0)) < 0.005)) : null;
    return { item, offers, best: offers[0] || null, chosen: chosen?.col.key || null };
  });
  return { cols: all.sort((a, b) => b.answered - a.answered || a.name.localeCompare(b.name)), rows, asked, answered };
}
