import { useState, useRef } from "react";
import { Overlay, MHead, FL, FG, FD } from "../shared.jsx";
import { waLink } from "../../lib/helpers.js";
import { tk } from "../../lib/i18n.js";
import { hasSupplierTerms } from "../../lib/supplierPrices.js";

const SUPPLIER_TYPES=["New Spares","Used Parts","Dealer"];

const BRANDS_INTL=[
  "Alfa Romeo","Audi","Bentley","BMW","Chevrolet","Chrysler","Citroen",
  "Daihatsu","Dodge","Ferrari","Fiat","Ford","Genesis","GMC","Honda",
  "Hyundai","Infiniti","Isuzu","Jaguar","Jeep","KIA","Lamborghini",
  "Land Rover","Lexus","Mahindra","Maserati","Mazda","Mercedes Benz",
  "Mini","Mitsubishi","Nissan","Opel","Peugeot","Porsche","Range Rover",
  "Renault","Rolls Royce","Seat","Skoda","Ssangyong","Subaru","Suzuki",
  "Tesla","Toyota","Volkswagen","Volvo",
];

const BRANDS_CN=[
  "BAIC","Brilliance","BYD","Changan","Chery","Dongfeng","FAW","Foton",
  "Geely","GWM","Haval","JAC","Jetour","Leapmotor","Li Auto","Lynk & Co",
  "Maxus","MG","NIO","OMODA","Ora","Roewe","Tank","Wuling","Xpeng","Zeekr","Zotye",
];

export const CAR_BRANDS=[...BRANDS_INTL,...BRANDS_CN];

function parseTypes(v){
  if(!v) return [];
  if(Array.isArray(v)) return v;
  try{ return JSON.parse(v); }catch{ return []; }
}

// Median hours from request sent_at to quote quoted_at, per supplier — only
// counts requests that actually got a reply ("只有有回來就行": no reply = no data point).
function fmtReplyDuration(h){ return h<48?`${h.toFixed(1)}h`:`${(h/24).toFixed(1)}d`; }
function supplierReplyStats(supplierId, requests, quotes){
  const reqIds=new Set(requests.filter(r=>r.supplier_id===supplierId).map(r=>r.id));
  if(!reqIds.size) return null;
  const reqById={};
  requests.forEach(r=>{ if(reqIds.has(r.id)) reqById[r.id]=r; });
  const hours=quotes
    .filter(q=>reqIds.has(q.request_id)&&reqById[q.request_id]?.sent_at&&q.quoted_at)
    .map(q=>(new Date(q.quoted_at)-new Date(reqById[q.request_id].sent_at))/3600000)
    .filter(h=>Number.isFinite(h)&&h>=0)
    .sort((a,b)=>a-b);
  if(!hours.length) return null;
  const n=hours.length;
  const median=n%2===1?hours[(n-1)/2]:(hours[n/2-1]+hours[n/2])/2;
  return {n, median};
}

