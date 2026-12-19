// Validation shared by the supplier quote portals (?rfq= and ?rfqb=).
// The batch RPC (docs/supplier_batch_quote.sql) repeats these checks server-side.

export const NOTES_MAX = 500;
export const PART_NO_MAX = 100;

export const EMPTY_QUOTE = { partNo: "", price: "", stock: "", lead: "", vat: "", notes: "" };

const clean = (v) => String(v ?? "").trim();

// Returns { field: message } — an empty object means the quote is valid.
export function validateQuote(f) {
  const e = {};
  const price = clean(f.price), stock = clean(f.stock), lead = clean(f.lead);

  if (!price) e.price = "Enter your price";
  else if (!/^\d+(\.\d{1,2})?$/.test(price)) e.price = "Numbers only, for example 1250.50";
  else if (!(+price > 0 && +price < 1e9)) e.price = "Price must be greater than 0";

  if (!stock) e.stock = "Enter your stock quantity (0 if none)";
  else if (!/^\d+$/.test(stock) || +stock > 1000000) e.stock = "Whole number, 0 or more";

  if (!lead) { if (!e.stock && +stock > 0) e.lead = "Enter lead time in days (0 = same day)"; }
  else if (!/^\d+$/.test(lead) || +lead > 365) e.lead = "Whole number from 0 to 365";

  if (f.vat !== "incl" && f.vat !== "excl") e.vat = "Choose whether your price includes VAT";

  if (String(f.notes ?? "").length > NOTES_MAX) e.notes = `Keep notes under ${NOTES_MAX} characters`;
  return e;
}

// Form strings → values for the database (call only after validateQuote passes).
export const quoteValues = (f) => ({
  price: +clean(f.price),
  stock: +clean(f.stock),
  lead: clean(f.lead) === "" ? null : +clean(f.lead),
  vat: f.vat,
  notes: clean(f.notes),
  partNo: clean(f.partNo),
});

// Has the supplier entered anything? The pre-filled part number alone does not count.
export const hasQuoteInput = (f) => [f.price, f.stock, f.lead, f.vat, f.notes].some((v) => clean(v) !== "");
