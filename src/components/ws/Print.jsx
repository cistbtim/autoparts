import { billItems, withFeeNote } from "../../lib/checkFee.js";
import { getSettings, curSym } from "../../lib/settings.js";
import { toImgUrl, waLink, groupedRowsHtml, buildQuoteView } from "../../lib/helpers.js";

// job.vehicle_model is often stored as the catalog code (e.g. "VV42B") rather
// than the human-readable model name — resolve the display name from the
// vehicle catalog so printed documents show "V40 Cross Country", not the code.
function resolveVehicleModel(job, vehicles=[]) {
  if(!job.vehicle_model||!job.vehicle_make) return job.vehicle_model||"";
  const match = vehicles.find(v=>(v.code===job.vehicle_model||v.model===job.vehicle_model)&&(v.make||"").toLowerCase()===(job.vehicle_make||"").toLowerCase());
  return match?.model || job.vehicle_model;
}

// Printed quotes/invoices must group parts before labour (matching the on-screen
// split in WorkshopJobDetail) while keeping whatever order the user set within each
// group via the row ▲▼ sort buttons — never re-sort by anything else. Items without
// a sort_order yet (not manually reordered) fall back to their incoming array
// position, so unsorted jobs print exactly as before this feature existed.
function sortForPrint(items) {
  return [...items]
    .map((it,idx)=>({it,idx}))
    .sort((a,b)=>{
      const td=(a.it.type==="part"?0:1)-(b.it.type==="part"?0:1);
      if(td!==0) return td;
      const ao=a.it.sort_order!=null?+a.it.sort_order:a.idx;
      const bo=b.it.sort_order!=null?+b.it.sort_order:b.idx;
      return ao-bo;
    })
    .map(x=>x.it);
}

// Single source of truth for the check-in inspection checklist — Workshop.jsx
// imports this instead of keeping its own copy, so the live checklist UI and
// the printed report can never drift apart again (they previously did: this
// list was missing brakes/engine/coolant that the UI already had).
export const CHECKLIST_ITEMS=[
  {key:"windscreen",   label:"Windscreen",            icon:"🔲"},
  {key:"roof",         label:"Roof",                  icon:"🔳"},
  {key:"body_front",    label:"Front Bumper / Body",   icon:"🚗"},
  {key:"lights_front", label:"Front Lights",          icon:"💡"},
  {key:"body_left",     label:"Left Side Body",        icon:"◀️"},
  {key:"mirror_glass_left",  label:"Door Mirror Glass Left Side",  icon:"🪞"},
  {key:"door_glass_left",  label:"Door Glass Left Side",  icon:"🪟"},
  {key:"body_rear",     label:"Rear Bumper / Body",    icon:"🚙"},
  {key:"windscreen_rear",  label:"Rear Windscreen",       icon:"⬛"},
  {key:"lights_rear",  label:"Rear Lights",           icon:"🔴"},
  {key:"body_right",   label:"Right Side Body",       icon:"▶️"},
  {key:"door_glass_right", label:"Door Glass Right Side", icon:"🪟"},
  {key:"mirror_glass_right", label:"Door Mirror Glass Right Side", icon:"🪞"},
  {key:"wipers",       label:"Wipers",                icon:"🌧️"},
  {key:"tyres",        label:"Tyres Condition",       icon:"⚫"},
  {key:"brakes_front", label:"Front Brakes",          icon:"🛑"},
  {key:"brakes_rear",  label:"Rear Brakes",           icon:"🟥"},
  {key:"engine",       label:"Engine Check",          icon:"⚙️"},
  {key:"oil_cap",      label:"Oil Cap",               icon:"🛢️"},
  {key:"belt",         label:"Belt",                  icon:"➰"},
  {key:"coolant",      label:"Coolant Level",         icon:"💧"},
  {key:"spare_wheel",  label:"Spare Wheel",           icon:"🛞"},
  {key:"fuel_level",   label:"Fuel Level",            icon:"⛽"},
  {key:"interior",     label:"Interior Condition",    icon:"💺"},
  {key:"seat_front",   label:"Front Seat",            icon:"💺"},
  {key:"seat_rear",    label:"Rear Seat",             icon:"🪑"},
  {key:"dash_lights",  label:"Dashboard Warning Lights",icon:"⚠️"},
  {key:"radio",        label:"Radio / Electronics",   icon:"📻"},
  {key:"boot",         label:"Boot / Trunk",          icon:"📦"},
  {key:"boot_inside",  label:"Inside the Boot",       icon:"🧳"},
];

export function printStockLabel(p, settings, labelType="shop") {
  const sym = curSym(settings?.currency||"R");
  const shopName = settings?.shop_name||"VelGenius";
  const isWs = labelType==="ws";
  const lw = (settings?.label_w||50)+"mm";
  const lh = (settings?.label_h||50)+"mm";
  const w = window.open("","_blank","width=380,height=300");
  if(!w) return;
  w.document.write(`<!DOCTYPE html><html><head><title>Label</title>
  <style>
    @page{size:${lw} ${lh};margin:0}
    @media print{body{margin:0}}
    *{box-sizing:border-box}
    body{font-family:Arial,sans-serif;margin:0;padding:0;background:#fff;color:#000}
    .label{width:${lw};height:${lh};padding:2mm 3mm;display:flex;flex-direction:column;justify-content:space-between;border:0.5pt solid #ccc}
    .hdr{font-size:6pt;font-weight:bold;text-transform:uppercase;letter-spacing:.1em;color:${isWs?"#e65100":"#1565c0"};border-bottom:0.5pt solid ${isWs?"#e65100":"#1565c0"};padding-bottom:0.5mm;margin-bottom:1mm}
    .name{font-size:8.5pt;font-weight:bold;line-height:1.2;overflow:hidden;max-height:12mm}
    .sku{font-family:"Courier New",monospace;font-size:7pt;color:#444;margin-top:0.5mm;letter-spacing:.04em}
    .footer{display:flex;justify-content:space-between;align-items:flex-end;margin-top:auto}
    .price{font-size:12pt;font-weight:bold}
    .info{text-align:right;font-size:6.5pt;color:#555}
  </style></head>
  <body onload="window.print();window.close()">
  <div class="label">
    <div class="hdr">${isWs?"🔧 WORKSHOP":"📦 SPARE SHOP"} · ${shopName}</div>
    <div class="name">${(p.name||"").replace(/</g,"&lt;")}</div>
    <div class="sku">SKU: ${p.sku||"—"}${p.oe_number?" | OE: "+p.oe_number:""}</div>
    <div class="footer">
      <div>
        <div class="price">${sym} ${(+(p.price)||0).toFixed(2)}</div>
        ${p.bin_location?`<div style="font-size:6pt;color:#888;margin-top:0.5mm">📍 ${p.bin_location}</div>`:""}
      </div>
      <div class="info">
        Qty: ${isWs?(+p.qty||0):(+p.stock||0)}${p.unit?" "+p.unit:""}
      </div>
    </div>
  </div>
  </body></html>`);
  w.document.close();
}

