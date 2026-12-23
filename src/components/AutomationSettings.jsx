// Admin → Automation. Reads and writes only through the admin_* RPCs in docs/auto_ask_suppliers.sql.
// Those functions check the admin's username + password themselves; the tables are not reachable with the anon key.
import { useState, useEffect, useCallback } from "react";
import { SUPABASE_URL, SUPABASE_KEY } from "../lib/api.js";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// type: switch | number | days | select. Same limits are enforced again in the database.
const META = {
  auto_ask_enabled:      { label: "Ask suppliers automatically", type: "switch", help: "When a branch transfer request is created, ask every supplier of the parts for a price. Off = nothing is created automatically." },
  ask_mode:              { label: "Which suppliers", type: "select", options: [["all", "All suppliers linked to the part, at once"]], help: "Today only one mode exists." },
  skip_fresh_quote_days: { label: "Skip suppliers who quoted recently (days)", type: "number", min: 0, max: 365, help: "Do not ask a supplier again if they quoted this part within this many days. 0 = always ask." },
  reminder_after_hours:  { label: "Reminder after (working hours)", type: "number", min: 0, max: 24, help: "Working hours without a reply before a reminder is sent. 0 = no reminders." },
  send_days:             { label: "Days messages may be sent", type: "days", help: "Supplier links are only sent on these days." },
  send_start_hour:       { label: "Start sending at (hour)", type: "number", min: 0, max: 24, help: "First hour of the day links may be sent, South African time (0 to 24)." },
  send_end_hour:         { label: "Stop sending at (hour)", type: "number", min: 0, max: 24, help: "Must be later than the start hour." },
  max_messages_per_run:  { label: "Max messages per 20-minute run", type: "number", min: 1, max: 100, help: "Limits how many suppliers get a message in one run." },
  vat_pct:               { label: "VAT %", type: "number", min: 0, max: 100, step: 0.01, help: "Used when calculating selling prices." },
};
const ORDER = ["auto_ask_enabled", "ask_mode", "skip_fresh_quote_days", "reminder_after_hours", "send_days", "send_start_hour", "send_end_hour", "max_messages_per_run", "vat_pct"];

const NAME_KEYS = ["name", "importer", "importer_name", "supplier_name", "supplier", "code", "id"];
const pickName = (row) => String(row[NAME_KEYS.find((k) => row[k] !== undefined && row[k] !== null && row[k] !== "")] ?? "—");
const str = (v) => (v === null || v === undefined ? "" : String(v));
const isOn = (v) => v === true || v === "true" || v === "t" || v === 1;

function clientCheck(key, value) {
  const m = META[key];
  if (!m) return "Unknown setting.";
  if (m.type === "number") {
    if (!/^\d+(\.\d+)?$/.test(value)) return "Enter a number.";
    if (+value < m.min || +value > m.max) return `Must be from ${m.min} to ${m.max}.`;
  }
  if (m.type === "days" && !value) return "Pick at least one day.";
  return "";
}

