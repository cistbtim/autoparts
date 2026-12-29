import { Fragment, useLayoutEffect, useRef, useState } from "react";

// Charts for the workshop reports. Colours are the --chart-* variables in src/styles.js: invoiced, received and owed look the
// same in every report. Every chart has its figures next to it as text, so nothing depends on colour or on hovering.
const num = { fontFamily: "Rajdhani,sans-serif", fontWeight: 700 };
const track = { position: "relative", height: 12, borderRadius: 4, background: "var(--surface3)" };
const pc = (v, max) => `${max > 0 ? Math.min(100, Math.max(0, (v / max) * 100)) : 0}%`;
const fill = (width, color) => <span style={{ display: "block", height: "100%", width, minWidth: parseFloat(width) > 0 ? 3 : 0, background: color, borderRadius: "0 4px 4px 0" }} />;

// One amount against a limit; mark = where the reminder line sits, on the same scale
export function Meter({ label, text, note, value, max, color, mark }) {
  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", columnGap: 10 }}>
        <span style={{ fontSize: 13, fontWeight: 600 }}>{label}</span><span style={{ ...num, fontSize: 20, lineHeight: 1.3, overflowWrap: "anywhere" }}>{text}</span>
      </div>
      <div style={track} aria-hidden="true">
        {fill(pc(value, max), color)}
        {mark > 0 && <span style={{ position: "absolute", top: -4, bottom: -4, left: pc(mark, max), borderLeft: "2px dashed var(--text2)" }} />}
      </div>
      {note && <span style={{ display: "block", fontSize: 12, color: "var(--text2)", marginTop: 4 }}>{note}</span>}
    </div>
  );
}

// One whole split into parts, with the list that names every part. parts: [{ key, label, value, text, color }]; list={false} when the page names them itself
export function SplitBar({ parts, list = true }) {
  const shown = parts.filter((p) => p.value > 0);
  return (
    <div>
      <div style={{ display: "flex", gap: 2, height: 12, marginBottom: 6 }} aria-hidden="true">
        {shown.map((p) => <span key={p.key} title={`${p.label}: ${p.text}`} style={{ flex: `${p.value} 1 0`, minWidth: 3, background: p.color, borderRadius: 3 }} />)}
      </div>
      {list && parts.map((p) => (
        <div key={p.key} style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 0", fontSize: 13 }}>
          <span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: 3, background: p.color, flexShrink: 0 }} />
          <span style={{ flex: 1, minWidth: 0 }}>{p.label}</span><span style={{ ...num, fontSize: 15, textAlign: "right" }}>{p.text}</span>
        </div>
      ))}
    </div>
  );
}

// Ranked or compared rows. rows: [{ key, label, value, text, sub, onClick, open, detail, color, part }]; detail shows under an open row,
// part = { value, color } colours the last piece of the bar. When a value is below zero the bars start at a line in the middle:
// a gain goes to the right, a loss to the left.
export function BarRows({ rows, color }) {
  const max = Math.max(...rows.map((r) => r.value), 0), low = Math.min(...rows.map((r) => r.value), 0), zero = low < 0 ? (-low / (max - low)) * 100 : 0;
  return rows.map((r) => {
    const Tag = r.onClick ? "button" : "div";
    return (
      <Fragment key={r.key}><Tag {...(r.onClick ? { type: "button", onClick: r.onClick, "aria-expanded": r.open } : {})}
        style={{ display: "block", width: "100%", minHeight: 44, padding: "6px 0", breakInside: "avoid", border: "none", background: "none", fontFamily: "inherit", textAlign: "left", color: "var(--text)", cursor: r.onClick ? "pointer" : undefined }}>
        <span style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, fontSize: 13 }}>
          <span style={{ minWidth: 0, overflowWrap: "anywhere", fontWeight: 600 }}>{r.label}</span>
          <span style={{ ...num, fontSize: 16, whiteSpace: "nowrap" }}>{r.text}{r.onClick ? (r.open ? " ▾" : " ›") : ""}</span>
        </span>
        <span style={{ ...track, display: "block", height: 8, margin: "3px 0" }} aria-hidden="true">
          {low < 0 ? <>
            <span style={{ position: "absolute", top: 0, bottom: 0, minWidth: r.value ? 3 : 0, width: `${(Math.abs(r.value) / (max - low)) * 100}%`, ...(r.value < 0 ? { right: `${100 - zero}%`, borderRadius: "4px 0 0 4px" } : { left: `${zero}%`, borderRadius: "0 4px 4px 0" }), background: r.color || color }} />
            <span style={{ position: "absolute", top: -3, bottom: -3, left: `${zero}%`, borderLeft: "1px solid var(--text2)" }} />
          </> : r.part?.value > 0 ? <span style={{ display: "flex", gap: 2, height: "100%", width: pc(r.value, max) }}>
            {r.value > r.part.value && <span style={{ flex: `${r.value - r.part.value} 1 0`, background: r.color || color }} />}<span style={{ flex: `${r.part.value} 1 0`, background: r.part.color, borderRadius: "0 4px 4px 0" }} />
          </span> : fill(pc(r.value, max), r.color || color)}
        </span>
        {r.sub && <span style={{ display: "block", fontSize: 12, color: "var(--text2)" }}>{r.sub}</span>}
      </Tag>{r.open && r.detail}</Fragment>
    );
  });
}

