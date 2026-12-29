import { useEffect, useMemo, useRef, useState } from "react";
import { FL, MHead, Overlay } from "../shared.jsx";
import { api } from "../../lib/api.js";
import { tk } from "../../lib/i18n.js";
import { openJobs } from "../../lib/jobActivity.js";
import { fmtStay, stageLabelKey } from "../../lib/jobStages.js";
import { goalAlerts } from "../../lib/monthGoal.js";
import { openMonthPage, readSeen, saveSeen, takeWanted, wantReport } from "../../lib/reportReady.js";
import { LOG_BACK, addDays, balanceOf, dayStart, finishedJobs, invoiceProfit, madeOn, mondayOf, openAt, owedOn, readyReports, receivedRows, reportSpan, reportTimes, stageTimes, sumProfit } from "../../lib/reports.js";
import { ColumnChart, SplitBar } from "./Charts.jsx";
import { MonthReport } from "./MonthReport.jsx";

const box = { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, padding: 14, marginBottom: 16 };
const num = { fontFamily: "Rajdhani,sans-serif", fontWeight: 700, fontVariantNumeric: "tabular-nums" };
const dayText = (ymd) => `${tk(`dow_${dayStart(ymd).getDay()}`)} ${ymd}`;
const total = (list, f) => list.reduce((s, x) => s + (+f(x) || 0), 0);

