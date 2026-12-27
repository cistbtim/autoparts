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