export function AutomationSettingsPage({ user, showToast }) {
  const [state, setState] = useState("loading"); // loading | ok | denied | error
  const [data, setData] = useState({ settings: [], importers: [], markups: [] });
  const [vals, setVals] = useState({});
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState("");
  const [imp, setImp] = useState({});  // importer id -> { shipping_pct, active }
  const [mk, setMk] = useState({});    // rule id (or "new") -> { customer, category, markup_pct }

  const call = useCallback(async (fn, args) => {
    const resp = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_user: user?.username || "", p_pass: user?.password || "", ...args }),
    });
    if (!resp.ok) throw new Error(`${fn} failed (${resp.status})`);
    return resp.json();
  }, [user]);

  const load = useCallback(async () => {
    setState("loading");
    try {
      const res = await call("admin_get_automation", {});
      if (!res?.ok) { setState("denied"); return; }
      setData(res);
      setVals(Object.fromEntries(res.settings.map((s) => [s.key, s.value])));
      setImp(Object.fromEntries(res.importers.map((r) => [String(r.id), { shipping_pct: str(r.shipping_pct), active: isOn(r.active) }])));
      setMk(Object.fromEntries(res.markups.map((r) => [String(r.id), { customer: str(r.customer), category: str(r.category), markup_pct: str(r.markup_pct) }])));
      setErrs({});
      setState("ok");
    } catch { setState("error"); }
  }, [call]);

  useEffect(() => { load(); }, [load]);

  const saved = (key) => data.settings.find((s) => s.key === key);

  const saveSetting = async (key) => {
    const value = String(vals[key] ?? "").trim();
    const msg = clientCheck(key, value);
    if (msg) { setErrs((e) => ({ ...e, [key]: msg })); return; }
    setBusy(key);
    try {
      const res = await call("admin_save_automation", { p_values: { [key]: value } });
      if (!res?.ok) { setErrs((e) => ({ ...e, [key]: res?.error || "Not saved." })); return; }
      setErrs((e) => ({ ...e, [key]: "" }));
      showToast?.("✅ Saved");
      await load();
    } catch { setErrs((e) => ({ ...e, [key]: "Not saved. Check your connection." })); }
    finally { setBusy(""); }
  };

  const saveImporter = async (id) => {
    const row = imp[id];
    if (!/^\d+(\.\d+)?$/.test(row.shipping_pct) || +row.shipping_pct > 100) { setErrs((e) => ({ ...e, [`imp${id}`]: "Shipping % must be 0 to 100." })); return; }
    setBusy(`imp${id}`);
    try {
      const res = await call("admin_save_importer", { p_id: id, p_shipping_pct: +row.shipping_pct, p_active: !!row.active });
      if (!res?.ok) { setErrs((e) => ({ ...e, [`imp${id}`]: res?.error || "Not saved." })); return; }
      setErrs((e) => ({ ...e, [`imp${id}`]: "" }));
      showToast?.("✅ Saved");
      await load();
    } catch { setErrs((e) => ({ ...e, [`imp${id}`]: "Not saved. Check your connection." })); }
    finally { setBusy(""); }
  };

  const saveMarkup = async (id) => {
    const row = mk[id];
    if (!/^\d+(\.\d+)?$/.test(row.markup_pct) || +row.markup_pct > 1000) { setErrs((e) => ({ ...e, [`mk${id}`]: "Markup % must be 0 to 1000." })); return; }
    setBusy(`mk${id}`);
    try {
      const res = await call("admin_save_markup_rule", { p_id: id === "new" ? "" : id, p_customer: row.customer, p_category: row.category, p_markup_pct: +row.markup_pct });
      if (!res?.ok) { setErrs((e) => ({ ...e, [`mk${id}`]: res?.error || "Not saved." })); return; }
      showToast?.("✅ Saved");
      await load();
    } catch { setErrs((e) => ({ ...e, [`mk${id}`]: "Not saved. Check your connection." })); }
    finally { setBusy(""); }
  };

  const deleteMarkup = async (id) => {
    if (!window.confirm("Delete this markup rule?")) return;
    setBusy(`mk${id}`);
    try {
      const res = await call("admin_delete_markup_rule", { p_id: id });
      if (!res?.ok) { setErrs((e) => ({ ...e, [`mk${id}`]: res?.error || "Not deleted." })); return; }
      showToast?.("🗑️ Deleted");
      await load();
    } catch { setErrs((e) => ({ ...e, [`mk${id}`]: "Not deleted. Check your connection." })); }
    finally { setBusy(""); }
  };

  if (state === "loading") return <div className="card" style={{ padding: 24 }}>Loading automation settings…</div>;
  if (state === "denied") return <div className="card" style={{ padding: 24 }}>Admin only. If you are an admin, log out and back in, then try again.</div>;
  if (state === "error") return (
    <div className="card" style={{ padding: 24 }}>
      Could not load the settings. Has docs/auto_ask_suppliers.sql been run in Supabase?
      <div style={{ marginTop: 12 }}><button className="btn btn-primary" onClick={load}>Try again</button></div>
    </div>
  );

  const control = (key) => {
    const m = META[key];
    const v = vals[key] ?? "";
    const set = (nv) => { setVals((o) => ({ ...o, [key]: nv })); setErrs((e) => ({ ...e, [key]: "" })); };
    if (m.type === "switch") {
      return (
        <button type="button" role="switch" aria-checked={v === "true"} onClick={() => set(v === "true" ? "false" : "true")}
          className={v === "true" ? "btn btn-primary" : "btn btn-ghost"} style={{ minWidth: 80 }}>
          {v === "true" ? "On" : "Off"}
        </button>
      );
    }
    if (m.type === "select") {
      return <select className="inp" value={v} onChange={(e) => set(e.target.value)}>{m.options.map(([ov, ol]) => <option key={ov} value={ov}>{ol}</option>)}</select>;
    }
    if (m.type === "days") {
      const on = new Set(v.split(",").filter(Boolean));
      return (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {DAYS.map((d) => (
            <label key={d} style={{ display: "flex", gap: 4, alignItems: "center", fontSize: 13 }}>
              <input type="checkbox" checked={on.has(d)} onChange={(e) => { const n = new Set(on); e.target.checked ? n.add(d) : n.delete(d); set(DAYS.filter((x) => n.has(x)).join(",")); }} />{d}
            </label>
          ))}
        </div>
      );
    }
    return <input className="inp" type="number" min={m.min} max={m.max} step={m.step || 1} value={v} onChange={(e) => set(e.target.value)} style={{ width: 120 }} />;
  };

  return (
    <div className="fu" style={{ maxWidth: 900 }}>
      <h2 style={{ marginBottom: 4 }}>🤖 Automation settings</h2>
      <p style={{ color: "var(--text3)", fontSize: 13, marginBottom: 16 }}>Rules for automatic Ask Suppliers and for the supplier messages. Changes apply the next time the automation runs.</p>

      {ORDER.map((key) => {
        const m = META[key];
        const row = saved(key);
        const changed = row && String(vals[key] ?? "") !== row.value;
        return (
          <div key={key} className="card" style={{ padding: 14, marginBottom: 10 }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>{m.label}</div>
            <div style={{ color: "var(--text3)", fontSize: 12, margin: "2px 0 10px" }}>{m.help}</div>
            <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
              {control(key)}
              <button className="btn btn-primary btn-xs" disabled={!changed || busy === key} onClick={() => saveSetting(key)}>{busy === key ? "Saving…" : "Save"}</button>
            </div>
            {errs[key] && <div role="alert" style={{ color: "var(--red)", fontSize: 12, marginTop: 6 }}>{errs[key]}</div>}
            {row?.updated_by && <div style={{ color: "var(--text3)", fontSize: 11, marginTop: 6 }}>Last changed by {row.updated_by}, {new Date(row.updated_at).toLocaleString()}</div>}
          </div>
        );
      })}

      <h3 style={{ margin: "24px 0 6px" }}>🚢 Shipping % per supplier</h3>
      {data.importers.length === 0 ? <div className="card" style={{ padding: 14, color: "var(--text3)", fontSize: 13 }}>No importers found.</div> : (
        <div className="card" style={{ padding: 0, overflow: "auto" }}>
          <table className="tbl" style={{ width: "100%" }}>
            <thead><tr><th>Supplier</th><th>Shipping %</th><th>Active</th><th /></tr></thead>
            <tbody>
              {[...data.importers].sort((a, b) => pickName(a).localeCompare(pickName(b))).map((r) => {
                const id = String(r.id);
                const row = imp[id] || { shipping_pct: "", active: false };
                return (
                  <tr key={id}>
                    <td>{pickName(r)}{errs[`imp${id}`] && <div role="alert" style={{ color: "var(--red)", fontSize: 11 }}>{errs[`imp${id}`]}</div>}</td>
                    <td><input className="inp" type="number" min="0" max="100" step="0.01" style={{ width: 90 }} value={row.shipping_pct} onChange={(e) => setImp((o) => ({ ...o, [id]: { ...row, shipping_pct: e.target.value } }))} /></td>
                    <td><input type="checkbox" checked={!!row.active} onChange={(e) => setImp((o) => ({ ...o, [id]: { ...row, active: e.target.checked } }))} /></td>
                    <td><button className="btn btn-primary btn-xs" disabled={busy === `imp${id}`} onClick={() => saveImporter(id)}>Save</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <h3 style={{ margin: "24px 0 6px" }}>💰 Markup rules</h3>
      <p style={{ color: "var(--text3)", fontSize: 12, marginBottom: 8 }}>Use * for "any" customer or category.</p>
      <div className="card" style={{ padding: 0, overflow: "auto" }}>
        <table className="tbl" style={{ width: "100%" }}>
          <thead><tr><th>Customer</th><th>Category</th><th>Markup %</th><th /></tr></thead>
          <tbody>
            {[...Object.keys(mk).filter((k) => k !== "new"), "new"].map((id) => {
              const row = mk[id] || { customer: "*", category: "*", markup_pct: "" };
              const upd = (patch) => setMk((o) => ({ ...o, [id]: { ...row, ...patch } }));
              return (
                <tr key={id}>
                  <td><input className="inp" style={{ width: 140 }} value={row.customer} maxLength={100} onChange={(e) => upd({ customer: e.target.value })} /></td>
                  <td><input className="inp" style={{ width: 140 }} value={row.category} maxLength={100} onChange={(e) => upd({ category: e.target.value })} /></td>
                  <td><input className="inp" type="number" min="0" max="1000" step="0.01" style={{ width: 90 }} value={row.markup_pct} onChange={(e) => upd({ markup_pct: e.target.value })} /></td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <button className="btn btn-primary btn-xs" disabled={busy === `mk${id}`} onClick={() => saveMarkup(id)}>{id === "new" ? "Add rule" : "Save"}</button>
                    {id !== "new" && <button className="btn btn-ghost btn-xs" style={{ marginLeft: 6, color: "var(--red)" }} disabled={busy === `mk${id}`} onClick={() => deleteMarkup(id)}>Delete</button>}
                    {errs[`mk${id}`] && <div role="alert" style={{ color: "var(--red)", fontSize: 11 }}>{errs[`mk${id}`]}</div>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
