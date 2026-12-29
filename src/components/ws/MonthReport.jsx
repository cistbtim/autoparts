import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../lib/api.js";
import { tk } from "../../lib/i18n.js";
import { fmtStay, stageLabelKey, STAGES } from "../../lib/jobStages.js";
import { MIN_DONE, addMonths, baseMonths, baseOf, compareMonths, monthFigures, monthSpan } from "../../lib/monthCompare.js";
import { LOG_BACK, dayStart } from "../../lib/reports.js";
import { CSS } from "../../styles.js";
import { BarRows, ColumnChart, LineChart, PairRows } from "./Charts.jsx";

const DAY = 864e5;
const num = { fontFamily: "Rajdhani,sans-serif", fontWeight: 700, fontVariantNumeric: "tabular-nums" };
const small = { fontSize: 12, color: "var(--text2)" };
const part = { borderTop: "1px solid var(--border)", marginTop: 14, paddingTop: 12 };
const put = (key, values) => Object.entries(values).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, () => v), tk(key));

// The same figures on paper or as a PDF: a copy of what is on screen, in light colours
function printReport(el, title) {
  const w = window.open("", "_blank", "width=900,height=1000");
  if (!w) { window.alert(tk("cpPopup")); return; }
  const copy = el.cloneNode(true);
  copy.querySelectorAll(".no-print").forEach((x) => x.remove());
  w.document.write(`<!DOCTYPE html><html data-theme="light"><head><meta charset="utf-8"><style>${CSS}
    html,body{background:#fff!important;height:auto!important;overflow:visible!important}body{padding:20px;max-width:900px;margin:0 auto;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    svg{max-width:100%;height:auto}.keep{break-inside:avoid}</style></head><body><h1 style="font-size:20px;margin-bottom:14px"></h1></body></html>`);
  w.document.close();
  w.document.title = title;
  w.document.querySelector("h1").textContent = title;
  w.document.body.appendChild(w.document.importNode(copy, true));
  setTimeout(() => w.print(), 600);
}

