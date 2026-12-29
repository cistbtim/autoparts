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

// One whole split into parts, with the list that names every part. parts: [{ key, label, value, text, color }]
export function SplitBar({ parts }) {
  const shown = parts.filter((p) => p.value > 0);
  return (
    <div>
      <div style={{ display: "flex", gap: 2, height: 12, marginBottom: 6 }} aria-hidden="true">
        {shown.map((p) => <span key={p.key} title={`${p.label}: ${p.text}`} style={{ flex: `${p.value} 1 0`, minWidth: 3, background: p.color, borderRadius: 3 }} />)}
      </div>
      {parts.map((p) => (
        <div key={p.key} style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 0", fontSize: 13 }}>
          <span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: 3, background: p.color, flexShrink: 0 }} />
          <span style={{ flex: 1, minWidth: 0 }}>{p.label}</span><span style={{ ...num, fontSize: 15, textAlign: "right" }}>{p.text}</span>
        </div>
      ))}
    </div>
  );
}

// Ranked or compared rows. rows: [{ key, label, value, text, sub, onClick, open, detail }]; detail shows under an open row
export function BarRows({ rows, color }) {
  const max = Math.max(...rows.map((r) => r.value), 0);
  return rows.map((r) => {
    const Tag = r.onClick ? "button" : "div";
    return (
      <Fragment key={r.key}><Tag {...(r.onClick ? { type: "button", onClick: r.onClick, "aria-expanded": r.open } : {})}
        style={{ display: "block", width: "100%", minHeight: 44, padding: "6px 0", border: "none", background: "none", fontFamily: "inherit", textAlign: "left", color: "var(--text)", cursor: r.onClick ? "pointer" : undefined }}>
        <span style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, fontSize: 13 }}>
          <span style={{ minWidth: 0, overflowWrap: "anywhere", fontWeight: 600 }}>{r.label}</span>
          <span style={{ ...num, fontSize: 16, whiteSpace: "nowrap" }}>{r.text}{r.onClick ? (r.open ? " ▾" : " ›") : ""}</span>
        </span>
        <span style={{ ...track, display: "block", height: 8, margin: "3px 0" }} aria-hidden="true">{fill(pc(r.value, max), color)}</span>
        {r.sub && <span style={{ display: "block", fontSize: 12, color: "var(--text2)" }}>{r.sub}</span>}
      </Tag>{r.open && r.detail}</Fragment>
    );
  });
}

// Clean axis steps: 0, 20K, 40K …
const compact = (v) => (v >= 1e6 ? `${+(v / 1e6).toFixed(1)}M` : v >= 1e4 ? `${+(v / 1e3).toFixed(1)}K` : v.toLocaleString());
function steps(max) {
  if (!(max > 0)) return [0, 1];
  const raw = max / 3, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= raw);
  return Array.from({ length: Math.ceil(max / step - 1e-9) + 1 }, (_, i) => i * step);
}

// One line over time. points: [{ key, label, value, text, sub }]; point at it, tap it or use the arrow keys to read a value
export function LineChart({ points, color, label }) {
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
  const H = 170, L = 44, R = 18, T = 26, B = 24, ticks = steps(Math.max(...points.map((p) => p.value))), top = ticks[ticks.length - 1];
  const x = (i) => (points.length > 1 ? L + 12 + (i * (w - L - R - 12)) / (points.length - 1) : (L + w - R) / 2), y = (v) => T + (1 - v / top) * (H - T - B);
  const last = points.length - 1, i = at ?? last, p = points[i];
  const near = (e) => { const px = e.clientX - ref.current.getBoundingClientRect().left; setAt(points.reduce((b, _, k) => (Math.abs(x(k) - px) < Math.abs(x(b) - px) ? k : b), 0)); };
  const key = (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); setAt(Math.min(last, Math.max(0, i + d))); } };
  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: 8, minHeight: 28, fontSize: 12, color: "var(--text2)" }}>
        <b style={{ ...num, fontSize: 18, color: "var(--text)" }}>{p.text}</b><span>{p.label}{p.sub ? ` · ${p.sub}` : ""}</span>
      </div>
      <div ref={ref} role="img" aria-label={`${label}: ${points.map((q) => `${q.label} ${q.text}`).join(", ")}`} tabIndex={0} onKeyDown={key} onPointerMove={near} onPointerDown={near} onPointerLeave={(e) => { if (e.pointerType === "mouse") setAt(null); }} onBlur={() => setAt(null)} style={{ touchAction: "pan-y" }}>
        {w > 0 && (
          <svg width={w} height={H} style={{ display: "block" }} aria-hidden="true">
            {ticks.map((t) => <g key={t}><line x1={L} x2={w - R + 8} y1={y(t)} y2={y(t)} stroke="var(--border2)" /><text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--text2)" style={{ fontVariantNumeric: "tabular-nums" }}>{compact(t)}</text></g>)}
            <line x1={x(i)} x2={x(i)} y1={T - 8} y2={H - B} stroke="var(--text2)" opacity={at === null ? 0 : 0.6} />
            <polyline points={points.map((q, k) => `${x(k)},${y(q.value)}`).join(" ")} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            {points.map((q, k) => <circle key={q.key} cx={x(k)} cy={y(q.value)} r={k === i ? 6 : 4} fill={color} stroke="var(--surface)" strokeWidth="2" />)}
            {points.map((q, k) => <text key={q.key} x={x(k)} y={H - 6} textAnchor="middle" fontSize="11" fill="var(--text2)" fontWeight={k === i ? 700 : 400}>{q.short || q.label}</text>)}
          </svg>
        )}
      </div>
    </div>
  );
}
