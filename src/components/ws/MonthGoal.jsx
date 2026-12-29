import { useEffect, useMemo, useState } from "react";
import { FL, MHead, Overlay } from "../shared.jsx";
import { api } from "../../lib/api.js";
import { tk } from "../../lib/i18n.js";
import { fmtStay, stageLabelKey, STAGES } from "../../lib/jobStages.js";
import { behindReasons, debtFigures, goalSettings, lastTarget, monthMoney, targetOf } from "../../lib/monthGoal.js";
import { takeMonthPage } from "../../lib/reportReady.js";
import { BarRows, LineChart, Meter, SplitBar } from "./Charts.jsx";

const box = { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, padding: 14, marginBottom: 16 };
const small = { fontSize: 12, color: "var(--text2)" };
const part = { borderTop: "1px solid var(--border)", marginTop: 14, paddingTop: 12 };
const rowBtn = { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, width: "100%", minHeight: 48, padding: "8px 12px", border: "none", borderBottom: "1px solid var(--border)", background: "none", fontFamily: "inherit", textAlign: "left", color: "var(--text)", cursor: "pointer" };
const detail = { background: "var(--surface2)", borderRadius: 8, marginBottom: 8 };
const put = (key, values) => Object.entries(values).reduce((s, [k, v]) => s.replace(`{${k}}`, () => v), tk(key));
const pct = (v, of) => (of > 0 ? Math.round((v / of) * 100) : 0);

// Target of this month, check day, reminder line and how long a debt may stay open
export function MonthGoalFields({ value, onChange, month, autoFocus }) {
  const g = goalSettings(value), last = lastTarget(value, month);
  const [text, setText] = useState({}); // what is being typed; saved values fall back to the default when they make no sense
  const save = (patch) => onChange({ ...(value || {}), ...patch });
  const setTarget = (v) => { const months = { ...(value?.months || {}) }; if (+v > 0) months[month] = +v; else delete months[month]; save({ months }); };
  const small3 = (key, label, max) => (
    <label style={{ ...small, display: "flex", flexDirection: "column", gap: 4 }}>{label}
      <input className="inp" type="number" min="1" max={max} inputMode="numeric" style={{ width: 110 }} value={text[key] ?? g[key]}
        onChange={(e) => { setText({ ...text, [key]: e.target.value }); const n = Math.round(+e.target.value); if (n >= 1 && n <= max) save({ [key]: n }); }} onBlur={() => setText({ ...text, [key]: undefined })} />
    </label>
  );
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div>
        <FL label={put("mgTarget", { m: month })} />
        <input className="inp" type="number" min="0" inputMode="decimal" autoFocus={autoFocus} aria-label={put("mgTarget", { m: month })} value={value?.months?.[month] ?? ""} placeholder={last ? String(last) : ""} onChange={(e) => setTarget(e.target.value)} style={{ maxWidth: 260 }} />
        {last > 0 && !targetOf(value, month) && <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 6 }} onClick={() => setTarget(last)}>{put("mgUseLast", { v: last.toLocaleString() })}</button>}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end" }}>
        {small3("check_day", tk("mgCheckDay"), 28)}{small3("percent", tk("mgPercent"), 100)}{small3("debt_days", tk("mgDebtDays"), 999)}
      </div>
      <div style={small}>{tk("mgHint")}</div>
    </div>
  );
}