// The owner's daily, weekly and monthly report. Everything is worked out from the records as they are now; nothing is stored.
export function DayWeekReport({ wsId, profile, canSave, onSaveBase, jobs, jobItems, invoices, quotes, full, today, fmt, loading, onOpenJob, onShowOwing }) {
  const [view, setView] = useState(() => { const w = takeWanted(); return w ? { ...w, go: true } : { kind: "day", day: today }; });
  const [log, setLog] = useState(null); // { rows, start }
  const [money, setMoney] = useState(null); // { payments, pays }
  const [failed, setFailed] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const ref = useRef(null);
  const { kind } = view, week = kind === "week", monthly = kind === "month";
  const [first, end] = reportSpan(kind, view.day);
  const prevFirst = monthly ? reportSpan("month", addDays(first, -1))[0] : addDays(first, week ? -7 : -1);

  useEffect(() => {
    const go = () => { const w = takeWanted(); if (w) setView({ ...w, go: true }); };
    window.addEventListener("ws-report", go);
    return () => window.removeEventListener("ws-report", go);
  }, []);

  const moved = jobs.reduce((m, j) => (j.stage_since > m ? j.stage_since : m), ""); // read the stage log again only when a car moved
  // Opened from the "ready" line on another page: scroll here once the figures above it have their final height
  const ready = (monthly || !!log) && !!money;
  useEffect(() => {
    if (!view.go || !ready) return undefined;
    const id = setTimeout(() => { ref.current?.scrollIntoView({ block: "start" }); setView((v) => ({ ...v, go: false })); }, 400);
    return () => clearTimeout(id);
  }, [view.go, ready]);

  const ws = `workshop_id=eq.${encodeURIComponent(wsId)}`;
  useEffect(() => {
    if (monthly) return undefined; // the monthly report reads its own months
    let live = true;
    const from = new Date(dayStart(prevFirst).getTime() - LOG_BACK).toISOString(), to = dayStart(end).toISOString();
    Promise.all([
      api.fresh("ws_job_stage_log", `${ws}&or=(left_at.is.null,left_at.gte.${from})&entered_at=lt.${to}&select=id,job_id,stage,entered_at,left_at,backfilled&order=id.asc`),
      api.getFirst("ws_job_stage_log", `${ws}&select=entered_at&order=id.asc`, 1),
    ]).then(([rows, one]) => {
      if (!live) return;
      const ok = Array.isArray(rows) && Array.isArray(one);
      setFailed(!ok);
      if (ok) setLog({ rows, start: one[0] ? new Date(one[0].entered_at).getTime() : Infinity });
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [ws, monthly, prevFirst, end, moved]);

  const paid = total(invoices, (i) => i.paid_amount); // read the payments again only when one came in
  useEffect(() => {
    let live = true;
    const get = (table, q) => api.fresh(table, `${ws}&${q}&order=id.asc`).then((r) => (Array.isArray(r) ? r : null)).catch(() => null);
    Promise.all([get("ws_invoice_payment_log", "select=id,invoice_id,paid_on,amount"), get("ws_labour_pay", "select=id,job_id,pay")])
      .then(([payments, pays]) => { if (live) setMoney({ payments, pays: pays || [] }); });
    return () => { live = false; };
  }, [ws, paid]);

  const received = useMemo(() => (money ? receivedRows({ log: money.payments, invoices, quotes, jobs }) : null), [money, invoices, quotes, jobs]);
  // The 14 days up to this one, or the 8 weeks up to this one
  const bars = useMemo(() => {
    if (!received || monthly) return null;
    const within = (list, day, f, a, b) => total(list.filter((x) => day(x) >= a && day(x) < b), f), got = (a, b) => within(received, (r) => r.day, (r) => r.amount, a, b);
    if (!week) return Array.from({ length: 14 }, (_, i) => { const d = addDays(first, i - 13); return { key: d, label: dayText(d), short: String(+d.slice(8)), values: [got(d, addDays(d, 1))] }; });
    return Array.from({ length: 8 }, (_, i) => { const a = addDays(first, (i - 7) * 7), b = addDays(a, 7); return { key: a, label: `${a} – ${addDays(b, -1)}`, short: `${+a.slice(8)}/${+a.slice(5, 7)}`, values: [within(invoices, madeOn, (x) => x.total, a, b), got(a, b)] }; });
  }, [received, invoices, first, week, monthly]);
  const figures = useMemo(() => {
    if (!log || !received) return null;
    return (a, b) => { // days a up to, not including, b
      const from = dayStart(a).getTime(), to = dayStart(b).getTime(), now = b > today, inside = (d) => d >= a && d < b;
      const done = from >= log.start ? finishedJobs(log.rows, jobs, from, to) : null;
      const made = invoices.filter((i) => inside(madeOn(i)));
      return {
        done, open: now ? openJobs(jobs, invoices).length : to > log.start ? openAt(log.rows, to) : null,
        took: done?.length ? total(done, (d) => d.took) / done.length : null,
        received: total(received.filter((r) => inside(r.day)), (r) => r.amount), made, invoiced: total(made, (i) => i.total),
        owed: now ? total(invoices, balanceOf) : money.payments ? owedOn(addDays(b, -1), invoices, money.payments) : null,
      };
    };
  }, [log, received, money, invoices, jobs, today]);
  const cur = monthly ? null : figures?.(first, end), prev = week ? figures?.(prevFirst, first) : null;
  const profitOf = (made) => { const rows = invoiceProfit(made, { jobs, jobItems, pays: money.pays }); return { rows, ...sumProfit(rows) }; };
  const profit = week && cur ? profitOf(cur.made) : null, before = prev ? profitOf(prev.made) : null;
  const missing = profit ? profit.rows.filter((r) => r.noCost) : [];
  const stages = week && log ? stageTimes(log.rows, [dayStart(first), dayStart(end)]) : null;

  const none = tk("drNoRecord"), wait = !cur || (loading && !jobs.length);
  const tile = (label, value, { color, was, onClick } = {}) => {
    const Tag = onClick ? "button" : "div";
    return (
      <Tag key={label} {...(onClick ? { type: "button", onClick } : {})} style={{ border: "1px solid var(--border)", borderRadius: 10, padding: "8px 10px", background: "none", textAlign: "left", fontFamily: "inherit", color: "var(--text)", minWidth: 0, cursor: onClick ? "pointer" : undefined }}>
        <span style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--text2)" }}>{label}{onClick ? " ›" : ""}</span>
        {wait ? <span style={{ ...num, fontSize: 22 }}>…</span> : value === null
          ? <span style={{ display: "block", fontSize: 12, color: "var(--text3)", padding: "6px 0" }}>{none}</span>
          : <span style={{ ...num, display: "block", fontSize: 22, lineHeight: 1.3, color, overflowWrap: "anywhere" }}>{value}</span>}
        {!wait && was !== undefined && <span style={{ display: "block", fontSize: 12, color: "var(--text3)" }}>{tk("drBefore").replace("{v}", was === null ? "–" : was)}</span>}
      </Tag>
    );
  };
  const split = profit && profit.revenue > 0 && profit.profit >= 0; // a loss is no part of a whole: then only the figures
  const dot = (c) => split && <span aria-hidden="true" style={{ display: "inline-block", width: 10, height: 10, borderRadius: 3, marginRight: 8, background: `var(--chart-${c})` }} />;
  const vs = (f) => (prev ? f(prev) : undefined);
  const count = (x) => (x.done ? x.done.length : null);
  const line = (label, value, style) => <div style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "4px 0", fontSize: 13, ...style }}><span>{label}</span><span style={num}>{value}</span></div>;

  return (
    <section ref={ref} style={{ ...box, scrollMarginTop: 80 }} aria-label={tk("cpSection")}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text2)", marginRight: "auto" }}>📋 {tk("cpSection")}</span>
        {["day", "week", "month"].map((k) => <button key={k} type="button" className="btn btn-ghost btn-sm" aria-pressed={kind === k} onClick={() => setView({ kind: k, day: view.day })}
          style={kind === k ? { borderColor: "var(--accent)", color: "var(--accent)", fontWeight: 700 } : undefined}>{tk(`dr_${k}`)}</button>)}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <button type="button" className="btn btn-ghost btn-sm" aria-label={tk("jhPrev")} onClick={() => setView({ kind, day: prevFirst })}>‹</button>
        <b style={{ flex: 1, textAlign: "center", fontSize: 14 }}>{monthly ? first.slice(0, 7) : week ? `${first} – ${addDays(end, -1)}` : dayText(first)}{end > today && first <= today ? ` · ${tk(monthly ? "ot_month" : week ? "ot_week" : "edToday")}` : ""}</b>
        <button type="button" className="btn btn-ghost btn-sm" aria-label={tk("jhNext")} disabled={end > today} onClick={() => setView({ kind, day: end })}>›</button>
      </div>
      {monthly && <MonthReport key={first} {...{ wsId, jobs, jobItems, invoices, money, received, full, today, fmt, profile, canSave, onSaveBase }} month={first.slice(0, 7)} />}
      {failed && !monthly && <p style={{ fontSize: 13, color: "var(--red)", marginBottom: 8 }}>{tk("cdLoadFail")}</p>}
      {!monthly && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(min(100%,138px),1fr))", gap: 8 }}>
        {tile(tk("drDone"), cur && count(cur), { was: vs(count) })}
        {tile(tk("drOpen"), cur && cur.open, { was: vs((p) => p.open) })}
        {week && tile(tk("drTook"), cur && (cur.done ? (cur.took === null ? "–" : fmtStay(cur.took)) : null), { was: vs((p) => (p.took === null ? null : fmtStay(p.took))) })}
        {tile(tk("omReceived"), cur && fmt(cur.received), { color: "var(--green)", was: vs((p) => fmt(p.received)) })}
        {tile(tk("omInvoiced"), cur && fmt(cur.invoiced), { was: vs((p) => fmt(p.invoiced)) })}
        {tile(tk("omOwed"), cur && (cur.owed === null ? null : fmt(cur.owed)), { color: cur?.owed ? "var(--red)" : undefined, was: vs((p) => (p.owed === null ? null : fmt(p.owed))), onClick: cur?.owed && end > today ? onShowOwing : undefined })}
      </div>}

      {bars && !wait && (
        <div style={{ marginTop: 14 }}>
          <b style={{ fontSize: 13 }}>{tk(week ? "rcWeeks" : "rcDays")}</b>
          <ColumnChart key={`${kind}${first}`} label={tk(week ? "rcWeeks" : "rcDays")} fmt={fmt} points={bars}
            series={week ? [{ label: tk("omInvoiced"), color: "var(--chart-invoiced)" }, { label: tk("omReceived"), color: "var(--chart-received)" }] : [{ label: tk("omReceived"), color: "var(--accent)", rest: "var(--chart-rest)" }]} />
        </div>
      )}
      {profit && !wait && (
        <div style={{ marginTop: 14, borderTop: "1px solid var(--border)", paddingTop: 10 }}>
          {split && <SplitBar list={false} parts={[["drParts", profit.partsCost, "parts"], ["drPay", profit.labourCost, "pay"], ["drProfit", profit.profit, "profit"]].map(([k, v, c]) => ({ key: k, label: tk(k), value: v, text: fmt(v), color: `var(--chart-${c})` }))} />}
          {line(tk("drRevenue").replace("{n}", profit.rows.length), fmt(profit.revenue))}
          {line(<>{dot("parts")}{tk("drParts")}</>, `– ${fmt(profit.partsCost)}`)}
          {line(<>{dot("pay")}{tk("drPay")}</>, `– ${fmt(profit.labourCost)}`)}
          {line(<b>{dot("profit")}{tk("drProfit")}</b>, <span style={{ fontSize: 18, color: profit.profit >= 0 ? "var(--green)" : "var(--red)" }}>{fmt(profit.profit)}{profit.revenue > 0 ? ` (${Math.round((profit.profit / profit.revenue) * 100)}%)` : ""}</span>, { borderTop: "1px solid var(--border)", marginTop: 4, paddingTop: 8 })}
          <span style={{ display: "block", textAlign: "right", fontSize: 12, color: "var(--text3)" }}>{tk("drBefore").replace("{v}", fmt(before.profit))}</span>
          {missing.length > 0 && <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 8, whiteSpace: "normal", textAlign: "left", color: "var(--red)", borderColor: "var(--red)" }} onClick={() => setListOpen(true)}>⚠️ {tk("drMissing").replace("{n}", missing.length)} ›</button>}
        </div>
      )}
      {stages?.rows.length > 0 && !wait && (
        <div style={{ marginTop: 14, borderTop: "1px solid var(--border)", paddingTop: 10 }}>
          <b style={{ fontSize: 13 }}>{tk("otTitle")}</b>
          {stages.rows.map((r) => <div key={r.key}>{line(<>{tk(stageLabelKey(r.key, full))}{r.key === stages.slowest && <b style={{ color: "var(--red)", marginLeft: 8 }}>🐌 {tk("otSlowest")}</b>}</>, r.avg === null ? <span style={{ fontFamily: "inherit", fontWeight: 400, fontSize: 12, color: "var(--text3)" }}>{tk("drFew").replace("{n}", r.cars)}</span> : fmtStay(r.avg))}</div>)}
        </div>
      )}

      {listOpen && (
        <Overlay onClose={() => setListOpen(false)} maxWidth={560}>
          <MHead title={tk("drMissingTitle")} sub={tk("drMissingSub")} onClose={() => setListOpen(false)} />
          {missing.map((r) => (
            <button key={r.inv.id} type="button" disabled={!r.job} onClick={() => onOpenJob(r.job)} style={{ display: "flex", justifyContent: "space-between", gap: 10, width: "100%", minHeight: 48, alignItems: "center", padding: "8px 0", border: "none", borderTop: "1px solid var(--border)", background: "none", fontFamily: "inherit", color: "var(--text)", textAlign: "left", cursor: "pointer" }}>
              <span><b style={{ fontSize: 14 }}>{r.job?.vehicle_reg || r.inv.vehicle_reg || r.inv.id}</b><span style={{ display: "block", fontSize: 12, color: "var(--text2)" }}>{r.job?.customer_name || r.inv.invoice_customer}</span></span>
              <span style={{ fontSize: 12, color: "var(--red)", whiteSpace: "nowrap" }}>{tk("drNoCost").replace("{n}", r.noCost)} ›</span>
            </button>
          ))}
        </Overlay>
      )}
    </section>
  );
}

