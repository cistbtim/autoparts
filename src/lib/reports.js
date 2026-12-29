// How the workshop reports count money and waiting time. Every page that shows these figures uses this file.
import { billItems } from "./checkFee.js";
import { STAGES } from "./jobStages.js";

export const localDay = (ts) => new Date(ts).toLocaleDateString("en-CA"); // YYYY-MM-DD on this device

// "Invoiced" counts on the day an invoice was made. Its invoice_date is often the day the car came in, so the time inside the id comes first.
export const madeOn = (inv) => { const m = /-(\d{13})(-|$)/.exec(inv.id || ""); return m ? localDay(+m[1]) : String(inv.invoice_date || "").slice(0, 10); };

export const balanceOf = (inv) => { const b = (+inv.total || 0) - (+inv.paid_amount || 0); return b > 0.005 ? b : 0; };

// "Received" counts on the day of payment: [{ day, amount }]. log = ws_invoice_payment_log rows, or null when it could not be
// read; then only the running total and the last payment date of each invoice are known.
export function receivedRows({ log, invoices, quotes = [], jobs = [] }) {
  const day = (d) => String(d || "").slice(0, 10);
  const rows = log
    ? log.map((p) => ({ day: day(p.paid_on), amount: +p.amount || 0 }))
    : invoices.map((i) => ({ day: day(i.payment_date), amount: +i.paid_amount || 0 }));
  // A deposit sits on the quotation, or on the job, until it becomes the first payment on the invoice
  const moved = new Set(invoices.filter((i) => +i.paid_amount > 0).map((i) => i.job_id));
  quotes.forEach((q) => { if (!moved.has(q.job_id)) rows.push({ day: day(q.deposit_date), amount: +q.deposit_paid || 0 }); });
  jobs.forEach((j) => { if (!moved.has(j.id)) rows.push({ day: day(j.deposit_date), amount: +j.deposit_paid || 0 }); });
  return rows.filter((r) => r.day && r.amount);
}

// Invoiced, received and still owed per month, newest first
export function moneyByMonth(invoices, received) {
  const months = new Map();
  const get = (d) => { const m = String(d).slice(0, 7); if (!months.has(m)) months.set(m, { month: m, count: 0, invoiced: 0, received: 0, owed: 0 }); return months.get(m); };
  invoices.forEach((i) => { const d = madeOn(i); if (!d) return; const m = get(d); m.count++; m.invoiced += +i.total || 0; m.owed += balanceOf(i); });
  received.forEach((r) => { get(r.day).received += r.amount; });
  return [...months.values()].sort((a, b) => b.month.localeCompare(a.month));
}

// The last months in a row, oldest first, for the charts: a month without money is 0, and months before the first record are left out
export function monthsInRow(rows, thisMonth, n = 12) {
  const by = new Map(rows.map((r) => [r.month, r])), first = rows.reduce((a, r) => (r.month && r.month < a ? r.month : a), thisMonth);
  const [y, m] = thisMonth.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => localDay(new Date(y, m - n + i, 1)).slice(0, 7)).filter((k) => k >= first)
    .map((month) => by.get(month) || { month, count: 0, invoiced: 0, received: 0, owed: 0 });
}

// Jobs for the profit chart, from a list with the best first: the best ones and the ones that lost money, not only the good news
export function bestAndLosing(rows, profitOf, n = 10) {
  const best = rows.slice(0, n);
  return [...best, ...rows.slice(n).filter((r) => profitOf(r) < 0).slice(-n)];
}

// [start, end) of a period in local time. A week runs from Monday to Sunday.
export function periodRange(key, now = new Date()) {
  const y = now.getFullYear(), m = now.getMonth(), monday = now.getDate() - ((now.getDay() + 6) % 7);
  if (key === "week") return [new Date(y, m, monday), new Date(y, m, monday + 7)];
  if (key === "lastWeek") return [new Date(y, m, monday - 7), new Date(y, m, monday)];
  if (key === "month") return [new Date(y, m, 1), new Date(y, m + 1, 1)];
  return [new Date(y, m - 1, 1), new Date(y, m, 1)];
}

export const MIN_CARS = 5; // fewer cars than this say nothing about the average

// Waiting time per stage for the cars that left it in this period. A car that was in the same stage twice counts once, with
// both stays added up. Rows made when stages were switched on are left out: nobody knows when those cars really arrived there.
export function stageTimes(log, [from, to]) {
  const cars = new Map();
  log.forEach((r) => {
    if (r.backfilled || !r.left_at || r.stage === "done") return;
    const left = new Date(r.left_at).getTime();
    if (left >= to.getTime()) return;
    const key = `${r.stage}|${r.job_id}`, c = cars.get(key) || { stage: r.stage, jobId: r.job_id, ms: 0, last: 0 };
    c.ms += Math.max(0, left - new Date(r.entered_at).getTime());
    c.last = Math.max(c.last, left);
    cars.set(key, c);
  });
  const inPeriod = [...cars.values()].filter((c) => c.last >= from.getTime());
  const rows = STAGES.map((s) => {
    const list = inPeriod.filter((c) => c.stage === s.key).sort((a, b) => b.ms - a.ms);
    return { key: s.key, color: s.color, cars: list.length, longest: list[0] || null, top: list.slice(0, 10), avg: list.length >= MIN_CARS ? list.reduce((t, c) => t + c.ms, 0) / list.length : null };
  }).filter((r) => r.cars);
  const known = rows.filter((r) => r.avg !== null).sort((a, b) => b.avg - a.avg);
  return { rows, slowest: known.length > 1 ? known[0].key : "" };
}

