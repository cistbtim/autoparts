// Supplier part-number helpers: unified format, auto-match to the main parts library
// (via part_suppliers = "Linked Suppliers"), and writing the link back.
//
// Number systems (only three suppliers are involved):
//   MIT  — MIT, CS AUTO SPARES and JABU B2B share one numbering (TYB3200, AFD2351, DHB611121 …)
//   GM   — Grandmark's own numbering (BB0075FD03 …), used by GR / GRCT only
//
// Uses raw fetches (not api.get) so a missing column can be told apart from "no rows" and nothing is cached.
import { SUPABASE_URL, SUPABASE_KEY } from "./api.js";

const HDR = (x = {}) => ({ apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json", ...x });
const get = async (path) => { try { return await (await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: HDR() })).json(); } catch { return { message: "network" }; } };
const isErr = (r) => r && !Array.isArray(r) && (r.code || r.message);

// Which of the three suppliers is this (by Return Quote / workshop supplier name)? null = none → no Part # box
export const partNoKind = (name) => {
  const n = String(name || "").toLowerCase();
  if (/cs[\s_-]*auto/.test(n)) return "cs";
  if (/jabu/.test(n)) return "jabu";
  if (/grandmark/.test(n)) return "gm";
  return null;
};
export const kindSystem = (kind) => (kind === "gm" ? "GM" : kind ? "MIT" : null);
export const KIND_LABEL = { cs: "CS AUTO SPARES", jabu: "JABU B2B", gm: "Grandmark" };

// Unified format: upper-case, no spaces, no dashes. Jabu quotes carry leading digits (e.g. "12345 TYB3200") — dropped first.
export const normPartNo = (raw, kind) => {
  let s = String(raw ?? "").trim().toUpperCase();
  if (kind === "jabu") {
    const stripped = s.replace(/^[\d\s-]+/, "");
    if (stripped) s = stripped;           // all-digit numbers are kept as they are
  }
  return s.replace(/[\s-]+/g, "");
};

// Main-library suppliers per system (names as they appear in the Suppliers list)
const GROUP_NAMES = { MIT: ["MIT", "MITCT", "CS AUTO SPARES", "JABU B2B"], GM: ["GR", "GRCT"] };
// Where a number is saved for the quoting supplier (+ the existing HO ⇄ Cape Town twin convention)
const OWN_NAMES = { cs: ["CS AUTO SPARES"], jabu: ["JABU B2B"], gm: ["GR", "GRCT"] };

const _supCache = {};
// A supplier may be saved under a nickname (e.g. CS_AUTO for "CS AUTO SPARES") — find it by nickname OR full name
const ALIASES = { "CS AUTO SPARES": ["CS_AUTO"], "JABU B2B": ["JABU_B2B", "JABU"] };
const supplierByName = async (name) => {
  if (_supCache[name]) return _supCache[name];
  for (const n of [name, ...(ALIASES[name] || [])]) {
    for (const col of ["name", "full_name"]) {
      const r = await get(`suppliers?${col}=ilike.${encodeURIComponent(n)}&select=id,name,phone&limit=1`);
      if (Array.isArray(r) && r[0]) return (_supCache[name] = r[0]);
    }
  }
  return null;
};
// Find (or create, as the brief asks) a main-library supplier
export const ensureMainSupplier = async (name) => {
  const found = await supplierByName(name);
  if (found) return found;
  try {
    const res = await (await fetch(`${SUPABASE_URL}/rest/v1/suppliers`, {
      method: "POST", headers: HDR({ Prefer: "return=representation" }),
      body: JSON.stringify({ name, supplier_origin: "local" }),
    })).json();
    const row = Array.isArray(res) ? res[0] : null;
    if (row?.id) { _supCache[name] = row; return row; }
  } catch { /* fall through */ }
  return null;
};

const partFields = "id,sku,name,make,model,oe_number";
const partsByIds = async (ids) => {
  if (!ids.length) return [];
  const r = await get(`parts?id=in.(${ids.join(",")})&select=${partFields}`);
  return Array.isArray(r) ? r : [];
};