// "Today's daily report is ready", on every workshop page of the owner. Never shows an amount.
export function ReportReady({ wsId, profile, invoices, full, today, onOpen }) {
  const [now, setNow] = useState(() => new Date());
  const [seen, setSeen] = useState(() => readSeen(wsId));
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(id); }, []);
  // Opened another way (a tapped phone notice): the line goes away too
  useEffect(() => { const on = () => setSeen(readSeen(wsId)), all = ["ws-report", "ws-month"]; all.forEach((e) => window.addEventListener(e, on)); return () => all.forEach((e) => window.removeEventListener(e, on)); }, [wsId]);
  const alerts = useMemo(() => goalAlerts({ profile, invoices, full, now }), [profile, invoices, full, now]);
  if (!profile) return null;
  const ready = { ...readyReports(reportTimes(profile), now), goal: today.slice(0, 7), debt: today.slice(0, 7) };
  const put = (kind) => { const s = { ...readSeen(wsId), [kind]: ready[kind] }; saveSeen(wsId, s); setSeen(s); };
  const fresh = { ...alerts, month: now.getDate() <= 14 }; // last month's report is news for two weeks
  const rows = ["day", "week", "month", "goal", "debt"].filter((k) => fresh[k] !== false && !(seen[k] >= ready[k]));
  if (!rows.length) return null;
  const text = (k) => (k in alerts ? `⚠️ ${tk(k === "goal" ? "rrGoal" : "rrDebt")}` : k === "day" ? (ready.day === today ? tk("rrToday") : tk("rrDay").replace("{d}", dayText(ready.day))) : k === "month" ? tk("rrMonth").replace("{m}", ready.month.slice(0, 7)) : ready.week === mondayOf(today) ? tk("rrWeek") : tk("rrLastWeek"));
  return (
    <div style={{ display: "grid", gap: 6, marginBottom: 12 }}>
      {rows.map((k) => (
        <div key={k} role="status" style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 6px 6px 12px", borderRadius: 10, border: "1px solid var(--accent)", background: "var(--surface)" }}>
          <b style={{ flex: 1, minWidth: 0, fontSize: 13 }}>{k in alerts ? "" : "📋 "}{text(k)}</b>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => { put(k); if (k in alerts) openMonthPage(wsId, k); else wantReport(k, ready[k]); onOpen(); }}>{tk("rrOpen")}</button>
          <button type="button" className="btn btn-ghost btn-sm" aria-label={tk("rrHide")} onClick={() => put(k)}>✕</button>
        </div>
      ))}
    </div>
  );
}

export function ReportTimesSetting({ value, onChange }) {
  const v = reportTimes({ report_times: value }), set = (k, x) => { if (x !== "") onChange({ ...v, [k]: x }); };
  const inp = { width: "auto", minWidth: 120 }, lab = { display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--text2)" };
  return (
    <div>
      <FL label={tk("rtTitle")} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end" }}>
        <label style={lab}>{tk("dr_day")}<input className="inp" type="time" value={v.daily} style={inp} onChange={(e) => set("daily", e.target.value)} /></label>
        <label style={lab}>{tk("dr_week")}<select className="inp" value={v.weekly_day} style={inp} onChange={(e) => set("weekly_day", +e.target.value)}>{[1, 2, 3, 4, 5, 6, 0].map((d) => <option key={d} value={d}>{tk(`dow_${d}`)}</option>)}</select></label>
        <label style={lab}>{tk("rtTime")}<input className="inp" type="time" value={v.weekly} style={inp} onChange={(e) => set("weekly", e.target.value)} /></label>
      </div>
      <div style={{ fontSize: 12, color: "var(--text2)", marginTop: 4 }}>{tk("rtHint")}</div>
    </div>
  );
}
