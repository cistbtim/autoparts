// The owner's monthly turnover target, what customers still owe, and why a month is behind (docs/ws_phase6.sql).
import { openJobs } from "./jobActivity.js";
import { overdueDays } from "./jobQueue.js";
import { quotingMore, stageOf } from "./jobStages.js";
import { addDays, balanceOf, dayStart, localDay, madeOn, owedOn, receivedRows, reportTimes } from "./reports.js";

const sum = (list, f) => list.reduce((s, x) => s + (+f(x) || 0), 0);
const whole = (v, min, max, fallback) => { const n = Math.round(+v); return v !== "" && v != null && n >= min && n <= max ? n : fallback; };

// workshop_profiles.month_goal; the defaults are the same as in the database function
export const goalSettings = (goal) => ({ check_day: whole(goal?.check_day, 1, 28, 15), percent: whole(goal?.percent, 1, 100, 50), debt_days: whole(goal?.debt_days, 1, 999, 30), months: goal?.months || {} });
export const targetOf = (goal, month) => Math.max(0, +goal?.months?.[month] || 0);
// The newest target before this month: offered again when a new month starts
export const lastTarget = (goal, month) => { const m = Object.keys(goal?.months || {}).filter((k) => k < month && +goal.months[k] > 0).sort().pop(); return m ? +goal.months[m] : 0; };

export const monthBefore = (month, n = 1) => { const [y, m] = month.split("-").map(Number); return localDay(new Date(y, m - 1 - n, 1)).slice(0, 7); };
export const monthEnd = (month) => { const [y, m] = month.split("-").map(Number); return localDay(new Date(y, m, 0)); };
const inMonth = (invoices, month) => invoices.filter((i) => madeOn(i).startsWith(month));
export const debtAge = (inv, today) => Math.round((dayStart(today) - dayStart(madeOn(inv))) / 864e5);
export const oldDebts = (invoices, days, today) => invoices.filter((i) => balanceOf(i) && madeOn(i) && madeOn(i) < addDays(today, -days));

// Payments with a date. Money that is on the invoice but not in the payment log counts on the invoice's own payment date.
export function datedPayments(log, invoices) {
  if (!log) return null;
  const known = new Map();
  log.forEach((p) => known.set(p.invoice_id, (known.get(p.invoice_id) || 0) + (+p.amount || 0)));
  const rest = invoices.map((i) => ({ invoice_id: i.id, paid_on: i.payment_date, amount: (+i.paid_amount || 0) - (known.get(i.id) || 0) })).filter((p) => p.paid_on && p.amount > 0.005);
  return [...log, ...rest];
}

// This month's money. log = payment log rows, or null when it could not be read.
export function monthMoney({ today, invoices, quotes, jobs, log }) {
  const month = today.slice(0, 7), made = inMonth(invoices, month), madeBy = new Map(invoices.map((i) => [i.id, madeOn(i)]));
  const invoiced = sum(made, (i) => i.total), unpaid = sum(made, balanceOf);
  const before = monthBefore(month), day = [`${before}-${today.slice(8)}`, monthEnd(before)].sort()[0]; // 31 March is compared with 28 February
  const recent = [0, 1, 2].map((n) => monthBefore(month, n));
  return {
    month, count: made.length, invoiced, unpaid, collected: invoiced - unpaid,
    received: sum(receivedRows({ log, invoices, quotes, jobs }).filter((r) => r.day.startsWith(month)), (r) => r.amount),
    // Part of "received" that paid for work of earlier months
    older: log ? sum(log.filter((p) => String(p.paid_on).startsWith(month) && madeBy.get(p.invoice_id) && madeBy.get(p.invoice_id) < month), (p) => p.amount) : 0,
    owed: sum(invoices, balanceOf), recent: sum(invoices.filter((i) => recent.includes(madeOn(i).slice(0, 7))), (i) => i.total),
    sameDayBefore: sum(inMonth(invoices, before).filter((i) => madeOn(i) <= day), (i) => i.total),
    daysLeft: +monthEnd(month).slice(8) - +today.slice(8),
  };
}

