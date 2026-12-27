// "Waiting for me" lists and overdue marks. One definition of how long a job may stay in a stage, used by every start page.
import { quotingMore, stageOf } from "./jobStages.js";

const DAY = 864e5;
// Days a job may stay in each stage; the owner can change them (workshop_profiles.stage_limits)
export const STAGE_LIMITS = { to_check: 1, checking: 1, sourcing: 1, to_quote: 1, await_customer: 2, parts: 5, repair: 3, done: 1 };
export const stageLimit = (profile, key) => { const n = +profile?.stage_limits?.[key]; return n > 0 ? n : STAGE_LIMITS[key]; };

const startOf = (job) => new Date(job.stage_since || job.date_in || job.created_at || 0).getTime() || 0;

// Whole days in this stage once that is over the limit; 0 = not overdue (or stages are not switched on)
export function overdueDays(job, profile, now = Date.now()) {
  if (!job.stage_since) return 0;
  const days = (now - startOf(job)) / DAY;
  return days > stageLimit(profile, stageOf(job)) ? Math.floor(days) : 0;
}

export const longestFirst = (a, b) => startOf(a) - startOf(b) || String(a.date_in || "").localeCompare(String(b.date_in || ""));

// What a mechanic can do now: cars to check, being checked, in repair, or agreed by the customer and free to start
export function mechanicQueue(open, payOf) {
  return open.flatMap((job) => {
    const st = stageOf(job);
    if (quotingMore(job)) return [{ job, todo: "qm_repair" }];
    if (["to_check", "checking", "repair"].includes(st)) return [{ job, todo: `qm_${st}` }];
    if (st === "await_customer") { const p = payOf(job); if (p.ready && p.ok) return [{ job, todo: p.agreed ? "qm_go" : "qm_released" }]; }
    return [];
  }).sort((a, b) => longestFirst(a.job, b.job));
}

// What the estimator has to do now. asked(jobId) = [{ answered }] per supplier. orders = purchase orders.
export function estimatorQueue({ open, jobs, invoices, orders, asked, payOf }) {
  const rows = open.flatMap((job) => {
    const st = stageOf(job), sup = asked(job.id), left = sup.filter((s) => !s.answered).length;
    if (st === "to_quote" || (sup.length && !left && ["to_check", "checking", "sourcing"].includes(st))) return [{ job, todo: "qe_quote" }];
    if (st === "sourcing") return [{ job, todo: sup.length ? "qe_chase" : "qe_ask", n: left }];
    if (st === "await_customer") { const p = payOf(job); return [{ job, todo: p.ok ? (p.agreed ? "qe_order" : "qe_released") : p.reason === "deposit" ? "qe_deposit" : p.reason === "declined" ? "qe_declined" : "qe_follow" }]; }
    if (st === "parts") return [{ job, todo: orders.some((o) => o.job_id === job.id && ["sent", "partial"].includes(o.status)) ? "qe_parts" : "qe_send" }];
    return [];
  });
  // Finished but not invoiced. closed_at is only there for jobs finished since stages were switched on, so old cards stay out.
  const billed = new Set(invoices.map((i) => i.job_id));
  jobs.forEach((job) => { if (!job.is_cancelled && stageOf(job) === "done" && job.closed_at && job.status !== "Delivered" && !billed.has(job.id)) rows.push({ job, todo: job.declined_at ? "qe_fee" : "qe_invoice" }); });
  return rows.sort((a, b) => longestFirst(a.job, b.job));
}
