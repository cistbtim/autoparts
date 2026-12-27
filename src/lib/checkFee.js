// The inspection fee is one ordinary labour line on the job (is_check_fee, docs/ws_phase3.sql).
// Waived = price 0 with the amount kept in waived_amount, so every total, invoice and report stays right by itself
// and the customer still sees what was not charged.
export const feeItemOf = (items) => (items || []).find((i) => i.is_check_fee) || null;
export const isWaived = (i) => !!i?.is_check_fee && !(+i.total > 0) && +i.waived_amount > 0;
export const feeAmount = (i) => (i ? (+i.total > 0 ? +i.total : +i.waived_amount || 0) : 0);

// The line to save. existing = the job's fee line, if it has one
export function feeLine({ jobId, existing, amount, charge }) {
  const n = Math.round((+amount || 0) * 100) / 100, price = charge ? n : 0;
  return {
    ...(existing ? { id: existing.id } : { job_id: jobId, type: "labour", description: "Inspection fee", remark: "", is_check_fee: true }),
    qty: 1, unit_price: price, total: price, waived_amount: charge ? null : n,
  };
}

// For anything the customer reads: "Inspection fee (R 350.00, waived)"
export const withFeeNote = (items, fmt, word = "waived") =>
  (items || []).map((i) => (isWaived(i) ? { ...i, description: `${i.description} (${fmt(i.waived_amount)}, ${word})` } : i));

// What may be invoiced: when the customer declined the work, only the inspection fee
export const billItems = (job, items) => (job?.declined_at ? (items || []).filter((i) => i.is_check_fee) : items || []);
