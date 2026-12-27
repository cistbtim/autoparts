// The one definition of "in progress" and of "last update" for a workshop job. Every page that counts jobs uses these.
import { stageOf } from "./jobStages.js";

// Open = not cancelled, not done and not invoiced yet, whatever step it is on
export function openJobs(jobs = [], invoices = []) {
  const billed = new Set(invoices.map((i) => i.job_id));
  return jobs.filter((j) => !j.is_cancelled && stageOf(j) !== "done" && !billed.has(j.id));
}

const ms = (ts) => { const t = new Date(ts || 0).getTime(); return Number.isFinite(t) ? t : 0; };
// Date only (YYYY-MM-DD) as the start of that day on this device, not UTC
const dayMs = (d) => ms(d ? `${String(d).slice(0, 10)}T00:00:00` : 0);

// Job id → time of the last thing that happened: message, timer, stage change, quotation, price request or supplier reply.
// `backfilled` = jobs whose stage date is only the day stages were switched on, so it says nothing about the job.
export function lastUpdates({ jobs = [], messages = [], entries = [], backfilled = [], quotes = [], requests = [], supplierQuotes = [], replies = [] }) {
  const last = new Map(), old = new Set(backfilled), jobOfRequest = new Map(requests.map((r) => [r.id, r.job_id]));
  const touch = (id, ...times) => { const t = Math.max(...times.map(ms)); if (id && t > (last.get(id) || 0)) last.set(id, t); };
  messages.forEach((m) => { if (m.from_role !== "system") touch(m.job_id, m.created_at); }); // an automatic notice is not work on the car
  entries.forEach((e) => touch(e.job_id, e.started_at, e.ended_at));
  quotes.forEach((q) => touch(q.job_id, q.created_at, q.confirmed_at));
  requests.forEach((r) => touch(r.job_id, r.sent_at));
  [...supplierQuotes, ...replies].forEach((r) => touch(r.job_id || jobOfRequest.get(r.request_id), r.quoted_at, r.submitted_at));
  jobs.forEach((j) => {
    if (j.stage_since && !old.has(j.id)) touch(j.id, j.stage_since);
    if (!last.has(j.id)) last.set(j.id, dayMs(j.date_in) || ms(j.created_at)); // nothing yet: counted from the day it came in
  });
  return last;
}
