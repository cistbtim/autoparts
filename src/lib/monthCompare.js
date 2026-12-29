// The monthly report: one month's figures and how they compare with the base month. Counts everything like the daily and weekly report.
import { addDays, balanceOf, dayStart, finishedJobs, invoiceProfit, madeOn, owedOn, stageTimes, sumProfit } from "./reports.js";

export const MIN_DONE = 10; // a month needs this many finished cars before its times are compared
const HOUR = 36e5;

export const addMonths = (month, n) => { const [y, m] = month.split("-").map(Number), d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
export const monthSpan = (month) => [`${month}-01`, `${addMonths(month, 1)}-01`]; // first day and the day after the last one
const times = (month) => monthSpan(month).map((d) => dayStart(d).getTime());

const middle = (list) => { const s = [...list].sort((a, b) => a - b), h = s.length >> 1; return !s.length ? null : s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };

// Finished cars of a month; null when stages were not recorded during the whole month
export function doneIn(month, { rows, start, jobs }) {
  const [from, to] = times(month);
  return from >= start ? finishedJobs(rows, jobs, from, to) : null;
}

// Full months that were recorded from the first to the last day, oldest first, with their number of finished cars
export function baseMonths(log, thisMonth) {
  const out = [];
  if (!Number.isFinite(log.start)) return out;
  const d = new Date(log.start);
  for (let m = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; m < thisMonth; m = addMonths(m, 1)) {
    const done = doneIn(m, log);
    if (done) out.push({ month: m, done: done.length });
  }
  return out;
}

// The owner's choice, or else the first full month with enough finished cars
export const baseOf = (chosen, months) => (months.some((m) => m.month === chosen) ? chosen : months.find((m) => m.done >= MIN_DONE)?.month || "");

export function monthFigures(month, { log, today, invoices, payments, received, jobs, jobItems, pays }) {
  const [first, end] = monthSpan(month), [from, to] = times(month), inside = (d) => d >= first && d < end;
  const done = doneIn(month, { ...log, jobs }), took = (done || []).map((d) => d.took);
  const made = invoices.filter((i) => inside(madeOn(i))), profitRows = invoiceProfit(made, { jobs, jobItems, pays });
  const sum = (list, f) => list.reduce((s, x) => s + (+f(x) || 0), 0);
  return {
    month, over: end <= today,
    done: done ? done.length : null, avg: took.length ? sum(took, (t) => t) / took.length : null, median: middle(took),
    stages: done ? stageTimes(log.rows, [new Date(from), new Date(to)]).rows : [],
    received: sum(received.filter((r) => inside(r.day)), (r) => r.amount), invoiced: sum(made, (i) => i.total),
    profit: sumProfit(profitRows).profit, noCost: profitRows.filter((r) => r.noCost).length,
    owed: end > today ? sum(invoices, balanceOf) : payments ? owedOn(addDays(end, -1), invoices, payments) : null,
  };
}

// Why there is no comparison, or the comparison itself
export function compareMonths(base, cur) {
  if (!cur.over) return { why: "running" };
  if (!base) return { why: "noBase" };
  if (cur.month === base.month) return { why: "isBase" };
  if (cur.month < base.month) return { why: "before" };
  const owed = cur.owed === null || base.owed === null ? null : base.owed - cur.owed; // above zero = less owed now
  if (!(base.done >= MIN_DONE) || !(cur.done >= MIN_DONE)) return { why: "few", owed };
  const saved = base.avg - cur.avg; // above zero = faster now
  // The same room and people, each car out sooner: rounded down, and only when it is faster
  const more = saved >= HOUR && cur.avg > 0 ? Math.floor(base.done * (base.avg / cur.avg - 1) + 1e-9) : 0;
  return { why: "", owed, saved: Math.abs(saved) < HOUR ? 0 : saved, more };
}