export function printChecklistReport(job, checklist, settings, removedParts=[], otherDamage=[]) {
  const shopName = settings?.shop_name||"VelGenius";
  const now = new Date().toLocaleString();
  const statusIcon = s => s==="ok"?"✓":s==="issue"?"✗":s==="na"?"—":"·";
  const statusColor = s => s==="ok"?"#16a34a":s==="issue"?"#dc2626":s==="na"?"#6b7280":"#9ca3af";
  const rows = CHECKLIST_ITEMS.map(item=>{
    const cl=checklist[item.key]||{};
    const st=cl.status||"pending";
    const note=cl.note||"";
    const photos=Array.isArray(cl.photo_urls)?cl.photo_urls:(cl.photo_url?[cl.photo_url]:[]);
    const thumbs=photos.map(photo=>{
      const thumbUrl=photo.includes("/storage/v1/object/public/")?photo:toImgUrl(photo).replace(/sz=w200/,"sz=w120"); // print windows have no thumbnail fallback, so use the original
      const m = photo.match(/\/file\/d\/([^/]+)/) || photo.match(/thumbnail[?]id=([^&]+)/) || photo.match(/[?&]id=([^&]+)/);
      const fullUrl = m ? `https://drive.google.com/uc?export=view&id=${m[1]}` : photo;
      return `<a href="${fullUrl}" target="_blank" style="cursor:pointer;text-decoration:none"><img src="${thumbUrl}" style="width:44px;height:44px;object-fit:cover;border-radius:4px;border:1px solid #e5e7eb;transition:opacity 0.2s;cursor:pointer" onmouseover="this.style.opacity='0.7'" onmouseout="this.style.opacity='1'"/></a>`;
    }).join("");
    return `<tr>
      <td style="padding:6px 8px;font-size:12px">${item.icon} ${item.label}</td>
      <td style="padding:6px 8px;text-align:center;font-weight:700;font-size:14px;color:${statusColor(st)}">${statusIcon(st)}</td>
      <td style="padding:6px 8px;font-size:11px;color:#374151">${note||""}</td>
      <td style="padding:6px 8px;text-align:center"><div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:center">${thumbs}</div></td>
    </tr>`;
  }).join("");
  const okCount   = CHECKLIST_ITEMS.filter(i=>(checklist[i.key]?.status||"pending")==="ok").length;
  const issCount  = CHECKLIST_ITEMS.filter(i=>(checklist[i.key]?.status||"pending")==="issue").length;
  const naCount   = CHECKLIST_ITEMS.filter(i=>(checklist[i.key]?.status||"pending")==="na").length;
  const rpRows = removedParts.map(rp=>{
    const thumbs=(rp.photo_urls||[]).map(photo=>{
      const thumbUrl=photo.includes("/storage/v1/object/public/")?photo:toImgUrl(photo).replace(/sz=w200/,"sz=w120"); // print windows have no thumbnail fallback, so use the original
      const m = photo.match(/\/file\/d\/([^/]+)/) || photo.match(/thumbnail[?]id=([^&]+)/) || photo.match(/[?&]id=([^&]+)/);
      const fullUrl = m ? `https://drive.google.com/uc?export=view&id=${m[1]}` : photo;
      return `<a href="${fullUrl}" target="_blank" style="cursor:pointer;text-decoration:none"><img src="${thumbUrl}" style="width:44px;height:44px;object-fit:cover;border-radius:4px;border:1px solid #e5e7eb"/></a>`;
    }).join("");
    return `<tr>
      <td style="padding:6px 8px;font-size:12px">${rp.part_name||""}</td>
      <td style="padding:6px 8px;font-size:11px;color:#374151">${rp.note||""}</td>
      <td style="padding:6px 8px;text-align:center"><div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:center">${thumbs}</div></td>
    </tr>`;
  }).join("");
  const odRows = otherDamage.map(od=>{
    const thumbs=(od.photo_urls||[]).map(photo=>{
      const thumbUrl=photo.includes("/storage/v1/object/public/")?photo:toImgUrl(photo).replace(/sz=w200/,"sz=w120"); // print windows have no thumbnail fallback, so use the original
      const m = photo.match(/\/file\/d\/([^/]+)/) || photo.match(/thumbnail[?]id=([^&]+)/) || photo.match(/[?&]id=([^&]+)/);
      const fullUrl = m ? `https://drive.google.com/uc?export=view&id=${m[1]}` : photo;
      return `<a href="${fullUrl}" target="_blank" style="cursor:pointer;text-decoration:none"><img src="${thumbUrl}" style="width:44px;height:44px;object-fit:cover;border-radius:4px;border:1px solid #e5e7eb"/></a>`;
    }).join("");
    return `<tr>
      <td style="padding:6px 8px;font-size:12px">${od.description||""}</td>
      <td style="padding:6px 8px;font-size:11px;color:#374151">${od.note||""}</td>
      <td style="padding:6px 8px;text-align:center"><div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:center">${thumbs}</div></td>
    </tr>`;
  }).join("");
  // Large copies of every photo, printed after the report. iPhone drops the links behind the small
  // table thumbnails when it makes a PDF, so the big photos have to be inside the document itself.
  const esc = v => String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/"/g,"&quot;");
  const gallery = [
    ...CHECKLIST_ITEMS.map(item=>{ const cl=checklist[item.key]||{}; return {label:item.label,photos:Array.isArray(cl.photo_urls)?cl.photo_urls:(cl.photo_url?[cl.photo_url]:[])}; }),
    ...otherDamage.map(od=>({label:od.description||"Other damage",photos:od.photo_urls||[]})),
    ...removedParts.map(rp=>({label:rp.part_name||"Removed part",photos:rp.photo_urls||[]})),
  ].flatMap(g=>g.photos.map((photo,n)=>({
    label:g.label+(g.photos.length>1?` (${n+1}/${g.photos.length})`:""),
    url:(toImgUrl(photo)||photo).replace(/sz=w200/,"sz=w1000").replace(/width=400/,"width=1000"),
  })));
  const appendix = gallery.length ? `
    <div id="appx">
      <h2 style="font-size:14px;margin:0 0 8px">📷 Photos</h2>
      ${gallery.map(g=>`<div class="ph"><img src="${esc(g.url)}" data-label="${esc(g.label)}"/><div class="cap">${esc(g.label)}</div></div>`).join("")}
    </div>` : "";
  const w=window.open("","_blank","width=800,height=900");
  if(!w) return;
  w.document.write(`<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Check-in Report</title>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js"></script>
  <style>
    @page{size:A4;margin:15mm}
    html{-webkit-text-size-adjust:100%}
    @media print{body{margin:0;padding:0!important}.no-print{display:none!important}}
    body.printing .no-print{display:none!important}
    table{table-layout:fixed}
    thead{display:table-header-group}
    tr,.veh,.sig,.summary{page-break-inside:avoid;break-inside:avoid}
    img{max-width:100%}
    *{box-sizing:border-box}
    #appx{page-break-before:always;break-before:page;margin-top:24px}
    .ph{display:inline-block;vertical-align:top;width:50%;padding:0 4px 10px;page-break-inside:avoid;break-inside:avoid}
    .ph img{width:100%;height:270px;object-fit:contain;background:#f3f4f6;border:1px solid #e5e7eb;border-radius:6px;display:block}
    .cap{font-size:11px;font-weight:700;color:#374151;text-align:center;margin-top:3px}
    body{font-family:Arial,sans-serif;color:#111;background:#fff;padding:20px}
    h1{font-size:18px;margin:0 0 4px}
    .sub{font-size:12px;color:#6b7280;margin-bottom:16px}
    .veh{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:12px;margin-bottom:16px}
    .vf{font-size:10px;color:#6b7280;margin-bottom:2px}
    .vv{font-size:13px;font-weight:700}
    table{width:100%;border-collapse:collapse;font-size:12px}
    th{background:#f3f4f6;padding:7px 8px;text-align:left;font-size:11px;color:#374151;border-bottom:2px solid #d1d5db}
    tr:nth-child(even){background:#f9fafb}
    td{border-bottom:1px solid #e5e7eb;vertical-align:middle}
    .summary{display:flex;gap:16px;margin-top:16px;font-size:12px}
    .badge{padding:4px 12px;border-radius:20px;font-weight:700}
    .sig{margin-top:32px;display:flex;gap:40px}
    .sig-box{flex:1;border-top:1px solid #111;padding-top:6px;font-size:11px;color:#6b7280}
    .print-btn{display:inline-block;margin-bottom:16px;padding:8px 20px;background:#1d4ed8;color:#fff;border:none;border-radius:6px;cursor:pointer;font-size:13px}
  </style></head>
  <body>
    <div class="no-print" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px">
      <button id="pdfBtn" class="print-btn" style="margin:0" onclick="savePdf()">📄 Save as PDF</button>
      <button class="print-btn" style="margin:0;background:#4b5563" onclick="window.print()">🖨️ Print</button>
    </div>
    <div id="rpt">
    <h1>🔧 ${shopName}</h1>
    <div class="sub">Vehicle Check-in Inspection Report · Printed: ${now}</div>
    <div class="veh">
      <div><div class="vf">Plate / Reg</div><div class="vv">${job.vehicle_reg||"—"}</div></div>
      <div><div class="vf">Make / Model</div><div class="vv">${(job.vehicle_make||"")} ${(job.vehicle_model||"")||"—"}</div></div>
      <div><div class="vf">Year</div><div class="vv">${job.vehicle_year||"—"}</div></div>
      <div><div class="vf">Color</div><div class="vv">${job.vehicle_color||"—"}</div></div>
      <div><div class="vf">Mileage</div><div class="vv">${job.mileage?Number(job.mileage).toLocaleString()+" km":"—"}</div></div>
      <div><div class="vf">Job ID</div><div class="vv" style="font-family:monospace;font-size:11px">${job.id||"—"}</div></div>
      <div><div class="vf">Customer</div><div class="vv">${job.customer_name||"—"}</div></div>
      <div><div class="vf">Date In</div><div class="vv">${job.date_in||"—"}</div></div>
      <div><div class="vf">Mechanic</div><div class="vv">${job.mechanic||"—"}</div></div>
      ${job.vin?`<div style="grid-column:1/-1"><div class="vf">VIN</div><div class="vv" style="font-family:monospace;font-size:12px">${job.vin}</div></div>`:""}
    </div>
    <table>
      <thead><tr>
        <th style="width:36%">Item</th>
        <th style="width:10%;text-align:center">Status</th>
        <th style="width:40%">Note</th>
        <th style="width:14%;text-align:center">Photo</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="summary">
      <span class="badge" style="background:#dcfce7;color:#16a34a">✓ OK: ${okCount}</span>
      <span class="badge" style="background:#fee2e2;color:#dc2626">✗ Issues: ${issCount}</span>
      <span class="badge" style="background:#f3f4f6;color:#6b7280">— N/A: ${naCount}</span>
    </div>
    ${otherDamage.length?`
    <h2 style="font-size:14px;margin:20px 0 8px">🩹 Other Damage</h2>
    <table>
      <thead><tr>
        <th style="width:36%">Description</th>
        <th style="width:50%">Note</th>
        <th style="width:14%;text-align:center">Photo</th>
      </tr></thead>
      <tbody>${odRows}</tbody>
    </table>`:""}
    ${removedParts.length?`
    <h2 style="font-size:14px;margin:20px 0 8px">🔧 Removed Parts</h2>
    <table>
      <thead><tr>
        <th style="width:36%">Part</th>
        <th style="width:50%">Memo</th>
        <th style="width:14%;text-align:center">Photo</th>
      </tr></thead>
      <tbody>${rpRows}</tbody>
    </table>`:""}
    <div class="sig">
      <div class="sig-box">Customer Signature</div>
      <div class="sig-box">Staff Signature</div>
      <div class="sig-box">Date</div>
    </div>
    </div>
    ${appendix}
    <script>
    var READY=null; // finished PDF waiting for a second tap (iPhone only allows sharing straight from a tap)
    var ORIGIN=${JSON.stringify(window.location.origin)}, FNAME=${JSON.stringify("Check-in-"+String(job.vehicle_reg||job.id||"report").replace(/[^A-Za-z0-9_-]/g,"")+".pdf")};
    async function savePdf(){
      var btn=document.getElementById('pdfBtn'), old='📄 Save as PDF';
      if(READY){
        try{ await navigator.share({files:[READY],title:FNAME}); }
        catch(e){ if(e&&e.name!=='AbortError') alert('Could not share the PDF: '+(e.message||e)); }
        return;
      }
      btn.disabled=true; btn.textContent='⏳ Preparing PDF…';
      try{
        var imgs=[].slice.call(document.querySelectorAll('#rpt img, #appx img'));
        await Promise.all(imgs.map(function(im){return new Promise(function(res){
          var src=im.getAttribute('src')||'';
          if(/^https:/.test(src)&&src.indexOf(ORIGIN)!==0){
            var done=false, fin=function(){ if(!done){done=true;res();} };
            setTimeout(function(){ if(!done&&!im.complete){ im.style.visibility='hidden'; } fin(); },8000);
            im.crossOrigin='anonymous'; im.onload=fin; im.onerror=function(){im.style.visibility='hidden';fin();};
            im.src=ORIGIN+'/api/photo-proxy?u='+encodeURIComponent(src);
          } else res();
        });}));
        var rpt=document.getElementById('rpt');
        // iPhone returns a blank page above ~16M canvas pixels, so long reports render at a lower scale
        var scale=Math.min(2,Math.sqrt(15e6/(800*Math.max(1,rpt.scrollHeight))));
        var pdf=await html2pdf().set({
          margin:[10,8,12,8], filename:FNAME, image:{type:'jpeg',quality:0.92},
          html2canvas:{scale:scale,useCORS:true,backgroundColor:'#ffffff',windowWidth:800},
          jsPDF:{unit:'mm',format:'a4',orientation:'portrait'},
          pagebreak:{mode:['css','legacy'],avoid:['tr','.veh','.sig','.summary']}
        }).from(rpt).toPdf().get('pdf');
        addPhotoPages(pdf);
        var blob=pdf.output('blob');
        var file=new File([blob],FNAME,{type:'application/pdf'});
        var IOS=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
        if(IOS&&navigator.canShare&&navigator.canShare({files:[file]})){
          READY=file; btn.disabled=false; btn.textContent='📤 Share / Save PDF';
          return;
        } else {
          var a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=FNAME; document.body.appendChild(a); a.click(); a.remove();
        }
      }catch(e){ alert('Could not create the PDF: '+(e&&e.message||e)); }
      btn.disabled=false; btn.textContent=old;
    }
    // Photos are added one by one (6 per page) at full resolution, so they stay sharp when zoomed.
    function addPhotoPages(pdf){
      var imgs=[].slice.call(document.querySelectorAll('#appx img')).filter(function(im){return im.naturalWidth>0;});
      imgs.forEach(function(im,i){
        if(i%6===0) pdf.addPage();
        var x=8+(i%2)*99, y=10+Math.floor((i%6)/2)*91;
        var k=Math.min(1,1200/Math.max(im.naturalWidth,im.naturalHeight));
        var c=document.createElement('canvas'); c.width=Math.round(im.naturalWidth*k); c.height=Math.round(im.naturalHeight*k);
        var g=c.getContext('2d'); g.fillStyle='#fff'; g.fillRect(0,0,c.width,c.height); g.drawImage(im,0,0,c.width,c.height);
        var fit=Math.min(95/c.width,82/c.height), pw=c.width*fit, ph=c.height*fit;
        pdf.addImage(c.toDataURL('image/jpeg',0.85),'JPEG',x+(95-pw)/2,y+(82-ph)/2,pw,ph);
        c.width=c.height=0;
        pdf.setFontSize(9);
        pdf.text(String(im.getAttribute('data-label')||'').replace(/[^\\x20-\\x7E]/g,'').slice(0,55),x+47.5,y+87,{align:'center'});
      });
    }
    </script>
  </body></html>`);
  w.document.close();
}

