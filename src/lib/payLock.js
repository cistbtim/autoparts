// Has the customer agreed and paid enough for repair and ordering to start? Same rules as ws_job_terms_met in docs/ws_phase2.sql:
// the database decides, this only explains on screen what is still missing.
import { isFullFlow, stageOf } from "./jobStages.js";
import { tk } from "./i18n.js";

const BEFORE = ["to_check", "checking", "sourcing", "to_quote", "await_customer"];
const sum = (list, f) => list.reduce((s, r) => s + (+f(r) || 0), 0);

// ready = the SQL has been run · ok = agreed and paid enough · locked = work may not start yet
// reason = quote | declined | agree | deposit (what is missing)
export function payState({ job, profile, quotes = [], invoices = [], customers = [], releases = [] }) {
  const ready = isFullFlow(profile) && !!profile && "pay_lock" in profile;
  const mine = quotes.filter((q) => q.job_id === job.id);
  // The last quotation the customer has seen counts: after an extra quotation they have to agree again
  const quote = mine.filter((q) => ["sent", "accepted", "converted"].includes(q.status) || ["confirmed", "declined"].includes(q.confirm_status))
    .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))[0] || null;
  const agreed = !!quote && quote.confirm_status !== "declined" && (quote.confirm_status === "confirmed" || ["accepted", "converted"].includes(quote.status));
  const paid = Math.max((+job.deposit_paid || 0) + sum(mine, (q) => q.deposit_paid), sum(invoices.filter((i) => i.job_id === job.id), (i) => i.paid_amount));
  const pct = profile?.deposit_pct == null ? 50 : +profile.deposit_pct || 0;
  const need = Math.max(0, ((+quote?.total || 0) * pct) / 100 - paid);
  const later = customers.some((c) => c.id === job.workshop_customer_id && c.pay_later);
  const released = releases.some((r) => r.job_id === job.id);
  const reason = released ? "" : !quote ? "quote" : quote.confirm_status === "declined" ? "declined" : !agreed ? "agree" : ready && !later && need > 0.01 ? "deposit" : "";
  const ok = !reason;
  return { ready, ok, reason, quote, agreed, paid, need: later ? 0 : need, pct, released, later, before: BEFORE.includes(stageOf(job)), locked: ready && !!profile.pay_lock && !ok && BEFORE.includes(stageOf(job)) };
}

// No amount in here: mechanics see this text too
export const payLockText = (pay) => `🔒 ${tk("plLocked")} ${tk(`plWhy_${pay.reason}`)}`;
export const isPayLock = (err) => /PAY_LOCK/.test(String(err?.message || err || ""));
