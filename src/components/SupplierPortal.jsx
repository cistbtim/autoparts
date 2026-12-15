import { ts, tsf } from "../lib/i18n.js";
import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { api } from "../lib/api.js";
import { getSettings, C } from "../lib/settings.js";
import { toImgUrl, toFullUrl, fmtAmt, fmtDT, waLink, openPartLabelsWindow, nameWithTags } from "../lib/helpers.js";
import { Overlay, MHead, FL, FG, FD, StatusBadge, ImgLightbox } from "./shared.jsx";
import { PartPhotoUploader, VehicleFitmentTab } from "./RfqVehicles.jsx";
import { PrintPartLabelModal, ExtraPhotosStrip, resolveMarginOptions } from "./Modals.jsx";
import { getCategories } from "../lib/constants.js";

// Markup brackets a supplier can one-tap into a suggested retail price — cost
// plus a straight % on top (cost * (1 + pct/100)), same "round to nearest 10"
// behaviour as the admin Inventory PartModal's Stock tab. resolveMarginOptions
// (shared with Modals.jsx) picks: the supplier's own numbers, else this part's
// category default, else the shop-wide default, else the hardcoded fallback.
const suggestPriceAt=(cost,markupPct)=>Math.round((+cost*(1+markupPct/100))/10)*10;

// photos/fitments are stored as JSON-stringified arrays (same convention as
// parts.photos in the main Inventory PartModal) — parse defensively since the
// column may be null, "", or already-invalid JSON from manual DB edits.
const parseJsonArray=(v)=>{ if(Array.isArray(v)) return v; try{ const a=JSON.parse(v||"[]"); return Array.isArray(a)?a:[]; }catch{ return []; } };

// Multi-keyword search — every space-separated word must appear somewhere in the
// part's searchable text (in any order/field), so "bmw x1 head lamp" matches a part
// whose make/model/name between them contain all four words, not one whole phrase.
const searchBlob=(p,code)=>[code,p.name,p.make,p.model,p.year_range,p.category,p.oe_number,p.chinese_desc,p.colour,p.part_condition,p.grade&&`grade ${p.grade}`].filter(Boolean).join(" ").toLowerCase();

// Condition / grade / colour of a supplier's own part (used parts often come in several colours and grades)
const PART_CONDITIONS=[["new","New"],["used","Used"],["refurbished","Refurbished"]];
const PART_GRADES=[["A","Grade A — like new"],["B","Grade B — good"],["C","Grade C — fair, cosmetic wear"]];
const COLOUR_SWATCH={white:"#ffffff",black:"#111111",silver:"#c0c0c0",grey:"#808080",gray:"#808080",red:"#dc2626",blue:"#2563eb",green:"#16a34a",yellow:"#facc15",orange:"#f97316",brown:"#78350f",gold:"#d4af37",beige:"#d6c7a1",purple:"#7c3aed",pink:"#ec4899",bronze:"#a16207"};
const colourSwatch=(c)=>{const k=(c||"").toLowerCase();for(const [n,v] of Object.entries(COLOUR_SWATCH)) if(k.includes(n)) return v;return null;};
const conditionLabel=(v)=>{const m=PART_CONDITIONS.find(([k])=>k===v);return m?ts(m[1]):"";};
// Plain-text version (labels): "Used · Grade A · Pearl White"
const partTagText=(p)=>[conditionLabel(p?.part_condition),p?.grade?`${ts("Grade")} ${p.grade}`:"",p?.colour||""].filter(Boolean).join(" · ");
export function PartTags({p,style}) {
  if(!p||(!p.part_condition&&!p.grade&&!p.colour)) return null;
  const chip={fontSize:10,fontWeight:700,borderRadius:99,padding:"1px 8px",border:"1px solid var(--border)",background:"var(--surface2)",color:"var(--text2)",display:"inline-flex",alignItems:"center",gap:5,whiteSpace:"nowrap"};
  const sw=colourSwatch(p.colour);
  return (
    <div style={{display:"flex",gap:5,flexWrap:"wrap",marginTop:4,...style}}>
      {p.part_condition&&<span style={{...chip,color:p.part_condition==="new"?"var(--green)":"var(--text2)"}}>{conditionLabel(p.part_condition)}</span>}
      {p.grade&&<span style={{...chip,color:"var(--accent)",borderColor:"var(--accent)"}}>{ts("Grade")} {p.grade}</span>}
      {p.colour&&<span style={chip}>{sw&&<span style={{width:10,height:10,borderRadius:"50%",background:sw,border:"1px solid var(--border2)"}}/>}{p.colour}</span>}
    </div>
  );
}
const matchesSearch=(blob,keywords)=>keywords.every(k=>blob.includes(k));

// Columns the supplier can pick between for the "My Parts" PDF export — same
// underlying values shown on each PartRow card, plus a few extras (chinese
// description, OE number, fits count) that only fit on paper, not the card.
const EXPORT_FIELDS=[
  {key:"photo", label:"Photo", default:true, image:true},
  {key:"sku", label:"SKU", default:true},
  {key:"name", label:"Name", default:true},
  {key:"chinese_desc", label:"Chinese Description", default:false},
  {key:"brand", label:"Brand", default:false},
  {key:"category", label:"Category", default:false},
  {key:"make", label:"Make", default:true},
  {key:"model", label:"Model", default:true},
  {key:"year_range", label:"Year Range", default:true},
  {key:"oe_number", label:"OE Number", default:false},
  {key:"cost", label:"Your Cost", default:true, numeric:true, currency:true},
  {key:"suggested", label:"Suggested Retail", default:true, numeric:true, currency:true},
  {key:"customerPrice", label:"Customer Price", default:false, numeric:true, currency:true},
  {key:"stock", label:"Stock", default:true, numeric:true},
  {key:"fits", label:"Fits", default:false, numeric:true},
];

// Opens the same "print → Save as PDF" window used elsewhere in the app (e.g.
// App.jsx's Inventory Stock Value Report) — no PDF library needed, the browser's
// own print dialog does the export.
const openSupplierPartsPdf=(rows,fields,tabLabel,supplierLabel,contactPerson,phone,fullName,address)=>{
  const esc=s=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  const cur=C();
  const dateStr=new Date().toLocaleDateString();
  const contactLine=[contactPerson,phone].filter(Boolean).join(" · ")||"Parts List";
  const cell=(f,row)=>{
    const v=row[f.key];
    if(f.image) return v?`<a href="${esc(toFullUrl(v)||v)}" target="_blank" rel="noopener"><img class="thumb" src="${esc(toImgUrl(v))}" onerror="this.style.visibility='hidden'"/></a>`:"";
    if(f.currency) return v!=null&&v!==""?cur+(+v).toFixed(2):"—";
    if(f.numeric) return v??0;
    return esc(v||"—");
  };
  const headHtml=fields.map(f=>`<th${f.numeric?' class="num"':""}>${esc(f.label)}</th>`).join("");
  // Rows are already sorted make-then-SKU (see sortByMakeThenSku) — insert a
  // divider row every time the make changes, spanning the full table width,
  // and force a page break before every make after the first (not the first —
  // that one's already at the top of page 1, breaking there would just leave
  // a blank page).
  const makeCounts={};
  rows.forEach(r=>{ const k=r.make||"—"; makeCounts[k]=(makeCounts[k]||0)+1; });
  let lastMake=null, firstGroup=true;
  const rowsHtml=rows.map(row=>{
    const mk=row.make||"—";
    let groupHtml="";
    if(mk!==lastMake){
      const breakStyle=firstGroup?"":' style="page-break-before:always"';
      groupHtml=`<tr class="makegroup"${breakStyle}><td colspan="${fields.length}">${esc(mk)} — ${makeCounts[mk]} part${makeCounts[mk]!==1?"s":""}</td></tr>`;
      lastMake=mk; firstGroup=false;
    }
    return groupHtml+`<tr>${fields.map(f=>`<td${f.numeric?' class="num"':""}>${cell(f,row)}</td>`).join("")}</tr>`;
  }).join("");
  const html=`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${esc(supplierLabel)} — ${esc(tabLabel)}</title>
  <style>
    @page{margin:20mm 14mm}
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:Arial,sans-serif;font-size:12px;color:#111;padding:32px 32px 48px;max-width:1000px;margin:0 auto}
    .header{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:24px;padding-bottom:16px;border-bottom:3px solid #111}
    .shop{font-size:22px;font-weight:900;color:#ff7a2e}
    .fullname{font-size:13px;font-weight:600;color:#333;margin-top:3px}
    .meta{font-size:11px;color:#666;margin-top:4px}
    .report-title{font-size:18px;font-weight:700;text-align:right}
    .report-date{font-size:11px;color:#666;text-align:right;margin-top:4px}
    table{width:100%;border-collapse:collapse;margin-top:8px}
    thead{display:table-header-group}
    tr{page-break-inside:avoid}
    thead tr{background:#111;color:#fff}
    thead th{padding:9px 10px;text-align:left;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.06em}
    thead th.num{text-align:right}
    tbody tr:nth-child(even){background:#f9f9f9}
    tbody td{padding:8px 10px;border-bottom:1px solid #e5e5e5;font-size:12px;vertical-align:middle}
    tbody tr.makegroup{background:#fdecdc;page-break-after:avoid}
    tbody tr.makegroup td{padding:6px 10px;font-weight:800;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:#c2410c;border-top:1px solid #ff7a2e;border-bottom:2px solid #ff7a2e}
    .num{text-align:right;font-family:monospace}
    .thumb{width:42px;height:42px;object-fit:contain;background:#fff;border:1px solid #e5e5e5;border-radius:4px;display:block;cursor:pointer}
    .print-btn{display:flex;gap:10px;align-items:center;margin-bottom:20px}
    .print-hint{font-size:11px;color:#888}
    .btn{padding:8px 20px;border:none;border-radius:6px;font-size:13px;font-weight:700;cursor:pointer}
    .btn-print{background:#1d4ed8;color:#fff}
    .btn-pdf{background:#dc2626;color:#fff}
    .pagefoot{display:none}
    @media print{
      .print-btn{display:none!important}
      body{padding:16px 16px 40px}
      .pagefoot{display:block;position:fixed;left:0;right:0;bottom:0;text-align:center;font-size:10px;color:#999;padding:6px 0}
    }
  </style></head><body>
  <div class="print-btn">
    <button class="btn btn-print" onclick="window.print()">🖨 Print</button>
    <button class="btn btn-pdf" onclick="window.print()">📄 Save as PDF</button>
    <span class="print-hint">💡 Tick "Headers and footers" in the print dialog for automatic page numbers</span>
  </div>
  <div class="header">
    <div>
      <div class="shop">${esc(supplierLabel)}</div>
      ${fullName?`<div class="fullname">${esc(fullName)}</div>`:""}
      <div class="meta">${esc(contactLine)}</div>
      ${address?`<div class="meta">${esc(address)}</div>`:""}
    </div>
    <div><div class="report-title">${esc(tabLabel)}</div><div class="report-date">Date: ${dateStr} · ${rows.length} parts</div></div>
  </div>
  <table>
    <thead><tr>${headHtml}</tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="pagefoot">${esc(supplierLabel)} — ${esc(tabLabel)} · ${dateStr}</div>
  </body></html>`;
  const w=window.open("","_blank","width=1000,height=800");
  if(!w){ alert(ts("Please allow pop-ups for this site to export the PDF")); return; }
  w.document.write(html);
  w.document.close();
};

// The actual invoice document behind "Convert to Invoice" — same print-window
// approach as the PDF export above (browser's own print-to-PDF, no library).
// Without this, "Convert to Invoice" was just flipping a status flag with
// nothing for the supplier to actually hand the customer.
const openSupplierBookingInvoice=(booking, items, supplierLabel, contactPerson, phone, fullName, address)=>{
  const esc=s=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  const cur=C();
  const dateStr=new Date(booking.invoiced_at||booking.confirmed_at||booking.created_at).toLocaleDateString();
  const contactLine=[contactPerson,phone].filter(Boolean).join(" · ");
  const subtotal=booking.subtotal??items.reduce((s,it)=>s+it.qty*it.unit_price,0);
  const discountPct=booking.discount_pct||0;
  const total=booking.total??subtotal;
  const rowsHtml=items.map(it=>`<tr>
    <td>${esc(it.part_name)}</td>
    <td class="num" style="font-family:monospace">${esc(it.sku||"—")}</td>
    <td class="num">${it.qty}</td>
    <td class="num">${cur}${(+it.unit_price).toFixed(2)}</td>
    <td class="num">${cur}${(it.qty*it.unit_price).toFixed(2)}</td>
  </tr>`).join("");
  const html=`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Invoice ${esc(booking.id)}</title>
  <style>
    @page{margin:20mm 14mm}
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:Arial,sans-serif;font-size:13px;color:#111;padding:32px;max-width:800px;margin:0 auto}
    .header{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:20px;padding-bottom:16px;border-bottom:3px solid #111}
    .shop{font-size:22px;font-weight:900;color:#ff7a2e}
    .fullname{font-size:13px;font-weight:600;color:#333;margin-top:3px}
    .meta{font-size:11px;color:#666;margin-top:4px}
    .inv-title{font-size:20px;font-weight:800;text-align:right}
    .inv-meta{font-size:12px;color:#666;text-align:right;margin-top:4px}
    .billto{margin:20px 0;padding:14px;background:#f9f9f9;border-radius:8px}
    .billto-label{font-size:10px;text-transform:uppercase;letter-spacing:.06em;color:#888;font-weight:700;margin-bottom:4px}
    table{width:100%;border-collapse:collapse;margin-top:8px}
    thead tr{background:#111;color:#fff}
    thead th{padding:9px 10px;text-align:left;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.06em}
    thead th.num{text-align:right}
    tbody td{padding:9px 10px;border-bottom:1px solid #e5e5e5}
    .num{text-align:right;font-family:monospace}
    .totals{margin-top:16px;margin-left:auto;width:280px}
    .totals-row{display:flex;justify-content:space-between;padding:5px 0;font-size:13px}
    .totals-row.grand{font-size:17px;font-weight:900;border-top:2px solid #111;margin-top:4px;padding-top:8px}
    .discount{color:#dc2626}
    .print-btn{display:flex;gap:10px;align-items:center;margin-bottom:20px}
    .btn{padding:8px 20px;border:none;border-radius:6px;font-size:13px;font-weight:700;cursor:pointer}
    .btn-print{background:#1d4ed8;color:#fff}
    @media print{.print-btn{display:none!important}body{padding:16px}}
  </style></head><body>
  <div class="print-btn"><button class="btn btn-print" onclick="window.print()">🖨 Print / Save as PDF</button></div>
  <div class="header">
    <div>
      <div class="shop">${esc(supplierLabel)}</div>
      ${fullName?`<div class="fullname">${esc(fullName)}</div>`:""}
      ${contactLine?`<div class="meta">${esc(contactLine)}</div>`:""}
      ${address?`<div class="meta">${esc(address)}</div>`:""}
    </div>
    <div>
      <div class="inv-title">INVOICE</div>
      <div class="inv-meta">${esc(booking.id)}</div>
      <div class="inv-meta">${dateStr}</div>
    </div>
  </div>
  <div class="billto">
    <div class="billto-label">Bill To</div>
    <div style="font-weight:700">${esc(booking.customer_name)}</div>
    ${booking.customer_phone?`<div class="meta">${esc(booking.customer_phone)}</div>`:""}
  </div>
  <table>
    <thead><tr><th>Item</th><th class="num">SKU</th><th class="num">Qty</th><th class="num">Unit Price</th><th class="num">Line Total</th></tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="totals">
    <div class="totals-row"><span>Subtotal</span><span>${cur}${(+subtotal).toFixed(2)}</span></div>
    ${discountPct>0?`<div class="totals-row discount"><span>Discount (${discountPct}%)</span><span>-${cur}${(subtotal-total).toFixed(2)}</span></div>`:""}
    <div class="totals-row grand"><span>Total</span><span>${cur}${(+total).toFixed(2)}</span></div>
  </div>
  </body></html>`;
  const w=window.open("","_blank","width=850,height=900");
  if(!w){ alert(ts("Please allow pop-ups for this site to view the invoice")); return; }
  w.document.write(html);
  w.document.close();
};

// Field-picker shown before export — lets the supplier choose which columns
// land on the PDF/print-out.
function ExportPartsPdfModal({rowCount, tabLabel, selected, onToggle, onExport, onClose}){
  return (
    <Overlay onClose={onClose}>
      <MHead title={ts("📄 Export PDF")} sub={tsf("{0} part{1} from \"{2}\" — matches your current search", rowCount, rowCount!==1?"s":"", tabLabel)} onClose={onClose}/>
      <div style={{fontSize:12,color:"var(--text3)",marginBottom:10}}>{ts("Choose which columns to include:")}</div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"6px 12px",marginBottom:18}}>
        {EXPORT_FIELDS.map(f=>(
          <label key={f.key} style={{display:"flex",alignItems:"center",gap:7,fontSize:13,cursor:"pointer"}}>
            <input type="checkbox" checked={selected.has(f.key)} onChange={()=>onToggle(f.key)}/>
            {f.label}
          </label>
        ))}
      </div>
      <div style={{display:"flex",gap:10}}>
        <button className="btn btn-ghost" style={{flex:1}} onClick={onClose}>{ts("Cancel")}</button>
        <button className="btn btn-primary" style={{flex:2}} disabled={rowCount===0||selected.size===0} onClick={onExport}>
          {ts("📄 Export")} {rowCount} {ts("Part")}{rowCount!==1?"s":""}
        </button>
      </div>
    </Overlay>
  );
}

// ═══════════════════════════════════════════════════════════════
// SUPPLIER PORTAL — self-service parts catalogue for a supplier login
// (role:"supplier", scoped to one suppliers.id via user.supplier_id).
// Parts they add live in the dedicated supplier_parts table, walled off
// from the main inventory, until an admin sets a customer-facing price.
// ═══════════════════════════════════════════════════════════════

export function SupplierPartsPage({parts=[], existingParts=[], supplierCode, supplierName="", supplierContactPerson="", supplierPhone="", supplierFullName="", supplierAddress="", supplierTypes=[], onSave, onDelete, onRefresh, onUpdateCostPrice, onUpdateCatalogPart, onCatalogPhotosAutosaved, partChanges=[], onUpdateBusinessInfo, vehicles=[], partFitments=[], onAddFitment, onAddSelfFitment, onDeleteFitment, marginOptions=null, onUpdateMarginOptions, onBulkUpdateSuggestedPrices}) {
  const [editing, setEditing] = useState(null); // null | {} (new) | existing row
  // Latest recorded edit per part (catalogue rows keyed by part id, own rows by supplier_part id) — shown as "Last edited by".
  const lastEditFor=(kind,id)=>partChanges.find(c=>c.source_type===kind&&String(c.part_id)===String(id));
  const [editingCatalog, setEditingCatalog] = useState(null); // existing-catalogue row having its name/OE/fitment text edited
  const [editingCost, setEditingCost] = useState(null); // existing-catalogue row having its cost price updated
  const [labelPart, setLabelPart] = useState(null); // part being label-printed (same modal admin/stockman use)
  const [fitmentTarget, setFitmentTarget] = useState(null); // {part, kind:"existing"|"self"} — row having its vehicle fits edited
  const [tab, setTab] = useState(existingParts.length?"existing":"mine");
  // No category here — this is just the supplier's own base line shown in the
  // "Your Suggested Markup %" card; each modal resolves its own part's category on top of this.
  const supplierBaseMarginOptions=resolveMarginOptions({supplierOptions:marginOptions});
  const [search, setSearch] = useState("");

  // Bulk-apply a new markup % to many already-priced Existing Catalogue parts at
  // once, without opening each part's cost modal individually — recomputes
  // suggested_price from each part's own already-set cost, doesn't touch cost itself.
  const [bulkMode, setBulkMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [bulkApplying, setBulkApplying] = useState(false);
  const toggleSelect=(id)=>setSelectedIds(prev=>{const n=new Set(prev); n.has(id)?n.delete(id):n.add(id); return n;});
  const exitBulkMode=()=>{setBulkMode(false);setSelectedIds(new Set());};
  const keywords=search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const existingFiltered=keywords.length?existingParts.filter(p=>matchesSearch(searchBlob(p,p.sku),keywords)):existingParts;
  const minesFiltered=keywords.length?parts.filter(p=>matchesSearch(searchBlob(p,`${supplierCode}-${p.part_code}`),keywords)):parts;

  // PDF export — exports whichever tab/search the supplier is currently looking at.
  const [exportOpen, setExportOpen] = useState(false);
  const [exportSelected, setExportSelected] = useState(()=>new Set(EXPORT_FIELDS.filter(f=>f.default).map(f=>f.key)));
  const toggleExportField=(key)=>setExportSelected(prev=>{const n=new Set(prev); n.has(key)?n.delete(key):n.add(key); return n;});
  // Make first (Audi, BMW, Mercedes-Benz… alphabetically), SKU/part number second.
  const sortByMakeThenSku=(rows)=>[...rows].sort((a,b)=>
    (a.make||"").localeCompare(b.make||"")||(a.sku||"").localeCompare(b.sku||""));
  const buildExportRows=()=>{
    if(tab==="existing"){
      return sortByMakeThenSku(existingFiltered.map(p=>({
        photo:p.image_url, sku:p.sku, name:p.name, chinese_desc:p.chinese_desc, brand:p.brand, category:p.category,
        make:p.make, model:p.model, year_range:p.year_range, oe_number:p.oe_number,
        cost:p._supplierPrice, suggested:p._suggestedPrice, customerPrice:p.price, stock:p.stock,
        fits:partFitments.filter(pf=>String(pf.part_id)===String(p.id)).length,
      })));
    }
    return sortByMakeThenSku(minesFiltered.map(p=>({
      photo:p.image_url, sku:`${supplierCode}-${p.part_code}`, name:p.name, chinese_desc:p.chinese_desc, brand:p.brand, category:p.category,
      make:p.make, model:p.model, year_range:p.year_range, oe_number:p.oe_number,
      cost:p.cost_price, suggested:p.suggested_price, customerPrice:p.price, stock:p.stock,
      fits:partFitments.filter(pf=>String(pf.supplier_part_id)===String(p.id)).length,
    })));
  };

  // In-app "price changed since you last looked" badge — no outbound notification,
  // just a local baseline captured once when this page first mounts (i.e. what they
  // saw last time), then immediately reset for next time. Kept per-browser via
  // localStorage rather than a schema addition; worst case on a new device/cleared
  // storage is everything reads as "changed" once, which is harmless.
  const lsKey=`supplier_portal_last_viewed_${supplierCode}`;
  const [lastViewed]=useState(()=>{
    const prev=localStorage.getItem(lsKey);
    try{localStorage.setItem(lsKey,new Date().toISOString());}catch{}
    return prev;
  });

  return (
    <div className="fu">
      {editing&&<SupplierPartModal part={editing} supplierCode={supplierCode} supplierMarginOptions={marginOptions} ownParts={parts}
        onSave={async(data)=>{ if(await onSave(data)!==false) setEditing(null); }}
        onDelete={editing.id?async()=>{await onDelete(editing.id);setEditing(null);}:null}
        onClose={()=>setEditing(null)}/>}

      {editingCatalog&&<CatalogFitmentEditModal part={editingCatalog} onSave={onUpdateCatalogPart} onPhotosAutosaved={onCatalogPhotosAutosaved} onClose={()=>setEditingCatalog(null)}/>}

      {editingCost&&<SupplierCostPriceModal part={editingCost} supplierMarginOptions={marginOptions} onPhotosAutosaved={onCatalogPhotosAutosaved}
        onSave={async(data)=>{await onUpdateCostPrice(editingCost,data);setEditingCost(null);}}
        onClose={()=>setEditingCost(null)}/>}

      {exportOpen&&(
        <ExportPartsPdfModal
          rowCount={tab==="existing"?existingFiltered.length:minesFiltered.length}
          tabLabel={tab==="existing"?`Existing Catalogue (${existingFiltered.length})`:`Added by You (${minesFiltered.length})`}
          selected={exportSelected}
          onToggle={toggleExportField}
          onExport={()=>{
            openSupplierPartsPdf(buildExportRows(), EXPORT_FIELDS.filter(f=>exportSelected.has(f.key)),
              tab==="existing"?"Existing Catalogue":"Added by You", supplierName||supplierCode,
              supplierContactPerson, supplierPhone, supplierFullName, supplierAddress);
            setExportOpen(false);
          }}
          onClose={()=>setExportOpen(false)}/>
      )}

      {labelPart&&<PrintPartLabelModal part={labelPart} settings={getSettings()} onClose={()=>setLabelPart(null)}/>}

      {fitmentTarget&&(()=>{
        const isSelf=fitmentTarget.kind==="self";
        const p=fitmentTarget.part;
        const fkKey=isSelf?"supplier_part_id":"part_id";
        return (
          <VehicleFitmentTab
            part={isSelf?{...p, sku:`${supplierCode}-${p.part_code}`}:p}
            vehicles={vehicles}
            partFitments={partFitments.filter(pf=>String(pf[fkKey])===String(p.id))}
            onAdd={isSelf?onAddSelfFitment:onAddFitment} onDelete={onDeleteFitment}
            onClose={()=>setFitmentTarget(null)}
            supplierMode t={{}} imageUrl={p.image_url}/>
        );
      })()}

      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14}}>
        <div>
          <h1 style={{fontSize:20,fontWeight:700}}>{ts("📦 My Parts")}</h1>
          <p style={{color:"var(--text3)",fontSize:13,marginTop:3}}>
            {existingParts.length} {ts("already in inventory ·")} {parts.length} {ts("added by you (")}{parts.filter(p=>!p.price).length} {ts("awaiting pricing)")}
          </p>
        </div>
        <div style={{display:"flex",gap:8}}>
          {onRefresh&&<button className="btn btn-ghost btn-sm" onClick={onRefresh} title={ts("Prices/stock can change on admin's side — refresh to see the latest")}>{ts("↺ Refresh")}</button>}
          <button className="btn btn-ghost btn-sm" onClick={()=>setExportOpen(true)}>{ts("📄 Export PDF")}</button>
          {onBulkUpdateSuggestedPrices&&(
            <button className="btn btn-ghost btn-sm" onClick={()=>{if(bulkMode)exitBulkMode();else{setBulkMode(true);setTab("existing");}}}>
              {bulkMode?ts("✕ Exit Bulk Update"):ts("☑ Bulk Update Prices")}
            </button>
          )}
          <button className="btn btn-primary" onClick={()=>setEditing({})}>{ts("+ Add Part")}</button>
        </div>
      </div>

      {supplierName&&<ShareCatalogueCard supplierName={supplierName}/>}
      {onUpdateBusinessInfo&&<BusinessInfoCard fullName={supplierFullName} address={supplierAddress} contactPerson={supplierContactPerson} phone={supplierPhone} supplierTypes={supplierTypes} onSave={onUpdateBusinessInfo}/>}
      {onUpdateMarginOptions&&<MarkupOptionsCard marginOptions={marginOptions} effectiveMarginOptions={supplierBaseMarginOptions} onSave={onUpdateMarginOptions}/>}

      {bulkMode&&(()=>{
        const eligible=existingFiltered.filter(p=>p._supplierPrice);
        return (
          <div className="card" style={{padding:"12px 14px",marginBottom:14,display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
            <div style={{fontSize:13,fontWeight:700}}>{selectedIds.size} {ts("selected")}</div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={()=>setSelectedIds(new Set(eligible.map(p=>p.id)))}>{ts("Select All (")}{eligible.length} {ts("with cost set)")}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={()=>setSelectedIds(new Set())} disabled={!selectedIds.size}>{ts("Clear")}</button>
            <div style={{flex:1,minWidth:8}}/>
            <span style={{fontSize:12,color:"var(--text3)"}}>{ts("Apply markup to selected:")}</span>
            {supplierBaseMarginOptions.map(m=>(
              <button key={m} type="button" className="btn btn-primary btn-sm" disabled={!selectedIds.size||bulkApplying}
                onClick={async()=>{
                  setBulkApplying(true);
                  const updates=existingParts.filter(p=>selectedIds.has(p.id)&&p._supplierPrice)
                    .map(p=>({linkId:p._linkId,suggestedPrice:suggestPriceAt(p._supplierPrice,m)}));
                  await onBulkUpdateSuggestedPrices(updates);
                  setBulkApplying(false);
                  exitBulkMode();
                }}>
                {bulkApplying?ts("Applying…"):`${m}%`}
              </button>
            ))}
          </div>
        );
      })()}

      <div style={{marginBottom:14}}>
        <input className="inp" value={search} onChange={e=>setSearch(e.target.value)}
          placeholder={ts("Search e.g. bmw x1 head lamp — matches any word in any order")}/>
      </div>

      <div style={{display:"flex",borderBottom:"1px solid var(--border)",marginBottom:16}}>
        {[["existing",`Existing Catalogue (${existingFiltered.length})`],["mine",`Added by You (${minesFiltered.length})`]].map(([id,lb])=>(
          <button key={id} className={`auth-tab ${tab===id?"on":""}`} onClick={()=>setTab(id)}>{lb}</button>
        ))}
      </div>

      {tab==="existing"&&(
        existingFiltered.length===0 ? (
          <div className="card" style={{padding:44,textAlign:"center",color:"var(--text3)"}}>
            {existingParts.length===0?ts("Nothing linked to you in the main inventory yet."):ts("No parts match your search.")}
          </div>
        ) : (
          <div style={{display:"flex",flexDirection:"column",gap:8}}>
            <div style={{fontSize:12,color:"var(--text3)",marginBottom:2}}>
              {bulkMode?ts("Tick parts to bulk-update, then pick a markup % above (only parts with a cost already set can be selected)."):ts("Customer price & stock are managed by admin. Click a part to update your own cost price or photo, or ✏️ Edit to correct its name / OE number / vehicle.")}
            </div>
            {existingFiltered.map(p=><PartRow key={p.id} p={p} code={p.sku} name={p.name} lastEdit={lastEditFor("catalogue",p.id)} readOnly
              priceChanged={!!(lastViewed&&p.price_updated_at&&p.price_updated_at>lastViewed)}
              onClick={bulkMode?(p._supplierPrice?()=>toggleSelect(p.id):undefined):(onUpdateCostPrice?()=>setEditingCost(p):undefined)}
              onPrintLabel={bulkMode?undefined:()=>setLabelPart(p)}
              onEditDetails={bulkMode||!onUpdateCatalogPart?undefined:()=>setEditingCatalog(p)}
              onEditFitments={bulkMode?undefined:(onAddFitment?()=>setFitmentTarget({part:p,kind:"existing"}):undefined)}
              fitCount={partFitments.filter(pf=>String(pf.part_id)===String(p.id)).length}
              bulkMode={bulkMode} selected={selectedIds.has(p.id)} selectable={!!p._supplierPrice}/>)}
          </div>
        )
      )}

      {tab==="mine"&&(
        minesFiltered.length===0 ? (
          <div className="card" style={{padding:44,textAlign:"center",color:"var(--text3)"}}>
            {parts.length===0?ts("No parts yet — click \"+ Add Part\" to add your first one."):ts("No parts match your search.")}
          </div>
        ) : (
          <div style={{display:"flex",flexDirection:"column",gap:8}}>
            {minesFiltered.map(p=><PartRow key={p.id} p={p} code={`${supplierCode}-${p.part_code}`} name={p.name} lastEdit={lastEditFor("own",p.id)} onClick={()=>setEditing(p)}
              onPrintLabel={()=>setLabelPart({...p, sku:`${supplierCode}-${p.part_code}`})}
              onEditFitments={onAddSelfFitment?()=>setFitmentTarget({part:p,kind:"self"}):undefined}
              fitCount={partFitments.filter(pf=>String(pf.supplier_part_id)===String(p.id)).length}/>)}
          </div>
        )
      )}
    </div>
  );
}

// A ?catalog=<supplier name> link jumps straight to the customer sign-up tab, and
// any account registered through it is auto-scoped to just this supplier's parts
// (see LoginPage.jsx's catalogName/catalogSupplierId handling) — that whole flow
// already exists, this just gives the supplier an easy way to grab their own link
// instead of hand-building the URL.
function ShareCatalogueCard({supplierName}) {
  const [copied,setCopied]=useState(false);
  const link=`${window.location.origin}${window.location.pathname}?catalog=${encodeURIComponent(supplierName)}`;
  const waMsg=`Hi! Browse our parts catalogue and create your account here:\n${link}`;
  return (
    <div className="card" style={{padding:"12px 14px",marginBottom:14,display:"flex",alignItems:"center",gap:12,flexWrap:"wrap"}}>
      <div style={{flex:1,minWidth:220}}>
        <div style={{fontSize:13,fontWeight:700}}>{ts("📤 Share Your Catalogue")}</div>
        <div style={{fontSize:11,color:"var(--text3)",marginTop:2}}>{ts("Anyone who signs up through this link only sees your parts")}</div>
        <div style={{fontSize:11,fontFamily:"DM Mono,monospace",color:"var(--blue)",marginTop:4,wordBreak:"break-all"}}>{link}</div>
      </div>
      <div style={{display:"flex",gap:6,flexShrink:0}}>
        <button type="button" className="btn btn-ghost btn-sm"
          onClick={()=>{navigator.clipboard.writeText(link);setCopied(true);setTimeout(()=>setCopied(false),1500);}}>
          {copied?ts("✅ Copied"):ts("📋 Copy Link")}
        </button>
        <a href={waLink("",waMsg)} target="_blank" rel="noopener noreferrer" style={{textDecoration:"none"}}>
          <button type="button" className="btn btn-ghost btn-sm" style={{background:"#25D366",color:"#fff",border:"none"}}>{ts("📲 WhatsApp")}</button>
        </a>
      </div>
    </div>
  );
}

// Lets a supplier edit their own company details — full legal name, address,
// contact person, phone, and which supplier type(s) they are (New/Used/Dealer/
// Factory). Same fields as the admin's Edit Supplier modal, minus the nickname
// (kept admin-only since it's baked into every SKU prefix already issued).
function BusinessInfoCard({fullName="", address="", contactPerson="", phone="", supplierTypes=[], onSave}) {
  const [editing,setEditing]=useState(false);
  const [f,setF]=useState({full_name:fullName, address, contact_person:contactPerson, phone, supplier_types:supplierTypes});
  const [saving,setSaving]=useState(false);
  const s=(k,v)=>setF(p=>({...p,[k]:v}));
  const toggleType=(tp)=>setF(p=>({...p,supplier_types:p.supplier_types.includes(tp)?p.supplier_types.filter(x=>x!==tp):[...p.supplier_types,tp]}));
  const startEdit=()=>{setF({full_name:fullName, address, contact_person:contactPerson, phone, supplier_types:supplierTypes});setEditing(true);};
  const save=async()=>{setSaving(true);await onSave(f);setSaving(false);setEditing(false);};
  const hasAny=fullName||address||contactPerson||phone||supplierTypes.length>0;
  return (
    <div className="card" style={{padding:"12px 14px",marginBottom:14}}>
      <div style={{display:"flex",alignItems:"center",gap:12,flexWrap:"wrap"}}>
        <div style={{flex:1,minWidth:220}}>
          <div style={{fontSize:13,fontWeight:700}}>{ts("🏢 Business Info")}</div>
          <div style={{fontSize:11,color:"var(--text3)",marginTop:2}}>{ts("Shown to admin and on your exported catalogue PDF")}</div>
        </div>
        {!editing&&<button type="button" className="btn btn-ghost btn-sm" onClick={startEdit}>{ts("✏️ Edit")}</button>}
      </div>
      {editing ? (
        <div style={{marginTop:10}}>
          <div style={{marginBottom:8}}>
            <div style={{fontSize:11,fontWeight:700,color:"var(--text3)",marginBottom:3}}>{ts("Company Full Name")}</div>
            <input className="inp" value={f.full_name} onChange={e=>s("full_name",e.target.value)} placeholder={ts("e.g. MCK Auto Parts (Pty) Ltd")}/>
          </div>
          <div style={{marginBottom:8}}>
            <div style={{fontSize:11,fontWeight:700,color:"var(--text3)",marginBottom:3}}>{ts("Address")}</div>
            <textarea className="inp" value={f.address} onChange={e=>s("address",e.target.value)} placeholder={ts("Street, city, postal code")}/>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:10}}>
            <div>
              <div style={{fontSize:11,fontWeight:700,color:"var(--text3)",marginBottom:3}}>{ts("Contact Person")}</div>
              <input className="inp" value={f.contact_person} onChange={e=>s("contact_person",e.target.value)}/>
            </div>
            <div>
              <div style={{fontSize:11,fontWeight:700,color:"var(--text3)",marginBottom:3}}>{ts("Phone")}</div>
              <input className="inp" type="tel" value={f.phone} onChange={e=>s("phone",e.target.value)}/>
            </div>
          </div>
          <div style={{marginBottom:10}}>
            <div style={{fontSize:11,fontWeight:700,color:"var(--text3)",marginBottom:5}}>{ts("Supplier Types")}</div>
            <div style={{display:"flex",flexWrap:"wrap",gap:10}}>
              {["new","used","dealer","factory"].map(tp=>(
                <label key={tp} style={{display:"flex",alignItems:"center",gap:5,cursor:"pointer",fontSize:13}}>
                  <input type="checkbox" checked={f.supplier_types.includes(tp)} onChange={()=>toggleType(tp)} style={{accentColor:"var(--accent)"}}/>
                  {tp.charAt(0).toUpperCase()+tp.slice(1)}
                </label>
              ))}
            </div>
          </div>
          <div style={{display:"flex",gap:8}}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={()=>setEditing(false)} disabled={saving}>{ts("Cancel")}</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={save} disabled={saving}>{saving?ts("Saving…"):ts("💾 Save")}</button>
          </div>
        </div>
      ) : hasAny ? (
        <div style={{marginTop:8,fontSize:13,color:"var(--text2)"}}>
          {fullName&&<div style={{marginBottom:2}}>{fullName}</div>}
          {address&&<div style={{marginBottom:2,color:"var(--text3)",fontSize:12}}>📍 {address}</div>}
          {(contactPerson||phone)&&<div style={{marginBottom:2,color:"var(--text3)",fontSize:12}}>{[contactPerson,phone].filter(Boolean).join(" · ")}</div>}
          {supplierTypes.length>0&&(
            <div style={{display:"flex",flexWrap:"wrap",gap:5,marginTop:5}}>
              {supplierTypes.map(tp=><span key={tp} style={{fontSize:10,fontWeight:700,borderRadius:4,padding:"1px 6px",background:"rgba(99,102,241,.1)",color:"#818cf8",textTransform:"capitalize"}}>{tp}</span>)}
            </div>
          )}
        </div>
      ) : (
        <div style={{marginTop:8,fontSize:12,color:"var(--text3)"}}>{ts("Not set yet — click Edit to add your business details.")}</div>
      )}
    </div>
  );
}