export function printJobCardSheet(job, items=[], settings) {
  const shopName = settings?.shop_name||"Workshop";
  const now = new Date().toLocaleString();

  const checkRow = (item) => `
    <tr>
      <td style="padding:6px 8px;font-size:12px">${item.icon} ${item.label}</td>
      <td style="padding:6px 8px;text-align:center"><span style="display:inline-block;width:15px;height:15px;border:1.5px solid #444;border-radius:3px"></span></td>
      <td style="padding:6px 8px;text-align:center"><span style="display:inline-block;width:15px;height:15px;border:1.5px solid #444;border-radius:3px"></span></td>
      <td style="padding:6px 8px;text-align:center"><span style="display:inline-block;width:15px;height:15px;border:1.5px solid #444;border-radius:3px"></span></td>
      <td style="padding:6px 8px"><div style="border-bottom:1px solid #aaa;min-height:18px;width:100%"></div></td>
    </tr>`;

  const workRow = (item) => `
    <tr>
      <td style="padding:8px 10px;border-bottom:1px solid #e5e7eb">${item.description||""}${item.part_sku?`<br/><span style="font-size:11px;color:#888;font-family:monospace">${item.part_sku}</span>`:""}</td>
      <td style="padding:8px 10px;text-align:center;border-bottom:1px solid #e5e7eb">${item.qty||1}</td>
    </tr>`;

  const parts  = items.filter(i=>i.type==="part");
  const labour = items.filter(i=>i.type!="part");
  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Job Card</title>
    <style>
    @media print{body{margin:0}.no-print{display:none}}
    *{box-sizing:border-box}
    body{font-family:Arial,sans-serif;color:#111;background:#fff;padding:18px;font-size:12px}
    .hdr{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2.5px solid #111;padding-bottom:10px;margin-bottom:12px}
    .shop-name{font-size:20px;font-weight:900;letter-spacing:.5px}
    .info-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:10px;margin-bottom:10px}
    .vf{font-size:9px;color:#6b7280;margin-bottom:1px;text-transform:uppercase;letter-spacing:.04em}
    .vv{font-size:12px;font-weight:700}
    .sec{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:#374151;border-bottom:1.5px solid #111;padding-bottom:3px;margin:10px 0 5px}
    .write-box{border:1px solid #d1d5db;border-radius:5px;padding:8px 10px;min-height:40px;font-size:12px;line-height:1.6;margin-bottom:8px}
    table{width:100%;border-collapse:collapse;margin-bottom:6px}
    th{background:#374151;color:#fff;padding:6px 8px;text-align:left;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.05em}
    tr:nth-child(even){background:#f9fafb}
    td{border-bottom:1px solid #e5e7eb;vertical-align:middle}
    .sig{margin-top:20px;display:flex;gap:28px}
    .sig-box{flex:1;border-top:1.5px solid #111;padding-top:5px;font-size:10px;color:#6b7280}
    .print-btn{display:inline-block;margin-bottom:14px;padding:7px 18px;background:#1d4ed8;color:#fff;border:none;border-radius:6px;cursor:pointer;font-size:13px}
  </style></head>
  <body>
    <button class="print-btn no-print" onclick="window.print()">🖨️ Print / Save PDF</button>

    <div class="hdr">
      <div>
        <div class="shop-name">🔧 ${shopName}</div>
        <div style="font-size:10px;color:#6b7280;margin-top:2px">Job Card / Work Sheet</div>
      </div>
      <div style="text-align:right">
        <div style="font-size:14px;font-weight:800;text-transform:uppercase;letter-spacing:.06em">Job Card</div>
        <div style="font-size:12px;font-weight:700;font-family:monospace;margin-top:2px">Job #${job.id||"—"}</div>
        <div style="font-size:10px;color:#9ca3af;margin-top:2px">Printed: ${now}</div>
      </div>
    </div>

    <div class="info-grid">
      <div><div class="vf">Plate / Reg</div><div class="vv">${job.vehicle_reg||"—"}</div></div>
      <div><div class="vf">Make / Model</div><div class="vv">${[job.vehicle_make,job.vehicle_model].filter(Boolean).join(" ")||"—"}</div></div>
      <div><div class="vf">Year / Color</div><div class="vv">${[job.vehicle_year,job.vehicle_color].filter(Boolean).join(" · ")||"—"}</div></div>
      <div><div class="vf">Customer</div><div class="vv">${(job.customer_name||"—").replace(/</g,"&lt;")}</div></div>
      <div><div class="vf">Phone</div><div class="vv">${job.customer_phone||"—"}</div></div>
      <div><div class="vf">Mileage</div><div class="vv">${job.mileage?Number(job.mileage).toLocaleString()+" km":"—"}</div></div>
      <div><div class="vf">Date In</div><div class="vv">${job.date_in||"—"}</div></div>
      <div><div class="vf">Mechanic</div><div class="vv">${job.mechanic||"—"}</div></div>
      <div><div class="vf">Status</div><div class="vv">${job.status||"—"}</div></div>
      ${job.vin?`<div style="grid-column:1/-1"><div class="vf">VIN</div><div class="vv" style="font-family:monospace;font-size:11px">${job.vin}</div></div>`:""}
    </div>

    <div class="sec">Complaint / Work Requested</div>
    <div class="write-box">${(job.complaint||"").replace(/</g,"&lt;").replace(/\n/g,"<br/>") || "&nbsp;"}</div>

    ${items.length>0?`
    <div class="sec">Work Items</div>
    <table>
      <thead><tr>
        <th style="width:5%">✓</th>
        <th>Description${parts.length>0?" / SKU":""}</th>
        <th style="width:8%;text-align:center">Qty</th>
      </tr></thead>
      <tbody>
        ${parts.length>0?`<tr style="background:#dbeafe"><td colspan="3" style="padding:4px 8px;font-size:10px;font-weight:700;color:#1d4ed8;text-transform:uppercase;letter-spacing:.05em">🔩 Parts</td></tr>${parts.map(workRow).join("")}`:""}
        ${labour.length>0?`<tr style="background:#dcfce7"><td colspan="3" style="padding:4px 8px;font-size:10px;font-weight:700;color:#166534;text-transform:uppercase;letter-spacing:.05em">👷 Labour / Services</td></tr>${labour.map(workRow).join("")}`:""}
      </tbody>
    </table>`:""}

    <div class="sec">Vehicle Inspection Checklist</div>
    <table>
      <thead><tr>
        <th style="width:38%">Item</th>
        <th style="width:8%;text-align:center">OK</th>
        <th style="width:10%;text-align:center">Issue</th>
        <th style="width:8%;text-align:center">N/A</th>
        <th>Notes / Comments</th>
      </tr></thead>
      <tbody>
        ${CHECKLIST_ITEMS.map(checkRow).join("")}
      </tbody>
    </table>

    <div class="sec">Diagnosis / Findings</div>
    <div class="write-box" style="min-height:50px">${(job.diagnosis||"").replace(/</g,"&lt;").replace(/\n/g,"<br/>")||"&nbsp;"}</div>

    <div class="sig">
      <div class="sig-box">Customer Signature</div>
      <div class="sig-box">Mechanic Signature</div>
      <div class="sig-box">Date Completed</div>
    </div>
  </body></html>`;
  const w = window.open("","_blank","width=820,height=1100");
  if(!w) return;
  w.document.write(html);
  w.document.close();
}

export function printJobCardLabel(job, settings) {
  const shopName = settings?.shop_name||"VelGenius";
  const w = window.open("","_blank","width=480,height=360");
  if(!w) return;
  w.document.write(`<!DOCTYPE html><html><head><title>Job Card Label</title>
  <style>
    @page{size:90mm 55mm;margin:0}
    @media print{body{margin:0}}
    *{box-sizing:border-box}
    body{font-family:Arial,sans-serif;margin:0;padding:0;background:#fff;color:#000}
    .label{width:90mm;height:55mm;padding:3mm 4mm;display:flex;flex-direction:column;border:2pt solid #000}
    .hdr{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:1pt solid #000;padding-bottom:1.5mm;margin-bottom:1.5mm}
    .job-id{font-family:"Courier New",monospace;font-size:13pt;font-weight:bold}
    .shop{font-size:5.5pt;color:#666;text-transform:uppercase;letter-spacing:.1em;margin-top:1mm}
    .reg{font-size:15pt;font-weight:bold;font-family:"Courier New",monospace;border:1pt solid #000;padding:0.5mm 2mm;text-align:center;margin-bottom:1.5mm;align-self:flex-start}
    .row{font-size:7pt;margin-bottom:0.8mm;display:flex;gap:2mm}
    .lbl{color:#666;width:14mm;flex-shrink:0}
    .val{font-weight:bold;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
    .complaint{font-size:6.5pt;color:#333;margin-top:1mm;border-top:0.5pt dashed #bbb;padding-top:1mm;overflow:hidden;max-height:7mm}
    .meta{font-size:5.5pt;color:#888;margin-top:auto;display:flex;justify-content:space-between}
  </style></head>
  <body onload="window.print();window.close()">
  <div class="label">
    <div class="hdr">
      <div>
        <div class="job-id">${job.id||""}</div>
        <div class="shop">🔧 ${shopName}</div>
      </div>
      <div style="text-align:right;font-size:6pt;color:#555">
        ${job.date_in||""}<br/>
        <strong>${job.status||""}</strong>
      </div>
    </div>
    <div class="reg">🚗 ${job.vehicle_reg||"—"}</div>
    <div class="row"><span class="lbl">Customer:</span><span class="val">${(job.customer_name||"—").replace(/</g,"&lt;")}</span></div>
    <div class="row"><span class="lbl">Phone:</span><span class="val">${job.customer_phone||"—"}</span></div>
    ${job.vehicle_make?`<div class="row"><span class="lbl">Vehicle:</span><span class="val">${job.vehicle_make||""} ${job.vehicle_model||""} ${job.vehicle_year||""}</span></div>`:""}
    ${job.complaint?`<div class="complaint">Complaint: ${(job.complaint||"").slice(0,120).replace(/</g,"&lt;")}${(job.complaint||"").length>120?"...":""}</div>`:""}
    ${job.mechanic?`<div class="meta"><span>Mechanic: ${job.mechanic}</span><span>${shopName}</span></div>`:`<div class="meta"><span></span><span>${shopName}</span></div>`}
  </div>
  </body></html>`);
  w.document.close();
}

// Page footer for the quote / invoice PDFs. Rendered as a repeating table-footer-group so the bank
// details + "Powered by VelGenius" sit at the bottom of EVERY printed page (page numbers come from @page).
// `reference` = what the customer should quote when paying. Bank strip omitted when no bank details are set.
const PRINT_PAGE_CSS = `
  @page{size:A4;margin:8mm 8mm 14mm;@bottom-center{content:"Page " counter(page) " of " counter(pages);font-family:Arial,sans-serif;font-size:10px;color:#666}}
  .pg{display:table;width:100%}
  .pg-body{display:table-row-group}
  .pg-foot{display:table-footer-group}
  .pg-foot-in{padding-top:8px}
  @media print{.pg{min-height:270mm}}`;
function pageFooterHtml(settings, shopName, reference, thanks) {
  const esc = v => String(v ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  const rows = [["Bank",settings.bank_name],["Account Holder",settings.bank_account_holder],["Account No.",settings.bank_account_number],["Branch Code",settings.bank_branch_code],["SWIFT / IBAN",settings.bank_swift],["Payment Ref.",reference]].filter(([,v])=>v);
  const bank = rows.length ? `
    <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:8px 12px;margin-bottom:8px">
      <div style="font-size:10px;font-weight:800;color:#1e293b;text-transform:uppercase;letter-spacing:.06em;margin-bottom:4px">🏦 Bank Details — Pay To</div>
      <div style="display:flex;flex-wrap:wrap;gap:2px 18px;font-size:11px">
        ${rows.map(([l,v])=>`<span><span style="color:#64748b">${l}:</span> <b style="font-family:monospace">${esc(v)}</b></span>`).join("")}
      </div>
      ${settings.bank_reference_note?`<div style="margin-top:3px;font-size:10px;color:#475569;font-style:italic">ℹ️ ${esc(settings.bank_reference_note)}</div>`:""}
    </div>` : "";
  return `<div class="pg-foot"><div class="pg-foot-in">
    ${bank}
    <div style="border-top:1px solid #e5e5e5;padding-top:6px;font-size:10px;color:#999;text-align:center;line-height:1.5">
      ${esc(shopName)}${settings.phone?" · "+esc(settings.phone):""}${settings.email?" · "+esc(settings.email):""} · ${thanks}
      <div style="margin-top:4px;display:flex;align-items:center;justify-content:center;gap:8px;font-size:13px;color:#bbb">
        <span>Powered by</span>
        <svg width="20" height="20" viewBox="0 0 120 120" fill="none" style="flex-shrink:0">
          <path d="M44,15 L60,34 L76,15 L107,33 L107,87 L60,114 L13,87 L13,33 Z" fill="none" stroke="#aaa" stroke-width="8"/>
          <path d="M22,74 H36 L42,62 L49,86 L55,74 H58 L64,64 L74,52 H88 L96,62 L101,65 V74" fill="none" stroke="#e85d04" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
          <circle cx="70" cy="77" r="7" fill="#fff" stroke="#e85d04" stroke-width="7"/>
          <circle cx="93" cy="77" r="7" fill="#fff" stroke="#e85d04" stroke-width="7"/>
        </svg>
        <span><span style="font-weight:700;color:#e85d04">VEL</span><span style="font-weight:500;color:#999">GENIUS</span></span>
      </div>
    </div>
  </div></div>`;
}

// Vehicle photos on quotes / invoices: fixed-height thumbnails (8 photos = 2 rows) so the whole
// block fits on page 1 under the customer/vehicle cards. Kept outside any flex/grid wrapper —
// iOS Safari can't split those and pushes the entire block to the next page.
function vehiclePhotosHtml(photoList) {
  if(!photoList.length) return "";
  const cols = photoList.length>8 ? 5 : 4;
  return `
    <div style="margin-bottom:14px">
      <div style="font-size:10px;font-weight:700;color:#999;text-transform:uppercase;letter-spacing:.08em;margin-bottom:6px">📸 Vehicle Photos</div>
      <div style="font-size:0">
      ${photoList.map(p=>`<div style="display:inline-block;vertical-align:top;width:${100/cols}%;padding:0 3px 6px;page-break-inside:avoid;break-inside:avoid">
        <img src="${toImgUrl(p.url)||p.url}" referrerpolicy="no-referrer" style="width:100%;height:110px;object-fit:contain;background:#f3f4f6;border-radius:6px;border:1px solid #e5e5e5;display:block"/>
        <div style="font-size:8px;font-weight:700;color:#666;text-align:center;margin-top:2px;text-transform:uppercase;letter-spacing:.04em">${p.label}</div>
      </div>`).join("")}
      </div>
    </div>`;
}

export function printWorkshopInvoice(job, allItems, invoice, settings, photos={}, vehicles=[]) {
  const dispModel = resolveVehicleModel(job, vehicles);
  const C = curSym(settings.currency||getSettings().currency);
  const fmt = v => `${C} ${(+v||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}`;
  const items = withFeeNote(sortForPrint(billItems(job,allItems)),fmt);
  const subtotal = items.reduce((s,i)=>s+(+i.total||0),0);
  const discount = Math.min(subtotal, Math.max(0, +invoice?.discount_amount||0)); // set when converted from a discounted quote
  const taxAmt   = settings.vat_number ? (subtotal-discount)*(settings.tax_rate||0)/100 : 0;
  const total    = subtotal - discount + taxAmt;
  const shopName = settings.shop_name||"Auto Workshop";
  const logoSrc = settings.logo_data || settings.logo_url || "";
  const logoHtml = logoSrc ? `<img src="${logoSrc}" style="max-height:70px;max-width:200px;object-fit:contain;display:block;margin-bottom:8px"/>` : "";
  const photoList = [
    {url:photos.front,label:"Front"},
    {url:photos.frontLeft,label:"Front-Left"},
    {url:photos.frontRight,label:"Front-Right"},
    {url:photos.left,label:"Left"},
    {url:photos.right,label:"Right"},
    {url:photos.rear,label:"Rear"},
    {url:photos.rearLeft,label:"Rear-Left"},
    {url:photos.rearRight,label:"Rear-Right"},
    {url:photos.side,label:"Side"},
  ].filter(p=>p.url);
  const photosBlock = vehiclePhotosHtml(photoList);
  const invId    = invoice?.id||"—";
  const invDate  = invoice?.invoice_date||new Date().toISOString().slice(0,10);
  const status   = invoice?.status||"unpaid";
  const amountPaid = +invoice?.paid_amount||0;

  const rowsHtml = groupedRowsHtml(items,(i,idx)=>`
    <tr style="background:${idx%2===0?"#fff":"#f9f9f9"}">
      <td style="padding:9px 12px;border-bottom:1px solid #e5e5e5">
        <span style="display:inline-block;padding:2px 8px;border-radius:10px;font-size:10px;font-weight:700;background:${i.type==="part"?"#dbeafe":"#dcfce7"};color:${i.type==="part"?"#1d4ed8":"#166534"};margin-right:6px">${i.type==="part"?"PART":"LABOUR"}</span>
        ${i.description}${i.part_sku?`<br/><span style="font-size:11px;color:#888;font-family:monospace">${i.part_sku}</span>`:""}
      </td>
      <td style="padding:9px 12px;border-bottom:1px solid #e5e5e5;text-align:right">${i.qty}</td>
      <td style="padding:9px 12px;border-bottom:1px solid #e5e5e5;text-align:right">${fmt(i.unit_price)}</td>
      <td style="padding:9px 12px;border-bottom:1px solid #e5e5e5;text-align:right;font-weight:700">${fmt(i.total)}</td>
    </tr>`,fmt);

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/>
<title>Workshop Invoice ${invId}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:Arial,sans-serif;font-size:13px;color:#111;padding:36px;max-width:820px;margin:0 auto}
  .header{display:flex;justify-content:space-between;align-items:flex-start;padding-bottom:18px;border-bottom:3px solid #111;margin-bottom:24px}
  .shop-name{font-size:26px;font-weight:900;color:#ff7a2e;letter-spacing:1px}
  .shop-info{font-size:11px;color:#555;margin-top:5px;line-height:1.7}
  .inv-block{text-align:right}
  .inv-title{font-size:20px;font-weight:700}
  .inv-no{font-size:15px;font-weight:700;color:#ff7a2e;margin-top:4px}
  .inv-meta{font-size:12px;color:#555;margin-top:4px;line-height:1.8}
  .status{display:inline-block;padding:3px 12px;border-radius:20px;font-size:11px;font-weight:700}
  .grid2{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:20px}
  .card{background:#f9f9f9;border:1px solid #e5e5e5;border-radius:8px;padding:14px}
  .card-label{font-size:10px;font-weight:700;color:#999;text-transform:uppercase;letter-spacing:.08em;margin-bottom:6px}
  .card-name{font-size:15px;font-weight:700;margin-bottom:3px}
  .card-info{font-size:12px;color:#555;line-height:1.7}
  table{width:100%;border-collapse:collapse;margin-bottom:20px}
  thead tr{background:#111;color:#fff}
  thead th{padding:10px 12px;text-align:left;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.05em}
  thead th:nth-child(n+2){text-align:right}
  .totals{margin-left:auto;width:260px;margin-bottom:24px}
  .t-row{display:flex;justify-content:space-between;padding:6px 0;font-size:13px;border-bottom:1px solid #eee}
  .t-total{display:flex;justify-content:space-between;padding:10px 0;font-size:17px;font-weight:800;color:#ff7a2e;border-top:2px solid #111;margin-top:4px}
  .notes{background:#fff8ed;border:1px solid #fcd34d;border-radius:8px;padding:12px;font-size:12px;margin-bottom:20px}
  .footer{margin-top:28px;padding-top:14px;border-top:1px solid #e5e5e5;font-size:11px;color:#999;text-align:center;line-height:1.8}
  @media print{body{padding:0 6px}}
  ${PRINT_PAGE_CSS}
</style></head><body>
<div class="pg"><div class="pg-body">

  <div class="header">
    <div>
      ${logoHtml}
      <div class="shop-name">${shopName}</div>
      <div class="shop-info">
        ${settings.phone?`📞 ${settings.phone}<br/>`:""}
        ${settings.email?`✉️ ${settings.email}<br/>`:""}
        ${settings.address?`📍 ${settings.address}<br/>`:""}
        ${settings.vat_number?`VAT Reg No: <strong>${settings.vat_number}</strong>`:`<em style="color:#aaa">Not VAT Registered</em>`}
      </div>
    </div>
    <div class="inv-block">
      <div class="inv-title">WORKSHOP INVOICE</div>
      <div class="inv-no">${invId}</div>
      <div class="inv-meta">
        Date: ${invDate}<br/>
        ${invoice?.due_date?`Due: ${invoice.due_date}<br/>`:""}
        <span class="status" style="background:${status==="paid"?"#d1e7dd":"#fff3cd"};color:${status==="paid"?"#0a3622":"#856404"}">${status==="paid"?"✅ PAID":amountPaid>0?"💛 PART PAID":"⏳ UNPAID"}</span>
      </div>
    </div>
  </div>

  <div style="display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start;margin-bottom:20px">
    <div style="flex:1;display:grid;grid-template-columns:1fr 1fr;gap:16px">
      <div class="card">
        <div class="card-label">👤 Customer</div>
        <div class="card-name">${invoice?.invoice_customer||job.customer_name||"—"}</div>
        <div class="card-info">
          ${(invoice?.inv_phone||job.customer_phone)?`📞 ${invoice?.inv_phone||job.customer_phone}<br/>`:""}
          ${(invoice?.inv_email||job.customer_email)?`✉️ ${invoice?.inv_email||job.customer_email}`:""}
        </div>
      </div>
      <div class="card">
        <div class="card-label">🚗 Vehicle</div>
        <div class="card-name">${job.vehicle_reg||"—"}</div>
        <div class="card-info">
          ${[job.vehicle_make,dispModel,job.vehicle_year].filter(Boolean).join(" ")}<br/>
          ${job.vehicle_color?`Color: ${job.vehicle_color}<br/>`:""}
          ${job.mileage?`Mileage: ${Number(job.mileage).toLocaleString()} km<br/>`:""}
          ${job.vin?`VIN: ${job.vin}`:""}
        </div>
      </div>
    </div>
  </div>
  ${photosBlock}

  <div class="grid2">
    <div class="card">
      <div class="card-label">🔧 Job Info</div>
      <div class="card-info">
        ${job.mechanic?`Mechanic: <strong>${job.mechanic}</strong><br/>`:""}
        ${job.date_in?`Date In: ${job.date_in}<br/>`:""}
        ${job.date_out?`Date Out: ${job.date_out}`:""}
      </div>
    </div>
    <div class="card">
      <div class="card-label">💬 Complaint / Diagnosis</div>
      <div class="card-info">
        ${job.complaint?`<em>${job.complaint}</em><br/>`:""}
        ${job.diagnosis?`<span style="color:#1d4ed8">${job.diagnosis}</span>`:""}
      </div>
    </div>
  </div>

  <table>
    <thead><tr>
      <th>Description</th>
      <th style="text-align:right;width:60px">Qty</th>
      <th style="text-align:right;width:120px">Unit Price</th>
      <th style="text-align:right;width:120px">Total</th>
    </tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>

  <div class="totals">
    <div class="t-row"><span>Subtotal</span><span>${fmt(subtotal)}</span></div>
    ${discount>0?`<div class="t-row" style="color:#b91c1c"><span>Discount</span><span>- ${fmt(discount)}</span></div>`:""}
    ${settings.vat_number&&(settings.tax_rate||0)>0?`<div class="t-row"><span>VAT (${settings.tax_rate}%)</span><span>${fmt(taxAmt)}</span></div>`:""}
    <div class="t-total"><span>TOTAL</span><span>${fmt(total)}</span></div>
    ${amountPaid>0?`<div class="t-row" style="color:#166534;font-weight:700;margin-top:6px"><span>Amount Paid${invoice?.payment_date?` (${invoice.payment_date})`:""}</span><span>- ${fmt(amountPaid)}</span></div>
    <div class="t-row" style="font-weight:800;font-size:16px;color:${total-amountPaid>0.005?"#b91c1c":"#166534"};border-top:2px solid #333;padding-top:6px;margin-top:4px"><span>BALANCE DUE</span><span>${fmt(Math.max(0,total-amountPaid))}</span></div>`:""}
    ${!settings.vat_number?`<div style="font-size:10px;color:#aaa;text-align:right;margin-top:4px">Not VAT Registered — no VAT charged</div>`:""}
  </div>

  ${invoice?.notes?`<div class="notes"><strong>Notes:</strong> ${invoice.notes}</div>`:""}

  </div>
  ${pageFooterHtml(settings,shopName,job.vehicle_reg||"","Thank you for your business!")}
</div>

</body></html>`;

  const w = window.open("","_blank","width=860,height=1100");
  w.document.write(html);
  w.document.close();
  setTimeout(()=>w.print(),400);
}

export function printWorkshopQuote(job, allItems, quote, settings, photos={}, shareMode=false, vehicles=[], parts=[], view=null) {
  // Only print the items actually selected for this quote (quote.selected_item_ids), not every item on the job.
  const picked = quote.selected_item_ids
    ? (()=>{ try{ const ids=new Set(JSON.parse(quote.selected_item_ids)); const f=allItems.filter(i=>ids.has(i.id)); return f.length>0?f:allItems; }catch{ return allItems; } })()
    : allItems;
  const dispModel = resolveVehicleModel(job, vehicles);
  const C = curSym(settings.currency||getSettings().currency);
  const fmt = v => `${C} ${(+v||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}`;
  const items = withFeeNote(picked,fmt);
  const subtotal = items.reduce((s,i)=>s+(+i.total||0),0);
  const discount = Math.min(subtotal, Math.max(0, +quote.discount_amount||0));
  const taxAmt   = settings.vat_number ? (subtotal-discount)*(settings.tax_rate||0)/100 : 0;
  const total    = subtotal-discount+taxAmt;
  const shopName = settings.shop_name||"Auto Workshop";
  const phone = quote.quote_phone||job.customer_phone||"";
  const waMsg = `📝 *Workshop Quotation ${quote.id}*\n👤 ${quote.quote_customer||job.customer_name||""}\n🚗 ${job.vehicle_reg||""}${job.vehicle_make?` — ${job.vehicle_make} ${dispModel||""}`:""}\n💰 Total: ${fmt(total)}\n\nPlease find the attached PDF quotation and confirm to proceed.\n\n${shopName}${settings.phone?`\n📞 ${settings.phone}`:""}`;
  const logoSrc = settings.logo_data || settings.logo_url || "";
  const logoHtml = logoSrc ? `<img src="${logoSrc}" style="max-height:70px;max-width:200px;object-fit:contain;display:block;margin-bottom:8px"/>` : "";
  const photoList = [
    {url:photos.front,label:"Front"},
    {url:photos.frontLeft,label:"Front-Left"},
    {url:photos.frontRight,label:"Front-Right"},
    {url:photos.left,label:"Left"},
    {url:photos.right,label:"Right"},
    {url:photos.rear,label:"Rear"},
    {url:photos.rearLeft,label:"Rear-Left"},
    {url:photos.rearRight,label:"Rear-Right"},
    {url:photos.side,label:"Side"},
  ].filter(p=>p.url);
  const photosBlock = vehiclePhotosHtml(photoList);

  const sortedItems = sortForPrint(items);

  // Resolve a quote line back to its main-inventory part (by SKU) so the row can
  // show the real product photo, same lookup WorkshopJobDetail uses for the badge.
  const photoFor = i => {
    if(i.type!=="part"||!i.part_sku) return "";
    const p = parts.find(p=>p.sku && p.sku.toLowerCase()===i.part_sku.toLowerCase());
    return p ? (toImgUrl(p.image_url)||"") : "";
  };

  const attrEsc = s => String(s).replace(/&/g,"&amp;").replace(/"/g,"&quot;");

  const quoteRow = (i,idx)=>{
    const thumb = photoFor(i);
    const thumbHref = attrEsc(thumb);
    return `
    <tr style="background:${idx%2===0?"#fff":"#f9f9f9"}">
      <td style="padding:9px 12px;border-bottom:1px solid #e5e5e5">
        <div style="display:flex;gap:10px;align-items:flex-start">
          ${thumb?`<a href="${thumbHref}" target="_blank" rel="noopener" style="flex-shrink:0"><img src="${thumbHref}" referrerpolicy="no-referrer" style="width:76px;height:76px;object-fit:contain;background:#fff;border:1px solid #e5e5e5;border-radius:6px;display:block" onerror="this.style.display='none'"/></a>`:""}
          <div style="flex:1;min-width:0">
        <span style="display:inline-block;padding:2px 8px;border-radius:10px;font-size:10px;font-weight:700;background:${i.type==="part"?"#dbeafe":"#dcfce7"};color:${i.type==="part"?"#1d4ed8":"#166534"};margin-right:6px">${i.type==="part"?"PART":"LABOUR"}</span>
        ${i.description}${i.part_sku?`<br/><span style="font-size:11px;color:#888;font-family:monospace;margin-left:2px">${i.part_sku}</span>`:""}
        ${(i.part_type||i.remark)?`<div style="margin-top:5px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">${i.part_type?`<span style="display:inline-block;padding:2px 9px;border-radius:6px;background:#f3f4f6;border:1px solid #d1d5db;font-size:10px;font-weight:700;white-space:nowrap">${i.part_type}</span>`:""} ${i.remark?`<span style="font-size:11px;color:#555;font-style:italic">${i.remark}</span>`:""}</div>`:""}
          </div>
        </div>
      </td>
      <td style="padding:9px 12px;border-bottom:1px solid #e5e5e5;text-align:right">${i.qty}</td>
      <td style="padding:9px 12px;border-bottom:1px solid #e5e5e5;text-align:right">${fmt(i.unit_price)}</td>
      <td style="padding:9px 12px;border-bottom:1px solid #e5e5e5;text-align:right;font-weight:700">${fmt(i.total)}</td>
    </tr>`;};
  const customView = view && (view.parts!=="detail" || view.labour!=="show");
  const rowsHtml = customView ? (()=>{
    const esc = x => String(x).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
    let n = 0;
    return buildQuoteView(sortedItems,view).map(r=>{
      if(r.kind==="head") return `<tr><td colspan="4" style="padding:9px 12px;background:#9d174d;color:#fff;font-weight:700;font-size:13px">${esc(r.label)}</td></tr>`;
      if(r.item) return quoteRow(r.item,n++);
      return `<tr style="background:${n++%2===0?"#fff":"#f9f9f9"}"><td style="padding:9px 12px;border-bottom:1px solid #e5e5e5"><span style="font-weight:700;font-size:14px">${esc(r.label)}</span>${r.note&&r.note.length?`<div style="margin-top:4px;font-size:12px;color:#444;line-height:1.6">${r.note.map((x,k)=>`<div>${k+1}. ${esc(x)}</div>`).join("")}</div>`:""}</td><td style="padding:9px 12px;border-bottom:1px solid #e5e5e5"></td><td style="padding:9px 12px;border-bottom:1px solid #e5e5e5"></td><td style="padding:9px 12px;border-bottom:1px solid #e5e5e5;text-align:right;font-weight:700">${fmt(r.total)}</td></tr>`;
    }).join("");
  })() : groupedRowsHtml(sortedItems,quoteRow,fmt);

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/>
<title>Quotation ${quote.id}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:Arial,sans-serif;font-size:13px;color:#111;padding:36px;max-width:820px;margin:0 auto}
  .header{display:flex;justify-content:space-between;align-items:flex-start;padding-bottom:18px;border-bottom:3px solid #2563eb;margin-bottom:24px}
  .shop-name{font-size:26px;font-weight:900;color:#ff7a2e;letter-spacing:1px}
  .shop-info{font-size:11px;color:#555;margin-top:5px;line-height:1.7}
  .inv-block{text-align:right}
  .inv-title{font-size:20px;font-weight:700;color:#2563eb}
  .inv-no{font-size:15px;font-weight:700;color:#ff7a2e;margin-top:4px}
  .inv-meta{font-size:12px;color:#555;margin-top:4px;line-height:1.8}
  .watermark{display:inline-block;padding:3px 14px;border-radius:20px;font-size:11px;font-weight:700;background:#dbeafe;color:#1d4ed8;border:1px solid #93c5fd}
  .grid2{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:20px}
  .card{background:#f9f9f9;border:1px solid #e5e5e5;border-radius:8px;padding:14px}
  .card-label{font-size:10px;font-weight:700;color:#999;text-transform:uppercase;letter-spacing:.08em;margin-bottom:6px}
  .card-name{font-size:15px;font-weight:700;margin-bottom:3px}
  .card-info{font-size:12px;color:#555;line-height:1.7}
  table{width:100%;border-collapse:collapse;margin-bottom:20px}
  thead tr{background:#2563eb;color:#fff}
  thead th{padding:10px 12px;text-align:left;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.05em}
  thead th:nth-child(n+2){text-align:right}
  .totals{margin-left:auto;width:260px;margin-bottom:24px}
  .t-row{display:flex;justify-content:space-between;padding:6px 0;font-size:13px;border-bottom:1px solid #eee}
  .t-total{display:flex;justify-content:space-between;padding:10px 0;font-size:17px;font-weight:800;color:#2563eb;border-top:2px solid #2563eb;margin-top:4px}
  .notice{background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:12px;font-size:12px;margin-bottom:20px;color:#1e40af}
  .notes{background:#fff8ed;border:1px solid #fcd34d;border-radius:8px;padding:12px;font-size:12px;margin-bottom:20px}
  .footer{margin-top:28px;padding-top:14px;border-top:1px solid #e5e5e5;font-size:11px;color:#999;text-align:center;line-height:1.8}
  .sig-box{margin-top:40px;display:grid;grid-template-columns:1fr 1fr;gap:40px}
  .sig-line{border-top:1px solid #aaa;padding-top:6px;font-size:11px;color:#888;text-align:center}
  @media print{body{padding:0 6px}.ws-share-bar{display:none!important}}
  ${PRINT_PAGE_CSS}
</style></head><body>
${shareMode?`<div class="ws-share-bar" style="position:fixed;top:0;left:0;right:0;background:#1a1a2e;padding:11px 20px;display:flex;align-items:center;gap:10px;z-index:9999;box-shadow:0 2px 12px rgba(0,0,0,.35)">
  <span style="color:#fff;font-weight:700;font-size:13px;flex:1">📄 ${shopName} — Quotation ${quote.id}</span>
  ${phone?`<a href="${waLink(phone,waMsg)}" target="_blank" style="display:inline-flex;align-items:center;gap:7px;padding:8px 18px;background:#25D366;color:#fff;border-radius:7px;font-size:13px;font-weight:700;text-decoration:none">📱 Send via WhatsApp</a>`:""}
  <button onclick="window.print()" style="padding:8px 18px;background:#2563eb;color:#fff;border:none;border-radius:7px;font-size:13px;font-weight:700;cursor:pointer">🖨️ Save as PDF</button>
</div><div style="height:58px"></div>`:`<div class="no-print" style="margin-bottom:16px"><button onclick="window.print()" style="padding:8px 20px;background:#2563eb;color:#fff;border:none;border-radius:6px;font-size:13px;font-weight:700;cursor:pointer">🖨️ Print / Save PDF</button></div>`}
<div class="pg"><div class="pg-body">

  <div class="header">
    <div>
      ${logoHtml}
      <div class="shop-name">${shopName}</div>
      <div class="shop-info">
        ${settings.phone?`📞 ${settings.phone}<br/>`:""}
        ${settings.email?`✉️ ${settings.email}<br/>`:""}
        ${settings.address?`📍 ${settings.address}<br/>`:""}
        ${settings.vat_number?`VAT Reg No: <strong>${settings.vat_number}</strong>`:`<em style="color:#aaa">Not VAT Registered</em>`}
      </div>
    </div>
    <div class="inv-block">
      <div class="inv-title">QUOTATION / ESTIMATE</div>
      <div class="inv-no">${quote.id}</div>
      <div class="inv-meta">
        Date: ${quote.quote_date}<br/>
        ${quote.valid_until?`Valid Until: ${quote.valid_until}<br/>`:""}
        <span class="watermark">⏳ AWAITING CONFIRMATION</span>
      </div>
    </div>
  </div>

  <div style="display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start;margin-bottom:20px">
    <div style="flex:1;display:grid;grid-template-columns:1fr 1fr;gap:16px">
      <div class="card">
        <div class="card-label">👤 Customer</div>
        <div class="card-name">${quote.quote_customer||job.customer_name||"—"}</div>
        <div class="card-info">
          ${(quote.quote_phone||job.customer_phone)?`📞 ${quote.quote_phone||job.customer_phone}<br/>`:""}
          ${(quote.quote_email||job.customer_email)?`✉️ ${quote.quote_email||job.customer_email}`:""}
        </div>
      </div>
      <div class="card">
        <div class="card-label">🚗 Vehicle</div>
        <div class="card-name">${job.vehicle_reg||"—"}</div>
        <div class="card-info">
          ${[job.vehicle_make,dispModel,job.vehicle_year].filter(Boolean).join(" ")}<br/>
          ${job.vehicle_color?`Color: ${job.vehicle_color}<br/>`:""}
          ${job.mileage?`Mileage: ${Number(job.mileage).toLocaleString()} km`:""}
        </div>
      </div>
    </div>
  </div>
  ${photosBlock}

  ${job.complaint||job.diagnosis?`
  <div class="card" style="margin-bottom:20px">
    <div class="card-label">💬 Complaint / Diagnosis</div>
    <div class="card-info">
      ${job.complaint?`<em>${job.complaint}</em><br/>`:""}
      ${job.diagnosis?`<span style="color:#1d4ed8">${job.diagnosis}</span>`:""}
    </div>
  </div>`:""}

  <table>
    <thead><tr>
      <th>Description</th>
      <th style="width:60px">Qty</th>
      <th style="width:120px">Unit Price</th>
      <th style="width:120px">Amount</th>
    </tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>

  <div class="totals">
    <div class="t-row"><span>Subtotal</span><span>${fmt(subtotal)}</span></div>
    ${discount>0?`<div class="t-row" style="color:#b91c1c"><span>Discount</span><span>- ${fmt(discount)}</span></div>`:""}
    ${settings.vat_number&&(settings.tax_rate||0)>0?`<div class="t-row"><span>VAT (${settings.tax_rate}%)</span><span>${fmt(taxAmt)}</span></div>`:""}
    <div class="t-total"><span>QUOTED TOTAL</span><span>${fmt(total)}</span></div>
    ${(+quote.deposit_paid||0)>0?`<div class="t-row" style="color:#166534;font-weight:700;margin-top:6px"><span>Deposit paid${quote.deposit_date?` (${String(quote.deposit_date).slice(0,10)})`:""}</span><span>- ${fmt(quote.deposit_paid)}</span></div>
    <div class="t-row" style="font-weight:800;font-size:16px;color:#b91c1c;border-top:2px solid #333;padding-top:6px;margin-top:4px"><span>BALANCE DUE</span><span>${fmt(Math.max(0,total-(+quote.deposit_paid||0)))}</span></div>`:""}
    ${!settings.vat_number?`<div style="font-size:10px;color:#aaa;text-align:right;margin-top:4px">Not VAT Registered — no VAT charged</div>`:""}
  </div>

  ${quote.deposit_message?`
  <div style="background:#eff6ff;border:2px solid #2563eb;border-radius:8px;padding:14px 16px;margin-bottom:20px">
    <div style="font-size:11px;font-weight:800;color:#1d4ed8;text-transform:uppercase;letter-spacing:.06em;margin-bottom:6px">💰 Deposit Required</div>
    <div style="font-size:13px;font-weight:600;color:#1a1a1a;line-height:1.5;margin-bottom:${(settings.bank_name||settings.bank_account_number)?"10px":"0"}">${quote.deposit_message}</div>
    ${(settings.bank_name||settings.bank_account_number)?`
    <div style="background:#fff;border:1px solid #bfdbfe;border-radius:6px;padding:10px 12px">
      <div style="font-size:10px;font-weight:800;color:#1d4ed8;text-transform:uppercase;letter-spacing:.05em;margin-bottom:6px">🏦 Pay Deposit To</div>
      ${[["Bank",settings.bank_name],["Account Holder",settings.bank_account_holder],["Account Number",settings.bank_account_number],["Branch Code",settings.bank_branch_code],["SWIFT / IBAN",settings.bank_swift]]
        .filter(([,v])=>v)
        .map(([label,value])=>`<div style="display:flex;justify-content:space-between;gap:10px;padding:3px 0;font-size:12px"><span style="color:#64748b">${label}</span><span style="font-weight:700;font-family:monospace">${value}</span></div>`)
        .join("")}
      ${settings.bank_reference_note?`<div style="margin-top:6px;font-size:11px;color:#475569;font-style:italic">ℹ️ ${settings.bank_reference_note}</div>`:""}
    </div>`:""}
  </div>`:""}

  ${quote.notes?`<div class="notes"><strong>Notes:</strong> ${quote.notes}</div>`:""}

  <div class="notice">
    ℹ️ This is a <strong>quotation only</strong> — not a tax invoice. Prices are valid${quote.valid_until?` until <strong>${quote.valid_until}</strong>`:" as indicated"}.
    Work will commence upon written or verbal acceptance.
  </div>

  <div class="sig-box">
    <div class="sig-line">Customer Signature &amp; Date</div>
    <div class="sig-line">Authorised by &amp; Date</div>
  </div>

  ${quote.confirm_token?`
  <div style="margin-bottom:20px;padding:14px 18px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;text-align:center">
    <div style="font-size:11px;font-weight:700;color:#1e40af;text-transform:uppercase;letter-spacing:.06em;margin-bottom:6px">🔗 Online Approval Link</div>
    <div style="font-size:12px;color:#555;margin-bottom:8px">Click the link below to view this quotation and approve or decline:</div>
    <a href="${window.location.origin}${window.location.pathname}?wsq=${quote.confirm_token}" style="display:inline-block;padding:8px 20px;background:#2563eb;color:#fff;border-radius:6px;font-size:13px;font-weight:700;text-decoration:none;word-break:break-all">${window.location.origin}${window.location.pathname}?wsq=${quote.confirm_token}</a>
  </div>`:""}

  </div>
  ${pageFooterHtml(settings,shopName,job.vehicle_reg||"","Thank you for considering us!")}
</div>

</body></html>`;

  const w = window.open("","_blank","width=860,height=1100");
  w.document.write(html);
  w.document.close();
  if (!shareMode) setTimeout(()=>w.print(),400);
}
