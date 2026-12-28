// How the workshop reports count money and waiting time. Every page that shows these figures uses this file.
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
    return { key: s.key, color: s.color, cars: list.length, longest: list[0] || null, avg: list.length >= MIN_CARS ? list.reduce((t, c) => t + c.ms, 0) / list.length : null };
  }).filter((r) => r.cars);
  const known = rows.filter((r) => r.avg !== null).sort((a, b) => b.avg - a.avg);
  return { rows, slowest: known.length > 1 ? known[0].key : "" };
}
