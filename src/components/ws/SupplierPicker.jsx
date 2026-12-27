import { useState } from "react";
import { tk } from "../../lib/i18n.js";

// Tick several suppliers for one inquiry, then send to them one after the other.
// queue = ticked supplier ids in order, current = the one the message below is for, sentTo = Set of ids already sent.
export function SupplierPicker({ pool, all, queue, current, sentTo, asked, onToggle, onCurrent }) {
  const [find, setFind] = useState("");
  const q = find.trim().toLowerCase();
  const list = q ? all.filter((s) => `${s.name || ""} ${s.phone || ""}`.toLowerCase().includes(q)) : pool;
  const picked = queue.map((id) => all.find((s) => String(s.id) === id)).filter(Boolean);
  const done = picked.filter((s) => sentTo.has(String(s.id))).length;
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ fontSize: 12, color: "var(--text2)", marginBottom: 6 }}>{tk("ssPickMany")}</div>
      {all.length > 8 && <input className="inp" value={find} onChange={(e) => setFind(e.target.value)} placeholder={tk("ssFind")} aria-label={tk("ssFind")} style={{ marginBottom: 6 }} />}
      <div style={{ maxHeight: 220, overflowY: "auto", border: "1px solid var(--border)", borderRadius: 10 }}>
        {list.map((s) => {
          const id = String(s.id), on = queue.includes(id);
          return (
            <label key={id} style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 42, padding: "4px 12px", borderBottom: "1px solid var(--border)", cursor: "pointer", background: on ? "var(--surface2)" : "transparent" }}>
              <input type="checkbox" checked={on} onChange={() => onToggle(id)} style={{ width: 18, height: 18, accentColor: "var(--accent)", flexShrink: 0 }} />
              <span style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 600, overflowWrap: "anywhere" }}>{s.name}</span>
              <span style={{ fontSize: 11, color: "var(--text3)", textAlign: "right" }}>{sentTo.has(id) ? "" : asked.has(id) ? tk("ssAskedBefore") : s.phone || (s.group_link ? "👥" : "")}</span>
              {sentTo.has(id) && <span style={{ color: "var(--green)", fontWeight: 700 }}>✓</span>}
            </label>
          );
        })}
        {!list.length && <div style={{ padding: 12, fontSize: 13, color: "var(--text3)" }}>{tk("ssNone")}</div>}
      </div>
      {picked.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>{tk("ssQueue").replace("{done}", done).replace("{all}", picked.length)}</div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {picked.map((s) => {
              const id = String(s.id), on = id === current, sent = sentTo.has(id);
              return <button key={id} type="button" className="btn btn-ghost btn-sm" aria-pressed={on} onClick={() => onCurrent(id)}
                style={{ minHeight: 36, borderColor: on ? "var(--accent)" : undefined, color: sent ? "var(--green)" : on ? "var(--accent)" : undefined, fontWeight: on ? 700 : 500 }}>{sent ? "✓ " : ""}{s.name}</button>;
            })}
          </div>
        </div>
      )}
      {picked.length > 0 && new Set([...queue, ...asked]).size < 3 && <div style={{ fontSize: 12, color: "var(--text3)", marginTop: 8 }}>{tk("ssFewer")}</div>}
    </div>
  );
}