// One month against the base month: how long cars take, what is still owed, and the money. Shown inside the daily and weekly report.
export function MonthReport({ wsId, month, jobs, jobItems, invoices, money, received, full, today, fmt, profile, canSave, onSaveBase }) {
  const [log, setLog] = useState(null); // { rows, start }
  const [older, setOlder] = useState(null); // { base, rows } when the base month lies further back
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [how, setHow] = useState(false);
  const ref = useRef(null);
  const ws = `workshop_id=eq.${encodeURIComponent(wsId)}`, from = addMonths(month, -5), thisMonth = today.slice(0, 7);
  const moved = jobs.reduce((m, j) => (j.stage_since > m ? j.stage_since : m), "");

  useEffect(() => {
    let live = true;
    const back = new Date(dayStart(`${from}-01`).getTime() - LOG_BACK).toISOString();
    Promise.all([
      // Rows that are still open include every car that is done, so finished cars of older months can be counted too
      api.fresh("ws_job_stage_log", `${ws}&or=(left_at.is.null,left_at.gte.${back})&select=id,job_id,stage,entered_at,left_at,backfilled&order=id.asc`),
      api.getFirst("ws_job_stage_log", `${ws}&select=entered_at&order=id.asc`, 1),
    ]).then(([rows, one]) => {
      if (!live) return;
      const ok = Array.isArray(rows) && Array.isArray(one);
      setFailed(!ok);
      if (ok) setLog({ rows, start: one[0] ? new Date(one[0].entered_at).getTime() : Infinity });
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [ws, from, moved]);

  const bases = useMemo(() => (log ? baseMonths({ ...log, jobs }, thisMonth) : []), [log, jobs, thisMonth]);
  const baseKey = baseOf(profile?.compare_month, bases), far = !!baseKey && baseKey < from;
  useEffect(() => {
    if (!far) return undefined;
    let live = true;
    const [a, b] = monthSpan(baseKey).map((d) => dayStart(d).getTime());
    api.fresh("ws_job_stage_log", `${ws}&left_at=gte.${new Date(a - LOG_BACK).toISOString()}&entered_at=lt.${new Date(b).toISOString()}&select=id,job_id,stage,entered_at,left_at,backfilled&order=id.asc`)
      .then((rows) => { if (!live) return; if (Array.isArray(rows)) setOlder({ base: baseKey, rows }); else setFailed(true); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [ws, far, baseKey]);

  const data = useMemo(() => {
    if (!log || !money || !received || (far && older?.base !== baseKey)) return null;
    const rows = far ? [...new Map([...log.rows, ...older.rows].map((r) => [r.id, r])).values()] : log.rows;
    const ctx = { log: { rows, start: log.start }, today, invoices, payments: money.payments, received, jobs, jobItems, pays: money.pays };
    const of = (m) => monthFigures(m, ctx), row = Array.from({ length: 6 }, (_, i) => of(addMonths(from, i)));
    const cur = row[5], base = baseKey ? row.find((r) => r.month === baseKey) || of(baseKey) : null;
    return { cur, base, row, trend: base && far ? [base, ...row] : row, cmp: compareMonths(base, cur), three: base && month === addMonths(baseKey, 2) && cur.over ? [base, of(addMonths(baseKey, 1)), cur] : null };
  }, [log, older, far, money, received, baseKey, today, invoices, jobs, jobItems, from, month]);

  if (failed) return <p style={{ fontSize: 13, color: "var(--red)" }}>{tk("cdLoadFail")}</p>;
  if (!data) return <p style={{ fontSize: 13, color: "var(--text3)", padding: "8px 0" }}>{tk("edLoading")}</p>;
  const { cur, base, trend, cmp, three } = data;
  const against = base && cur.over && cur.month > base.month ? base : null, few = cmp.why === "few";
  const stay = (v) => (v === null ? "–" : fmtStay(v)), less = (v) => (Math.abs(v) < 36e5 ? tk("cpSame") : put(v > 0 ? "cpFaster" : "cpSlower", { t: fmtStay(Math.abs(v)) }));
  const change = (d, show) => (Math.abs(d) < 0.005 ? tk("cpSame") : `${d > 0 ? "+" : "–"}${show(Math.abs(d))}`);
  const share = (f) => (f.invoiced > 0 ? Math.round((f.profit / f.invoiced) * 100) : 0);

  // [label, value, how it is shown, difference, colour]
  const plus = (v, b, show) => (v === null || b === null ? "" : change(v - b, show));
  const tiles = [
    ["drDone", "done", (v) => v, (v, b) => plus(v, b, (d) => d)],
    ["drTook", "avg", stay, (v, b) => (v === null || b === null || few ? "" : less(b - v))],
    ["cpMiddle", "median", stay, (v, b) => (v === null || b === null || few ? "" : less(b - v))],
    ["cpOwed", "owed", fmt, (v, b) => plus(v, b, fmt)],
    ["omReceived", "received", fmt, (v, b) => plus(v, b, fmt)],
    ["omInvoiced", "invoiced", fmt, (v, b) => plus(v, b, fmt)],
    ["drProfit", "profit", fmt, (v, b) => plus(v, b, fmt)],
  ];
  const label = (k) => tk(k === "cpOwed" && !cur.over ? "omOwed" : k);
  const none = <span style={{ display: "block", fontSize: 12, color: "var(--text3)", padding: "6px 0" }}>{tk("drNoRecord")}</span>;

  // Stages that have an average in both months become a pair; the others only say that there is too little
  const stageOfBase = new Map((against?.stages || []).map((s) => [s.key, s])), stageOfCur = new Map(cur.stages.map((s) => [s.key, s]));
  const pairs = against ? STAGES.filter((s) => stageOfCur.has(s.key) || stageOfBase.has(s.key)).map((s) => ({ key: s.key, a: stageOfBase.get(s.key)?.avg ?? null, b: stageOfCur.get(s.key)?.avg ?? null })) : [];
  const both = pairs.filter((p) => p.a !== null && p.b !== null), single = pairs.filter((p) => p.a === null || p.b === null);
  const finish = trend.map((m) => ({ key: m.month, label: `${m.month}${m.month === baseKey ? ` (${tk("cpBase")})` : ""}`, short: m.month.slice(2), values: [m.done >= MIN_DONE ? m.avg / DAY : null] }));
  const owed = trend.filter((m) => m.owed !== null).map((m) => ({ key: m.month, label: m.over ? m.month : tk("edToday"), short: m.month.slice(2), value: m.owed, text: fmt(m.owed) }));
  const save = async (v) => { setBusy(true); try { await onSaveBase(v || null); } finally { setBusy(false); } };

  return (
    <div>
      <div className="no-print" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginBottom: 10 }}>
        {bases.length > 0 && <label style={{ ...small, display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8 }}>{tk("cpBase")}
          <select className="inp" style={{ width: "auto", minHeight: 40 }} disabled={!canSave || busy} value={bases.some((b) => b.month === profile?.compare_month) ? profile.compare_month : ""} onChange={(e) => save(e.target.value)}>
            <option value="">{tk("cpAuto")}{!profile?.compare_month && baseKey ? ` (${baseKey})` : ""}</option>
            {bases.map((b) => <option key={b.month} value={b.month}>{put("cpOption", { m: b.month, n: b.done })}</option>)}
          </select></label>}
        <button type="button" className="btn btn-ghost btn-sm" style={{ marginLeft: "auto" }} onClick={() => printReport(ref.current, `${profile?.name || ""} ${tk("cpTitle")} ${month}`.trim())}>🖨 {tk("cpPrint")}</button>
      </div>
      <div ref={ref}>
        {cmp.why && <p style={{ fontSize: 13, color: "var(--text2)", marginBottom: 10 }}>{put(`cp_${cmp.why}`, { n: MIN_DONE, b: base?.month || "", bn: base?.done ?? 0, cn: cur.done ?? 0 })}</p>}

        {!cmp.why && (
          <div className="keep" style={{ background: "var(--surface2)", borderRadius: 10, padding: "12px 14px", marginBottom: 12 }}>
            <span style={small}>{put("cpAgainst", { b: base.month })}</span>
            <b style={{ ...num, display: "block", fontSize: 26, lineHeight: 1.25, color: cmp.saved > 0 ? "var(--green)" : cmp.saved < 0 ? "var(--red)" : "var(--text)" }}>
              {cmp.saved > 0 ? "▲ " : cmp.saved < 0 ? "▼ " : ""}{cmp.saved === 0 ? tk("cpSameCar") : put(cmp.saved > 0 ? "cpFasterCar" : "cpSlowerCar", { t: fmtStay(Math.abs(cmp.saved)) })}</b>
            <span style={small}>{put("cpFromTo", { a: stay(base.avg), b: stay(cur.avg) })} · {put("cpMiddleLine", { a: stay(base.median), b: stay(cur.median) })}</span>
            {cmp.more > 0 && <div style={{ marginTop: 10 }}>
              <b style={{ fontSize: 14 }}>{put("cpMore", { n: cmp.more })}</b>{" "}
              <button type="button" className="btn btn-ghost btn-xs no-print" aria-expanded={how} onClick={() => setHow(!how)}>{tk("cpHow")}</button>
              {how && <p style={{ ...small, marginTop: 6 }}>{put("cpHowText", { done: base.done, a: stay(base.avg), b: stay(cur.avg), n: cmp.more })}</p>}
            </div>}
          </div>
        )}
        {against && cmp.owed != null && <p style={{ fontSize: 14, fontWeight: 700, marginBottom: 12, color: cmp.owed < -0.005 ? "var(--red)" : "var(--text)" }}>
          {Math.abs(cmp.owed) < 0.005 ? tk("cpOwedSame") : put(cmp.owed > 0 ? "cpOwedLess" : "cpOwedMore", { v: fmt(Math.abs(cmp.owed)), b: base.month })}</p>}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(min(100%,150px),1fr))", gap: 8 }}>
          {tiles.map(([k, f, show, diff]) => (
            <div key={k} className="keep" style={{ border: "1px solid var(--border)", borderRadius: 10, padding: "8px 10px", minWidth: 0 }}>
              <span style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--text2)" }}>{label(k)}</span>
              {cur[f] === null && cur.done !== 0 ? none : <span style={{ ...num, display: "block", fontSize: 22, lineHeight: 1.3, overflowWrap: "anywhere", color: f === "profit" && cur.profit < 0 ? "var(--red)" : undefined }}>{cur[f] === null ? "–" : show(cur[f])}{f === "profit" && cur.invoiced > 0 ? ` (${share(cur)}%)` : ""}</span>}
              {against && <><span style={{ display: "block", ...small }}>{put("cpWas", { v: against[f] === null ? "–" : String(show(against[f])).replaceAll(" ", "\u00a0") })}</span>
                <b style={{ display: "block", fontSize: 12 }}>{diff(cur[f], against[f])}</b></>}
            </div>
          ))}
        </div>
        {cur.noCost > 0 && <p style={{ fontSize: 12, color: "var(--red)", marginTop: 8 }}>⚠️ {put("drMissing", { n: cur.noCost })}</p>}

        <div className="keep" style={part}>
          <b style={{ fontSize: 13 }}>{tk("cpFinish")}</b>
          {finish.some((p) => p.values[0] !== null)
            ? <ColumnChart key={month} label={tk("cpFinish")} points={finish} fmt={(v) => (v === null ? "–" : fmtStay(v * DAY))} mark={base?.done >= MIN_DONE ? { value: base.avg / DAY, label: tk("cpBase") } : undefined}
                series={[{ label: tk("drTook"), color: "var(--accent)", rest: "var(--chart-rest)" }]} />
            : <p style={{ fontSize: 13, color: "var(--text3)", padding: "8px 0" }}>{put("cpFewFinish", { n: MIN_DONE })}</p>}
        </div>

        {(both.length > 0 || cur.stages.length > 0) && (
          <div style={part}>
            <b style={{ fontSize: 13 }}>{tk("otTitle")}</b>
            {both.length > 0 && <PairRows from={base.month} to={cur.month} rows={both.map((p) => ({ key: p.key, label: tk(stageLabelKey(p.key, full)), a: p.a, b: p.b, text: `${fmtStay(p.a)} → ${fmtStay(p.b)}`, sub: less(p.a - p.b) }))} />}
            {single.length > 0 && <p style={{ ...small, marginTop: 6 }}>{put("cpStagesFew", { list: single.map((p) => tk(stageLabelKey(p.key, full))).join(", ") })}</p>}
            {!against && <BarRows color="var(--chart-count)" rows={cur.stages.map((s) => ({ key: s.key, label: tk(stageLabelKey(s.key, full)), value: s.avg || 0, text: stay(s.avg), sub: s.avg === null ? put("drFew", { n: s.cars }) : put("otCars", { n: s.cars }) }))} />}
          </div>
        )}

        <div className="keep" style={part}>
          <b style={{ fontSize: 13 }}>{tk("mgTrend")}</b>
          {owed.length > 1 ? <LineChart key={month} label={tk("mgTrend")} color="var(--chart-owed)" points={owed} /> : <p style={{ fontSize: 13, color: "var(--text3)", padding: "8px 0" }}>{tk("rcFew")}</p>}
        </div>

        {three && (
          <div className="keep" style={part}>
            <b style={{ fontSize: 13 }}>{tk("cpThree")}</b>
            <div style={{ overflowX: "auto", marginTop: 6 }}>
              <table className="tbl" style={{ width: "100%" }}>
                <thead><tr><th></th>{three.map((m) => <th key={m.month} style={{ textAlign: "right" }}>{m.month}</th>)}</tr></thead>
                <tbody>{tiles.map(([k, f, show]) => <tr key={k}><td>{label(k)}</td>{three.map((m) => <td key={m.month} style={{ ...num, textAlign: "right", whiteSpace: "nowrap" }}>{m[f] === null ? "–" : show(m[f])}</td>)}</tr>)}</tbody>
              </table>
            </div>
          </div>
        )}
        <p style={{ ...small, marginTop: 12 }}>{tk("cpNote")}</p>
      </div>
    </div>
  );
}