// ── Daily and weekly report ──────────────────────────────────────────────
const DAY = 864e5;
export const dayStart = (ymd) => new Date(`${ymd}T00:00:00`);
export const addDays = (ymd, n) => { const d = dayStart(ymd); d.setDate(d.getDate() + n); return localDay(d); };
export const mondayOf = (ymd) => addDays(ymd, -((dayStart(ymd).getDay() + 6) % 7));
// First day and the day after the last one, as YYYY-MM-DD
export const reportSpan = (kind, ymd) => (kind === "month" ? [`${ymd.slice(0, 7)}-01`, localDay(new Date(+ymd.slice(0, 4), +ymd.slice(5, 7), 1))] : kind === "week" ? [mondayOf(ymd), addDays(mondayOf(ymd), 7)] : [ymd, addDays(ymd, 1)]);

const ms = (ts) => new Date(ts).getTime();
const openedAt = (job) => { const m = /-(\d{13})(-|$)/.exec(job.id || ""); return m ? +m[1] : ms(job.created_at || job.date_in); };

// Jobs finished between two times, each once, with how long they took since the job card was opened.
// A job that was put back to work before the end of the period does not count.
export function finishedJobs(log, jobs, from, to) {
  const byId = new Map(jobs.map((j) => [j.id, j])), done = new Map(), back = new Map();
  log.forEach((r) => {
    const at = ms(r.entered_at);
    if (at >= to) return;
    if (r.stage === "done" && r.backfilled) return;
    const m = r.stage === "done" ? done : back;
    m.set(r.job_id, Math.max(at, m.get(r.job_id) || 0));
  });
  return [...done].flatMap(([id, at]) => {
    const job = byId.get(id);
    return job && !job.is_cancelled && at >= from && !(back.get(id) > at) ? [{ job, took: Math.max(0, at - openedAt(job)) }] : [];
  });
}

// Cars that were in the workshop and not finished at a moment in the past
export const openAt = (log, at) => new Set(log.filter((r) => r.stage !== "done" && ms(r.entered_at) < at && (!r.left_at || ms(r.left_at) >= at)).map((r) => r.job_id)).size;

// What customers still owed at the end of a day (day = YYYY-MM-DD)
export function owedOn(day, invoices, log) {
  const later = new Map(); // paid after that day; a payment without a date counts as already paid
  log.forEach((p) => { if (String(p.paid_on).slice(0, 10) > day) later.set(p.invoice_id, (later.get(p.invoice_id) || 0) + (+p.amount || 0)); });
  return invoices.filter((i) => madeOn(i) <= day).reduce((s, i) => s + balanceOf({ total: i.total, paid_amount: (+i.paid_amount || 0) - (later.get(i.id) || 0) }), 0);
}

// Gross profit per invoice: the invoice without VAT, minus what the parts cost, minus the technician pay that was recorded.
export function invoiceProfit(invoices, { jobs, jobItems, pays }) {
  const group = (list) => { const m = new Map(); list.forEach((x) => { if (m.has(x.job_id)) m.get(x.job_id).push(x); else m.set(x.job_id, [x]); }); return m; };
  const jobById = new Map(jobs.map((j) => [j.id, j])), items = group(jobItems), pay = group(pays);
  return invoices.map((inv) => {
    const job = jobById.get(inv.job_id) || null, lines = billItems(job, items.get(inv.job_id));
    const parts = lines.filter((i) => i.type !== "labour");
    const revenue = (+inv.total || 0) - (+inv.tax || 0);
    const partsCost = parts.reduce((s, i) => s + (+i.cost_price || 0) * (+i.qty || 1), 0);
    const labourCost = (pay.get(inv.job_id) || []).reduce((s, p) => s + (+p.pay || 0), 0);
    // A part that was sold but has no cost price makes the profit look better than it is
    const noCost = parts.filter((i) => (+i.total || +i.unit_price) > 0 && !(+i.cost_price > 0)).length;
    const profit = revenue - partsCost - labourCost;
    return { inv, job, revenue, partsCost, labourCost, noCost, profit, margin: revenue > 0 ? (profit / revenue) * 100 : 0 };
  });
}
export const sumProfit = (rows) => rows.reduce((s, r) => ({ revenue: s.revenue + r.revenue, partsCost: s.partsCost + r.partsCost, labourCost: s.labourCost + r.labourCost, profit: s.profit + r.profit }), { revenue: 0, partsCost: 0, labourCost: 0, profit: 0 });

// When the reports are ready; the owner can change it (workshop_profiles.report_times, docs/ws_phase4.sql)
export const REPORT_TIMES = { daily: "17:00", weekly_day: 6, weekly: "17:00" };
export const reportTimes = (profile) => ({ ...REPORT_TIMES, ...(profile?.report_times || {}) });

// The newest daily, weekly and monthly report that are ready now. There is no daily one for a Sunday; a month is ready on the 1st at 08:00.
export function readyReports(times, now = new Date()) {
  const today = localDay(now), hm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  let day = hm >= times.daily ? today : addDays(today, -1);
  if (dayStart(day).getDay() === 0) day = addDays(day, -1);
  let end = hm >= times.weekly ? today : addDays(today, -1);
  while (dayStart(end).getDay() !== +times.weekly_day) end = addDays(end, -1);
  const month = localDay(new Date(now.getFullYear(), now.getMonth() - (now.getDate() > 1 || hm >= "08:00" ? 1 : 2), 1));
  return { day, week: mondayOf(end), month };
}
export const LOG_BACK = 90 * DAY; // earlier stays of the same car count in the waiting times
