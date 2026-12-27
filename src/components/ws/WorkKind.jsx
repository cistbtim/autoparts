import { FL } from "../shared.jsx";
import { tk } from "../../lib/i18n.js";

export function WorkKind({ value, onChange, refit = false }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <FL label={tk("tmKind")} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {[["check", "🔎"], ["repair", "🔧"], ...(refit ? [["refit", "🔩"]] : [])].map(([k, icon]) => (
          <button key={k} type="button" className="btn btn-ghost btn-sm" aria-pressed={value === k} onClick={() => onChange(k)}
            style={{ flex: 1, ...(value === k ? { borderColor: "var(--accent)", color: "var(--accent)", fontWeight: 700 } : {}) }}>{icon} {tk(`tmKind_${k}`)}</button>
        ))}
      </div>
    </div>
  );
}