// norm[] → { NORM: [part, …] } looked up in every Linked Supplier number of that system.
export const findPartsByNos = async (kind, norms) => {
  const system = kindSystem(kind);
  const out = {}; norms.forEach(n => { out[n] = []; });
  if (!system || !norms.length) return out;
  const sups = (await Promise.all(GROUP_NAMES[system].map(supplierByName))).filter(Boolean);
  if (!sups.length) return out;
  const sids = sups.map(s => s.id).join(",");
  const list = norms.map(n => `"${n.replace(/"/g, "")}"`).join(",");
  let rows = await get(`part_suppliers?supplier_id=in.(${sids})&supplier_part_no_norm=in.(${encodeURIComponent(list)})&select=part_id,supplier_part_no`);
  if (isErr(rows)) {
    // normalised column not added yet → fall back to a case-insensitive exact match on the stored number
    rows = [];
    for (const n of norms) {
      const r = await get(`part_suppliers?supplier_id=in.(${sids})&supplier_part_no=ilike.${encodeURIComponent(n)}&select=part_id,supplier_part_no`);
      if (Array.isArray(r)) rows.push(...r);
    }
  }
  const idsByNorm = {};
  rows.forEach(r => {
    const k = normPartNo(r.supplier_part_no);
    (idsByNorm[k] = idsByNorm[k] || new Set()).add(String(r.part_id));
  });
  const all = [...new Set(Object.values(idsByNorm).flatMap(s => [...s]))];
  const parts = await partsByIds(all);
  norms.forEach(n => { out[n] = [...(idsByNorm[n] || [])].map(id => parts.find(p => String(p.id) === id)).filter(Boolean); });
  return out;
};

// Free-text part search for the "which part is this number?" picker
export const searchParts = async (q) => {
  const t = String(q || "").trim().replace(/[*,()"]/g, " ").trim();
  if (t.length < 2) return [];
  const e = encodeURIComponent(`*${t}*`);
  const r = await get(`parts?or=(sku.ilike.${e},name.ilike.${e},oe_number.ilike.${e})&select=${partFields}&limit=25`);
  return Array.isArray(r) ? r : [];
};

// New library part for a number nobody has linked yet (stock 0). Re-uses the part if the SKU already exists.
export const createPartForNo = async (norm, name) => {
  const ex = await get(`parts?sku=eq.${encodeURIComponent(norm)}&select=${partFields}&limit=1`);
  if (Array.isArray(ex) && ex[0]) return ex[0];
  const res = await (await fetch(`${SUPABASE_URL}/rest/v1/parts`, {
    method: "POST", headers: HDR({ Prefer: "return=representation" }),
    body: JSON.stringify({ sku: norm, name: String(name || norm).toUpperCase(), stock: 0 }),
  })).json();
  return Array.isArray(res) && res[0]?.id ? res[0] : null;
};

// Make sure the part's Linked Suppliers hold this number under the quoting supplier (and its CT twin for Grandmark).
// Same supplier may carry several numbers; the same supplier + same number is never added twice.
// Returns { added: [rows], blocked: bool } — blocked = the database still allows only one number per supplier per part.
export const ensureLinks = async (kind, partId, norm) => {
  const added = []; let blocked = false;
  for (const name of OWN_NAMES[kind] || []) {
    const sup = await ensureMainSupplier(name);
    if (!sup) continue;
    const ex = await get(`part_suppliers?part_id=eq.${partId}&supplier_id=eq.${sup.id}&select=id,supplier_part_no`);
    if (Array.isArray(ex) && ex.some(r => normPartNo(r.supplier_part_no) === norm)) continue;
    const res = await (await fetch(`${SUPABASE_URL}/rest/v1/part_suppliers`, {
      method: "POST", headers: HDR({ Prefer: "return=representation" }),
      body: JSON.stringify({ part_id: partId, supplier_id: sup.id, supplier_part_no: norm, min_order: 1 }),
    })).json();
    if (Array.isArray(res) && res[0]) added.push(res[0]);
    else if (res?.code === "23505") blocked = true;
  }
  return { added, blocked };
};

// Quote history of one library part (all suppliers), newest first.
export const quoteHistoryForPart = async (partId) => {
  const r = await get(`supplier_quote_lines?part_id=eq.${partId}&select=*&order=quoted_at.desc&limit=200`);
  return Array.isArray(r) ? r : [];
};