// Two moments per row on one scale, grey = before, orange = now. rows: [{ key, label, a, b, text, sub }]
export function PairRows({ rows, from, to }) {
  const max = Math.max(...rows.flatMap((r) => [r.a, r.b])), at = (v) => `calc(7px + (100% - 14px) * ${max > 0 ? v / max : 0})`;
  const dot = (color) => ({ width: 14, height: 14, borderRadius: "50%", background: color, border: "2px solid var(--surface)", boxSizing: "border-box" });
  return (
    <div>
      <div style={{ display: "flex", gap: 14, fontSize: 12, color: "var(--text2)", padding: "4px 0" }}>
        {[[from, "var(--chart-rest)"], [to, "var(--accent)"]].map(([name, c]) => <span key={name} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><span aria-hidden="true" style={dot(c)} />{name}</span>)}
      </div>
      {rows.map((r) => (
        <div key={r.key} style={{ padding: "6px 0", breakInside: "avoid" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, fontSize: 13 }}><b style={{ minWidth: 0 }}>{r.label}</b><span style={{ ...num, fontSize: 15, whiteSpace: "nowrap" }}>{r.text}</span></div>
          <div aria-hidden="true" style={{ position: "relative", height: 14, margin: "3px 0" }}>
            <span style={{ position: "absolute", left: 0, right: 0, top: 6, height: 2, background: "var(--surface3)" }} />
            <span style={{ position: "absolute", top: 5, height: 4, background: "var(--text2)", left: at(Math.min(r.a, r.b)), right: `calc(100% - (${at(Math.max(r.a, r.b)).slice(5, -1)}))` }} />
            {[[r.a, "var(--chart-rest)"], [r.b, "var(--accent)"]].map(([v, c]) => <span key={c} style={{ ...dot(c), position: "absolute", top: 0, left: at(v), transform: "translateX(-50%)" }} />)}
          </div>
          <span style={{ fontSize: 12, color: "var(--text2)" }}>{r.sub}</span>
        </div>
      ))}
    </div>
  );
}

// Clean axis steps: 0, 20K, 40K …
const compact = (v) => (v >= 1e6 ? `${+(v / 1e6).toFixed(1)}M` : v >= 1e4 ? `${+(v / 1e3).toFixed(1)}K` : v.toLocaleString());
function steps(max) {
  if (!(max > 0)) return [0, 1];
  const raw = max / 3, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= raw);
  return Array.from({ length: Math.ceil(max / step - 1e-9) + 1 }, (_, i) => i * step);
}

// The frame of a chart over time: axis, labels, and reading a value by pointing, tapping or with the arrow keys.
// start = the point that is shown when nobody points at the chart (the last one unless given)
function Plot({ points, max, label, start, head, children }) {
  const ref = useRef(null);
  const [w, setW] = useState(0);
  const [at, setAt] = useState(null);
  useLayoutEffect(() => {
    const el = ref.current, read = () => setW(el.clientWidth);
    read();
    const o = new ResizeObserver(read);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  const H = 170, L = 44, R = 8, T = 18, B = 24, last = points.length - 1;
  const ticks = steps(max), top = ticks[ticks.length - 1], slot = (w - L - R) / points.length;
  const x = (i) => L + (i + 0.5) * slot, y = (v) => T + (1 - Math.max(0, v) / top) * (H - T - B);
  const i = Math.min(last, at ?? start ?? last);
  const every = Math.max(1, Math.ceil((Math.max(...points.map((p) => String(p.short || p.label).length)) * 6.5 + 6) / Math.max(1, slot))); // leave out names that would touch
  const near = (e) => setAt(Math.min(last, Math.max(0, Math.floor((e.clientX - ref.current.getBoundingClientRect().left - L) / slot))));
  const key = (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); setAt(Math.min(last, Math.max(0, i + d))); } };
  return (
    <div>
      {head(points[i])}
      <div ref={ref} role="img" aria-label={label} tabIndex={0} onKeyDown={key} onPointerMove={near} onPointerDown={near} onPointerLeave={(e) => { if (e.pointerType === "mouse") setAt(null); }} onBlur={() => setAt(null)} style={{ touchAction: "pan-y" }}>
        {w > 0 && (
          <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} style={{ display: "block" }} aria-hidden="true">
            {ticks.map((t) => <g key={t}><line x1={L} x2={w - R} y1={y(t)} y2={y(t)} stroke="var(--border2)" /><text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--text2)" style={{ fontVariantNumeric: "tabular-nums" }}>{compact(t)}</text></g>)}
            {children({ x, y, i, slot, base: H - B, top: T, pointing: at !== null })}
            {points.map((p, k) => (last - k) % every === 0 && <text key={p.key} x={x(k)} y={H - 6} textAnchor="middle" fontSize="11" fill={k === i ? "var(--text)" : "var(--text2)"} fontWeight={k === i ? 700 : 400}>{p.short || p.label}</text>)}
          </svg>
        )}
      </div>
    </div>
  );
}
const readout = { display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: 12, minHeight: 28, fontSize: 12, color: "var(--text2)" };