export const AGES = [["a30", 0, 30], ["a60", 31, 60], ["a90", 61, 90], ["a91", 91, Infinity]];
export function debtFigures({ today, invoices, log }) {
  const owing = invoices.filter(balanceOf).map((inv) => ({ inv, bal: balanceOf(inv), age: Math.max(0, debtAge(inv, today) || 0) }));
  const total = sum(owing, (r) => r.bal);
  const ages = AGES.map(([key, a, b]) => { const list = owing.filter((r) => r.age >= a && r.age <= b), amount = sum(list, (r) => r.bal); return { key, count: list.length, amount, pct: total ? (amount / total) * 100 : 0 }; });
  // The same phone number is the same customer, however the name was typed
  const people = new Map();
  owing.forEach((r) => {
    const phone = String(r.inv.inv_phone || "").replace(/\D/g, "").slice(-9), name = (r.inv.invoice_customer || "").trim();
    const key = phone.length >= 7 ? phone : name.toLowerCase() || r.inv.id;
    const p = people.get(key) || { key, name: "", amount: 0, oldest: 0, list: [] };
    p.name ||= name; p.amount += r.bal; p.oldest = Math.max(p.oldest, r.age); p.list.push(r);
    people.set(key, p);
  });
  const debtors = [...people.values()].sort((a, b) => b.amount - a.amount || b.oldest - a.oldest);
  debtors.forEach((p) => p.list.sort((a, b) => b.age - a.age));
  // What was owed at the end of the last five months, and today
  const pays = datedPayments(log, invoices), month = today.slice(0, 7);
  const first = invoices.map((i) => madeOn(i).slice(0, 7)).filter(Boolean).sort()[0] || month;
  const trend = pays ? [5, 4, 3, 2, 1, 0].map((n) => monthBefore(month, n)).filter((m) => m >= first).map((m) => {
    const invoiced = sum(inMonth(invoices, m), (i) => i.total), owed = owedOn(m === month ? today : monthEnd(m), invoices, pays);
    return { month: m, owed, invoiced, pct: invoiced ? (owed / invoiced) * 100 : null };
  }) : [];
  return { total, count: owing.length, ages, debtors, trend };
}

// Is it time to tell the owner, and about what?
export function goalAlerts({ profile, invoices, full, now = new Date() }) {
  const today = localDay(now), g = goalSettings(profile?.month_goal), day = now.getDate();
  const hm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  if (!profile || day < g.check_day || (day === g.check_day && hm < reportTimes(profile).daily)) return { goal: false, debt: false };
  const target = targetOf(g, today.slice(0, 7));
  return { goal: target > 0 && sum(inMonth(invoices, today.slice(0, 7)), (i) => i.total) < (target * g.percent) / 100, debt: full && oldDebts(invoices, g.debt_days, today).length > 0 };
}

// Where turnover got stuck. log = stage records that are still open, ended this month, or are a repair.
export function behindReasons({ today, now = Date.now(), jobs, invoices, quotes, log, profile, full }) {
  const month = today.slice(0, 7), newest = new Map(), lastLeft = new Map(), here = new Map(), repaired = new Set(), finished = new Set(), billed = new Set(invoices.map((i) => i.job_id));
  quotes.forEach((q) => { if (q.confirm_status !== "declined" && String(q.created_at || "") >= String(newest.get(q.job_id)?.created_at || "")) newest.set(q.job_id, q); });
  log.forEach((r) => {
    if (r.stage === "repair") repaired.add(r.job_id);
    if (r.stage === "done" && !r.backfilled) finished.add(r.job_id);
    if (!r.left_at) here.set(r.job_id, r);
    else if (r.left_at > (lastLeft.get(r.job_id) || "")) lastLeft.set(r.job_id, r.left_at);
  });
  const row = (job) => {
    const r = here.get(job.id);
    return { job, stage: stageOf(job), stay: r && !r.backfilled ? Math.max(0, now - new Date(r.entered_at).getTime()) : null, late: full && !job.is_cancelled && overdueDays(job, profile, now) > 0, quoted: +newest.get(job.id)?.total || 0 };
  };
  const open = openJobs(jobs, invoices).map(row).sort((a, b) => (b.stay || 0) - (a.stay || 0));
  const declinedNow = (j) => !!j.declined_at && localDay(j.declined_at).startsWith(month);
  const cancelled = jobs.filter((j) => { const at = j.is_cancelled && !here.has(j.id) && lastLeft.get(j.id); return at && localDay(at).startsWith(month); }).map((j) => ({ ...row(j), part: j.declined_at ? "declined" : "other" }));
  const part = { sourcing: "to_quote", to_quote: "to_quote", await_customer: "await", parts: "parts" };
  const checked = [
    ...open.filter((r) => part[r.stage] && !r.job.declined_at && !repaired.has(r.job.id) && !quotingMore(r.job)).map((r) => ({ ...r, part: part[r.stage] })),
    ...jobs.filter((j) => !j.is_cancelled && declinedNow(j) && !repaired.has(j.id)).map((j) => ({ ...row(j), part: "declined" })),
  ];
  // Only cars whose finish was recorded: older ones were often billed on paper
  const unbilled = jobs.filter((j) => !j.is_cancelled && !j.declined_at && stageOf(j) === "done" && finished.has(j.id) && !billed.has(j.id)).map(row);
  const pack = (key, list) => ({ key, list, count: list.length, amount: sum(list, (r) => r.quoted), late: list.filter((r) => r.late).length });
  return [pack("open", open), pack("cancelled", cancelled), pack("checked", checked), pack("unbilled", unbilled)];
}
