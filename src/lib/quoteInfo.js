// What should be filled in before a quotation goes to the customer.
// `required` stops the send until it is fixed or the user chooses "Send anyway";
// `recommended` is only shown as advice.
const has = (v) => String(v ?? "").trim() !== "";

export const JOB_INFO_FIELDS = [
  { key: "customer_name",  label: "Customer name" },
  { key: "customer_phone", label: "Customer phone", inputMode: "tel" },
  { key: "vehicle_reg",    label: "Registration" },
  { key: "vehicle_make",   label: "Vehicle make" },
  { key: "vehicle_model",  label: "Vehicle model" },
  { key: "vin",            label: "VIN", advice: true },
  { key: "vehicle_year",   label: "Year", advice: true, inputMode: "numeric" },
  { key: "mileage",        label: "Mileage (km)", advice: true, inputMode: "numeric" },
];

// quote may be null (nothing saved yet). items = only the lines that will be on the quote.
export function checkQuoteInfo({ job = {}, quote = null, items = [], today = "" }) {
  const filled = (f) => {
    if (has(job[f.key])) return true;
    if (f.key === "customer_name") return has(quote?.quote_customer);
    // An email address is enough to reach the customer
    if (f.key === "customer_phone") return has(quote?.quote_phone) || has(quote?.quote_email) || has(job.customer_email);
    return false;
  };
  const gaps = JOB_INFO_FIELDS.filter((f) => !filled(f));
  const required = gaps.filter((f) => !f.advice).map((f) => f.label);
  const recommended = gaps.filter((f) => f.advice).map((f) => f.label);

  const nameOf = (i) => i.description || i.part_sku || "Item";
  const noPrice = items.filter((i) => !i.is_check_fee && !(+i.total > 0) && !(+i.unit_price > 0));
  const noCost = items.filter((i) => i.type === "part" && !(+i.cost_price > 0));
  if (!items.length) required.push("At least one part or labour line");
  if (noPrice.length) required.push(`Selling price for: ${noPrice.map(nameOf).join(", ")}`);
  if (noCost.length) recommended.push(`Cost price (to check your margin) for: ${noCost.map(nameOf).join(", ")}`);
  if (quote && today) {
    const until = String(quote.valid_until || "").slice(0, 10);
    if (!until) recommended.push("Valid-until date");
    else if (until < today) required.push(`New valid-until date (expired ${until})`);
  }
  return { gaps, required, recommended };
}