// Lets a supplier customize their own 3 quick-margin buttons (suppliers.margin_options)
// instead of always using the shop-wide default. marginOptions is the raw stored
// value (null if not customized); effectiveMarginOptions is what's actually in use
// right now (own → shop default → hardcoded), shown as the starting point to edit.
function MarkupOptionsCard({marginOptions, effectiveMarginOptions, onSave}) {
  const [editing,setEditing]=useState(false);
  const [vals,setVals]=useState(effectiveMarginOptions);
  const [saving,setSaving]=useState(false);
  const isCustom=!!(marginOptions&&marginOptions.length);
  const startEdit=()=>{setVals(effectiveMarginOptions);setEditing(true);};
  const save=async()=>{setSaving(true);await onSave(vals.map(v=>+v||0));setSaving(false);setEditing(false);};
  const reset=async()=>{setSaving(true);await onSave(null);setSaving(false);setEditing(false);};
  return (
    <div className="card" style={{padding:"12px 14px",marginBottom:14}}>
      <div style={{display:"flex",alignItems:"center",gap:12,flexWrap:"wrap"}}>
        <div style={{flex:1,minWidth:220}}>
          <div style={{fontSize:13,fontWeight:700}}>{ts("💰 Your Suggested Markup %")}</div>
          <div style={{fontSize:11,color:"var(--text3)",marginTop:2}}>
            {isCustom?ts("Using your own percentages"):ts("Using the shop's default percentages")} {ts("— shown as quick-price buttons next to Cost Price")}
          </div>
        </div>
        {!editing&&<button type="button" className="btn btn-ghost btn-sm" onClick={startEdit}>{ts("✏️ Edit")}</button>}
      </div>
      {editing&&(
        <div style={{marginTop:10}}>
          <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
            {[0,1,2].map(i=>(
              <input key={i} className="inp" type="number" min="0" max="99" style={{width:90}}
                value={vals[i]} onChange={e=>setVals(v=>v.map((x,idx)=>idx===i?+e.target.value||0:x))}/>
            ))}
          </div>
          <div style={{display:"flex",gap:8,marginTop:10}}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={()=>setEditing(false)} disabled={saving}>{ts("Cancel")}</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={save} disabled={saving}>{saving?ts("Saving…"):ts("💾 Save")}</button>
            {isCustom&&<button type="button" className="btn btn-ghost btn-sm" onClick={reset} disabled={saving}>{ts("Reset to shop default")}</button>}
          </div>
        </div>
      )}
    </div>
  );
}

// Discount % offered automatically to any customer who registered through this
// supplier's own ?catalog= link (see the Share Your Catalogue card above) — applied
// live in the Shop/Cart/Checkout for those customers, never touching customers
// scoped elsewhere or browsing the main multi-supplier shop.
// Both numbers here are scoped to just this one supplier's own catalogue/customers
// — maxDiscountPct is the supplier's own self-set ceiling (suppliers.max_discount_pct),
// never affecting any other supplier's customers. shopWideCap (if admin has set one
// in Settings) is an outer bound shown for reference — the supplier's own max can
// only tighten it further, never exceed it.
function CustomerDiscountCard({discountPct, maxDiscountPct=0, shopWideCap=0, onSave, onSaveMax}) {
  const [editing,setEditing]=useState(false);
  const [val,setVal]=useState(discountPct||0);
  const [maxVal,setMaxVal]=useState(maxDiscountPct||0);
  const [saving,setSaving]=useState(false);
  // Effective ceiling for the Default Amount field itself: your own max, further
  // bounded by the shop-wide cap if admin has one set.
  const effectiveCap=(()=>{
    if(maxDiscountPct>0&&shopWideCap>0) return Math.min(maxDiscountPct,shopWideCap);
    return maxDiscountPct>0?maxDiscountPct:shopWideCap;
  })();
  const hasCap=effectiveCap>0;
  const startEdit=()=>{setVal(discountPct||0);setMaxVal(maxDiscountPct||0);setEditing(true);};
  const save=async()=>{
    setSaving(true);
    const clampedMax=Math.max(0,Math.min(shopWideCap>0?shopWideCap:100,+maxVal||0));
    if(onSaveMax) await onSaveMax(clampedMax);
    const newCap=(clampedMax>0&&shopWideCap>0)?Math.min(clampedMax,shopWideCap):(clampedMax>0?clampedMax:shopWideCap);
    await onSave(Math.max(0,Math.min(newCap>0?newCap:100,+val||0)));
    setSaving(false);setEditing(false);
  };
  const remove=async()=>{setSaving(true);await onSave(0);setSaving(false);setEditing(false);};
  const step=(delta)=>setVal(v=>Math.max(0,Math.min(hasCap?effectiveCap:100,(+v||0)+delta)));
  const stepMax=(delta)=>setMaxVal(v=>Math.max(0,Math.min(shopWideCap>0?shopWideCap:100,(+v||0)+delta)));
  return (
    <div className="card" style={{padding:"12px 14px",marginBottom:14}}>
      <div style={{display:"flex",alignItems:"center",gap:12,flexWrap:"wrap"}}>
        <div style={{fontSize:13,fontWeight:700,flex:1,minWidth:160}}>{ts("🎁 Customer Discount")}</div>
        {!editing&&<button type="button" className="btn btn-ghost btn-sm" onClick={startEdit}>{ts("✏️ Edit")}</button>}
      </div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginTop:10}}>
        <div style={{background:"var(--surface2)",borderRadius:8,padding:"10px 12px"}}>
          <div style={{fontSize:10,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:".05em",marginBottom:4}}>{ts("Default Amount")}</div>
          {editing?(
            <div style={{display:"flex",alignItems:"center",gap:6}}>
              <button type="button" className="btn btn-ghost btn-xs" onClick={()=>step(-1)} disabled={saving}>−</button>
              <input className="inp" type="number" min="0" max={hasCap?effectiveCap:100} step="1" style={{width:70,textAlign:"center"}}
                value={val} onChange={e=>setVal(e.target.value)} autoFocus/>
              <button type="button" className="btn btn-ghost btn-xs" onClick={()=>step(1)} disabled={saving}>+</button>
              <span style={{fontSize:13,color:"var(--text3)"}}>%</span>
            </div>
          ):(
            <div style={{fontSize:20,fontWeight:800,color:discountPct>0?"var(--green)":"var(--text3)",fontFamily:"Rajdhani,sans-serif"}}>{discountPct||0}%</div>
          )}
        </div>
        <div style={{background:"var(--surface2)",borderRadius:8,padding:"10px 12px"}}>
          <div style={{fontSize:10,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:".05em",marginBottom:4}}>{ts("Maximum Discount Limit")}</div>
          {editing?(
            <div style={{display:"flex",alignItems:"center",gap:6}}>
              <button type="button" className="btn btn-ghost btn-xs" onClick={()=>stepMax(-1)} disabled={saving}>−</button>
              <input className="inp" type="number" min="0" max={shopWideCap>0?shopWideCap:100} step="1" style={{width:70,textAlign:"center"}}
                value={maxVal} onChange={e=>setMaxVal(e.target.value)}/>
              <button type="button" className="btn btn-ghost btn-xs" onClick={()=>stepMax(1)} disabled={saving}>+</button>
              <span style={{fontSize:13,color:"var(--text3)"}}>%</span>
            </div>
          ):(
            <div style={{fontSize:20,fontWeight:800,color:"var(--text2)",fontFamily:"Rajdhani,sans-serif"}}>{maxDiscountPct>0?`${maxDiscountPct}%`:ts("No limit")}</div>
          )}
          <div style={{fontSize:10,color:"var(--text3)",marginTop:1}}>
            {ts("Only affects your own catalogue")}{shopWideCap>0?tsf(" · shop ceiling {0}%", shopWideCap):""}
          </div>
        </div>
      </div>
      <div style={{fontSize:11,color:"var(--text3)",marginTop:8}}>
        {discountPct>0?ts("Applied automatically for customers who sign up through your catalogue link"):ts("No discount set — customers pay full price")}
      </div>
      {editing&&(
        <div style={{display:"flex",gap:8,marginTop:10}}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={()=>setEditing(false)} disabled={saving}>{ts("Cancel")}</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={save} disabled={saving}>{saving?ts("Saving…"):ts("💾 Save")}</button>
          {discountPct>0&&<button type="button" className="btn btn-ghost btn-sm" onClick={remove} disabled={saving}>{ts("Remove discount")}</button>}
        </div>
      )}
    </div>
  );
}

function PartRow({p, code, name, lastEdit, readOnly, priceChanged, onClick, onPrintLabel, onEditDetails, onEditFitments, fitCount=0, bulkMode=false, selected=false, selectable=true}) {
  const indent = bulkMode?96:76; // aligns footer/cost rows under the title, past the checkbox + photo
  return (
    <div className={onClick?"card card-hover":"card"} style={{padding:14,display:"flex",flexDirection:"column",gap:10,
      cursor:onClick?"pointer":"default",opacity:bulkMode&&!selectable?.5:1,
      border:selected?"1.5px solid var(--accent)":(priceChanged?"1px solid rgba(96,165,250,.5)":undefined),
      background:selected?"rgba(255,122,46,.06)":(priceChanged?"rgba(96,165,250,.05)":undefined)}}
      onClick={onClick}>
      <div style={{display:"flex",gap:12,alignItems:"flex-start"}}>
        {bulkMode&&(
          <input type="checkbox" checked={selected} disabled={!selectable} readOnly style={{width:20,height:20,flexShrink:0,marginTop:22,cursor:selectable?"pointer":"not-allowed"}}/>
        )}
        <div style={{width:64,height:64,borderRadius:8,overflow:"hidden",background:"var(--surface2)",flexShrink:0,display:"flex",alignItems:"center",justifyContent:"center"}}>
          {p.image_url
            ? <img src={toImgUrl(p.image_url)} alt="" style={{width:"100%",height:"100%",objectFit:"contain"}} onError={e=>e.target.style.display="none"}/>
            : <span style={{fontSize:26,opacity:.3}}>🖼</span>}
        </div>
        <div style={{flex:1,minWidth:0}}>
          <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
            <span style={{fontFamily:"DM Mono,monospace",fontWeight:700,fontSize:14,wordBreak:"break-all"}}>{code}</span>
            {readOnly&&<span title={ts("Managed by admin")} style={{fontSize:12,opacity:.6,flexShrink:0}}>🔒</span>}
            {priceChanged&&<span style={{fontSize:10,fontWeight:700,color:"var(--blue)",flexShrink:0,whiteSpace:"nowrap"}}>{ts("🔔 UPDATED")}</span>}
          </div>
          <div style={{fontSize:15,fontWeight:600,color:"var(--text)",marginTop:2,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{name}</div>
          {(p.make||p.model)&&<div style={{fontSize:12,color:"var(--text3)",marginTop:3}}>{[p.make,p.model,p.year_range].filter(Boolean).join(" · ")}{fitCount>0&&<span> · +{fitCount} {ts("more fit")}{fitCount!==1?"s":""}</span>}</div>}
          <PartTags p={p}/>
          {lastEdit&&<div style={{fontSize:11,color:"var(--text3)",marginTop:4}}>✏️ {ts("Last edited by")} <strong style={{color:"var(--text2)"}}>{lastEdit.changed_by||"—"}</strong> · {fmtDT(lastEdit.created_at)}</div>}
        </div>
      </div>

      {readOnly&&(
        <div style={{fontSize:12,color:"var(--text3)",display:"flex",gap:14,flexWrap:"wrap",paddingLeft:indent}}>
          <span>{ts("Your cost:")} <strong style={{color:"var(--text2)"}}>{p._supplierPrice?fmtAmt(p._supplierPrice):ts("not set")}</strong></span>
          {p._suggestedPrice&&<span>{ts("Suggested retail:")} <strong style={{color:"var(--text2)"}}>{fmtAmt(p._suggestedPrice)}</strong></span>}
        </div>
      )}

      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,flexWrap:"wrap",paddingLeft:indent,borderTop:"1px solid var(--border)",paddingTop:9}}>
        <div style={{display:"flex",alignItems:"baseline",gap:10}}>
          {p.price
            ? <span style={{fontWeight:700,color:"var(--accent)",fontFamily:"Rajdhani,sans-serif",fontSize:19}}>{fmtAmt(p.price)}</span>
            : <span className="badge" style={{background:"rgba(251,191,36,.12)",color:"var(--yellow)",fontSize:12}}>{ts("⏳ Awaiting pricing")}</span>}
          <span style={{fontSize:12,color:"var(--text3)"}}>{ts("Stock:")} {p.stock??0}</span>
        </div>
        <div style={{display:"flex",gap:6}}>
          {onEditDetails&&(
            <button type="button" title={ts("Edit name / OE number")} className="btn btn-ghost btn-xs" style={{fontSize:13}}
              onClick={e=>{e.stopPropagation();onEditDetails();}}>{ts("✏️ Edit")}</button>
          )}
          {onEditFitments&&(
            <button type="button" title={ts("Vehicle fits")} className="btn btn-ghost btn-xs" style={{fontSize:13}}
              onClick={e=>{e.stopPropagation();onEditFitments();}}>{ts("🚗 Fits")}{fitCount>0?` (${fitCount})`:""}</button>
          )}
          {onPrintLabel&&(
            <button type="button" title={ts("Print part label")} className="btn btn-ghost btn-xs" style={{fontSize:13}}
              onClick={e=>{e.stopPropagation();onPrintLabel();}}>{ts("🏷️ Label")}</button>
          )}
        </div>
      </div>
    </div>
  );
}

