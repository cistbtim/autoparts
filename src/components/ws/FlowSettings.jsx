import { FL } from "../shared.jsx";
import { tk } from "../../lib/i18n.js";
import { STAGE_LIMITS } from "../../lib/jobQueue.js";
import { STAGES, stageLabelKey } from "../../lib/jobStages.js";

// Owner settings of the full workflow: payment lock, deposit and how many days each stage may take. f = the profile being edited.
export function FlowSettings({ f, set }) {
  const limits = f.stage_limits || {};
  const setLimit = (key, v) => { const n = { ...limits }; if (+v > 0) n[key] = +v; else delete n[key]; set("stage_limits", n); };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14, padding: 12, borderRadius: 8, border: "1px solid var(--border)" }}>
      <label style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer" }}>
        <input type="checkbox" checked={!!f.pay_lock} onChange={(e) => set("pay_lock", e.target.checked)} style={{ width: 20, height: 20, flexShrink: 0 }} />
        <span><b style={{ fontSize: 14 }}>{tk("fsLock")}</b><span style={{ display: "block", fontSize: 12, color: "var(--text2)", marginTop: 2 }}>{tk("fsLockHint")}</span></span>
      </label>
      <div>
        <FL label={tk("fsPct")} />
        <input className="inp" type="number" min="0" max="100" inputMode="numeric" aria-label={tk("fsPct")} value={f.deposit_pct ?? ""} style={{ width: 100 }}
          onChange={(e) => set("deposit_pct", e.target.value === "" ? null : Math.min(100, Math.max(0, +e.target.value)))} onBlur={() => { if (f.deposit_pct == null) set("deposit_pct", 50); }} />
      </div>
      <div>
        <FL label={tk("fsLimits")} />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(110px,1fr))", gap: 10 }}>
          {STAGES.map((s) => (
            <label key={s.key} style={{ fontSize: 12, color: "var(--text2)" }}>{tk(stageLabelKey(s.key, true))}
              <input className="inp" type="number" min="1" inputMode="numeric" value={limits[s.key] ?? ""} placeholder={String(STAGE_LIMITS[s.key])} onChange={(e) => setLimit(s.key, e.target.value)} style={{ marginTop: 4 }} />
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}