// The question for Gemini or ChatGPT: totals and counts only. No names, phone numbers, registration numbers or staff.
function question({ money: m, target, debt, reasons, full, amounts, fmt }) {
  const a = (v) => (amounts ? ` (${fmt(v)})` : ""), one = (r, p) => r.list.filter((x) => x.part === p).length;
  const [open, cancelled, checked, unbilled] = reasons, perStage = STAGES.map((s) => { const l = open.list.filter((r) => r.stage === s.key), t = l.filter((r) => r.stay !== null); return { s, n: l.length, avg: t.length ? t.reduce((x, r) => x + r.stay, 0) / t.length : null }; }).filter((x) => x.n);
  const change = m.sameDayBefore > 0 ? Math.round((m.invoiced / m.sameDayBefore - 1) * 100) : null;
  return [
    tk("maIntro"), "",
    target ? put("maTarget", { p: pct(m.invoiced, target), a: a(m.invoiced), d: m.daysLeft }) : put("maNoTarget", { a: a(m.invoiced), d: m.daysLeft }),
    target ? put("maReceived", { p: pct(m.received, target), a: a(m.received) }) : "",
    m.invoiced > 0 ? put("maCollected", { p: pct(m.collected, m.invoiced), q: 100 - pct(m.collected, m.invoiced) }) : "",
    change === null ? "" : put(change < 0 ? "maLess" : "maMore", { p: Math.abs(change) }),
    debt.total > 0 ? put("maDebt", { p: pct(debt.total, m.recent), a: a(debt.total) }) + " " + debt.ages.filter((x) => x.count).map((x) => `${tk(`mg_${x.key}`)}: ${Math.round(x.pct)}%`).join("; ") : tk("maNoDebt"), "",
    put("maOpen", { n: open.count }) + (full && open.late ? ` ${put("maLate", { n: open.late })}` : ""),
    ...perStage.map((x) => `- ${tk(stageLabelKey(x.s.key, full))}: ${x.n}${x.avg === null ? "" : `, ${put("obAvg", { t: fmtStay(x.avg) })}`}`),
    put("maCancelled", { n: cancelled.count, d: one(cancelled, "declined") }),
    put("maChecked", { n: checked.count }) + ` ${["to_quote", "await", "parts", "declined"].map((p) => `${tk(`mgp_${p}`)}: ${one(checked, p)}`).join("; ")}`,
    put("maUnbilled", { n: unbilled.count }), "",
    tk("maAsk"),
  ].filter((l, i, all) => l || (i && all[i - 1])).join("\n");
}

function AskAi({ data }) {
  const [amounts, setAmounts] = useState(false);
  const [edited, setEdited] = useState(null);
  const [note, setNote] = useState("");
  const text = edited ?? question({ ...data, amounts });
  const go = async (url, name) => {
    let copied = false;
    try { await navigator.clipboard.writeText(text); copied = true; } catch { /* blocked: the user can copy it from the box */ }
    setNote(put(copied ? "mgCopied" : "mgCopyFail", { ai: name }));
    window.open(url, "_blank", "noopener");
  };
  return (
    <div style={part}>
      <b style={{ fontSize: 14 }}>{tk("mgAi")}</b>
      <p style={{ ...small, margin: "2px 0 8px" }}>{tk("mgAiHint")}</p>
      <textarea className="inp" rows={10} aria-label={tk("mgAi")} value={text} onChange={(e) => setEdited(e.target.value)} style={{ width: "100%", fontSize: 13, lineHeight: 1.5, resize: "vertical" }} />
      <label style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 44, fontSize: 13, cursor: "pointer" }}>
        <input type="checkbox" checked={amounts} onChange={(e) => { setAmounts(e.target.checked); setEdited(null); }} style={{ width: 20, height: 20 }} />{tk("mgAmounts")}
      </label>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <button type="button" className="btn btn-ghost" onClick={() => go("https://gemini.google.com/app", "Gemini")}>{put("mgAsk", { ai: "Gemini" })}</button>
        <button type="button" className="btn btn-ghost" onClick={() => go("https://chatgpt.com/", "ChatGPT")}>{put("mgAsk", { ai: "ChatGPT" })}</button>
      </div>
      {note && <p role="status" style={{ fontSize: 13, fontWeight: 600, marginTop: 8 }}>{note}</p>}
    </div>
  );
}

function Reasons({ reasons, full, fmt, onOpenJob }) {
  const [openKey, setOpenKey] = useState("");
  const parts = (r) => ["to_quote", "await", "parts", "declined", "other"].map((p) => [p, r.list.filter((x) => x.part === p).length]).filter(([, n]) => n).map(([p, n]) => `${tk(`mgp_${p}`)} ${n}`);
  const stages = (r) => STAGES.map((s) => [s.key, r.list.filter((x) => x.stage === s.key).length]).filter(([, n]) => n).map(([k, n]) => `${tk(stageLabelKey(k, full))} ${n}`);
  const cars = (list) => (
    <div style={detail}>
      {list.map((r) => (
        <button key={r.job.id} type="button" style={rowBtn} onClick={() => onOpenJob(r.job)}>
          <span style={{ minWidth: 0 }}><b style={{ fontSize: 14, overflowWrap: "anywhere" }}>{r.job.vehicle_reg || r.job.id}</b><span style={{ ...small, display: "block", overflowWrap: "anywhere" }}>{r.job.customer_name}</span></span>
          <span style={{ ...small, textAlign: "right" }}>{r.part ? tk(`mgp_${r.part}`) : tk(stageLabelKey(r.stage, full))}{r.stay !== null && !r.job.is_cancelled ? ` · ${fmtStay(r.stay)}` : ""}{r.late && <b style={{ display: "block", color: "var(--red)" }}>⏰ {tk("mgLate")}</b>}{r.quoted > 0 && <span style={{ display: "block" }}>{fmt(r.quoted)}</span>}</span>
        </button>
      ))}
    </div>
  );
  return (
    <>
      <BarRows color="var(--chart-count)" rows={reasons.map((r) => ({
        key: r.key, label: tk(`mgr_${r.key}`), value: r.count, text: String(r.count), open: openKey === r.key, onClick: r.count ? () => setOpenKey(openKey === r.key ? "" : r.key) : undefined, detail: openKey === r.key ? cars(r.list) : null,
        sub: [...(r.key === "open" ? stages(r) : r.key === "unbilled" ? [] : parts(r)), r.late ? put("obLate", { n: r.late }) : "", r.amount ? put("mgQuoted", { v: fmt(r.amount) }) : ""].filter(Boolean).join(" · "),
      }))} />
      <p style={small}>{tk("mgOverlap")}</p>
    </>
  );
}