function SupplierCostPriceModal({part, supplierMarginOptions=null, onPhotosAutosaved, onSave, onClose}) {
  const marginOptions=resolveMarginOptions({supplierOptions:supplierMarginOptions,category:part.category});
  const [price, setPrice] = useState(part._supplierPrice ?? "");
  const [suggestedPrice, setSuggestedPrice] = useState(part._suggestedPrice ?? null);
  const [imageUrl, setImageUrl] = useState(part.image_url ?? "");
  const [photos, setPhotos] = useState(()=>parseJsonArray(part.photos));
  const [lightbox, setLightbox] = useState(null); // {idx} — urls built from imageUrl + photos
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  useEffect(()=>{
    if(!part?.id) return;
    let cancelled=false;
    api.fresh("part_price_history",`part_id=eq.${part.id}&select=*&order=created_at.desc&limit=20`).then(r=>{
      if(!cancelled&&Array.isArray(r)) setHistory(r);
    }).catch(()=>{});
    return ()=>{cancelled=true;};
  },[part?.id]);
  return (
    <Overlay onClose={onClose}>
      <MHead title={ts("Update Your Cost Price")} sub={`${part.sku} — ${part.name}`} onClose={onClose}/>
      <div style={{fontSize:12,color:"var(--text3)",marginBottom:14}}>
        {ts("Your cost price is just your own reference — it doesn't change what customers see. The suggested retail price below is a hint for admin to consider when they set the live selling price.")}
      </div>
      <FD>
        <FL label={ts("Your Cost Price")}/>
        <input className="inp" type="number" min="0" step="0.01" autoFocus value={price} onChange={e=>{setPrice(e.target.value);setSuggestedPrice(null);}} placeholder="0"/>
        {+price>0&&(
          <div style={{display:"flex",gap:5,flexWrap:"wrap",marginTop:6}}>
            {marginOptions.map(m=>{
              const suggested=suggestPriceAt(price,m);
              const active=suggestedPrice===suggested;
              return (
                <button key={m} type="button" onClick={()=>setSuggestedPrice(suggested)}
                  style={{fontSize:11,padding:"3px 9px",borderRadius:99,cursor:"pointer",fontWeight:600,
                    background:active?"var(--accent)":"var(--surface2)",
                    color:active?"#fff":"var(--text2)",
                    border:`1px solid ${active?"var(--accent)":"var(--border)"}`}}>
                  {m}%: {C()}{suggested.toLocaleString()}
                </button>
              );
            })}
          </div>
        )}
        {suggestedPrice!=null&&(
          <div style={{marginTop:10,padding:"10px 14px",borderRadius:10,background:"rgba(255,122,46,.08)",border:"1px solid rgba(255,122,46,.3)",display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}>
            <span style={{fontSize:12,fontWeight:600,color:"var(--text2)"}}>{ts("Suggested retail price for admin to review")}</span>
            <span style={{fontSize:22,fontWeight:800,color:"var(--accent)",fontFamily:"Rajdhani,sans-serif"}}>{C()}{suggestedPrice.toLocaleString()}</span>
          </div>
        )}
      </FD>

      <FD>
        <FL label={ts("Photo")}/>
        <PartPhotoUploader imageUrl={imageUrl} onChange={setImageUrl} sku={part.sku} t={{}} bucket="cars_parts"/>
        <ExtraPhotosStrip photos={photos} onChange={setPhotos} sku={part.sku}
          autosave={async newPhotos=>{const r=await api.patch("parts","id",part.id,{photos:newPhotos});onPhotosAutosaved?.(part,newPhotos);return r;}}
          onOpenLightbox={i=>setLightbox({idx:imageUrl?i+1:i})}
          onMakeCover={extraIdx=>{
            const newCover=photos[extraIdx];
            if(!newCover) return;
            setPhotos([...(imageUrl?[imageUrl]:[]), ...photos.filter((_,i)=>i!==extraIdx)]);
            setImageUrl(newCover);
          }}/>
        {lightbox&&(
          <ImgLightbox urls={[imageUrl,...photos].filter(Boolean)} startIdx={lightbox.idx} onClose={()=>setLightbox(null)}/>
        )}
      </FD>

      <div style={{marginBottom:14}}>
        <button type="button" onClick={()=>setHistoryOpen(v=>!v)}
          style={{background:"none",border:"none",cursor:"pointer",padding:0,fontSize:12,color:"var(--text3)",display:"flex",alignItems:"center",gap:5}}>
          {ts("📜 Price History")} {history.length>0?`(${history.length})`:""} {historyOpen?"▲":"▼"}
        </button>
        {historyOpen&&(
          history.length===0
            ? <div style={{fontSize:12,color:"var(--text3)",marginTop:8}}>{ts("No price changes recorded yet.")}</div>
            : (
              <div style={{marginTop:8,border:"1px solid var(--border)",borderRadius:8,overflow:"hidden"}}>
                {history.map(h=>(
                  <div key={h.id} style={{padding:"8px 12px",borderBottom:"1px solid var(--border)",fontSize:12,display:"flex",justifyContent:"space-between",gap:10,flexWrap:"wrap"}}>
                    <div>
                      {h.old_price!=null&&h.new_price!=null&&+h.old_price!==+h.new_price&&(
                        <div>{ts("Selling:")} {fmtAmt(h.old_price)} → <strong>{fmtAmt(h.new_price)}</strong></div>
                      )}
                      {h.old_cost_price!=null&&h.new_cost_price!=null&&+h.old_cost_price!==+h.new_cost_price&&(
                        <div style={{color:"var(--text2)"}}>{ts("Cost:")} {fmtAmt(h.old_cost_price)} → <strong>{fmtAmt(h.new_cost_price)}</strong></div>
                      )}
                      <div style={{color:"var(--text3)",fontSize:11,marginTop:2}}>
                        {h.source==="supplier_cost_update"?ts("🏭 Your update"):ts("✏️ Admin update")}
                      </div>
                    </div>
                    <div style={{color:"var(--text3)",fontSize:11,whiteSpace:"nowrap"}}>{fmtDT(h.created_at)}</div>
                  </div>
                ))}
              </div>
            )
        )}
      </div>

      <div style={{display:"flex",gap:10}}>
        <button className="btn btn-ghost" style={{flex:1}} onClick={onClose}>{ts("Cancel")}</button>
        <button className="btn btn-primary" style={{flex:2}} disabled={saving||price===""}
          onClick={async()=>{setSaving(true);await onSave({price:+price,suggestedPrice,imageUrl,photos});setSaving(false);}}>
          {saving?ts("Saving…"):ts("Save")}
        </button>
      </div>
    </Overlay>
  );
}

function SupplierPartModal({part, supplierCode, supplierMarginOptions=null, ownParts=[], onSave, onDelete, onClose}) {
  const isEdit=!!part?.id;
  const [f,setF]=useState(isEdit?{
    id:part.id, part_code:part.part_code||"", name:part.name||"", chinese_desc:part.chinese_desc||"",
    category:part.category||"", cost_price:part.cost_price??"", stock:part.stock??0,
    image_url:part.image_url||"", make:part.make||"", model:part.model||"",
    year_range:part.year_range||"", oe_number:part.oe_number||"", suggested_price:part.suggested_price??"",
    photos:parseJsonArray(part.photos),
    part_condition:part.part_condition||"", grade:part.grade||"", colour:part.colour||"",
  }:{part_code:"",name:"",chinese_desc:"",category:"",cost_price:"",stock:0,image_url:"",make:"",model:"",year_range:"",oe_number:"",suggested_price:"",photos:[],part_condition:"",grade:"",colour:""});
  const s=(k,v)=>setF(p=>({...p,[k]:v}));
  const canSave=f.part_code.trim()&&f.name.trim();
  const [lightbox,setLightbox]=useState(null); // {idx} — urls built from f.image_url + f.photos
  const [saving,setSaving]=useState(false);
  const [selectedOeTok,setSelectedOeTok]=useState("");
  const marginOptions=resolveMarginOptions({supplierOptions:supplierMarginOptions,category:f.category});
  // "+" next to Category: a supplier can type their own category. It is saved on this part only
  // (the shop-wide list in Settings is untouched) and then shows up in this dropdown for their other parts too.
  const [addingCat,setAddingCat]=useState(false);
  const [newCat,setNewCat]=useState("");
  const categoryOptions=[...new Set([...getCategories(),...ownParts.map(p=>(p.category||"").trim()).filter(Boolean),...(f.category?[f.category]:[])])];
  const commitNewCat=()=>{const c=newCat.trim();if(!c)return;s("category",c);setAddingCat(false);};
  // Same OE number typed onto two different part codes usually means an
  // accidental duplicate listing — catch it as soon as the modal opens/changes,
  // not after it's already been saved and is sitting in stock twice.
  const oeDuplicates=f.oe_number.trim()
    ? ownParts.filter(p=>p.id!==f.id && (p.oe_number||"").trim().toUpperCase()===f.oe_number.trim().toUpperCase())
    : [];

  return (
    <Overlay onClose={onClose}>
      <MHead title={isEdit?ts("Edit Part"):ts("Add Part")} onClose={onClose}/>

      <FD>
        <FL label={tsf("Part Code * — will show as {0}-{1}", supplierCode, f.part_code.trim()||"…")}/>
        <input className="inp" style={{fontFamily:"DM Mono,monospace"}} value={f.part_code}
          onChange={e=>s("part_code",e.target.value.toUpperCase().replace(/\s+/g,""))} placeholder="e.g. A1679066909R"/>
      </FD>
      <FD><FL label={ts("Name *")}/><input className="inp" value={f.name} onChange={e=>s("name",e.target.value)} placeholder={ts("e.g. Head Lamp LED Right Side")}/></FD>
      <FD><FL label={ts("Chinese Description")}/><input className="inp" value={f.chinese_desc} onChange={e=>s("chinese_desc",e.target.value)}/></FD>

      <FG cols="1fr 1fr 1fr">
        <div><FL label={ts("Make")}/><input className="inp" value={f.make} onChange={e=>s("make",e.target.value)} placeholder={ts("BMW")}/></div>
        <div><FL label={ts("Model")}/><input className="inp" value={f.model} onChange={e=>s("model",e.target.value)} placeholder="X3"/></div>
        <div><FL label={ts("Year")}/><input className="inp" value={f.year_range} onChange={e=>s("year_range",e.target.value)} placeholder="2021-2024"/></div>
      </FG>

      <FG cols="1fr 1fr 1fr">
        <div><FL label={ts("Condition")}/>
          <select className="inp" value={f.part_condition} onChange={e=>s("part_condition",e.target.value)}>
            <option value="">{ts("— none —")}</option>
            {PART_CONDITIONS.map(([v,l])=><option key={v} value={v}>{ts(l)}</option>)}
          </select>
        </div>
        <div><FL label={ts("Grade")}/>
          <select className="inp" value={f.grade} onChange={e=>s("grade",e.target.value)}>
            <option value="">{ts("— none —")}</option>
            {PART_GRADES.map(([v,l])=><option key={v} value={v}>{ts(l)}</option>)}
          </select>
        </div>
        <div><FL label={ts("Colour")}/>
          <input className="inp" list="sp-colours" value={f.colour} onChange={e=>s("colour",e.target.value)} placeholder={ts("e.g. Pearl White")}/>
          <datalist id="sp-colours">{["White","Black","Silver","Grey","Red","Blue","Green","Yellow","Orange","Brown","Gold","Beige"].map(c=><option key={c} value={c}/>)}</datalist>
        </div>
      </FG>

      {isEdit&&(
        <div style={{fontSize:11,color:"var(--text3)",marginTop:-8,marginBottom:14}}>
          {ts("More fitment vehicles can be linked from the part's \"🚗 Fits\" button once saved.")}
        </div>
      )}

      <FG>
        <div>
          <FL label={ts("OE Number")}/>
          <input className="inp" value={f.oe_number} onChange={e=>s("oe_number",e.target.value)}/>
          {oeDuplicates.length>0&&(
            <div style={{marginTop:6,padding:"8px 10px",borderRadius:8,background:"rgba(248,113,113,.1)",border:"1px solid rgba(248,113,113,.35)",fontSize:12,color:"var(--red)"}}>
              {ts("⚠️ This OE Number is already on")} {oeDuplicates.length} {ts("other part")}{oeDuplicates.length>1?"s":""} {ts("in your inventory:")}
              {oeDuplicates.map(p=><div key={p.id} style={{marginTop:3,fontWeight:600}}>{p.name} <span style={{fontFamily:"DM Mono,monospace",fontWeight:400}}>({supplierCode}-{p.part_code})</span></div>)}
            </div>
          )}
          {f.oe_number&&(()=>{
            const oeTokens=f.oe_number.split(/[\s,;]+/).filter(Boolean);
            const activeTok=oeTokens.includes(selectedOeTok)?selectedOeTok:oeTokens[0];
            const sites=[
              {label:"SpareTO",color:"#e65c00",url:v=>`https://spareto.com/products?utf8=%E2%9C%93&keywords=${encodeURIComponent(v)}`},
              {label:"Alibaba",color:"#1d4ed8",url:v=>`https://www.alibaba.com/trade/search?SearchText=${encodeURIComponent(v)}`},
              {label:"RRR.lt",color:"#059669",url:v=>`https://rrr.lt/en/search?exact=1&q=${encodeURIComponent(v)}`},
              {label:"eBay",color:"#e53238",url:v=>`https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(v)}`},
              {label:"Google",color:"var(--blue)",url:v=>`https://www.google.com/search?q=${encodeURIComponent(v)}`},
            ];
            return (
              <div style={{display:"flex",flexWrap:"wrap",gap:6,alignItems:"center",marginTop:6,padding:"8px 10px",background:"var(--surface2)",border:"1px solid var(--border)",borderRadius:8}}>
                <span style={{fontSize:11,fontWeight:700,color:"var(--text3)",flexShrink:0}}>{ts("🔍 Search")}</span>
                {oeTokens.length>1&&(
                  <select className="inp" style={{width:"auto",fontSize:11,fontWeight:700,padding:"4px 8px"}}
                    value={activeTok} onChange={e=>setSelectedOeTok(e.target.value)}>
                    {oeTokens.map((tok,i)=>(<option key={i} value={tok}>{tok}</option>))}
                  </select>
                )}
                <span style={{fontSize:11,color:"var(--text3)",flexShrink:0}}>{ts("on:")}</span>
                {sites.map(site=>(
                  <button key={site.label} type="button"
                    onClick={()=>window.open(site.url(activeTok),"_blank","noopener,noreferrer")}
                    style={{fontSize:11,fontWeight:700,padding:"4px 11px",borderRadius:99,cursor:"pointer",
                      background:`color-mix(in srgb, ${site.color} 14%, transparent)`,
                      color:site.color, border:`1px solid color-mix(in srgb, ${site.color} 35%, transparent)`}}>
                    {site.label}
                  </button>
                ))}
              </div>
            );
          })()}
        </div>
        <div>
          <FL label={ts("Category")}/>
          {addingCat?(
            <div style={{display:"flex",gap:6}}>
              <input className="inp" autoFocus style={{flex:1,minWidth:0}} value={newCat} placeholder={ts("New category name")}
                onChange={e=>setNewCat(e.target.value)}
                onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();commitNewCat();}else if(e.key==="Escape")setAddingCat(false);}}/>
              <button type="button" className="btn btn-primary btn-sm" disabled={!newCat.trim()} onClick={commitNewCat}>{ts("Add")}</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={()=>setAddingCat(false)}>✕</button>
            </div>
          ):(
            <div style={{display:"flex",gap:6}}>
              <select className="inp" style={{flex:1,minWidth:0}} value={f.category} onChange={e=>s("category",e.target.value)}>
                <option value="">{ts("— Select —")}</option>
                {categoryOptions.map(c=><option key={c} value={c}>{c}</option>)}
              </select>
              <button type="button" className="btn btn-ghost btn-sm" title={ts("Add a new category")} style={{fontSize:18,fontWeight:700,padding:"0 12px"}} onClick={()=>{setNewCat("");setAddingCat(true);}}>+</button>
            </div>
          )}
        </div>
      </FG>
      <FG>
        <div>
          <FL label={ts("Your Cost Price")}/>
          <input className="inp" type="number" value={f.cost_price} onChange={e=>s("cost_price",e.target.value)} placeholder="0"/>
          {+f.cost_price>0&&(
            <div style={{display:"flex",gap:5,flexWrap:"wrap",marginTop:6}}>
              {marginOptions.map(m=>{
                const suggested=suggestPriceAt(f.cost_price,m);
                const active=+f.suggested_price===suggested;
                return (
                  <button key={m} type="button" onClick={()=>s("suggested_price",suggested)}
                    style={{fontSize:11,padding:"3px 9px",borderRadius:99,cursor:"pointer",fontWeight:600,
                      background:active?"var(--accent)":"var(--surface2)",
                      color:active?"#fff":"var(--text2)",
                      border:`1px solid ${active?"var(--accent)":"var(--border)"}`}}>
                    {m}%: {C()}{suggested.toLocaleString()}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <div><FL label={ts("Stock")}/><input className="inp" type="number" value={f.stock} onChange={e=>s("stock",+e.target.value||0)}/></div>
      </FG>
      {+f.suggested_price>0&&(
        <div style={{marginTop:-4,marginBottom:14,padding:"10px 14px",borderRadius:10,background:"rgba(255,122,46,.08)",border:"1px solid rgba(255,122,46,.3)",display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}>
          <span style={{fontSize:12,fontWeight:600,color:"var(--text2)"}}>{ts("Suggested retail price for admin to review")}</span>
          <span style={{fontSize:22,fontWeight:800,color:"var(--accent)",fontFamily:"Rajdhani,sans-serif"}}>{C()}{(+f.suggested_price).toLocaleString()}</span>
        </div>
      )}

      <FD>
        <FL label={ts("Photo")}/>
        <PartPhotoUploader imageUrl={f.image_url} onChange={url=>s("image_url",url)} sku={`${supplierCode}-${f.part_code||"part"}`} t={{}} bucket="cars_parts"/>
        <ExtraPhotosStrip photos={f.photos} onChange={photos=>s("photos",photos)} sku={`${supplierCode}-${f.part_code||"part"}`}
          autosave={isEdit?(newPhotos=>api.patch("supplier_parts","id",f.id,{photos:newPhotos})):undefined}
          onOpenLightbox={i=>setLightbox({idx:f.image_url?i+1:i})}
          onMakeCover={extraIdx=>{
            const newCover=f.photos[extraIdx];
            if(!newCover) return;
            setF(p=>({...p, image_url:newCover, photos:[...(p.image_url?[p.image_url]:[]), ...p.photos.filter((_,i)=>i!==extraIdx)]}));
          }}/>
        {lightbox&&(
          <ImgLightbox urls={[f.image_url,...f.photos].filter(Boolean)} startIdx={lightbox.idx} onClose={()=>setLightbox(null)}/>
        )}
      </FD>

      {isEdit&&(
        <div style={{marginBottom:14,padding:"10px 14px",borderRadius:8,fontSize:12,
          background:part.price?"rgba(52,211,153,.08)":"rgba(251,191,36,.08)",
          border:`1px solid ${part.price?"rgba(52,211,153,.3)":"rgba(251,191,36,.3)"}`,
          color:part.price?"var(--green)":"var(--yellow)"}}>
          {part.price
            ? tsf("✅ Live — customers see this at {0}", fmtAmt(part.price))
            : ts("⏳ Awaiting pricing — not visible to customers until priced")}
        </div>
      )}

      <div style={{display:"flex",gap:10}}>
        {onDelete&&<button className="btn btn-ghost" style={{color:"var(--red)",borderColor:"rgba(239,68,68,.3)"}}
          onClick={()=>{if(window.confirm(`Delete ${supplierCode}-${f.part_code}?`)) onDelete();}}>🗑</button>}
        <button className="btn btn-ghost" style={{flex:1}} onClick={onClose}>{ts("Cancel")}</button>
        <button className="btn btn-primary" style={{flex:2}} disabled={!canSave||saving} onClick={async()=>{setSaving(true);try{await onSave(f);}finally{setSaving(false);}}}>{saving?ts("Saving…"):ts("Save")}</button>
      </div>
    </Overlay>
  );
}

// ═══════════════════════════════════════════════════════════════
// ADMIN: SUPPLIER PRICING — set the customer-facing price/markup on parts
// suppliers have self-added (across every supplier). A part stays invisible
// to customers until it has a price here.
// ═══════════════════════════════════════════════════════════════
export function SupplierPricingPage({allParts=[], suppliers=[], onSetPrice, costUpdates=[], onDismissCostUpdate, onGoToPart, onBulkApproveCostUpdates, onRefresh}) {
  const [filter, setFilter] = useState(costUpdates.length?"costUpdates":"pending"); // "pending" | "all" | "costUpdates"
  const supName=(id)=>suppliers.find(s=>String(s.id)===String(id))?.name||`#${id}`;
  const supCode=(id)=>{const s=suppliers.find(s=>String(s.id)===String(id));return s?.code||s?.name||"";};
  const rows=filter==="pending"?allParts.filter(p=>!p.price):allParts;
  const [drafts, setDrafts] = useState({}); // {id: draftPriceString}
  const [selectedCostUpdates, setSelectedCostUpdates] = useState(new Set());
  const [approving, setApproving] = useState(false);
  const toggleCostUpdateSelect=(id)=>setSelectedCostUpdates(prev=>{const n=new Set(prev); n.has(id)?n.delete(id):n.add(id); return n;});
  // Which supplier's cost updates to work through — "__all__" or one supplier at a
  // time, so admin can bulk-approve just one supplier's batch, or go row by row.
  const [costUpdateSupplier, setCostUpdateSupplier] = useState("__all__");
  const costUpdateSupplierOptions=[...new Set(costUpdates.map(l=>String(l.supplier_id)))]
    .map(id=>({id,name:supName(id),count:costUpdates.filter(l=>String(l.supplier_id)===id).length}))
    .sort((a,b)=>a.name.localeCompare(b.name));
  const visibleCostUpdates=costUpdateSupplier==="__all__"?costUpdates:costUpdates.filter(l=>String(l.supplier_id)===costUpdateSupplier);

  return (
    <div className="fu">
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:16}}>
        <div>
          <h1 style={{fontSize:20,fontWeight:700}}>{ts("💰 Supplier Pricing")}</h1>
          <p style={{color:"var(--text3)",fontSize:13,marginTop:3}}>{allParts.filter(p=>!p.price).length} {ts("awaiting pricing ·")} {costUpdates.length} {ts("cost update")}{costUpdates.length!==1?"s":""} {ts("to review")}</p>
        </div>
        {onRefresh&&<button className="btn btn-ghost btn-sm" onClick={onRefresh}>{ts("↺ Refresh")}</button>}
      </div>

      <div style={{display:"flex",borderBottom:"1px solid var(--border)",marginBottom:16}}>
        {[["costUpdates",`Cost Updates (${costUpdates.length})`],["pending","Awaiting Pricing"],["all","All Self-Added"]].map(([id,lb])=>(
          <button key={id} className={`auth-tab ${filter===id?"on":""}`} onClick={()=>setFilter(id)}>{lb}</button>
        ))}
      </div>

      {filter==="costUpdates"&&(
        costUpdates.length===0 ? (
          <div className="card" style={{padding:44,textAlign:"center",color:"var(--text3)"}}>{ts("No cost price updates waiting on review 🎉")}</div>
        ) : (
          <div style={{display:"flex",flexDirection:"column",gap:8}}>
            <div style={{fontSize:12,color:"var(--text3)",marginBottom:2}}>{ts("Suppliers updated their cost on these parts — check if the selling price still makes sense.")}</div>
            {costUpdateSupplierOptions.length>1&&(
              <div style={{marginBottom:2}}>
                <select className="inp" style={{width:"auto",minWidth:220}} value={costUpdateSupplier}
                  onChange={e=>{setCostUpdateSupplier(e.target.value);setSelectedCostUpdates(new Set());}}>
                  <option value="__all__">{ts("All Suppliers (")}{costUpdates.length})</option>
                  {costUpdateSupplierOptions.map(s=>(
                    <option key={s.id} value={s.id}>{s.name} ({s.count})</option>
                  ))}
                </select>
              </div>
            )}
            {onBulkApproveCostUpdates&&(
              <div className="card" style={{padding:"10px 14px",display:"flex",alignItems:"center",gap:10,flexWrap:"wrap",marginBottom:2}}>
                <div style={{fontSize:13,fontWeight:700}}>{selectedCostUpdates.size} {ts("selected")}</div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={()=>setSelectedCostUpdates(new Set(visibleCostUpdates.map(l=>l.id)))}>{ts("Select All (")}{visibleCostUpdates.length})</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={()=>setSelectedCostUpdates(new Set())} disabled={!selectedCostUpdates.size}>{ts("Clear")}</button>
                <div style={{flex:1,minWidth:8}}/>
                <button type="button" className="btn btn-primary btn-sm" disabled={!selectedCostUpdates.size||approving}
                  onClick={async()=>{
                    setApproving(true);
                    const links=costUpdates.filter(l=>selectedCostUpdates.has(l.id));
                    await onBulkApproveCostUpdates(links);
                    setApproving(false);
                    setSelectedCostUpdates(new Set());
                  }}>
                  {approving?ts("Approving…"):tsf("✅ Approve {0} Selected", selectedCostUpdates.size||"")}
                </button>
              </div>
            )}
            {visibleCostUpdates.length===0&&(
              <div className="card" style={{padding:32,textAlign:"center",color:"var(--text3)"}}>{ts("No cost updates from this supplier.")}</div>
            )}
            {visibleCostUpdates.map(l=>(
              <div key={l.id} className="card" style={{padding:14,display:"flex",gap:12,alignItems:"center"}}>
                {onBulkApproveCostUpdates&&(
                  <input type="checkbox" checked={selectedCostUpdates.has(l.id)} onChange={()=>toggleCostUpdateSelect(l.id)} style={{width:18,height:18,flexShrink:0,cursor:"pointer"}}/>
                )}
                <div style={{width:48,height:48,borderRadius:6,overflow:"hidden",background:"var(--surface2)",flexShrink:0,display:"flex",alignItems:"center",justifyContent:"center"}}>
                  {l._part?.image_url
                    ? <img src={toImgUrl(l._part.image_url)} alt="" style={{width:"100%",height:"100%",objectFit:"contain"}} onError={e=>e.target.style.display="none"}/>
                    : <span style={{fontSize:18,opacity:.3}}>🖼</span>}
                </div>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontFamily:"DM Mono,monospace",fontWeight:700,fontSize:13}}>{l._part?.sku||`#${l.part_id}`}</div>
                  <div style={{fontSize:13,color:"var(--text2)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{l._part?.name||"—"}</div>
                  <div style={{fontSize:11,color:"var(--text3)",marginTop:2}}>{supName(l.supplier_id)}</div>
                </div>
                <div style={{fontSize:12,color:"var(--text3)",textAlign:"right",flexShrink:0}}>
                  {ts("Selling price")}<br/><strong style={{color:"var(--text2)"}}>{l._part?.price?fmtAmt(l._part.price):"—"}</strong>
                </div>
                <div style={{fontSize:12,color:"var(--blue)",textAlign:"right",flexShrink:0}}>
                  {ts("New supplier cost")}<br/><strong>{l.supplier_price?fmtAmt(l.supplier_price):"—"}</strong>
                </div>
                {l.suggested_price&&(
                  <div style={{fontSize:12,color:"var(--green)",textAlign:"right",flexShrink:0}}>
                    {ts("Supplier suggests")}<br/><strong>{fmtAmt(l.suggested_price)}</strong>
                  </div>
                )}
                <div style={{display:"flex",flexDirection:"column",gap:6,flexShrink:0}}>
                  {onGoToPart&&<button className="btn btn-primary btn-sm" onClick={()=>onGoToPart(l)}>{ts("✏️ Update Price")}</button>}
                  <button className="btn btn-ghost btn-sm" onClick={()=>onDismissCostUpdate(l.id)}>{ts("Dismiss")}</button>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {(filter==="pending"||filter==="all")&&(
        rows.length===0 ? (
          <div className="card" style={{padding:44,textAlign:"center",color:"var(--text3)"}}>
            {filter==="pending"?ts("Nothing waiting on a price 🎉"):ts("No supplier-added parts yet.")}
          </div>
        ) : (
          <div style={{display:"flex",flexDirection:"column",gap:8}}>
            {rows.map(p=>(
              <div key={p.id} className="card" style={{padding:14,display:"flex",gap:12,alignItems:"center"}}>
                <div style={{width:48,height:48,borderRadius:6,overflow:"hidden",background:"var(--surface2)",flexShrink:0,display:"flex",alignItems:"center",justifyContent:"center"}}>
                  {p.image_url
                    ? <img src={toImgUrl(p.image_url)} alt="" style={{width:"100%",height:"100%",objectFit:"contain"}} onError={e=>e.target.style.display="none"}/>
                    : <span style={{fontSize:18,opacity:.3}}>🖼</span>}
                </div>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontFamily:"DM Mono,monospace",fontWeight:700,fontSize:13}}>{supCode(p.supplier_id)}-{p.part_code}</div>
                  <div style={{fontSize:13,color:"var(--text2)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.name}</div>
                  <div style={{fontSize:11,color:"var(--text3)",marginTop:2}}>{supName(p.supplier_id)}{(p.make||p.model)?` · ${[p.make,p.model,p.year_range].filter(Boolean).join(" ")}`:""}</div>
                </div>
                <div style={{fontSize:12,color:"var(--text3)",textAlign:"right",flexShrink:0}}>
                  {ts("Cost")}<br/><strong style={{color:"var(--text2)"}}>{p.cost_price?fmtAmt(p.cost_price):"—"}</strong>
                  {p.suggested_price&&<div style={{color:"var(--green)",marginTop:2}}>{ts("Suggests:")} <strong>{fmtAmt(p.suggested_price)}</strong></div>}
                </div>
                <div style={{display:"flex",alignItems:"center",gap:6,flexShrink:0}}>
                  <input className="inp" type="number" style={{width:100}} placeholder={ts("Set price")}
                    value={drafts[p.id]??p.price??p.suggested_price??""}
                    onChange={e=>setDrafts(d=>({...d,[p.id]:e.target.value}))}/>
                  <button className="btn btn-primary btn-sm"
                    disabled={!String(drafts[p.id]??p.price??p.suggested_price??"").trim()}
                    onClick={()=>onSetPrice(p.id,+(drafts[p.id]??p.price??p.suggested_price)||0)}>
                    {p.price?ts("Update"):ts("Set Live")}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// SUPPLIER: MY QUERIES — customer questions against either this supplier's own
// self-added parts (matched via supplier_part_id, looked up in selfParts) or
// existing-catalogue parts they're linked to (matched via part_id, looked up
// in existingParts) — resolved live from already-loaded state rather than a
// submission-time snapshot, so image/OE/make/model/year always reflect the
// current part and work for queries submitted before this lookup existed.
// ═══════════════════════════════════════════════════════════════
export function SupplierQueriesPage({queries=[], existingParts=[], selfParts=[], onReply, onRefresh}) {
  const [replying, setReplying] = useState(null); // query row being replied to
  const resolvePart=(q)=>{
    if(q.part_id) return existingParts.find(p=>String(p.id)===String(q.part_id))||null;
    if(q.supplier_part_id) return selfParts.find(p=>String(p.id)===String(q.supplier_part_id))||null;
    return null;
  };

  return (
    <div className="fu">
      {replying&&<SupplierQueryReplyModal query={replying} part={resolvePart(replying)}
        onReply={async(id,data)=>{await onReply(id,data);setReplying(null);}}
        onClose={()=>setReplying(null)}/>}

      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:20}}>
        <div>
          <h1 style={{fontSize:20,fontWeight:700}}>{ts("💬 My Queries")}</h1>
          <p style={{color:"var(--text3)",fontSize:13,marginTop:3}}>{queries.filter(q=>q.status==="pending").length} {ts("pending ·")} {queries.length} {ts("total")}</p>
        </div>
        {onRefresh&&<button className="btn btn-ghost btn-sm" onClick={onRefresh}>{ts("↺ Refresh")}</button>}
      </div>

      {queries.length===0 ? (
        <div className="card" style={{padding:44,textAlign:"center",color:"var(--text3)"}}>{ts("No queries yet.")}</div>
      ) : (
        <div style={{display:"flex",flexDirection:"column",gap:8}}>
          {queries.map(q=>{
            const p=resolvePart(q);
            const img=p?.image_url||q.part_image;
            return (
            <div key={q.id} className="card card-hover" style={{padding:14,cursor:"pointer",display:"flex",gap:12,alignItems:"flex-start"}} onClick={()=>setReplying(q)}>
              <div style={{width:44,height:44,borderRadius:6,overflow:"hidden",background:"var(--surface2)",flexShrink:0,display:"flex",alignItems:"center",justifyContent:"center"}}>
                {img
                  ? <img src={toImgUrl(img)} alt="" style={{width:"100%",height:"100%",objectFit:"contain"}} onError={e=>e.target.style.display="none"}/>
                  : <span style={{fontSize:18,opacity:.3}}>🖼</span>}
              </div>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:10,flex:1,minWidth:0}}>
                <div style={{minWidth:0}}>
                  <div style={{fontWeight:700,fontSize:14}}>{q.part_name}</div>
                  {q.part_sku&&<div style={{fontSize:12,color:"var(--blue)",fontFamily:"DM Mono,monospace"}}>{q.part_sku}</div>}
                  {(p?.make||p?.model)&&<div style={{fontSize:11,color:"var(--text3)",marginTop:2}}>{[p.make,p.model,p.year_range].filter(Boolean).join(" · ")}</div>}
                  <div style={{fontSize:12,color:"var(--text2)",marginTop:4}}>👤 {q.customer_name} · 📞 {q.customer_phone} {ts("· Qty:")} {q.qty_requested}</div>
                  {q.notes&&<div style={{fontSize:12,color:"var(--text3)",fontStyle:"italic",marginTop:4}}>"{q.notes}"</div>}
                </div>
                <StatusBadge status={q.status}/>
              </div>
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// SUPPLIER: MY CUSTOMERS — customers who registered through this supplier's own
// ?catalog= link. Lets the supplier pick who among them gets a discount and how
// much, per customer, on top of the blanket default set in the Customer Discount
// card back on My Parts. Only customers actually scoped to this supplier show up
// here — never another supplier's or the main shop's customers.
// ═══════════════════════════════════════════════════════════════
// maxDiscountPct here is this supplier's OWN self-set ceiling — never shared with
// or affected by any other supplier. shopWideCap is admin's optional shop-wide
// outer bound (0 = none); the effective cap for per-customer overrides is
// whichever of the two is set and more restrictive.
export function SupplierCustomersPage({customers=[], defaultDiscountPct=0, maxDiscountPct=0, shopWideCap=0, onUpdateDiscount, onUpdateDefaultDiscount, onUpdateMaxDiscount, onRefresh}) {
  const [editingId, setEditingId] = useState(null);
  const [val, setVal] = useState("");
  const [saving, setSaving] = useState(false);
  const effectiveCap=(()=>{
    if(maxDiscountPct>0&&shopWideCap>0) return Math.min(maxDiscountPct,shopWideCap);
    return maxDiscountPct>0?maxDiscountPct:shopWideCap;
  })();
  const hasCap=effectiveCap>0;
  const startEdit=(c)=>{setVal(c.discount_pct!=null?String(c.discount_pct):"");setEditingId(c.id);};
  const save=async(id)=>{
    setSaving(true);
    const pct=val.trim()===""?null:Math.max(0,Math.min(hasCap?effectiveCap:100,+val||0));
    await onUpdateDiscount(id,pct);
    setSaving(false);setEditingId(null);
  };
  return (
    <div className="fu">
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:20}}>
        <div>
          <h1 style={{fontSize:20,fontWeight:700}}>{ts("🎁 My Customers")}</h1>
          <p style={{color:"var(--text3)",fontSize:13,marginTop:3}}>
            {customers.length} {ts("registered through your catalogue link")}
          </p>
        </div>
        {onRefresh&&<button className="btn btn-ghost btn-sm" onClick={onRefresh}>{ts("↺ Refresh")}</button>}
      </div>

      {onUpdateDefaultDiscount&&<CustomerDiscountCard discountPct={defaultDiscountPct} maxDiscountPct={maxDiscountPct} shopWideCap={shopWideCap} onSave={onUpdateDefaultDiscount} onSaveMax={onUpdateMaxDiscount}/>}

      {customers.length===0 ? (
        <div className="card" style={{padding:44,textAlign:"center",color:"var(--text3)"}}>
          {ts("Nobody's registered through your catalogue link yet — share it from My Parts.")}
        </div>
      ) : (
        <div style={{display:"flex",flexDirection:"column",gap:8}}>
          {customers.map(c=>{
            const isOverride=c.discount_pct!=null;
            const effective=isOverride?c.discount_pct:(defaultDiscountPct||0);
            return (
              <div key={c.id} className="card" style={{padding:14,display:"flex",gap:12,alignItems:"center",flexWrap:"wrap"}}>
                <div style={{flex:1,minWidth:180}}>
                  <div style={{fontWeight:700,fontSize:14}}>{c.name}</div>
                  <div style={{fontSize:12,color:"var(--text3)",marginTop:1}}>📞 {c.phone}{c.email?` · ${c.email}`:""}</div>
                  <div style={{fontSize:11,color:"var(--text3)",marginTop:2}}>{c.orders||0} {ts("order")}{c.orders!==1?"s":""} · {fmtAmt(c.total_spent||0)} {ts("spent")}</div>
                </div>
                {editingId===c.id ? (
                  <div style={{display:"flex",alignItems:"center",gap:6,flexShrink:0}}>
                    <input className="inp" type="number" min="0" max={hasCap?effectiveCap:100} style={{width:80}}
                      placeholder={String(defaultDiscountPct||0)} value={val} onChange={e=>setVal(e.target.value)} autoFocus/>
                    <span style={{fontSize:12,color:"var(--text3)"}}>%</span>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={()=>setEditingId(null)} disabled={saving}>{ts("Cancel")}</button>
                    <button type="button" className="btn btn-primary btn-sm" onClick={()=>save(c.id)} disabled={saving}>{saving?ts("Saving…"):ts("💾 Save")}</button>
                  </div>
                ) : (
                  <div style={{display:"flex",alignItems:"center",gap:10,flexShrink:0}}>
                    <div style={{textAlign:"right"}}>
                      <div style={{fontSize:16,fontWeight:800,color:effective>0?"var(--green)":"var(--text3)",fontFamily:"Rajdhani,sans-serif"}}>{effective}{ts("% off")}</div>
                      <div style={{fontSize:10,color:"var(--text3)"}}>{isOverride?ts("Custom"):ts("Default")}</div>
                    </div>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={()=>startEdit(c)}>{ts("✏️ Edit")}</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function SupplierQueryReplyModal({query, part, onReply, onClose}) {
  const img=part?.image_url||query.part_image;
  const [price,setPrice]=useState(query?.confirmed_price||"");
  const [qty,setQty]=useState(query?.confirmed_qty||"");
  const [notes,setNotes]=useState(query?.reply_notes||"");
  const [saving,setSaving]=useState(false);
  const [lightbox,setLightbox]=useState(false);
  const handle=async()=>{
    setSaving(true);
    await onReply(query.id,{
      confirmed_price:price?+price:null, confirmed_qty:qty?+qty:null,
      reply_notes:notes, status:"replied", replied_at:new Date().toISOString(),
    });
    setSaving(false);
  };
  return (
    <Overlay onClose={onClose}>
      <MHead title={ts("Reply to Query")} sub={`${query.customer_name} — ${query.part_name}`} onClose={onClose}/>
      {lightbox&&img&&<ImgLightbox url={toImgUrl(img)} onClose={()=>setLightbox(false)}/>}
      <div style={{background:"var(--surface2)",borderRadius:10,padding:"12px 14px",marginBottom:14,fontSize:13,display:"flex",gap:12}}>
        <div style={{width:64,height:64,borderRadius:8,overflow:"hidden",background:"var(--surface3)",flexShrink:0,display:"flex",alignItems:"center",justifyContent:"center",cursor:img?"zoom-in":"default"}}
          onClick={()=>img&&setLightbox(true)} title={img?ts("Click to enlarge"):undefined}>
          {img
            ? <img src={toImgUrl(img)} alt="" style={{width:"100%",height:"100%",objectFit:"contain"}} onError={e=>e.target.style.display="none"}/>
            : <span style={{fontSize:22,opacity:.3}}>🖼</span>}
        </div>
        <div style={{flex:1,minWidth:0}}>
          {query.part_sku&&<div style={{fontFamily:"DM Mono,monospace",fontWeight:700,color:"var(--blue)"}}>{query.part_sku}</div>}
          {part?.oe_number&&<div style={{color:"var(--text3)",fontSize:12,marginTop:1}}>{ts("OE:")} {part.oe_number}</div>}
          {(part?.make||part?.model)&&<div style={{color:"var(--text3)",fontSize:12,marginTop:1}}>{[part.make,part.model,part.year_range].filter(Boolean).join(" · ")}</div>}
          <div style={{marginTop:6}}>👤 {query.customer_name} · 📞 {query.customer_phone}</div>
          <div style={{marginTop:2}}>{ts("🔢 Requested qty:")} <strong>{query.qty_requested}</strong></div>
        </div>
      </div>
      {query.notes&&<div style={{marginTop:-8,marginBottom:14,color:"var(--text3)",fontStyle:"italic",fontSize:13}}>"{query.notes}"</div>}
      <FG cols="1fr 1fr">
        <div><FL label={ts("Confirmed Price")}/><input className="inp" type="number" min="0" step="0.01" value={price} onChange={e=>setPrice(e.target.value)} placeholder={ts("Unit price")}/></div>
        <div><FL label={ts("Confirmed Qty")}/><input className="inp" type="number" min="0" value={qty} onChange={e=>setQty(e.target.value)} placeholder={ts("Available qty")}/></div>
      </FG>
      <FD><FL label={ts("Notes to customer")}/><textarea className="inp" value={notes} onChange={e=>setNotes(e.target.value)} rows={3}/></FD>
      <div style={{display:"flex",gap:10}}>
        <button className="btn btn-ghost" style={{flex:1}} onClick={onClose}>{ts("Cancel")}</button>
        <button className="btn btn-primary" style={{flex:2}} disabled={saving} onClick={handle}>{saving?ts("Sending…"):ts("Send Reply")}</button>
      </div>
    </Overlay>
  );
}

// Editing name/OE/fitment on a catalogue-linked (shared parts table) line from
// Receive Stock — unlike a self-added part, this record is shared with admin and
// every other supplier of the same part, so it's called out clearly here. Cost/
// price/stock/photos aren't included: those stay on this supplier's own
// part_suppliers link row / the dedicated Cost Price flow, untouched by this.
function CatalogFitmentEditModal({part, onSave, onPhotosAutosaved, onClose}) {
  const [name, setName] = useState(part.name||"");
  const [oe, setOe] = useState(part.oe_number||"");
  const [make, setMake] = useState(part.make||"");
  const [model, setModel] = useState(part.model||"");
  const [yearRange, setYearRange] = useState(part.year_range||"");
  const [imageUrl, setImageUrl] = useState(part.image_url ?? "");
  const [photos, setPhotos] = useState(()=>parseJsonArray(part.photos));
  const [lightbox, setLightbox] = useState(null);
  const [saving, setSaving] = useState(false);
  return (
    <Overlay onClose={onClose}>
      <MHead title={ts("Edit Catalogue Part")} sub={part.sku} onClose={onClose}/>
      <div style={{fontSize:12,color:"var(--text3)",marginBottom:14,padding:"8px 12px",borderRadius:8,background:"rgba(251,191,36,.08)",border:"1px solid rgba(251,191,36,.3)"}}>
        {ts("⚠️ This is a shared VelGenius catalogue part — saving here updates the master listing that admin and every supplier of this part see, not just your own copy.")}
      </div>
      <FD><FL label={ts("Name *")}/><input className="inp" value={name} onChange={e=>setName(e.target.value)} autoFocus/></FD>
      <FD><FL label={ts("OE Number")}/><input className="inp" style={{fontFamily:"DM Mono,monospace"}} value={oe} onChange={e=>setOe(e.target.value.toUpperCase())}/></FD>
      <FG cols="1fr 1fr 1fr">
        <div><FL label={ts("Make")}/><input className="inp" value={make} onChange={e=>setMake(e.target.value.toUpperCase())} placeholder={ts("BMW, TOYOTA…")}/></div>
        <div><FL label={ts("Model")}/><input className="inp" value={model} onChange={e=>setModel(e.target.value.toUpperCase())} placeholder={ts("G30, HILUX…")}/></div>
        <div><FL label={ts("Year Range")}/><input className="inp" value={yearRange} onChange={e=>setYearRange(e.target.value)} placeholder="2018-2023"/></div>
      </FG>
      <FD>
        <FL label={ts("Photo")}/>
        <PartPhotoUploader imageUrl={imageUrl} onChange={setImageUrl} sku={part.sku} t={{}} bucket="cars_parts"/>
        <ExtraPhotosStrip photos={photos} onChange={setPhotos} sku={part.sku}
          autosave={async newPhotos=>{const r=await api.patch("parts","id",part.id,{photos:newPhotos});onPhotosAutosaved?.(part,newPhotos);return r;}}
          onOpenLightbox={i=>setLightbox({idx:imageUrl?i+1:i})}
          onMakeCover={extraIdx=>{
            const newCover=photos[extraIdx];
            if(!newCover) return;
            setPhotos([...(imageUrl?[imageUrl]:[]), ...photos.filter((_,i)=>i!==extraIdx)]);
            setImageUrl(newCover);
          }}/>
        {lightbox&&<ImgLightbox urls={[imageUrl,...photos].filter(Boolean)} startIdx={lightbox.idx} onClose={()=>setLightbox(null)}/>}
      </FD>
      <div style={{display:"flex",gap:10}}>
        <button className="btn btn-ghost" style={{flex:1}} onClick={onClose}>{ts("Cancel")}</button>
        <button className="btn btn-primary" style={{flex:2}} disabled={saving||!name.trim()}
          onClick={async()=>{setSaving(true);const ok=await onSave({id:part.id,name,oe_number:oe,make,model,year_range:yearRange,image_url:imageUrl||null,photos});setSaving(false);if(ok)onClose();}}>
          {saving?ts("Saving…"):ts("Save")}
        </button>
      </div>
    </Overlay>
  );
}

// Supplier receiving stock onto their own shelf (their own purchase invoice —
// separate from admin's supplier_invoices, which is VelGenius stocking parts IN
// from a supplier, the opposite direction). Each line gets its own bin location
// (defaulting to whatever's already on file for that part) and, on save, one
// printed label per physical unit sequenced 1/N..N/N (see saveSupplierPurchaseInvoice).
function SupplierPurchaseInvoiceModal({existingParts, ownParts, supplierCode="", marginOptions=null, editingInvoice=null, editingItems=[], alreadyStocked=false, onSave, onQuickAddPart, onUpdatePart, onUpdateCatalogPart, onCancel}) {
  // Resolves a thumbnail for a continued invoice's already-saved lines, by
  // matching back to the same stock row (part_suppliers/supplier_parts) they were
  // added from — invoice_items itself doesn't store an image.
  // supplier_part_id round-trips through a text column in the invoice-items table,
  // so a continued invoice's targetId comes back as a string while supplier_parts.id
  // is numeric — compare as strings everywhere they're matched against ownParts.
  const fullRecordFor=(sourceType,targetId)=>sourceType==="catalogue"
    ? existingParts.find(p=>String(p._linkId)===String(targetId))
    : ownParts.find(p=>String(p.id)===String(targetId));
  const imageFor=(sourceType,targetId)=>fullRecordFor(sourceType,targetId)?.image_url;
  const extraPhotosFor=(sourceType,targetId)=>parseJsonArray(fullRecordFor(sourceType,targetId)?.photos);

  const [invoiceNo, setInvoiceNo] = useState(editingInvoice?.invoice_no||"");
  const [invoiceDate, setInvoiceDate] = useState(()=>editingInvoice?.invoice_date||new Date().toISOString().slice(0,10));
  const [fromName, setFromName] = useState(editingInvoice?.from_name||"");
  const [shippingCost, setShippingCost] = useState(editingInvoice?.shipping_cost?String(editingInvoice.shipping_cost):"");
  const [customsCostUsd, setCustomsCostUsd] = useState(editingInvoice?.customs_cost_usd?String(editingInvoice.customs_cost_usd):"");
  const [exchangeRate, setExchangeRate] = useState(editingInvoice?.exchange_rate!=null?String(editingInvoice.exchange_rate):"");
  const [invoiceTotal, setInvoiceTotal] = useState(editingInvoice?.invoice_total!=null?String(editingInvoice.invoice_total):"");
  // Default OFF when continuing an existing invoice — the original items were most
  // likely already labelled once; check the box back on to reprint everything.
  const [printLabels, setPrintLabels] = useState(!editingInvoice);
  const [notes, setNotes] = useState(editingInvoice?.notes||"");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState(()=>editingItems.map(it=>{
    const targetId=it.source_type==="catalogue"?it.part_suppliers_id:it.supplier_part_id;
    return {id:it.id, sourceType:it.source_type, targetId, partId:it.part_id||null, name:it.part_name, sku:it.sku||"",
      image:imageFor(it.source_type,targetId), extraPhotos:extraPhotosFor(it.source_type,targetId),
      qty:it.qty, unitCost:+it.unit_cost||0, binLocation:it.bin_location||""};
  })); // {id?,sourceType,targetId,partId?,name,sku,image,extraPhotos,qty,unitCost,binLocation} — id is only set on
  // lines that already existed in the DB before this edit; alreadyStocked reconciliation
  // (App.jsx) uses its presence/absence to tell an existing line from a newly-added one.
  const [zoomImage, setZoomImage] = useState(null); // {images,title}
  const imagesFor=(it)=>[it.image,...(it.extraPhotos||[])].filter(Boolean).map(toImgUrl);
  const [saving, setSaving] = useState(false);
  const [addingNew, setAddingNew] = useState(false);
  const [newPartCode, setNewPartCode] = useState("");
  const [newPartName, setNewPartName] = useState("");
  const [newPartCost, setNewPartCost] = useState("");
  const [newPartSuggestedPrice, setNewPartSuggestedPrice] = useState("");
  const [newPartOe, setNewPartOe] = useState("");
  const [newPartMake, setNewPartMake] = useState("");
  const [newPartModel, setNewPartModel] = useState("");
  const [newPartYearRange, setNewPartYearRange] = useState("");
  const [addingNewSaving, setAddingNewSaving] = useState(false);
  const [editingItemIdx, setEditingItemIdx] = useState(null); // index into items[] whose full Edit Part modal is open, or null
  // A big shipment can add dozens of lines — page the rendered rows so the modal
  // doesn't turn into one giant scroll. Totals below always sum the FULL items
  // array regardless of which page is showing.
  const ITEMS_PAGE_SIZE=8;
  const [itemsPage, setItemsPage] = useState(0);
  const itemsTotalPages=Math.max(1,Math.ceil(items.length/ITEMS_PAGE_SIZE));
  const itemsCurPage=Math.min(itemsPage,itemsTotalPages-1);

  const pool = [
    ...existingParts.map(p=>({sourceType:"catalogue", targetId:p._linkId, partId:p.id, name:p.name, sku:p.sku, image:p.image_url, extraPhotos:parseJsonArray(p.photos), currentBin:p._supplierBinLocation||"",
      make:p.make||"", model:p.model||"", year_range:p.year_range||"", oe_number:p.oe_number||"",
      blob:searchBlob(p,p.sku)})),
    ...ownParts.map(p=>({sourceType:"own", targetId:p.id, partId:null, name:p.name, sku:supplierCode?`${supplierCode}-${p.part_code}`:p.part_code, image:p.image_url, extraPhotos:parseJsonArray(p.photos), currentBin:p.bin_location||"",
      make:p.make||"", model:p.model||"", year_range:p.year_range||"", oe_number:p.oe_number||"",
      blob:searchBlob(p,p.part_code)})),
  ];
  const keywords=search.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const filtered=keywords.length?pool.filter(p=>matchesSearch(p.blob,keywords)):[];

  // Picking a part already on this invoice doesn't silently merge OR silently
  // duplicate — jump to the existing line and ask, since a second unit at a
  // different cost (a new box in the same shipment, priced differently) is a
  // real separate line, not the same qty.
  const [dupPrompt, setDupPrompt] = useState(null); // {idx, p} — p is the just-picked search result
  const [flashIdx, setFlashIdx] = useState(null);
  const itemRefs = useRef({});
  useEffect(()=>{
    if(flashIdx==null) return;
    itemRefs.current[flashIdx]?.scrollIntoView({behavior:"smooth",block:"center"});
    const t=setTimeout(()=>setFlashIdx(f=>f===flashIdx?null:f),1800);
    return ()=>clearTimeout(t);
  },[flashIdx,itemsCurPage]);

  const addItem=(p, {forceNew=false}={})=>{
    if(!forceNew){
      // Match by SKU, not sourceType+targetId — a part migrated from the shared
      // catalogue into its own supplier_parts row (see the MCK cleanup) gets a
      // brand-new id and "own" sourceType, but a pending invoice line saved
      // before that migration still remembers the old catalogue identity. The
      // SKU is the one thing that stays the same across that move.
      const exIdx=items.findIndex(i=>i.sku&&p.sku&&i.sku.toUpperCase()===p.sku.toUpperCase());
      if(exIdx!==-1){
        setItemsPage(Math.floor(exIdx/ITEMS_PAGE_SIZE));
        setDupPrompt({idx:exIdx, p});
        setFlashIdx(exIdx);
        setSearch("");
        return;
      }
    }
    setItems(prev=>{
      const next=[...prev,{sourceType:p.sourceType,targetId:p.targetId,partId:p.partId,name:p.name,sku:p.sku,image:p.image,extraPhotos:p.extraPhotos,qty:1,unitCost:0,binLocation:p.currentBin}];
      setItemsPage(Math.max(0,Math.ceil(next.length/ITEMS_PAGE_SIZE)-1)); // jump to the page holding the new line so it's visible
      return next;
    });
    setSearch("");
  };
  const updateItem=(idx,patch)=>setItems(prev=>prev.map((it,i)=>i===idx?{...it,...patch}:it));
  const removeItem=(idx)=>setItems(prev=>prev.filter((_,i)=>i!==idx));
  // Print just this one line's labels right now, using whatever qty/bin is
  // currently typed — doesn't touch the invoice save/stock flow at all, so a
  // supplier can reprint or print-as-they-go without saving the whole invoice.
  const printItemLabel=(it)=>{
    const qty=Math.max(1,+it.qty||1);
    const full=fullRecordFor(it.sourceType,it.targetId);
    const labels=[];
    for(let i=1;i<=qty;i++){
      labels.push({sku:it.sku,name:it.name,binLocation:it.binLocation?.trim()||"",invoiceNo:invoiceNo||"",seq:qty>1?`${i}/${qty}`:"",
        make:full?.make||"",model:full?.model||"",yearRange:full?.year_range||"",oeNumber:full?.oe_number||"",tags:partTagText(full)});
    }
    const settings=getSettings();
    openPartLabelsWindow(labels,{widthMm:settings?.part_label_w||98,heightMm:settings?.part_label_h||45,shopName:settings?.shop_name||""});
  };
  const totalQty=items.reduce((s,it)=>s+it.qty,0);
  const itemsTotal=items.reduce((s,it)=>s+it.qty*(+it.unitCost||0),0);
  const shippingNum=+shippingCost||0;
  const customsLocal=(+customsCostUsd||0)*(+exchangeRate||0);
  const total=itemsTotal+shippingNum+customsLocal;

  const exportCsv=()=>{
    const header=["SKU","Name","Qty","Unit Cost","Bin Location"];
    const rows=items.map(it=>[it.sku,it.name,it.qty,it.unitCost,it.binLocation]);
    const csv=[header,...rows].map(r=>r.map(v=>`"${String(v??"").replace(/"/g,'""')}"`).join(",")).join("\n");
    const blob=new Blob([csv],{type:"text/csv"});
    const a=document.createElement("a");
    a.href=URL.createObjectURL(blob);
    a.download=`${(invoiceNo||"invoice").replace(/[^a-z0-9-_]+/gi,"_")}-items.csv`;
    a.click();
  };

  // A printable PDF (via the browser's own print-to-PDF, same trick the label
  // printer uses) with each part's photo alongside its fitment/bin/price — useful
  // as a physical sheet. Two modes share the same layout: "cost" is the internal
  // receiving/packing-list view (unit cost + bin location); "sell" is the
  // customer/admin-facing price list (suggested retail price, no cost, no bin —
  // that's warehouse-internal info that shouldn't go out with a price sheet).
  const exportPdf=(mode="cost")=>{
    const win=window.open("","_blank","width=900,height=700");
    if(!win) return;
    const esc=s=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
    const sellPriceFor=it=>{
      const full=fullRecordFor(it.sourceType,it.targetId);
      return it.sourceType==="catalogue"?full?._suggestedPrice:full?.suggested_price;
    };
    const rows=items.map(it=>{
      const full=fullRecordFor(it.sourceType,it.targetId);
      const fitment=[[full?.make,full?.model].filter(Boolean).join(" "),full?.year_range].filter(Boolean).join(" · ");
      const img=it.image?toImgUrl(it.image):"";
      const imgFull=it.image?(toFullUrl(it.image)||it.image):"";
      const priceCell=mode==="sell"
        ? (sellPriceFor(it)?fmtAmt(sellPriceFor(it)):"—")
        : fmtAmt(it.unitCost);
      return `<tr>
        <td class="img-cell">${img?`<a href="${esc(imgFull)}" target="_blank" rel="noopener"><img src="${esc(img)}" onerror="this.style.display='none'"/></a>`:""}</td>
        <td><div class="pname">${esc(it.name)}</div><div class="psku">${esc(it.sku)}</div>${fitment?`<div class="pfit">🚗 ${esc(fitment)}</div>`:""}</td>
        <td class="num">${it.qty}</td>
        <td class="num">${priceCell}</td>
        ${mode==="cost"?`<td>${esc(it.binLocation)||"—"}</td>`:""}
      </tr>`;
    }).join("");
    const priceHeader=mode==="sell"?"Sell Price":"Unit Cost";
    const grandTotal=mode==="sell"
      ? items.reduce((s,it)=>s+it.qty*(+sellPriceFor(it)||0),0)
      : itemsTotal;
    const html=`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${esc(invoiceNo||"Purchase Invoice")}${mode==="sell"?" - Price List":""}</title><style>
      *{box-sizing:border-box}body{font-family:Arial,sans-serif;padding:24px;color:#111}
      .print-btn{padding:9px 24px;background:#1d4ed8;color:#fff;border:none;border-radius:6px;font-size:14px;font-weight:700;cursor:pointer;margin-bottom:16px}
      h1{font-size:18px;margin-bottom:2px}.sub{color:#666;font-size:12px;margin-bottom:16px}
      table{width:100%;border-collapse:collapse}
      th{background:#f3f4f6;text-align:left;font-size:11px;text-transform:uppercase;padding:8px;border:1px solid #ddd}
      td{padding:8px;border:1px solid #ddd;font-size:13px;vertical-align:middle}
      .img-cell{width:60px}.img-cell img{width:50px;height:50px;object-fit:contain;cursor:zoom-in}
      .pname{font-weight:700}.psku{color:#dc2626;font-family:monospace;font-weight:700}.pfit{color:#2563eb;font-size:11px;margin-top:2px}
      .num{text-align:right;font-weight:700}
      @media print{.print-btn{display:none}}
    </style></head><body>
      <button class="print-btn" onclick="window.print()">🖨️ Print / Save as PDF</button>
      <h1>${esc(invoiceNo||"Purchase Invoice")}${mode==="sell"?" — Price List":""}${fromName?` — ${esc(fromName)}`:""}</h1>
      <div class="sub">${esc(invoiceDate)} · ${items.reduce((s,it)=>s+it.qty,0)} units · ${fmtAmt(grandTotal)}</div>
      <table>
        <thead><tr><th></th><th>Part</th><th>Qty</th><th>${priceHeader}</th>${mode==="cost"?"<th>Bin Location</th>":""}</tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </body></html>`;
    win.document.write(html);
    win.document.close();
  };

  // Unpacking a shipment often turns up something not in the catalogue yet —
  // this lets the supplier add it right here (a minimal supplier_parts row) and
  // drop straight into this invoice as a line, instead of a separate trip to My
  // Parts first and then back here to actually receive the stock.
  const openAddNew=()=>{
    setNewPartCode(search.toUpperCase()); setNewPartName(""); setNewPartCost(""); setNewPartSuggestedPrice("");
    setNewPartOe(""); setNewPartMake(""); setNewPartModel(""); setNewPartYearRange("");
    setAddingNew(true);
  };
  // Same quick-markup-% pattern as the full My Parts add form (resolveMarginOptions
  // + suggestPriceAt, top of file) — lets a sell price be set right here instead of
  // needing a separate trip to My Parts afterward.
  const newPartMarginOptions=resolveMarginOptions({supplierOptions:marginOptions});
  const submitNewPart=async()=>{
    if(!newPartCode.trim()||!newPartName.trim()||!onQuickAddPart) return;
    setAddingNewSaving(true);
    const row=await onQuickAddPart({partCode:newPartCode,name:newPartName,costPrice:newPartCost,suggestedPrice:newPartSuggestedPrice,
      oeNumber:newPartOe,make:newPartMake,model:newPartModel,yearRange:newPartYearRange});
    setAddingNewSaving(false);
    if(row){
      setItems(prev=>{
        const next=[...prev,{sourceType:"own",targetId:row.id,partId:null,name:row.name,sku:supplierCode?`${supplierCode}-${row.part_code}`:row.part_code,image:row.image_url,qty:1,unitCost:+newPartCost||0,binLocation:""}];
        setItemsPage(Math.max(0,Math.ceil(next.length/ITEMS_PAGE_SIZE)-1));
        return next;
      });
      setAddingNew(false); setSearch("");
    }
  };

  const submit=()=>{
    if(alreadyStocked&&!window.confirm(ts("This invoice's stock is already live. Saving will adjust your actual stock quantities to match these changes (only what changed — added, removed, or re-counted lines). Continue?"))) return;
    // A big invoice saves one line at a time (awaited sequentially) before labels
    // are ready — by then the browser no longer treats window.open() as tied to
    // this click, and silently blocks it. Reserve the tab HERE, still inside the
    // synchronous click handler, and hand it to onSave to fill in once it's done.
    // Leave it blank rather than document.write()-ing a placeholder here — writing
    // into this window TWICE (placeholder now, real labels later) is exactly the
    // kind of thing that can silently misbehave; setting just the title needs no
    // write()/close() at all, so the one real write below is the only one ever
    // made into this window.
    const labelWin=(printLabels&&!alreadyStocked)?window.open("","_blank","width=600,height=500"):null;
    if(labelWin) labelWin.document.title="Preparing labels…";
    (async()=>{
      setSaving(true);
      await onSave({invoiceId:editingInvoice?.id||null,invoiceNo,invoiceDate,fromName,notes,shippingCost,customsCostUsd,exchangeRate,invoiceTotal,printLabels,items,labelWin});
      setSaving(false);
    })();
  };

  // Guard every way out of this modal (backdrop click, ✕, Cancel) once there's
  // anything worth losing — an accidental tap on the edge shouldn't silently
  // discard a shipment that's half-typed in.
  const hasUnsavedWork=items.length>0||invoiceNo.trim()||fromName.trim()||notes.trim();
  const handleClose=()=>{
    if(hasUnsavedWork&&!window.confirm(ts("You have unsaved items on this invoice. Close without saving?"))) return;
    onCancel();
  };

  // Editing a self-added part's own details right from its line here — opens the
  // exact same full Edit Part modal as My Parts (photo tools, extra photos, OE/
  // fitment, cost + markup-%), so it's one consistent place to manage a part's
  // record instead of a second, thinner form. Only self-added ("own") lines are
  // editable this way; catalogue parts are admin-owned.
  // Catalogue-linked lines: a lighter fitment-only edit, since the record is
  // shared with admin and every other supplier — see CatalogFitmentEditModal.
  const [editingCatalogIdx, setEditingCatalogIdx] = useState(null);

  // A line stored as source_type "own" can have since been PROMOTED into the
  // shared catalogue (admin links a supplier's self-added part into the main
  // inventory when going live) — that deletes the original supplier_parts row
  // but never rewrites the invoice item's source_type/supplier_part_id, so old
  // invoice lines keep pointing at a supplier_parts id that no longer exists,
  // even though the same SKU now lives in the shared catalogue instead. Route
  // those to the catalogue editor (matched by SKU) instead of opening the full
  // supplier editor on an empty record.
  const openEditItem=(idx)=>{
    const it=items[idx];
    if(it.sourceType==="catalogue"){ setEditingCatalogIdx(idx); return; }
    if(it.sourceType!=="own") return;
    const stillOwn=ownParts.some(p=>String(p.id)===String(it.targetId));
    if(!stillOwn){
      const promoted=existingParts.find(p=>(p.sku||"").trim().toUpperCase()===(it.sku||"").trim().toUpperCase());
      if(promoted){ setEditingCatalogIdx(idx); return; }
    }
    setEditingItemIdx(idx);
  };
  // The locally-loaded ownParts list can also just be momentarily stale (a part
  // added seconds ago hasn't round-tripped back through the parent's reload yet)
  // rather than genuinely gone — fetch fresh by id from the server whenever the
  // local lookup misses, instead of silently opening the Edit modal with a near-
  // empty record (blank make/model/year/cost/stock/photo).
  const [editingFullPart,setEditingFullPart]=useState(null);
  useEffect(()=>{
    if(editingItemIdx==null){setEditingFullPart(null);return;}
    const it=items[editingItemIdx];
    const local=ownParts.find(p=>String(p.id)===String(it.targetId));
    if(local){setEditingFullPart(local);return;}
    let cancelled=false;
    setEditingFullPart(null); // shows a brief loading state instead of a blank form
    const fallback={id:it.targetId, part_code:it.sku?.replace(new RegExp(`^${supplierCode}-`,"i"),"")||"", name:it.name, photos:"[]"};
    api.get("supplier_parts",`id=eq.${it.targetId}&select=*`).then(r=>{
      if(cancelled) return;
      const row=Array.isArray(r)&&r[0];
      setEditingFullPart(row||fallback);
    }).catch(()=>{ if(!cancelled) setEditingFullPart(fallback); });
    return ()=>{cancelled=true;};
  },[editingItemIdx]); // eslint-disable-line react-hooks/exhaustive-deps -- only re-run when which item is being edited changes

  const editingCatalogPart=editingCatalogIdx==null ? null
    : (()=>{
        const it=items[editingCatalogIdx];
        return existingParts.find(p=>String(p._linkId)===String(it.targetId))
          || existingParts.find(p=>(p.sku||"").trim().toUpperCase()===(it.sku||"").trim().toUpperCase())
          || {id:it.partId, sku:it.sku, name:it.name};
      })();

  return (
    <Overlay onClose={handleClose}>
      <MHead title={alreadyStocked?ts("✏️ Edit Stocked Invoice"):editingInvoice?ts("📥 Continue Invoice"):ts("📥 Receive Stock")}
        sub={alreadyStocked?tsf("Stock from {0} is already in your system", editingInvoice.invoice_no||editingInvoice.id):editingInvoice?tsf("Add more items to {0}", editingInvoice.invoice_no||editingInvoice.id):ts("Record a purchase invoice into your own stock")} onClose={handleClose}/>
      {alreadyStocked&&(
        <div style={{background:"rgba(251,191,36,.1)",border:"1px solid rgba(251,191,36,.4)",borderRadius:10,padding:"10px 14px",marginBottom:14,fontSize:12,color:"var(--yellow)"}}>
          {ts("⚠️ This invoice's stock was already added to your system. Change a line's qty, remove one, or add a new one (e.g. splitting one part into left/right) — saving will adjust live stock by only what actually changed, and log it in My Stock Records.")}
        </div>
      )}
      <div style={{background:"var(--surface2)",border:"1px solid var(--border)",borderRadius:10,padding:"14px 14px 4px",marginBottom:16}}>
        <FG cols="1fr 1fr">
          <div><FL label={ts("Invoice No")}/><input className="inp" value={invoiceNo} onChange={e=>setInvoiceNo(e.target.value)}/></div>
          <div><FL label={ts("Invoice Date")}/><input className="inp" type="date" value={invoiceDate} onChange={e=>setInvoiceDate(e.target.value)}/></div>
        </FG>
        <FD><FL label={ts("From (supplier)")}/><input className="inp" value={fromName} onChange={e=>setFromName(e.target.value)}/></FD>
        <FG cols="1fr 1fr 1fr">
          <div><FL label={ts("Shipping Cost")}/><input className="inp" type="number" min="0" value={shippingCost} onChange={e=>setShippingCost(e.target.value)} placeholder="0"/></div>
          <div><FL label={ts("Customs Cost (USD)")}/><input className="inp" type="number" min="0" value={customsCostUsd} onChange={e=>setCustomsCostUsd(e.target.value)} placeholder="0"/></div>
          <div><FL label={ts("Exchange Rate")}/><input className="inp" type="number" min="0" step="0.0001" value={exchangeRate} onChange={e=>setExchangeRate(e.target.value)} placeholder="e.g. 18.50"/></div>
        </FG>
      </div>
      <div style={{background:"rgba(255,122,46,.06)",border:"1px solid rgba(255,122,46,.25)",borderRadius:10,padding:"12px 14px",marginBottom:14}}>
        <FL label={ts("➕ Add Item")}/>
        <input className="inp" style={{marginTop:6}} value={search} onChange={e=>setSearch(e.target.value)} placeholder={ts("Search your parts by name, SKU, OE…")}/>
        {keywords.length>0&&(
          filtered.length>0 ? (
            <div style={{border:"1px solid var(--border)",borderRadius:8,marginTop:6,maxHeight:200,overflowY:"auto"}}>
              {filtered.slice(0,30).map(p=>(
                <div key={`${p.sourceType}-${p.targetId}`} style={{display:"flex",alignItems:"center",gap:8,padding:"6px 10px",cursor:"pointer",fontSize:13,borderBottom:"1px solid var(--border)"}}
                  onClick={()=>addItem(p)}>
                  <div style={{width:36,height:36,flexShrink:0,borderRadius:5,overflow:"hidden",background:"var(--surface3)",display:"flex",alignItems:"center",justifyContent:"center",position:"relative"}}>
                    {p.image
                      ? <img src={toImgUrl(p.image)} alt="" style={{width:"100%",height:"100%",objectFit:"contain"}} onError={e=>e.target.style.display="none"}/>
                      : <span style={{fontSize:14,opacity:.3}}>🖼</span>}
                    {p.image&&(
                      <button type="button" title={ts("Enlarge photo")} onClick={e=>{e.stopPropagation();setZoomImage({images:imagesFor(p),title:p.name});}}
                        style={{position:"absolute",top:1,right:1,width:16,height:16,borderRadius:"50%",background:"rgba(0,0,0,.65)",border:"none",cursor:"zoom-in",display:"flex",alignItems:"center",justifyContent:"center",padding:0}}>
                        <svg viewBox="0 0 24 24" width="9" height="9" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round"><circle cx="10" cy="10" r="6"/><line x1="15" y1="15" x2="20" y2="20"/></svg>
                      </button>
                    )}
                    {p.extraPhotos?.length>0&&(
                      <div title={tsf("{0} extra photo{1}", p.extraPhotos.length, p.extraPhotos.length>1?"s":"")}
                        style={{position:"absolute",bottom:0,left:0,background:"rgba(0,0,0,.65)",color:"#fff",fontSize:8,fontWeight:700,padding:"0 3px",borderRadius:4}}>
                        +{p.extraPhotos.length}
                      </div>
                    )}
                  </div>
                  <div style={{minWidth:0}}>
                    <div><strong>{p.name}</strong> <span style={{color:"var(--text3)"}}>({p.sku})</span></div>
                    {(p.make||p.model||p.year_range||p.oe_number)&&(
                      <div style={{display:"flex",gap:4,flexWrap:"wrap",marginTop:2}}>
                        {p.make&&<span style={{fontSize:10,fontWeight:700,color:"var(--blue)",background:"rgba(96,165,250,.12)",border:"1px solid rgba(96,165,250,.3)",borderRadius:99,padding:"1px 7px"}}>🚗 {p.make}</span>}
                        {p.model&&<span style={{fontSize:10,fontWeight:700,color:"var(--blue)",background:"rgba(96,165,250,.12)",border:"1px solid rgba(96,165,250,.3)",borderRadius:99,padding:"1px 7px"}}>{p.model}</span>}
                        {p.year_range&&<span style={{fontSize:10,fontWeight:700,color:"var(--text3)",background:"var(--surface2)",border:"1px solid var(--border)",borderRadius:99,padding:"1px 7px"}}>{p.year_range}</span>}
                        {p.oe_number&&<span style={{fontSize:10,fontWeight:700,color:"var(--purple)",background:"rgba(167,139,250,.12)",border:"1px solid rgba(167,139,250,.3)",borderRadius:99,padding:"1px 7px",fontFamily:"DM Mono,monospace"}}>{ts("OE")} {p.oe_number}</span>}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{marginTop:6}}>
              <div style={{fontSize:12,color:"var(--text3)",marginBottom:6}}>{ts("No parts match \"")}{search}".</div>
              {onQuickAddPart&&!addingNew&&<button type="button" className="btn btn-ghost btn-sm" onClick={openAddNew}>{ts("➕ Add \"")}{search}{ts("\" as a new part")}</button>}
            </div>
          )
        )}
        {addingNew&&(
          <div style={{border:"1px solid var(--accent)",borderRadius:8,padding:10,marginTop:8}}>
            <div style={{fontSize:12,fontWeight:700,marginBottom:8}}>{ts("➕ New Part")}</div>
            <FG cols="1fr 1fr">
              <div><FL label={tsf("Part Code * — will show as {0}-{1}", supplierCode||"SUP", newPartCode.trim()||"…")}/><input className="inp" style={{fontFamily:"DM Mono,monospace"}} value={newPartCode} onChange={e=>setNewPartCode(e.target.value.toUpperCase())}/></div>
              <div>
                <FL label={ts("Cost Price")}/>
                <input className="inp" type="number" min="0" value={newPartCost} onChange={e=>setNewPartCost(e.target.value)}/>
                {+newPartCost>0&&(
                  <div style={{display:"flex",gap:5,flexWrap:"wrap",marginTop:6}}>
                    {newPartMarginOptions.map(m=>{
                      const suggested=suggestPriceAt(newPartCost,m);
                      const active=+newPartSuggestedPrice===suggested;
                      return (
                        <button key={m} type="button" onClick={()=>setNewPartSuggestedPrice(suggested)}
                          style={{fontSize:11,padding:"3px 9px",borderRadius:99,cursor:"pointer",fontWeight:600,
                            background:active?"var(--accent)":"var(--surface2)",
                            color:active?"#fff":"var(--text2)",
                            border:`1px solid ${active?"var(--accent)":"var(--border)"}`}}>
                          {m}%: {C()}{suggested.toLocaleString()}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </FG>
            {+newPartSuggestedPrice>0&&(
              <div style={{marginBottom:14,padding:"8px 12px",borderRadius:8,background:"rgba(255,122,46,.08)",border:"1px solid rgba(255,122,46,.3)",display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}>
                <span style={{fontSize:11,fontWeight:600,color:"var(--text2)"}}>{ts("Suggested sell price for admin to review")}</span>
                <span style={{fontSize:16,fontWeight:800,color:"var(--accent)",fontFamily:"Rajdhani,sans-serif"}}>{C()}{(+newPartSuggestedPrice).toLocaleString()}</span>
              </div>
            )}
            <FD><FL label={ts("Name *")}/><input className="inp" value={newPartName} onChange={e=>setNewPartName(e.target.value)} autoFocus/></FD>
            <FD><FL label={ts("OE Number")}/><input className="inp" style={{fontFamily:"DM Mono,monospace"}} value={newPartOe} onChange={e=>setNewPartOe(e.target.value.toUpperCase())} placeholder={ts("OE number / OEM reference")}/></FD>
            <FG cols="1fr 1fr 1fr">
              <div><FL label={ts("Make")}/><input className="inp" value={newPartMake} onChange={e=>setNewPartMake(e.target.value.toUpperCase())} placeholder={ts("BMW, TOYOTA…")}/></div>
              <div><FL label={ts("Model")}/><input className="inp" value={newPartModel} onChange={e=>setNewPartModel(e.target.value.toUpperCase())} placeholder={ts("G30, HILUX…")}/></div>
              <div><FL label={ts("Year Range")}/><input className="inp" value={newPartYearRange} onChange={e=>setNewPartYearRange(e.target.value)} placeholder="2018-2023"/></div>
            </FG>
            <div style={{display:"flex",gap:8}}>
              <button className="btn btn-ghost btn-xs" onClick={()=>setAddingNew(false)}>{ts("Cancel")}</button>
              <button className="btn btn-primary btn-xs" onClick={submitNewPart} disabled={addingNewSaving||!newPartCode.trim()||!newPartName.trim()}>{addingNewSaving?ts("Adding…"):ts("✅ Add & Insert")}</button>
            </div>
          </div>
        )}
      </div>
      {dupPrompt&&(()=>{
        const ex=items[dupPrompt.idx];
        if(!ex) return null;
        return (
          <div style={{background:"rgba(96,165,250,.08)",border:"1px solid rgba(96,165,250,.35)",borderRadius:10,padding:"12px 14px",marginBottom:14,display:"flex",flexDirection:"column",gap:8}}>
            <div style={{fontSize:13}}>
              <strong>{ex.name}</strong> <span style={{color:"var(--text3)"}}>({ex.sku})</span> {ts("is already on this invoice —")} {ex.qty} × {C()}{ex.unitCost} {ts("unit cost.")}
            </div>
            <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
              <button className="btn btn-primary btn-xs" onClick={()=>{updateItem(dupPrompt.idx,{qty:ex.qty+1});setFlashIdx(dupPrompt.idx);setDupPrompt(null);}}>
                {ts("+1 Qty — same cost (")}{C()}{ex.unitCost})
              </button>
              <button className="btn btn-ghost btn-xs" onClick={()=>{addItem(dupPrompt.p,{forceNew:true});setDupPrompt(null);}}>
                {ts("➕ Add as separate line — different cost this time")}
              </button>
              <button className="btn btn-ghost btn-xs" onClick={()=>setDupPrompt(null)}>{ts("Cancel")}</button>
            </div>
          </div>
        );
      })()}
      {items.length>0&&(
        <div style={{display:"flex",justifyContent:"flex-end",gap:8,marginBottom:8,flexWrap:"wrap"}}>
          <button type="button" className="btn btn-ghost btn-xs" onClick={()=>exportPdf("cost")}>{ts("📄 Export PDF")}</button>
          <button type="button" className="btn btn-ghost btn-xs" onClick={()=>exportPdf("sell")}>{ts("💰 Export PDF (Sell Price)")}</button>
          <button type="button" className="btn btn-ghost btn-xs" onClick={exportCsv}>{ts("📊 Export Excel")}</button>
        </div>
      )}
      {items.length>0&&(
        <div style={{marginBottom:14,display:"flex",flexDirection:"column",gap:8}}>
          {items.map((it,idx)=>{
            if(idx<itemsCurPage*ITEMS_PAGE_SIZE||idx>=(itemsCurPage+1)*ITEMS_PAGE_SIZE) return null;
            return (
            <div key={idx} ref={el=>itemRefs.current[idx]=el} style={{border:`1px solid ${flashIdx===idx?"var(--accent)":"var(--border)"}`,borderRadius:8,padding:10,
              background:flashIdx===idx?"rgba(255,122,46,.08)":undefined,transition:"background .3s, border-color .3s"}}>
              <div style={{display:"flex",flexWrap:"wrap",gap:10,alignItems:"flex-end"}}>
                {editingItemIdx!==idx&&<button className="btn btn-ghost btn-xs" onClick={()=>{if(window.confirm(`Remove ${it.name} from this invoice?`)) removeItem(idx);}}>✕</button>}
                <div style={{width:44,height:44,flexShrink:0,borderRadius:6,overflow:"hidden",background:"var(--surface3)",display:"flex",alignItems:"center",justifyContent:"center",position:"relative",cursor:it.image?"zoom-in":"default"}}
                  onClick={()=>it.image&&setZoomImage({images:imagesFor(it),title:it.name})}>
                  {it.image
                    ? <img src={toImgUrl(it.image)} alt="" style={{width:"100%",height:"100%",objectFit:"contain"}} onError={e=>e.target.style.display="none"}/>
                    : <span style={{fontSize:16,opacity:.3}}>🖼</span>}
                  {it.image&&(
                    <div style={{position:"absolute",bottom:0,right:0,width:16,height:16,borderRadius:"50% 0 0 0",background:"rgba(0,0,0,.65)",display:"flex",alignItems:"center",justifyContent:"center"}}>
                      <svg viewBox="0 0 24 24" width="9" height="9" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round"><circle cx="10" cy="10" r="6"/><line x1="15" y1="15" x2="20" y2="20"/></svg>
                    </div>
                  )}
                  {it.extraPhotos?.length>0&&(
                    <div title={tsf("{0} extra photo{1}", it.extraPhotos.length, it.extraPhotos.length>1?"s":"")}
                      style={{position:"absolute",top:0,left:0,background:"rgba(0,0,0,.65)",color:"#fff",fontSize:8,fontWeight:700,padding:"0 3px",borderRadius:"0 0 4px 0"}}>
                      +{it.extraPhotos.length}
                    </div>
                  )}
                </div>
                <div style={{flex:"1 1 160px",alignSelf:"center"}}>
                  <div style={{fontSize:13,fontWeight:600}}>{it.name}</div>
                  <div style={{fontSize:15,fontWeight:700,color:"var(--red)",fontFamily:"DM Mono,monospace",marginTop:2}}>{it.sku}</div>
                  {(()=>{
                    const full=fullRecordFor(it.sourceType,it.targetId);
                    if(!full?.make&&!full?.model&&!full?.year_range&&!full?.oe_number) return null;
                    return (
                      <div style={{display:"flex",gap:5,flexWrap:"wrap",marginTop:3}}>
                        {full?.make&&<span style={{fontSize:10,fontWeight:700,color:"var(--blue)",background:"rgba(96,165,250,.12)",border:"1px solid rgba(96,165,250,.3)",borderRadius:99,padding:"1px 7px"}}>🚗 {full.make}</span>}
                        {full?.model&&<span style={{fontSize:10,fontWeight:700,color:"var(--blue)",background:"rgba(96,165,250,.12)",border:"1px solid rgba(96,165,250,.3)",borderRadius:99,padding:"1px 7px"}}>{full.model}</span>}
                        {full?.year_range&&<span style={{fontSize:10,fontWeight:700,color:"var(--text3)",background:"var(--surface2)",border:"1px solid var(--border)",borderRadius:99,padding:"1px 7px"}}>{full.year_range}</span>}
                        {full?.oe_number&&<span style={{fontSize:10,fontWeight:700,color:"var(--purple)",background:"rgba(167,139,250,.12)",border:"1px solid rgba(167,139,250,.3)",borderRadius:99,padding:"1px 7px",fontFamily:"DM Mono,monospace"}}>{ts("OE")} {full.oe_number}</span>}
                      </div>
                    );
                  })()}
                </div>
                <div><FL label={ts("Qty")}/><input className="inp" type="number" min="1" style={{width:70}} value={it.qty} onChange={e=>updateItem(idx,{qty:Math.max(1,+e.target.value||1)})}/></div>
                <div><FL label={ts("Unit Cost")}/><input className="inp" type="number" min="0" style={{width:90}} value={it.unitCost} onChange={e=>updateItem(idx,{unitCost:+e.target.value||0})}/></div>
                <div><FL label={ts("Bin Location")}/><input className="inp" style={{width:110}} value={it.binLocation} onChange={e=>updateItem(idx,{binLocation:e.target.value})} placeholder="e.g. A1-02"/></div>
                <button className="btn btn-ghost btn-xs" title={ts("Print label(s) for this item now")} onClick={()=>printItemLabel(it)}>{ts("🖨️ Print")}</button>
                {it.sourceType==="own"&&onUpdatePart&&(
                  <button className="btn btn-ghost btn-xs" onClick={()=>openEditItem(idx)}>{ts("✏️ Edit")}</button>
                )}
                {it.sourceType==="catalogue"&&onUpdateCatalogPart&&(
                  <button className="btn btn-ghost btn-xs" onClick={()=>setEditingCatalogIdx(idx)}>{ts("✏️ Edit")}</button>
                )}
              </div>
            </div>
            );
          })}
          {itemsTotalPages>1&&(
            <div style={{display:"flex",justifyContent:"center",alignItems:"center",gap:10,paddingTop:4}}>
              <button className="btn btn-ghost btn-xs" disabled={itemsCurPage===0} onClick={()=>setItemsPage(p=>Math.max(0,p-1))}>{ts("‹ Prev")}</button>
              <span style={{fontSize:12,color:"var(--text3)"}}>{ts("Page")} {itemsCurPage+1} {ts("of")} {itemsTotalPages} ({items.length} {ts("items)")}</span>
              <button className="btn btn-ghost btn-xs" disabled={itemsCurPage>=itemsTotalPages-1} onClick={()=>setItemsPage(p=>Math.min(itemsTotalPages-1,p+1))}>{ts("Next ›")}</button>
            </div>
          )}
        </div>
      )}
      {editingItemIdx!=null&&!editingFullPart&&(
        <Overlay onClose={()=>setEditingItemIdx(null)}>
          <div style={{padding:30,textAlign:"center",color:"var(--text3)"}}>{ts("Loading part…")}</div>
        </Overlay>
      )}
      {editingItemIdx!=null&&editingFullPart&&(
        <SupplierPartModal part={editingFullPart} supplierCode={supplierCode} supplierMarginOptions={marginOptions} ownParts={ownParts}
          onSave={async(data)=>{
            const ok=await onUpdatePart(data);
            if(ok){
              updateItem(editingItemIdx,{name:data.name, sku:supplierCode?`${supplierCode}-${data.part_code}`:data.part_code, image:data.image_url, extraPhotos:data.photos});
              setEditingItemIdx(null);
            }
            return ok;
          }}
          onClose={()=>setEditingItemIdx(null)}/>
      )}
      {editingCatalogIdx!=null&&(
        <CatalogFitmentEditModal part={editingCatalogPart}
          onSave={async(data)=>{
            const ok=await onUpdateCatalogPart(data);
            if(ok){ updateItem(editingCatalogIdx,{name:data.name}); setEditingCatalogIdx(null); }
            return ok;
          }}
          onClose={()=>setEditingCatalogIdx(null)}/>
      )}
      <FD><FL label={ts("Notes")}/><input className="inp" value={notes} onChange={e=>setNotes(e.target.value)}/></FD>
      {items.length>0&&(()=>{
        const diff=+invoiceTotal===0||invoiceTotal===""?null:total-(+invoiceTotal||0);
        return (
        <div style={{background:"var(--surface2)",borderRadius:8,padding:"10px 12px",marginBottom:14,display:"flex",flexDirection:"column",gap:4,fontSize:13}}>
          <div style={{display:"flex",justifyContent:"space-between"}}><span style={{color:"var(--text3)"}}>{ts("Total Qty")}</span><span style={{fontWeight:700}}>{totalQty}</span></div>
          <div style={{display:"flex",justifyContent:"space-between"}}><span style={{color:"var(--text3)"}}>{ts("Items")}</span><span>{fmtAmt(itemsTotal)}</span></div>
          {shippingNum>0&&<div style={{display:"flex",justifyContent:"space-between"}}><span style={{color:"var(--text3)"}}>{ts("Shipping")}</span><span>{fmtAmt(shippingNum)}</span></div>}
          {customsLocal>0&&<div style={{display:"flex",justifyContent:"space-between"}}><span style={{color:"var(--text3)"}}>{ts("Customs (")}{customsCostUsd} {ts("USD ×")} {exchangeRate})</span><span>{fmtAmt(customsLocal)}</span></div>}
          <div style={{display:"flex",justifyContent:"space-between",fontWeight:800,fontSize:15,paddingTop:6,borderTop:"1px solid var(--border)"}}>
            <span>{ts("Total Landed Cost")}</span><span>{fmtAmt(total)}</span>
          </div>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",paddingTop:6,borderTop:"1px solid var(--border)"}}>
            <span style={{color:"var(--text3)"}}>{ts("Invoice Total (from paper invoice)")}</span>
            <input className="inp" type="number" min="0" style={{width:110,textAlign:"right"}} value={invoiceTotal} onChange={e=>setInvoiceTotal(e.target.value)} placeholder="0"/>
          </div>
          {diff!==null&&(
            <div style={{display:"flex",justifyContent:"space-between",fontWeight:700,color:Math.abs(diff)<0.01?"var(--green)":"var(--red)"}}>
              <span>{ts("Difference")}</span><span>{Math.abs(diff)<0.01?ts("✅ Matches"):`${diff>0?"+":""}${fmtAmt(diff)}`}</span>
            </div>
          )}
        </div>
        );
      })()}
      {!alreadyStocked&&<label style={{display:"flex",alignItems:"center",gap:8,fontSize:13,marginBottom:6,cursor:"pointer"}}>
        <input type="checkbox" checked={printLabels} onChange={e=>setPrintLabels(e.target.checked)}/>
        {ts("🖨️ Print labels after saving")}
      </label>}
      <div style={{fontSize:12,color:"var(--text3)",marginBottom:14}}>
        {alreadyStocked
          ? ts("Only lines you actually change (qty, add, or remove) will move live stock — everything else is left untouched.")
          : tsf("This only records the invoice{0} — your stock stays unchanged until you count everything and click \"Add Stock to System\" on it back in Purchase Invoices.", printLabels?" and prints labels":"")}
      </div>
      <div style={{display:"flex",gap:10}}>
        <button className="btn btn-ghost" style={{flex:1}} onClick={handleClose}>{ts("Cancel")}</button>
        <button className="btn btn-primary" style={{flex:2}} onClick={submit} disabled={saving||items.length===0}>{saving?ts("Saving…"):alreadyStocked?ts("✅ Save & Adjust Stock"):printLabels?ts("✅ Save & Print Labels"):ts("✅ Save Invoice")}</button>
      </div>
      {zoomImage&&<PartImageZoom images={zoomImage.images} title={zoomImage.title} onClose={()=>setZoomImage(null)}/>}
    </Overlay>
  );
}

// ═══ SUPPLIER-OWNED STOCK PAGES ═══
// Suppliers hold their own stock (qty + location) for both catalogue-linked parts
// (stock/bin_location on their part_suppliers link row, keyed by _linkId) and their
// own self-added parts (stock/bin_location directly on supplier_parts). Combined
// into one editable list here since a supplier doesn't care which table a part
// technically lives in — it's all "my stock" to them.
export function SupplierStockPage({existingParts=[], ownParts=[], supplierCode="", onSaveField, onZeroMainStock, onRefresh}) {
  const [editing, setEditing] = useState(null); // {sourceType,id}
  const [stockVal, setStockVal] = useState("");
  const [binVal, setBinVal] = useState("");
  const [saving, setSaving] = useState(false);
  const [zeroing, setZeroing] = useState(false);
  const [search, setSearch] = useState("");
  const [zoomImg, setZoomImg] = useState(null);

  // Detects this supplier's own SKU prefix (e.g. "MCK-") straight from their
  // catalogue SKUs — always accurate, unlike trusting supplierCode/user.supplier_code
  // alone, which falls back to the full company name (not the short prefix) whenever
  // suppliers.code is blank. Used both to prefix self-added parts' SKUs for display
  // (matching how My Parts already shows them) and to scope "Zero VelGenius Stock".
  const detectedPrefix=(()=>{
    const counts={};
    for(const p of existingParts){
      const m=(p.sku||"").match(/^([A-Z0-9]+)-/i);
      if(m) counts[m[1].toUpperCase()]=(counts[m[1].toUpperCase()]||0)+1;
    }
    return Object.entries(counts).sort((a,b)=>b[1]-a[1])[0]?.[0]||"";
  })();
  const codePrefix=detectedPrefix||(supplierCode||"").trim().toUpperCase();

  const rows = [
    ...existingParts.map(p=>({sourceType:"catalogue", id:p._linkId, sku:p.sku, name:p.name, stock:p._supplierStock??0, bin:p._supplierBinLocation||"", make:p.make||"", model:p.model||"", year_range:p.year_range||"", image:p.image_url||""})),
    ...ownParts.map(p=>({sourceType:"own", id:p.id, sku:codePrefix?`${codePrefix}-${p.part_code}`:p.part_code, name:p.name, stock:p.stock??0, bin:p.bin_location||"", make:p.make||"", model:p.model||"", year_range:p.year_range||"", image:p.image_url||"", part_condition:p.part_condition||"", grade:p.grade||"", colour:p.colour||""})),
  ].sort((a,b)=>(a.name||"").localeCompare(b.name||""));
  const staleMainStockCount = existingParts.filter(p=>+p.stock>0&&codePrefix&&(p.sku||"").toUpperCase().startsWith(codePrefix+"-")).length;

  const searchKeywords=search.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const visibleRows=searchKeywords.length
    ? rows.filter(row=>matchesSearch(searchBlob(row,row.sku),searchKeywords))
    : rows;

  const startEdit=(row)=>{setEditing({sourceType:row.sourceType,id:row.id});setStockVal(String(row.stock));setBinVal(row.bin);};
  const save=async()=>{
    setSaving(true);
    await onSaveField(editing.sourceType, editing.id, {stock:+stockVal||0, binLocation:binVal});
    setSaving(false); setEditing(null);
  };
  const runZeroMainStock=async()=>{
    if(!window.confirm(`Zero VelGenius's own inventory count for ${staleMainStockCount} of your "${codePrefix}-" catalogue part${staleMainStockCount>1?"s":""}? This only affects the old shared stock number on parts whose SKU starts with "${codePrefix}-" — your own stock (shown above) is untouched, and no other supplier's parts are touched. Do this once your own stock is set correctly, so VelGenius doesn't also show these as held in-house.`)) return;
    setZeroing(true);
    await onZeroMainStock();
    setZeroing(false);
  };

  return (
    <div className="fu">
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:20}}>
        <div>
          <h1 style={{fontSize:20,fontWeight:700}}>{ts("📊 My Stock")}</h1>
          <p style={{color:"var(--text3)",fontSize:13,marginTop:3}}>{searchKeywords.length?`${visibleRows.length} of ${rows.length}`:rows.length} {ts("parts — your own qty & location")}</p>
        </div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
          {onRefresh&&<button className="btn btn-ghost btn-sm" onClick={onRefresh}>{ts("↺ Refresh")}</button>}
          {onZeroMainStock&&staleMainStockCount>0&&(
            <button className="btn btn-ghost btn-sm" style={{color:"var(--red)"}} disabled={zeroing} onClick={runZeroMainStock}>
              {zeroing?"…":tsf("🧹 Zero VelGenius Stock ({0})", staleMainStockCount)}
            </button>
          )}
        </div>
      </div>
      {onZeroMainStock&&staleMainStockCount>0&&(
        <div style={{fontSize:12,color:"var(--text3)",marginTop:-12,marginBottom:16}}>
          {staleMainStockCount} {ts("catalogue part")}{staleMainStockCount>1?"s":""} {ts("still show")}{staleMainStockCount>1?"":"s"} {ts("a nonzero VelGenius-side stock count from before you took over your own stock — the \"Zero VelGenius Stock\" button clears just that old number, not your own.")}
        </div>
      )}
      <input className="inp" style={{marginBottom:14,maxWidth:420,textTransform:"uppercase"}} value={search} onChange={e=>setSearch(e.target.value.toUpperCase())}
        placeholder={ts("🔍 Search by SKU, name, make, model…")}/>
      {rows.length===0 ? (
        <div className="card" style={{padding:44,textAlign:"center",color:"var(--text3)"}}>{ts("No parts yet.")}</div>
      ) : visibleRows.length===0 ? (
        <div className="card" style={{padding:44,textAlign:"center",color:"var(--text3)"}}>{ts("No parts match \"")}{search}"</div>
      ) : (
        <div className="card" style={{overflow:"hidden"}}>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th></th><th>{ts("SKU")}</th><th>{ts("Name")}</th><th>{ts("Make / Model / Year")}</th><th>{ts("Source")}</th><th>{ts("Stock")}</th><th>{ts("Location")}</th><th>{ts("Actions")}</th></tr></thead>
              <tbody>
                {visibleRows.map(row=>{
                  const isEditing=editing&&editing.sourceType===row.sourceType&&editing.id===row.id;
                  return (
                    <tr key={`${row.sourceType}-${row.id}`}>
                      <td style={{width:80}}>
                        <div style={{width:72,height:72,borderRadius:8,overflow:"hidden",background:"var(--surface3)",display:"flex",alignItems:"center",justifyContent:"center",cursor:row.image?"zoom-in":"default"}}
                          onClick={()=>row.image&&setZoomImg(toImgUrl(row.image))}>
                          {row.image
                            ? <img src={toImgUrl(row.image)} alt="" style={{width:"100%",height:"100%",objectFit:"contain"}} onError={e=>e.target.style.display="none"}/>
                            : <span style={{fontSize:28,opacity:.3}}>🖼</span>}
                        </div>
                      </td>
                      <td style={{fontFamily:"DM Mono,monospace",fontSize:12}}>{row.sku||"—"}</td>
                      <td>{row.name}<PartTags p={row}/></td>
                      <td style={{fontSize:12,color:(row.make||row.model||row.year_range)?"var(--text)":"var(--text3)"}}>{[row.make,row.model,row.year_range].filter(Boolean).join(" · ")||"—"}</td>
                      <td><span className="badge" style={{fontSize:11,background:row.sourceType==="catalogue"?"rgba(96,165,250,.12)":"rgba(52,211,153,.12)",color:row.sourceType==="catalogue"?"var(--blue)":"var(--green)"}}>{row.sourceType==="catalogue"?ts("Catalogue"):ts("My Part")}</span></td>
                      {isEditing ? (
                        <>
                          <td><input className="inp" type="number" min="0" style={{width:80}} value={stockVal} onChange={e=>setStockVal(e.target.value)}/></td>
                          <td><input className="inp" style={{width:110}} value={binVal} onChange={e=>setBinVal(e.target.value)} placeholder="e.g. A1-02"/></td>
                          <td>
                            <div style={{display:"flex",gap:5}}>
                              <button className="btn btn-ghost btn-xs" onClick={()=>setEditing(null)} disabled={saving}>{ts("Cancel")}</button>
                              <button className="btn btn-primary btn-xs" onClick={save} disabled={saving}>{saving?"…":ts("💾 Save")}</button>
                            </div>
                          </td>
                        </>
                      ) : (
                        <>
                          <td style={{fontWeight:700,color:row.stock>0?"var(--green)":"var(--red)"}}>{row.stock}</td>
                          <td style={{color:"var(--text3)"}}>{row.bin||"—"}</td>
                          <td><button className="btn btn-ghost btn-xs" onClick={()=>startEdit(row)}>{ts("✏️ Edit")}</button></td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {zoomImg&&<ImgLightbox url={zoomImg} onClose={()=>setZoomImg(null)}/>}
    </div>
  );
}

// Own top-level tab (previously buried at the bottom of My Stock, which made it
// hard to find) — receive/record purchase invoices and, separately, commit their
// stock into the system once the physical count is verified.
export function SupplierPurchaseInvoicesPage({existingParts=[], ownParts=[], supplierCode="", purchaseInvoices=[], purchaseInvoiceItems=[], marginOptions=null,
  onSavePurchaseInvoice, onQuickAddPart, onUpdatePart, onUpdateCatalogPart, onApplyPurchaseInvoiceStock, onRefresh}) {
  const [showReceive, setShowReceive] = useState(false);
  const [continuingInvoice, setContinuingInvoice] = useState(null); // the pending invoice row being resumed, or null for a fresh one
  const [applyingId, setApplyingId] = useState(null);

  // Same SKU-prefix detection as My Stock (from real catalogue SKUs, not
  // supplierCode, which can be the full company name when suppliers.code is blank).
  const codePrefix=(()=>{
    const counts={};
    for(const p of existingParts){
      const m=(p.sku||"").match(/^([A-Z0-9]+)-/i);
      if(m) counts[m[1].toUpperCase()]=(counts[m[1].toUpperCase()]||0)+1;
    }
    return Object.entries(counts).sort((a,b)=>b[1]-a[1])[0]?.[0]||(supplierCode||"").trim().toUpperCase();
  })();

  return (
    <div className="fu">
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:20}}>
        <div>
          <h1 style={{fontSize:20,fontWeight:700}}>{ts("📥 Purchase Invoices")}</h1>
          <p style={{color:"var(--text3)",fontSize:13,marginTop:3}}>{purchaseInvoices.length} {ts("invoice")}{purchaseInvoices.length!==1?"s":""} {ts("— record stock coming onto your own shelf")}</p>
        </div>
        <div style={{display:"flex",gap:8}}>
          {onRefresh&&<button className="btn btn-ghost btn-sm" onClick={onRefresh}>{ts("↺ Refresh")}</button>}
          <button className="btn btn-primary btn-sm" onClick={()=>setShowReceive(true)}>{ts("📥 Receive Stock")}</button>
        </div>
      </div>
      {(showReceive||continuingInvoice)&&(
        <SupplierPurchaseInvoiceModal existingParts={existingParts} ownParts={ownParts} supplierCode={codePrefix} marginOptions={marginOptions} onQuickAddPart={onQuickAddPart} onUpdatePart={onUpdatePart} onUpdateCatalogPart={onUpdateCatalogPart}
          editingInvoice={continuingInvoice} editingItems={continuingInvoice?purchaseInvoiceItems.filter(it=>it.invoice_id===continuingInvoice.id):[]}
          alreadyStocked={continuingInvoice?.status==="received"}
          onCancel={()=>{setShowReceive(false);setContinuingInvoice(null);}}
          onSave={async(data)=>{await onSavePurchaseInvoice(data);setShowReceive(false);setContinuingInvoice(null);}}/>
      )}
      {purchaseInvoices.length===0 ? (
        <div className="card" style={{padding:44,textAlign:"center",color:"var(--text3)"}}>{ts("No purchase invoices yet — click \"Receive Stock\" to record one.")}</div>
      ) : (
        <div style={{display:"flex",flexDirection:"column",gap:8}}>
          {purchaseInvoices.map(inv=>{
            const its=purchaseInvoiceItems.filter(it=>it.invoice_id===inv.id);
            const pending=inv.status!=="received";
            // Same reconciliation the Receive Stock form shows while typing — surface
            // it here too, since this may be reopened well after that screen closed.
            // A real mismatch blocks committing stock until it's fixed (via Continue),
            // rather than letting a miscounted/mistyped invoice silently go onto shelf.
            const diff=inv.invoice_total!=null?inv.total-inv.invoice_total:null;
            const hasMismatch=diff!=null&&Math.abs(diff)>=1;
            return (
              <div key={inv.id} className="card" style={{padding:14}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                  <div>
                    <div style={{fontWeight:700,fontSize:13}}>{inv.invoice_no||inv.id}{inv.from_name?` · ${inv.from_name}`:""}</div>
                    <div style={{fontSize:11,color:"var(--text3)"}}>{inv.invoice_date||fmtDT(inv.created_at)} · {inv.total_qty||its.reduce((s,it)=>s+it.qty,0)} {ts("units ·")} {fmtAmt(inv.total)}</div>
                    {diff!=null&&(
                      <div style={{fontSize:11,fontWeight:700,marginTop:2,color:hasMismatch?"var(--red)":"var(--green)"}}>
                        {hasMismatch?tsf("⚠️ Difference: {0}{1} vs invoice total {2}", diff>0?"+":"", fmtAmt(diff), fmtAmt(inv.invoice_total)):ts("✅ Matches invoice total")}
                      </div>
                    )}
                  </div>
                  <div style={{display:"flex",gap:8,alignItems:"center"}}>
                    <span className="badge" style={{fontSize:11,
                      background:pending?"rgba(251,191,36,.15)":"rgba(52,211,153,.12)",
                      color:pending?"var(--yellow)":"var(--green)"}}>{pending?ts("⏳ Not yet in system"):ts("✅ In system")}</span>
                    <button className="btn btn-ghost btn-xs" onClick={()=>setContinuingInvoice(inv)}>{pending?ts("✏️ Continue"):ts("✏️ Edit Items")}</button>
                    {pending&&onApplyPurchaseInvoiceStock&&(
                      <button className="btn btn-primary btn-xs" disabled={applyingId===inv.id||hasMismatch}
                        title={hasMismatch?ts("Fix the difference (Continue → adjust items/costs) before adding stock"):undefined}
                        onClick={async()=>{
                          if(!window.confirm(`Add ${inv.total_qty||its.reduce((s,it)=>s+it.qty,0)} units from this invoice to your stock? Do this once you've verified the physical count.`)) return;
                          setApplyingId(inv.id);
                          await onApplyPurchaseInvoiceStock(inv.id);
                          setApplyingId(null);
                        }}>
                        {applyingId===inv.id?ts("Adding…"):hasMismatch?ts("⚠️ Fix difference first"):ts("✅ Add Stock to System")}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Same start -> count -> complete shape as the main app's admin StockTakePage,
// scoped to this supplier's own items (both sources) instead of branch inventory.
export function SupplierStockTakePage({stockTakes=[], items=[], onStart, onOpen, onSaveCount, onComplete, onDelete, onRefresh}) {
  const [openId, setOpenId] = useState(null);
  const [starting, setStarting] = useState(false);
  const [name, setName] = useState("");
  const [counts, setCounts] = useState({}); // itemId -> value while typing, before it's saved on blur

  const openTake=async(stId)=>{ setOpenId(stId); await onOpen(stId); };
  const removeTake=async(e,stId)=>{
    e.stopPropagation();
    await onDelete(stId);
    if(openId===stId) setOpenId(null);
  };
  const start=async()=>{
    setStarting(true);
    const stId=await onStart(name);
    setStarting(false); setName("");
    if(stId) openTake(stId);
  };
  const saveOne=async(item)=>{
    const v=counts[item.id];
    if(v==null||v==="") return;
    await onSaveCount(item.id, +v, item.system_qty);
  };
  const currentTake=stockTakes.find(st=>st.id===openId);

  return (
    <div className="fu">
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:20}}>
        <div>
          <h1 style={{fontSize:20,fontWeight:700}}>{ts("🔢 My Stock Take")}</h1>
          <p style={{color:"var(--text3)",fontSize:13,marginTop:3}}>{ts("Count your own stock — catalogue parts and your own parts together")}</p>
        </div>
        {onRefresh&&<button className="btn btn-ghost btn-sm" onClick={onRefresh}>{ts("↺ Refresh")}</button>}
      </div>

      <div className="card" style={{padding:14,marginBottom:16,display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}>
        <input className="inp" style={{flex:1,minWidth:180}} placeholder={tsf("Stock Take {0}", new Date().toLocaleDateString())} value={name} onChange={e=>setName(e.target.value)}/>
        <button className="btn btn-primary btn-sm" onClick={start} disabled={starting}>{starting?ts("Starting…"):ts("+ Start New Stock Take")}</button>
      </div>

      <div style={{display:"flex",flexDirection:"column",gap:8,marginBottom:20}}>
        {stockTakes.length===0
          ? <div className="card" style={{padding:30,textAlign:"center",color:"var(--text3)"}}>{ts("No stock takes yet.")}</div>
          : stockTakes.map(st=>(
            <div key={st.id} className="card" style={{padding:12,display:"flex",justifyContent:"space-between",alignItems:"center",cursor:"pointer",border:openId===st.id?"1px solid var(--accent)":undefined}} onClick={()=>openTake(st.id)}>
              <div>
                <div style={{fontWeight:700,fontSize:13}}>{st.name}</div>
                <div style={{fontSize:11,color:"var(--text3)"}}>{st.created_at?new Date(st.created_at).toLocaleString():""}</div>
              </div>
              <div style={{display:"flex",gap:8,alignItems:"center"}}>
                <span className="badge" style={{fontSize:11,background:st.status==="completed"?"rgba(52,211,153,.12)":"rgba(251,191,36,.15)",color:st.status==="completed"?"var(--green)":"var(--yellow)"}}>{st.status==="completed"?ts("✅ Completed"):ts("🔓 Open")}</span>
                {onDelete&&<button className="btn btn-ghost btn-xs" title={ts("Delete this stock take")} onClick={e=>removeTake(e,st.id)}>🗑</button>}
              </div>
            </div>
          ))}
      </div>

      {currentTake&&(
        <div className="card" style={{overflow:"hidden"}}>
          <div style={{padding:"10px 14px",borderBottom:"1px solid var(--border)",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
            <div style={{fontWeight:700}}>{currentTake.name}</div>
            {currentTake.status==="open"&&<button className="btn btn-primary btn-sm" onClick={()=>onComplete(currentTake.id)}>{ts("✅ Complete & Apply")}</button>}
          </div>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>{ts("SKU")}</th><th>{ts("Item")}</th><th>{ts("Location")}</th><th>{ts("System Qty")}</th><th>{ts("Counted Qty")}</th><th>{ts("Variance")}</th></tr></thead>
              <tbody>
                {items.filter(i=>i.stock_take_id===currentTake.id).map(item=>(
                  <tr key={item.id}>
                    <td style={{fontFamily:"DM Mono,monospace",fontSize:12}}>{item.sku||"—"}</td>
                    <td>{item.item_name}</td>
                    <td style={{color:"var(--text3)"}}>{item.bin_location||"—"}</td>
                    <td>{item.system_qty}</td>
                    <td>
                      {currentTake.status==="open" ? (
                        <input className="inp" type="number" style={{width:80}}
                          value={counts[item.id]??(item.counted_qty??"")}
                          onChange={e=>setCounts(p=>({...p,[item.id]:e.target.value}))}
                          onBlur={()=>saveOne(item)}/>
                      ) : (item.counted_qty??"—")}
                    </td>
                    <td style={{fontWeight:700,color:item.variance>0?"var(--green)":item.variance<0?"var(--red)":"var(--text3)"}}>{item.variance??"—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// Scan-driven stock TAKE (cycle count) — verifies location, not a raw stock-adder.
// Uses the exact same supplier_stock_takes/supplier_stock_take_items tables as the
// manually-typed "My Stock Take" page, so a scan session shows up there too and
// Complete applies identically. Flow: scan a shelf/bin QR (printed labels encode
// "#<binName>", see openShelfLabelWindow) to set the active location, then scan part
// QR/labels (encode the SKU, see openPartLabelsWindow) one at a time — each scan
// bumps that item's counted_qty by 1, green if it's at its recorded bin_location (or
// has none on file yet), red with a keep/move prompt if it's scanned somewhere else.
// Nothing touches live stock until "Finish & Update Stock" (onComplete) — same
// staged-until-complete model the manual count already uses.
export function SupplierScanStockPage({stockTakes=[], items=[], supplierCode="", onStart, onOpen, onScanCount, onManualSet, onComplete, onDelete}) {
  const openTake = stockTakes.find(st=>st.status==="open");
  const [activeTakeId, setActiveTakeId] = useState(openTake?.id||null);
  const [loadingTake, setLoadingTake] = useState(false);
  const [starting, setStarting] = useState(false);
  const [name, setName] = useState("");
  const [activeLocation, setActiveLocation] = useState("");
  const [scanning, setScanning] = useState(false);
  const [supported, setSupported] = useState(null);
  const [err, setErr] = useState("");
  const [log, setLog] = useState([]); // recent scan feedback, newest first
  const [manualCode, setManualCode] = useState("");
  const [pendingMismatch, setPendingMismatch] = useState(null); // {item, foundLocation} awaiting keep/move choice
  const [editingId, setEditingId] = useState(null); // stock-take item id currently in manual-adjust mode
  const [editQty, setEditQty] = useState("");
  const [editLoc, setEditLoc] = useState("");
  const [finishing, setFinishing] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);
  const lastRef = useRef({code:"", ts:0}); // debounce: a held phone re-detects the same code every ~400ms
  const openedRef = useRef(null); // last take id we've already called onOpen for

  // Adopt whichever take is open server-side (e.g. after a refresh) and load its items once.
  useEffect(()=>{
    if(openTake && openTake.id!==activeTakeId) setActiveTakeId(openTake.id);
    if(!openTake && activeTakeId) setActiveTakeId(null);
  },[openTake?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>{
    if(activeTakeId && openedRef.current!==activeTakeId){
      openedRef.current=activeTakeId;
      setLoadingTake(true);
      onOpen(activeTakeId).finally(()=>setLoadingTake(false));
    }
  },[activeTakeId]); // eslint-disable-line react-hooks/exhaustive-deps

  const takeItems = activeTakeId ? items.filter(i=>i.stock_take_id===activeTakeId) : [];

  // The detection loop below is set up once (camera can't be restarted every render
  // without flicker/permission re-prompts), so it closes over stale state forever —
  // refs give it a way to always read the CURRENT location/pending-mismatch/items instead.
  const activeLocationRef = useRef(activeLocation);
  useEffect(()=>{ activeLocationRef.current = activeLocation; },[activeLocation]);
  const pendingRef = useRef(pendingMismatch);
  useEffect(()=>{ pendingRef.current = pendingMismatch; },[pendingMismatch]);
  const itemsRef = useRef(takeItems);
  useEffect(()=>{ itemsRef.current = takeItems; });

  const pushLog=(msg,type="ok")=>setLog(prev=>[{msg,type,ts:Date.now()},...prev].slice(0,15));

  // Self-added ("own") parts print labels with the supplier-code prefix (see
  // openPartLabelsWindow) but supplier_stock_take_items.sku stores the raw part_code
  // (same as startSupplierStockTake) — normalize both ways so either scan matches.
  const skuMatches = (item, code) => {
    const raw=(item.sku||"").trim().toUpperCase();
    const u=code.toUpperCase();
    if(raw===u) return true;
    if(item.source_type==="own" && supplierCode) return `${supplierCode}-${raw}`.toUpperCase()===u;
    return false;
  };

  const handleCode=async(raw)=>{
    const code=(raw||"").trim();
    if(!code) return;
    if(lastRef.current.code===code && Date.now()-lastRef.current.ts<2200) return; // same code still in frame
    lastRef.current={code,ts:Date.now()};
    if(pendingRef.current) return; // a mismatch prompt is already up — ignore scans until resolved

    if(code.startsWith("#")){
      const loc=code.slice(1).trim();
      if(!loc) return;
      setActiveLocation(loc);
      pushLog(`📍 Location set: ${loc}`,"loc");
      return;
    }
    if(!activeLocationRef.current){
      pushLog(`⚠️ Scan a location label first`,"err");
      return;
    }
    const item=itemsRef.current.find(i=>skuMatches(i,code));
    if(!item){
      pushLog(`❌ Not found in this stock take: ${code}`,"err");
      return;
    }
    const recordedLoc=(item.counted_location??item.bin_location??"").trim();
    if(!recordedLoc || recordedLoc.toUpperCase()===activeLocationRef.current.toUpperCase()){
      const setLocation = !recordedLoc; // first time this item's location is being established
      await onScanCount(item.id, activeLocationRef.current, setLocation);
      pushLog(`✅ ${item.sku} correct @ ${activeLocationRef.current} (now ${(+item.counted_qty||0)+1})`,"ok");
    } else {
      setPendingMismatch({item, foundLocation:activeLocationRef.current});
    }
  };

  const resolveMismatch=async(doMove)=>{
    const {item,foundLocation}=pendingMismatch;
    setPendingMismatch(null);
    await onScanCount(item.id, foundLocation, doMove);
    const newCount=(+item.counted_qty||0)+1;
    if(doMove) pushLog(`↔️ ${item.sku} moved ${item.bin_location||"(none)"} → ${foundLocation}, counted (now ${newCount})`,"ok");
    else pushLog(`⚠️ ${item.sku} counted @ ${foundLocation} but kept recorded at ${item.bin_location||"(none)"} (now ${newCount})`,"err");
  };

  const startEdit=(item)=>{
    setEditingId(item.id);
    setEditQty(String(item.counted_qty??""));
    setEditLoc(item.counted_location??item.bin_location??"");
  };
  const saveEdit=async(item)=>{
    const qty=Math.max(0,Math.round(+editQty||0));
    await onManualSet(item.id, qty, editLoc);
    setEditingId(null);
    pushLog(`✏️ ${item.sku} set to qty ${qty} @ ${editLoc||"(none)"}`,"loc");
  };

  const finish=async()=>{
    if(!activeTakeId) return;
    if(!window.confirm(ts("Finish this stock take? Counted quantities and locations will be written to your live stock."))) return;
    setFinishing(true);
    await onComplete(activeTakeId);
    setFinishing(false);
    setActiveTakeId(null); openedRef.current=null;
    setActiveLocation(""); setLog([]);
  };

  const startTake=async()=>{
    setStarting(true);
    const stId=await onStart(name);
    setStarting(false); setName("");
    if(stId) setActiveTakeId(stId);
  };

  const discardTake=async()=>{
    if(!activeTakeId) return;
    await onDelete(activeTakeId);
    setActiveTakeId(null); openedRef.current=null;
    setActiveLocation(""); setLog([]);
  };

  const stopCamera=()=>{
    clearInterval(timerRef.current);
    streamRef.current?.getTracks().forEach(t=>t.stop());
    streamRef.current=null;
    setScanning(false);
  };

  useEffect(()=>{
    const ok=typeof BarcodeDetector!=="undefined";
    setSupported(ok);
    if(!ok) return;
    (async()=>{
      try{
        const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:"environment"},audio:false});
        streamRef.current=stream;
        if(videoRef.current){ videoRef.current.srcObject=stream; await videoRef.current.play(); }
        setScanning(true);
        const detector=new BarcodeDetector({formats:["qr_code","code_128","code_39","ean_13"]});
        timerRef.current=setInterval(async()=>{
          if(!videoRef.current||videoRef.current.readyState<2) return;
          try{ const codes=await detector.detect(videoRef.current); if(codes.length>0) handleCode(codes[0].rawValue); }catch{}
        },400);
      }catch(e){ setErr("Camera error: "+e.message); }
    })();
    return ()=>stopCamera();
  },[]); // eslint-disable-line react-hooks/exhaustive-deps -- camera starts once; refs keep it fed with fresh state

  // ── No open stock take yet — start one before scanning can begin ──
  if(!activeTakeId){
    return (
      <div className="fu">
        <div style={{marginBottom:16}}>
          <h1 style={{fontSize:20,fontWeight:700}}>{ts("📷 Scan Stock Take")}</h1>
          <p style={{color:"var(--text3)",fontSize:13,marginTop:3}}>
            {ts("Scan a shelf/bin label, then scan parts one at a time to verify they're in the right place and tally what's found.")}
          </p>
        </div>
        <div className="card" style={{padding:14,display:"flex",gap:10,alignItems:"center",flexWrap:"wrap",maxWidth:420}}>
          <input className="inp" style={{flex:1,minWidth:180}} placeholder={tsf("Stock Take {0}", new Date().toLocaleDateString())} value={name} onChange={e=>setName(e.target.value)}/>
          <button className="btn btn-primary btn-sm" onClick={startTake} disabled={starting}>{starting?ts("Starting…"):ts("▶ Start Stock Take")}</button>
        </div>
      </div>
    );
  }

  const countedN = takeItems.filter(i=>i.counted_qty!=null).length;
  const shortages = takeItems
    .map(i=>({...i, short:(+i.system_qty||0)-(+i.counted_qty||0)}))
    .filter(i=>i.short>0)
    .sort((a,b)=>b.short-a.short);

  return (
    <div className="fu">
      <div style={{marginBottom:16,display:"flex",justifyContent:"space-between",alignItems:"flex-start",flexWrap:"wrap",gap:8}}>
        <div>
          <h1 style={{fontSize:20,fontWeight:700}}>{ts("📷 Scan Stock Take")}</h1>
          <p style={{color:"var(--text3)",fontSize:13,marginTop:3}}>
            {ts("Scan a shelf/bin label first, then scan parts — green if they're where the system expects, red if not.")}
          </p>
        </div>
        <button className="btn btn-ghost btn-xs" style={{color:"var(--red)"}} onClick={discardTake}>{ts("🗑 Discard")}</button>
      </div>

      <div className="card" style={{padding:14,marginBottom:14,display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:8}}>
        <div style={{fontSize:13}}>{ts("📍 Active location:")} <strong style={{fontFamily:"DM Mono,monospace",color:activeLocation?"var(--accent)":"var(--text3)"}}>{activeLocation||ts("— scan a bin label —")}</strong></div>
        <button className="btn btn-primary btn-xs" onClick={()=>{setActiveLocation("");pushLog("📍 Ready — scan the next location","loc");}}>{ts("📍 Scan New Location")}</button>
      </div>

      {supported!==false ? (
        <div style={{position:"relative",borderRadius:12,overflow:"hidden",background:"#000",aspectRatio:"4/3",marginBottom:14,maxWidth:420}}>
          <video ref={videoRef} style={{width:"100%",height:"100%",objectFit:"cover",display:"block"}} playsInline muted/>
          <div style={{position:"absolute",inset:0,display:"flex",alignItems:"center",justifyContent:"center",pointerEvents:"none"}}>
            <div style={{width:200,height:140,border:"2.5px solid rgba(52,211,153,.9)",borderRadius:14,boxShadow:"0 0 0 9999px rgba(0,0,0,.38)"}}/>
          </div>
          <div style={{position:"absolute",bottom:8,left:0,right:0,textAlign:"center",color:"rgba(255,255,255,.8)",fontSize:11}}>
            {scanning?ts("Point at a location or part label"):ts("Starting camera…")}
          </div>
        </div>
      ) : (
        <div className="card" style={{padding:16,marginBottom:14,maxWidth:420}}>
          <div style={{fontSize:13,marginBottom:8}}>{ts("Camera scanning isn't supported on this browser/device. Type a code manually:")}</div>
          <div style={{display:"flex",gap:8}}>
            <input className="inp" value={manualCode} onChange={e=>setManualCode(e.target.value)} placeholder={ts("#A1-02 (location) or a SKU")} onKeyDown={e=>{if(e.key==="Enter"){handleCode(manualCode);setManualCode("");}}}/>
            <button className="btn btn-primary btn-sm" onClick={()=>{handleCode(manualCode);setManualCode("");}}>{ts("Go")}</button>
          </div>
        </div>
      )}
      {err&&<div style={{color:"var(--red)",fontSize:12,marginBottom:10}}>{err}</div>}

      {pendingMismatch&&(
        <div className="card" style={{padding:14,marginBottom:14,border:"1.5px solid var(--red)",maxWidth:420}}>
          <div style={{fontWeight:700,marginBottom:6,color:"var(--red)"}}>⚠️ {pendingMismatch.item.item_name} ({pendingMismatch.item.sku})</div>
          <div style={{fontSize:13,marginBottom:10}}>{ts("Should be at")} <strong>{pendingMismatch.item.counted_location??pendingMismatch.item.bin_location??ts("(no location on file)")}</strong> {ts("— found here at")} <strong style={{color:"var(--accent)"}}>{pendingMismatch.foundLocation}</strong>{ts(". Still counts either way.")}</div>
          <div style={{display:"flex",gap:8}}>
            <button className="btn btn-ghost btn-sm" style={{flex:1}} onClick={()=>resolveMismatch(false)}>{ts("Keep recorded at")} {pendingMismatch.item.bin_location||ts("(none)")}</button>
            <button className="btn btn-primary btn-sm" style={{flex:1}} onClick={()=>resolveMismatch(true)}>{ts("Move to")} {pendingMismatch.foundLocation}</button>
          </div>
        </div>
      )}

      <div style={{display:"flex",flexDirection:"column",gap:6,maxWidth:420,marginBottom:20}}>
        {log.map((l,i)=>(
          <div key={l.ts+"-"+i} style={{fontSize:12,padding:"6px 10px",borderRadius:6,
            background:l.type==="err"?"rgba(248,113,113,.1)":l.type==="loc"?"rgba(96,165,250,.1)":"rgba(52,211,153,.1)",
            color:l.type==="err"?"var(--red)":l.type==="loc"?"var(--blue)":"var(--green)"}}>
            {l.msg}
          </div>
        ))}
      </div>

      <div className="card" style={{overflow:"hidden"}}>
        <div style={{padding:"10px 14px",borderBottom:"1px solid var(--border)",display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:8}}>
          <div style={{fontWeight:700}}>{ts("📋 Still Short")} {loadingTake?"":tsf("— {0}/{1} items counted", countedN, takeItems.length)}</div>
          <button className="btn btn-primary btn-sm" onClick={finish} disabled={finishing}>{finishing?ts("Finishing…"):ts("✅ Finish & Update Stock")}</button>
        </div>
        {loadingTake ? (
          <div style={{padding:24,textAlign:"center",color:"var(--text3)"}}>{ts("Loading…")}</div>
        ) : shortages.length===0 ? (
          <div style={{padding:24,textAlign:"center",color:"var(--text3)"}}>{ts("No shortages — everything counted matches or exceeds system qty. 🎉")}</div>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>{ts("SKU")}</th><th>{ts("Item")}</th><th>{ts("Expected Location")}</th><th>{ts("System")}</th><th>{ts("Counted")}</th><th>{ts("Short")}</th><th></th></tr></thead>
              <tbody>
                {shortages.map(item=>(
                  <tr key={item.id}>
                    <td style={{fontFamily:"DM Mono,monospace",fontSize:12}}>{item.sku||"—"}</td>
                    <td>{item.item_name}</td>
                    <td style={{color:"var(--text3)"}}>{item.counted_location??item.bin_location??"—"}</td>
                    <td>{item.system_qty}</td>
                    <td>{item.counted_qty??0}</td>
                    <td style={{fontWeight:700,color:"var(--red)"}}>{item.short}</td>
                    <td>
                      {editingId===item.id ? (
                        <div style={{display:"flex",gap:4,alignItems:"center"}}>
                          <input className="inp" type="number" min="0" style={{width:64}} value={editQty} onChange={e=>setEditQty(e.target.value)}/>
                          <input className="inp" style={{width:90}} placeholder={ts("Location")} value={editLoc} onChange={e=>setEditLoc(e.target.value)}/>
                          <button className="btn btn-primary btn-xs" onClick={()=>saveEdit(item)}>{ts("Save")}</button>
                          <button className="btn btn-ghost btn-xs" onClick={()=>setEditingId(null)}>✕</button>
                        </div>
                      ) : (
                        <button className="btn btn-ghost btn-xs" onClick={()=>startEdit(item)}>{ts("✏️ Adjust")}</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// Read-only ledger of every stock movement — item_name/sku/before/after are all
// captured at the moment of the change (see deductSupplierStock in App.jsx), so
// this stays accurate even if a part is later renamed or removed. Make/model/year
// aren't stored on the log row itself (it only snapshots name+sku+qty), so they're
// resolved live by matching sku back to the current catalogue/own-parts record —
// same lookup the invoice modal's fullRecordFor uses, prefix-aware for own parts.
const ChangeVal=({field,v})=>field==='image_url'&&v?<img src={toImgUrl(v)} alt="" style={{width:44,height:44,objectFit:'contain',borderRadius:6,background:'var(--surface2)'}} onError={e=>{e.target.style.display='none';}}/>:(v||"—");
const ByCell=({name,role})=>(
  <td style={{fontSize:12}}>
    <div>{name||"—"}</div>
    {role&&<span style={{fontSize:10,fontWeight:700,padding:"1px 6px",borderRadius:8,background:role==="admin"?"rgba(37,99,235,.12)":"rgba(255,122,46,.15)",color:role==="admin"?"var(--blue,#2563eb)":"var(--accent,#ff7a2e)"}}>{role==="admin"?ts("Admin"):ts("Supplier")}</span>}
  </td>
);
export function SupplierStockLogPage({logs=[], partChanges=[], existingParts=[], ownParts=[], supplierCode="", onRefresh}) {
  const vehicleFor=(sku)=>{
    if(!sku) return null;
    const cat=existingParts.find(p=>p.sku&&p.sku.toUpperCase()===sku.toUpperCase());
    if(cat) return {make:cat.make,model:cat.model,year_range:cat.year_range};
    const own=ownParts.find(p=>{
      const full=supplierCode?`${supplierCode}-${p.part_code}`:p.part_code;
      return full&&full.toUpperCase()===sku.toUpperCase();
    });
    return own?{make:own.make,model:own.model,year_range:own.year_range}:null;
  };
  return (
    <div className="fu">
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:20}}>
        <div>
          <h1 style={{fontSize:20,fontWeight:700}}>{ts("📜 My Stock Records")}</h1>
          <p style={{color:"var(--text3)",fontSize:13,marginTop:3}}>{logs.length} {ts("stock movements")}</p>
        </div>
        {onRefresh&&<button className="btn btn-ghost btn-sm" onClick={onRefresh}>{ts("↺ Refresh")}</button>}
      </div>
      {logs.length===0 ? (
        <div className="card" style={{padding:44,textAlign:"center",color:"var(--text3)"}}>{ts("No stock movements yet.")}</div>
      ) : (
        <div className="card" style={{overflow:"hidden"}}>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>{ts("Date")}</th><th>{ts("Item")}</th><th>{ts("Make / Model / Year")}</th><th>{ts("Reason")}</th><th>{ts("Change")}</th><th>{ts("Before → After")}</th><th>{ts("Changed by")}</th></tr></thead>
              <tbody>
                {logs.map(l=>{
                  const v=vehicleFor(l.sku);
                  return (
                  <tr key={l.id}>
                    <td style={{color:"var(--text3)",fontSize:12}}>{fmtDT(l.created_at)}</td>
                    <td>
                      <div style={{fontWeight:600}}>{l.item_name||"—"}</div>
                      {l.sku&&<div style={{fontFamily:"DM Mono,monospace",fontSize:11,color:"var(--text3)"}}>{l.sku}</div>}
                    </td>
                    <td style={{fontSize:12,color:v?"var(--text)":"var(--text3)"}}>{v?[v.make,v.model,v.year_range].filter(Boolean).join(" · ")||"—":"—"}</td>
                    <td style={{textTransform:"capitalize"}}>{(l.reason||"").replace(/_/g," ")}</td>
                    <td style={{fontWeight:700,color:l.change_qty<0?"var(--red)":"var(--green)"}}>{l.change_qty>0?"+":""}{l.change_qty}</td>
                    <td style={{color:"var(--text3)",fontSize:12}}>{l.before_qty} → {l.after_qty}</td>
                    <ByCell name={l.created_by} role={l.created_by_role}/>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {partChanges.length>0&&(
        <>
          <h2 style={{fontSize:16,fontWeight:700,margin:"28px 0 10px"}}>{ts("✏️ Part Edit History (name, details, photos)")}</h2>
          <div className="card" style={{overflow:"hidden"}}>
            <div className="tbl-wrap">
              <table className="tbl">
                <thead><tr><th>{ts("Date")}</th><th>{ts("Item")}</th><th>{ts("Field")}</th><th>{ts("Before")}</th><th>{ts("After")}</th><th>{ts("Changed by")}</th></tr></thead>
                <tbody>
                  {partChanges.map(c=>(
                    <tr key={c.id}>
                      <td style={{color:"var(--text3)",fontSize:12}}>{fmtDT(c.created_at)}</td>
                      <td>
                        <div style={{fontWeight:600}}>{c.item_name||"—"}</div>
                        {c.sku&&<div style={{fontFamily:"DM Mono,monospace",fontSize:11,color:"var(--text3)"}}>{c.sku}</div>}
                      </td>
                      <td style={{fontSize:12}}>{{chinese_desc:ts("Chinese Description"),image_url:ts("Main photo"),photos:ts("Extra photos"),oe_number:ts("OE Number"),make:ts("Make"),model:ts("Model"),year_range:ts("Year Range"),part_code:ts("Part code"),category:ts("Category")}[c.field]||ts("Name")}</td>
                      <td style={{fontSize:12,color:"var(--text3)"}}><ChangeVal field={c.field} v={c.old_value}/></td>
                      <td style={{fontSize:12}}><ChangeVal field={c.field} v={c.new_value}/></td>
                      <ByCell name={c.changed_by} role={c.changed_by_role}/>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// Full-screen zoom for a single part photo, with every vehicle it fits listed
// underneath — a lighter, purpose-built alternative to shared ImgLightbox, which
// only ever shows its caption in multi-image mode (never for a lone photo).
// Split-screen compare: the fitted vehicle's own photos on the left, the part's
// photos on the right — each side paging independently, so you can flip through
// both while eyeballing a match (same pattern as the Vehicle Request compare view).
const COMPARE_ZOOM_SCALE = 2.2;

function PartVehicleCompareZoom({vehicleImages=[], vehicleTitle, partImages=[], partTitle, onClose}) {
  const [vIdx,setVIdx]=useState(0);
  const [pIdx,setPIdx]=useState(0);
  const Pane=({title,images,idx,setIdx})=>{
    const [zoomed,setZoomed]=useState(false);
    const [natural,setNatural]=useState(null); // {w,h} of the loaded <img> — small source photos
    // render at native size under maxWidth/maxHeight alone (no upscale), so just
    // dropping those caps on zoom does nothing visible. Force real enlargement
    // instead by sizing explicitly off the loaded image's natural pixels, scaled up.
    useEffect(()=>{ setZoomed(false); setNatural(null); },[idx]);
    const zoomStyle=(zoomed&&natural)
      ?{width:natural.w*COMPARE_ZOOM_SCALE,height:natural.h*COMPARE_ZOOM_SCALE,maxWidth:"none",maxHeight:"none",borderRadius:8,cursor:"zoom-out",display:"block"}
      :{maxWidth:"100%",maxHeight:"60vh",objectFit:"contain",borderRadius:8,cursor:"zoom-in"};
    return (
    <div style={{flex:1,display:"flex",flexDirection:"column",minWidth:0,padding:"0 16px"}}>
      <div style={{color:"#fff",fontWeight:700,fontSize:13,textAlign:"center",marginBottom:8}}>
        {title}{images.length>1?` (${idx+1}/${images.length})`:""}
      </div>
      <div style={zoomed
        ?{flex:1,minHeight:0,position:"relative",overflow:"auto"}
        :{flex:1,display:"flex",alignItems:"center",justifyContent:"center",position:"relative",minHeight:0,overflow:"hidden"}}>
        {images.length===0?(
          <div style={{color:"rgba(255,255,255,.4)",fontSize:13}}>{ts("No photo")}</div>
        ):(
          <>
            <img key={images[idx]} src={images[idx]} alt="" style={zoomStyle}
              onLoad={e=>setNatural({w:e.target.naturalWidth,h:e.target.naturalHeight})}
              onClick={e=>{e.stopPropagation();setZoomed(z=>!z);}}/>
            {!zoomed&&images.length>1&&(
              <>
                <button onClick={e=>{e.stopPropagation();setIdx(i=>(i-1+images.length)%images.length);}}
                  style={{position:"absolute",left:4,top:"50%",transform:"translateY(-50%)",background:"rgba(255,255,255,.15)",border:"1px solid rgba(255,255,255,.3)",color:"#fff",borderRadius:"50%",width:32,height:32,cursor:"pointer",fontSize:16}}>‹</button>
                <button onClick={e=>{e.stopPropagation();setIdx(i=>(i+1)%images.length);}}
                  style={{position:"absolute",right:4,top:"50%",transform:"translateY(-50%)",background:"rgba(255,255,255,.15)",border:"1px solid rgba(255,255,255,.3)",color:"#fff",borderRadius:"50%",width:32,height:32,cursor:"pointer",fontSize:16}}>›</button>
              </>
            )}
          </>
        )}
      </div>
    </div>
    );
  };
  return createPortal(
    <div onClick={onClose} style={{position:"fixed",inset:0,background:"rgba(0,0,0,.94)",zIndex:100000,display:"flex",alignItems:"stretch",justifyContent:"center",padding:"40px 8px"}}>
      <Pane title={vehicleTitle||ts("Vehicle")} images={vehicleImages} idx={vIdx} setIdx={setVIdx}/>
      <div style={{width:1,background:"rgba(255,255,255,.15)"}}/>
      <Pane title={partTitle||ts("Part")} images={partImages} idx={pIdx} setIdx={setPIdx}/>
      <button onClick={onClose} style={{position:"fixed",top:16,right:16,background:"rgba(255,255,255,.15)",border:"1px solid rgba(255,255,255,.3)",color:"#fff",borderRadius:"50%",width:38,height:38,cursor:"pointer",fontSize:18,zIndex:100001}}>✕</button>
    </div>,
    document.body
  );
}

function PartImageZoom({images=[], title, fits=[], onClose, onOpenVehicle}) {
  const [idx,setIdx]=useState(0);
  const src=images[idx];
  return createPortal(
    <div onClick={onClose} style={{position:"fixed",inset:0,background:"rgba(0,0,0,.92)",zIndex:99999,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",padding:24}}>
      <div style={{position:"relative",display:"flex",alignItems:"center",justifyContent:"center",maxWidth:"90vw"}}>
        {images.length>1&&(
          <button onClick={e=>{e.stopPropagation();setIdx(i=>(i-1+images.length)%images.length);}}
            style={{position:"absolute",left:-8,transform:"translateX(-100%)",background:"rgba(255,255,255,.15)",border:"1px solid rgba(255,255,255,.3)",color:"#fff",borderRadius:"50%",width:38,height:38,cursor:"pointer",fontSize:20}}>‹</button>
        )}
        <img src={src} alt="" style={{maxWidth:"90vw",maxHeight:"70vh",objectFit:"contain",borderRadius:8}} onClick={e=>e.stopPropagation()}/>
        {images.length>1&&(
          <button onClick={e=>{e.stopPropagation();setIdx(i=>(i+1)%images.length);}}
            style={{position:"absolute",right:-8,transform:"translateX(100%)",background:"rgba(255,255,255,.15)",border:"1px solid rgba(255,255,255,.3)",color:"#fff",borderRadius:"50%",width:38,height:38,cursor:"pointer",fontSize:20}}>›</button>
        )}
      </div>
      {images.length>1&&<div style={{color:"rgba(255,255,255,.6)",fontSize:12,marginTop:10}}>{idx+1} / {images.length}</div>}
      <div style={{color:"#fff",marginTop:14,textAlign:"center",maxWidth:520}}>
        <div style={{fontWeight:700,fontSize:15}}>{title}</div>
        {fits.length>0&&(
          <div style={{marginTop:10,fontSize:13,color:"rgba(255,255,255,.75)"}}>
            <div style={{textTransform:"uppercase",fontSize:10,letterSpacing:.6,fontWeight:700,color:"rgba(255,255,255,.5)",marginBottom:6}}>{ts("Fits")}</div>
            <div style={{display:"flex",flexDirection:"column",gap:6}}>
              {fits.map((f,i)=>(
                <div key={i} style={{display:"flex",alignItems:"center",gap:10,justifyContent:"center"}}>
                  {f.photo&&(
                    <img src={toImgUrl(f.photo)} alt="" title={f.photos?.length?ts("Click to compare with the part"):undefined}
                      onClick={e=>{
                        if(!f.photos?.length||!onOpenVehicle) return;
                        e.stopPropagation();
                        onOpenVehicle({vehicleImages:f.photos.map(toImgUrl),vehicleTitle:f.vehicleTitle,partImages:images,partTitle:title});
                      }}
                      style={{width:64,height:48,objectFit:"contain",borderRadius:6,background:"rgba(255,255,255,.1)",border:"1px solid rgba(255,255,255,.2)",cursor:f.photos?.length?"zoom-in":"default",flexShrink:0}}
                      onError={e=>e.target.style.display="none"}/>
                  )}
                  <span>{f.text}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      <button onClick={onClose} style={{position:"fixed",top:16,right:16,background:"rgba(255,255,255,.15)",border:"1px solid rgba(255,255,255,.3)",color:"#fff",borderRadius:"50%",width:38,height:38,cursor:"pointer",fontSize:18}}>✕</button>
    </div>,
    document.body
  );
}

// Picker form for a manual booking — pulled out of SupplierOrdersPage since it's
// its own self-contained flow (search own stock -> add lines -> customer details).
function NewBookingForm({existingParts, ownParts, supplierCode="", customers=[], vehicles=[], partFitments=[], onCreate, onCancel}) {
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [custDropdown, setCustDropdown] = useState(false);
  const [search, setSearch] = useState("");
  const [vMake, setVMake] = useState("");
  const [vModel, setVModel] = useState("");
  const [vModelInput, setVModelInput] = useState(""); // display text for the Model combobox — vModel is the actual filter value (code||model)
  const [vModelDropdown, setVModelDropdown] = useState(false);
  const [items, setItems] = useState([]); // {sourceType,targetId,partId?,name,sku,qty,unitPrice}
  const [discountPct, setDiscountPct] = useState("");
  const [saving, setSaving] = useState(false);
  const [zoomImage, setZoomImage] = useState(null); // {images,title,fits}
  const [vehicleZoom, setVehicleZoom] = useState(null); // {vehicleImages,vehicleTitle,partImages,partTitle} — compare view opened from inside the part zoom

  // A part's own make/model/year_range fields (what searchBlob alone covers) are
  // often blank on catalogue parts — the real "what vehicle does this fit" data
  // lives in part_fitments -> vehicles instead, same table the admin Inventory
  // Vehicle Fits tab uses. Fold that in too so searching "G31" or "5 series" finds
  // a part that fits it even when the part row itself has no make/model set.
  const vehiclesById=Object.fromEntries(vehicles.map(v=>[String(v.id),v]));
  const fitsFor=(fitKey,matchId)=>partFitments.filter(f=>String(f[fitKey])===String(matchId))
    .map(f=>vehiclesById[String(f.vehicle_id)]).filter(Boolean);
  const fitTextFor=(fitKey,matchId)=>fitsFor(fitKey,matchId).map(v=>`${v.make} ${v.model} ${v.year_from||""} ${v.year_to||""}`).join(" ");
  // Card display: prefer the actual fitted vehicle(s) over the part's own make/model/
  // year_range fields (often blank on catalogue parts) — falls back to those only
  // when there's no fitment record at all.
  const fitLabelFor=(fitKey,matchId,p)=>{
    const fits=fitsFor(fitKey,matchId);
    if(fits.length) return {main:`${fits[0].make} ${fits[0].model}`, year:`${fits[0].year_from||"?"}–${fits[0].year_to||"present"}`, extra:fits.length-1,
      allFits:fits.map(v=>({text:`${v.make} ${v.model} (${v.year_from||"?"}–${v.year_to||"present"})`,
        photo:v.photo_front||v.photo_rear||v.photo_side||null,
        photos:[v.photo_front,v.photo_rear,v.photo_side].filter(Boolean),
        vehicleTitle:`${v.make} ${v.model}`}))};
    if(p.make||p.model) return {main:[p.make,p.model].filter(Boolean).join(" "), year:p.year_range||"", extra:0,
      allFits:[{text:`${[p.make,p.model].filter(Boolean).join(" ")}${p.year_range?` (${p.year_range})`:""}`, photo:null, photos:[], vehicleTitle:""}]};
    return null;
  };
  // Cover photo + any extra photos (parts.photos / supplier_parts.photos — same
  // JSON-array convention as the main Inventory PartModal), for the zoom gallery.
  const imagesFor=(p)=>[p.image,...(p.extraPhotos||[])].filter(Boolean).map(toImgUrl);

  const pool = [
    ...existingParts.map(p=>({sourceType:"catalogue", targetId:p._linkId, partId:p.id, name:p.name, sku:p.sku, price:p.price, stock:p._supplierStock??0, image:p.image_url, extraPhotos:parseJsonArray(p.photos),
      fit:fitLabelFor("part_id",p.id,p),
      blob:`${searchBlob(p,p.sku)} ${fitTextFor("part_id",p.id)}`.toLowerCase()})),
    ...ownParts.map(p=>({sourceType:"own", targetId:p.id, partId:null, name:nameWithTags(p.name,p), sku:supplierCode?`${supplierCode}-${p.part_code}`:p.part_code, price:p.price, stock:p.stock??0, image:p.image_url, extraPhotos:parseJsonArray(p.photos),
      fit:fitLabelFor("supplier_part_id",p.id,p),
      blob:`${searchBlob(p,p.part_code)} ${fitTextFor("supplier_part_id",p.id)}`.toLowerCase()})),
  ];
  // Same multi-keyword matcher as My Parts (searchBlob/matchesSearch, top of file) —
  // matching only name+sku (the original version here) missed anything searched by
  // make/model/OE number/etc., which looked exactly like "nothing happens".
  const keywords=search.toLowerCase().trim().split(/\s+/).filter(Boolean);

  // Typing a guess at fitment text (e.g. "bmw f32") only works if that exact string
  // appears somewhere in the blob — real fitment data doesn't always read that way
  // (e.g. "3 SERIES F30/F31/F32"). A proper Make/Model picker, matched against the
  // actual part_fitments records (same approach as the admin Inventory Vehicle Fits
  // tab / VehicleSearchBar), is reliable regardless of how the fitment text reads.
  const vMakes=[...new Set(vehicles.map(v=>v.make))].filter(Boolean).sort();
  const vModelsForMake=vMake?[...new Map(vehicles.filter(v=>v.make===vMake).map(v=>[v.code||v.model,v])).values()].sort((a,b)=>(a.code||a.model).localeCompare(b.code||b.model)):[];
  const fittedPoolFor=(vehicleIds)=>{
    const fittedPartIds=new Set(partFitments.filter(f=>vehicleIds.has(String(f.vehicle_id))).map(f=>String(f.part_id)).filter(Boolean));
    const fittedSupplierPartIds=new Set(partFitments.filter(f=>vehicleIds.has(String(f.vehicle_id))).map(f=>String(f.supplier_part_id)).filter(Boolean));
    return pool.filter(p=>p.sourceType==="catalogue"?fittedPartIds.has(String(p.partId)):fittedSupplierPartIds.has(String(p.targetId)));
  };
  // Model-specific match first; if that's empty, narrow only as far back as the
  // Make (not the whole pool — a Model with no exact fitment shouldn't dump every
  // unrelated part into the list, just the ones that at least share the Make).
  const vehicleFilterResult=(()=>{
    if(!vMake) return null;
    const makePool=fittedPoolFor(new Set(vehicles.filter(v=>v.make===vMake).map(v=>String(v.id))));
    if(!vModel) return {items:makePool, mode:"make"};
    const byCode=vehicles.filter(v=>v.make===vMake&&v.code===vModel);
    const modelVehicles=byCode.length?byCode:vehicles.filter(v=>v.make===vMake&&v.model===vModel);
    const modelPool=fittedPoolFor(new Set(modelVehicles.map(v=>String(v.id))));
    return modelPool.length ? {items:modelPool, mode:"model"} : {items:makePool, mode:makePool.length?"make-fallback":"none"};
  })();

  const sortedPool=[...pool].sort((a,b)=>(a.name||"").localeCompare(b.name||""));
  const usingMakeFallback = vehicleFilterResult?.mode==="make-fallback";
  const noneFitMake = vehicleFilterResult?.mode==="none";
  // Never a dead end when browsing with no filter at all — but a vehicle-specific
  // search with genuinely nothing fitted should say so, not silently show unrelated parts.
  const filtered = keywords.length
    ? pool.filter(p=>matchesSearch(p.blob,keywords))
    : vMake
      ? (vehicleFilterResult?.items||[])
      : sortedPool;

  const addItem=(p)=>{
    setItems(prev=>{
      const ex=prev.find(i=>i.sourceType===p.sourceType&&i.targetId===p.targetId);
      if(ex) return prev.map(i=>i===ex?{...i,qty:i.qty+1}:i);
      return [...prev,{sourceType:p.sourceType,targetId:p.targetId,partId:p.partId,name:p.name,sku:p.sku,image:p.image,extraPhotos:p.extraPhotos,fit:p.fit,qty:1,unitPrice:p.price}];
    });
    setSearch("");
  };
  const updateQty=(idx,qty)=>setItems(prev=>prev.map((it,i)=>i===idx?{...it,qty:Math.max(1,qty)}:it));
  const updatePrice=(idx,price)=>setItems(prev=>prev.map((it,i)=>i===idx?{...it,unitPrice:price}:it));
  const removeItem=(idx)=>setItems(prev=>prev.filter((_,i)=>i!==idx));

  const subtotal=items.reduce((s,it)=>s+it.qty*it.unitPrice,0);
  const pct=Math.min(100,Math.max(0,+discountPct||0));
  const discountAmt=subtotal*pct/100;
  const total=subtotal-discountAmt;

  const submit=async()=>{
    setSaving(true);
    await onCreate({customerName,customerPhone,items,discountPct:pct,subtotal,total});
    setSaving(false);
  };

  // Pick an existing customer (registered through this supplier's own catalogue
  // link) instead of retyping their details, or just keep typing to add a new one.
  const custMatches=customerName.trim().length>=2
    ? customers.filter(c=>`${c.name} ${c.phone}`.toLowerCase().includes(customerName.toLowerCase())).slice(0,6)
    : [];

  return (
    <Overlay onClose={onCancel}>
      <MHead title={ts("➕ New Booking")} sub={ts("Record a sale from your own stock")} onClose={onCancel}/>
      <FG cols="1fr 1fr">
        <div style={{position:"relative"}}>
          <FL label={ts("Customer Name *")}/>
          <input className="inp" value={customerName}
            onChange={e=>{setCustomerName(e.target.value);setCustDropdown(true);}}
            onFocus={()=>setCustDropdown(true)} onBlur={()=>setTimeout(()=>setCustDropdown(false),150)}
            placeholder={ts("Type to search or add new")}/>
          {custDropdown&&custMatches.length>0&&(
            <div style={{position:"absolute",zIndex:10,left:0,right:0,background:"var(--surface)",border:"1px solid var(--border)",borderRadius:8,marginTop:2,maxHeight:160,overflowY:"auto",boxShadow:"0 4px 12px rgba(0,0,0,.15)"}}>
              {custMatches.map(c=>(
                <div key={c.id} style={{padding:"7px 10px",cursor:"pointer",fontSize:13,borderBottom:"1px solid var(--border)"}}
                  onMouseDown={()=>{setCustomerName(c.name);setCustomerPhone(c.phone||"");setCustDropdown(false);}}>
                  <strong>{c.name}</strong> <span style={{color:"var(--text3)"}}>· {c.phone}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div><FL label={ts("Customer Phone")}/><input className="inp" value={customerPhone} onChange={e=>setCustomerPhone(e.target.value)}/></div>
      </FG>
      <FD>
        <FL label={ts("Add item")}/>
        <input className="inp" value={search} onChange={e=>setSearch(e.target.value)} placeholder={ts("Search your parts by name, SKU, make, model, OE…")}/>
        <div style={{display:"flex",gap:8,marginTop:6}}>
          <select className="inp" style={{flex:1}} value={vMake} onChange={e=>{setVMake(e.target.value);setVModel("");setVModelInput("");}} disabled={!!keywords.length}>
            <option value="">{ts("Or pick a vehicle: Make…")}</option>
            {vMakes.map(m=><option key={m} value={m}>{m}</option>)}
          </select>
          <div style={{position:"relative",flex:1}}>
            <input className="inp" style={{width:"100%"}} value={vModelInput}
              onChange={e=>{setVModelInput(e.target.value);setVModel("");setVModelDropdown(true);}}
              onFocus={()=>setVModelDropdown(true)} onBlur={()=>setTimeout(()=>setVModelDropdown(false),150)}
              disabled={!vMake||!!keywords.length} placeholder={vMake?ts("All Models — type to search"):ts("Pick a Make first")}/>
            {vModelDropdown&&vMake&&!keywords.length&&(
              <div style={{position:"absolute",zIndex:10,left:0,right:0,background:"var(--surface)",border:"1px solid var(--border)",borderRadius:8,marginTop:2,maxHeight:180,overflowY:"auto",boxShadow:"0 4px 12px rgba(0,0,0,.15)"}}>
                {vModelsForMake
                  .filter(v=>!vModelInput.trim()||`${v.code||""} ${v.model}`.toLowerCase().includes(vModelInput.toLowerCase()))
                  .slice(0,30)
                  .map(v=>(
                    <div key={v.code||v.model} style={{padding:"7px 10px",cursor:"pointer",fontSize:13,borderBottom:"1px solid var(--border)"}}
                      onMouseDown={()=>{const val=v.code||v.model;setVModel(val);setVModelInput(v.code?`${v.code} — ${v.model}`:v.model);setVModelDropdown(false);}}>
                      {v.code?<strong>{v.code}</strong>:null} {v.model}
                    </div>
                  ))}
              </div>
            )}
          </div>
          {vMake&&!keywords.length&&<button type="button" className="btn btn-ghost btn-xs" onClick={()=>{setVMake("");setVModel("");setVModelInput("");}}>✕</button>}
        </div>
        {usingMakeFallback&&(
          <div style={{fontSize:12,color:"var(--text3)",marginTop:6}}>{ts("No exact fitment match for")} {vMake} {vModel} {ts("— showing other")} {vMake} {ts("parts instead:")}</div>
        )}
        {noneFitMake&&(
          <div style={{fontSize:12,color:"var(--text3)",marginTop:6}}>{ts("No parts in your stock fit any")} {vMake} {ts("— check My Stock, or the fitment may need adding there first.")}</div>
        )}
        {filtered.length>0 ? (
          <div style={{marginTop:6,maxHeight:320,overflowY:"auto",border:"1px solid var(--border)",borderRadius:8,padding:8}}>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill, minmax(150px, 1fr))",gap:8}}>
              {filtered.slice(0,50).map(p=>(
                <div key={`${p.sourceType}-${p.targetId}`}
                  style={{border:"1px solid var(--border)",borderRadius:8,padding:8,cursor:"pointer",display:"flex",flexDirection:"column",gap:4,background:"var(--surface)"}}
                  onClick={()=>addItem(p)}>
                  <div style={{width:"100%",aspectRatio:"1",borderRadius:6,overflow:"hidden",background:"var(--surface3)",display:"flex",alignItems:"center",justifyContent:"center",position:"relative"}}>
                    {p.image
                      ? <img src={toImgUrl(p.image)} alt="" style={{width:"100%",height:"100%",objectFit:"contain"}} onError={e=>e.target.style.display="none"}/>
                      : <span style={{fontSize:22,opacity:.3}}>🖼</span>}
                    {p.image&&(
                      <button type="button" title={ts("Enlarge photo")} onClick={e=>{e.stopPropagation();setZoomImage({images:imagesFor(p),title:p.name,fits:p.fit?.allFits||[]});}}
                        style={{position:"absolute",top:4,right:4,width:24,height:24,borderRadius:"50%",background:"rgba(0,0,0,.65)",border:"none",cursor:"zoom-in",display:"flex",alignItems:"center",justifyContent:"center",padding:0}}>
                        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round"><circle cx="10" cy="10" r="6"/><line x1="15" y1="15" x2="20" y2="20"/></svg>
                      </button>
                    )}
                    {p.extraPhotos?.length>0&&(
                      <div title={tsf("{0} extra photo{1}", p.extraPhotos.length, p.extraPhotos.length>1?"s":"")}
                        style={{position:"absolute",bottom:4,left:4,background:"rgba(0,0,0,.65)",color:"#fff",fontSize:10,fontWeight:700,padding:"2px 6px",borderRadius:10}}>
                        📷 +{p.extraPhotos.length}
                      </div>
                    )}
                  </div>
                  <div style={{fontSize:12,fontWeight:700,lineHeight:1.25,display:"-webkit-box",WebkitLineClamp:2,WebkitBoxOrient:"vertical",overflow:"hidden"}}>{p.name}</div>
                  <div style={{fontSize:11,color:"var(--text3)",fontFamily:"DM Mono,monospace"}}>{p.sku}</div>
                  {p.fit&&(
                    <div style={{fontSize:11,color:"var(--blue)"}}>
                      {p.fit.main}{p.fit.extra>0?` +${p.fit.extra}`:""}
                      {p.fit.year&&<div style={{color:"var(--text3)"}}>{p.fit.year}</div>}
                    </div>
                  )}
                  <div style={{fontSize:11,fontWeight:700,color:p.stock>0?"var(--green)":"var(--red)"}}>{ts("Stock:")} {p.stock}</div>
                </div>
              ))}
            </div>
            {filtered.length>50&&<div style={{padding:"6px 10px",fontSize:11,color:"var(--text3)",textAlign:"center"}}>+{filtered.length-50} {ts("more — type to narrow it down")}</div>}
          </div>
        ) : keywords.length>0 ? (
          <div style={{fontSize:12,color:"var(--text3)",marginTop:6}}>{ts("No parts match \"")}{search}{ts("\" — check My Stock, or try a different keyword (make/model/OE number all work too).")}</div>
        ) : !vMake ? (
          <div style={{fontSize:12,color:"var(--text3)",marginTop:6}}>{ts("No parts in your stock yet — add some in My Stock first.")}</div>
        ) : null}
      </FD>
      {items.length>0&&(
        <div style={{marginBottom:14}}>
          {items.map((it,idx)=>(
            <div key={idx} style={{display:"flex",gap:8,alignItems:"center",padding:"6px 0",borderBottom:"1px solid var(--border)"}}>
              <div style={{width:32,height:32,flexShrink:0,borderRadius:5,overflow:"hidden",background:"var(--surface3)",display:"flex",alignItems:"center",justifyContent:"center",position:"relative",cursor:it.image?"zoom-in":"default"}}
                onClick={()=>it.image&&setZoomImage({images:imagesFor(it),title:it.name,fits:it.fit?.allFits||[]})}>
                {it.image
                  ? <img src={toImgUrl(it.image)} alt="" style={{width:"100%",height:"100%",objectFit:"contain"}} onError={e=>e.target.style.display="none"}/>
                  : <span style={{fontSize:14,opacity:.3}}>🖼</span>}
              </div>
              <div style={{flex:1,fontSize:13,minWidth:0}}>{it.name} <span style={{color:"var(--text3)"}}>({it.sku})</span></div>
              <input className="inp" type="number" min="1" style={{width:60}} value={it.qty} onChange={e=>updateQty(idx,+e.target.value||1)}/>
              <input className="inp" type="number" min="0" style={{width:90}} value={it.unitPrice} onChange={e=>updatePrice(idx,+e.target.value||0)}/>
              <button className="btn btn-ghost btn-xs" onClick={()=>removeItem(idx)}>✕</button>
            </div>
          ))}
        </div>
      )}
      {items.length>0&&(
        <div style={{background:"var(--surface2)",borderRadius:8,padding:"10px 12px",marginBottom:14,display:"flex",flexDirection:"column",gap:6}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",fontSize:13}}>
            <span style={{color:"var(--text3)"}}>{ts("Subtotal")}</span><span>{fmtAmt(subtotal)}</span>
          </div>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10}}>
            <FL label={ts("Discount %")}/>
            <input className="inp" type="number" min="0" max="100" style={{width:80}} value={discountPct} onChange={e=>setDiscountPct(e.target.value)} placeholder="0"/>
          </div>
          {pct>0&&(
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",fontSize:13,color:"var(--red)"}}>
              <span>{ts("Discount (")}{pct}%)</span><span>-{fmtAmt(discountAmt)}</span>
            </div>
          )}
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",fontSize:15,fontWeight:800,borderTop:"1px solid var(--border)",paddingTop:6}}>
            <span>{ts("Total")}</span><span>{fmtAmt(total)}</span>
          </div>
        </div>
      )}
      <div style={{display:"flex",gap:10,marginTop:4}}>
        <button className="btn btn-ghost" style={{flex:1}} onClick={onCancel}>{ts("Cancel")}</button>
        <button className="btn btn-primary" style={{flex:2}} onClick={submit} disabled={saving||!customerName.trim()||items.length===0}>{saving?ts("Saving…"):ts("✅ Confirm Booking")}</button>
      </div>
      {zoomImage&&<PartImageZoom images={zoomImage.images} title={zoomImage.title} fits={zoomImage.fits} onClose={()=>setZoomImage(null)} onOpenVehicle={setVehicleZoom}/>}
      {vehicleZoom&&<PartVehicleCompareZoom vehicleImages={vehicleZoom.vehicleImages} vehicleTitle={vehicleZoom.vehicleTitle}
        partImages={vehicleZoom.partImages} partTitle={vehicleZoom.partTitle} onClose={()=>setVehicleZoom(null)}/>}
    </Overlay>
  );
}

// "My Orders" — incoming Spare Shop orders that contain a line item attributed to
// this supplier (see reloadSupplierParts in App.jsx for how that's matched), each
// with a per-item Confirm button (an order can mix items from several suppliers,
// so confirmation is per-item, not per-order) that deducts this supplier's own
// stock and creates a booking record. Below that, every booking (confirmed orders
// plus manual entries) with a Convert to Invoice action once confirmed.
export function SupplierOrdersPage({orders=[], bookings=[], bookingItems=[], existingParts=[], ownParts=[], customers=[], vehicles=[], partFitments=[],
  supplierName="", supplierContactPerson="", supplierPhone="", supplierFullName="", supplierAddress="",
  onConfirmItem, onConvertToInvoice, onDeleteBooking, onCreateManualBooking, onRefresh}) {
  const [showNewBooking, setShowNewBooking] = useState(false);
  // Same SKU-prefix detection as My Stock/Receive Stock (from real catalogue SKUs,
  // not user.supplier_code, which can be the full company name) — used so self-added
  // parts show their proper "MCK-XXXX" SKU here too, matching My Parts.
  const codePrefix=(()=>{
    const counts={};
    for(const p of existingParts){
      const m=(p.sku||"").match(/^([A-Z0-9]+)-/i);
      if(m) counts[m[1].toUpperCase()]=(counts[m[1].toUpperCase()]||0)+1;
    }
    return Object.entries(counts).sort((a,b)=>b[1]-a[1])[0]?.[0]||(supplierName||"").trim().toUpperCase();
  })();
  const linkIds = new Set(existingParts.map(p=>String(p._linkId)));
  const ownIds = new Set(ownParts.map(p=>String(p.id)));
  const isMine = (item) => (item.partSuppliersId && linkIds.has(String(item.partSuppliersId))) || (String(item.partId||"").startsWith("sp_") && ownIds.has(String(item.partId).slice(3)));
  const confirmedOrderIds = new Set(bookings.filter(b=>b.source_order_id).map(b=>b.source_order_id));

  return (
    <div className="fu">
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:20,flexWrap:"wrap",gap:10}}>
        <div>
          <h1 style={{fontSize:20,fontWeight:700}}>{ts("📋 My Orders")}</h1>
          <p style={{color:"var(--text3)",fontSize:13,marginTop:3}}>{ts("Confirm incoming orders, or book a sale yourself")}</p>
        </div>
        <div style={{display:"flex",gap:8}}>
          {onRefresh&&<button className="btn btn-ghost btn-sm" onClick={onRefresh}>{ts("↺ Refresh")}</button>}
          <button className="btn btn-primary btn-sm" onClick={()=>setShowNewBooking(true)}>{ts("➕ New Booking")}</button>
        </div>
      </div>

      <div style={{fontSize:12,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:.6,margin:"4px 0 8px"}}>{ts("Incoming Orders")}</div>
      {orders.filter(o=>(o.items||[]).some(isMine)).length===0 ? (
        <div className="card" style={{padding:30,textAlign:"center",color:"var(--text3)",marginBottom:24}}>{ts("No orders yet.")}</div>
      ) : (
        <div style={{display:"flex",flexDirection:"column",gap:8,marginBottom:24}}>
          {orders.map(o=>{
            const mine=(o.items||[]).filter(isMine);
            if(mine.length===0) return null;
            const confirmed=confirmedOrderIds.has(o.id);
            return (
              <div key={o.id} className="card" style={{padding:14}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8,flexWrap:"wrap",gap:8}}>
                  <div>
                    <div style={{fontWeight:700,fontSize:13}}>{o.customer_name} <span style={{color:"var(--text3)",fontWeight:400}}>· {o.customer_phone}</span></div>
                    <div style={{fontSize:11,color:"var(--text3)"}}>{o.date} {ts("· Order")} {o.id}</div>
                  </div>
                  {confirmed
                    ? <span className="badge" style={{fontSize:11,background:"rgba(52,211,153,.12)",color:"var(--green)"}}>{ts("✅ Confirmed")}</span>
                    : <StatusBadge status={o.status}/>}
                </div>
                {mine.map((item,i)=>(
                  <div key={i} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"6px 0",borderTop:"1px solid var(--border)",fontSize:13}}>
                    <div>{item.name} <span style={{color:"var(--text3)"}}>× {item.qty} @ {fmtAmt(item.price)}</span></div>
                    {!confirmed&&<button className="btn btn-primary btn-xs" onClick={()=>onConfirmItem(o,item)}>{ts("✅ Confirm")}</button>}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}

      <div style={{fontSize:12,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:.6,margin:"4px 0 8px"}}>{ts("Bookings")}</div>
      {bookings.length===0 ? (
        <div className="card" style={{padding:30,textAlign:"center",color:"var(--text3)"}}>{ts("No confirmed bookings yet.")}</div>
      ) : (
        <div style={{display:"flex",flexDirection:"column",gap:8}}>
          {bookings.map(b=>{
            const its=bookingItems.filter(bi=>bi.booking_id===b.id);
            return (
              <div key={b.id} className="card" style={{padding:14}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:6,flexWrap:"wrap",gap:8}}>
                  <div>
                    <div style={{fontWeight:700,fontSize:13}}>{b.customer_name}{b.customer_phone?` · ${b.customer_phone}`:""}</div>
                    <div style={{fontSize:11,color:"var(--text3)"}}>{b.source_order_id?tsf("From order {0}", b.source_order_id):ts("Manual booking")} · {fmtDT(b.created_at)}</div>
                  </div>
                  <div style={{display:"flex",gap:8,alignItems:"center"}}>
                    <span className="badge" style={{fontSize:11,
                      background:b.status==="invoiced"?"rgba(52,211,153,.12)":"rgba(96,165,250,.12)",
                      color:b.status==="invoiced"?"var(--green)":"var(--blue)"}}>{b.status==="invoiced"?ts("🧾 Invoiced"):ts("✅ Confirmed")}</span>
                    {b.status==="confirmed"&&(
                      <button className="btn btn-ghost btn-xs" onClick={async()=>{
                        await onConvertToInvoice(b.id);
                        openSupplierBookingInvoice({...b,status:"invoiced",invoiced_at:new Date().toISOString()},its,
                          supplierName,supplierContactPerson,supplierPhone,supplierFullName,supplierAddress);
                      }}>{ts("🧾 Convert to Invoice")}</button>
                    )}
                    {b.status==="invoiced"&&(
                      <button className="btn btn-ghost btn-xs" onClick={()=>openSupplierBookingInvoice(b,its,supplierName,supplierContactPerson,supplierPhone,supplierFullName,supplierAddress)}>{ts("👁 View Invoice")}</button>
                    )}
                    {onDeleteBooking&&(
                      <button className="btn btn-ghost btn-xs" style={{color:"var(--red)"}}
                        onClick={()=>{if(window.confirm(`Delete this booking${b.status==="invoiced"?" and its invoice":""}? The ${its.reduce((s,it)=>s+it.qty,0)} unit(s) of stock it deducted will be restored.`)) onDeleteBooking(b.id);}}>
                        {ts("🗑 Delete")}
                      </button>
                    )}
                  </div>
                </div>
                {its.map(it=>(
                  <div key={it.id} style={{fontSize:12,color:"var(--text2)",padding:"3px 0"}}>{it.part_name} × {it.qty} @ {fmtAmt(it.unit_price)}</div>
                ))}
                {b.total!=null&&(
                  <div style={{display:"flex",justifyContent:"flex-end",gap:8,fontSize:12,marginTop:6,paddingTop:6,borderTop:"1px solid var(--border)"}}>
                    {b.discount_pct>0&&<span style={{color:"var(--red)"}}>-{b.discount_pct}%</span>}
                    <span style={{fontWeight:700}}>{fmtAmt(b.total)}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {showNewBooking&&(
        <NewBookingForm existingParts={existingParts} ownParts={ownParts} supplierCode={codePrefix} customers={customers} vehicles={vehicles} partFitments={partFitments}
          onCancel={()=>setShowNewBooking(false)}
          onCreate={async(data)=>{await onCreateManualBooking(data);setShowNewBooking(false);}}/>
      )}
    </div>
  );
}


// ── My Team: the supplier's own multi-user management. Every person gets their own
// login (users row, role "supplier") so stock/part changes show who made them.
// "Owner" can add/remove people and reset any password; "Staff" can only change their own.
export function SupplierTeamPage({team=[], currentUser, onAdd, onResetPassword, onRemove, onRefresh}) {
  const isOwner = currentUser?.supplier_role !== "staff";
  const [f, setF] = useState({name:"", username:"", password:"", supplier_role:"staff"});
  const [saving, setSaving] = useState(false);
  const [resetId, setResetId] = useState(null);
  const [resetPw, setResetPw] = useState("");
  const [err, setErr] = useState("");
  const set = (k, v) => setF(p => ({...p, [k]: v}));
  const add = async () => {
    const username = f.username.trim(), password = f.password.trim(), name = f.name.trim();
    if (!name) { setErr(ts("Enter the person's name.")); return; }
    if (!/^[A-Za-z0-9._-]{3,30}$/.test(username)) { setErr(ts("Username: 3–30 letters, numbers, dot, dash or underscore (no spaces).")); return; }
    if (password.length < 6) { setErr(ts("Password must be at least 6 characters.")); return; }
    setErr(""); setSaving(true);
    const ok = await onAdd({username, password, name, supplier_role: f.supplier_role});
    setSaving(false);
    if (ok) setF({name:"", username:"", password:"", supplier_role:"staff"});
  };
  const savePw = async (id) => {
    if (resetPw.trim().length < 6) { setErr(ts("Password must be at least 6 characters.")); return; }
    setErr("");
    const ok = await onResetPassword(id, resetPw.trim());
    if (ok) { setResetId(null); setResetPw(""); }
  };
  const roleBadge = (r) => (
    <span style={{fontSize:10,fontWeight:700,padding:"1px 6px",borderRadius:8,
      background:r==="staff"?"rgba(255,122,46,.15)":"rgba(37,99,235,.12)",
      color:r==="staff"?"var(--accent,#ff7a2e)":"var(--blue,#2563eb)"}}>{r==="staff"?ts("Staff"):ts("Owner")}</span>
  );
  return (
    <div className="fu">
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:20}}>
        <div>
          <h1 style={{fontSize:20,fontWeight:700}}>{ts("👥 My Team")}</h1>
          <p style={{color:"var(--text3)",fontSize:13,marginTop:3}}>{team.length} {ts("people can sign in to this supplier account")}</p>
        </div>
        {onRefresh&&<button className="btn btn-ghost btn-sm" onClick={onRefresh}>{ts("↺ Refresh")}</button>}
      </div>
      {err&&<div style={{color:"var(--red)",fontSize:13,marginBottom:10}}>⚠ {err}</div>}

      <div className="card" style={{overflow:"hidden",marginBottom:18}}>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>{ts("Name")}</th><th>{ts("Username")}</th><th>{ts("Access")}</th><th></th></tr></thead>
            <tbody>
              {team.map(m=>{
                const me = String(m.id)===String(currentUser?.id);
                const canReset = isOwner || me;
                return (
                  <tr key={m.id}>
                    <td style={{fontWeight:600}}>{m.name||"—"}{me&&<span style={{color:"var(--text3)",fontWeight:400,fontSize:12}}> ({ts("you")})</span>}</td>
                    <td style={{fontFamily:"DM Mono,monospace",fontSize:12}}>{m.username}</td>
                    <td>{roleBadge(m.supplier_role)}</td>
                    <td style={{textAlign:"right"}}>
                      {resetId===m.id ? (
                        <div style={{display:"flex",gap:6,justifyContent:"flex-end"}}>
                          <input className="inp" type="text" value={resetPw} onChange={e=>setResetPw(e.target.value)} placeholder={ts("New password")} style={{maxWidth:160}}/>
                          <button className="btn btn-primary btn-sm" onClick={()=>savePw(m.id)}>{ts("Save")}</button>
                          <button className="btn btn-ghost btn-sm" onClick={()=>{setResetId(null);setResetPw("");}}>{ts("Cancel")}</button>
                        </div>
                      ) : (
                        <div style={{display:"flex",gap:6,justifyContent:"flex-end"}}>
                          {canReset&&<button className="btn btn-ghost btn-sm" onClick={()=>{setResetId(m.id);setResetPw("");setErr("");}}>🔑 {ts("Password")}</button>}
                          {isOwner&&!me&&<button className="btn btn-ghost btn-sm" style={{color:"var(--red)"}} onClick={()=>{if(window.confirm(ts("Remove this login? They will no longer be able to sign in.")))onRemove(m.id);}}>🗑</button>}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
              {team.length===0&&<tr><td colSpan={4} style={{textAlign:"center",color:"var(--text3)",padding:24}}>{ts("No team members yet")}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {isOwner ? (
        <div className="card" style={{padding:16}}>
          <div style={{fontWeight:700,marginBottom:10}}>{ts("➕ Add a person")}</div>
          <div style={{display:"flex",gap:10,flexWrap:"wrap",alignItems:"flex-end"}}>
            <div style={{flex:1,minWidth:140}}><FL label={ts("Name")}/><input className="inp" value={f.name} onChange={e=>set("name",e.target.value)} placeholder={ts("e.g. Sipho")}/></div>
            <div style={{flex:1,minWidth:140}}><FL label={ts("Username")}/><input className="inp" value={f.username} onChange={e=>set("username",e.target.value)} autoCapitalize="none" placeholder="sipho"/></div>
            <div style={{flex:1,minWidth:140}}><FL label={ts("Password")}/><input className="inp" type="text" value={f.password} onChange={e=>set("password",e.target.value)} placeholder={ts("min 6 characters")}/></div>
            <div style={{minWidth:130}}><FL label={ts("Access")}/>
              <select className="inp" value={f.supplier_role} onChange={e=>set("supplier_role",e.target.value)}>
                <option value="staff">{ts("Staff")}</option><option value="owner">{ts("Owner")}</option>
              </select>
            </div>
            <button className="btn btn-primary" disabled={saving} onClick={add}>{saving?ts("Adding…"):ts("Add")}</button>
          </div>
          <div style={{fontSize:11,color:"var(--text3)",marginTop:8}}>{ts("Staff can work with parts, stock and orders. Only Owners can add or remove people. Every stock and name change is recorded with who made it.")}</div>
        </div>
      ) : (
        <div style={{fontSize:12,color:"var(--text3)"}}>{ts("Only an Owner can add or remove people.")}</div>
      )}
    </div>
  );
}
