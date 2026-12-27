// When a finished job card leaves the daily board, and which year it belongs to in History. Nothing is deleted.
export const KEEP_DAYS = 30;

const dayOf = (v) => String(v || "").slice(0, 10);
export const jobYear = (job) => dayOf(job.date_in || job.created_at).slice(0, 4);

// The day a finished job was paid or cancelled; "" = not finished, so it always stays on the board.
// cancelledAt: job id → time it was cancelled, known for recent ones only. Older ones count from the day the car came in.
export function finishedOn(job, invoice, cancelledAt) {
  if (job.is_cancelled) return dayOf(cancelledAt?.get(job.id)) || dayOf(job.date_in || job.created_at);
  if (job.is_problem || invoice?.status !== "paid") return "";
  return dayOf(invoice.payment_date || invoice.invoice_date || job.date_in || job.created_at);
}

export const keepCutoff = (now = Date.now()) => new Date(now - KEEP_DAYS * 86400000).toLocaleDateString("en-CA");
export const isOldFinished = (job, invoice, cancelledAt, cutoff) => { const d = finishedOn(job, invoice, cancelledAt); return !!d && d < cutoff; };

const squash = (s) => String(s || "").toLowerCase().replace(/\s+/g, "");
// Spaces don't matter, so "FZ08 JTGP" finds FZ08JTGP
export const jobMatches = (job, q, model) => {
  const k = squash(q);
  return !k || [job.vehicle_reg, job.customer_name, job.customer_phone, `${job.vehicle_make || ""}${job.vehicle_model || ""}`, model, job.vin, job.id, job.complaint, job.notes].some((f) => squash(f).includes(k));
};