export function WsSuppliersPage({wsSuppliers=[],wsSupplierRequests=[],wsSupplierQuotes=[],onSave,onDelete,onImport,wsLocked=false}) {
  const [modal,setModal]=useState(null);
  const [search,setSearch]=useState("");
  const [typeFilter,setTypeFilter]=useState("");
  const [importing,setImporting]=useState(false);
  const fileInputRef=useRef(null);

  const exportSuppliers=()=>{
    const data=wsSuppliers.map(s=>({
      name:s.name, phone:s.phone||null, group_link:s.group_link||null, email:s.email||null,
      notes:s.notes||null, vat_inclusive:!!s.vat_inclusive,
      supplier_type:parseTypes(s.supplier_type), car_brands:parseTypes(s.car_brands),
      ...("discount_pct" in s?{discount_pct:+s.discount_pct||0,vat_confirmed:!!s.vat_confirmed}:{}),
    }));
    const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");
    a.href=url; a.download=`suppliers-${new Date().toISOString().slice(0,10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile=async(e)=>{
    const file=e.target.files?.[0];
    e.target.value="";
    if(!file||!onImport) return;
    setImporting(true);
    try{
      const text=await file.text();
      const list=JSON.parse(text);
      if(!Array.isArray(list)) throw new Error("File must contain a JSON array of suppliers");
      await onImport(list);
    }catch(err){ alert("Import failed: "+err.message); }
    finally{ setImporting(false); }
  };

  const filtered=wsSuppliers.filter(s=>{
    if(typeFilter){
      const types=parseTypes(s.supplier_type);
      if(!types.includes(typeFilter)) return false;
    }
    if(!search.trim()) return true;
    const brands=parseTypes(s.car_brands).join(" ");
    const h=`${s.name||""} ${s.phone||""} ${s.email||""} ${s.notes||""} ${brands}`.toLowerCase();
    return search.trim().toLowerCase().split(/\s+/).every(w=>h.includes(w));
  });

  return (
    <div>
      <div style={{display:"flex",gap:10,marginBottom:14,alignItems:"center",flexWrap:"wrap"}}>
        <input className="inp" style={{flex:1,minWidth:160}} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search suppliers..."/>
        <select className="inp" style={{width:150}} value={typeFilter} onChange={e=>setTypeFilter(e.target.value)}>
          <option value="">All Types</option>
          {SUPPLIER_TYPES.map(t=><option key={t} value={t}>{t}</option>)}
        </select>
        {wsSuppliers.length>0&&<button className="btn btn-ghost btn-sm" onClick={exportSuppliers}>⬇️ Export</button>}
        {!wsLocked&&onImport&&(
          <>
            <input ref={fileInputRef} type="file" accept="application/json" style={{display:"none"}} onChange={handleImportFile}/>
            <button className="btn btn-ghost btn-sm" disabled={importing} onClick={()=>fileInputRef.current?.click()}>{importing?"Importing...":"⬆️ Import"}</button>
          </>
        )}
        {!wsLocked&&<button className="btn btn-primary btn-sm" onClick={()=>setModal({mode:"add"})}>+ Add Supplier</button>}
      </div>

      {filtered.length===0
        ? <div style={{textAlign:"center",padding:40,color:"var(--text3)"}}>
            <div style={{fontSize:36,marginBottom:8}}>🏪</div>
            <div style={{fontWeight:600,marginBottom:4}}>No suppliers yet</div>
            <div style={{fontSize:13}}>Add your parts suppliers with their WhatsApp numbers</div>
          </div>
        : (
          <div style={{display:"flex",flexDirection:"column",gap:8}}>
            {filtered.map(s=>{
              const brands=parseTypes(s.car_brands);
              const replyStats=supplierReplyStats(s.id, wsSupplierRequests, wsSupplierQuotes);
              return (
              <div key={s.id} className="card" style={{padding:"12px 14px",display:"flex",alignItems:"center",gap:12,flexWrap:"wrap"}}>
                <div style={{width:38,height:38,borderRadius:10,background:"rgba(37,211,102,.12)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:18,flexShrink:0}}>🏪</div>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontWeight:700,fontSize:14,display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                    {s.name}
                    {parseTypes(s.supplier_type).map(tp=>(
                      <span key={tp} style={{fontSize:10,fontWeight:600,padding:"1px 6px",borderRadius:10,
                        background:tp==="New Spares"?"rgba(99,102,241,.12)":tp==="Used Parts"?"rgba(234,179,8,.12)":"rgba(34,197,94,.12)",
                        color:tp==="New Spares"?"var(--accent)":tp==="Used Parts"?"#b45309":"#16a34a",
                        whiteSpace:"nowrap"}}>{tp}</span>
                    ))}
                  </div>
                  <div style={{fontSize:12,color:"var(--text3)",display:"flex",gap:10,flexWrap:"wrap",marginTop:2}}>
                    {s.phone&&<span>📲 {s.phone}</span>}
                    {s.group_link&&<span style={{color:"#25D366"}}>👥 Group</span>}
                    {s.email&&<span>✉️ {s.email}</span>}
                    {replyStats&&<span title={`Median reply time across ${replyStats.n} price request${replyStats.n!==1?"s":""}`}>⏱ replies in ~{fmtReplyDuration(replyStats.median)}</span>}
                    {s.notes&&<span style={{fontStyle:"italic"}}>{s.notes}</span>}
                  </div>
                  {brands.length>0&&(
                    <div style={{display:"flex",gap:4,flexWrap:"wrap",marginTop:5}}>
                      {brands.map(b=>(
                        <span key={b} style={{fontSize:10,fontWeight:600,padding:"1px 7px",borderRadius:8,background:"rgba(96,165,250,.12)",color:"var(--blue)",border:"1px solid rgba(96,165,250,.25)",whiteSpace:"nowrap"}}>{b}</span>
                      ))}
                    </div>
                  )}
                </div>
                <div style={{display:"flex",gap:6,flexShrink:0}}>
                  {s.phone&&(
                    <a href={waLink(s.phone,"")} target="_blank" rel="noopener noreferrer">
                      <button className="btn btn-ghost btn-xs" style={{color:"#25D366"}}>💬 Chat</button>
                    </a>
                  )}
                  {s.group_link&&(
                    <a href={s.group_link} target="_blank" rel="noopener noreferrer">
                      <button className="btn btn-ghost btn-xs" style={{color:"#25D366"}}>👥 Group</button>
                    </a>
                  )}
                  {!wsLocked&&<button className="btn btn-ghost btn-xs" onClick={()=>setModal({mode:"edit",item:s})}>✏️</button>}
                  {!wsLocked&&<button className="btn btn-ghost btn-xs" style={{color:"var(--red)"}} onClick={()=>{if(window.confirm(`Delete ${s.name}?`))onDelete(s.id);}}>🗑</button>}
                </div>
              </div>
              );
            })}
          </div>
        )
      }

      {(modal?.mode==="add"||modal?.mode==="edit")&&(
        <WsSupplierModal item={modal.item} terms={hasSupplierTerms(wsSuppliers)}
          onSave={async(d)=>{ await onSave(d); setModal(null); }}
          onClose={()=>setModal(null)}/>
      )}
    </div>
  );
}

// terms: the discount and "VAT confirmed" columns exist (docs/ws_phase3.sql)
export function WsSupplierModal({item,terms=false,onSave,onClose}) {
  const [name,         setName]         = useState(item?.name||"");
  const [phone,        setPhone]        = useState(item?.phone||"");
  const [groupLink,    setGroupLink]    = useState(item?.group_link||"");
  const [email,        setEmail]        = useState(item?.email||"");
  const [notes,        setNotes]        = useState(item?.notes||"");
  const [vatInclusive, setVatInclusive] = useState(item?.vat_inclusive||false);
  const [vatKnown,     setVatKnown]     = useState(!!item?.vat_confirmed||!!item?.vat_inclusive);
  const [discount,     setDiscount]     = useState(+item?.discount_pct||"");
  const [supTypes,     setSupTypes]     = useState(()=>parseTypes(item?.supplier_type));
  const [carBrands,    setCarBrands]    = useState(()=>parseTypes(item?.car_brands));
  const [shortName,    setShortName]    = useState(item?.short_name||"");
  const [waGroupName,  setWaGroupName]  = useState(item?.wa_group_name||"");
  const [recordPartNo, setRecordPartNo] = useState(!!item?.record_part_no);
  const [saving,       setSaving]       = useState(false);
  const isEdit=!!item;

  const toggleType=(tp)=>setSupTypes(p=>p.includes(tp)?p.filter(x=>x!==tp):[...p,tp]);
  const toggleBrand=(b)=>setCarBrands(p=>p.includes(b)?p.filter(x=>x!==b):[...p,b]);
  const allSelected=carBrands.length===CAR_BRANDS.length;
  const toggleAll=()=>setCarBrands(allSelected?[]:CAR_BRANDS.slice());

  const handleSave=async()=>{
    if(!name.trim()){alert("Name is required");return;}
    setSaving(true);
    try{
      await onSave({
        ...(isEdit?{id:item.id}:{}),
        name:name.trim(),
        phone:phone.trim()||null,
        group_link:groupLink.trim()||null,
        email:email.trim()||null,
        notes:notes.trim()||null,
        vat_inclusive:vatInclusive,
        ...(terms?{vat_confirmed:vatKnown,discount_pct:Math.min(99,Math.max(0,+discount||0))}:{}),
        supplier_type:supTypes.length?JSON.stringify(supTypes):null,
        car_brands:carBrands.length?JSON.stringify(carBrands):null,
        // New columns are only sent when used, so saving still works before the SQL migration is run
        ...(shortName.trim()?{short_name:shortName.trim()}:{}),
        ...(waGroupName.trim()?{wa_group_name:waGroupName.trim()}:{}),
        ...(recordPartNo||item?.record_part_no!=null?{record_part_no:recordPartNo}:{}),
      });
    }catch(e){alert("Save failed: "+e.message);}
    finally{setSaving(false);}
  };

  return (
    <Overlay onClose={onClose} wide>
      <MHead title={isEdit?"✏️ Edit Supplier":"🏪 New Supplier"} onClose={onClose}/>
      <FD><FL label="Supplier Name *"/><input className="inp" value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Kein Auto Spares"/></FD>
      <FG>
        <FD><FL label="WhatsApp / Phone"/><input className="inp" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+27 83 000 0000"/></FD>
        <FD><FL label="Email (optional)"/><input className="inp" type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="supplier@example.com"/></FD>
      </FG>
      <FD>
        <FL label="WhatsApp Group Link (optional)"/>
        <input className="inp" value={groupLink} onChange={e=>setGroupLink(e.target.value)} placeholder="https://chat.whatsapp.com/xxxxx"/>
        <div style={{fontSize:11,color:"var(--text3)",marginTop:4}}>Paste the group invite link — tap ⋮ in WhatsApp group → Invite via link → Copy link</div>
      </FD>
      <FG>
        <FD><FL label="Short name (used in part remarks)"/><input className="inp" value={shortName} onChange={e=>setShortName(e.target.value)} placeholder="e.g. CS"/></FD>
        <FD><FL label="WhatsApp group / chat name"/><input className="inp" value={waGroupName} onChange={e=>setWaGroupName(e.target.value)} placeholder="e.g. Auto Fix/ CS"/></FD>
      </FG>
      <FD>
        <div style={{display:"flex",alignItems:"center",gap:10,padding:"6px 0"}}>
          <input type="checkbox" id="recPartNo" checked={recordPartNo} onChange={e=>setRecordPartNo(e.target.checked)} style={{width:16,height:16,cursor:"pointer"}}/>
          <label htmlFor="recPartNo" style={{cursor:"pointer",fontSize:13,fontWeight:500}}>Record this supplier's part numbers</label>
        </div>
        <div style={{fontSize:11,color:"var(--text3)"}}>Adds a Part # field to their quote link and Return Quote, and writes “{shortName.trim()||"SHORT"}: part no” into the job's part remark.</div>
      </FD>
      <FD><FL label="Notes (optional)"/><input className="inp" value={notes} onChange={e=>setNotes(e.target.value)} placeholder="e.g. BMW specialist, fast delivery"/></FD>
      <FD>
        <FL label="Supplier Type"/>
        <div style={{display:"flex",gap:16,flexWrap:"wrap",padding:"8px 0"}}>
          {SUPPLIER_TYPES.map(tp=>(
            <label key={tp} style={{display:"flex",alignItems:"center",gap:7,cursor:"pointer",fontSize:13,fontWeight:500}}>
              <input type="checkbox" checked={supTypes.includes(tp)} onChange={()=>toggleType(tp)} style={{width:16,height:16,cursor:"pointer",accentColor:"var(--accent)"}}/>
              {tp}
            </label>
          ))}
        </div>
        <div style={{fontSize:11,color:"var(--text3)"}}>Select all that apply — a supplier can sell multiple types</div>
      </FD>
      <FD>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8}}>
          <FL label="Car Brands"/>
          <label style={{display:"flex",alignItems:"center",gap:6,cursor:"pointer",fontSize:12,fontWeight:600,color:"var(--accent)"}}>
            <input type="checkbox" checked={allSelected} onChange={toggleAll} style={{width:14,height:14,cursor:"pointer",accentColor:"var(--accent)"}}/>
            Select All
          </label>
        </div>
        {[{label:"International",brands:BRANDS_INTL},{label:"Chinese",brands:BRANDS_CN}].map(grp=>(
          <div key={grp.label} style={{marginBottom:10}}>
            <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:5}}>
              <span style={{fontSize:11,fontWeight:700,color:"var(--text3)",letterSpacing:".05em",textTransform:"uppercase"}}>{grp.label}</span>
              <div style={{flex:1,height:1,background:"var(--border)"}}/>
              <label style={{display:"flex",alignItems:"center",gap:5,cursor:"pointer",fontSize:11,fontWeight:600,color:"var(--accent)",whiteSpace:"nowrap"}}>
                <input type="checkbox"
                  checked={grp.brands.every(b=>carBrands.includes(b))}
                  onChange={()=>{
                    const allIn=grp.brands.every(b=>carBrands.includes(b));
                    setCarBrands(prev=>allIn?prev.filter(b=>!grp.brands.includes(b)):[...new Set([...prev,...grp.brands])]);
                  }}
                  style={{width:13,height:13,cursor:"pointer",accentColor:"var(--accent)"}}/>
                All {grp.label}
              </label>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(130px,1fr))",gap:"6px 12px",padding:"8px 10px",background:"var(--surface2)",borderRadius:8,border:"1px solid var(--border)"}}>
              {grp.brands.map(b=>(
                <label key={b} style={{display:"flex",alignItems:"center",gap:6,cursor:"pointer",fontSize:12,fontWeight:500,whiteSpace:"nowrap"}}>
                  <input type="checkbox" checked={carBrands.includes(b)} onChange={()=>toggleBrand(b)} style={{width:14,height:14,cursor:"pointer",accentColor:"var(--accent)"}}/>
                  {b}
                </label>
              ))}
            </div>
          </div>
        ))}
        {carBrands.length>0&&(
          <div style={{marginTop:4,fontSize:11,color:"var(--text3)"}}>
            {carBrands.length} brand{carBrands.length!==1?"s":""} selected
          </div>
        )}
      </FD>
      {terms?(<FG>
        <FD>
          <FL label={tk("scVatAsk")}/>
          <div role="radiogroup" style={{display:"flex",gap:6,flexWrap:"wrap"}}>
            {[["scVatIncl",true],["scVatExcl",false]].map(([k,v])=>{
              const on=vatKnown&&vatInclusive===v;
              return <button key={k} type="button" role="radio" aria-checked={on} className={`btn btn-sm ${on?"btn-primary":"btn-ghost"}`} style={{minHeight:40}}
                onClick={()=>{setVatInclusive(v);setVatKnown(true);}}>{tk(k)}</button>;
            })}
          </div>
          {!vatKnown&&<div style={{fontSize:12,color:"var(--yellow)",marginTop:6}}>{tk("scVatUnknown")}</div>}
        </FD>
        <FD>
          <FL label={`${tk("scDiscount")} %`}/>
          <input className="inp" type="number" min="0" max="99" step="0.5" inputMode="decimal" value={discount} onChange={e=>setDiscount(e.target.value)} placeholder="0" style={{maxWidth:120}}/>
          <div style={{fontSize:11,color:"var(--text3)",marginTop:4}}>{tk("scDiscountHint")}</div>
        </FD>
      </FG>):(
      <FD>
        <div style={{display:"flex",alignItems:"center",gap:10,padding:"10px 0"}}>
          <input type="checkbox" id="vatIncl" checked={vatInclusive} onChange={e=>setVatInclusive(e.target.checked)} style={{width:16,height:16,cursor:"pointer"}}/>
          <label htmlFor="vatIncl" style={{cursor:"pointer",fontSize:13,fontWeight:500}}>Prices include VAT</label>
          <span style={{fontSize:11,color:"var(--text3)"}}>(supplier quotes prices incl. VAT)</span>
        </div>
      </FD>
      )}
      <div style={{display:"flex",gap:10,marginTop:18}}>
        <button className="btn btn-ghost" style={{flex:1}} onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" style={{flex:2}} onClick={handleSave} disabled={saving}>{saving?"Saving...":"💾 Save"}</button>
      </div>
    </Overlay>
  );
}