// One line over time. points: [{ key, label, short, value, text, sub }]
export function LineChart({ points, color, label }) {
  return (
    <Plot points={points} max={Math.max(...points.map((p) => p.value))} label={`${label}: ${points.map((q) => `${q.label} ${q.text}`).join(", ")}`}
      head={(p) => <div style={readout}><b style={{ ...num, fontSize: 18, color: "var(--text)" }}>{p.text}</b><span>{p.label}{p.sub ? ` · ${p.sub}` : ""}</span></div>}>
      {({ x, y, i, base, top, pointing }) => <>
        {pointing && <line x1={x(i)} x2={x(i)} y1={top - 8} y2={base} stroke="var(--text2)" opacity="0.6" />}
        <polyline points={points.map((q, k) => `${x(k)},${y(q.value)}`).join(" ")} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {points.map((q, k) => <circle key={q.key} cx={x(k)} cy={y(q.value)} r={k === i ? 6 : 4} fill={color} stroke="var(--surface)" strokeWidth="2" />)}
      </>}
    </Plot>
  );
}

// Upright bars over time, side by side when there are two series. points: [{ key, label, short, values }], series: [{ label, color, rest }];
// rest = the colour of every bar except the one from `start`, for "this day against the others". A value of null leaves a gap.
// mark = { value, label }: a dashed line to compare every bar with
export function ColumnChart({ points, series, label, start, fmt, mark }) {
  const home = start ?? points.length - 1, said = (p) => p.values.map((v, k) => `${series[k].label} ${fmt(v)}`).join(", ");
  return (
    <Plot points={points} start={start} max={Math.max(mark?.value || 0, ...points.flatMap((p) => p.values.map((v) => v || 0)))} label={`${label}: ${points.map((p) => `${p.label} ${said(p)}`).join("; ")}`}
      head={(p) => (
        <div style={readout}>
          <b style={{ fontSize: 13, color: "var(--text)" }}>{p.label}</b>
          {series.map((s, k) => <span key={s.label} style={{ display: "inline-flex", alignItems: "baseline", gap: 5 }}>
            <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, background: s.color }} />{s.label}<b style={{ ...num, fontSize: 17, color: "var(--text)" }}>{fmt(p.values[k])}</b></span>)}
        </div>
      )}>
      {({ x, y, i, slot, base, top, pointing }) => {
        const n = series.length, bw = Math.max(3, Math.min(24, (slot * 0.72 - 2 * (n - 1)) / n)), all = n * bw + 2 * (n - 1);
        return <>{points.map((p, k) => (
          <g key={p.key}>
            {pointing && k === i && <rect x={x(k) - slot / 2} y={top - 8} width={slot} height={base - top + 8} fill="var(--surface2)" />}
            {p.values.map((v, j) => {
              const h = base - y(v || 0), r = Math.min(4, bw / 2, h), l = x(k) - all / 2 + j * (bw + 2);
              return h > 0 && <path key={series[j].label} d={`M${l},${base}V${base - h + r}q0,${-r} ${r},${-r}h${bw - 2 * r}q${r},0 ${r},${r}V${base}z`} fill={series[j].rest && k !== home ? series[j].rest : series[j].color} />;
            })}
          </g>
        ))}
        {mark && <><line x1={x(0) - slot / 2} x2={x(points.length - 1) + slot / 2} y1={y(mark.value)} y2={y(mark.value)} stroke="var(--text)" strokeDasharray="4 4" />
          <text x={x(0) - slot / 2 + 2} y={y(mark.value) - 5} fontSize="11" fontWeight="700" fill="var(--text)" stroke="var(--surface)" strokeWidth="3" paintOrder="stroke">{mark.label}</text></>}</>;
      }}
    </Plot>
  );
}