function Debt({ debt, money, full, fmt, jobs, onOpenJob }) {
  const [who, setWho] = useState("");
  const [all, setAll] = useState(false);
  if (!debt.total && !debt.trend.some((t) => t.owed > 0)) return <p style={{ fontSize: 14, padding: "12px 0" }}>{tk("mgNoDebt")}</p>;
  const t = debt.trend, now = t[t.length - 1], prev = t[t.length - 2], diff = now && prev ? now.owed - prev.owed : 0;
  const jobById = new Map(jobs.map((j) => [j.id, j]));
  const bills = (list) => (
    <div style={detail}>
      {list.map(({ inv, bal, age }) => {
        const job = jobById.get(inv.job_id);
        return (
          <button key={inv.id} type="button" disabled={!job} style={{ ...rowBtn, cursor: job ? "pointer" : "default" }} onClick={() => onOpenJob(job)}>
            <span style={{ minWidth: 0 }}><b style={{ fontSize: 14, overflowWrap: "anywhere" }}>{inv.vehicle_reg || inv.id}</b><span style={{ ...small, display: "block" }}>{put("mgDays", { n: age })}{job?.is_cancelled ? ` · ${tk("mgJobCancelled")}` : ""}</span></span>
            <span style={{ fontFamily: "Rajdhani,sans-serif", fontWeight: 700, fontSize: 16, whiteSpace: "nowrap" }}>{fmt(bal)}{job ? " ›" : ""}</span>
          </button>
        );
      })}
    </div>
  );
  return (
    <>
      <div style={{ fontFamily: "Rajdhani,sans-serif", fontWeight: 700, fontSize: 30, lineHeight: 1.2 }}>{fmt(debt.total)}</div>
      <p style={{ ...small, marginBottom: 12 }}>{put("mgDebtSum", { n: debt.count, p: pct(debt.total, money.recent) })}</p>
      <b style={{ fontSize: 14, display: "block", marginBottom: 8 }}>{tk("mgAgeTitle")}</b>
      <SplitBar parts={debt.ages.map((a, i) => ({ key: a.key, label: `${tk(`mg_${a.key}`)}${a.count ? ` (${a.count})` : ""}`, value: a.amount, text: `${fmt(a.amount)} · ${Math.round(a.pct)}%`, color: `var(--chart-age${i + 1})` }))} />
      {t.length > 1 && (
        <div style={part}>
          <b style={{ fontSize: 14 }}>{tk("mgTrend")}</b>
          <p style={{ fontSize: 13, fontWeight: 700, margin: "2px 0 6px", color: diff > 0.005 ? "var(--red)" : "var(--text2)" }}>{Math.abs(diff) <= 0.005 ? tk("mgSame") : put(diff > 0 ? "mgUp" : "mgDown", { v: fmt(Math.abs(diff)) })}</p>
          <LineChart label={tk("mgTrend")} color="var(--chart-owed)" points={t.map((m, i) => ({ key: m.month, label: i === t.length - 1 ? tk("edToday") : m.month, short: i === t.length - 1 ? tk("edToday") : m.month.slice(2), value: m.owed, text: fmt(m.owed), sub: m.pct === null ? "" : put("mgOfMonth", { p: Math.round(m.pct) }) }))} />
          <table className="tbl" style={{ width: "100%", marginTop: 6 }}>
            <thead><tr><th>{tk("omMonth")}</th><th style={{ textAlign: "right" }}>{tk("omOwed")}</th><th style={{ textAlign: "right" }}>{tk("mgPctCol")}</th></tr></thead>
            <tbody>{[...t].reverse().map((m) => <tr key={m.month}><td>{m.month}</td><td style={{ textAlign: "right", fontFamily: "Rajdhani,sans-serif", fontWeight: 700 }}>{fmt(m.owed)}</td><td style={{ textAlign: "right" }}>{m.pct === null ? "–" : `${Math.round(m.pct)}%`}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      {full && debt.debtors.length > 0 && (
        <div style={part}>
          <b style={{ fontSize: 14 }}>{tk("mgWho")}</b>
          <BarRows color="var(--chart-owed)" rows={(all ? debt.debtors : debt.debtors.slice(0, 10)).map((p) => ({ key: p.key, label: p.name || p.list[0].inv.vehicle_reg || p.list[0].inv.id, value: p.amount, text: fmt(p.amount), open: who === p.key, onClick: () => setWho(who === p.key ? "" : p.key), detail: who === p.key ? bills(p.list) : null, sub: [put("mgOldest", { n: p.oldest }), p.list.length > 1 ? `⚠️ ${put("mgSeveral", { n: p.list.length })}` : ""].filter(Boolean).join(" · ") }))} />
          {!all && debt.debtors.length > 10 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAll(true)}>{put("odSeeAll", { n: debt.debtors.length })}</button>}
        </div>
      )}
    </>
  );
}

// On the owner's start page: invoiced, received and owed this month, against the target
export function MonthGoal({ wsId, jobs, invoices, quotes, profile, full, today, fmt, loading, wsLocked, onSave, onOpenJob }) {
  const [log, setLog] = useState(undefined); // payments; undefined = loading, null = not available
  const [stageLog, setStageLog] = useState(null);
  const [open, setOpen] = useState(() => takeMonthPage() || ""); // goal | debt | set
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const month = today.slice(0, 7), ws = `workshop_id=eq.${encodeURIComponent(wsId)}`;

  useEffect(() => {
    const go = () => { const p = takeMonthPage(); if (p) setOpen(p); };
    window.addEventListener("ws-month", go);
    return () => window.removeEventListener("ws-month", go);
  }, []);
  const paid = invoices.reduce((s, i) => s + (+i.paid_amount || 0), 0); // read again only when a payment came in
  useEffect(() => {
    let live = true;
    api.fresh("ws_invoice_payment_log", `${ws}&select=id,invoice_id,paid_on,amount&order=id.asc`).then((r) => { if (live) setLog(Array.isArray(r) ? r : null); }).catch(() => { if (live) setLog(null); });
    return () => { live = false; };
  }, [ws, paid]);
  const moved = jobs.reduce((m, j) => (j.stage_since > m ? j.stage_since : m), ""), gone = jobs.filter((j) => j.is_cancelled).length;
  useEffect(() => {
    if (open !== "goal") return undefined; // only the reasons need it
    let live = true;
    const from = new Date(`${month}-01T00:00:00`).toISOString();
    api.fresh("ws_job_stage_log", `${ws}&or=(left_at.is.null,left_at.gte.${from},stage.eq.repair)&select=id,job_id,stage,entered_at,left_at,backfilled&order=id.asc`)
      .then((r) => { if (live) setStageLog(Array.isArray(r) ? r : false); }).catch(() => { if (live) setStageLog(false); });
    return () => { live = false; };
  }, [ws, month, moved, gone, open]);

  const money = useMemo(() => monthMoney({ today, invoices, quotes, jobs, log: log || null }), [today, invoices, quotes, jobs, log]);
  const debt = useMemo(() => debtFigures({ today, invoices, log: log || null }), [today, invoices, log]);
  const reasons = useMemo(() => (stageLog && open === "goal" ? behindReasons({ today, jobs, invoices, quotes, log: stageLog, profile, full }) : null), [stageLog, open, today, jobs, invoices, quotes, profile, full]);

  const canSet = !wsLocked && !!profile && "month_goal" in profile; // the column comes with the SQL
  const target = targetOf(profile?.month_goal, month), g = goalSettings(profile?.month_goal), last = lastTarget(profile?.month_goal, month);
  const max = Math.max(target, money.invoiced, money.received) || 1, wait = log === undefined || (loading && !jobs.length);
  const behind = target > 0 && +today.slice(8) >= g.check_day && money.invoiced < (target * g.percent) / 100;
  const share = (v, of) => (of > 0 ? ` · ${pct(v, of)}%` : ""), show = (v, of) => (wait ? "…" : `${fmt(v)}${share(v, of)}`);
  const edit = () => { setDraft(profile.month_goal || {}); setOpen("set"); };
  const save = async (goal) => { setBusy(true); const ok = await onSave(goal); setBusy(false); if (ok) { setOpen(""); setDraft(null); } };
  const leave = (job) => { setOpen(""); onOpenJob(job); };

  return (
    <section style={box} aria-label={tk("mgTitle")}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginBottom: 12 }}>
        <span style={{ marginRight: "auto" }}><b style={{ fontSize: 14, display: "block" }}>{tk("mgTitle")}</b>
          <span style={small}>{target ? put("mgOfTarget", { v: fmt(target) }) : tk("mgNoTarget")} · {put("mgDaysLeft", { n: money.daysLeft })}</span></span>
        {canSet && !target && last > 0 && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => save({ ...profile.month_goal, months: { ...profile.month_goal.months, [month]: last } })}>{put("mgUseLast", { v: fmt(last) })}</button>}
        {canSet && <button type="button" className="btn btn-ghost btn-sm" onClick={edit}>{tk(target ? "mgChange" : "mgSet")}</button>}
      </div>
      <div style={{ display: "grid", gap: 14 }}>
        <Meter label={tk("omInvoiced")} text={show(money.invoiced, target)} value={money.invoiced} max={max} color="var(--chart-invoiced)" mark={(target * g.percent) / 100} note={target > 0 ? put("mgMark", { p: g.percent, d: g.check_day }) : ""} />
        <Meter label={tk("omReceived")} text={show(money.received, target)} value={money.received} max={max} color="var(--chart-received)" note={!wait && money.older > 0 ? put("mgOlder", { v: fmt(money.older) }) : ""} />
        <Meter label={tk("mgUnpaid")} text={show(money.unpaid, money.invoiced)} value={money.unpaid} max={max} color="var(--chart-owed)" note={money.invoiced > 0 && !wait ? put("mgCollected", { p: pct(money.collected, money.invoiced), v: fmt(money.collected) }) : ""} />
      </div>
      {behind && !wait && <p style={{ fontSize: 13, fontWeight: 700, color: "var(--red)", marginTop: 12 }}>⚠️ {tk("mgBehind")}</p>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 14 }}>
        <button type="button" className="btn btn-ghost" onClick={() => setOpen("debt")}>{wait ? tk("mgDebt") : `${tk("mgDebt")}: ${fmt(money.owed)}`} ›</button>
        <button type="button" className={behind ? "btn btn-primary" : "btn btn-ghost"} onClick={() => setOpen("goal")}>{tk("mgWhy")} ›</button>
      </div>

      {open === "set" && draft && (
        <Overlay onClose={() => setOpen("")} maxWidth={520}>
          <MHead title={tk("mgSetTitle")} onClose={() => setOpen("")} />
          <form onSubmit={(e) => { e.preventDefault(); save(draft); }}>
            <MonthGoalFields value={draft} onChange={setDraft} month={month} autoFocus />
            <div style={{ display: "flex", gap: 8, marginTop: 14 }}><button className="btn btn-primary" disabled={busy}>{tk(busy ? "cdSaving" : "mgSave")}</button><button type="button" className="btn btn-ghost" onClick={() => setOpen("")}>{tk("cdCancel")}</button></div>
          </form>
        </Overlay>
      )}
      {open === "debt" && (
        <Overlay onClose={() => setOpen("")} maxWidth={640}>
          <MHead title={tk("mgDebt")} sub={tk("mgDebtHint")} onClose={() => setOpen("")} />
          {wait ? <p>{tk("edLoading")}</p> : <Debt debt={debt} money={money} full={full} fmt={fmt} jobs={jobs} onOpenJob={leave} />}
        </Overlay>
      )}
      {open === "goal" && (
        <Overlay onClose={() => setOpen("")} maxWidth={680}>
          <MHead title={tk("mgWhy")} sub={target ? put("mgWhySub", { p: pct(money.invoiced, target), d: money.daysLeft }) : put("mgDaysLeft", { n: money.daysLeft })} onClose={() => setOpen("")} />
          {stageLog === false ? <p style={{ color: "var(--red)", fontSize: 13 }}>{tk("cdLoadFail")}</p> : wait || !reasons ? <p>{tk("edLoading")}</p>
            : <><Reasons reasons={reasons} full={full} fmt={fmt} onOpenJob={leave} /><AskAi data={{ money, target, debt, reasons, full, fmt }} /></>}
        </Overlay>
      )}
    </section>
  );
}
