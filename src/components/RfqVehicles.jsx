import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { removeBackground } from "@imgly/background-removal";
import { api, SUPABASE_URL, SUPABASE_KEY, uploadToStorage, uploadThumb, deleteFromStorage } from "../lib/api.js";
import { getSettings, C, curSym } from "../lib/settings.js";
import { fmtAmt, makeId, today, toImgUrl, toFullUrl, toSaveUrl, extractDriveId, waLink } from "../lib/helpers.js";
import { tSt } from "../lib/i18n.js";
import { CSS } from "../styles.js";
import { ErrorBoundary, Overlay, MHead, FL, FG, FD, DriveImg, StatusBadge, ImgPreview, ImgLightbox } from "../components/shared.jsx";

export function RfqPage({parts,suppliers,rfqSessions,rfqItems,rfqQuotes,onCreate,onAddSuppliers,onReplySales,onUpdateStatus,onSelectQuote,onUnselectQuote,onUnselectAll,onRefresh,onCreatePO,onResendStale,onDeleteSession,onEditPart,t,user,settings,initialSessionId=null,onConsumeInitialSession}) {
  const [view,setView]=useState("list"); // list | create | detail
  const [activeSession,setActiveSession]=useState(null);

  // One-shot deep link — e.g. from a Branch Transfer Request card's "View & Order via
  // RFQ" button — jumps straight to that session's quotes instead of the list view.
  useEffect(()=>{
    if(!initialSessionId) return;
    const s=rfqSessions.find(x=>String(x.id)===String(initialSessionId));
    if(s){setActiveSession(s);setView("detail");}
    onConsumeInitialSession?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[initialSessionId]);
  const [lq,setLq]=useState([]); // local quote state for detail view (no auto-refresh)
  const needSync=useRef(false);
  const [isMobile,setIsMobile]=useState(()=>window.innerWidth<=700);
  useEffect(()=>{const fn=()=>setIsMobile(window.innerWidth<=700);window.addEventListener("resize",fn);return()=>window.removeEventListener("resize",fn);},[]);
  const [qtyEdit,setQtyEdit]=useState({});
  const saveQty=async(itemId,val)=>{
    const qty=Math.max(1,Math.round(+val||1));
    setQtyEdit(p=>({...p,[itemId]:qty}));
    await api.patch("rfq_items","id",itemId,{qty_needed:qty});
    needSync.current=true; onRefresh();
  };

  // Sync lq when opening a session
  useEffect(()=>{
    if(activeSession) setLq(rfqQuotes.filter(q=>q.rfq_id===activeSession.id));
  },[activeSession?.id]); // eslint-disable-line

  // Sync lq only when user clicks Refresh
  useEffect(()=>{
    if(needSync.current&&activeSession){
      setLq(rfqQuotes.filter(q=>q.rfq_id===activeSession.id));
      needSync.current=false;
    }
  },[rfqQuotes]); // eslint-disable-line

  const handleRefresh=async()=>{needSync.current=true;await onRefresh();};

  const handleSelect=async(quoteId,rfqItemId)=>{
    setLq(prev=>prev.map(q=>{
      if(q.rfq_item_id!==rfqItemId) return q;
      if(q.id===quoteId) return {...q,status:"selected"};
      return {...q,status:q.unit_price!=null?"quoted":"pending"};
    }));
    onSelectQuote(quoteId,rfqItemId);
  };

  const handleUnselect=async(quoteId)=>{
    setLq(prev=>prev.map(q=>q.id===quoteId?{...q,status:"quoted"}:q));
    onUnselectQuote(quoteId);
  };

  const handleUnselectAll=async()=>{
    setLq(prev=>prev.map(q=>q.status==="selected"?{...q,status:"quoted"}:q));
    onUnselectAll(activeSession.id);
  };

  // ── Create wizard state ──
  const [wName,setWName]=useState(`RFQ ${new Date().toISOString().slice(0,10)}`);
  const [wDeadline,setWDeadline]=useState("");
  const [wParts,setWParts]=useState([]); // [{...part, qty_needed:1}]
  const [wSuppliers,setWSuppliers]=useState([]);
  const [wStep,setWStep]=useState(1); // 1=parts 2=suppliers 3=review
  const [wSearch,setWSearch]=useState("");
  const [wSupSearch,setWSupSearch]=useState("");
  // Detail view: buyer adds suppliers to a saved request (e.g. a POS "Ask Supplier" draft)
  const [addSupOpen,setAddSupOpen]=useState(false);
  const [addSupSel,setAddSupSel]=useState([]);
  const [addSupBusy,setAddSupBusy]=useState(false);
  const [addSupSearch,setAddSupSearch]=useState("");
  // Reply to the salesman (POS requests): { [itemId]: {price,stock,note} }
  const [replyEdit,setReplyEdit]=useState({});
  const [replyBusy,setReplyBusy]=useState(false);

  const filteredParts=wSearch?parts.filter(p=>(p.name+p.sku+p.chinese_desc).toLowerCase().includes(wSearch.toLowerCase())):parts;
  const togglePart=(p)=>setWParts(prev=>{
    const ex=prev.find(x=>x.id===p.id);
    return ex?prev.filter(x=>x.id!==p.id):[...prev,{...p,qty_needed:1}];
  });
  const setQty=(id,qty)=>setWParts(prev=>prev.map(p=>p.id===id?{...p,qty_needed:+qty||1}:p));
  const toggleSupplier=(s)=>setWSuppliers(prev=>prev.find(x=>x.id===s.id)?prev.filter(x=>x.id!==s.id):[...prev,s]);

  // ── Detail view ──
  const openSession=(s)=>{setActiveSession(s);setView("detail");};

  if(view==="create") return (
    <div className="fu">
      <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:20}}>
        <button className="btn btn-ghost btn-sm" onClick={()=>{setView("list");setWStep(1);setWParts([]);setWSuppliers([]);}}>← Back</button>
        <h1 style={{fontSize:20,fontWeight:700}}>📋 {t.newRfq}</h1>
      </div>

      {/* Step indicator */}
      <div style={{display:"flex",gap:0,marginBottom:20,borderRadius:10,overflow:"hidden",border:"1px solid var(--border)"}}>
        {[["1","Select Parts"],["2","Select Suppliers"],["3","Review & Send"]].map(([n,lb],i)=>(
          <div key={n} style={{flex:1,padding:"10px 8px",textAlign:"center",fontSize:13,fontWeight:600,
            background:wStep===i+1?"var(--accent)":wStep>i+1?"var(--surface3)":"var(--surface2)",
            color:wStep===i+1?"#fff":wStep>i+1?"var(--green)":"var(--text3)",
            borderRight:i<2?"1px solid var(--border)":"none",cursor:wStep>i+1?"pointer":"default"}}
            onClick={()=>{if(wStep>i+1)setWStep(i+1);}}>
            {wStep>i+1?"✓ ":""}{lb}
          </div>
        ))}
      </div>

      {/* Step 1 — Select Parts */}
      {wStep===1&&(
        <div>
          <div className="card" style={{padding:16,marginBottom:14}}>
            <div style={{display:"flex",gap:10,marginBottom:12,flexWrap:"wrap"}}>
              <input className="inp" value={wName} onChange={e=>setWName(e.target.value)} placeholder="RFQ name" style={{flex:2,minWidth:180}}/>
              <input className="inp" type="date" value={wDeadline} onChange={e=>setWDeadline(e.target.value)} style={{flex:1,minWidth:140}} title="Deadline (optional)"/>
            </div>
            <div style={{position:"relative"}}>
              <span style={{position:"absolute",left:11,top:"50%",transform:"translateY(-50%)",color:"var(--text3)"}}>🔍</span>
              <input className="inp" style={{paddingLeft:34}} value={wSearch} onChange={e=>setWSearch(e.target.value)} placeholder="Search parts..."/>
            </div>
          </div>
          <div style={{fontSize:12,color:"var(--text3)",marginBottom:8}}>{wParts.length} selected · {filteredParts.length} shown</div>
          <div style={{border:"1px solid var(--border)",borderRadius:10,overflow:"hidden",maxHeight:380,overflowY:"auto"}}>
            {filteredParts.map(p=>{
              const sel=wParts.find(x=>x.id===p.id);
              return (
                <div key={p.id} style={{display:"flex",alignItems:"center",gap:10,padding:"10px 14px",
                  borderBottom:"1px solid var(--border)",
                  background:sel?"rgba(255,154,92,.06)":"transparent",cursor:"pointer"}}
                  onClick={()=>togglePart(p)}>
                  <input type="checkbox" checked={!!sel} onChange={()=>togglePart(p)}
                    style={{accentColor:"var(--accent)",width:16,height:16,flexShrink:0}} onClick={e=>e.stopPropagation()}/>
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{fontWeight:500,fontSize:13,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.name}</div>
                    <div style={{fontSize:11,color:"var(--text3)"}}>{p.sku}{p.chinese_desc&&" · "+p.chinese_desc}</div>
                  </div>
                  <div style={{fontSize:12,color:"var(--text2)",flexShrink:0}}>Stock: <strong>{p.stock}</strong></div>
                  {sel&&(
                    <div onClick={e=>e.stopPropagation()} style={{display:"flex",alignItems:"center",gap:6}}>
                      <span style={{fontSize:12,color:"var(--text3)"}}>Qty:</span>
                      <input type="number" className="inp" min={1} value={sel.qty_needed}
                        onChange={e=>setQty(p.id,e.target.value)}
                        style={{width:60,padding:"4px 6px",textAlign:"center",fontSize:13}}/>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <button className="btn btn-primary" style={{width:"100%",marginTop:14,padding:12}}
            disabled={wParts.length===0}
            onClick={()=>setWStep(2)}>
            Next → Select Suppliers ({wParts.length} parts selected)
          </button>
        </div>
      )}

      {/* Step 2 — Select Suppliers */}
      {wStep===2&&(
        <div>
          <div style={{position:"relative",marginBottom:12}}>
            <span style={{position:"absolute",left:11,top:"50%",transform:"translateY(-50%)",color:"var(--text3)"}}>🔍</span>
            <input className="inp" style={{paddingLeft:34}} value={wSupSearch} onChange={e=>setWSupSearch(e.target.value)} placeholder="Search suppliers..."/>
          </div>
          <div style={{fontSize:12,color:"var(--text3)",marginBottom:8}}>{wSuppliers.length} selected</div>
          <div style={{border:"1px solid var(--border)",borderRadius:10,overflow:"hidden",maxHeight:400,overflowY:"auto"}}>
            {suppliers.filter(s=>!wSupSearch||(s.name+s.email+s.phone).toLowerCase().includes(wSupSearch.toLowerCase())).map(s=>{
              const sel=wSuppliers.find(x=>x.id===s.id);
              return (
                <div key={s.id} style={{display:"flex",alignItems:"center",gap:10,padding:"12px 14px",
                  borderBottom:"1px solid var(--border)",background:sel?"rgba(255,154,92,.06)":"transparent",cursor:"pointer"}}
                  onClick={()=>toggleSupplier(s)}>
                  <input type="checkbox" checked={!!sel} onChange={()=>toggleSupplier(s)}
                    style={{accentColor:"var(--accent)",width:16,height:16,flexShrink:0}} onClick={e=>e.stopPropagation()}/>
                  <div style={{flex:1}}>
                    <div style={{fontWeight:600,fontSize:14}}>{s.name}</div>
                    <div style={{fontSize:12,color:"var(--text3)",marginTop:2}}>
                      {s.phone&&<span style={{marginRight:10}}>📞 {s.phone}</span>}
                      {s.email&&<span>✉ {s.email}</span>}
                    </div>
                  </div>
                  {sel&&<span className="badge" style={{background:"rgba(52,211,153,.12)",color:"var(--green)"}}>✓</span>}
                </div>
              );
            })}
          </div>
          <div style={{display:"flex",gap:10,marginTop:14}}>
            <button className="btn btn-ghost" style={{flex:1}} onClick={()=>setWStep(1)}>← Back</button>
            <button className="btn btn-primary" style={{flex:2,padding:12}}
              disabled={wSuppliers.length===0}
              onClick={()=>setWStep(3)}>
              Next → Review ({wSuppliers.length} suppliers)
            </button>
          </div>
        </div>
      )}

      {/* Step 3 — Review & Send */}
      {wStep===3&&(
        <div>
          <div className="card" style={{padding:16,marginBottom:14}}>
            <div style={{fontSize:13,fontWeight:700,marginBottom:10}}>📋 {wName}</div>
            {wDeadline&&<div style={{fontSize:12,color:"var(--text3)",marginBottom:8}}>Deadline: {wDeadline}</div>}
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
              <div style={{background:"var(--surface2)",borderRadius:8,padding:10}}>
                <div style={{fontSize:11,color:"var(--text3)",fontWeight:700,marginBottom:6}}>PARTS ({wParts.length})</div>
                {wParts.map(p=>(
                  <div key={p.id} style={{fontSize:12,padding:"3px 0",borderBottom:"1px solid var(--border)",display:"flex",justifyContent:"space-between"}}>
                    <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",flex:1}}>{p.name}</span>
                    <span style={{color:"var(--accent)",fontWeight:700,marginLeft:8,flexShrink:0}}>×{p.qty_needed}</span>
                  </div>
                ))}
              </div>
              <div style={{background:"var(--surface2)",borderRadius:8,padding:10}}>
                <div style={{fontSize:11,color:"var(--text3)",fontWeight:700,marginBottom:6}}>SUPPLIERS ({wSuppliers.length})</div>
                {wSuppliers.map(s=>(
                  <div key={s.id} style={{fontSize:12,padding:"3px 0",borderBottom:"1px solid var(--border)"}}>
                    {s.name}
                    <div style={{fontSize:11,color:"var(--text3)"}}>{s.phone||s.email}</div>
                  </div>
                ))}
              </div>
            </div>
            <div style={{marginTop:10,padding:"8px 12px",background:"rgba(255,154,92,.08)",borderRadius:8,fontSize:13,color:"var(--text2)"}}>
              📬 {wParts.length * wSuppliers.length} quote requests will be created
            </div>
          </div>
          <div style={{display:"flex",gap:10}}>
            <button className="btn btn-ghost" style={{flex:1}} onClick={()=>setWStep(2)}>← Back</button>
            <button className="btn btn-primary" style={{flex:2,padding:13,fontSize:15}}
              onClick={async()=>{
                const sid=await onCreate(wName,wDeadline,wParts,wSuppliers);
                if(sid){setView("list");setWStep(1);setWParts([]);setWSuppliers([]);}
              }}>
              ✅ Create RFQ & Generate Links
            </button>
          </div>
        </div>
      )}
    </div>
  );

  // ── Detail view ──
  if(view==="detail"&&activeSession) {
    const sessionItems=rfqItems.filter(i=>i.rfq_id===activeSession.id);
    const sessionQuotes=lq;
    const allSuppliers=[...new Set(sessionQuotes.map(q=>q.supplier_id))].map(sid=>({
      id:sid, name:sessionQuotes.find(q=>q.supplier_id===sid)?.supplier_name
    }));
    const quotedCount=sessionQuotes.filter(q=>q.status==="quoted"||q.status==="selected").length;
    const totalQuotes=sessionQuotes.length;
    const hasSelected=sessionQuotes.some(q=>q.status==="selected");
    const cur=curSym(settings.currency||getSettings().currency);
    const sortedSessions=[...rfqSessions].sort((a,b)=>a.created_at>b.created_at?-1:1);
    const curIdx=sortedSessions.findIndex(s=>s.id===activeSession.id);
    const prevSession=curIdx<sortedSessions.length-1?sortedSessions[curIdx+1]:null;
    const nextSession=curIdx>0?sortedSessions[curIdx-1]:null;

    return (
      <div className="fu">
        <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:18,flexWrap:"wrap"}}>
          <button className="btn btn-ghost btn-sm" onClick={()=>setView("list")}>← Back</button>
          <div style={{flex:1}}>
            <h1 style={{fontSize:20,fontWeight:700}}>{activeSession.name}</h1>
            <div style={{fontSize:13,color:"var(--text3)",marginTop:2}}>
              {quotedCount}/{totalQuotes} quotes received · {sessionItems.length} parts · {allSuppliers.length} suppliers
              <span style={{marginLeft:10,color:"var(--text3)"}}>({curIdx+1}/{sortedSessions.length})</span>
            </div>
          </div>
          <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
            {prevSession&&<button className="btn btn-ghost btn-sm" onClick={()=>openSession(prevSession)}>← Prev</button>}
            {nextSession&&<button className="btn btn-ghost btn-sm" onClick={()=>openSession(nextSession)}>Next →</button>}
            <button className="btn btn-ghost btn-sm" onClick={handleRefresh}>🔄 Refresh</button>
            {onAddSuppliers&&activeSession.status!=="ordered"&&<button className="btn btn-ghost btn-sm" style={{color:"var(--blue)"}} onClick={()=>{setAddSupSel([]);setAddSupSearch("");setAddSupOpen(o=>!o);}}>➕ Add suppliers</button>}
            {hasSelected&&<button className="btn btn-ghost btn-sm" style={{color:"var(--red)"}} onClick={handleUnselectAll}>✕ Unselect All</button>}
            {activeSession.status==="ordered"
              ? <span className="badge" style={{background:"rgba(52,211,153,.12)",color:"var(--green)",padding:"6px 14px"}}>✅ Ordered</span>
              : <button className="btn btn-primary" onClick={()=>onCreatePO(activeSession.id)}>🛒 Create PO from Selected</button>
            }
          </div>
        </div>

        {allSuppliers.length===0&&!addSupOpen&&(
          <div style={{padding:"12px 14px",marginBottom:14,borderRadius:10,background:"rgba(96,165,250,.08)",border:"1px solid rgba(96,165,250,.3)",fontSize:13,color:"var(--text2)"}}>
            🆕 No suppliers yet — this request is waiting for the buyer. Tap <b>➕ Add suppliers</b>, choose who to ask, then send them the link to quote price &amp; stock.
          </div>
        )}
        {addSupOpen&&(
          <div className="card" style={{padding:14,marginBottom:14}}>
            <div style={{fontWeight:700,fontSize:14,marginBottom:8}}>Choose suppliers to ask ({sessionItems.length} part{sessionItems.length!==1?"s":""})</div>
            <input className="inp" style={{marginBottom:8}} value={addSupSearch} onChange={e=>setAddSupSearch(e.target.value)} placeholder="Search suppliers..."/>
            <div style={{border:"1px solid var(--border)",borderRadius:10,overflow:"hidden",maxHeight:300,overflowY:"auto"}}>
              {suppliers.filter(s=>!allSuppliers.some(a=>String(a.id)===String(s.id))&&(!addSupSearch||((s.name||"")+(s.email||"")+(s.phone||"")).toLowerCase().includes(addSupSearch.toLowerCase()))).map(s=>{
                const sel=addSupSel.some(x=>x.id===s.id);
                return (
                  <label key={s.id} style={{display:"flex",alignItems:"center",gap:10,padding:"10px 12px",borderBottom:"1px solid var(--border)",background:sel?"rgba(255,154,92,.06)":"transparent",cursor:"pointer"}}>
                    <input type="checkbox" checked={sel} onChange={()=>setAddSupSel(prev=>sel?prev.filter(x=>x.id!==s.id):[...prev,s])} style={{accentColor:"var(--accent)",width:16,height:16}}/>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{fontWeight:600,fontSize:14}}>{s.name}</div>
                      <div style={{fontSize:12,color:"var(--text3)"}}>{s.phone&&<span style={{marginRight:10}}>📞 {s.phone}</span>}{s.email&&<span>✉ {s.email}</span>}</div>
                    </div>
                  </label>
                );
              })}
            </div>
            <div style={{display:"flex",gap:8,marginTop:10}}>
              <button className="btn btn-ghost" style={{flex:1}} onClick={()=>setAddSupOpen(false)}>Cancel</button>
              <button className="btn btn-primary" style={{flex:2}} disabled={addSupSel.length===0||addSupBusy}
                onClick={async()=>{setAddSupBusy(true);try{await onAddSuppliers(activeSession.id,addSupSel);needSync.current=true;await onRefresh();setAddSupOpen(false);}finally{setAddSupBusy(false);}}}>
                {addSupBusy?"Creating…":`Create quote requests (${sessionItems.length*addSupSel.length})`}
              </button>
            </div>
          </div>
        )}

        {onReplySales&&/^POS request/.test(activeSession.name||"")&&(()=>{
          const val=(item,k)=>replyEdit[item.id]?.[k]??(item["reply_"+k]??"");
          const setV=(item,k,v)=>setReplyEdit(p=>({...p,[item.id]:{...p[item.id],[k]:v}}));
          const allFilled=sessionItems.length>0&&sessionItems.every(i=>val(i,"price")!==""&&val(i,"price")!==null);
          return (
            <div className="card" style={{padding:14,marginBottom:14,borderColor:"rgba(96,165,250,.35)"}}>
              <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:4,flexWrap:"wrap"}}>
                <div style={{fontWeight:700,fontSize:14,flex:1}}>📨 Reply to sales</div>
                {activeSession.status==="replied"&&<span className="badge" style={{background:"rgba(52,211,153,.12)",color:"var(--green)"}}>✅ Replied</span>}
                {activeSession.status==="draft"&&<span className="badge" style={{background:"rgba(96,165,250,.15)",color:"var(--blue)"}}>🆕 Waiting for buyer</span>}
              </div>
              <div style={{fontSize:12,color:"var(--text3)",marginBottom:10}}>Enter the selling price and stock for each part. Sales sees this under <b>My Requests</b> and can ask again if needed.</div>
              {sessionItems.map(item=>{
                const iq=sessionQuotes.filter(q=>q.rfq_item_id===item.id&&q.unit_price!=null);
                const best=iq.length?Math.min(...iq.map(q=>+q.unit_price)):null;
                return (
                  <div key={item.id} style={{padding:"8px 0",borderTop:"1px solid var(--border)"}}>
                    <div style={{fontWeight:600,fontSize:13}}>{item.part_name} <span style={{color:"var(--accent)"}}>×{item.qty_needed}</span></div>
                    {best!=null&&<div style={{fontSize:11,color:"var(--text3)",marginBottom:4}}>Best supplier quote: {cur}{best.toFixed(2)}</div>}
                    <div style={{display:"flex",gap:6,marginTop:4}}>
                      <input className="inp" type="number" min={0} step="0.01" placeholder={`Price (${cur})`} value={val(item,"price")} onChange={e=>setV(item,"price",e.target.value)} style={{flex:1,minWidth:0,fontSize:13,padding:"6px 8px"}}/>
                      <input className="inp" type="number" min={0} placeholder="Stock" value={val(item,"stock")} onChange={e=>setV(item,"stock",e.target.value)} style={{width:76,fontSize:13,padding:"6px 8px"}}/>
                    </div>
                    <input className="inp" placeholder="Note (optional) — e.g. arrives Friday" value={val(item,"note")} onChange={e=>setV(item,"note",e.target.value)} style={{marginTop:6,fontSize:13,padding:"6px 8px",width:"100%",boxSizing:"border-box"}}/>
                  </div>
                );
              })}
              <button className="btn btn-primary" style={{width:"100%",marginTop:10}} disabled={!allFilled||replyBusy}
                onClick={async()=>{
                  setReplyBusy(true);
                  try{
                    const ok=await onReplySales(activeSession.id,sessionItems.map(i=>({id:i.id,reply_price:+val(i,"price")||0,reply_stock:val(i,"stock")===""?null:+val(i,"stock"),reply_note:val(i,"note")})));
                    if(ok){setReplyEdit({});setActiveSession(a=>a?{...a,status:"replied"}:a);}
                  }finally{setReplyBusy(false);}
                }}>{replyBusy?"Sending…":activeSession.status==="replied"?"📨 Update reply":"📨 Send reply to sales"}</button>
              {!allFilled&&<div style={{fontSize:11,color:"var(--text3)",marginTop:4,textAlign:"center"}}>Enter a price for every part to send</div>}
            </div>
          );
        })()}

        {/* Progress */}
        <div style={{background:"var(--surface2)",borderRadius:99,height:6,marginBottom:16,overflow:"hidden"}}>
          <div style={{background:"var(--green)",height:"100%",borderRadius:99,width:`${totalQuotes?quotedCount/totalQuotes*100:0}%`,transition:"width .3s"}}/>
        </div>

        {/* Per-supplier batch send cards */}
        <div style={{display:"flex",gap:10,marginBottom:16,flexWrap:"wrap"}}>
          {allSuppliers.map(s=>{
            const suppQuotes=sessionQuotes.filter(q=>q.supplier_id===s.id);
            const batchToken=suppQuotes[0]?.token;
            const batchUrl=`${window.location.origin}${window.location.pathname}?rfq_batch=${batchToken}`;
            const quotedCount=suppQuotes.filter(q=>q.status==="quoted"||q.status==="selected").length;
            const suppData=suppliers.find(x=>String(x.id)===String(s.id));
            const itemsList=sessionItems.map((item,i)=>`${i+1}. ${item.part_name} (${item.part_sku||"—"}) × ${item.qty_needed}`).join("\n");
            const waMsg=`Hi ${s.name},\n\nWe have an RFQ for ${sessionItems.length} parts. Please click the link below to view the list and submit all quotes at once:\n\n${batchUrl}\n\nParts:\n${itemsList}\n\nDeadline: ${activeSession.deadline||"ASAP"}\nThank you,\n${settings?.shop_name||"VelGenius"}`;
            return (
              <div key={s.id} style={{background:"var(--surface2)",borderRadius:10,padding:"12px 14px",border:`1px solid ${quotedCount===suppQuotes.length&&suppQuotes.length>0?"rgba(52,211,153,.35)":"var(--border)"}`,flex:"1 1 240px",minWidth:220}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:8}}>
                  <div style={{fontWeight:700,fontSize:14}}>{s.name}</div>
                  <span style={{fontSize:11,color:quotedCount===suppQuotes.length&&suppQuotes.length>0?"var(--green)":"var(--text3)",fontWeight:600}}>{quotedCount}/{suppQuotes.length} quoted</span>
                </div>
                <div style={{fontSize:11,fontFamily:"DM Mono,monospace",color:"var(--accent)",wordBreak:"break-all",marginBottom:8,lineHeight:1.5}}>{batchUrl}</div>
                <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                  <button className="btn btn-ghost btn-xs" onClick={()=>{navigator.clipboard.writeText(batchUrl);}}>📋 Copy</button>
                  <a href={batchUrl} target="_blank" rel="noopener noreferrer" style={{textDecoration:"none"}}><button className="btn btn-ghost btn-xs" style={{color:"var(--blue)"}}>↗ Open</button></a>
                  {suppData?.phone&&<a href={waLink(suppData.phone,waMsg)} target="_blank" rel="noopener noreferrer" style={{textDecoration:"none"}}><button className="btn btn-xs" style={{background:"#25D366",color:"#fff",border:"none",fontSize:11,padding:"3px 10px"}}>📲 WhatsApp</button></a>}
                  {suppData?.email&&<a href={`mailto:${suppData.email}?subject=RFQ: ${activeSession.name}&body=${encodeURIComponent(waMsg)}`} style={{textDecoration:"none"}}><button className="btn btn-ghost btn-xs">✉ Email</button></a>}
                </div>
              </div>
            );
          })}
        </div>

        {/* Comparison — card on mobile, table on desktop */}
        {isMobile ? (
          <div style={{display:"flex",flexDirection:"column",gap:14}}>
            {sessionItems.map(item=>{
              const displayQty = qtyEdit[item.id] ?? item.qty_needed;
              const itemQuotes=sessionQuotes.filter(q=>q.rfq_item_id===item.id);
              const quotedPrices=itemQuotes.filter(q=>q.status==="quoted"&&q.unit_price!=null).map(q=>q.unit_price);
              const minPrice=quotedPrices.length?Math.min(...quotedPrices):null;
              return (
                <div key={item.id} className="card" style={{padding:14}}>
                  {/* Part header */}
                  <div style={{marginBottom:10}}>
                    <div style={{fontWeight:700,fontSize:15,color:"var(--accent)",cursor:"pointer",textDecoration:"underline dotted"}}
                      onClick={()=>onEditPart&&onEditPart(parts.find(p=>String(p.id)===String(item.part_id)))}>
                      {item.part_name}
                    </div>
                    <div style={{fontSize:11,color:"var(--text3)",marginTop:2,marginBottom:8}}>
                      {item.part_sku}{item.oe_number&&<> · <span style={{fontFamily:"DM Mono,monospace"}}>{item.oe_number}</span></>}
                    </div>
                    {/* Editable qty */}
                    <div style={{display:"flex",alignItems:"center",gap:8}}>
                      <span style={{fontSize:12,color:"var(--text3)",fontWeight:600}}>Qty Needed:</span>
                      <button onClick={()=>saveQty(item.id,displayQty-1)}
                        style={{width:28,height:28,borderRadius:6,border:"1px solid var(--border)",background:"var(--surface2)",cursor:"pointer",fontSize:16,fontWeight:700,color:"var(--text2)",lineHeight:1}}>−</button>
                      <input type="number" min="1"
                        value={displayQty}
                        onChange={e=>setQtyEdit(p=>({...p,[item.id]:+e.target.value||1}))}
                        onBlur={e=>saveQty(item.id,e.target.value)}
                        onKeyDown={e=>e.key==="Enter"&&saveQty(item.id,e.target.value)}
                        style={{width:52,textAlign:"center",fontWeight:700,fontSize:15,padding:"4px 6px",borderRadius:6,border:"1px solid var(--border)",background:"var(--surface2)",color:"var(--text1)"}}/>
                      <button onClick={()=>saveQty(item.id,displayQty+1)}
                        style={{width:28,height:28,borderRadius:6,border:"1px solid var(--border)",background:"var(--surface2)",cursor:"pointer",fontSize:16,fontWeight:700,color:"var(--text2)",lineHeight:1}}>+</button>
                    </div>
                  </div>

                  {/* Supplier quote rows */}
                  <div style={{display:"flex",flexDirection:"column",gap:8}}>
                    {allSuppliers.map(s=>{
                      const q=itemQuotes.find(x=>x.supplier_id===s.id);
                      const isBest=q?.unit_price!=null&&q.unit_price===minPrice&&quotedPrices.length>1;
                      const replyUrl=`${window.location.origin}${window.location.pathname}?rfq_quote=${q?.token}`;
                      const isSelected=q?.status==="selected";
                      const lineTotal=q?.unit_price!=null?q.unit_price*displayQty:null;
                      return (
                        <div key={s.id} style={{
                          borderRadius:8,padding:"10px 12px",
                          background:isSelected?"rgba(52,211,153,.07)":"var(--surface2)",
                          border:`1px solid ${isSelected?"rgba(52,211,153,.4)":isBest?"rgba(255,154,92,.3)":"var(--border)"}`
                        }}>
                          {/* Supplier name row */}
                          <div style={{fontWeight:700,fontSize:13,marginBottom:6,display:"flex",alignItems:"center",gap:6}}>
                            {s.name}
                            {isSelected&&<span className="badge" style={{background:"rgba(52,211,153,.15)",color:"var(--green)",fontSize:10}}>✓ Selected</span>}
                            {isBest&&!isSelected&&<span style={{fontSize:10,color:"var(--green)",fontWeight:600}}>★ Best</span>}
                          </div>

                          {(!q||q.status==="pending") ? (
                            <>
                              <div style={{fontSize:11,color:"var(--text3)",marginBottom:6}}>⏳ Awaiting quote</div>
                              <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                                {s.phone&&<a href={waLink(s.phone,`Hi, please quote for: ${item.part_name} (${item.part_sku})\nQty: ${displayQty}\n\nSubmit quote: ${replyUrl}`)} target="_blank" rel="noopener noreferrer" style={{textDecoration:"none"}}>
                                  <button className="cp-btn" style={{fontSize:11,padding:"3px 10px",color:"#25D366",borderColor:"rgba(37,211,102,.3)"}}>📲 WhatsApp</button>
                                </a>}
                                {s.email&&<a href={`mailto:${s.email}?subject=RFQ: ${item.part_name}&body=${encodeURIComponent(`Please quote for:\n${item.part_name} (${item.part_sku})\nQty: ${displayQty}\n\nSubmit quote here: ${replyUrl}`)}`} style={{textDecoration:"none"}}>
                                  <button className="cp-btn" style={{fontSize:11,padding:"3px 10px"}}>✉ Email</button>
                                </a>}
                                <button className="cp-btn" style={{fontSize:11,padding:"3px 10px"}} onClick={()=>navigator.clipboard.writeText(replyUrl)}>🔗 Copy Link</button>
                                <a href={replyUrl} target="_blank" rel="noopener noreferrer" style={{textDecoration:"none"}}>
                                  <button className="cp-btn" style={{fontSize:11,padding:"3px 10px",color:"var(--blue)"}}>↗ Open</button>
                                </a>
                              </div>
                            </>
                          ) : (
                            <>
                              {/* Price row */}
                              <div style={{display:"flex",alignItems:"baseline",gap:10,marginBottom:4,flexWrap:"wrap"}}>
                                <span style={{fontWeight:700,fontSize:20,fontFamily:"Rajdhani,sans-serif",
                                  color:isBest?"var(--green)":isSelected?"var(--accent)":"var(--text)"}}>
                                  {cur}{q.unit_price?.toLocaleString()}
                                  <span style={{fontSize:12,fontWeight:400,color:"var(--text3)",marginLeft:4}}>/ unit</span>
                                </span>
                                {lineTotal!=null&&<span style={{fontSize:13,fontWeight:600,color:"var(--text2)"}}>
                                  = {cur}{lineTotal.toLocaleString()} total
                                </span>}
                              </div>
                              {/* Meta row */}
                              <div style={{display:"flex",gap:12,fontSize:12,color:"var(--text3)",marginBottom:q.notes?4:8,flexWrap:"wrap"}}>
                                {q.stock_qty!=null&&<span>📦 Stock: <strong>{q.stock_qty}</strong></span>}
                                {q.lead_days!=null&&<span>⏱ Lead: <strong>{q.lead_days}d</strong></span>}
                              </div>
                              {q.notes&&<div style={{fontSize:12,color:"var(--text3)",fontStyle:"italic",marginBottom:8,padding:"4px 8px",background:"var(--surface3)",borderRadius:6}}>{q.notes}</div>}
                              {/* Action */}
                              {!isSelected
                                ? <button className="btn btn-ghost btn-sm" style={{color:"var(--accent)",borderColor:"rgba(255,154,92,.3)",width:"100%",marginTop:2}}
                                    onClick={()=>handleSelect(q.id,item.id)}>Select this quote</button>
                                : <button className="cp-btn" style={{fontSize:11,padding:"3px 10px",color:"var(--red)",borderColor:"rgba(239,68,68,.3)",width:"100%",marginTop:2}}
                                    onClick={()=>handleUnselect(q.id)}>Unselect</button>
                              }
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
        <div className="card" style={{overflow:"hidden"}}>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th style={{minWidth:180}}>Part</th>
                  <th style={{textAlign:"center"}}>Need</th>
                  {allSuppliers.map(s=>(
                    <th key={s.id} style={{minWidth:160,textAlign:"center",borderLeft:"2px solid var(--border)"}}>
                      <div>{s.name}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sessionItems.map(item=>{
                  const itemQuotes=sessionQuotes.filter(q=>q.rfq_item_id===item.id);
                  const quotedPrices=itemQuotes.filter(q=>q.status==="quoted"&&q.unit_price!=null).map(q=>q.unit_price);
                  const minPrice=quotedPrices.length?Math.min(...quotedPrices):null;
                  return (
                    <tr key={item.id}>
                      <td>
                        <div style={{fontWeight:600,fontSize:13,cursor:"pointer",color:"var(--accent)",textDecoration:"underline dotted"}}
                          onClick={()=>onEditPart&&onEditPart(parts.find(p=>String(p.id)===String(item.part_id)))}>{item.part_name}</div>
                        <div style={{fontSize:11,color:"var(--text3)"}}>{item.part_sku}{item.oe_number&&" · "+item.oe_number}</div>
                      </td>
                      <td style={{textAlign:"center",fontWeight:700,color:"var(--accent)"}}>{item.qty_needed}</td>
                      {allSuppliers.map(s=>{
                        const q=itemQuotes.find(x=>x.supplier_id===s.id);
                        const isBest=q?.unit_price!=null&&q.unit_price===minPrice&&quotedPrices.length>1;
                        const replyUrl=`${window.location.origin}${window.location.pathname}?rfq_quote=${q?.token}`;
                        return (
                          <td key={s.id} style={{textAlign:"center",borderLeft:"2px solid var(--border)",
                            background:q?.status==="selected"?"rgba(52,211,153,.08)":undefined}}>
                            {!q||(q.status==="pending")?(
                              <div>
                                <div style={{fontSize:11,color:"var(--text3)",marginBottom:4}}>⏳ Awaiting</div>
                                <div style={{display:"flex",gap:4,justifyContent:"center",flexWrap:"wrap"}}>
                                  {s.phone&&<a href={waLink(s.phone,`Hi, please quote for: ${item.part_name} (${item.part_sku})\nQty: ${item.qty_needed}\n\nSubmit quote: ${replyUrl}`)} target="_blank" rel="noopener noreferrer" style={{textDecoration:"none"}}>
                                    <button className="cp-btn" style={{fontSize:10,padding:"2px 8px",color:"#25D366",borderColor:"rgba(37,211,102,.3)"}}>📲 WA</button>
                                  </a>}
                                  {s.email&&<a href={`mailto:${s.email}?subject=RFQ: ${item.part_name}&body=${encodeURIComponent(`Please quote for:\n${item.part_name} (${item.part_sku})\nQty: ${item.qty_needed}\n\nSubmit quote here: ${replyUrl}`)}`} style={{textDecoration:"none"}}>
                                    <button className="cp-btn" style={{fontSize:10,padding:"2px 8px"}}>✉</button>
                                  </a>}
                                  <button className="cp-btn" style={{fontSize:10,padding:"2px 8px"}}
                                    onClick={()=>navigator.clipboard.writeText(replyUrl)}>🔗</button>
                                  <a href={replyUrl} target="_blank" rel="noopener noreferrer" style={{textDecoration:"none"}}><button className="cp-btn" style={{fontSize:10,padding:"2px 8px",color:"var(--blue)"}}>↗</button></a>
                                </div>
                              </div>
                            ):(
                              <div>
                                <div style={{fontWeight:700,fontSize:16,fontFamily:"Rajdhani,sans-serif",
                                  color:isBest?"var(--green)":q.status==="selected"?"var(--accent)":"var(--text)"}}>
                                  {cur}{q.unit_price?.toLocaleString()}
                                  {isBest&&<span style={{fontSize:10,marginLeft:4,color:"var(--green)"}}>★ Best</span>}
                                </div>
                                {q.stock_qty!=null&&<div style={{fontSize:11,color:"var(--text3)"}}>Stock: {q.stock_qty}</div>}
                                {q.lead_days!=null&&<div style={{fontSize:11,color:"var(--text3)"}}>Lead: {q.lead_days}d</div>}
                                {q.notes&&<div style={{fontSize:11,color:"var(--text3)",fontStyle:"italic",maxWidth:140,margin:"2px auto"}}>{q.notes}</div>}
                                {q.status!=="selected"
                                  ? <button className="cp-btn" style={{fontSize:11,marginTop:6,color:"var(--accent)",borderColor:"rgba(255,154,92,.3)"}}
                                      onClick={()=>handleSelect(q.id,item.id)}>Select</button>
                                  : <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:3,marginTop:4}}>
                                      <span className="badge" style={{background:"rgba(52,211,153,.12)",color:"var(--green)",fontSize:11}}>✓ Selected</span>
                                      <button className="cp-btn" style={{fontSize:10,padding:"2px 8px",color:"var(--red)",borderColor:"rgba(239,68,68,.3)"}}
                                        onClick={()=>handleUnselect(q.id)}>Unselect</button>
                                    </div>
                                }
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        )}
      </div>
    );
  }

  // ── List view ──
  return (
    <div className="fu">
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:22,flexWrap:"wrap",gap:10}}>
        <div>
          <h1 style={{fontSize:20,fontWeight:700}}>📋 {t.rfqSession}</h1>
          <p style={{color:"var(--text3)",fontSize:13,marginTop:3}}>{rfqSessions.filter(s=>!/^POS request/.test(s.name||"")).length} {t.rfqSesCount} <span style={{marginLeft:6}}>· requests from sales are on the <b>Buyer Desk</b></span></p>
        </div>
        <button className="btn btn-primary" onClick={()=>{setView("create");setWStep(1);setWParts([]);setWSuppliers([]);}}>
          + {t.newRfq}
        </button>
      </div>
      <div className="card" style={{overflow:"hidden"}}>
        <table className="tbl">
          <thead><tr>{[t.name,t.status,t.parts,t.suppliers,t.rfqQuotes,t.rfqCreated,t.actions].map(h=><th key={h}>{h}</th>)}</tr></thead>
          <tbody>
            {rfqSessions.filter(s=>!/^POS request/.test(s.name||"")).map(s=>{
              const sItems=rfqItems.filter(i=>i.rfq_id===s.id);
              const sQuotes=rfqQuotes.filter(q=>q.rfq_id===s.id);
              const sSuppIds=[...new Set(sQuotes.map(q=>q.supplier_id))];
              const sSuppNames=sSuppIds.map(id=>sQuotes.find(q=>q.supplier_id===id)?.supplier_name||suppliers.find(sp=>String(sp.id)===String(id))?.name).filter(Boolean);
              const quotedCnt=sQuotes.filter(q=>q.status==="quoted").length;
              const statusColor={draft:"var(--text3)",sent:"var(--blue)",comparing:"var(--yellow)",ordered:"var(--green)"}[s.status]||"var(--text3)";
              const isOverdue=s.is_auto&&s.status==="pending"&&s.reply_deadline&&new Date(s.reply_deadline)<new Date();
              return (
                <tr key={s.id} style={isOverdue?{background:"rgba(255,154,92,.08)",outline:"1px solid rgba(255,154,92,.3)"}:{}}>
                  <td style={{fontWeight:600}}>
                    {s.name}
                    {/^POS request/.test(s.name||"")&&s.status==="draft"&&<span className="badge" style={{marginLeft:6,fontSize:10,background:"rgba(96,165,250,.15)",color:"var(--blue)"}}>🆕 from sales</span>}
                    {/^POS request/.test(s.name||"")&&s.status==="replied"&&<span className="badge" style={{marginLeft:6,fontSize:10,background:"rgba(52,211,153,.12)",color:"var(--green)"}}>✅ replied</span>}
                    {s.is_auto&&<span style={{marginLeft:6,fontSize:11,color:"var(--text3)",fontWeight:400}}>auto</span>}
                  </td>
                  <td>
                    {isOverdue
                      ? <span className="badge" style={{background:"rgba(255,154,92,.2)",color:"#ff7a2e",fontWeight:700}}>⚠️ Overdue</span>
                      : <span className="badge" style={{background:statusColor+"20",color:statusColor,textTransform:"capitalize"}}>{tSt(s.status)}</span>
                    }
                  </td>
                  <td style={{textAlign:"center"}}>{sItems.length}</td>
                  <td style={{textAlign:"center"}} title={sSuppNames.join(", ")}>{sSuppNames.length>0?sSuppNames.join(", "):sSuppIds.length}</td>
                  <td style={{textAlign:"center"}}>
                    <span style={{color:quotedCnt===sQuotes.length&&sQuotes.length>0?"var(--green)":"var(--text2)"}}>{quotedCnt}/{sQuotes.length}</span>
                  </td>
                  <td style={{color:"var(--text3)",fontSize:13}}>{s.created_at?.slice(0,10)}</td>
                  <td style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                    <button className="btn btn-info btn-xs" onClick={()=>openSession(s)}>{t.rfqView}</button>
                    {isOverdue&&onResendStale&&<button className="btn btn-xs" style={{background:"#ff7a2e",color:"#fff",border:"none"}} onClick={async()=>{await onResendStale();onRefresh();}}>Resend</button>}
                    {onDeleteSession&&(
                      <button className="btn btn-ghost btn-xs" style={{color:"var(--red)"}}
                        onClick={()=>{if(window.confirm(`Delete RFQ session "${s.name}" and its ${sItems.length} item${sItems.length!==1?"s":""}/${sQuotes.length} quote${sQuotes.length!==1?"s":""}? This can't be undone.`)) onDeleteSession(s.id);}}>
                        🗑️
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {rfqSessions.filter(s=>!/^POS request/.test(s.name||"")).length===0&&<tr><td colSpan={7} style={{textAlign:"center",padding:36,color:"var(--text3)"}}>{t.rfqNoSessions}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// PICKING PAGE — Order picking with barcode/QR scan + camera
// ═══════════════════════════════════════════════════════════════
export function PickingPage({orders=[], parts=[], onComplete, onDelete, onRefresh, t, lang}) {
  const [activeOrder, setActiveOrder] = useState(null);
  const [picked, setPicked] = useState({}); // {itemIndex: true}
  const [scanInput, setScanInput] = useState("");
  const [scanMode, setScanMode] = useState(false); // camera scanner
  const [cameraPhoto, setCameraPhoto] = useState(null); // photo evidence
  const [photoView, setPhotoView] = useState(null); // lightbox
  const [scanFeedback, setScanFeedback] = useState(null); // {type:"ok"|"err", msg}
  const [completing, setCompleting] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fileRef = useRef(null);

  const pendingOrders = (orders||[]).filter(o => o.status === "Processing");
  const activeItems = activeOrder?.items || [];
  const pickedCount = Object.keys(picked).length;
  const allPicked = activeItems.length > 0 && pickedCount === activeItems.length;

  // ── Camera scanner ──
  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1280 } }
      });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      setScanMode(true);
    } catch(e) {
      alert("Camera not available: " + e.message);
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    setScanMode(false);
  };

  const takePhoto = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement("canvas");
    canvas.width = videoRef.current.videoWidth;
    canvas.height = videoRef.current.videoHeight;
    canvas.getContext("2d").drawImage(videoRef.current, 0, 0);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.8);
    setCameraPhoto(dataUrl);
    stopCamera();
    showFeedback("ok", "📷 Photo captured");
  };

  // ── Barcode/QR match ──
  const tryMatch = (scan) => {
    if (!scan.trim() || !activeOrder) return;
    const s = scan.trim().toLowerCase();
    const idx = activeItems.findIndex((item, i) => {
      if (picked[i]) return false; // already picked
      const part = parts.find(p => String(p.id) === String(item.partId));
      return (
        (part?.sku || "").toLowerCase() === s ||
        (part?.oe_number || "").toLowerCase() === s ||
        (item.name || "").toLowerCase().includes(s) ||
        (part?.barcode || "").toLowerCase() === s
      );
    });
    if (idx >= 0) {
      setPicked(p => ({ ...p, [idx]: true }));
      showFeedback("ok", `✅ ${activeItems[idx].name} — confirmed!`);
    } else {
      showFeedback("err", `❌ No match for "${scan}"`);
    }
    setScanInput("");
  };

  const showFeedback = (type, msg) => {
    setScanFeedback({ type, msg });
    setTimeout(() => setScanFeedback(null), 2500);
  };

  const confirmPick = (idx) => {
    setPicked(p => ({ ...p, [idx]: true }));
    showFeedback("ok", `✅ ${activeItems[idx].name}`);
  };

  const complete = async () => {
    setCompleting(true);
    await onComplete(activeOrder.id);
    setActiveOrder(null);
    setPicked({});
    setCameraPhoto(null);
    setCompleting(false);
  };

  // Cleanup camera on unmount
  useEffect(() => () => stopCamera(), []);

  // ── Order list view ──
  if (!activeOrder) return (
    <div className="fu">
      {photoView&&<ImgLightbox url={photoView} onClose={()=>setPhotoView(null)}/>}
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:22}}>
        <div>
          <h1 style={{fontSize:20,fontWeight:700}}>🔍 {t.picking}</h1>
          <p style={{color:"var(--text3)",fontSize:13,marginTop:3}}>{pendingOrders.length} orders to pick</p>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={onRefresh} title="Refresh">🔄 Refresh</button>
      </div>
      {pendingOrders.length === 0 ? (
        <div className="card" style={{padding:48,textAlign:"center",color:"var(--text3)"}}>
          <div style={{fontSize:40,marginBottom:12}}>✅</div>
          <div style={{fontSize:16,fontWeight:600}}>All orders picked!</div>
          <div style={{fontSize:13,marginTop:6}}>No pending orders to pick.</div>
        </div>
      ) : (
        <div style={{display:"flex",flexDirection:"column",gap:10}}>
          {pendingOrders.map(o => (
            <div key={o.id} className="card card-hover"
              onClick={() => { setActiveOrder(o); setPicked({}); setCameraPhoto(null); }}
              style={{padding:16,cursor:"pointer",borderLeft:"3px solid var(--accent)"}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start"}}>
                <div>
                  <div style={{fontWeight:700,fontSize:15}}>{o.customer_name}</div>
                  <div style={{fontSize:12,color:"var(--text3)",marginTop:2}}>
                    <code style={{fontFamily:"DM Mono,monospace",fontSize:11}}>{o.id}</code>
                    <span style={{marginLeft:8}}>{o.date}</span>
                  </div>
                </div>
                <div style={{textAlign:"right"}}>
                  <StatusBadge status={o.status}/>
                  <div style={{fontWeight:700,color:"var(--accent)",fontFamily:"Rajdhani,sans-serif",fontSize:16,marginTop:4}}>{fmtAmt(o.total)}</div>
                </div>
              </div>
              <div style={{marginTop:10,display:"flex",gap:6,flexWrap:"wrap"}}>
                {(o.items||[]).map((item,i) => (
                  <span key={i} className="badge" style={{background:"var(--surface3)",color:"var(--text2)",fontSize:11}}>
                    {item.name} ×{item.qty}
                  </span>
                ))}
              </div>
              <div style={{display:"flex",gap:8,marginTop:12}}>
                <button className="btn btn-primary btn-sm" style={{flex:1}}
                  onClick={e=>{e.stopPropagation();setActiveOrder(o);setPicked({});setCameraPhoto(null);}}>
                  🔍 {t.startPicking}
                </button>
                {onDelete&&(
                  <button className="btn btn-ghost btn-sm" style={{flexShrink:0,color:"var(--red)",borderColor:"rgba(239,68,68,.35)"}}
                    title="Delete order"
                    onClick={e=>{
                      e.stopPropagation();
                      if(window.confirm(`Delete order ${o.id} for ${o.customer_name}? This can't be undone.`)) onDelete(o.id);
                    }}>
                    🗑
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  // ── Active picking view ──
  return (
    <div className="fu">
      {photoView&&<ImgLightbox url={photoView} onClose={()=>setPhotoView(null)}/>}
      {/* Header */}
      <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:16,flexWrap:"wrap"}}>
        <button className="btn btn-ghost btn-sm" onClick={()=>{stopCamera();setActiveOrder(null);}}>← Back</button>
        <div style={{flex:1}}>
          <div style={{fontWeight:700,fontSize:16}}>{activeOrder.customer_name}</div>
          <div style={{fontSize:12,color:"var(--text3)"}}>{activeOrder.id} · {activeOrder.date}</div>
        </div>
        <div style={{fontWeight:700,color:allPicked?"var(--green)":"var(--accent)",fontSize:15}}>
          {pickedCount}/{activeItems.length} picked
        </div>
        <button className="btn btn-ghost btn-sm" onClick={onRefresh} title="Refresh">🔄</button>
      </div>

      {/* Progress bar */}
      <div style={{background:"var(--surface2)",borderRadius:99,height:8,marginBottom:16,overflow:"hidden"}}>
        <div style={{background:allPicked?"var(--green)":"var(--accent)",height:"100%",borderRadius:99,
          width:`${activeItems.length?pickedCount/activeItems.length*100:0}%`,transition:"width .3s"}}/>
      </div>

      {/* Scan feedback */}
      {scanFeedback&&(
        <div style={{padding:"10px 16px",borderRadius:10,marginBottom:12,fontWeight:600,fontSize:14,
          background:scanFeedback.type==="ok"?"rgba(52,211,153,.15)":"rgba(248,113,113,.15)",
          color:scanFeedback.type==="ok"?"var(--green)":"var(--red)",
          border:`1px solid ${scanFeedback.type==="ok"?"rgba(52,211,153,.3)":"rgba(248,113,113,.3)"}`}}>
          {scanFeedback.msg}
        </div>
      )}

      {/* Scan input */}
      {!scanMode&&(
        <div style={{display:"flex",gap:8,marginBottom:14}}>
          <div style={{position:"relative",flex:1}}>
            <span style={{position:"absolute",left:11,top:"50%",transform:"translateY(-50%)",color:"var(--text3)"}}>🔍</span>
            <input className="inp" style={{paddingLeft:34}}
              value={scanInput} onChange={e=>setScanInput(e.target.value)}
              onKeyDown={e=>{if(e.key==="Enter"){tryMatch(scanInput);}}}
              placeholder="Scan barcode / type SKU + Enter..."
              autoFocus/>
          </div>
          <button className="btn btn-primary" onClick={()=>tryMatch(scanInput)}>
            ✓
          </button>
          <button className="btn btn-ghost" onClick={startCamera} title="Open camera">
            📷
          </button>
          <button className="btn btn-ghost" onClick={()=>fileRef.current?.click()} title="Take photo">
            🖼
          </button>
          <input ref={fileRef} type="file" accept="image/*" capture="environment"
            style={{display:"none"}}
            onChange={e=>{
              const file=e.target.files[0];
              if(!file)return;
              const reader=new FileReader();
              reader.onload=ev=>{ setCameraPhoto(ev.target.result); showFeedback("ok","📷 Photo saved"); };
              reader.readAsDataURL(file);
            }}/>
        </div>
      )}

      {/* Camera view */}
      {scanMode&&(
        <div style={{marginBottom:14,borderRadius:12,overflow:"hidden",position:"relative",background:"#000"}}>
          <video ref={videoRef} autoPlay playsInline
            style={{width:"100%",maxHeight:280,objectFit:"cover",display:"block"}}/>
          <div style={{position:"absolute",bottom:0,left:0,right:0,display:"flex",gap:8,padding:12,background:"rgba(0,0,0,.5)"}}>
            <button className="btn btn-primary" style={{flex:1}} onClick={takePhoto}>📷 Capture</button>
            <button className="btn btn-ghost" style={{flex:1,color:"#fff",borderColor:"rgba(255,255,255,.3)"}} onClick={stopCamera}>✕ Cancel</button>
          </div>
          <div style={{position:"absolute",top:"50%",left:"50%",transform:"translate(-50%,-50%)",
            width:220,height:140,border:"2px solid rgba(255,154,92,.8)",borderRadius:8,pointerEvents:"none"}}/>
        </div>
      )}

      {/* Photo evidence */}
      {cameraPhoto&&(
        <div style={{marginBottom:12,display:"flex",alignItems:"center",gap:10,padding:10,
          background:"rgba(52,211,153,.08)",borderRadius:10,border:"1px solid rgba(52,211,153,.2)"}}>
          <img src={cameraPhoto} alt="evidence"
            style={{width:60,height:60,objectFit:"cover",borderRadius:8,cursor:"zoom-in"}}
            onClick={()=>setPhotoView(cameraPhoto)}/>
          <div style={{flex:1}}>
            <div style={{fontSize:13,fontWeight:600,color:"var(--green)"}}>📷 Photo evidence saved</div>
            <div style={{fontSize:11,color:"var(--text3)"}}>Tap photo to enlarge</div>
          </div>
          <button className="btn btn-ghost btn-xs" style={{color:"var(--red)"}}
            onClick={()=>setCameraPhoto(null)}>✕</button>
        </div>
      )}

      {/* Items list */}
      <div style={{display:"flex",flexDirection:"column",gap:8}}>
        {activeItems.map((item, idx) => {
          const part = parts.find(p => String(p.id) === String(item.partId));
          const isPicked = !!picked[idx];
          const imgUrl = part?.image_url ? toImgUrl(part.image_url) : null;
          return (
            <div key={idx} className="card"
              style={{padding:14,borderLeft:`3px solid ${isPicked?"var(--green)":"var(--border)"}`,
                background:isPicked?"rgba(52,211,153,.04)":undefined,
                opacity:isPicked?0.7:1,transition:"all .2s"}}>
              <div style={{display:"flex",gap:10,alignItems:"flex-start"}}>
                {/* Photo — tappable to enlarge */}
                <div style={{flexShrink:0,cursor:imgUrl?"zoom-in":"default"}}
                  onClick={()=>imgUrl&&setPhotoView(toFullUrl(part.image_url))}>
                  {imgUrl
                    ? <img src={imgUrl} alt={item.name}
                        style={{width:64,height:64,objectFit:"contain",borderRadius:10,
                          background:"var(--surface2)",border:`2px solid ${isPicked?"var(--green)":"var(--border)"}`}}/>
                    : <div style={{width:64,height:64,borderRadius:10,background:"var(--surface2)",
                        border:`2px solid ${isPicked?"var(--border)":"var(--border)"}`,
                        display:"flex",alignItems:"center",justifyContent:"center",fontSize:26}}>🔩</div>
                  }
                  {/* Picked checkmark overlay */}
                  {isPicked&&(
                    <div style={{marginTop:4,textAlign:"center",fontSize:18,color:"var(--green)",fontWeight:700}}>✓</div>
                  )}
                </div>
                {/* Part info */}
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontWeight:600,fontSize:14,marginBottom:4,lineHeight:1.3}}>
                    {item.name}
                  </div>
                  {part?.chinese_desc&&<div style={{fontSize:12,color:"var(--text3)",marginBottom:4}}>{part.chinese_desc}</div>}
                  <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:6}}>
                    {part?.sku&&<code style={{fontFamily:"DM Mono,monospace",fontSize:11,color:"var(--text3)"}}>{part.sku}</code>}
                    {part?.bin_location&&<span style={{fontFamily:"DM Mono,monospace",fontSize:11,color:"var(--blue)",background:"rgba(96,165,250,.1)",padding:"2px 8px",borderRadius:5,fontWeight:600}}>📦 {part.bin_location}</span>}
                    {part?.oe_number&&<span style={{fontSize:11,color:"var(--text3)"}}>OE: {part.oe_number}</span>}
                  </div>
                  <div style={{display:"flex",alignItems:"center",gap:10}}>
                    {/* Qty badge */}
                    <span style={{fontWeight:800,fontSize:22,fontFamily:"Rajdhani,sans-serif",
                      color:"var(--accent)"}}>×{item.qty}</span>
                    {/* Pick button */}
                    {!isPicked
                      ? <button className="btn btn-primary" style={{flex:1,padding:"8px 0",fontWeight:700,fontSize:14}}
                          onClick={()=>confirmPick(idx)}>✓ Pick</button>
                      : <span className="badge" style={{background:"rgba(52,211,153,.15)",color:"var(--green)",fontSize:13,padding:"6px 14px",fontWeight:700}}>✅ Picked</span>
                    }
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Complete button */}
      <div style={{marginTop:20,position:"sticky",bottom:80}}>
        {allPicked ? (
          <button className="btn btn-primary" style={{width:"100%",padding:16,fontSize:16,fontWeight:700}}
            onClick={complete} disabled={completing}>
            {completing?"⏳ Processing...":"🚚 Confirm & Mark Ready to Ship"}
          </button>
        ) : (
          <div style={{textAlign:"center",padding:"12px 0",fontSize:13,color:"var(--text3)"}}>
            {activeItems.length - pickedCount} item{activeItems.length-pickedCount!==1?"s":""} remaining to pick
          </div>
        )}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// In-app photo clipboard — persists across modal opens within the session
let _appPhotoClip = null; // { url, fromSku }

// PART PHOTO UPLOADER
// Uses Google Apps Script Web App to upload to Google Drive
// ═══════════════════════════════════════════════════════════════
export function PartPhotoUploader({imageUrl, onChange, sku, t, bucket=""}) {
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState("");
  const [dragOver, setDragOver]   = useState(false);
  const [error, setError]         = useState(null);
  const [zoomed, setZoomed]       = useState(false);
  const [showFlipPopup, setShowFlipPopup] = useState(false);
  const [copied, setCopied]       = useState(false);
  const [hasClip, setHasClip]     = useState(!!_appPhotoClip);
  const [showTouchUp, setShowTouchUp] = useState(false);
  const [showToolsMenu, setShowToolsMenu] = useState(false);
  const [pasteCompare, setPasteCompare] = useState(null); // {blob, previewUrl} — shown instead of an instant overwrite when a photo already exists
  const [brushSize, setBrushSize] = useState(28);
  const fileRef = useRef(null);
  const camRef = useRef(null);   // camera-only input; fileRef must NOT use capture or phones skip the file/gallery picker
  const touchUpCanvasRef = useRef(null);
  const touchUpHistoryRef = useRef([]); // stack of ImageData snapshots for undo
  const touchUpOrigRef = useRef(null);  // original loaded <img>, for Reset
  const touchUpDrawingRef = useRef(false);

  // ⚙️ Paste your Apps Script Web App URL here after deploying
  // Settings → System → paste your Apps Script URL
  // Read directly from _settings cache to avoid timing issues
  const SCRIPT_URL = (typeof window._VEHICLE_SCRIPT_URL==="string"&&window._VEHICLE_SCRIPT_URL)
    || (typeof window._APPS_SCRIPT_URL==="string"&&window._APPS_SCRIPT_URL)
    || "";

  // Background removal is opt-in: uploads, flips and edits keep the photo as taken.
  // Only the Tools menu "Remove background" button passes skipBgRemoval=false.
  const _processImage = async (file, skipBgRemoval=true) => {
    // Step 1: AI background removal
    let processedBlob = file;
    if (!skipBgRemoval) {
      try {
        // No publicPath override — the library's built-in default points to its own
        // model CDN (staticimgly.com) and auto-matches the installed package version.
        // A previous hardcoded jsdelivr npm-mirror path 404'd because that mirror
        // only hosts the JS source, not the AI model binaries.
        processedBlob = await removeBackground(file, {
          model: "large", // full-precision isnet — the "medium" default (isnet_fp16) misses busy/watermarked backgrounds like supplier stock photos
          progress: (_key, current, total) => {
            if (total > 0) setUploadStatus(`Removing background… ${Math.round(current/total*100)}%`);
          },
        });
      } catch (e) {
        console.error("Background removal failed — saved photo without removing background:", e);
        setError(`⚠ Background removal failed (${e?.message||"AI model couldn't load"}) — saved photo without removing the background`);
        processedBlob = file;
      }
    }
    // Step 2: Draw on white canvas, resize to 1200px → Blob
    setUploadStatus("Processing…");
    const MAX = 1200;
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(processedBlob);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        const canvas = document.createElement("canvas");
        let w = img.width, h = img.height;
        if (w > MAX || h > MAX) { const r = Math.min(MAX/w, MAX/h); w=Math.round(w*r); h=Math.round(h*r); }
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
        canvas.toBlob(b => b ? resolve(b) : reject(new Error("toBlob failed")), "image/jpeg", 0.92);
      };
      img.onerror = reject;
      img.src = url;
    });
  };

  const uploadToGDrive = async (file, {skipBgRemoval=true}={}) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) { setError("Please select an image file"); return; }

    setUploading(true); setError(null);
    setUploadStatus(skipBgRemoval ? "Processing…" : "Removing background…");
    try {
      const blob = await _processImage(file, skipBgRemoval);
      setUploadStatus("Uploading…");

      if (bucket) {
        // ── Supabase Storage ──
        const _ts = Date.now();
        const _sku = String(sku||"part").replace(/[^a-zA-Z0-9_-]/g,"_");
        const path = `parts/${_sku}/${_ts}.jpg`;
        const url = await uploadToStorage(bucket, path, blob);
        onChange(url); setError(null);
      } else {
        // ── Google Drive (Apps Script) ──
        if (!SCRIPT_URL) { setError("⚙️ Apps Script URL not configured. Go to Settings → System to set it up."); return; }
        const base64 = await new Promise((res, rej) => { const fr=new FileReader(); fr.onload=e=>res(e.target.result); fr.onerror=rej; fr.readAsDataURL(blob); });
        const resp = await fetch(SCRIPT_URL, { method:"POST", body:JSON.stringify({image:base64, filename:`${sku||"part_"+Date.now()}.jpg`, mimeType:"image/jpeg"}) });
        const result = await resp.json();
        if (result.success) { onChange(result.url); setError(null); }
        else { setError("Upload failed: " + result.error); }
      }
    } catch (e) { setError("Upload error: " + e.message); }
    setUploadStatus(""); setUploading(false);
  };

  const flipPhoto = () => {
    if (!imageUrl) return;
    setError(null);
    setShowFlipPopup(true);
  };

  const _getFlippedBlob = async () => {
    const srcUrl = toFullUrl(imageUrl) || imageUrl;
    const r = await fetch(srcUrl, {credentials:"omit"});
    if (!r.ok) throw new Error("fetch failed");
    const blob = await r.blob();
    if (!blob.type.startsWith("image/")) throw new Error("not an image");
    return new Promise((res, rej) => {
      const objUrl = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(objUrl);
        const cv = document.createElement("canvas");
        const w = img.naturalWidth, h = img.naturalHeight;
        cv.width = w; cv.height = h;
        const ctx = cv.getContext("2d");
        ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, w, h);
        ctx.translate(w, 0); ctx.scale(-1, 1);
        ctx.drawImage(img, 0, 0);
        cv.toBlob(b => b ? res(b) : rej(new Error("toBlob failed")), "image/jpeg", 0.92);
      };
      img.onerror = () => { URL.revokeObjectURL(objUrl); rej(new Error("img load failed")); };
      img.src = objUrl;
    });
  };

  const saveFlipped = async () => {
    if (!imageUrl || (!SCRIPT_URL && !bucket)) return;
    setShowFlipPopup(false);
    setUploading(true); setUploadStatus("Saving flipped photo…"); setError(null);
    try {
      const flippedBlob = await _getFlippedBlob();
      if (bucket) {
        const _sku = String(sku||"part").replace(/[^a-zA-Z0-9_-]/g,"_");
        const path = `parts/${_sku}/${Date.now()}_flipped.jpg`;
        const url = await uploadToStorage(bucket, path, flippedBlob);
        onChange(url);
      } else {
        await uploadToGDrive(new File([flippedBlob], `${sku||"part"}_flipped.jpg`, {type:"image/jpeg"}));
      }
    } catch(e) { setError("Could not flip — try re-uploading the original photo first"); }
    setUploading(false); setUploadStatus("");
  };

  const copyFlippedToClipboard = async () => {
    setShowFlipPopup(false);
    if (!SCRIPT_URL && !bucket) {
      _appPhotoClip = {url: imageUrl, fromSku: sku};
      setHasClip(true); setCopied(true); setTimeout(() => setCopied(false), 2500);
      return;
    }
    setUploading(true); setUploadStatus("Preparing flipped copy…"); setError(null);
    try {
      const flippedBlob = await _getFlippedBlob();
      if (bucket) {
        const _sku = String(sku||"part").replace(/[^a-zA-Z0-9_-]/g,"_");
        const path = `parts/${_sku}/${Date.now()}_flip_copy.jpg`;
        const url = await uploadToStorage(bucket, path, flippedBlob);
        _appPhotoClip = {url, fromSku: sku};
      } else {
        const base64 = await new Promise((res, rej) => { const fr=new FileReader(); fr.onload=e=>res(e.target.result); fr.onerror=rej; fr.readAsDataURL(flippedBlob); });
        const resp = await fetch(SCRIPT_URL, { method:"POST", body:JSON.stringify({image:base64, filename:`${sku||"part"}_flip_copy.jpg`, mimeType:"image/jpeg"}) });
        const result = await resp.json();
        _appPhotoClip = {url: (result.success && result.url) ? result.url : imageUrl, fromSku: sku};
      }
    } catch { _appPhotoClip = {url: imageUrl, fromSku: sku}; }
    setHasClip(true); setCopied(true); setTimeout(() => setCopied(false), 2500);
    setUploading(false); setUploadStatus("");
  };

  // Shared helpers for the Remove BG / Watermark / Add Text tools below —
  // all three fetch the current photo, run it through a canvas, then re-upload.
  // `full` bypasses toImgUrl()'s 400px thumbnail render — needed by the Renn
  // template diff, which has to match the photo's real native pixel dimensions.
  const _fetchCurrentAsImage = async ({full=false}={}) => {
    const srcUrl = full ? imageUrl : (toImgUrl(imageUrl) || imageUrl);
    const r = await fetch(srcUrl, {credentials:"omit"});
    if (!r.ok) throw new Error("fetch failed");
    const blob = await r.blob();
    if (!blob.type.startsWith("image/")) throw new Error("not an image");
    return new Promise((res, rej) => {
      const objUrl = URL.createObjectURL(blob);
      const img = new Image();
      img.onload  = () => { URL.revokeObjectURL(objUrl); res(img); };
      img.onerror = () => { URL.revokeObjectURL(objUrl); rej(new Error("img load failed")); };
      img.src = objUrl;
    });
  };

  const _canvasBlob = (img, drawExtra) => new Promise((res, rej) => {
    const cv = document.createElement("canvas");
    cv.width = img.naturalWidth; cv.height = img.naturalHeight;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(img, 0, 0);
    if (drawExtra) drawExtra(ctx, cv.width, cv.height);
    cv.toBlob(b => b ? res(b) : rej(new Error("toBlob failed")), "image/jpeg", 0.92);
  });

  const _saveDerivedBlob = async (blob, suffix) => {
    if (bucket) {
      const _sku = String(sku||"part").replace(/[^a-zA-Z0-9_-]/g,"_");
      const path = `parts/${_sku}/${Date.now()}_${suffix}.jpg`;
      const url = await uploadToStorage(bucket, path, blob);
      onChange(url);
    } else {
      await uploadToGDrive(new File([blob], `${sku||"part"}_${suffix}.jpg`, {type:"image/jpeg"}));
    }
  };

  const removeBgFromCurrent = async () => {
    if (!imageUrl) return;
    setUploading(true); setError(null); setUploadStatus("Removing background…");
    try {
      const srcUrl = toImgUrl(imageUrl) || imageUrl;
      const r = await fetch(srcUrl, {credentials:"omit"});
      if (!r.ok) throw new Error("fetch failed");
      const blob = await r.blob();
      const processed = await _processImage(blob, false); // explicit: this is the manual "Remove background" action
      await _saveDerivedBlob(processed, "nobg");
    } catch (e) { setError("Could not remove background — " + (e.message||e)); }
    setUploading(false); setUploadStatus("");
  };

  // Strip the Rennen Autoteile supplier watermark (flat gray/teal ring + laurel
  // logo background, plus the per-listing caption text underneath the product).
  //
  // A color threshold alone is NOT safe here — the ring/logo's own gray/teal
  // tones overlap the tones of ordinary gray, chrome, or brushed-metal parts, so
  // a broad "grayish/teal" rule strips real product along with the watermark
  // (verified: it wiped a bumper's paintwork down to bare outline). Instead this
  // diffs the photo against a precomputed per-cluster median template — the exact
  // fixed watermark pixels for this canvas size + background shade, built offline
  // from ~200 sample photos (python/rennenauto_clean.py) — so only pixels that
  // match the KNOWN watermark art at that exact position get flagged, regardless
  // of what color the product happens to be. A border-connected flood fill on top
  // makes sure only background actually reachable from the canvas edge gets
  // flattened, so a glossy reflection that coincidentally matches the template
  // mid-photo is never mistaken for background.
  //
  // Only covers the handful of (size, corner-color) clusters that were built
  // offline — see public/renn-templates/. A photo outside those exact dimensions
  // (already resized/cropped by some other step) has no template to diff against,
  // so this bails out with an error rather than guessing — use Touch Up instead.
  const _RENN_TEMPLATES = [
    { w: 2274, h: 2475, r: 168, g: 168, b: 168, file: "tmpl_2274x2475_168-168-168.png" },
    { w: 1080, h: 1080, r: 168, g: 168, b: 168, file: "tmpl_1080x1080_168-168-168.png" },
    { w: 1080, h: 1080, r: 252, g: 252, b: 252, file: "tmpl_1080x1080_252-252-252.png" },
    { w: 500,  h: 500,  r: 168, g: 168, b: 168, file: "tmpl_500x500_168-168-168.png" },
  ];
  const _RENN_DIFF_THRESHOLD = 45;

  const _loadImageEl = (src) => new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error("template load failed"));
    im.src = src;
  });

  const _cleanRennWatermark = async (img) => {
    const w = img.naturalWidth, h = img.naturalHeight;
    const cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    const ctx = cv.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const srcData = ctx.getImageData(0, 0, w, h);
    const sd = srcData.data;
    const cornerIdx = (5 * w + 5) * 4;
    const cr = sd[cornerIdx], cg = sd[cornerIdx+1], cb = sd[cornerIdx+2];

    // Nearest-color match among same-size templates, not an exact quantized
    // equality check — the offline builder quantizes with Python's round-half-
    // to-even, which disagrees with JS's Math.round on exact .5 values (a pure
    // white corner, 255/6=42.5, quantizes to 252 in Python but 258 in JS), so
    // requiring bit-exact equality silently missed real matches.
    const sameSize = _RENN_TEMPLATES.filter(t => t.w === w && t.h === h);
    if (!sameSize.length) throw new Error(`No watermark template for a ${w}×${h} photo — use Touch Up instead`);
    let tmpl = null, bestDist = Infinity;
    for (const t of sameSize) {
      const dist = Math.abs(cr-t.r) + Math.abs(cg-t.g) + Math.abs(cb-t.b);
      if (dist < bestDist) { bestDist = dist; tmpl = t; }
    }
    if (bestDist > 20) throw new Error(`No watermark template matches this ${w}×${h} photo's background shade — use Touch Up instead`);

    const tplImg = await _loadImageEl(`${import.meta.env.BASE_URL}renn-templates/${tmpl.file}`);
    const tcv = document.createElement("canvas");
    tcv.width = w; tcv.height = h;
    const tctx = tcv.getContext("2d");
    tctx.drawImage(tplImg, 0, 0);
    const td = tctx.getImageData(0, 0, w, h).data;

    const n = w * h;
    const candidate = new Uint8Array(n);
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const diff = Math.abs(sd[p]-td[p]) + Math.abs(sd[p+1]-td[p+1]) + Math.abs(sd[p+2]-td[p+2]);
      if (diff <= _RENN_DIFF_THRESHOLD) candidate[i] = 1;
    }

    // Border-connected flood fill (iterative, typed-array stack) — only candidate
    // pixels reachable from the canvas edge are real background.
    const trueBg = new Uint8Array(n);
    const stack = new Int32Array(n);
    let sp = 0;
    const seed = (x, y) => {
      const i = y * w + x;
      if (candidate[i] && !trueBg[i]) { trueBg[i] = 1; stack[sp++] = i; }
    };
    for (let x = 0; x < w; x++) { seed(x, 0); seed(x, h-1); }
    for (let y = 0; y < h; y++) { seed(0, y); seed(w-1, y); }
    while (sp > 0) {
      const i = stack[--sp];
      const x = i % w, y = (i / w) | 0;
      if (x > 0)   { const ni = i-1; if (candidate[ni] && !trueBg[ni]) { trueBg[ni] = 1; stack[sp++] = ni; } }
      if (x < w-1) { const ni = i+1; if (candidate[ni] && !trueBg[ni]) { trueBg[ni] = 1; stack[sp++] = ni; } }
      if (y > 0)   { const ni = i-w; if (candidate[ni] && !trueBg[ni]) { trueBg[ni] = 1; stack[sp++] = ni; } }
      if (y < h-1) { const ni = i+w; if (candidate[ni] && !trueBg[ni]) { trueBg[ni] = 1; stack[sp++] = ni; } }
    }

    for (let i = 0, p = 0; i < n; i++, p += 4) {
      if (trueBg[i]) { sd[p] = 255; sd[p+1] = 255; sd[p+2] = 255; }
    }
    ctx.putImageData(srcData, 0, 0);

    // Caption crop — positional, not color-based, so it's safe regardless of the
    // product's color: the tallest vertical band of remaining non-white content
    // is always the part itself, since a per-listing caption is a much shorter
    // text band underneath it.
    const d2 = ctx.getImageData(0, 0, w, h).data;
    const rowHasContent = new Uint8Array(h);
    for (let y = 0; y < h; y++) {
      let count = 0;
      for (let x = 0; x < w; x++) {
        const p = (y * w + x) * 4;
        if ((255 - d2[p]) + (255 - d2[p+1]) + (255 - d2[p+2]) > 30) { count++; if (count > 3) break; }
      }
      rowHasContent[y] = count > 3 ? 1 : 0;
    }
    let bestStart = 0, bestLen = 0, curStart = -1;
    for (let y = 0; y <= h; y++) {
      const v = y < h ? rowHasContent[y] : 0;
      if (v && curStart < 0) curStart = y;
      if (!v && curStart >= 0) {
        const len = y - curStart;
        if (len > bestLen) { bestLen = len; bestStart = curStart; }
        curStart = -1;
      }
    }
    if (bestLen > 0) {
      ctx.fillStyle = "#ffffff";
      if (bestStart > 0) ctx.fillRect(0, 0, w, bestStart);
      const bottomStart = bestStart + bestLen;
      if (bottomStart < h) ctx.fillRect(0, bottomStart, w, h - bottomStart);
    }

    return new Promise((resolve, reject) => {
      cv.toBlob(b => b ? resolve(b) : reject(new Error("toBlob failed")), "image/jpeg", 0.92);
    });
  };

  const removeRennLogo = async () => {
    if (!imageUrl) return;
    setUploading(true); setError(null); setUploadStatus("Removing Renn watermark…");
    try {
      const img = await _fetchCurrentAsImage({full:true});
      const cleaned = await _cleanRennWatermark(img);
      await _saveDerivedBlob(cleaned, "clean");
    } catch (e) { setError("Could not remove watermark — " + (e.message||e)); }
    setUploading(false); setUploadStatus("");
  };

  const addWatermark = async () => {
    if (!imageUrl) return;
    setUploading(true); setError(null); setUploadStatus("Adding watermark…");
    try {
      const img = await _fetchCurrentAsImage();
      const text = getSettings().shop_name || "VelGenius";
      const stamped = await _canvasBlob(img, (ctx, w, h) => {
        const fontSize = Math.max(14, Math.round(w*0.045));
        ctx.font = `700 ${fontSize}px DM Sans, sans-serif`;
        ctx.textBaseline = "bottom";
        const pad = Math.round(w*0.02);
        const tw = ctx.measureText(text).width;
        ctx.fillStyle = "rgba(0,0,0,.35)";
        ctx.fillRect(w-tw-pad*2, h-fontSize-pad*1.6, tw+pad*2, fontSize+pad*1.2);
        ctx.fillStyle = "rgba(255,255,255,.92)";
        ctx.fillText(text, w-tw-pad, h-pad*0.7);
      });
      await _saveDerivedBlob(stamped, "wm");
    } catch (e) { setError("Could not add watermark — " + (e.message||e)); }
    setUploading(false); setUploadStatus("");
  };

  const addCaption = async () => {
    if (!imageUrl) return;
    const text = window.prompt("Caption text to stamp on this photo:", "");
    if (!text || !text.trim()) return;
    setUploading(true); setError(null); setUploadStatus("Adding text…");
    try {
      const img = await _fetchCurrentAsImage();
      const stamped = await _canvasBlob(img, (ctx, w, h) => {
        const label = text.trim();
        const fontSize = Math.max(16, Math.round(w*0.05));
        ctx.font = `700 ${fontSize}px DM Sans, sans-serif`;
        ctx.textAlign = "center"; ctx.textBaseline = "bottom";
        const pad = Math.round(w*0.02);
        const tw = ctx.measureText(label).width;
        ctx.fillStyle = "rgba(0,0,0,.4)";
        ctx.fillRect(w/2-tw/2-pad, h-fontSize-pad*1.8, tw+pad*2, fontSize+pad*1.4);
        ctx.fillStyle = "#ffffff";
        ctx.fillText(label, w/2, h-pad*0.8);
      });
      await _saveDerivedBlob(stamped, "txt");
    } catch (e) { setError("Could not add text — " + (e.message||e)); }
    setUploading(false); setUploadStatus("");
  };

  // Manual touch-up — brush away leftover watermark/background pixels the AI missed
  // (needed because a semi-transparent watermark overlapping the product reads as
  // foreground to the background-removal model, so it survives auto-processing).
  const openTouchUp = async () => {
    if (!imageUrl) return;
    setError(null);
    try {
      const img = await _fetchCurrentAsImage();
      // Rasterize into a data URL right away — the source <img> is backed by a
      // blob URL we revoke on load, so holding onto it across a render/tick gap
      // (canvas isn't mounted until showTouchUp flips) risks drawImage silently
      // failing on a since-invalidated image. A data URL has no such lifetime.
      const off = document.createElement("canvas");
      off.width = img.naturalWidth; off.height = img.naturalHeight;
      const octx = off.getContext("2d");
      octx.fillStyle = "#ffffff"; octx.fillRect(0, 0, off.width, off.height);
      octx.drawImage(img, 0, 0);
      touchUpOrigRef.current = { dataUrl: off.toDataURL("image/png"), w: off.width, h: off.height };
      touchUpHistoryRef.current = [];
      setShowTouchUp(true);
    } catch (e) { setError("Could not open touch-up — " + (e.message||e)); }
  };

  // Draw the captured photo onto the on-screen canvas once it's mounted
  useEffect(() => {
    if (!showTouchUp) return;
    const data = touchUpOrigRef.current;
    const cv = touchUpCanvasRef.current;
    if (!data || !cv) return;
    cv.width = data.w; cv.height = data.h;
    const ctx = cv.getContext("2d");
    const im = new Image();
    im.onload = () => ctx.drawImage(im, 0, 0);
    im.src = data.dataUrl;
  }, [showTouchUp]);

  const _touchUpPos = (e) => {
    const cv = touchUpCanvasRef.current;
    const r = cv.getBoundingClientRect();
    const sx = cv.width / r.width, sy = cv.height / r.height;
    return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
  };

  const touchUpPointerDown = (e) => {
    const cv = touchUpCanvasRef.current;
    if (!cv) return;
    e.preventDefault();
    // setPointerCapture/getImageData can throw in some embedded webviews — neither
    // is essential to painting, so a failure there must not block the brush itself.
    try { cv.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    const ctx = cv.getContext("2d");
    try {
      touchUpHistoryRef.current.push(ctx.getImageData(0, 0, cv.width, cv.height));
      if (touchUpHistoryRef.current.length > 15) touchUpHistoryRef.current.shift();
    } catch (err) { console.error("Touch-up: could not snapshot for undo:", err); }
    touchUpDrawingRef.current = true;
    const { x, y } = _touchUpPos(e);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.arc(x, y, brushSize/2, 0, Math.PI*2); ctx.fill();
    ctx.lineWidth = brushSize; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#ffffff";
    ctx.beginPath(); ctx.moveTo(x, y);
  };

  const touchUpPointerMove = (e) => {
    if (!touchUpDrawingRef.current) return;
    e.preventDefault();
    const cv = touchUpCanvasRef.current;
    const ctx = cv.getContext("2d");
    const { x, y } = _touchUpPos(e);
    ctx.lineTo(x, y); ctx.stroke();
  };

  const touchUpPointerUp = () => { touchUpDrawingRef.current = false; };

  const touchUpUndo = () => {
    const cv = touchUpCanvasRef.current;
    const last = touchUpHistoryRef.current.pop();
    if (!cv || !last) return;
    cv.width = last.width; cv.height = last.height;
    cv.getContext("2d").putImageData(last, 0, 0);
  };

  const touchUpRotate = () => {
    const cv = touchUpCanvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    try {
      touchUpHistoryRef.current.push(ctx.getImageData(0, 0, cv.width, cv.height));
      if (touchUpHistoryRef.current.length > 15) touchUpHistoryRef.current.shift();
    } catch (err) { console.error("Touch-up: could not snapshot for undo:", err); }
    const off = document.createElement("canvas");
    off.width = cv.height; off.height = cv.width;
    const octx = off.getContext("2d");
    octx.translate(off.width/2, off.height/2);
    octx.rotate(Math.PI/2);
    octx.drawImage(cv, -cv.width/2, -cv.height/2);
    cv.width = off.width; cv.height = off.height;
    ctx.drawImage(off, 0, 0);
  };

  const touchUpReset = () => {
    const cv = touchUpCanvasRef.current;
    const data = touchUpOrigRef.current;
    if (!cv || !data) return;
    const ctx = cv.getContext("2d");
    const im = new Image();
    im.onload = () => ctx.drawImage(im, 0, 0);
    im.src = data.dataUrl;
    touchUpHistoryRef.current = [];
  };

  const touchUpSave = async () => {
    const cv = touchUpCanvasRef.current;
    if (!cv) return;
    setShowTouchUp(false);
    setUploading(true); setError(null); setUploadStatus("Saving touch-up…");
    try {
      const blob = await new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error("toBlob failed")), "image/jpeg", 0.92));
      await _saveDerivedBlob(blob, "touchup");
    } catch (e) { setError("Could not save touch-up — " + (e.message||e)); }
    setUploading(false); setUploadStatus("");
  };

  const preview = imageUrl ? toImgUrl(imageUrl) : null;

  return (
    <div>
      <input ref={fileRef} type="file" accept="image/*" style={{display:"none"}}
        onChange={e => { uploadToGDrive(e.target.files[0]); e.target.value = ""; }}/>
      <input ref={camRef} type="file" accept="image/*" capture="environment" style={{display:"none"}}
        onChange={e => { uploadToGDrive(e.target.files[0]); e.target.value = ""; }}/>

      {/* Photo zone */}
      <div
        onClick={() => !uploading && !preview && fileRef.current?.click()}
        onDragOver={e => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={e => { e.preventDefault(); setDragOver(false); uploadToGDrive(e.dataTransfer.files[0]); }}
        style={{
          borderRadius: 10,
          height: 150,
          display: "flex", alignItems: "center", justifyContent: "center",
          cursor: uploading ? "wait" : preview ? "default" : "pointer",
          background: dragOver ? "rgba(255,154,92,.07)" : "var(--surface2)",
          border: `2px dashed ${dragOver ? "var(--accent)" : preview ? "transparent" : "var(--border)"}`,
          position: "relative", overflow: "hidden", marginBottom: 8,
          transition: "border-color .15s, background .15s",
        }}>
        {uploading ? (
          <div style={{textAlign:"center",color:"var(--accent)",padding:"0 12px"}}>
            <div style={{width:26,height:26,border:"3px solid rgba(255,154,92,.2)",borderTop:"3px solid var(--accent)",borderRadius:"50%",animation:"spin .8s linear infinite",margin:"0 auto 8px"}}/>
            <div style={{fontSize:12,fontWeight:600}}>{uploadStatus||t.phuUploading}</div>
            {uploadStatus.startsWith("Removing")&&<div style={{fontSize:10,color:"var(--text3)",marginTop:3}}>First use downloads AI model (~50MB)</div>}
          </div>
        ) : preview ? (
          <>
            <img src={preview} alt="part"
              style={{maxWidth:"100%",maxHeight:"100%",objectFit:"contain",cursor:"zoom-in",display:"block"}}
              onClick={e=>{e.stopPropagation();setZoomed(true);}}
              onError={e=>e.target.style.display="none"}/>
            <button
              title="Flip photo horizontally"
              onClick={e=>{e.stopPropagation();flipPhoto();}}
              style={{position:"absolute",top:6,right:6,background:"rgba(0,0,0,.58)",border:"none",
                borderRadius:6,padding:"3px 8px",fontSize:12,color:"#fff",cursor:"pointer"}}>
              ↔ Flip
            </button>
            <button
              onClick={e=>{e.stopPropagation();fileRef.current?.click();}}
              style={{position:"absolute",bottom:6,right:6,background:"rgba(0,0,0,.48)",border:"none",
                borderRadius:6,padding:"3px 8px",fontSize:11,color:"#fff",cursor:"pointer"}}>
              🔄 Replace
            </button>
            <div style={{position:"absolute",bottom:6,left:6,background:"rgba(0,0,0,.38)",
              borderRadius:5,padding:"2px 6px",fontSize:10,color:"rgba(255,255,255,.8)",pointerEvents:"none"}}>
              🔍 click to zoom
            </div>
          </>
        ) : (
          <div style={{textAlign:"center",color:"var(--text3)",pointerEvents:"none"}}>
            <div style={{fontSize:30,marginBottom:6}}>📷</div>
            <div style={{fontSize:13,fontWeight:600,marginBottom:2}}>{t.phuDrop||"Click or drop photo"}</div>
            <div style={{fontSize:11,opacity:.7}}>{t.phuAutoUpload||"Auto-uploaded to Drive"}</div>
          </div>
        )}
      </div>

      {/* Copied toast */}
      {copied&&(
        <div style={{fontSize:11,color:"var(--green)",background:"rgba(34,197,94,.1)",border:"1px solid rgba(34,197,94,.3)",borderRadius:7,padding:"6px 10px",marginBottom:6,textAlign:"center",fontWeight:600}}>
          ✓ Saved! Open the other part and click Paste Photo
        </div>
      )}

      {/* Photo edit tools — operate on whatever photo is currently showing.
          Collapsed into one dropdown so 5 actions don't wrap into stacked rows
          and push the rest of the form down. */}
      {imageUrl&&(bucket||SCRIPT_URL)&&(
        <div style={{position:"relative",marginBottom:7}}>
          <button className="btn btn-ghost btn-sm" style={{width:"100%",fontSize:11}} disabled={uploading}
            onClick={()=>setShowToolsMenu(o=>!o)}>
            🛠 Photo Tools {showToolsMenu?"▲":"▼"}
          </button>
          {showToolsMenu&&(<>
            <div style={{position:"fixed",inset:0,zIndex:40}} onClick={()=>setShowToolsMenu(false)}/>
            <div style={{position:"absolute",top:"calc(100% + 4px)",left:0,right:0,zIndex:41,
              background:"var(--surface)",border:"1px solid var(--border)",borderRadius:10,
              boxShadow:"0 8px 24px rgba(0,0,0,.25)",padding:5,display:"flex",flexDirection:"column",gap:3}}>
              <button className="btn btn-ghost btn-sm" style={{width:"100%",fontSize:11,justifyContent:"flex-start"}} disabled={uploading}
                onClick={()=>{setShowToolsMenu(false);removeBgFromCurrent();}} title="Re-run background removal on this photo">
                🪄 Remove BG
              </button>
              <button className="btn btn-ghost btn-sm" style={{width:"100%",fontSize:11,justifyContent:"flex-start"}} disabled={uploading}
                onClick={()=>{setShowToolsMenu(false);removeRennLogo();}} title="Strip the Rennen Autoteile watermark ring/logo + caption text — only works on photos at their original scraped size; use Touch Up for anything else or leftover residue">
                🧼 Remove Renn Logo
              </button>
              <button className="btn btn-ghost btn-sm" style={{width:"100%",fontSize:11,justifyContent:"flex-start"}} disabled={uploading}
                onClick={()=>{setShowToolsMenu(false);openTouchUp();}} title="Manually brush away leftover watermark or background bits">
                ✏️ Touch Up
              </button>
              <button className="btn btn-ghost btn-sm" style={{width:"100%",fontSize:11,justifyContent:"flex-start"}} disabled={uploading}
                onClick={()=>{setShowToolsMenu(false);addWatermark();}} title="Stamp your shop name onto this photo">
                💧 Watermark
              </button>
              <button className="btn btn-ghost btn-sm" style={{width:"100%",fontSize:11,justifyContent:"flex-start"}} disabled={uploading}
                onClick={()=>{setShowToolsMenu(false);addCaption();}} title="Add a text caption to this photo">
                🔤 Add Text
              </button>
            </div>
          </>)}
        </div>
      )}

      {/* Action strip */}
      <div style={{display:"flex",gap:5,marginBottom:7,flexWrap:"wrap"}}>
        {/* App clipboard paste — shown when a photo was copied via Flip */}
        {hasClip&&!imageUrl&&(
          <button className="btn btn-sm" style={{flex:1,fontSize:11,background:"rgba(34,197,94,.12)",borderColor:"rgba(34,197,94,.4)",color:"var(--green)",fontWeight:700}}
            onClick={()=>{
              onChange(_appPhotoClip.url);
              _appPhotoClip=null;
              setHasClip(false);
            }}>
            📋 Paste Photo{_appPhotoClip?.fromSku?" ("+_appPhotoClip.fromSku+")":""}
          </button>
        )}
        {/* Choose from the phone's files / gallery, or take a new photo */}
        <button className="btn btn-ghost btn-sm" style={{flex:1,fontSize:11}} disabled={uploading}
          onClick={()=>fileRef.current?.click()}>
          🖼️ {t.phuBrowse||"Browse"}
        </button>
        <button className="btn btn-ghost btn-sm" style={{flex:1,fontSize:11}} disabled={uploading}
          onClick={()=>camRef.current?.click()}>
          📷 Take photo
        </button>
        {/* System clipboard / browse */}
        {(!hasClip||imageUrl)&&(
          <button className="btn btn-ghost btn-sm" style={{flex:1,fontSize:11}}
            onClick={async()=>{
              try{
                const items = await navigator.clipboard.read();
                for(const item of items){
                  const imgType = item.types.find(t=>t.startsWith("image/"));
                  if(imgType){
                    const blob = await item.getType(imgType);
                    if(imageUrl){
                      // A photo already exists — show a side-by-side compare
                      // instead of silently overwriting it.
                      setPasteCompare({blob, previewUrl: URL.createObjectURL(blob)});
                    } else {
                      uploadToGDrive(new File([blob],`${sku||"part"}.png`,{type:"image/png"}), {skipBgRemoval:true});
                    }
                    return;
                  }
                }
                fileRef.current?.click();
              }catch{ fileRef.current?.click(); }
            }}>
            📋 {t.phuPasteClipboard||"Paste"}
          </button>
        )}
        {imageUrl&&(
          <button className="btn btn-ghost btn-sm" style={{fontSize:11,color:"var(--red)",flexShrink:0}}
            title="Remove photo"
            onClick={()=>onChange("")}>🗑</button>
        )}
      </div>

      {/* URL strip */}
      <div style={{display:"flex",gap:5,alignItems:"center"}}>
        <input className="inp" type="url" value={imageUrl||""} style={{fontSize:11,flex:1,padding:"6px 9px"}}
          onChange={e=>onChange(e.target.value)}
          placeholder={t.phuUrlPlaceholder||"Paste Drive share link…"}/>
        <button className="cp-btn" title="Paste URL from clipboard"
          onClick={async()=>{try{const u=await navigator.clipboard.readText();if(u)onChange(u);}catch{}}}>
          📥
        </button>
      </div>
      {imageUrl&&<div style={{fontSize:10,color:"var(--text3)",marginTop:3}}>{t.gdrive_hint}</div>}

      {error&&(
        <div style={{fontSize:11,color:"var(--red)",marginTop:7,padding:"6px 10px",background:"rgba(248,113,113,.1)",borderRadius:7}}>
          {error}
        </div>
      )}

      {/* Flip preview popup — CSS transform, no CORS needed */}
      {showFlipPopup&&preview&&(
        <div style={{position:"fixed",inset:0,zIndex:9999,background:"rgba(0,0,0,.82)",display:"flex",alignItems:"center",justifyContent:"center"}}>
          <div style={{background:"var(--surface)",borderRadius:16,padding:24,maxWidth:340,width:"90vw",boxShadow:"0 16px 48px rgba(0,0,0,.5)"}}>
            <div style={{fontWeight:700,fontSize:15,marginBottom:3,textAlign:"center"}}>↔ Flipped Preview</div>
            <div style={{fontSize:11,color:"var(--text3)",textAlign:"center",marginBottom:12}}>
              Save as this part's photo, or copy to clipboard to paste into the opposite-side part
            </div>
            <div style={{background:"var(--surface2)",borderRadius:10,padding:10,marginBottom:14,display:"flex",alignItems:"center",justifyContent:"center",minHeight:160}}>
              <img src={preview} alt="flipped"
                style={{maxWidth:"100%",maxHeight:200,objectFit:"contain",transform:"scaleX(-1)",display:"block"}}
                onError={e=>e.target.style.opacity="0.3"}/>
            </div>
            <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
              <button className="btn btn-ghost btn-sm" style={{flex:"1 1 60px"}}
                onClick={()=>{setShowFlipPopup(false);setError(null);}}>✕ Cancel</button>
              <button className="btn btn-primary btn-sm" style={{flex:"2 1 120px",background:"var(--accent)",border:"none"}}
                onClick={saveFlipped}>
                ↔ Save as This Part
              </button>
              <button className="btn btn-primary btn-sm" style={{flex:"2 1 120px",background:"var(--green)",border:"none"}}
                onClick={copyFlippedToClipboard}>
                📋 Copy to Other Part
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Paste-over-existing-photo compare — side by side, no silent overwrite */}
      {pasteCompare&&(
        <div style={{position:"fixed",inset:0,zIndex:9999,background:"rgba(0,0,0,.86)",display:"flex",alignItems:"center",justifyContent:"center",padding:16}}>
          <div style={{background:"var(--surface)",borderRadius:16,padding:"20px 24px 0",maxWidth:1100,width:"96vw",maxHeight:"94vh",overflowY:"auto",boxShadow:"0 16px 48px rgba(0,0,0,.5)"}}>
            <div style={{fontWeight:700,fontSize:16,marginBottom:3,textAlign:"center"}}>📋 Replace Photo?</div>
            <div style={{fontSize:12,color:"var(--text3)",textAlign:"center",marginBottom:14}}>
              This part already has a photo — compare before replacing it
            </div>
            <div style={{display:"flex",gap:14,marginBottom:16,flexWrap:"wrap"}}>
              <div style={{flex:"1 1 140px",minWidth:0}}>
                <div style={{fontSize:11,color:"var(--text3)",fontWeight:700,textTransform:"uppercase",letterSpacing:".05em",textAlign:"center",marginBottom:6}}>Current</div>
                <div style={{background:"var(--surface2)",borderRadius:10,padding:10,display:"flex",alignItems:"center",justifyContent:"center",height:"min(56vh, 72vw)",minHeight:200}}>
                  <img src={preview} alt="current" style={{maxWidth:"100%",maxHeight:"100%",objectFit:"contain",display:"block"}}/>
                </div>
              </div>
              <div style={{flex:"1 1 140px",minWidth:0}}>
                <div style={{fontSize:11,color:"var(--accent)",fontWeight:700,textTransform:"uppercase",letterSpacing:".05em",textAlign:"center",marginBottom:6}}>New (pasted)</div>
                <div style={{background:"var(--surface2)",borderRadius:10,padding:10,display:"flex",alignItems:"center",justifyContent:"center",height:"min(56vh, 72vw)",minHeight:200,border:"1px solid rgba(255,122,46,.35)"}}>
                  <img src={pasteCompare.previewUrl} alt="new" style={{maxWidth:"100%",maxHeight:"100%",objectFit:"contain",display:"block"}}/>
                </div>
              </div>
            </div>
            <div style={{display:"flex",gap:8,padding:"10px 0 20px",position:"sticky",bottom:0,background:"var(--surface)",borderTop:"1px solid var(--border)"}}>
              <button className="btn btn-ghost" style={{flex:1}}
                onClick={()=>{URL.revokeObjectURL(pasteCompare.previewUrl);setPasteCompare(null);}}>
                ✕ Cancel
              </button>
              <button className="btn btn-primary" style={{flex:1,background:"var(--accent)",border:"none"}}
                onClick={()=>{
                  uploadToGDrive(new File([pasteCompare.blob],`${sku||"part"}.png`,{type:"image/png"}), {skipBgRemoval:true});
                  URL.revokeObjectURL(pasteCompare.previewUrl);
                  setPasteCompare(null);
                }}>
                🔄 Replace
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual touch-up editor — brush white over leftover watermark/background */}
      {showTouchUp&&(
        <div style={{position:"fixed",inset:0,zIndex:9999,background:"rgba(0,0,0,.88)",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",padding:14}}>
          <div style={{fontWeight:700,fontSize:14,color:"#fff",marginBottom:8}}>✏️ Touch Up — brush over what to erase</div>
          <div style={{background:"#fff",borderRadius:8,padding:4,maxWidth:"94vw",maxHeight:"64vh",display:"flex",alignItems:"center",justifyContent:"center",overflow:"hidden"}}>
            <canvas ref={touchUpCanvasRef}
              style={{maxWidth:"92vw",maxHeight:"60vh",cursor:"crosshair",touchAction:"none",display:"block"}}
              onPointerDown={touchUpPointerDown}
              onPointerMove={touchUpPointerMove}
              onPointerUp={touchUpPointerUp}
              onPointerLeave={touchUpPointerUp}/>
          </div>
          <div style={{display:"flex",alignItems:"center",gap:10,marginTop:14,color:"#fff",fontSize:12}}>
            <span>Brush size</span>
            <input type="range" min="8" max="90" value={brushSize} onChange={e=>setBrushSize(+e.target.value)} style={{width:120}}/>
            <span style={{width:24,textAlign:"right"}}>{brushSize}</span>
          </div>
          <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:14,justifyContent:"center"}}>
            <button className="btn btn-ghost btn-sm" onClick={()=>{setShowTouchUp(false);setError(null);}}>✕ Cancel</button>
            <button className="btn btn-ghost btn-sm" onClick={touchUpUndo}>↩ Undo</button>
            <button className="btn btn-ghost btn-sm" onClick={touchUpRotate} title="Rotate 90°">↻ Rotate</button>
            <button className="btn btn-ghost btn-sm" onClick={touchUpReset}>⟲ Reset</button>
            <button className="btn btn-primary btn-sm" style={{background:"var(--accent)",border:"none"}} onClick={touchUpSave}>
              💾 Save Touch-Up
            </button>
          </div>
        </div>
      )}

      {/* Fullscreen lightbox */}
      {zoomed&&preview&&(
        <div onClick={()=>setZoomed(false)}
          style={{position:"fixed",inset:0,zIndex:9999,background:"rgba(0,0,0,.92)",display:"flex",alignItems:"center",justifyContent:"center",cursor:"zoom-out"}}>
          <img src={toFullUrl(imageUrl)||preview} alt="part"
            style={{width:"96vw",height:"92vh",objectFit:"contain",borderRadius:10,boxShadow:"0 8px 48px rgba(0,0,0,.6)"}}
            onError={e=>{e.target.src=preview;}}
            onClick={e=>e.stopPropagation()}/>
          <button onClick={()=>setZoomed(false)}
            style={{position:"absolute",top:18,right:22,background:"rgba(255,255,255,.12)",border:"none",borderRadius:"50%",width:38,height:38,fontSize:20,cursor:"pointer",color:"#fff",display:"flex",alignItems:"center",justifyContent:"center"}}>✕</button>
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// SPARETO FITMENT MATCHER — matches scraped Spareto vehicle data (see
// scripts/scrape-spareto.mjs) against this app's own Vehicles table, so a
// pasted product's fitment list can be turned into part_fitments links
// without retyping every make/model/year by hand.
// ═══════════════════════════════════════════════════════════════
const _sqYear = (y) => { if (!y) return null; const m = String(y).match(/\d{4}/); return m ? parseInt(m[0], 10) : null; };
const _sqSquash = (s) => (s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
// Different data sources name the same body style differently (Spareto says "T-Model"
// or "Touring", this catalog says "Estate"). Collapse known synonyms to one canonical
// word BEFORE chunking, so a full match isn't blocked by pure vocabulary mismatch.
const _sqBodyStyleSynonyms = [
  [/\bT-MODEL\b|\bT MODEL\b|\bTOURING\b|\bSTATION WAGON\b|\bAVANT\b|\bVARIANT\b|\bKOMBI\b|\bWAGON\b/g, "ESTATE"],
  [/\bCABRIO\b|\bCONVERTIBLE\b/g, "CABRIOLET"],
  [/\bSALOON\b|\bBERLINA\b/g, "SEDAN"],
];
const _sqNormalize = (s) => {
  let out = (s || "").toUpperCase();
  for (const [re, canon] of _sqBodyStyleSynonyms) out = out.replace(re, canon);
  return out;
};
const _sqChunks = (s) => _sqNormalize(s).match(/[A-Z]+|[0-9]+/g) || [];
const _sqYearsOverlap = (a1, a2, b1, b2) => {
  const A1 = a1 || 0, A2 = a2 || 9999, B1 = b1 || 0, B2 = b2 || 9999;
  return A1 <= B2 && B1 <= A2;
};

// One row per generation when the scrape was run with --deep, else one row per base model.
function flattenSparetoData(data) {
  const rows = [];
  for (const mk of data?.vehicles || []) {
    for (const model of mk.models || []) {
      if (model.generations?.length) {
        for (const g of model.generations) {
          rows.push({
            key: `${mk.make}|${model.model}|${g.name}|${g.year_from}`,
            make: mk.make, label: g.name,
            year_from: _sqYear(g.year_from), year_to: _sqYear(g.year_to),
          });
        }
      } else {
        rows.push({
          key: `${mk.make}|${model.model}|${model.year_from}`,
          make: mk.make, label: model.model,
          year_from: _sqYear(model.year_from), year_to: _sqYear(model.year_to),
        });
      }
    }
  }
  return rows;
}

// Scores how well an internal vehicle (make/model/variant/years) matches a scraped
// entry — chunk-based (letter-runs and digit-runs, so "300D"/"300 d"/"300-D" all
// compare equal) rather than exact string matching, since the two data sources
// format the same chassis code differently.
//
// `full` (every one of the internal model's chunks found in the entry text) is the
// confidence gate — a bare fractional score is NOT safe on its own: a short internal
// model like "I3" is just 2 chunks ["I","3"], and "3" alone appears in tons of unrelated
// names ("X3", "3 SERIES", "F30"...), so a partial-match fraction can clear a percentage
// threshold on pure coincidence. Requiring full coverage of the internal model's own
// chunks avoids that false-positive class; `score` (with a year-overlap bonus) is only
// used to rank candidates against each other, not to decide confidence.
function scoreVehicleMatch(internalV, entry) {
  if (_sqSquash(internalV.make) !== _sqSquash(entry.make)) return { score: 0, full: false };
  const ivChunks = _sqChunks(`${internalV.model} ${internalV.variant || ""}`);
  if (!ivChunks.length) return { score: 0, full: false };
  const spChunkSet = new Set(_sqChunks(entry.label));
  const hits = ivChunks.filter(c => spChunkSet.has(c)).length;
  const tokenScore = hits / ivChunks.length;
  const overlap = _sqYearsOverlap(internalV.year_from, internalV.year_to, entry.year_from, entry.year_to);
  return { score: tokenScore + (overlap ? 0.25 : 0), full: tokenScore === 1 };
}

export function matchSparetoToVehicles(data, internalVehicles) {
  return flattenSparetoData(data).map(entry => {
    const scored = internalVehicles
      .map(v => ({ v, ...scoreVehicleMatch(v, entry) }))
      .filter(x => x.score > 0)
      .sort((a, b) => b.score - a.score);
    const top = scored[0];
    return { ...entry, best: top?.v || null, bestScore: top?.score || 0, bestFull: top?.full || false, alternates: scored.slice(0, 6).map(x => x.v) };
  });
}

// ═══════════════════════════════════════════════════════════════
// VEHICLE FITMENT TAB — inside PartModal
// ═══════════════════════════════════════════════════════════════
// supplierMode hides the admin-only bulk/management actions (Manage Vehicles nav,
// Copy Fits to Other Parts, Match from Spareto) — the core search-and-link-vehicles
// experience stays identical. onClose is called (in addition to the internal
// setExpanded(false)) when the fullscreen overlay's close button is used, so a
// caller that mounts this standalone (not as a PartModal tab) can unmount it.
export function VehicleFitmentTab({part, vehicles, partFitments, onAdd, onDelete, onGoVehicles, onSaveVehicle, onLogVehicleMiss, onRefreshVehicles, initialSearch="", t, imageUrl="", onPhotoChange, allParts=[], allFitments=[], supplierMode=false, onClose}) {
  const [editVehicle, setEditVehicle] = useState(null);
  const [linkNewVehicle, setLinkNewVehicle] = useState(false); // true when editVehicle came from the "add new + link" quick-add, not an edit
  const [search,  setSearch]  = useState(initialSearch);
  const [pending, setPending] = useState(new Set()); // selected but not yet saved
  const [saving,  setSaving]  = useState(false);
  const [toDelete,setToDelete]= useState(new Set()); // marked for removal
  const [lightbox, setLightbox] = useState(null); // {urls,labels,idx}
  const [expanded, setExpanded] = useState(true); // full-screen popup view — auto-opens when the Fits tab is selected
  const [photoOpen, setPhotoOpen] = useState(false); // expand full uploader in full-screen header
  const [compareVehicle, setCompareVehicle] = useState(null); // vehicle to show side-by-side with part photo
  const [compareIdx, setCompareIdx] = useState(0); // which vehicle angle (front/side/rear) is shown in compare view
  const [compareEnlarge, setCompareEnlarge] = useState(null); // {url,label} — click either compare photo to zoom past the split-view size
  const [refreshing, setRefreshing] = useState(false);
  const [copyOpen,     setCopyOpen]     = useState(false); // "Copy Fits to Other Parts" overlay
  const [copySearch,   setCopySearch]   = useState("");
  const [copySelected, setCopySelected] = useState(new Set()); // target part ids
  const [copying,      setCopying]      = useState(false);
  const [copyProgress, setCopyProgress] = useState(null); // {done,total}
  const [copyDone,      setCopyDone]    = useState(null); // {parts,vehicles}
  const [matchOpen,     setMatchOpen]     = useState(false); // "Match from Spareto" overlay
  const [matchPaste,    setMatchPaste]    = useState("");
  const [matchError,    setMatchError]    = useState("");
  const [matchRows,     setMatchRows]     = useState(null); // null = not yet run
  const [matchChecked,  setMatchChecked]  = useState(new Set()); // row keys to add
  const [matchOverride, setMatchOverride] = useState({}); // row key -> vehicle id (manual pick)
  const [matchSearchFor,setMatchSearchFor]= useState(null); // row key currently showing manual search
  const refreshVehicles = async () => {
    if(!onRefreshVehicles||refreshing) return;
    setRefreshing(true);
    try{ await onRefreshVehicles(); }finally{ setRefreshing(false); }
  };

  const vehiclePhotoEntries = (v) => [
    {key:"photo_front", label:"Front"},
    {key:"photo_side",  label:"Side"},
    {key:"photo_rear",  label:"Rear"},
  ].filter(e=>v[e.key]);

  const openVehicleLightbox = (v) => {
    const entries = vehiclePhotoEntries(v);
    if(!entries.length) return;
    setLightbox({ urls: entries.map(e=>toFullUrl(v[e.key])), labels: entries.map(e=>e.label), idx: 0 });
  };

  const openCompare = (v) => { setCompareVehicle(v); setCompareIdx(0); };

  const linked    = partFitments; // already filtered by part_id
  const linkedIds = new Set(linked.map(f => String(f.vehicle_id)));
  const vehiclePhoto = (v) => v.photo_front||v.photo_side||v.photo_rear||"";
  const VehicleThumb = ({v}) => {
    const photo = vehiclePhoto(v);
    const compareMode = photoOpen && !!imageUrl;
    return (
      <div onClick={e=>{
          if(!photo) return;
          e.stopPropagation();
          compareMode ? openCompare(v) : openVehicleLightbox(v);
        }}
        title={photo?(compareMode?"Click to compare with part photo":"Click to enlarge"):"No photo"}
        style={{width:48,height:36,borderRadius:6,flexShrink:0,overflow:"hidden",
          background:"var(--surface3)",border:`1px solid ${compareMode&&photo?"var(--accent)":"var(--border)"}`,
          display:"flex",alignItems:"center",justifyContent:"center",
          cursor:photo?"zoom-in":"default"}}>
        {photo
          ? <img src={toImgUrl(photo)} alt="" style={{width:"100%",height:"100%",objectFit:"cover"}} onError={e=>e.target.style.display="none"}/>
          : <span style={{fontSize:15,opacity:.4}}>🚗</span>}
      </div>
    );
  };

  // Derive vehicle code from SKU prefix (e.g. "BM01C" from "BM01C-054GL")
  const skuCode = (part.sku||"").split(/[-\s]/)[0].toUpperCase();
  const skuMatches = skuCode.length >= 3
    ? vehicles.filter(v => v.code && v.code.toUpperCase() === skuCode && !linkedIds.has(String(v.id)) && !pending.has(String(v.id)))
    : [];

  // Matches the current search, regardless of pending state — used by Select All /
  // Unselect, which need to see vehicles that are ALREADY pending too (unlike
  // `filtered` below, which hides pending rows since they're shown in their own
  // "pending" section instead).
  const searchMatched = vehicles.filter(v => {
    if(linkedIds.has(String(v.id))) return false; // already linked
    if(!search.trim()) return true;
    const hay = `${v.make} ${v.model} ${v.variant||""} ${v.engine||""} ${v.year_from} ${v.year_to||""} ${v.code||""}`.toLowerCase();
    const tokens = search.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return tokens.every(tok=>hay.includes(tok)); // every keyword must appear, in any order
  });
  const filtered = searchMatched.filter(v => !pending.has(String(v.id)));

  // Auto-log a zero-result search to the Vehicle Requests review queue, debounced
  // so it only fires once the user has paused typing (not per keystroke) and the
  // search still genuinely has no match anywhere — checked against ALL vehicles,
  // not `filtered`/`searchMatched` (which deliberately hide already-linked vehicles
  // from the picker, since there's nothing left to add). Gating on `filtered` meant
  // re-searching a model already fitted to this part — nothing left to pick, so
  // filtered.length was 0 — logged a bogus duplicate "miss" for a fitment that
  // already exists.
  const anyMatch = (() => {
    const term = search.trim();
    if(!term) return true;
    const tokens = term.toLowerCase().split(/\s+/).filter(Boolean);
    return vehicles.some(v => {
      const hay = `${v.make} ${v.model} ${v.variant||""} ${v.engine||""} ${v.year_from} ${v.year_to||""} ${v.code||""}`.toLowerCase();
      return tokens.every(tok=>hay.includes(tok));
    });
  })();
  useEffect(() => {
    const term = search.trim();
    if(!term || anyMatch || supplierMode || !onLogVehicleMiss) return;
    const timer = setTimeout(() => {
      onLogVehicleMiss(part.id, part.sku, part.make, term);
    }, 1200);
    return () => clearTimeout(timer);
  }, [search, anyMatch, supplierMode, onLogVehicleMiss, part.id, part.sku, part.make]);

  const toggle = (vid) => {
    setPending(p => {
      const n = new Set(p);
      n.has(vid) ? n.delete(vid) : n.add(vid);
      return n;
    });
  };

  const toggleDelete = (fid) => {
    setToDelete(p => {
      const n = new Set(p);
      n.has(fid) ? n.delete(fid) : n.add(fid);
      return n;
    });
  };

  const saveAll = async () => {
    setSaving(true);
    try{
      // Save new links
      for(const vid of pending) {
        await onAdd(part.id, vid);
      }
      // Delete removed links
      for(const fid of toDelete) {
        await onDelete(fid);
      }
      setPending(new Set());
      setToDelete(new Set());
    }catch(e){
      alert(`❌ Failed to save vehicle links: ${e.message||e}`);
    }finally{
      setSaving(false);
    }
  };

  const hasChanges = pending.size > 0 || toDelete.size > 0;

  // ── Match from Spareto — paste the JSON from `node scripts/scrape-spareto.mjs
  // <url> --deep` and match its vehicle list against this app's own Vehicles
  // table, so confident matches can be added to `pending` in one click instead
  // of searching + clicking + for every generation by hand.
  const runSparetoMatch = () => {
    setMatchError("");
    let data;
    try { data = JSON.parse(matchPaste); }
    catch { setMatchError("That doesn't look like valid JSON — paste the full output of scrape-spareto.mjs."); return; }
    if (!Array.isArray(data?.vehicles)) { setMatchError("No \"vehicles\" array found in the pasted data."); return; }
    const rows = matchSparetoToVehicles(data, vehicles);
    if (!rows.length) { setMatchError("No vehicles found in that data."); return; }
    setMatchRows(rows);
    setMatchOverride({});
    setMatchChecked(new Set(rows.filter(r => r.best && r.bestFull).map(r => r.key)));
  };

  const resolvedVehicleFor = (row) => {
    const overrideId = matchOverride[row.key];
    if (overrideId === "") return null; // explicitly cleared by user
    if (overrideId != null) return vehicles.find(v => String(v.id) === String(overrideId)) || null;
    return row.best;
  };

  const toggleMatchChecked = (key) => {
    setMatchChecked(prev => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n; });
  };

  const applySparetoMatches = () => {
    // Multiple Spareto rows (different engine variants) often resolve to the same
    // internal generation-level vehicle — collect into a Set first rather than
    // calling the single-click toggle() per row, which would flip membership back
    // off on the 2nd occurrence of the same vehicle (add, remove, add, remove...).
    const idsToAdd = new Set();
    for (const row of matchRows || []) {
      if (!matchChecked.has(row.key)) continue;
      const v = resolvedVehicleFor(row);
      if (!v) continue;
      const vid = String(v.id);
      if (linkedIds.has(vid)) continue; // already saved to this part
      idsToAdd.add(vid);
    }
    if (idsToAdd.size) setPending(prev => new Set([...prev, ...idsToAdd]));
    setMatchOpen(false);
    setMatchPaste(""); setMatchRows(null); setMatchChecked(new Set()); setMatchOverride({}); setMatchSearchFor(null);
  };

  // ── Copy Fits to Other Parts — apply every vehicle currently linked to this
  // part onto other selected parts too. onAdd() has no on_conflict target set,
  // so re-linking an already-fitted vehicle throws a 23505 duplicate-key error
  // instead of silently upserting — skip pairs we already know about, and treat
  // a duplicate-key error on the rest as "already there" rather than a failure.
  const existingPairs = new Set(allFitments.map(f => `${f.part_id}:${f.vehicle_id}`));
  const isDuplicateKeyError = (e) => /duplicate key|23505/i.test(e?.message||"");

  const copyCandidates = allParts.filter(p => {
    if (String(p.id) === String(part.id)) return false;
    if (!copySearch.trim()) return true;
    const words = copySearch.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const hay = [p.name,p.chinese_desc,p.sku,p.brand,p.make,p.model,p.year_range,p.oe_number,p.category]
      .map(v=>(v||"").toLowerCase()).join(" ");
    return words.every(w=>hay.includes(w));
  });

  const toggleCopyTarget = (pid) => {
    setCopySelected(prev => {
      const n = new Set(prev);
      n.has(pid) ? n.delete(pid) : n.add(pid);
      return n;
    });
  };

  const applyCopyFits = async () => {
    const targets = [...copySelected];
    if (!targets.length || !linked.length) return;
    setCopying(true);
    setCopyProgress({done:0, total:targets.length});
    let added = 0, skipped = 0;
    try {
      let i = 0;
      for (const pid of targets) {
        for (const f of linked) {
          if (existingPairs.has(`${pid}:${f.vehicle_id}`)) { skipped++; continue; }
          try {
            await onAdd(pid, f.vehicle_id);
            added++;
          } catch(e) {
            if (isDuplicateKeyError(e)) skipped++;
            else throw e;
          }
        }
        i++;
        setCopyProgress({done:i, total:targets.length});
      }
      setCopyDone({parts: targets.length, added, skipped});
      setCopySelected(new Set());
      setCopySearch("");
    } catch(e) {
      alert(`❌ Failed to copy fitments: ${e.message||e}`);
    } finally {
      setCopying(false);
      setCopyProgress(null);
    }
  };

  const body = (
    <>
      {lightbox&&<ImgLightbox urls={lightbox.urls} labels={lightbox.labels} startIdx={lightbox.idx}
        onClose={()=>setLightbox(null)}/>}

      {/* ── Match from Spareto ── */}
      {matchOpen&&(
        <Overlay onClose={()=>setMatchOpen(false)} wide>
          <MHead title="🔗 Match from Spareto"
            sub={matchRows ? undefined : "Paste the JSON from running scripts/scrape-spareto.mjs <url> --deep, or an equivalent {vehicles:[...]} object"}
            onClose={()=>setMatchOpen(false)}/>

          {!matchRows && (<>
            <textarea className="inp" rows={10} value={matchPaste} onChange={e=>setMatchPaste(e.target.value)}
              placeholder='{"vehicles":[{"make":"MERCEDES-BENZ","models":[{"model":"GLE","generations":[...]}]}]}'
              style={{resize:"vertical",fontFamily:"DM Mono,monospace",fontSize:12,marginBottom:10}}/>
            {matchError&&<div style={{fontSize:12,color:"var(--red)",marginBottom:10}}>⚠ {matchError}</div>}
            <button className="btn btn-primary" style={{width:"100%"}} disabled={!matchPaste.trim()} onClick={runSparetoMatch}>
              Match Against My Vehicles
            </button>
          </>)}

          {matchRows && (<>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8,fontSize:12,color:"var(--text3)"}}>
              <span>{matchChecked.size} of {matchRows.length} selected — confident matches are pre-checked, review the rest</span>
              <button className="btn btn-ghost btn-xs" onClick={()=>{setMatchRows(null);setMatchPaste("");setMatchOverride({});setMatchChecked(new Set());}}>
                ↩ Paste different data
              </button>
            </div>
            <div style={{maxHeight:440,overflowY:"auto",display:"flex",flexDirection:"column",gap:6,marginBottom:14}}>
              {matchRows.map(row => {
                const resolved = resolvedVehicleFor(row);
                const alreadyLinked = resolved && (linkedIds.has(String(resolved.id)) || pending.has(String(resolved.id)));
                const checked = matchChecked.has(row.key);
                const searching = matchSearchFor === row.key;
                return (
                  <div key={row.key} style={{padding:"8px 10px",borderRadius:8,border:"1px solid var(--border)",background:"var(--surface2)"}}>
                    <div style={{display:"flex",alignItems:"center",gap:10}}>
                      <input type="checkbox" checked={checked} disabled={!resolved||alreadyLinked}
                        onChange={()=>toggleMatchChecked(row.key)}/>
                      <div style={{flex:1,minWidth:0}}>
                        <div style={{fontSize:12,fontWeight:600,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                          {row.make} — {row.label}
                        </div>
                        <div style={{fontSize:11,color:"var(--text3)"}}>{row.year_from}{row.year_to?`–${row.year_to}`:"–now"}</div>
                      </div>
                      <div style={{flexShrink:0,textAlign:"right"}}>
                        {resolved ? (
                          <div style={{fontSize:12}}>
                            <span style={{fontFamily:"DM Mono,monospace",fontWeight:700,color:"var(--accent)",marginRight:5}}>{resolved.code}</span>
                            <span>{resolved.model}</span>
                            {alreadyLinked&&<span style={{marginLeft:6,color:"var(--green)"}}>✓ already linked</span>}
                          </div>
                        ) : (
                          <span style={{fontSize:12,color:"var(--text3)"}}>No match in your system</span>
                        )}
                        <button className="btn btn-ghost btn-xs" style={{marginLeft:8,fontSize:11}}
                          onClick={()=>setMatchSearchFor(searching?null:row.key)}>
                          {resolved?"change":"search"}
                        </button>
                      </div>
                    </div>
                    {searching&&(
                      <div style={{marginTop:8,paddingTop:8,borderTop:"1px solid var(--border)"}}>
                        {row.alternates.length>0&&(
                          <div style={{display:"flex",flexWrap:"wrap",gap:6,marginBottom:6}}>
                            {row.alternates.map(alt=>(
                              <button key={alt.id} className="btn btn-ghost btn-xs"
                                onClick={()=>{setMatchOverride(p=>({...p,[row.key]:alt.id}));setMatchChecked(p=>new Set(p).add(row.key));setMatchSearchFor(null);}}>
                                {alt.code} {alt.model} ({alt.year_from}–{alt.year_to||"now"})
                              </button>
                            ))}
                          </div>
                        )}
                        <button className="btn btn-ghost btn-xs" style={{color:"var(--red)"}}
                          onClick={()=>{setMatchOverride(p=>({...p,[row.key]:""}));setMatchChecked(p=>{const n=new Set(p);n.delete(row.key);return n;});setMatchSearchFor(null);}}>
                          ✕ No match — leave unlinked
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <button className="btn btn-primary" style={{width:"100%"}} disabled={matchChecked.size===0} onClick={applySparetoMatches}>
              Add {matchChecked.size} to Fits (review + Save Changes after)
            </button>
          </>)}
        </Overlay>
      )}

      {/* ── Copy Fits to Other Parts ── */}
      {copyOpen&&(
        <Overlay onClose={()=>!copying&&setCopyOpen(false)}>
          <MHead title="📋 Copy Fits to Other Parts"
            sub={copyDone?undefined:`Applies all ${linked.length} vehicle${linked.length!==1?"s":""} linked to ${part.sku||part.name||"this part"} onto the parts you pick below`}
            onClose={()=>!copying&&setCopyOpen(false)}/>
          {copyDone ? (
            <div style={{textAlign:"center",padding:"20px 10px"}}>
              <div style={{fontSize:32,marginBottom:8}}>✅</div>
              <div style={{fontWeight:700,marginBottom:4}}>
                Added {copyDone.added} new fitment{copyDone.added!==1?"s":""} across {copyDone.parts} part{copyDone.parts!==1?"s":""}
              </div>
              {copyDone.skipped>0&&(
                <div style={{fontSize:12,color:"var(--text3)",marginBottom:16}}>
                  {copyDone.skipped} were already linked and left as-is.
                </div>
              )}
              <button className="btn btn-primary" onClick={()=>setCopyOpen(false)}>Done</button>
            </div>
          ) : (<>
            <input className="inp" autoFocus placeholder="Search part name or SKU… e.g. hiace"
              value={copySearch} onChange={e=>setCopySearch(e.target.value)} style={{marginBottom:10}}/>
            {copyCandidates.length>0&&(
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8,fontSize:12,color:"var(--text3)"}}>
                <span>{copySelected.size} selected</span>
                <button className="btn btn-ghost btn-xs" onClick={()=>setCopySelected(new Set(copyCandidates.slice(0,200).map(p=>p.id)))}>
                  Select all {Math.min(copyCandidates.length,200)} shown
                </button>
              </div>
            )}
            <div style={{maxHeight:380,overflowY:"auto",display:"flex",flexDirection:"column",gap:6,marginBottom:14}}>
              {!copySearch.trim() && (
                <div style={{textAlign:"center",padding:24,color:"var(--text3)",fontSize:13}}>Start typing to search parts…</div>
              )}
              {copySearch.trim() && copyCandidates.length===0 && (
                <div style={{textAlign:"center",padding:24,color:"var(--text3)",fontSize:13}}>No matching parts</div>
              )}
              {copySearch.trim() && copyCandidates.slice(0,200).map(p=>{
                const checked = copySelected.has(p.id);
                return (
                  <div key={p.id} onClick={()=>toggleCopyTarget(p.id)}
                    style={{display:"flex",alignItems:"center",gap:10,padding:"8px 10px",cursor:"pointer",
                      background:checked?"rgba(52,211,153,.08)":"var(--surface2)",
                      borderRadius:8,border:`1px solid ${checked?"rgba(52,211,153,.4)":"var(--border)"}`}}>
                    <input type="checkbox" checked={checked} readOnly/>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{fontWeight:600,fontSize:13,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.name}</div>
                      <div style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap",marginTop:2}}>
                        <span style={{fontSize:11,color:"var(--text3)",fontFamily:"DM Mono,monospace"}}>{p.sku}</span>
                        {(p.make||p.model)&&<span style={{fontSize:10,padding:"1px 6px",borderRadius:8,background:"var(--surface3)",color:"var(--text2)"}}>{[p.make,p.model].filter(Boolean).join(" ")}</span>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <button className="btn btn-primary" style={{width:"100%"}} disabled={copying||copySelected.size===0}
              onClick={applyCopyFits}>
              {copying
                ? `⏳ Applying… (${copyProgress?.done||0}/${copyProgress?.total||copySelected.size})`
                : `Apply to ${copySelected.size} Part${copySelected.size!==1?"s":""}`}
            </button>
          </>)}
        </Overlay>
      )}

      {/* ── Compare view — part photo (left) vs vehicle photo (right, cycle front/side/rear) ── */}
      {compareVehicle&&(()=>{
        const angles = vehiclePhotoEntries(compareVehicle);
        const cur = angles[compareIdx] || angles[0];
        const vehicleUrl = cur ? compareVehicle[cur.key] : vehiclePhoto(compareVehicle);
        const navBtn = {position:"absolute",top:"50%",transform:"translateY(-50%)",
          background:"rgba(0,0,0,.55)",border:"1px solid rgba(255,255,255,.3)",borderRadius:"50%",
          width:38,height:38,fontSize:20,color:"#fff",cursor:"pointer",
          display:"flex",alignItems:"center",justifyContent:"center",zIndex:1};
        return (
          <div onClick={()=>setCompareVehicle(null)}
            style={{position:"fixed",inset:0,zIndex:9999,background:"rgba(0,0,0,.92)",
              display:"flex",alignItems:"center",justifyContent:"center",cursor:"zoom-out",padding:20}}>
            <div onClick={e=>e.stopPropagation()}
              style={{display:"flex",flexWrap:"wrap",gap:20,maxWidth:"96vw",maxHeight:"88vh",justifyContent:"center"}}>
              <div style={{flex:"1 1 320px",maxWidth:460,display:"flex",flexDirection:"column",alignItems:"center",minWidth:0}}>
                <div style={{color:"#fff",fontSize:13,fontWeight:700,marginBottom:8,opacity:.85}}>📦 {part.name||part.sku||"Part"}</div>
                <img src={toFullUrl(imageUrl)||toImgUrl(imageUrl)} alt="part"
                  onClick={e=>{e.stopPropagation();setCompareEnlarge({url:toFullUrl(imageUrl)||imageUrl,label:part.name||part.sku||"Part"});}}
                  style={{maxWidth:"100%",maxHeight:"76vh",objectFit:"contain",borderRadius:10,background:"#fff",boxShadow:"0 8px 48px rgba(0,0,0,.6)",cursor:"zoom-in"}}/>
              </div>
              <div style={{flex:"1 1 320px",maxWidth:460,display:"flex",flexDirection:"column",alignItems:"center",minWidth:0}}>
                <div style={{color:"#fff",fontSize:13,fontWeight:700,marginBottom:8,opacity:.85}}>🚗 {compareVehicle.make} {compareVehicle.model}</div>
                <div style={{position:"relative",display:"flex",alignItems:"center",justifyContent:"center",maxWidth:"100%"}}>
                  {angles.length>1&&(
                    <button onClick={()=>setCompareIdx(i=>(i-1+angles.length)%angles.length)}
                      style={{...navBtn,left:6}} title="Previous angle">‹</button>
                  )}
                  <img src={toFullUrl(vehicleUrl)} alt="vehicle"
                    onClick={e=>{e.stopPropagation();setCompareEnlarge({url:toFullUrl(vehicleUrl),label:`${compareVehicle.make} ${compareVehicle.model}`});}}
                    style={{maxWidth:"100%",maxHeight:"76vh",objectFit:"contain",borderRadius:10,boxShadow:"0 8px 48px rgba(0,0,0,.6)",cursor:"zoom-in"}}/>
                  {angles.length>1&&(
                    <button onClick={()=>setCompareIdx(i=>(i+1)%angles.length)}
                      style={{...navBtn,right:6}} title="Next angle">›</button>
                  )}
                </div>
                {angles.length>1&&(
                  <div style={{marginTop:8,fontSize:12,color:"#fff",opacity:.75}}>{cur.label} · {compareIdx+1}/{angles.length}</div>
                )}
              </div>
            </div>
            <button onClick={()=>setCompareVehicle(null)}
              style={{position:"absolute",top:18,right:22,background:"rgba(255,255,255,.12)",border:"none",borderRadius:"50%",width:38,height:38,fontSize:20,cursor:"pointer",color:"#fff",display:"flex",alignItems:"center",justifyContent:"center"}}>✕</button>
            {compareEnlarge&&(
              <ImgLightbox url={compareEnlarge.url} onClose={()=>setCompareEnlarge(null)}/>
            )}
          </div>
        );
      })()}

      {/* ── Full-screen only: photo + description + OE number combined ── */}
      {expanded&&(
        <div style={{display:"flex",alignItems:"center",gap:12,flexWrap:"wrap",
          marginBottom:14,padding:"10px 14px",background:"var(--surface2)",borderRadius:10,
          border:"1px solid var(--border)"}}>
          {onPhotoChange&&(
            <div style={{position:"relative",flexShrink:0}}>
              <div onClick={()=>setPhotoOpen(p=>!p)} title="Change photo"
                style={{width:52,height:52,borderRadius:8,overflow:"hidden",cursor:"pointer",
                  border:`1px solid ${photoOpen?"var(--accent)":"var(--border)"}`,background:"var(--surface3)",
                  display:"flex",alignItems:"center",justifyContent:"center"}}>
                {imageUrl
                  ? <img src={toImgUrl(imageUrl)} alt="part" style={{width:"100%",height:"100%",objectFit:"contain"}} onError={e=>e.target.style.display="none"}/>
                  : <span style={{fontSize:18,color:"var(--text3)"}}>📷</span>}
              </div>
              <button onClick={()=>setPhotoOpen(p=>!p)} title="Change photo"
                style={{position:"absolute",bottom:-4,right:-4,width:18,height:18,borderRadius:"50%",
                  background:"var(--accent)",border:"2px solid var(--surface2)",fontSize:9,color:"#fff",
                  cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",padding:0}}>✎</button>
            </div>
          )}
          <div style={{flex:"1 1 200px",minWidth:0}}>
            <div style={{fontSize:10,color:"var(--text3)",fontWeight:700,textTransform:"uppercase",letterSpacing:".06em",marginBottom:2}}>
              Description
            </div>
            <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
              <span style={{fontWeight:700,fontSize:14}}>{part.name||"—"}</span>
              {part.name&&<button className="cp-btn" onClick={()=>navigator.clipboard.writeText(part.name)}>📋</button>}
              {part.sku&&<span style={{fontSize:11,color:"var(--text3)",fontFamily:"DM Mono,monospace"}}>{part.sku}</span>}
            </div>
          </div>
          <div style={{flex:"1 1 220px",minWidth:0}}>
            <div style={{fontSize:10,color:"var(--text3)",fontWeight:700,textTransform:"uppercase",letterSpacing:".06em",marginBottom:2}}>
              OE Number
            </div>
            {part.oe_number ? (
              <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                <span style={{fontWeight:700,fontSize:13,fontFamily:"DM Mono,monospace"}}>{part.oe_number}</span>
                <button className="cp-btn" onClick={()=>navigator.clipboard.writeText(part.oe_number)}>📋</button>
                <button className="cp-btn" style={{color:"var(--blue)",borderColor:"rgba(96,165,250,.3)"}}
                  onClick={()=>window.open(`https://www.google.com/search?q=${encodeURIComponent(part.oe_number)}`,"_blank","noopener,noreferrer")}>🔍</button>
                <select className="inp" style={{fontSize:11,color:"#e65c00",width:"auto",padding:"3px 6px"}}
                  value="" onChange={e=>{if(e.target.value)window.open(`https://spareto.com/products?utf8=%E2%9C%93&keywords=${encodeURIComponent(e.target.value)}`,"_blank","noopener,noreferrer");}}>
                  <option value="">🔍 SpareTO…</option>
                  {part.oe_number.split(/[\s,;]+/).filter(Boolean).map((tok,i)=>(
                    <option key={i} value={tok}>{tok}</option>
                  ))}
                </select>
                <select className="inp" style={{fontSize:11,color:"#1d4ed8",width:"auto",padding:"3px 6px"}}
                  value="" onChange={e=>{if(e.target.value)window.open(`https://www.alibaba.com/trade/search?SearchText=${encodeURIComponent(e.target.value)}`,"_blank","noopener,noreferrer");}}>
                  <option value="">🔍 Alibaba…</option>
                  {part.oe_number.split(/[\s,;]+/).filter(Boolean).map((tok,i)=>(
                    <option key={i} value={tok}>{tok}</option>
                  ))}
                </select>
              </div>
            ) : <span style={{fontSize:12,color:"var(--text3)"}}>No OE number set</span>}
          </div>
        </div>
      )}

      {/* ── Collapsed-by-default photo uploader — only shown when the thumbnail is clicked ── */}
      {expanded&&photoOpen&&onPhotoChange&&(
        <div style={{marginBottom:14,padding:12,background:"var(--surface2)",borderRadius:10,border:"1px solid var(--accent)",maxWidth:300}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
            <div style={{fontSize:11,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:".06em"}}>📷 Change Photo</div>
            <button className="btn btn-ghost btn-xs" onClick={()=>setPhotoOpen(false)}>✕ Close</button>
          </div>
          <PartPhotoUploader imageUrl={imageUrl} onChange={onPhotoChange} sku={part.sku} t={t} bucket="cars_parts"/>
        </div>
      )}

      {/* ── Part vehicle info + Go to Vehicles button ── */}
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",
        marginBottom:14,padding:"10px 14px",background:"var(--surface2)",borderRadius:10,
        border:"1px solid var(--border)"}}>
        <div style={{minWidth:0,flex:1}}>
          <div style={{fontSize:11,color:"var(--text3)",fontWeight:700,textTransform:"uppercase",letterSpacing:".07em",marginBottom:4}}>
            Part Vehicle Info (from Basic Info tab)
          </div>
          <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
            {part.make
              ? <span className="badge" style={{background:"rgba(96,165,250,.12)",color:"var(--blue)",fontSize:13,fontWeight:700}}>🚗 {part.make}</span>
              : <span style={{fontSize:12,color:"var(--text3)"}}>No make set</span>}
            {part.model && (()=>{
              const models=part.model.split(/[;|]/).map(m=>m.trim()).filter(Boolean);
              const LIMIT=6;
              const chip=(m,i)=>{
              const gq=encodeURIComponent(`${part.make||""} ${m}`.trim());
              // WeBuyCars' own search wants a short model keyword (e.g. "GLE", "S-CLASS"),
              // not the full chassis-code/year text — strip tokens that look like a chassis
              // code (a letter + 2-3 digits, e.g. W253, C292/W166, G05) but keep real model
              // designators that share the same shape (BMW X3/X4/X5 — only 1 digit).
              const shortModel=m.replace(/\([^)]*\)/g,"")
                .split(/\s+/).filter(Boolean)
                .filter(tok=>!/^[a-z]\d{2,3}(\/[a-z]\d{2,3})?$/i.test(tok))
                .join(" ").trim()||m;
              const wq=new URLSearchParams({q:`${part.make||""} ${shortModel}`.trim()}).toString();
              return (
                <span key={i} className="badge" style={{background:"var(--surface3)",color:"var(--text2)",fontSize:12,display:"inline-flex",alignItems:"center",gap:5,whiteSpace:"normal",maxWidth:"100%"}}>
                  {m}
                  <a href={`https://www.google.com/search?q=${gq}`} target="_blank" rel="noreferrer" title="Search on Google"
                    style={{color:"var(--blue)",textDecoration:"none",fontSize:11}} onClick={e=>e.stopPropagation()}>🔍</a>
                  <a href={`https://www.webuycars.co.za/buy-a-car?${wq}`} target="_blank" rel="noreferrer" title="Search on WeBuyCars"
                    style={{color:"var(--green)",textDecoration:"none",fontSize:11}} onClick={e=>e.stopPropagation()}>🚗</a>
                </span>
              );
              };
              return (<>
                {models.slice(0,LIMIT).map(chip)}
                {models.length>LIMIT&&(
                  <details style={{display:"contents"}}>
                    <summary style={{cursor:"pointer",fontSize:12,fontWeight:700,color:"var(--blue)",listStyle:"none"}}>+{models.length-LIMIT} more models</summary>
                    {models.slice(LIMIT).map((m,i)=>chip(m,i+LIMIT))}
                  </details>
                )}
              </>);
            })()}
            {part.year_range && <span className="badge" style={{background:"var(--surface3)",color:"var(--text3)",fontSize:11}}>{part.year_range}</span>}
          </div>
          <div style={{fontSize:11,color:"var(--text3)",marginTop:5}}>
            Use the search below to link vehicles — or go to Vehicle Management to add new models
          </div>
        </div>
        <div style={{display:"flex",flexDirection:"column",gap:6,flexShrink:0}}>
          {!expanded&&(
            <button className="btn btn-ghost btn-sm" style={{color:"var(--accent)",borderColor:"rgba(255,154,92,.35)",whiteSpace:"nowrap"}}
              onClick={()=>setExpanded(true)} title="Open in full screen">
              ⛶ Full Screen
            </button>
          )}
          {!supplierMode&&(
            <button className="btn btn-ghost btn-sm" style={{color:"var(--blue)",borderColor:"rgba(96,165,250,.3)",whiteSpace:"nowrap"}}
              onClick={()=>onGoVehicles&&onGoVehicles()}>
              🚗 Manage Vehicles →
            </button>
          )}
          {!supplierMode&&linked.length>0&&(
            <button className="btn btn-ghost btn-sm" style={{color:"var(--accent)",borderColor:"rgba(255,154,92,.35)",whiteSpace:"nowrap"}}
              disabled={hasChanges} title={hasChanges?"Save pending changes to this part's fitments first":"Copy this part's linked vehicles onto other parts"}
              onClick={()=>{setCopyOpen(true);setCopyDone(null);}}>
              📋 Copy Fits to Parts
            </button>
          )}
          {!supplierMode&&(
            <button className="btn btn-ghost btn-sm" style={{color:"var(--green)",borderColor:"rgba(52,211,153,.35)",whiteSpace:"nowrap"}}
              title="Paste scraped Spareto fitment data and match it against your Vehicles table"
              onClick={()=>{setMatchOpen(true);setMatchError("");}}>
              🔗 Match from Spareto
            </button>
          )}
        </div>
      </div>

      {/* ── Currently linked ── */}
      <div style={{marginBottom:8}}>
        <div style={{fontSize:11,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:".07em",marginBottom:(part?.oe_number&&!expanded)?5:0}}>
          ✅ Linked Vehicles ({linked.length})
        </div>
        {part?.oe_number&&!expanded&&(
          <div style={{display:"flex",gap:6}}>
            <select className="inp" style={{fontSize:12,color:"#e65c00"}}
              value="" onChange={e=>{if(e.target.value)window.open(`https://spareto.com/products?utf8=%E2%9C%93&keywords=${encodeURIComponent(e.target.value)}`,"_blank","noopener,noreferrer");}}>
              <option value="">🔍 Search on SpareTO…</option>
              {part.oe_number.split(/[\s,;]+/).filter(Boolean).map((tok,i)=>(
                <option key={i} value={tok}>{tok}</option>
              ))}
            </select>
            <select className="inp" style={{fontSize:12,color:"#1d4ed8"}}
              value="" onChange={e=>{if(e.target.value)window.open(`https://www.alibaba.com/trade/search?SearchText=${encodeURIComponent(e.target.value)}`,"_blank","noopener,noreferrer");}}>
              <option value="">🔍 Search on Alibaba…</option>
              {part.oe_number.split(/[\s,;]+/).filter(Boolean).map((tok,i)=>(
                <option key={i} value={tok}>{tok}</option>
              ))}
            </select>
          </div>
        )}
      </div>
      {linked.length === 0 && pending.size === 0 && (
        <div style={{textAlign:"center",padding:"16px 0",color:"var(--text3)",fontSize:13,marginBottom:8}}>
          🚗 No vehicles linked yet — select below to add
        </div>
      )}
      <div style={expanded
        ? {display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(300px,1fr))",gap:8,marginBottom:14}
        : {display:"flex",flexDirection:"column",gap:5,marginBottom:14}}>
        {linked.map(f => {
          const v = vehicles.find(vv => String(vv.id) === String(f.vehicle_id));
          if(!v) return null;
          const marked = toDelete.has(f.id);
          return (
            <div key={f.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,
              padding:"8px 12px",borderRadius:expanded?10:8,transition:"all .15s",
              background: marked ? "rgba(248,113,113,.08)" : "rgba(52,211,153,.08)",
              border: `1px solid ${marked ? "rgba(248,113,113,.3)" : "rgba(52,211,153,.2)"}`,
              boxShadow: expanded?"0 1px 3px rgba(0,0,0,.12)":"none",
              opacity: marked ? 0.6 : 1}}>
              <div style={{display:"flex",alignItems:"center",gap:10,minWidth:0}}>
                <VehicleThumb v={v}/>
                <div style={{minWidth:0}}>
                  {v.code&&<span style={{fontFamily:"DM Mono,monospace",fontSize:11,fontWeight:700,color:"var(--accent)",marginRight:6}}>{v.code}</span>}
                  <span style={{fontWeight:600,fontSize:13,textDecoration:marked?"line-through":"none"}}>{v.make} {v.model}</span>
                  <span style={{fontSize:11,fontWeight:700,color:"var(--green)",background:"rgba(52,211,153,.14)",padding:"2px 7px",borderRadius:6,marginLeft:8,whiteSpace:"nowrap"}}>{v.year_from}–{v.year_to||"now"}</span>
                  {v.variant&&<span style={{fontSize:11,color:"var(--text3)",marginLeft:6}}>{v.variant}</span>}
                  {v.engine&&<span style={{fontSize:11,color:"var(--blue)",marginLeft:6}}>🔧 {v.engine}</span>}
                </div>
              </div>
              <div style={{display:"flex",gap:4,flexShrink:0}}>
                {onSaveVehicle&&!marked&&(
                  <button className="btn btn-ghost btn-xs" title="Edit this vehicle" onClick={()=>{setLinkNewVehicle(false);setEditVehicle({...v});}}>✏️</button>
                )}
                <button className="btn btn-ghost btn-xs" style={{color:marked?"var(--green)":"var(--red)"}}
                  onClick={()=>toggleDelete(f.id)}>
                  {marked ? "↩ Undo" : "✕"}
                </button>
              </div>
            </div>
          );
        })}

        {/* Pending (selected but not saved yet) */}
        {[...pending].map(vid => {
          const v = vehicles.find(vv => String(vv.id) === vid);
          if(!v) return null;
          return (
            <div key={`p-${vid}`} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,
              padding:"8px 12px",borderRadius:expanded?10:8,
              boxShadow: expanded?"0 1px 3px rgba(0,0,0,.12)":"none",
              background:"rgba(255,154,92,.08)",border:"1px solid rgba(255,154,92,.3)"}}>
              <div style={{display:"flex",alignItems:"center",gap:10,minWidth:0}}>
                <VehicleThumb v={v}/>
                <div style={{minWidth:0}}>
                  <span style={{fontSize:11,color:"var(--accent)",fontWeight:700,marginRight:6}}>+ NEW</span>
                  <span style={{fontWeight:600,fontSize:13}}>{v.make} {v.model}</span>
                  <span style={{fontSize:11,fontWeight:700,color:"var(--green)",background:"rgba(52,211,153,.14)",padding:"2px 7px",borderRadius:6,marginLeft:8,whiteSpace:"nowrap"}}>{v.year_from}–{v.year_to||"now"}</span>
                  {v.variant&&<span style={{fontSize:11,color:"var(--text3)",marginLeft:6}}>{v.variant}</span>}
                  {v.engine&&<span style={{fontSize:11,color:"var(--blue)",marginLeft:6}}>🔧 {v.engine}</span>}
                </div>
              </div>
              <button className="btn btn-ghost btn-xs" style={{color:"var(--red)",flexShrink:0}}
                onClick={()=>toggle(vid)}>✕</button>
            </div>
          );
        })}
      </div>

      {/* ── SKU auto-match suggestion ── */}
      {skuMatches.length > 0 && (
        <div style={{marginBottom:14,padding:"10px 12px",background:"rgba(52,211,153,.07)",border:"1px solid rgba(52,211,153,.3)",borderRadius:9}}>
          <div style={{fontSize:11,fontWeight:700,color:"var(--green)",textTransform:"uppercase",letterSpacing:".07em",marginBottom:8}}>
            🎯 SKU prefix "{skuCode}" matches {skuMatches.length} vehicle{skuMatches.length!==1?"s":""}
          </div>
          <div style={expanded
            ? {display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(280px,1fr))",gap:6}
            : {display:"flex",flexDirection:"column",gap:5}}>
            {skuMatches.map(v => (
              <div key={v.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,
                padding:"7px 10px",borderRadius:expanded?9:7,
                boxShadow: expanded?"0 1px 3px rgba(0,0,0,.1)":"none",
                background:"rgba(52,211,153,.06)",border:"1px solid rgba(52,211,153,.15)"}}>
                <div style={{display:"flex",alignItems:"center",gap:10,minWidth:0}}>
                  <VehicleThumb v={v}/>
                  <div style={{fontSize:13,minWidth:0}}>
                    <span style={{fontFamily:"DM Mono,monospace",fontSize:11,fontWeight:700,color:"var(--accent)",marginRight:6}}>{v.code}</span>
                    <span style={{fontWeight:600}}>{v.make} {v.model}</span>
                    {v.variant&&<span style={{fontSize:11,color:"var(--text3)",marginLeft:6}}>{v.variant}</span>}
                    <span style={{fontSize:11,fontWeight:700,color:"var(--green)",background:"rgba(52,211,153,.14)",padding:"2px 7px",borderRadius:6,marginLeft:8,whiteSpace:"nowrap"}}>{v.year_from}–{v.year_to||"now"}</span>
                    {v.engine&&<span style={{fontSize:11,color:"var(--blue)",marginLeft:6}}>🔧 {v.engine}</span>}
                  </div>
                </div>
                <button className="btn btn-ghost btn-xs" style={{color:"var(--green)",borderColor:"rgba(52,211,153,.4)",flexShrink:0}}
                  onClick={()=>toggle(String(v.id))}>+ Add</button>
              </div>
            ))}
          </div>
          {skuMatches.length > 1 && (
            <button className="btn btn-ghost btn-sm" style={{marginTop:8,color:"var(--green)",borderColor:"rgba(52,211,153,.4)",width:"100%"}}
              onClick={()=>skuMatches.forEach(v=>toggle(String(v.id)))}>
              + Add All {skuMatches.length} Matches
            </button>
          )}
        </div>
      )}

      {/* ── Search & select ── */}
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
        <div style={{fontSize:11,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:".07em"}}>
          ➕ Select Vehicles to Link
        </div>
        <div style={{display:"flex",gap:6,alignItems:"center"}}>
          {searchMatched.length>0&&(<>
            <button className="btn btn-ghost btn-xs" style={{color:"var(--green)"}}
              onClick={()=>setPending(prev=>{const n=new Set(prev);searchMatched.slice(0,50).forEach(v=>n.add(String(v.id)));return n;})}
              title="Select every vehicle matching the current search">
              ☑ Select All
            </button>
            <button className="btn btn-ghost btn-xs" style={{color:"var(--red)"}}
              onClick={()=>setPending(prev=>{const n=new Set(prev);searchMatched.slice(0,50).forEach(v=>n.delete(String(v.id)));return n;})}
              title="Unselect every vehicle matching the current search">
              ☐ Unselect
            </button>
          </>)}
          {onRefreshVehicles&&(
            <button className="btn btn-ghost btn-xs" style={{color:"var(--blue)"}} disabled={refreshing}
              onClick={refreshVehicles} title="Reload vehicle list from the database">
              {refreshing ? "⏳ Refreshing…" : "🔄 Refresh"}
            </button>
          )}
        </div>
      </div>
      <div style={{position:"relative",marginBottom:10}}>
        <input className="inp" value={search} onChange={e=>setSearch(e.target.value)}
          placeholder="Search make, model, year, engine..."/>
        {search&&<button onClick={()=>setSearch("")}
          style={{position:"absolute",right:10,top:"50%",transform:"translateY(-50%)",
            background:"none",border:"none",cursor:"pointer",color:"var(--text3)",fontSize:16}}>✕</button>}
      </div>

      <div style={expanded
        ? {display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(300px,1fr))",gap:8,maxHeight:420,overflowY:"auto",marginBottom:14}
        : {display:"flex",flexDirection:"column",gap:5,maxHeight:220,overflowY:"auto",marginBottom:14}}>
        {filtered.slice(0,50).map(v => (
          <div key={v.id}
            onClick={()=>toggle(String(v.id))}
            style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,
              padding:"8px 12px",background:"var(--surface2)",borderRadius:expanded?10:8,
              border:"1px solid var(--border)",cursor:"pointer",
              boxShadow: expanded?"0 1px 3px rgba(0,0,0,.1)":"none",
              transition:"all .1s"}}
            onMouseEnter={e=>e.currentTarget.style.borderColor="var(--accent)"}
            onMouseLeave={e=>e.currentTarget.style.borderColor="var(--border)"}>
            <div style={{display:"flex",alignItems:"center",gap:10,minWidth:0}}>
              <VehicleThumb v={v}/>
              <div style={{minWidth:0}}>
                {v.code&&<span style={{fontFamily:"DM Mono,monospace",fontSize:11,fontWeight:700,color:"var(--accent)",marginRight:6}}>{v.code}</span>}
                <span style={{fontWeight:600,fontSize:13}}>{v.make} {v.model}</span>
                <span style={{fontSize:11,fontWeight:700,color:"var(--green)",background:"rgba(52,211,153,.14)",padding:"2px 7px",borderRadius:6,marginLeft:8,whiteSpace:"nowrap"}}>{v.year_from}–{v.year_to||"now"}</span>
                {v.variant&&<span style={{fontSize:11,color:"var(--text3)",marginLeft:6}}>{v.variant}</span>}
                {v.engine&&<span style={{fontSize:11,color:"var(--blue)",marginLeft:6}}>🔧 {v.engine}</span>}
              </div>
            </div>
            <span style={{fontSize:18,color:"var(--accent)",flexShrink:0}}>+</span>
          </div>
        ))}
        {filtered.length === 0 && search && (
          <div style={{textAlign:"center",padding:16,color:"var(--text3)",fontSize:13}}>
            No vehicles found
            {onSaveVehicle && !supplierMode && (
              <div style={{marginTop:10}}>
                <button className="btn btn-primary btn-sm"
                  onClick={()=>{
                    setLinkNewVehicle(true);
                    setEditVehicle({make:part.make||"", model:search.trim().toUpperCase()});
                  }}>
                  ➕ Add "{search.trim()}" as New Vehicle &amp; Link
                </button>
              </div>
            )}
          </div>
        )}
        {filtered.length === 0 && !search && linked.length > 0 && (
          <div style={{textAlign:"center",padding:16,color:"var(--green)",fontSize:13}}>✅ All vehicles linked!</div>
        )}
      </div>

      {/* ── Save button — only show if changes pending ── */}
      {hasChanges && (
        <button className="btn btn-primary" style={{width:"100%",padding:"10px 0",fontWeight:700}}
          onClick={saveAll} disabled={saving}>
          {saving
            ? "⏳ Saving..."
            : `💾 Save Changes (${pending.size > 0 ? `+${pending.size}` : ""}${toDelete.size > 0 ? ` −${toDelete.size}` : ""})`}
        </button>
      )}
    </>
  );

  const closeExpanded=()=>{ setExpanded(false); onClose&&onClose(); };
  const vehicleEditOverlay = editVehicle && onSaveVehicle && (
    <ErrorBoundary name="VehicleModal">
      <VehicleModal vehicle={editVehicle} parts={allParts}
        onSave={async(data)=>{
          const saved = await onSaveVehicle(data);
          const shouldLink = linkNewVehicle;
          setEditVehicle(null);
          setLinkNewVehicle(false);
          await refreshVehicles();
          if(shouldLink && saved?.id){
            try{ await onAdd(part.id, saved.id); }
            catch(e){ alert(`❌ Vehicle saved but failed to link it to this part: ${e.message||e}`); }
          }
        }}
        onClose={()=>{setEditVehicle(null);setLinkNewVehicle(false);}} t={t}/>
    </ErrorBoundary>
  );
  if(expanded) return (
    <Overlay onClose={closeExpanded} maxWidth="1100px">
      <MHead title={`🔗 Vehicle Fits — ${part.sku||""}`} sub={part.name} onClose={closeExpanded}/>
      {body}
      {vehicleEditOverlay}
    </Overlay>
  );

  return <div>{body}{vehicleEditOverlay}</div>;
}

// ═══════════════════════════════════════════════════════════════
// VEHICLE SEARCH BAR — in Shop for customers
// ═══════════════════════════════════════════════════════════════
// onFilter   — fitment-based filter (shop/POS): passes a Set of part IDs
// onVehicleChange — direct make/model filter (inventory): passes {make, model}
export function VehicleSearchBar({vehicles, partFitments, parts, onFilter, onVehicleChange, onSelection, onAddPart, t, initialMake="", initialModel="", vin="", engineNo="", reg="", user=null, currentBranch=null, compact=false}) {
  const [selMake,  setSelMake]  = useState(initialMake);
  const [selModel, setSelModel] = useState(initialModel);
  const [makeInput,  setMakeInput]  = useState(initialMake);
  const [modelInput, setModelInput] = useState("");
  const [active,   setActive]   = useState(false);
  const [lightbox, setLightbox] = useState(null); // {photos:[{url,label}], idx}
  const _vsbId = useRef(`vsb_${Math.random().toString(36).slice(2)}`).current;
  const [reqOpen,   setReqOpen]   = useState(false);
  const [reqSaving, setReqSaving] = useState(false);
  const [reqDone,   setReqDone]   = useState(false);
  const [reqForm,   setReqForm]   = useState({make:"",model:"",year_from:"",year_to:"",vin:"",engine_no:"",reg:"",notes:""});

  // Auto-apply filter when pre-populated from vehicle management
  useEffect(()=>{
    if(initialMake && vehicles.length > 0){
      applyFilter(initialMake, initialModel);
      if(initialModel){
        const opt=modelOpts.find(o=>o.val===initialModel);
        setModelInput(opt?opt.label:initialModel);
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[vehicles.length > 0]);


  // Always derive makes/models from the vehicles table (clean data with codes)
  const makes = [...new Set(vehicles.map(v => v.make).filter(Boolean))].sort();
  const models = (() => {
    const filtered = vehicles.filter(v => !selMake || v.make === selMake);
    // Deduplicate by code (if present) or model name — keeps each generation separate
    const map = {};
    for (const v of filtered) {
      const key = v.code ? `code:${v.code}` : `model:${v.model}`;
      if (!map[key]) map[key] = { model: v.model, yearFrom: v.year_from, yearTo: v.year_to, code: v.code||"" };
      else {
        if (v.year_from && (!map[key].yearFrom || v.year_from < map[key].yearFrom)) map[key].yearFrom = v.year_from;
        if (!v.year_to || !map[key].yearTo || v.year_to > map[key].yearTo) map[key].yearTo = v.year_to;
      }
    }
    return Object.values(map).sort((a,b)=>(a.code||a.model).localeCompare(b.code||b.model));
  })();

  const applyFilter = (make, model, extraFitmentRows=[]) => {
    if (!make) {
      if(onFilter) onFilter(null);
      if(onVehicleChange) onVehicleChange(null);
      if(onSelection) onSelection(null);
      setActive(false);
      return null;
    }
    // Code-first: if any vehicles have this exact code, use only those.
    // Fall back to model-name matching only for vehicles with no code.
    // This prevents a vehicle with code=HD45A and model=HD45F being included when selecting code HD45F.
    const matchVehicles = !model
      ? vehicles.filter(v => v.make === make)
      : (() => {
          const byCode = vehicles.filter(v => v.make === make && v.code === model);
          return byCode.length > 0
            ? byCode
            : vehicles.filter(v => v.make === make && v.model === model);
        })();

    // Tell the Shop which exact vehicle(s) are selected (only when a specific model/code is picked) — it uses
    // this for the admin "Unlink from this vehicle" shortcut on each part card.
    if(onSelection) onSelection(model ? { make, model, vehicles: matchVehicles } : null);

    // 1. Fitment-linked part IDs (part_fitments table)
    const vehicleIds = new Set(matchVehicles.map(v => String(v.id)));
    const fitmentIds = new Set(
      [...partFitments, ...extraFitmentRows].filter(f => vehicleIds.has(String(f.vehicle_id))).map(f => String(f.part_id))
    );

    // 2. Code/SKU prefix matched part IDs
    const codes = new Set(matchVehicles.map(v => v.code).filter(Boolean));
    const codeIds = new Set(
      (parts||[]).filter(p => {
        if(!codes.size) return false;
        const sku=(p.sku||"").toUpperCase();
        const mod=(p.model||"").toUpperCase();
        return [...codes].some(c=>{
          const cu=c.toUpperCase();
          return sku.startsWith(cu+"-")||sku.startsWith(cu+" ")||sku===cu||mod.includes("["+cu+"]")||mod.includes(cu);
        });
      }).map(p=>String(p.id))
    );

    // 3. Part's own make/model fields match the vehicle (e.g. part tagged make=TOYOTA, model=COROLLA)
    const makeUp = make.toUpperCase();
    const vehicleModelNames = [...new Set(matchVehicles.map(v=>v.model).filter(Boolean))].map(m=>m.toUpperCase());
    const makeModelIds = new Set(
      (parts||[]).filter(p=>{
        if((p.make||"").toUpperCase() !== makeUp) return false;
        const pmod=(p.model||"").toUpperCase().trim();
        if(!pmod) return false;
        // When a specific vehicle code is selected, exact match only.
        // Substring matching causes cross-contamination between similar models:
        // "XV".includes("XV") and "XV 2.0 CVT".includes("XV") are both true,
        // so SB47A and SB47B would bleed into each other via vm.includes(pmod).
        if(model) return vehicleModelNames.some(vm=>pmod===vm);
        // For make-only queries (no code), allow broader matching so a general
        // part (model="XV") still shows when browsing all Subaru variants.
        return vehicleModelNames.some(vm=>pmod===vm||vm.includes(pmod)||pmod.includes(vm));
      }).map(p=>String(p.id))
    );

    // Union of all three strategies
    const allIds = new Set([...fitmentIds, ...codeIds, ...makeModelIds]);

    if(onVehicleChange){
      // Always pass a Set so the filter stays active; empty Set (sentinel) = 0 results, not "show all"
      onVehicleChange(allIds.size > 0 ? allIds : new Set(["__none__"]));
    } else if(onFilter){
      // Shop mode — empty sentinel when nothing matches
      onFilter(allIds.size > 0 ? allIds : new Set(["__none__"]));
    }
    setActive(true);
    // Refetch fitments for just this vehicle from the DB — the `partFitments` prop is
    // a snapshot loaded once at app start, so a fitment added since then (from another
    // device/session, e.g. a phone that's been open for a while) stays invisible here
    // otherwise. Scoped to these vehicle ids only, so it's a tiny request, not a
    // full-table reload — matters on mobile data.
    if(vehicleIds.size>0 && extraFitmentRows.length===0){
      api.fresh("part_fitments",`vehicle_id=in.(${[...vehicleIds].join(",")})&select=part_id,vehicle_id`).then(fresh=>{
        if(!Array.isArray(fresh)||fresh.length===0) return;
        const known=new Set(partFitments.filter(f=>vehicleIds.has(String(f.vehicle_id))).map(f=>`${f.part_id}|${f.vehicle_id}`));
        const isNew=fresh.some(f=>!known.has(`${f.part_id}|${f.vehicle_id}`));
        if(isNew) applyFilter(make, model, fresh);
      }).catch(()=>{});
    }
    return allIds;
  };

  const clear = () => {
    setSelMake(""); setSelModel(""); setMakeInput(""); setModelInput("");
    if(onFilter) onFilter(null);
    if(onVehicleChange) onVehicleChange(null);
    if(onSelection) onSelection(null);
    setActive(false);
    setReqOpen(false); setReqDone(false);
  };

  // Build model display options (label → code/model value)
  const modelOpts = models.map(({model, yearFrom, yearTo, code})=>{
    const val = code||model;
    const yf = parseInt(yearFrom)>1900 ? String(parseInt(yearFrom)) : "";
    const yt = parseInt(yearTo)>1900 ? String(parseInt(yearTo)) : "";
    const yr = yf ? ` (${yf}–${yt||"present"})` : "";
    return { val, label:`${code?`[${code}] `:""}${model}${yr}` };
  });
  const modelLabelToVal = Object.fromEntries(modelOpts.map(o=>[o.label, o.val]));

  return (
    <div className={compact?"vsb-compact":undefined} style={{marginBottom:compact?10:14,padding:compact?"8px 10px":"12px 14px",
      background: active ? "rgba(96,165,250,.08)" : "var(--surface2)",
      borderRadius:12,border:`1px solid ${active?"rgba(96,165,250,.3)":"var(--border)"}`,
      transition:"all .2s"}}>
      {!compact&&<div style={{fontSize:12,fontWeight:700,color:"var(--text3)",marginBottom:8,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
        <span>🚗 {t.findByVehicle||"Find parts for my car"}</span>
        {active && <button className="btn btn-ghost btn-xs" style={{color:"var(--red)"}} onClick={clear}>✕ Clear</button>}
      </div>}
      <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
        {compact&&<span style={{fontSize:12,fontWeight:700,color:"var(--text3)",whiteSpace:"nowrap"}}>🚗 {t.findByVehicle||"Find by vehicle"}</span>}
        {/* Make — searchable datalist */}
        <datalist id={`${_vsbId}_makes`}>{makes.map(m=><option key={m} value={m}/>)}</datalist>
        <input className="inp" list={`${_vsbId}_makes`} value={makeInput}
          placeholder={t.selectMake||"Type make…"}
          style={{flex:compact?"1 1 100px":"1 1 120px",minWidth:100}}
          onChange={e=>{
            const v=e.target.value;
            setMakeInput(v);
            if(makes.includes(v)){
              setSelMake(v); setSelModel(""); setModelInput("");
              applyFilter(v,"");
            } else if(!v){
              setSelMake(""); setSelModel(""); setModelInput("");
              if(onFilter) onFilter(null);
              if(onVehicleChange) onVehicleChange(null);
              setActive(false);
            }
          }}/>

        {/* Model — searchable datalist with clear button */}
        <datalist id={`${_vsbId}_models`}>{modelOpts.map(o=><option key={o.val} value={o.label}/>)}</datalist>
        <div style={{position:"relative",flex:compact?"1 1 140px":"2 1 200px",minWidth:140}}>
          <input className="inp" list={`${_vsbId}_models`} value={modelInput}
            placeholder={selMake ? (t.selectModel||"Type model…") : "—"}
            disabled={!selMake}
            style={{width:"100%",paddingRight:modelInput?30:10}}
            onChange={e=>{
              const v=e.target.value;
              setModelInput(v);
              const code=modelLabelToVal[v];
              if(code!==undefined){
                setSelModel(code);
                applyFilter(selMake, code);
              } else if(!v){
                setSelModel("");
                applyFilter(selMake,"");
              }
            }}/>
          {modelInput&&(
            <button onClick={()=>{ setModelInput(""); setSelModel(""); applyFilter(selMake,""); }}
              style={{position:"absolute",right:8,top:"50%",transform:"translateY(-50%)",
                background:"none",border:"none",cursor:"pointer",color:"var(--text3)",
                fontSize:15,lineHeight:1,padding:2}}>✕</button>
          )}
        </div>
        {compact&&active&&<button className="btn btn-ghost btn-xs" style={{color:"var(--red)"}} onClick={clear}>✕ Clear</button>}
      </div>

      {/* Make not in database hint */}
      {makeInput.length>=2&&!active&&!makes.find(m=>m.toLowerCase()===makeInput.toLowerCase())&&!reqDone&&(
        <div style={{marginTop:8,fontSize:12,color:"var(--text3)",display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
          <span>Make "{makeInput}" not in database.</span>
          {!reqOpen&&<button className="btn btn-ghost btn-xs" onClick={()=>{setReqOpen(true);setReqForm({make:makeInput.toUpperCase(),model:modelInput.toUpperCase(),year_from:"",year_to:"",vin,engine_no:engineNo,reg,notes:""});}}>+ Request this vehicle</button>}
        </div>
      )}

      {/* Vehicle photos + result info */}
      {active && (()=>{
        const matchV = !selModel
          ? vehicles.filter(v=>v.make===selMake)
          : (() => {
              const byCode = vehicles.filter(v=>v.make===selMake&&v.code===selModel);
              return byCode.length>0 ? byCode : vehicles.filter(v=>v.make===selMake&&v.model===selModel);
            })();
        const variants = [...new Set(matchV.map(v=>v.variant).filter(Boolean))];
        const variantLabel = variants.length === 1 ? variants[0] : "";
        const codes = [...new Set(matchV.map(v=>v.code).filter(Boolean))];
        const codeLabel = codes.length === 1 ? codes[0] : codes.length > 1 ? codes.join("/") : "";
        const photos = matchV.find(v=>v.photo_front||v.photo_rear||v.photo_side) || matchV[0];
        if(matchV.length===0) return (
          <div style={{marginTop:10,textAlign:"center",padding:"8px 0"}}>
            <div style={{fontSize:12,color:"var(--text3)",marginBottom:8}}>"{selMake}{selModel?` · ${selModel}`:""}" not found in database</div>
            {!reqOpen&&!reqDone&&<button className="btn btn-ghost btn-sm" onClick={()=>{setReqOpen(true);setReqForm({make:selMake,model:selModel||modelInput,year_from:"",year_to:"",vin,engine_no:engineNo,reg,notes:""});}}> + Request this vehicle</button>}
            {reqDone&&<div style={{fontSize:12,color:"var(--green)",fontWeight:600,marginTop:4}}>✅ Request sent</div>}
          </div>
        );
        return (
          <div style={{marginTop:10}}>
            {/* 3 photos side by side — only when model is selected */}
            {selModel&&photos&&(photos.photo_front||photos.photo_rear||photos.photo_side)&&(
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:6,marginBottom:10}}>
                {[
                  {url:photos.photo_front, label:"Front"},
                  {url:photos.photo_rear,  label:"Rear"},
                  {url:photos.photo_side,  label:"Side"},
                ].map(({url,label})=>(
                  <div key={label} style={{position:"relative",borderRadius:8,overflow:"hidden",
                    background:"var(--surface3)",height:195}}>
                    {url
                      ? <DriveImg url={url} alt={label}
                          style={{width:"100%",height:"100%",objectFit:"contain",cursor:"zoom-in"}}
                          onClick={()=>{
                            const all=[
                              {url:photos.photo_front,label:"Front"},
                              {url:photos.photo_rear, label:"Rear"},
                              {url:photos.photo_side, label:"Side"},
                            ].filter(p=>p.url);
                            setLightbox({photos:all, idx:all.findIndex(p=>p.url===url&&p.label===label)||0});
                          }}/>
                      : <div style={{width:"100%",height:"100%",display:"flex",alignItems:"center",
                          justifyContent:"center",color:"var(--text3)",fontSize:11}}>No photo</div>}
                    <div style={{position:"absolute",bottom:0,left:0,right:0,
                      background:"rgba(0,0,0,.5)",color:"#fff",fontSize:10,
                      textAlign:"center",padding:"2px 0",fontWeight:600}}>{label}</div>
                  </div>
                ))}
              </div>
            )}
            <div style={{fontSize:12,color:"var(--blue)",fontWeight:600,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
              <span>🔍 {codeLabel ? `${codeLabel} · ` : ""}{selMake} {selModel}{variantLabel ? ` ${variantLabel}` : ""}</span>
              <div style={{display:"flex",gap:6,alignItems:"center"}}>
                {onAddPart&&<button className="btn btn-primary btn-xs" onClick={()=>{
                  const ids=vehicles.filter(v=>v.make===selMake&&(!selModel||v.code===selModel||v.model===selModel)).map(v=>v.id);
                  onAddPart(ids);
                }}>+ Add Part</button>}
                <button className="btn btn-ghost btn-xs" style={{color:"var(--text3)"}} onClick={clear}>✕ Show all parts</button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Vehicle request form */}
      {reqDone&&<div style={{marginTop:8,padding:"8px 12px",background:"rgba(34,197,94,.08)",border:"1px solid rgba(34,197,94,.25)",borderRadius:8,fontSize:12,color:"var(--green)",fontWeight:600}}>✅ Vehicle request sent — admin will add it shortly.</div>}
      {reqOpen&&(
        <div style={{marginTop:10,background:"rgba(99,102,241,.06)",border:"1px solid rgba(99,102,241,.25)",borderRadius:10,padding:"12px 14px"}}>
          <div style={{fontWeight:700,fontSize:13,marginBottom:10,color:"var(--accent)"}}>🚗 Request New Vehicle</div>
          <div style={{display:"flex",gap:8,marginBottom:8,flexWrap:"wrap"}}>
            <input className="inp" placeholder="Make *" value={reqForm.make} onChange={e=>setReqForm(p=>({...p,make:e.target.value.toUpperCase()}))} style={{flex:"1 1 100px",textTransform:"uppercase"}}/>
            <input className="inp" placeholder="Model *" value={reqForm.model} onChange={e=>setReqForm(p=>({...p,model:e.target.value.toUpperCase()}))} style={{flex:"1 1 100px",textTransform:"uppercase"}}/>
          </div>
          <div style={{display:"flex",gap:8,marginBottom:8}}>
            <input className="inp" placeholder="Year from *" type="number" value={reqForm.year_from} onChange={e=>setReqForm(p=>({...p,year_from:e.target.value}))} style={{flex:1}}/>
            <input className="inp" placeholder="Year to" type="number" value={reqForm.year_to} onChange={e=>setReqForm(p=>({...p,year_to:e.target.value}))} style={{flex:1}}/>
          </div>
          <div style={{display:"flex",gap:8,marginBottom:8,flexWrap:"wrap"}}>
            <input className="inp" placeholder="VIN" value={reqForm.vin} onChange={e=>setReqForm(p=>({...p,vin:e.target.value.toUpperCase()}))} style={{flex:"2 1 120px",fontFamily:"monospace",textTransform:"uppercase"}}/>
            <input className="inp" placeholder="Engine No" value={reqForm.engine_no} onChange={e=>setReqForm(p=>({...p,engine_no:e.target.value.toUpperCase()}))} style={{flex:"1 1 80px",fontFamily:"monospace",textTransform:"uppercase"}}/>
            <input className="inp" placeholder="Reg" value={reqForm.reg} onChange={e=>setReqForm(p=>({...p,reg:e.target.value.toUpperCase()}))} style={{flex:"1 1 70px",textTransform:"uppercase"}}/>
          </div>
          <input className="inp" placeholder="Notes (optional)" value={reqForm.notes} onChange={e=>setReqForm(p=>({...p,notes:e.target.value}))} style={{marginBottom:10}}/>
          <div style={{display:"flex",gap:8}}>
            <button className="btn btn-primary btn-sm" disabled={reqSaving||!reqForm.make.trim()||!reqForm.model.trim()||!reqForm.year_from} onClick={async()=>{
              setReqSaving(true);
              try{
                await api.insert("vehicle_requests",{
                  make:reqForm.make.trim(),model:reqForm.model.trim(),
                  year_from:reqForm.year_from?+reqForm.year_from:null,
                  year_to:reqForm.year_to?+reqForm.year_to:null,
                  vin:reqForm.vin||null,engine_no:reqForm.engine_no||null,reg:reqForm.reg||null,
                  notes:reqForm.notes||null,
                  status:"pending",requested_by:user?.id||null,branch_id:currentBranch?.id||null,
                });
                setReqDone(true);setReqOpen(false);
              }catch{}finally{setReqSaving(false);}
            }}>{reqSaving?"Sending…":"Send Request"}</button>
            <button className="btn btn-ghost btn-sm" onClick={()=>setReqOpen(false)}>Cancel</button>
          </div>
        </div>
      )}

      {/* Lightbox */}
      {lightbox&&(
        <div onClick={()=>setLightbox(null)}
          style={{position:"fixed",inset:0,zIndex:9999,background:"rgba(0,0,0,.92)",display:"flex",alignItems:"center",justifyContent:"center",cursor:"zoom-out"}}>
          <div onClick={e=>e.stopPropagation()} style={{position:"relative",maxWidth:"92vw",maxHeight:"90vh",display:"flex",flexDirection:"column",alignItems:"center",gap:10}}>
            <img src={toImgUrl(lightbox.photos[lightbox.idx].url)} alt={lightbox.photos[lightbox.idx].label}
              style={{width:"92vw",height:"74vh",objectFit:"contain",borderRadius:10,boxShadow:"0 8px 48px rgba(0,0,0,.6)"}}/>
            <div style={{color:"#fff",fontWeight:700,fontSize:15,letterSpacing:".05em"}}>{lightbox.photos[lightbox.idx].label}</div>
            {lightbox.photos.length>1&&(
              <div style={{display:"flex",gap:10}}>
                {lightbox.photos.map((p,i)=>(
                  <button key={p.label} onClick={()=>setLightbox(lb=>({...lb,idx:i}))}
                    style={{border:`2px solid ${i===lightbox.idx?"#fff":"rgba(255,255,255,.3)"}`,borderRadius:8,overflow:"hidden",
                      padding:0,cursor:"pointer",background:"none",opacity:i===lightbox.idx?1:.6,transition:"all .15s"}}>
                    <img src={toImgUrl(p.url)} alt={p.label} style={{width:80,height:54,objectFit:"cover",display:"block"}}/>
                  </button>
                ))}
              </div>
            )}
            <button onClick={()=>setLightbox(null)}
              style={{position:"absolute",top:-12,right:-12,background:"rgba(255,255,255,.15)",border:"none",borderRadius:"50%",
                width:32,height:32,fontSize:18,color:"#fff",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center"}}>✕</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// VEHICLES MANAGEMENT PAGE  — drill-down: Makes → Models
// ═══════════════════════════════════════════════════════════════
export function VehiclesPage({vehicles, partFitments, parts=[], workshopJobs=[], onSave, onDelete, onViewInShop, onViewJobs, onAddPart, onLinkPart, onLinkPartsBulk, onRefreshVehicles, onShiftCodes, t, jumpMake=null, jumpModel=null, jumpSearch=""}) {
  const [refreshing, setRefreshing] = useState(false);
  const [inserting, setInserting] = useState(null); // vehicle id currently being shifted for insert
  const [linkPartFor, setLinkPartFor] = useState(null); // vehicle being linked to an existing part
  const [linkSearch,  setLinkSearch]  = useState("");
  const [linkingId,   setLinkingId]   = useState(null); // part id currently being linked (spinner)
  const [linkTargets, setLinkTargets] = useState(()=>new Set()); // vehicle ids a Link Part action applies to (current + ticked siblings)
  const [linkPicked,  setLinkPicked]  = useState(()=>new Set()); // part ids ticked in the Link Part list
  const [copyFor,     setCopyFor]     = useState(null);  // target vehicle of "Copy parts from…"
  const [copySrc,     setCopySrc]     = useState(null);  // chosen source vehicle
  const [copyPicked,  setCopyPicked]  = useState(()=>new Set());
  const [copySearch,  setCopySearch]  = useState("");
  const [bulkBusy,    setBulkBusy]    = useState(false);
  const [selMake, setSelMake] = useState(jumpMake);  // null = makes level
  const [search,  setSearch]  = useState(jumpSearch);
  const [searchD, setSearchD] = useState(jumpSearch);
  const [highlightModel, setHighlightModel] = useState(jumpModel);
  const [wikiOpenId, setWikiOpenId] = useState(null); // vehicle id whose wiki summary is expanded inline
  const [bulkOpen,    setBulkOpen]    = useState(false); // "Bulk Add from Research" overlay
  const [bulkPaste,   setBulkPaste]   = useState("");
  const [bulkError,   setBulkError]   = useState("");
  const [bulkRows,    setBulkRows]    = useState(null); // parsed+editable review rows, null = not yet parsed
  const [bulkChecked, setBulkChecked] = useState(new Set());
  const [bulkSaving,  setBulkSaving]  = useState(false);
  const [bulkDone,    setBulkDone]    = useState(null); // {count}

  useEffect(()=>{ if(jumpMake) setSelMake(jumpMake); },[jumpMake]);
  useEffect(()=>{ setHighlightModel(jumpModel); },[jumpModel]);
  useEffect(()=>{ if(jumpSearch) setSearch(jumpSearch); },[jumpSearch]);
  const [editV,   setEditV]   = useState(null);

  useEffect(()=>{
    if(!jumpModel || !jumpMake) return;
    const match = vehicles.find(v=>
      v.make.toUpperCase()===jumpMake.toUpperCase() &&
      v.model.toUpperCase()===jumpModel.toUpperCase()
    );
    if(match) setEditV({...match});
  },[jumpModel, jumpMake, vehicles]);
  const [lightbox, setLightbox] = useState(null); // {urls,labels,idx}

  useEffect(()=>{
    const t=setTimeout(()=>setSearchD(search),300);
    return()=>clearTimeout(t);
  },[search]);

  const fitCount = (vid) => partFitments.filter(f=>String(f.vehicle_id)===String(vid)).length;

  // Same "family" = same make + code without its trailing letter (BM091A/B/C/D -> BM091): the variants of one
  // generation, which share most of their parts.
  const familyKey = (v) => { const m=/^(.*\d)[A-Za-z]$/.exec(v.code||""); return m?`${v.make}|${m[1].toUpperCase()}`:null; };
  const siblingsOf = (v) => { const k=familyKey(v); return k?vehicles.filter(x=>String(x.id)!==String(v.id)&&familyKey(x)===k):[]; };
  const partsById = useMemo(()=>new Map(parts.map(p=>[String(p.id),p])),[parts]);
  const fitsByVehicle = useMemo(()=>{
    const m=new Map();
    partFitments.forEach(f=>{ const k=String(f.vehicle_id); if(!m.has(k)) m.set(k,new Set()); m.get(k).add(String(f.part_id)); });
    return m;
  },[partFitments]);
  const linkBulk = async (pairs) => {
    if(!pairs.length) return 0;
    if(onLinkPartsBulk) return onLinkPartsBulk(pairs);
    for(const pr of pairs) await onLinkPart(pr.part_id, pr.vehicle_id); // fallback: one at a time
    return pairs.length;
  };
  const openLink = (v) => { setLinkPartFor(v); setLinkSearch(""); setLinkPicked(new Set()); setLinkTargets(new Set([String(v.id),...siblingsOf(v).map(x=>String(x.id))])); };
  const openCopy = (v) => { setCopyFor(v); setCopySrc(null); setCopySearch(""); setCopyPicked(new Set()); };

  // ── Bulk Add from Research — the code system this catalog actually uses (learned
  // the hard way this session): code = [make's short prefix][real chassis number][letter],
  // e.g. BZ167=W167/C167 GLE, BZ206=W206 C-Class, BZ172=R172 SLK/SLC. Letters are assigned
  // sequentially within one chassis number and NEVER auto-overflow into a new number —
  // that collided with an unrelated model (BZ028 was already W208 CLK) earlier this session.
  const existingCodesSet = useMemo(()=> new Set(vehicles.map(v=>(v.code||"").toUpperCase()).filter(Boolean)), [vehicles]);
  const makeCodePrefix = useMemo(()=>{
    if(!selMake) return "";
    const counts = {};
    for(const v of vehicles){
      if(v.make!==selMake || !v.code) continue;
      const m = v.code.toUpperCase().match(/^[A-Z]+/);
      if(m) counts[m[0]] = (counts[m[0]]||0)+1;
    }
    return Object.entries(counts).sort((a,b)=>b[1]-a[1])[0]?.[0] || "";
  },[vehicles, selMake]);

  // ── Job-card count per vehicle — workshop_jobs stores make/model as free text
  // typed by mechanics (or, sometimes, the catalog code itself), not a vehicle_id
  // foreign key, so match it against this Vehicles table the same way the
  // Spareto matcher does: exact code match first, then chunk-based fuzzy text
  // match (so "320i f30" / "F30 320I" / "F30" all resolve to the same row).
  const jobIdsByVehicleId = useMemo(()=>{
    const map = {};
    for (const j of workshopJobs) {
      const jm = (j.vehicle_make||"").trim();
      if (!jm) continue;
      const candidates = vehicles.filter(v => _sqSquash(v.make) === _sqSquash(jm));
      if (!candidates.length) continue;
      let best = candidates.find(v => v.code && _sqSquash(v.code) === _sqSquash(j.vehicle_model));
      if (!best) {
        const entry = { make: jm, label: j.vehicle_model, year_from: j.vehicle_year, year_to: j.vehicle_year };
        const scored = candidates
          .map(v => ({ v, ...scoreVehicleMatch(v, entry) }))
          .filter(x => x.score > 0)
          .sort((a, b) => b.score - a.score);
        if (scored[0]?.full) best = scored[0].v;
      }
      if (best) (map[best.id] ||= []).push(j.id);
    }
    return map;
  },[vehicles, workshopJobs]);
  const jobCountByVehicleId = useMemo(()=>{
    const counts = {};
    for (const [vid, ids] of Object.entries(jobIdsByVehicleId)) counts[vid] = ids.length;
    return counts;
  }, [jobIdsByVehicleId]);
  const jobCount = (vid) => jobCountByVehicleId[vid] || 0;

  // ── Level 1: makes summary ── only computed when at top level or data changes
  const makeStats = useMemo(()=>{
    if(selMake!==null) return [];
    const vIds = new Set(vehicles.map(v=>String(v.id)));
    const fitByVehicle = {};
    for(const f of partFitments){ const k=String(f.vehicle_id); fitByVehicle[k]=(fitByVehicle[k]||0)+1; }
    return [...new Set(vehicles.map(v=>v.make))].sort().map(make=>{
      const mvs = vehicles.filter(v=>v.make===make);
      const links = mvs.reduce((n,v)=>(fitByVehicle[String(v.id)]||0)+n,0);
      return { make, count: mvs.length, links };
    });
  },[vehicles, partFitments, selMake]);

  // ── Level 2: models for selected make (with optional search) ─
  const inMake = useMemo(()=>
    selMake!==null ? vehicles.filter(v=>v.make===selMake) : []
  ,[vehicles, selMake]);

  const filtered = useMemo(()=>
    inMake.filter(v=>{
      if(!searchD.trim()) return true;
      const s=searchD.toLowerCase();
      return `${v.model} ${v.variant||""} ${v.code||""} ${v.engine||""} ${v.year_from||""} ${v.year_to||""}`.toLowerCase().includes(s);
    }).sort((a,b)=>(a.code||"￿").localeCompare(b.code||"￿")||(a.model||"").localeCompare(b.model||""))
  ,[inMake, searchD]);

  const nextCodeFromList = (vList, make) => {
    const codes = vList.map(v=>(v.code||'').toUpperCase()).filter(Boolean).sort();
    if (!codes.length) {
      const prefix = (make||'').replace(/\s+/g,'').slice(0,2).toUpperCase() || 'XX';
      return prefix + '001A';
    }
    const last = codes[codes.length-1];
    const prefix = last.slice(0,2);
    const lastChar = last.slice(-1);
    if (lastChar >= 'A' && lastChar < 'Z') return last.slice(0,-1) + String.fromCharCode(lastChar.charCodeAt(0)+1);
    const num = parseInt(last.slice(2,-1),10)||1;
    return prefix + String(num+1).padStart(3,'0') + 'A';
  };
  // "Save & Add Next" continues the SAME chassis-number cluster (e.g. BM011C → BM011D),
  // not the make's next number overall — the common bulk-add case is entering several
  // trims/variants of the model you just saved, one after another.
  const nextCodeLetter = (code) => {
    const c = (code||'').toUpperCase();
    const m = c.match(/^([A-Z]+\d+)([A-Z])$/);
    if (!m) return c;
    const [, base, letter] = m;
    return letter < 'Z' ? base + String.fromCharCode(letter.charCodeAt(0)+1) : c;
  };
  // When search is active, base the new code on the visible filtered group.
  // When a model is provided, try each word of it against existing models
  // (e.g. "G02 X4 LCI" → no G02 group, but "X4" matches the X4 group → BM074D).
  const nextCodeForMake = (make, model) => {
    const pool = search.trim() && filtered.length ? filtered : inMake.length ? inMake : vehicles.filter(v=>v.make===make);
    if (model) {
      const tokens = model.toUpperCase().split(/[\s\/\(\)]+/).filter(tk=>tk.length>=2);
      for (const token of tokens) {
        const group = pool.filter(v=>{
          if (!v.code) return false;
          const m = (v.model||'').toUpperCase();
          return m.startsWith(token) || m.split(/[\s\/\(\)]+/).includes(token);
        });
        if (group.length > 0) return nextCodeFromList(group, make);
      }
    }
    return nextCodeFromList(pool, make);
  };

  const newVehicleDefaults = { make: selMake!==null?selMake:"GWM", model:"", code: nextCodeForMake(selMake!==null?selMake:"GWM"), year_from:"", year_to:"", engine:"", variant:"" };

  // Vehicle Wiki — a free-text reference note (generation history, chassis codes,
  // engine options, known issues) shared across every code/generation of the same
  // make+model, so it only has to be written once and then carries forward.
  const wikiForModel = (make, model) => {
    if (!make || !model) return "";
    const match = vehicles.find(v =>
      (v.make||"").toUpperCase()===make.toUpperCase() &&
      (v.model||"").toUpperCase()===model.toUpperCase() &&
      v.wiki_summary
    );
    return match ? match.wiki_summary : "";
  };

  // Increment a code's trailing letter (A→B…Y→Z), wrapping to the next number + "A" past Z.
  const incrementCode = (code) => {
    if (!code) return code;
    const lastChar = code.slice(-1);
    if (lastChar >= 'A' && lastChar < 'Z') return code.slice(0,-1) + String.fromCharCode(lastChar.charCodeAt(0)+1);
    const prefix = code.slice(0,2);
    const num = parseInt(code.slice(2,-1),10)||1;
    return prefix + String(num+1).padStart(3,'0') + 'A';
  };

  // Insert a new vehicle before `target` in the code-sorted list: shift target and every
  // later-coded vehicle in this make up one letter (highest code first, to avoid collisions),
  // then open the Add Vehicle form pre-filled with the code that was just freed up.
  const insertBefore = async (target) => {
    if (!onShiftCodes || !target.code) return;
    const toShift = inMake
      .filter(v=>v.code && v.code >= target.code)
      .sort((a,b)=>(b.code||"").localeCompare(a.code||"")); // highest code shifts first
    setInserting(target.id);
    try {
      await onShiftCodes(toShift.map(v=>({id:v.id, code:incrementCode(v.code)})));
      setEditV({...newVehicleDefaults, make: target.make, code: target.code});
    } finally {
      setInserting(null);
    }
  };

  // Paste schema: [{model, chassis, year_from, year_to, variant?}, ...]
  // "chassis" is the real designation (e.g. "R172", "W206", "F30") — the row's model
  // text becomes "{chassis} {model}" and its code becomes prefix+numericChassis+letter,
  // matching how every hand-built row in this catalog is already named.
  const runBulkParse = () => {
    setBulkError("");
    let data;
    try { data = JSON.parse(bulkPaste); }
    catch { setBulkError("That doesn't look like valid JSON."); return; }
    if (!Array.isArray(data) || !data.length) { setBulkError("Expected a JSON array of {model, chassis, year_from, year_to} rows."); return; }

    const reserved = new Set(existingCodesSet);
    const rows = data.map((d, i) => {
      const chassis = String(d.chassis||"").toUpperCase().trim();
      const numeric = (chassis.match(/\d+/)||[""])[0];
      let code = "";
      if (numeric) {
        const base = `${makeCodePrefix}${numeric}`;
        for (let c=0;c<26;c++){
          const cand = base + String.fromCharCode(65+c);
          if (!reserved.has(cand)) { code = cand; break; }
        }
      }
      if (code) reserved.add(code);
      return {
        key: i,
        model: [chassis, d.model].filter(Boolean).join(" "),
        code,
        variant: d.variant || "",
        year_from: d.year_from ?? "",
        year_to: d.year_to ?? "",
        codeManual: false,
      };
    });
    setBulkRows(rows);
    setBulkChecked(new Set(rows.filter(r=>r.code).map(r=>r.key)));
  };

  const updateBulkRow = (key, field, value) => {
    setBulkRows(prev => prev.map(r => r.key===key ? {...r, [field]:value, ...(field==="code"?{codeManual:true}:{})} : r));
  };

  const bulkCodeIssue = (row) => {
    if (!row.code) return "no chassis number — enter a code manually";
    const dupInBatch = bulkRows.filter(r=>r.code===row.code).length > 1;
    if (dupInBatch) return "duplicate code in this batch";
    if (existingCodesSet.has(row.code.toUpperCase())) return "code already exists";
    return null;
  };

  const applyBulkInsert = async () => {
    const rows = (bulkRows||[]).filter(r => bulkChecked.has(r.key) && !bulkCodeIssue(r));
    if (!rows.length) return;
    setBulkSaving(true);
    try {
      for (const r of rows) {
        await api.insert("vehicles", {
          make: selMake, model: r.model, code: r.code, variant: r.variant||"",
          year_from: r.year_from?+r.year_from:null, year_to: r.year_to?+r.year_to:null,
          engine: "", photo_front:"", photo_rear:"", photo_side:"",
        });
      }
      await onRefreshVehicles?.();
      setBulkDone({count: rows.length});
    } catch(e) {
      alert(`❌ Bulk insert failed partway through: ${e.message||e}`);
      await onRefreshVehicles?.();
    } finally {
      setBulkSaving(false);
    }
  };

  const openVehicleLightbox = (v, startKey) => {
    const entries = [
      {key:"photo_front", label:"Front"},
      {key:"photo_rear",  label:"Rear"},
      {key:"photo_side",  label:"Side"},
    ].filter(e=>v[e.key]);
    if(!entries.length) return;
    const startIdx = Math.max(0, entries.findIndex(e=>e.key===startKey));
    setLightbox({
      urls:   entries.map(e=>toFullUrl(v[e.key])),
      labels: entries.map(e=>e.label),
      idx:    startIdx,
    });
  };

  return (
  <>
    {lightbox&&<ImgLightbox urls={lightbox.urls} labels={lightbox.labels} startIdx={lightbox.idx}
      onClose={()=>setLightbox(null)}/>}
    <div className="fu">

      {/* ── Header ── */}
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:20,flexWrap:"wrap",gap:10}}>
        <div style={{display:"flex",alignItems:"center",gap:10}}>
          {selMake!==null&&(
            <button className="btn btn-ghost btn-sm" onClick={()=>{setSelMake(null);setSearch("");setSearchD("");}}>
              ← Back
            </button>
          )}
          <div>
            <h1 style={{fontSize:20,fontWeight:700}}>
              🚗 {selMake!==null ? (selMake||"(No Make)") : (t.vehicleMgmt||"Vehicle Management")}
            </h1>
            <p style={{color:"var(--text3)",fontSize:13,marginTop:3}}>
              {selMake!==null
                ? `${inMake.length} model${inMake.length!==1?"s":""}`
                : `${makeStats.length} makes · ${vehicles.length} vehicles`}
            </p>
          </div>
        </div>
        <div style={{display:"flex",gap:8}}>
          {onRefreshVehicles&&(
            <button className="btn btn-ghost" title="Refresh — pull in vehicles added directly in Supabase" disabled={refreshing}
              onClick={async()=>{setRefreshing(true);try{await onRefreshVehicles();}finally{setRefreshing(false);}}}>
              <span style={{display:"inline-block",animation:refreshing?"spin 0.8s linear infinite":"none"}}>🔄</span> Refresh
            </button>
          )}
          {selMake!==null&&(
            <button className="btn btn-ghost" style={{color:"var(--green)",borderColor:"rgba(52,211,153,.35)"}}
              title="Paste researched generation/chassis history and bulk-add models"
              onClick={()=>{setBulkOpen(true);setBulkError("");setBulkDone(null);}}>
              🌐 Bulk Add from Research
            </button>
          )}
          <button className="btn btn-primary" onClick={()=>setEditV(newVehicleDefaults)}>
            + {t.addVehicle||"Add Vehicle"}
          </button>
        </div>
      </div>

      {/* ── Level 1: Makes grid ── */}
      {selMake===null&&(
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(160px,1fr))",gap:12}}>
          {makeStats.map(({make,count,links})=>(
            <div key={make} className="card card-hover" style={{padding:"16px 18px",cursor:"pointer"}}
              onClick={()=>{setSelMake(make);setSearch("");}}>
              <div style={{fontSize:16,fontWeight:700,marginBottom:4}}>{make}</div>
              <div style={{fontSize:12,color:"var(--text3)"}}>{count} model{count!==1?"s":""}</div>
              <div style={{fontSize:12,color:"var(--blue)",marginTop:2}}>🔗 {links} fitments</div>
            </div>
          ))}
          {makeStats.length===0&&(
            <div className="card" style={{textAlign:"center",padding:36,color:"var(--text3)",gridColumn:"1/-1"}}>
              No vehicles yet — add one to get started
            </div>
          )}
        </div>
      )}

      {/* ── Level 2: Models for selected make ── */}
      {selMake!==null&&(<>
        {/* Search within make */}
        <div style={{position:"relative",marginBottom:16}}>
          <input className="inp" value={search} onChange={e=>setSearch(e.target.value)}
            placeholder={`Search in ${selMake}...`}/>
          {search&&<button onClick={()=>{setSearch("");setSearchD("");}}
            style={{position:"absolute",right:10,top:"50%",transform:"translateY(-50%)",background:"none",border:"none",cursor:"pointer",color:"var(--text3)",fontSize:16}}>✕</button>}
        </div>

        {filtered.length===0&&(
          <div className="card" style={{textAlign:"center",padding:36,color:"var(--text3)"}}>No vehicles found</div>
        )}

        {/* Model list with thumbnails */}
        <div style={{display:"flex",flexDirection:"column",gap:8}}>
          {filtered.map(v=>{
            const needsEdit = highlightModel && v.model.toUpperCase()===highlightModel.toUpperCase();
            const wikiOpen = wikiOpenId===v.id;
            return (
            <div key={v.id} style={{display:"flex",flexDirection:"column"}}>
            <div className="card" style={{padding:"12px 14px",display:"flex",alignItems:"center",gap:12,flexWrap:"wrap",
              ...(needsEdit?{border:"2px solid var(--accent)",background:"rgba(255,122,46,.04)"}:{})}}>
              {/* Photo thumbnails — front/rear/side all at once */}
              <div style={{flexShrink:0,display:"flex",gap:4}}>
                {[["photo_front","Front"],["photo_rear","Rear"],["photo_side","Side"]].map(([field,label])=>{
                  const url = v[field] ? toImgUrl(v[field]) : null;
                  return (
                    <div key={field} style={{width:96,height:72,borderRadius:8,overflow:"hidden",position:"relative",
                      background:"var(--surface2)",display:"flex",alignItems:"center",justifyContent:"center",
                      cursor:url?"zoom-in":"default"}}
                      title={label}
                      onClick={()=>url&&openVehicleLightbox(v,field)}>
                      {url
                        ? <img src={url} alt={label} style={{width:"100%",height:"100%",objectFit:"contain"}}/>
                        : <span style={{fontSize:24,opacity:.3}}>🚗</span>}
                    </div>
                  );
                })}
              </div>
              {/* Main info */}
              <div style={{flex:1,minWidth:140}}>
                <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                  <span style={{fontWeight:700,fontSize:14}}>{v.model}</span>
                  {needsEdit&&<span style={{fontSize:11,padding:"2px 8px",borderRadius:10,background:"rgba(255,122,46,.15)",color:"var(--accent)",fontWeight:700}}>Needs editing</span>}
                </div>
                {v.code&&<div style={{fontSize:11,fontFamily:"DM Mono,monospace",color:"var(--accent)",fontWeight:700,marginTop:1}}>{v.code}</div>}
                <div style={{fontSize:12,color:"var(--text3)",marginTop:2}}>
                  {v.year_from}–{v.year_to||"present"}
                  {v.engine&&<span style={{marginLeft:8,color:"var(--blue)"}}>🔧 {v.engine}</span>}
                  {v.variant&&<span style={{marginLeft:8,color:"var(--text3)"}}>{v.variant}</span>}
                </div>
              </div>
              {/* Fitment count — click to view in shop */}
              <span className="badge" style={{background:"rgba(96,165,250,.12)",color:"var(--blue)",flexShrink:0,
                cursor:onViewInShop?"pointer":"default"}}
                onClick={()=>onViewInShop&&onViewInShop(v.make,v.model,search)}
                title="View linked parts in shop">
                🔗 {fitCount(v.id)} parts
              </span>
              {/* Job-card count — how many workshop jobs were logged against this model */}
              <span className="badge" style={{background:"rgba(167,139,250,.12)",color:"var(--purple)",flexShrink:0,
                cursor:(onViewJobs&&jobCount(v.id)>0)?"pointer":"default"}}
                onClick={()=>onViewJobs&&jobCount(v.id)>0&&onViewJobs(`${v.code?v.code+" — ":""}${v.make} ${v.model}`, jobIdsByVehicleId[v.id]||[], v.make, v.model, search)}
                title="Workshop job cards matched to this model (by make/model text or code) — click to view">
                🔧 {jobCount(v.id)} job cards
              </span>
              {/* Actions */}
              <div style={{display:"flex",gap:6,flexShrink:0}}>
                {onViewInShop&&<button className="btn btn-ghost btn-xs" style={{color:"var(--green)",borderColor:"var(--green)"}}
                  onClick={()=>onViewInShop(v.make,v.model,search)}>🛒 Shop</button>}
                {onAddPart&&<button className="btn btn-ghost btn-xs" style={{color:"var(--accent)",borderColor:"var(--accent)"}}
                  onClick={()=>onAddPart(v)} title={`Add new part with SKU ${v.code}-`}>+ Part</button>}
                {onLinkPart&&<button className="btn btn-ghost btn-xs" style={{color:"var(--blue)",borderColor:"var(--blue)"}}
                  onClick={()=>openLink(v)} title="Link an existing part to this vehicle (and its variants)">🔗 Link Part</button>}
                {onLinkPart&&<button className="btn btn-ghost btn-xs" style={{color:"var(--blue)"}}
                  onClick={()=>openCopy(v)} title="Copy the parts of another vehicle (e.g. a sibling variant) onto this one">📋 Copy</button>}
                {onShiftCodes&&v.code&&<button className="btn btn-ghost btn-xs" disabled={inserting===v.id}
                  onClick={()=>insertBefore(v)} title={`Insert a new vehicle before this one — shifts ${v.code} and later codes up one letter`}>
                  {inserting===v.id?"⏳":"⬆️➕"} Insert</button>}
                <button className={v.wiki_summary?"btn btn-ghost btn-xs":"btn btn-ghost btn-xs"}
                  style={v.wiki_summary?{color:"var(--accent)",borderColor:"var(--accent)"}:{opacity:.5}}
                  onClick={()=>setWikiOpenId(wikiOpen?null:v.id)}
                  title={v.wiki_summary?"View vehicle wiki notes":"No wiki notes yet — add via Edit"}>
                  📖{wikiOpen?" ▲":""}
                </button>
                <button className="btn btn-ghost btn-xs" onClick={()=>{setEditV({...v});setHighlightModel(null);}}>✏️ Edit</button>
                <button className="btn btn-danger btn-xs"
                  onClick={()=>{if(window.confirm(`Delete ${v.make} ${v.model}?`))onDelete(v.id);}}>🗑</button>
              </div>
            </div>
            {wikiOpen&&(
              <div className="card" style={{margin:"4px 0 0",padding:"10px 14px",background:"var(--surface2)",
                borderTop:"2px solid var(--accent)",fontSize:12.5,color:"var(--text2)",whiteSpace:"pre-wrap",lineHeight:1.5}}>
                <div style={{fontSize:11,color:"var(--text3)",fontWeight:700,textTransform:"uppercase",letterSpacing:".06em",marginBottom:4}}>
                  📖 {v.make} {v.model} — Wiki
                </div>
                {v.wiki_summary || <span style={{color:"var(--text3)",fontStyle:"italic"}}>No notes yet. Click ✏️ Edit to add generation history, chassis codes, engine options, known issues…</span>}
              </div>
            )}
            </div>
          );
          })}
        </div>
      </>)}

      {selMake!==null&&(
        <div style={{display:"flex",justifyContent:"flex-end",marginTop:16}}>
          <button className="btn btn-primary" onClick={()=>setEditV(newVehicleDefaults)}>
            + {t.addVehicle||"Add Vehicle"}
          </button>
        </div>
      )}

    </div>

    {editV&&(
      <ErrorBoundary name="VehicleModal">
        {/* key forces a clean remount on "Save & Add Next" — editV keeps the same shape
            (no id) between blank forms otherwise, so React would reuse the old instance
            and leave stale field values sitting in it. */}
        <VehicleModal key={editV.id||editV._key||"new"} vehicle={editV} parts={parts}
          onSave={async(data)=>{ await onSave(data); setEditV(null); }}
          onSaveAndNext={async(data)=>{
            await onSave(data);
            setEditV({make:data.make, model:"", code:nextCodeLetter(data.code)||nextCodeForMake(data.make), year_from:"", year_to:"", engine:"", variant:"", _key:Date.now()+Math.random()});
          }}
          onAddGeneration={(src)=>{
            // Next generation of the same model: keep make/model/variant/engine/wiki, new code, year_from after this one ends, no photos.
            const yTo = +src.year_to||0;
            // Bump generation markers in the name: 1ST→2ND, 3RD→4TH, MK1→MK2, MK 2→MK 3, GEN 3→GEN 4
            const ordinal = n => `${n}${n%100>=11&&n%100<=13?"TH":["TH","ST","ND","RD"][n%10]||"TH"}`;
            const bump = s => String(s||"")
              .replace(/\b(\d{1,2})(ST|ND|RD|TH)\b/gi, (_,n)=>ordinal(+n+1))
              .replace(/\b(MK|GEN)(\s?)(\d{1,2})\b/gi, (_,p,sp,n)=>`${p}${sp}${+n+1}`);
            setEditV({make:src.make, model:bump(src.model), code:nextCodeForMake(src.make, src.model), year_from:yTo?yTo+1:"", year_to:"",
              engine:src.engine||"", variant:bump(src.variant), wiki_summary:src.wiki_summary||"", _key:Date.now()+Math.random()});
          }}
          onClose={()=>setEditV(null)} t={t} nextCodeForMake={nextCodeForMake} wikiForModel={wikiForModel}/>
      </ErrorBoundary>
    )}

    {linkPartFor&&(()=>{
      const targets=[...linkTargets];
      const sibs=siblingsOf(linkPartFor);
      const words=linkSearch.trim().toLowerCase().split(" ").filter(Boolean);
      const linkedTo=(pid,vid)=>fitsByVehicle.get(String(vid))?.has(String(pid));
      // No search typed: list the parts already on THIS vehicle that are still missing on a ticked variant —
      // tick the variants above, then link them across without searching for each part.
      const ownMissing=!words.length
        ?[...(fitsByVehicle.get(String(linkPartFor.id))||[])].map(id=>partsById.get(id)).filter(Boolean)
            .filter(p=>targets.some(t=>!linkedTo(p.id,t))).sort((a,b)=>(a.sku||"").localeCompare(b.sku||"")).slice(0,300)
        :[];
      const results=!words.length?ownMissing:parts.filter(p=>{
        if(targets.length&&targets.every(t=>linkedTo(p.id,t))) return false; // already on every selected vehicle
        const fields=[p.name,p.chinese_desc,p.sku,p.brand,p.make,p.model,p.year_range,p.oe_number,p.category].map(x=>(x||"").toLowerCase()).join(" ");
        return words.every(w=>fields.includes(w));
      }).slice(0,40);
      const doLink=async(pids)=>{
        setBulkBusy(true);
        try{
          const pairs=[]; pids.forEach(pid=>targets.forEach(vid=>{ if(!linkedTo(pid,vid)) pairs.push({part_id:pid,vehicle_id:vid}); }));
          await linkBulk(pairs);
          setLinkPicked(new Set());
        }catch(e){ alert(`❌ Failed to link part: ${e.message||e}`); }
        finally{ setBulkBusy(false); setLinkingId(null); }
      };
      const toggleSet=(setter,id)=>setter(prev=>{ const n=new Set(prev); n.has(id)?n.delete(id):n.add(id); return n; });
      return(
      <Overlay onClose={()=>setLinkPartFor(null)}>
        <MHead title={`🔗 Link Part — ${linkPartFor.make} ${linkPartFor.model}${linkPartFor.code?` (${linkPartFor.code})`:""}`} onClose={()=>setLinkPartFor(null)}/>
        {sibs.length>0&&(
          <div style={{background:"var(--surface2)",border:"1px solid var(--border)",borderRadius:10,padding:"8px 10px",marginBottom:10}}>
            <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:6}}>
              <span style={{fontSize:12,fontWeight:700}}>Also apply to these variants</span>
              <button className="btn btn-ghost btn-xs" style={{marginLeft:"auto"}} onClick={()=>setLinkTargets(new Set([String(linkPartFor.id),...sibs.map(x=>String(x.id))]))}>All</button>
              <button className="btn btn-ghost btn-xs" onClick={()=>setLinkTargets(new Set([String(linkPartFor.id)]))}>None</button>
            </div>
            {sibs.map(x=>(
              <label key={x.id} style={{display:"flex",alignItems:"center",gap:8,fontSize:12,padding:"2px 0",cursor:"pointer"}}>
                <input type="checkbox" checked={linkTargets.has(String(x.id))} onChange={()=>toggleSet(setLinkTargets,String(x.id))}/>
                <span style={{fontWeight:600}}>{x.model}</span>
                <span style={{fontFamily:"DM Mono,monospace",color:"var(--accent)",fontSize:11}}>{x.code}</span>
                <span style={{color:"var(--text3)"}}>{x.year_from}–{x.year_to||"present"}</span>
              </label>
            ))}
          </div>
        )}
        <input className="inp" autoFocus placeholder="Search part name or SKU… e.g. windscreen"
          value={linkSearch} onChange={e=>setLinkSearch(e.target.value)} style={{marginBottom:12}}/>
        <div style={{maxHeight:360,overflowY:"auto",display:"flex",flexDirection:"column",gap:6}}>
          {!words.length&&sibs.length>0&&results.length>0&&(
            <div style={{display:"flex",alignItems:"center",gap:8,fontSize:12,color:"var(--text2)",padding:"0 2px"}}>
              <span style={{flex:1}}>Parts already on <b>{linkPartFor.code||linkPartFor.model}</b> that the ticked variants don't have yet ({results.length}) — or search below to add others</span>
              <button className="btn btn-ghost btn-xs" onClick={()=>setLinkPicked(new Set(results.map(p=>String(p.id))))}>Select all</button>
              <button className="btn btn-ghost btn-xs" onClick={()=>setLinkPicked(new Set())}>None</button>
            </div>
          )}
          {!results.length
            ? <div style={{textAlign:"center",padding:24,color:"var(--text3)",fontSize:13}}>{!words.length
                ? (sibs.length?"Every part on this vehicle is already linked to the ticked variants. Search to link other parts… e.g. \"windscreen\"":"Start typing to search parts… e.g. \"vitz windscreen\"")
                : "No matching parts"}</div>
            : results.map(p=>{
                  const onN=targets.filter(t=>linkedTo(p.id,t)).length;
                  return(
                  <div key={p.id} style={{display:"flex",alignItems:"center",gap:10,padding:"8px 10px",background:"var(--surface2)",borderRadius:8,border:`1px solid ${linkPicked.has(String(p.id))?"var(--accent)":"var(--border)"}`}}>
                    <input type="checkbox" checked={linkPicked.has(String(p.id))} onChange={()=>toggleSet(setLinkPicked,String(p.id))}/>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{fontWeight:600,fontSize:13,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.name}</div>
                      {p.chinese_desc&&<div style={{fontSize:11,color:"var(--text3)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.chinese_desc}</div>}
                      <div style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap",marginTop:2}}>
                        <span style={{fontSize:11,color:"var(--text3)",fontFamily:"DM Mono,monospace"}}>{p.sku}</span>
                        {(p.make||p.model)&&<span style={{fontSize:10,padding:"1px 6px",borderRadius:8,background:"var(--surface3)",color:"var(--text2)"}}>{[p.make,p.model].filter(Boolean).join(" ")}</span>}
                        {p.year_range&&<span style={{fontSize:10,padding:"1px 6px",borderRadius:8,background:"var(--surface3)",color:"var(--text3)"}}>{p.year_range}</span>}
                        {onN>0&&<span style={{fontSize:10,color:"var(--green)"}}>already on {onN} of {targets.length}</span>}
                      </div>
                    </div>
                    <button className="btn btn-primary btn-xs" disabled={bulkBusy}
                      onClick={()=>{ setLinkingId(p.id); doLink([p.id]); }}>
                      {linkingId===p.id&&bulkBusy?"⏳":`🔗 Link${targets.length>1?` ×${targets.length}`:""}`}
                    </button>
                  </div>);
                })}
        </div>
        {linkPicked.size>0&&(
          <button className="btn btn-primary" style={{width:"100%",marginTop:12,fontWeight:700}} disabled={bulkBusy} onClick={()=>doLink([...linkPicked])}>
            {bulkBusy?"⏳ Linking…":`🔗 Link ${linkPicked.size} selected part${linkPicked.size!==1?"s":""} to ${targets.length} vehicle${targets.length!==1?"s":""}`}
          </button>
        )}
      </Overlay>);
    })()}

    {copyFor&&(()=>{
      const target=copyFor;
      const tHave=fitsByVehicle.get(String(target.id))||new Set();
      const sibs=siblingsOf(target);
      const q=copySearch.trim().toLowerCase();
      const others=vehicles.filter(x=>String(x.id)!==String(target.id)&&x.make===target.make&&!sibs.some(s2=>s2.id===x.id)
        &&(!q||`${x.model} ${x.code||""}`.toLowerCase().includes(q))).slice(0,30);
      const srcIds=copySrc?[...(fitsByVehicle.get(String(copySrc.id))||[])]:[];
      const srcParts=srcIds.map(id=>partsById.get(id)).filter(Boolean).sort((a,b)=>(a.sku||"").localeCompare(b.sku||""));
      const pickable=srcParts.filter(p=>!tHave.has(String(p.id)));
      const pickSource=(x)=>{ setCopySrc(x); const have=fitsByVehicle.get(String(x.id))||new Set(); setCopyPicked(new Set([...have].filter(id=>!tHave.has(id)))); };
      const toggle=(id)=>setCopyPicked(prev=>{ const n=new Set(prev); n.has(id)?n.delete(id):n.add(id); return n; });
      const doCopy=async()=>{
        setBulkBusy(true);
        try{
          await linkBulk([...copyPicked].map(pid=>({part_id:pid,vehicle_id:target.id})));
          setCopyFor(null);
        }catch(e){ alert(`❌ Failed to copy parts: ${e.message||e}`); }
        finally{ setBulkBusy(false); }
      };
      const vRow=(x,tag)=>(
        <button key={x.id} className="btn btn-ghost" style={{display:"flex",alignItems:"center",gap:8,justifyContent:"flex-start",textAlign:"left",padding:"8px 10px"}} onClick={()=>pickSource(x)}>
          <span style={{fontWeight:600,fontSize:13}}>{x.model}</span>
          <span style={{fontFamily:"DM Mono,monospace",color:"var(--accent)",fontSize:11}}>{x.code}</span>
          <span style={{color:"var(--text3)",fontSize:11}}>{x.year_from}–{x.year_to||"present"}</span>
          {tag&&<span style={{fontSize:10,color:"var(--green)"}}>{tag}</span>}
          <span style={{marginLeft:"auto",fontSize:11,color:"var(--blue)"}}>🔗 {fitCount(x.id)} parts</span>
        </button>);
      return(
      <Overlay onClose={()=>!bulkBusy&&setCopyFor(null)}>
        <MHead title={`📋 Copy parts to ${target.model}${target.code?` (${target.code})`:""}`}
          sub={copySrc?`From ${copySrc.model}${copySrc.code?` (${copySrc.code})`:""} — tick what fits`:"Pick the vehicle to copy parts from"} onClose={()=>!bulkBusy&&setCopyFor(null)}/>
        {!copySrc?(<>
          {sibs.length>0&&<div style={{fontSize:11,color:"var(--text3)",fontWeight:700,marginBottom:4}}>SAME FAMILY</div>}
          <div style={{display:"flex",flexDirection:"column",gap:4,marginBottom:12}}>{sibs.map(x=>vRow(x,"variant"))}</div>
          <div style={{fontSize:11,color:"var(--text3)",fontWeight:700,marginBottom:4}}>OTHER {String(target.make||"").toUpperCase()} VEHICLES</div>
          <input className="inp" placeholder="Search model or code…" value={copySearch} onChange={e=>setCopySearch(e.target.value)} style={{marginBottom:8}}/>
          <div style={{display:"flex",flexDirection:"column",gap:4,maxHeight:260,overflowY:"auto"}}>{others.map(x=>vRow(x))}</div>
        </>):(<>
          <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:8,flexWrap:"wrap"}}>
            <button className="btn btn-ghost btn-xs" disabled={bulkBusy} onClick={()=>setCopySrc(null)}>← Other vehicle</button>
            <span style={{fontSize:12,color:"var(--text2)"}}>Will add <b>{copyPicked.size}</b> · {srcParts.length-pickable.length} already linked</span>
            <button className="btn btn-ghost btn-xs" style={{marginLeft:"auto"}} onClick={()=>setCopyPicked(new Set(pickable.map(p=>String(p.id))))}>All</button>
            <button className="btn btn-ghost btn-xs" onClick={()=>setCopyPicked(new Set())}>None</button>
          </div>
          <div style={{maxHeight:340,overflowY:"auto",display:"flex",flexDirection:"column",gap:4}}>
            {srcParts.map(p=>{
              const has=tHave.has(String(p.id));
              return(
                <label key={p.id} style={{display:"flex",alignItems:"center",gap:8,padding:"6px 10px",borderRadius:8,border:"1px solid var(--border)",background:"var(--surface2)",opacity:has?.45:1,cursor:has?"default":"pointer"}}>
                  <input type="checkbox" disabled={has} checked={has||copyPicked.has(String(p.id))} onChange={()=>toggle(String(p.id))}/>
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{fontSize:13,fontWeight:600,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.name}</div>
                    <div style={{fontSize:11,color:"var(--text3)",fontFamily:"DM Mono,monospace"}}>{p.sku}</div>
                  </div>
                  {has&&<span style={{fontSize:10,color:"var(--green)"}}>already linked</span>}
                </label>);
            })}
          </div>
          <button className="btn btn-primary" style={{width:"100%",marginTop:12,fontWeight:700}} disabled={bulkBusy||!copyPicked.size} onClick={doCopy}>
            {bulkBusy?"⏳ Linking…":`📋 Link ${copyPicked.size} part${copyPicked.size!==1?"s":""} to ${target.model}`}
          </button>
        </>)}
      </Overlay>);
    })()}

    {bulkOpen&&(
      <Overlay onClose={()=>!bulkSaving&&setBulkOpen(false)} wide>
        <MHead title={`🌐 Bulk Add — ${selMake}`}
          sub={bulkDone?undefined:`Code system: ${makeCodePrefix||"??"} + real chassis number + letter, e.g. ${makeCodePrefix||"BZ"}172A — paste a JSON array of {model, chassis, year_from, year_to}`}
          onClose={()=>!bulkSaving&&setBulkOpen(false)}/>

        {bulkDone ? (
          <div style={{textAlign:"center",padding:"20px 10px"}}>
            <div style={{fontSize:32,marginBottom:8}}>✅</div>
            <div style={{fontWeight:700,marginBottom:16}}>Added {bulkDone.count} vehicle{bulkDone.count!==1?"s":""} to {selMake}</div>
            <button className="btn btn-primary" onClick={()=>{setBulkOpen(false);setBulkPaste("");setBulkRows(null);}}>Done</button>
          </div>
        ) : !bulkRows ? (<>
          <textarea className="inp" rows={10} value={bulkPaste} onChange={e=>setBulkPaste(e.target.value)}
            placeholder={`[\n  {"model":"SLK","chassis":"R172","year_from":2011,"year_to":2015},\n  {"model":"SLC","chassis":"R172","year_from":2016,"year_to":2020}\n]`}
            style={{resize:"vertical",fontFamily:"DM Mono,monospace",fontSize:12,marginBottom:10}}/>
          {bulkError&&<div style={{fontSize:12,color:"var(--red)",marginBottom:10}}>⚠ {bulkError}</div>}
          <div style={{fontSize:11,color:"var(--text3)",marginBottom:12}}>
            One row per real generation/body split — not per engine size. Only split on things that actually change body parts (facelift, generation, AMG/M/AMG-Line-style bodykits), same chassis number across a rename (e.g. R172 covers both SLK and SLC).
          </div>
          <button className="btn btn-primary" style={{width:"100%"}} disabled={!bulkPaste.trim()} onClick={runBulkParse}>
            Parse
          </button>
        </>) : (<>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8,fontSize:12,color:"var(--text3)"}}>
            <span>{bulkChecked.size} of {bulkRows.length} selected</span>
            <button className="btn btn-ghost btn-xs" onClick={()=>{setBulkRows(null);setBulkPaste("");}}>↩ Paste different data</button>
          </div>
          <div style={{maxHeight:420,overflowY:"auto",display:"flex",flexDirection:"column",gap:6,marginBottom:14}}>
            {bulkRows.map(row=>{
              const issue = bulkCodeIssue(row);
              const checked = bulkChecked.has(row.key);
              return (
                <div key={row.key} style={{display:"flex",alignItems:"center",gap:8,padding:"8px 10px",borderRadius:8,
                  border:`1px solid ${issue?"var(--red)":"var(--border)"}`,background:"var(--surface2)",flexWrap:"wrap"}}>
                  <input type="checkbox" checked={checked} disabled={!!issue}
                    onChange={()=>setBulkChecked(p=>{const n=new Set(p);n.has(row.key)?n.delete(row.key):n.add(row.key);return n;})}/>
                  <input className="inp" style={{flex:"2 1 200px",fontSize:12}} value={row.model}
                    onChange={e=>updateBulkRow(row.key,"model",e.target.value.toUpperCase())}/>
                  <input className="inp" style={{width:90,fontSize:12,fontFamily:"DM Mono,monospace",fontWeight:700,
                    color:issue?"var(--red)":"var(--accent)"}} value={row.code}
                    onChange={e=>updateBulkRow(row.key,"code",e.target.value.toUpperCase())}/>
                  <input className="inp" type="number" style={{width:75,fontSize:12}} value={row.year_from} placeholder="from"
                    onChange={e=>updateBulkRow(row.key,"year_from",e.target.value)}/>
                  <input className="inp" type="number" style={{width:75,fontSize:12}} value={row.year_to} placeholder="to"
                    onChange={e=>updateBulkRow(row.key,"year_to",e.target.value)}/>
                  {issue&&<div style={{width:"100%",fontSize:11,color:"var(--red)"}}>⚠ {issue}</div>}
                </div>
              );
            })}
          </div>
          <button className="btn btn-primary" style={{width:"100%"}} disabled={bulkSaving||bulkChecked.size===0} onClick={applyBulkInsert}>
            {bulkSaving?"⏳ Adding…":`Add ${bulkChecked.size} to ${selMake}`}
          </button>
        </>)}
      </Overlay>
    )}
  </>
  );
}

// ── Vehicle Add/Edit Modal ──
// Search wording for finding a vehicle's photos. Chassis-code tokens such as "AZG416" (3+ letters then
// digits) wreck image-search results, so they are dropped; real designators (X3, F25, E90) are kept.
// The first production year is added so Google shows the right generation.
const photoShortModel = (model) => String(model||"").split(" ").filter(Boolean)
  .filter(tok=>!/^[A-Za-z]{3,}[0-9]{2,}[A-Za-z]?$/.test(tok)).join(" ").trim() || String(model||"");
const photoSearchQuery = (f) => [f.make, photoShortModel(f.model), f.year_from].filter(Boolean).join(" ").trim();

function VehicleModal({vehicle, parts=[], onSave, onSaveAndNext, onAddGeneration, onClose, t, nextCodeForMake, wikiForModel}) {
  const isNew = !vehicle.id;
  const [f, setF] = useState({
    id:          vehicle.id||null,
    make:        vehicle.make||"GWM",
    model:       vehicle.model||"",
    code:        vehicle.code||"",
    year_from:   vehicle.year_from||"",
    year_to:     vehicle.year_to||"",
    engine:      vehicle.engine||"",
    variant:     vehicle.variant||"",
    photo_front: vehicle.photo_front||"",
    photo_rear:  vehicle.photo_rear||"",
    photo_side:  vehicle.photo_side||"",
    wiki_summary: vehicle.wiki_summary || (isNew && wikiForModel ? wikiForModel(vehicle.make, vehicle.model) : ""),
  });
  const codeUserEdited = useRef(false);
  const wikiUserEdited = useRef(!isNew && !!vehicle.wiki_summary);
  const [dirty, setDirty] = useState(false);
  const s = (k,v) => {
    if (k==="code") codeUserEdited.current = true;
    if (k==="wiki_summary") wikiUserEdited.current = true;
    if (k==="make" && isNew && !codeUserEdited.current && nextCodeForMake)
      setF(p=>({...p, make:v, code: nextCodeForMake(v, p.model)}));
    else if (k==="model" && isNew && !wikiUserEdited.current && wikiForModel)
      setF(p=>({...p, model:v, wiki_summary: wikiForModel(p.make, v) || p.wiki_summary}));
    else
      setF(p=>({...p,[k]:v}));
    setDirty(true);
  };
  const [err, setErr] = useState({});
  const [codeErr, setCodeErr] = useState("");
  // Editing the code of an existing vehicle also renames every part's SKU prefix
  // (parts.sku is derived from vehicle.code, e.g. "CR050B-002NH") — warn how many
  // parts are affected before the admin commits to it.
  const oldCode = (vehicle.code||"").trim().toUpperCase();
  const newCodeTrim = (f.code||"").trim().toUpperCase();
  const codeChanged = !isNew && !!oldCode && !!newCodeTrim && oldCode!==newCodeTrim;
  const affectedParts = codeChanged ? parts.filter(p=>p.sku===oldCode||(p.sku||"").toUpperCase().startsWith(oldCode+"-")) : [];
  const handleClose = () => {
    if (dirty && !window.confirm("You have unsaved changes. Close without saving?")) return;
    onClose();
  };

  const validate = () => {
    const e={};
    if(!f.make.trim()) e.make="Make required";
    if(!f.model.trim()) e.model="Model required";
    if(!f.year_from) e.year_from="Year from required";
    setErr(e);
    return Object.keys(e).length===0;
  };

  // Shared by Save and Save & Add Next — same validation/confirm/error handling,
  // just a different save function (one closes, the other resets for the next model).
  const attemptSave = async (saveFn) => {
    if(!validate()) return;
    if(codeChanged && affectedParts.length>0 &&
       !window.confirm(`This will rename ${affectedParts.length} part SKU${affectedParts.length>1?"s":""} from ${oldCode} to ${newCodeTrim}. Continue?`)) return;
    try{ await saveFn(f); setDirty(false); }
    catch(e){
      if(e.message==="code_exists") setCodeErr("Code already exists in database");
      else if(e.message==="sku_conflict") setCodeErr(`Parts already exist under ${newCodeTrim} — choose a different code`);
    }
  };

  return (
    <Overlay onClose={handleClose}>
      <MHead title={f.id?"✏️ Edit Vehicle":"🚗 Add Vehicle"} onClose={handleClose}/>
      <FG>
        <div>
          <FL label="Make *"/>
          <input className="inp" value={f.make} onChange={e=>s("make",e.target.value.toUpperCase())}
            placeholder="GWM, TOYOTA, FORD..." style={{borderColor:err.make?"var(--red)":undefined,textTransform:"uppercase"}}/>
          {err.make&&<div style={{fontSize:11,color:"var(--red)",marginTop:3}}>⚠ {err.make}</div>}
        </div>
        <div>
          <FL label="Model *"/>
          <input className="inp" value={f.model} onChange={e=>s("model",e.target.value.toUpperCase())}
            placeholder="P-SERIES, HILUX..." style={{borderColor:err.model?"var(--red)":undefined,textTransform:"uppercase"}}/>
          {err.model&&<div style={{fontSize:11,color:"var(--red)",marginTop:3}}>⚠ {err.model}</div>}
        </div>
      </FG>
      <FG>
        <div>
          <FL label="Year From *"/>
          <input className="inp" type="number" value={f.year_from} onChange={e=>s("year_from",e.target.value===""?"":+e.target.value)}
            placeholder="2020" style={{borderColor:err.year_from?"var(--red)":undefined}}/>
          {err.year_from&&<div style={{fontSize:11,color:"var(--red)",marginTop:3}}>⚠ {err.year_from}</div>}
        </div>
        <div>
          <FL label="Year To"/>
          <input className="inp" type="number" value={f.year_to} onChange={e=>s("year_to",e.target.value===""?"":+e.target.value)}
            placeholder="2024 (leave blank = present)"/>
        </div>
      </FG>
      <FG>
        <div>
          <FL label="Model Code"/>
          <input className="inp" value={f.code} onChange={e=>{s("code",e.target.value.toUpperCase());setCodeErr("");}}
            placeholder="FD50A, BA3, GJ..." style={{borderColor:codeErr?"var(--red)":undefined,textTransform:"uppercase"}}/>
          {codeErr&&<div style={{fontSize:11,color:"var(--red)",marginTop:3}}>⚠ {codeErr}</div>}
          {codeChanged&&(
            <div style={{marginTop:4,fontSize:11,color:"var(--yellow)"}}>
              ⚠️ {affectedParts.length>0
                ? `Saving will also rename ${affectedParts.length} part SKU${affectedParts.length>1?"s":""}: ${oldCode} → ${newCodeTrim}`
                : `No parts currently use ${oldCode} — only the vehicle record will change.`}
            </div>
          )}
          {!f.code && nextCodeForMake&&(()=>{const sugg=nextCodeForMake(f.make,f.model);return sugg?(
            <div style={{marginTop:4,fontSize:11,color:"var(--text3)",display:"flex",alignItems:"center",gap:6}}>
              Suggested:
              <button type="button" onClick={()=>{s("code",sugg);codeUserEdited.current=true;}}
                style={{fontFamily:"DM Mono,monospace",fontSize:11,fontWeight:700,color:"var(--accent)",
                  background:"rgba(255,122,46,.08)",border:"1px solid rgba(255,122,46,.3)",
                  borderRadius:5,padding:"1px 8px",cursor:"pointer"}}>
                {sugg}
              </button>
            </div>
          ):null;})()}
        </div>
        <div>
          <FL label="Variant"/>
          <input className="inp" value={f.variant} onChange={e=>s("variant",e.target.value.toUpperCase())}
            placeholder="SX 4X4, DOUBLE-CAB, LT..." style={{textTransform:"uppercase"}}/>
        </div>
      </FG>
      <FG>
        <div>
          <FL label="Engine"/>
          <input className="inp" value={f.engine} onChange={e=>s("engine",e.target.value.toUpperCase())}
            placeholder="2.0TD, 1.5T, 2.8GD6..." style={{textTransform:"uppercase"}}/>
        </div>
      </FG>

      {/* Vehicle Wiki — free-text reference notes, shared across every code/generation
          of this make+model so it only needs to be written once. */}
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:8,margin:"4px 0 8px"}}>
        <FL label="📖 Vehicle Wiki"/>
        {(f.make||f.model)&&(()=>{
          const q=`${f.make||""} ${f.model||""}`.trim();
          return (
            <div style={{display:"flex",gap:8,fontSize:11}}>
              <a href={`https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(q)}`} target="_blank" rel="noreferrer"
                style={{color:"var(--blue)",textDecoration:"none",fontWeight:600}}>📚 Wikipedia</a>
              <a href={`https://www.google.com/search?q=${encodeURIComponent(q+" generations chassis code specs")}`} target="_blank" rel="noreferrer"
                style={{color:"var(--green)",textDecoration:"none",fontWeight:600}}>🔍 Search</a>
            </div>
          );
        })()}
      </div>
      <textarea className="inp" rows={4} value={f.wiki_summary} onChange={e=>s("wiki_summary",e.target.value)}
        placeholder="Generation history, chassis codes, engine options, known issues, parts-interchange notes… shared across all codes for this model."
        style={{resize:"vertical",marginBottom:14}}/>

      {/* Photos — drag & drop upload */}
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:8,margin:"14px 0 8px",paddingBottom:6,borderBottom:"1px solid var(--border)"}}>
        <div style={{fontSize:11,color:"var(--text3)",fontWeight:700,textTransform:"uppercase",letterSpacing:".07em"}}>📸 Vehicle Photos</div>
        {(f.make||f.model)&&(()=>{
          const q=photoSearchQuery(f);
          return (
            <div style={{display:"flex",gap:8,fontSize:11,flexWrap:"wrap"}}>
              <a href={`https://www.google.com/search?q=${encodeURIComponent(q)}&tbm=isch`} target="_blank" rel="noreferrer"
                style={{color:"var(--blue)",textDecoration:"none",fontWeight:600}}>🔍 Google Images</a>
              <a href={`https://commons.wikimedia.org/w/index.php?search=${encodeURIComponent(q)}&ns6=1&ns14=1`} target="_blank" rel="noreferrer"
                title="Free-to-use photos"
                style={{color:"#7c3aed",textDecoration:"none",fontWeight:600}}>🖼️ Wikimedia</a>
              <a href={`https://www.webuycars.co.za/buy-a-car?${new URLSearchParams({q:[f.make,photoShortModel(f.model)].filter(Boolean).join(" ")}).toString()}`} target="_blank" rel="noreferrer"
                style={{color:"var(--green)",textDecoration:"none",fontWeight:600}}>🚗 WeBuyCars</a>
            </div>
          );
        })()}
      </div>
      {f.id
        ? <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:10}}>
            {[
              {key:"photo_front", label:"Front", hint:"front view"},
              {key:"photo_rear",  label:"Rear",  hint:"rear view"},
              {key:"photo_side",  label:"Side",  hint:"side profile"},
            ].map(({key,label,hint})=>(
              <div key={key}>
                <VehiclePhotoUploader label={label} url={f[key]}
                  vehicleId={f.id} make={f.make} viewName={label.toLowerCase()}
                  bucket="cars_parts"
                  onChange={v=>s(key,v)}/>
                {(f.make||f.model)&&(
                  <a href={`https://www.google.com/search?q=${encodeURIComponent(photoSearchQuery(f)+" "+hint)}&tbm=isch`} target="_blank" rel="noreferrer"
                    style={{display:"block",textAlign:"center",marginTop:4,fontSize:11,fontWeight:600,color:"var(--blue)",textDecoration:"none"}}>🔍 Find {label.toLowerCase()} photo</a>
                )}
              </div>
            ))}
          </div>
        : <div style={{textAlign:"center",padding:16,background:"var(--surface2)",borderRadius:10,color:"var(--text3)",fontSize:13}}>
            💾 Save the vehicle first, then add photos
          </div>
      }

      {f.id&&onAddGeneration&&(
        <button type="button" className="btn btn-ghost" style={{width:"100%",marginTop:14}}
          onClick={()=>{
            if(dirty && !window.confirm("You have unsaved changes to this vehicle that will be lost. Continue?")) return;
            onAddGeneration(f);
          }}>
          🆕 Add next generation (copy this vehicle, new code &amp; year)
        </button>
      )}
      <div style={{display:"flex",gap:10,marginTop:f.id&&onAddGeneration?10:18}}>
        <button className="btn btn-ghost" style={{flex:1}} onClick={handleClose}>{t.cancel}</button>
        {onSaveAndNext&&(
          <button className="btn btn-ghost" style={{flex:1,whiteSpace:"nowrap"}} onClick={()=>attemptSave(onSaveAndNext)}>
            ➕ Save &amp; Add Next
          </button>
        )}
        <button className="btn btn-primary" style={{flex:2}} onClick={()=>attemptSave(onSave)}>
          💾 {t.save}
        </button>
      </div>
    </Overlay>
  );
}

// ═══════════════════════════════════════════════════════════════
// VEHICLE PHOTO UPLOADER
// Uploads to Google Drive: Tim_Car_Phot/Make/vehicleId/view.png
// ═══════════════════════════════════════════════════════════════
export function VehiclePhotoUploader({label, url, vehicleId, make, reg, viewName, onChange, bucket=""}) {
  const [uploading, setUploading] = useState(false);
  const [status,    setStatus]    = useState("");
  const [dragOver,  setDragOver]  = useState(false);
  const [error,     setError]     = useState(null);
  const [browsing,  setBrowsing]  = useState(false);  // picker open
  const [drivePhotos, setDrivePhotos] = useState(null); // null=not loaded, []=[loaded]
  const [browseLoading, setBrowseLoading] = useState(false);
  const fileRef = useRef(null);  // gallery / drive / files — no accept, full picker
  const camRef  = useRef(null);  // direct camera capture

  const openBrowse = async () => {
    const SCRIPT_URL = getScriptUrl();
    if (!SCRIPT_URL) { setError("⚙️ Set Vehicle Script URL in Settings first"); return; }
    const plate = String(reg||vehicleId||"").replace(/\s/g,"").toUpperCase();
    if (!plate) { setError("No plate number — save the vehicle first"); return; }
    setBrowsing(true);
    if (drivePhotos === null) {
      setBrowseLoading(true);
      try {
        const resp = await fetch(SCRIPT_URL, {
          method: "POST",
          body: JSON.stringify({ action:"listPhotos", plate })
        });
        const result = await resp.json();
        if (result.success) setDrivePhotos(result.photos || []);
        else throw new Error(result.error || "Could not list photos");
      } catch(e) {
        setError("❌ Browse failed: " + e.message);
        setBrowsing(false);
      }
      setBrowseLoading(false);
    }
  };

  const getScriptUrl = () =>
    (window._VEHICLE_SCRIPT_URL && window._VEHICLE_SCRIPT_URL.trim()) ||
    (window._APPS_SCRIPT_URL    && window._APPS_SCRIPT_URL.trim())    || "";

  // Resize image to JPEG blob (shared by both upload paths)
  const resizeToBlob = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = ev => {
      const img = new Image();
      img.onload = () => {
        const MAX = 1200;
        const canvas = document.createElement("canvas");
        let w = img.width, h = img.height;
        if (w > MAX || h > MAX) { const r = Math.min(MAX/w, MAX/h); w=Math.round(w*r); h=Math.round(h*r); }
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        canvas.toBlob(b => b ? resolve(b) : reject(new Error("Canvas toBlob failed")), "image/jpeg", 0.92);
      };
      img.onerror = reject;
      img.src = ev.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

  const uploadToSupabase = async (file) => {
    const _now=new Date(), _p=n=>String(n).padStart(2,"0");
    const _dt=`${_now.getFullYear()}${_p(_now.getMonth()+1)}${_p(_now.getDate())}_${_p(_now.getHours())}${_p(_now.getMinutes())}${_p(_now.getSeconds())}`;
    const _plate=String(reg||vehicleId||"vehicle").replace(/[\s/\\]/g,"_").toUpperCase();
    const path = `ws_vehicles/${_plate}/${_dt}_${viewName}.jpg`;
    setStatus("Uploading...");
    const blob = await resizeToBlob(file);
    const resp = await fetch(`${SUPABASE_URL}/storage/v1/object/${bucket}/${path}`, {
      method: "PUT",
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "image/jpeg", "x-upsert": "true" },
      body: blob,
    });
    if (!resp.ok) { const t=await resp.text(); throw new Error(t||resp.statusText); }
    await uploadThumb(bucket, path, blob);
    return `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${path}`;
  };

  const uploadToGoogleDrive = async (file) => {
    const SCRIPT_URL = getScriptUrl();
    if (!SCRIPT_URL) throw new Error("⚙️ Set Vehicle Photos Apps Script URL in Settings first");
    const base64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = ev => {
        const img = new Image();
        img.onload = () => {
          const MAX = 1200;
          const canvas = document.createElement("canvas");
          let w = img.width, h = img.height;
          if (w > MAX || h > MAX) { const r = Math.min(MAX/w, MAX/h); w=Math.round(w*r); h=Math.round(h*r); }
          canvas.width = w; canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL("image/jpeg", 0.92));
        };
        img.onerror = reject;
        img.src = ev.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    const _now=new Date(), _p=n=>String(n).padStart(2,"0");
    const _date=`${_now.getFullYear()}-${_p(_now.getMonth()+1)}-${_p(_now.getDate())}`;
    const _dt=`${_date.replace(/-/g,"")}_${_p(_now.getHours())}${_p(_now.getMinutes())}${_p(_now.getSeconds())}`;
    const _plate=String(reg||vehicleId||"vehicle").replace(/\s/g,"").toUpperCase();
    const folderPath = "Tim_Car_Phot/" + _plate + "/" + _date;
    const filename = _dt + "_" + viewName + ".jpg";
    setStatus("Uploading " + filename + "...");
    const uploadResp = await fetch(SCRIPT_URL, { method:"POST", body:JSON.stringify({image:base64,filename,mimeType:"image/jpeg",folderPath}) });
    const result = await uploadResp.json();
    if (!result.success) throw new Error(result.error || "Upload failed");
    return result.url;
  };

  const upload = async (file) => {
    if (!file) return;
    const isImg = file.type.startsWith("image/") || file.type==="" ||
      /\.(jpg|jpeg|png|gif|webp|heic|heif|bmp|tiff?)$/i.test(file.name);
    if (!isImg) { setError("Image files only"); return; }

    setUploading(true); setError(null);
    try {
      setStatus("Resizing image...");
      const resultUrl = bucket
        ? await uploadToSupabase(file)
        : await uploadToGoogleDrive(file);
      const oldUrl = url;
      onChange(resultUrl);
      if (oldUrl) deleteFromStorage(oldUrl); // best-effort cleanup of the replaced file
      setStatus(""); setError(null);
    } catch(e) {
      setError("❌ " + e.message);
      setStatus("");
    }
    setUploading(false);
  };

  const driveId = !bucket && extractDriveId(url);
  const preview = driveId ? `https://drive.google.com/thumbnail?id=${driveId}&sz=w400` : (url||null);

  const [actionSheet, setActionSheet] = useState(false);
  const [lightbox,    setLightbox]    = useState(false);

  const pasteFromClipboard = async () => {
    setActionSheet(false);
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imgType = item.types.find(t => t.startsWith("image/"));
        if (imgType) {
          const blob = await item.getType(imgType);
          upload(new File([blob], `${viewName||label||"photo"}.png`, {type:imgType}));
          return;
        }
      }
      alert("No image found in clipboard — copy an image first.");
    } catch {
      fileRef.current?.click();
    }
  };

  return (
    <div style={{position:"relative"}}>
      {lightbox && <ImgLightbox url={url} onClose={()=>setLightbox(false)}/>}
      {/* Hidden file inputs */}
      <input ref={fileRef} type="file" style={{display:"none"}}
        onChange={e => { upload(e.target.files[0]); e.target.value=""; }}/>
      <input ref={camRef} type="file" accept="image/*" capture="environment" style={{display:"none"}}
        onChange={e => { upload(e.target.files[0]); e.target.value=""; }}/>

      {/* Photo tile — tap to open action sheet */}
      <div
        onClick={() => !uploading && setActionSheet(true)}
        onDragOver={e => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={e => { e.preventDefault(); setDragOver(false); upload(e.dataTransfer.files[0]); e.dataTransfer.clearData(); }}
        style={{
          border: `2px dashed ${dragOver ? "var(--accent)" : "var(--border)"}`,
          borderRadius: 10, cursor: uploading ? "wait" : "pointer",
          background: dragOver ? "rgba(255,154,92,.06)" : "var(--surface2)",
          aspectRatio: "4/3", overflow: "hidden", position: "relative",
          display: "flex", alignItems: "center", justifyContent: "center",
          transition: "all .15s",
        }}>
        {uploading ? (
          <div style={{textAlign:"center",color:"var(--accent)",padding:8}}>
            <div style={{width:24,height:24,border:"3px solid rgba(255,154,92,.2)",borderTop:"3px solid var(--accent)",
              borderRadius:"50%",animation:"spin .8s linear infinite",margin:"0 auto 6px"}}/>
            <div style={{fontSize:11,maxWidth:120,margin:"0 auto",lineHeight:1.4}}>{status||"Uploading..."}</div>
          </div>
        ) : preview ? (
          <>
            <DriveImg url={url} alt={label} style={{width:"100%",height:"100%",objectFit:"cover"}}/>
            <div style={{position:"absolute",inset:0,background:"rgba(0,0,0,.35)",
              display:"flex",alignItems:"center",justifyContent:"center"}}>
              <div style={{background:"rgba(0,0,0,.55)",color:"#fff",borderRadius:8,padding:"5px 10px",fontSize:11,fontWeight:600}}>
                ✏️ Change
              </div>
            </div>
            <button
              onClick={e=>{ e.stopPropagation(); setLightbox(true); }}
              title="Enlarge"
              style={{position:"absolute",top:6,right:6,background:"rgba(0,0,0,.6)",
                border:"none",borderRadius:6,color:"#fff",fontSize:14,cursor:"pointer",
                padding:"3px 7px",lineHeight:1,zIndex:1}}>
              ⛶
            </button>
          </>
        ) : (
          <div style={{textAlign:"center",color:"var(--text3)",padding:8}}>
            <div style={{fontSize:26,marginBottom:4}}>📷</div>
            <div style={{fontSize:11,fontWeight:600}}>{label}</div>
            <div style={{fontSize:10,marginTop:2}}>Tap to add</div>
          </div>
        )}
      </div>

      {/* Label */}
      <div style={{fontSize:11,fontWeight:700,color:"var(--text3)",marginTop:5,textAlign:"center",textTransform:"uppercase",letterSpacing:".06em"}}>{label}</div>

      {/* Error */}
      {error && <div style={{fontSize:10,color:"var(--red)",marginTop:3,textAlign:"center"}}>{error}</div>}

      {/* Action sheet */}
      {actionSheet && (
        <div onClick={()=>setActionSheet(false)}
          style={{position:"fixed",inset:0,background:"rgba(0,0,0,.55)",zIndex:10000,display:"flex",alignItems:"flex-end",justifyContent:"center"}}>
          <div onClick={e=>e.stopPropagation()}
            style={{background:"var(--surface)",borderRadius:"16px 16px 0 0",padding:"16px 16px 28px",width:"100%",maxWidth:420}}>
            <div style={{fontSize:13,fontWeight:700,marginBottom:14,textAlign:"center",color:"var(--text2)",textTransform:"uppercase",letterSpacing:".06em"}}>
              {label} Photo
            </div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:url?12:0}}>
              <button className="btn btn-ghost"
                style={{padding:"14px 8px",display:"flex",flexDirection:"column",alignItems:"center",gap:6,fontSize:13,fontWeight:600}}
                onClick={()=>{ setActionSheet(false); camRef.current?.click(); }}>
                <span style={{fontSize:28}}>📷</span>Camera
              </button>
              <button className="btn btn-ghost"
                style={{padding:"14px 8px",display:"flex",flexDirection:"column",alignItems:"center",gap:6,fontSize:13,fontWeight:600}}
                onClick={()=>{ setActionSheet(false); fileRef.current?.click(); }}>
                <span style={{fontSize:28}}>🖼️</span>Files
              </button>
              <button className="btn btn-ghost"
                style={{padding:"14px 8px",display:"flex",flexDirection:"column",alignItems:"center",gap:6,fontSize:13,fontWeight:600,
                  color:"var(--blue)",opacity:(reg||vehicleId)?1:0.4}}
                onClick={()=>{ setActionSheet(false); openBrowse(); }}>
                <span style={{fontSize:28}}>☁️</span>Drive
              </button>
              <button className="btn btn-ghost"
                style={{padding:"14px 8px",display:"flex",flexDirection:"column",alignItems:"center",gap:6,fontSize:13,fontWeight:600}}
                onClick={pasteFromClipboard}>
                <span style={{fontSize:28}}>📋</span>Paste
              </button>
            </div>
            {url && (
              <button className="btn btn-ghost"
                style={{width:"100%",padding:"12px 8px",fontSize:13,fontWeight:600,color:"var(--red)"}}
                onClick={()=>{ setActionSheet(false); onChange(""); if(url) deleteFromStorage(url); }}>
                🗑️ Remove Photo
              </button>
            )}
          </div>
        </div>
      )}

      {/* Drive photo picker */}
      {browsing && (
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.85)",zIndex:9999,display:"flex",alignItems:"flex-end",justifyContent:"center"}}
          onClick={()=>setBrowsing(false)}>
          <div style={{background:"var(--surface)",borderRadius:"12px 12px 0 0",padding:16,width:"100%",maxWidth:600,maxHeight:"75vh",overflowY:"auto"}}
            onClick={e=>e.stopPropagation()}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
              <div style={{fontWeight:700,fontSize:14}}>
                ☁️ Google Drive — <code style={{fontFamily:"DM Mono,monospace",fontSize:12,color:"var(--blue)"}}>Tim_Car_Phot / {String(reg||vehicleId||"").replace(/\s/g,"").toUpperCase()}</code>
              </div>
              <button className="btn btn-ghost btn-xs" onClick={()=>setBrowsing(false)}>✕ Close</button>
            </div>
            {browseLoading && (
              <div style={{textAlign:"center",padding:24,color:"var(--text3)"}}>
                <div style={{width:24,height:24,border:"3px solid rgba(255,255,255,.2)",borderTop:"3px solid var(--accent)",borderRadius:"50%",animation:"spin .8s linear infinite",margin:"0 auto 8px"}}/>
                Loading photos from Drive...
              </div>
            )}
            {!browseLoading && drivePhotos && drivePhotos.length === 0 && (
              <div style={{textAlign:"center",padding:24,color:"var(--text3)",fontSize:13}}>
                No photos found for this plate in Google Drive
              </div>
            )}
            {!browseLoading && drivePhotos && drivePhotos.length > 0 && (
              <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(100px,1fr))",gap:8}}>
                {drivePhotos.map((p,i)=>(
                  <div key={i} style={{cursor:"pointer",borderRadius:8,overflow:"hidden",border:"2px solid var(--border)",transition:"border-color .15s"}}
                    onMouseEnter={e=>e.currentTarget.style.borderColor="var(--accent)"}
                    onMouseLeave={e=>e.currentTarget.style.borderColor="var(--border)"}
                    onClick={()=>{ onChange(p.url); setBrowsing(false); }}>
                    <img src={p.url} alt={p.name||"photo"} style={{width:"100%",aspectRatio:"4/3",objectFit:"cover",display:"block"}}
                      onError={e=>{e.target.style.display="none";}}/>
                    {p.name && <div style={{fontSize:9,color:"var(--text3)",padding:"2px 4px",background:"var(--surface2)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.name}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// BOOK-IN MODAL — scan disc → lookup → new/return decision
// ═══════════════════════════════════════════════════════════════
