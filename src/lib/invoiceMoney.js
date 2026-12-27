// Adding item prices can leave a total like 15382.650000000001. A payment of 15382.65 then never covers it and the
// invoice stays "partial" with a balance of 0.00. Amounts are saved in whole cents and compared in whole cents.
export const cents = (v) => Math.round((+v || 0) * 100);
const MONEY = ["subtotal", "tax", "total", "paid_amount", "discount_amount"];

// Round the amounts of an invoice about to be saved (only the ones it carries)
export const roundInvoice = (inv) => {
  const out = { ...inv };
  MONEY.forEach((k) => { if (out[k] != null && out[k] !== "" && Number.isFinite(+out[k])) out[k] = cents(out[k]) / 100; });
  return out;
};
export const invoiceStatus = (total, paid) => (cents(paid) <= 0 ? "unpaid" : cents(paid) >= cents(total) ? "paid" : "partial");

// Loaded invoices: "partial" with the full amount received counts as paid
export const settleInvoices = (rows) =>
  (Array.isArray(rows) ? rows : []).map((i) => (i.status === "partial" && cents(i.total) > 0 && invoiceStatus(i.total, i.paid_amount) === "paid" ? { ...i, status: "paid" } : i));
