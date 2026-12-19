// Remembers a supplier's "Prices are" choice on this phone, so they do not have to pick it again.
// The database (their last reply) is checked first; this is the fallback.
const key = (supplier) => `rfq_vat:${supplier || ""}`;
const valid = (v) => (v === "incl" || v === "excl" ? v : "");

export const readVat = (supplier) => {
  try { return valid(localStorage.getItem(key(supplier))); } catch { return ""; }
};

export const saveVat = (supplier, vat) => {
  try { if (valid(vat)) localStorage.setItem(key(supplier), vat); } catch { /* private mode: nothing to remember */ }
};
