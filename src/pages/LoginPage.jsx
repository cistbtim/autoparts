import { useState, useEffect, useRef } from "react";
import { api, SUPABASE_URL } from "../lib/api.js";
import { getSettings } from "../lib/settings.js";
import { CSS } from "../styles.js";
import { ShopLogo, FL, VelGeniusBanner, Overlay } from "../components/shared.jsx";
import { helpUrl } from "../lib/tutorials.js";
import { detectGeoLocation, fetchWeather, waLink, REF_NEWCOMER_BONUS_DAYS } from "../lib/helpers.js";
import { getSubInfo } from "../lib/constants.js";

// Attach spare_shop_name + queue linked_branch_id from localStorage (set during QR registration)
const applyPendingSpareShop = (userObj) => {
  try {
    const raw = localStorage.getItem("ap_pending_spare_shop");
    if (!raw) return userObj;
    let data;
    try { data = JSON.parse(raw); } catch { data = {name: raw, branch_id: null}; }
    const shopName = data.name || raw;
    const branchId = data.branch_id || null;
    localStorage.removeItem("ap_pending_spare_shop");
    if (branchId) {
      try { localStorage.setItem("ap_pending_linked_branch", branchId); } catch {}
    }
    if (userObj.spare_shop_name === shopName) return userObj;
    api.patch("users","id",String(userObj.id),{spare_shop_name:shopName}).catch(()=>{});
    return {...userObj, spare_shop_name: shopName};
  } catch { return userObj; }
};

const checkAccess = (u) => {
  const si = getSubInfo(u);
  if (si.status === "expired") return "Subscription expired — contact admin to renew";
  if (si.status === "blocked") return "Account blocked — contact admin";
  return null;
};

const ErrBox = ({msg}) => (
  <div style={{background:"rgba(220,38,38,.07)",border:"1px solid rgba(220,38,38,.2)",borderRadius:9,padding:"9px 13px",fontSize:13,color:"var(--red)",display:"flex",alignItems:"center",gap:7}}>
    <span style={{flexShrink:0}}>⚠</span> {msg}
  </div>
);

/* Stitch-style field — uppercase label + optional right hint */
const Field = ({label, hint, children}) => (
  <div>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:4}}>
      <label style={{fontSize:10,fontWeight:700,color:"var(--text3)",letterSpacing:".08em",textTransform:"uppercase"}}>{label}</label>
      {hint&&<span style={{fontSize:11,color:"var(--accent)",cursor:"pointer",fontWeight:500}}>{hint}</span>}
    </div>
    {children}
  </div>
);

/* Right-side icon wrapper for inputs */
const InpIcon = ({children, inp}) => (
  <div className="inp-wrap">
    {inp}
    <span className="inp-icon" style={{color:"var(--text3)"}}>{children}</span>
  </div>
);

/* Simple SVG icons — replaces emoji in module tabs */
const IcBox    = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>;
const IcWrench = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>;
const IcCar    = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 17H3a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v9a2 2 0 0 1-2 2h-2"/><circle cx="7.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></svg>;
const IcCart   = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>;
const IcStaff  = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>;
const IcFactory= () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2 20a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8l-7 5V8l-7 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2z"/><path d="M17 18h1"/><path d="M12 18h1"/><path d="M7 18h1"/></svg>;
const IcUser   = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>;
const IcLock   = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>;
const IcGrid   = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>;
const IcBadge  = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="10" r="2.5"/><path d="M8 17c0-1.66 1.79-3 4-3s4 1.34 4 3"/></svg>;
const IcTag    = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20.59 13.41 11 3.83A2 2 0 0 0 9.59 3.24L4 3a1 1 0 0 0-1 1l.24 5.59a2 2 0 0 0 .59 1.41l9.58 9.58a2 2 0 0 0 2.83 0l4.35-4.35a2 2 0 0 0 0-2.82z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>;
const IcKey    = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0L19 4m-3.5 3.5L18 10"/></svg>;

// Wraps whichever module's login form is active. On the normal landing screen
// (a module grid to choose from) it's a popup — click a tile, get a form, ✕
// or click outside to go back to the grid. On a locked single-module entry
// point (wsLoginOnly, a referral link, a catalogue link) there's no grid to
// go back to, so the form just renders inline like before.
function LoginCardShell({authTab, locked, onClose, children}) {
  if (!authTab) return null;
  if (locked) {
    return (
      <div style={{background:"var(--surface)",borderRadius:16,border:"1px solid var(--border2)",boxShadow:"var(--shadow-lg)",padding:"18px 20px",overflow:"hidden"}}>
        {children}
      </div>
    );
  }
  return (
    <Overlay onClose={onClose}>
      <div style={{display:"flex",justifyContent:"flex-end",marginBottom:2}}>
        <button className="btn btn-ghost btn-sm" onClick={onClose}>✕</button>
      </div>
      {children}
    </Overlay>
  );
}

// Language picker: a light corner button (language code chip + name) opening a short list with a tick on the
// chosen one. Matches the Management button on the opposite corner. Closes on outside click or Escape.
function LangMenu({langs, lang, setLang, style}) {
  const [open,setOpen] = useState(false);
  const box = useRef(null);
  useEffect(()=>{
    if(!open) return;
    const away = e => { if(box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = e => { if(e.key==="Escape") setOpen(false); };
    document.addEventListener("mousedown",away); document.addEventListener("keydown",esc);
    return ()=>{ document.removeEventListener("mousedown",away); document.removeEventListener("keydown",esc); };
  },[open]);
  const cur = langs.find(l=>l.lang===lang) || langs[0];
  const ico = {width:12,height:12,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:2.4,strokeLinecap:"round",strokeLinejoin:"round","aria-hidden":true};
  const chip = on => ({fontSize:11,fontWeight:700,letterSpacing:".05em",padding:"3px 6px",borderRadius:6,
    background:"var(--surface2)",color:on?"var(--accent)":"var(--text2)",minWidth:26,textAlign:"center"});
  return (
    <div ref={box} style={{position:"absolute",top:16,left:16,zIndex:20,...style}}>
      <button type="button" aria-haspopup="listbox" aria-expanded={open} aria-label="Language" onClick={()=>setOpen(o=>!o)}
        style={{display:"inline-flex",alignItems:"center",gap:9,padding:"6px 12px 6px 7px",borderRadius:10,
          border:`1px solid ${open?"var(--accent)":"var(--border2)"}`,background:"var(--surface)",color:"var(--text)",
          fontSize:13,fontWeight:600,cursor:"pointer",fontFamily:"inherit"}}>
        <span style={chip(false)}>{(cur?.lang||lang||"").toUpperCase()}</span>
        {cur?.name||lang}
        <svg {...ico} style={{transform:open?"rotate(180deg)":"none",transition:"transform .15s",opacity:.7}}><path d="M6 9l6 6 6-6"/></svg>
      </button>
      {open&&(
        <div role="listbox" aria-label="Language" style={{position:"absolute",top:"calc(100% + 6px)",left:0,minWidth:200,padding:6,
          background:"var(--surface)",border:"1px solid var(--border2)",borderRadius:12,boxShadow:"var(--shadow-lg)"}}>
          {langs.map(l=>{
            const on = l.lang===lang;
            return (
              <button key={l.lang} type="button" role="option" aria-selected={on} onClick={()=>{ setLang(l.lang); setOpen(false); }}
                style={{display:"flex",alignItems:"center",gap:10,width:"100%",padding:"8px 10px",border:"none",borderRadius:8,
                  background:on?"rgba(255,122,46,.10)":"transparent",color:on?"var(--accent)":"var(--text)",
                  fontSize:14,fontWeight:on?700:500,textAlign:"left",cursor:"pointer",fontFamily:"inherit"}}
                onMouseEnter={e=>{ if(!on) e.currentTarget.style.background="var(--surface2)"; }}
                onMouseLeave={e=>{ if(!on) e.currentTarget.style.background="transparent"; }}>
                <span style={chip(on)}>{l.lang.toUpperCase()}</span>
                <span style={{flex:1}}>{l.name||l.lang}</span>
                {on&&<svg {...ico} width="14" height="14"><path d="M20 6L9 17l-5-5"/></svg>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Workshops that sign up without an invite link (?ref=) are credited to the owner's workshop (Autofix Service).
const DEFAULT_REFERRER_ID = "9";
// ...and are linked to Speedgrand Auto Spares (branches.id) as their spare shop by default.
const DEFAULT_SPARE_SHOP = {id:"1bb00a87-a687-4faa-8bfd-d1ffabbcc2d7", name:"Speedgrand Auto Spares"};

export function LoginPage({onLogin,t,lang,setLang,loadedSettings,langs=[],wsLoginOnly=false,initialError=""}) {
  // Referral: ?ref=<workshop id> jumps straight to workshop signup and gets stamped on the new account
  const [wsReferrerId] = useState(()=>new URLSearchParams(window.location.search).get("ref")||"");
  // Catalog link: ?catalog=<supplier name> jumps straight to the Customer sign-in tab and
  // pre-fills the Supplier field below — same field the customer could otherwise type
  // into by hand, so a shared link is just a shortcut, not the only way in.
  const [catalogName] = useState(()=>new URLSearchParams(window.location.search).get("catalog")||"");
  // "" = no module chosen yet — the landing screen just shows the module grid;
  // clicking a module opens its login form in a popup. wsLoginOnly / a referral
  // link / a catalogue link each force straight into one module's form instead
  // (no grid to choose from, so nothing to pop over).
  const [authTab,setAuthTab] = useState(wsLoginOnly?"workshop":(wsReferrerId?"workshop":(catalogName?"customer":"")));
  const lockedSingleModule = wsLoginOnly||!!catalogName;
  // Group sub-text (e.g. "Free 30-day trial") only on hover of one of its
  // tiles — a click-based "selected" check would never actually be visible,
  // since clicking opens a popup over the grid and resets authTab to "" the
  // moment it closes, so the sub-text would show only while hidden.
  const [hoverTab,setHoverTab] = useState("");
  // Which group's tiles are showing — a segmented selector above the grid
  // instead of stacking every group's tiles at once, so a narrow/mobile
  // screen only ever scrolls through one group at a time.
  const [activeGroup,setActiveGroup] = useState(0);
  // branch
  const [branchName,setBranchName] = useState("");
  const [branchUser,setBranchUser] = useState(""); const [branchPass,setBranchPass] = useState("");
  // staff
  const [staffUser,setStaffUser] = useState(""); const [staffPass,setStaffPass] = useState("");
  const [coworkMode,setCoworkMode] = useState(false);
  // supplier
  const [supplierUser,setSupplierUser] = useState(""); const [supplierPass,setSupplierPass] = useState("");
  // licence renewal agent
  const [licAgentUser,setLicAgentUser] = useState(""); const [licAgentPass,setLicAgentPass] = useState("");
  // car sales
  const [carSalesUser,setCarSalesUser] = useState(""); const [carSalesPass,setCarSalesPass] = useState("");
  const [carSalesTab,setCarSalesTab] = useState("login");
  const [carSalesRegName,setCarSalesRegName] = useState(""); const [carSalesRegUser,setCarSalesRegUser] = useState("");
  const [carSalesRegPass,setCarSalesRegPass] = useState(""); const [carSalesRegPass2,setCarSalesRegPass2] = useState("");
  const [carSalesRegEmail,setCarSalesRegEmail] = useState(""); const [carSalesRegPhone,setCarSalesRegPhone] = useState("");
  // workshop
  const [wsCompany,setWsCompany] = useState("");
  const [wsUser,setWsUser] = useState(""); const [wsPass,setWsPass] = useState("");
  const [wsTab,setWsTab] = useState(wsReferrerId?"signup":"login");
  const [wsRegName,setWsRegName] = useState(""); const [wsRegUser,setWsRegUser] = useState("");
  const [wsRegPass,setWsRegPass] = useState(""); const [wsRegPass2,setWsRegPass2] = useState("");
  const [wsRegEmail,setWsRegEmail] = useState(""); const [wsRegPhone,setWsRegPhone] = useState("");
  const [wsRegCity,setWsRegCity] = useState(""); const [wsRegCountry,setWsRegCountry] = useState("");
  // scrapyard
  const [scrapCompany,setScrapCompany] = useState("");
  const [scrapUser,setScrapUser] = useState(""); const [scrapPass,setScrapPass] = useState("");
  const [scrapTab,setScrapTab] = useState("login");
  const [scrapRegName,setScrapRegName] = useState(""); const [scrapRegUser,setScrapRegUser] = useState("");
  const [scrapRegPass,setScrapRegPass] = useState(""); const [scrapRegPass2,setScrapRegPass2] = useState("");
  const [scrapRegEmail,setScrapRegEmail] = useState(""); const [scrapRegPhone,setScrapRegPhone] = useState("");
  const [scrapRegCity,setScrapRegCity] = useState(""); const [scrapRegCountry,setScrapRegCountry] = useState("");
  // rental
  const [rentCompany,setRentCompany] = useState("");
  const [rentUser,setRentUser] = useState(""); const [rentPass,setRentPass] = useState("");
  const [rentTab,setRentTab] = useState("login");
  const [rentRegName,setRentRegName] = useState(""); const [rentRegUser,setRentRegUser] = useState("");
  const [rentRegPass,setRentRegPass] = useState(""); const [rentRegPass2,setRentRegPass2] = useState("");
  const [rentRegEmail,setRentRegEmail] = useState(""); const [rentRegPhone,setRentRegPhone] = useState("");
  const [rentRegCity,setRentRegCity] = useState(""); const [rentRegCountry,setRentRegCountry] = useState("");
  // customer
  const [custTab,setCustTab] = useState("login");
  const [cName,setCName] = useState(""); const [cPhone,setCPhone] = useState("");
  const [cEmail,setCEmail] = useState(""); const [cPass,setCPass] = useState(""); const [cPass2,setCPass2] = useState("");
  // Supplier field — same idea as Spare Shop's Branch Name: scopes both login and
  // registration to one supplier's catalogue only. Empty = the main multi-supplier
  // shop, same as today. Pre-filled from a ?catalog= link but freely editable.
  const [custSupplierName,setCustSupplierName] = useState(catalogName||"");

  const [err,setErr] = useState(initialError); const [loading,setLoading] = useState(false);
  const [detectingLoc,setDetectingLoc] = useState(false);
  const [dbStatus, setDbStatus] = useState("checking");
  const [expiredInfo,setExpiredInfo] = useState(null);

  useEffect(()=>{
    api.get("settings","id=eq.1&select=id")
      .then(r=>setDbStatus(Array.isArray(r)&&r.length>0?"connected":"disconnected"))
      .catch(()=>setDbStatus("disconnected"));
  },[]);

  const logLogin = async (u) => {
    try {
      const g = await detectGeoLocation();
      const wx = g.lat ? await fetchWeather(g.lat, g.lon).catch(()=>({label:""})) : {label:""};
      const ua=navigator.userAgent;
      const mob=/Mobile|Android|iPhone|iPad/i.test(ua);
      const os=/Windows/.test(ua)?"Windows":/Android/.test(ua)?"Android":/iPhone/.test(ua)?"iPhone":/iPad/.test(ua)?"iPad":/Mac/.test(ua)?"macOS":/Linux/.test(ua)?"Linux":"Unknown";
      const br=/Edg\//.test(ua)?"Edge":/Chrome\//.test(ua)?"Chrome":/Firefox\//.test(ua)?"Firefox":/Safari\//.test(ua)?"Safari":/OPR\/|Opera\//.test(ua)?"Opera":"Browser";
      const bv=(ua.match(/(?:Chrome|Firefox|Edg|OPR)\/(\d+)/)||[])[1]||"";
      const device=`${br}${bv?" "+bv:""} · ${os}${mob?" (mobile)":""}`;
      const device_type=/Android/i.test(ua)?"Android":/iPhone|iPad|iPod/i.test(ua)?"Apple iOS":mob?"Other Mobile":"Desktop";
      await api.upsert("login_logs",{username:u.username||u.phone,user_role:u.role||"customer",ip_address:g.ip||"?",country:g.countryFull||"?",province:g.province||"",city:g.city||"",lat:g.lat||null,lon:g.lon||null,weather:wx.label||null,device,device_type,status:"success"});
    } catch (e) { console.error("login_logs insert failed:", e); }
  };

  const doBranchLogin = async () => {
    if(!branchName||!branchUser||!branchPass){setErr("Branch name, username and password are required");return;}
    setLoading(true);setErr("");setExpiredInfo(null);
    const brRes = await api.fresh("branches",`name=ilike.*${encodeURIComponent(branchName.trim())}*&status=eq.active&select=id,name,status`);
    if(!Array.isArray(brRes)||brRes.length===0){setErr("Branch not found or inactive");setLoading(false);return;}
    const branch = brRes[0];
    const userRes = await api.fresh("users",`branch_id=eq.${branch.id}&username=eq.${encodeURIComponent(branchUser.trim())}&password=eq.${encodeURIComponent(branchPass)}&select=*`);
    if(Array.isArray(userRes)&&userRes.length>0){
      const u={...userRes[0],_branchName:branch.name};
      const accErr=checkAccess(u);
      if(accErr){setErr(accErr);setExpiredInfo({name:u.name,username:u.username,company:u._branchName});setLoading(false);return;}
      logLogin(userRes[0]);
      onLogin(u);
    } else {
      setErr("Invalid username or password");
    }
    setLoading(false);
  };

  const doStaffLogin = async () => {
    if(!staffUser||!staffPass){setErr(t.wrongPass);return;}
    setLoading(true);setErr("");setExpiredInfo(null);
    const res = await api.fresh("users",`username=eq.${encodeURIComponent(staffUser)}&password=eq.${encodeURIComponent(staffPass)}&select=*`);
    if(Array.isArray(res)&&res.length>0){
      const accErr=checkAccess(res[0]);
      if(accErr){setErr(accErr);setExpiredInfo({name:res[0].name,username:res[0].username});setLoading(false);return;}
      logLogin(res[0]);onLogin(res[0],{coworkMode});
    } else setErr(t.wrongPass);
    setLoading(false);
  };

  const doSupplierLogin = async () => {
    if(!supplierUser||!supplierPass){setErr(t.wrongPass);return;}
    setLoading(true);setErr("");setExpiredInfo(null);
    const res = await api.fresh("users",`username=eq.${encodeURIComponent(supplierUser)}&password=eq.${encodeURIComponent(supplierPass)}&role=eq.supplier&select=*`);
    if(Array.isArray(res)&&res.length>0){
      let u=res[0];
      if(u.supplier_id){
        const sup=await api.fresh("suppliers",`id=eq.${u.supplier_id}&select=id,name,code`);
        if(Array.isArray(sup)&&sup.length>0) u={...u,supplier_name:sup[0].name,supplier_code:sup[0].code||sup[0].name};
      }
      const accErr=checkAccess(u);
      if(accErr){setErr(accErr);setExpiredInfo({name:u.name,username:u.username});setLoading(false);return;}
      logLogin(u);onLogin(u);
    } else setErr(t.wrongPass);
    setLoading(false);
  };

  const doLicAgentLogin = async () => {
    if(!licAgentUser||!licAgentPass){setErr(t.wrongPass);return;}
    setLoading(true);setErr("");setExpiredInfo(null);
    const res = await api.fresh("users",`username=eq.${encodeURIComponent(licAgentUser)}&password=eq.${encodeURIComponent(licAgentPass)}&role=eq.licence_agent&select=*`);
    if(Array.isArray(res)&&res.length>0){
      const accErr=checkAccess(res[0]);
      if(accErr){setErr(accErr);setExpiredInfo({name:res[0].name,username:res[0].username});setLoading(false);return;}
      logLogin(res[0]);onLogin(res[0]);
    } else setErr(t.wrongPass);
    setLoading(false);
  };

  const doCarSalesLogin = async () => {
    if(!carSalesUser||!carSalesPass){setErr(t.wrongPass);return;}
    setLoading(true);setErr("");setExpiredInfo(null);
    const res = await api.fresh("users",`username=eq.${encodeURIComponent(carSalesUser)}&password=eq.${encodeURIComponent(carSalesPass)}&role=in.(car_sales,carsales_admin)&select=*`);
    if(Array.isArray(res)&&res.length>0){
      logLogin(res[0]);onLogin(res[0]);
    } else setErr(t.wrongPass);
    setLoading(false);
  };

  const doCarSalesSignup = async () => {
    if(!carSalesRegName||!carSalesRegUser||!carSalesRegPass){setErr("Business name, username and password are required");return;}
    if(carSalesRegPass!==carSalesRegPass2){setErr("Passwords don't match");return;}
    if(carSalesRegPass.length<4){setErr("Password must be at least 4 characters");return;}
    setLoading(true);setErr("");
    const ex=await api.fresh("users",`username=eq.${encodeURIComponent(carSalesRegUser)}&select=id`).catch(()=>[]);
    if(Array.isArray(ex)&&ex.length>0){setErr("Username already taken — choose another");setLoading(false);return;}
    const newUser=await api.insert("users",{username:carSalesRegUser,password:carSalesRegPass,name:carSalesRegName,role:"carsales_admin",phone:carSalesRegPhone||"",email:carSalesRegEmail||""}).catch(e=>{setErr("Signup failed: "+e.message);return null;});
    if(!newUser||newUser.code){setErr("Signup failed: "+(newUser?.message||"unknown error"));setLoading(false);return;}
    const loginUser=Array.isArray(newUser)?newUser[0]:newUser;
    if(!loginUser||loginUser.code){setErr("Signup failed");setLoading(false);return;}
    logLogin({...loginUser});onLogin({...loginUser});
    setLoading(false);
  };

  const doWorkshopLogin = async () => {
    if(!wsUser||!wsPass){setErr("Fill username & password");return;}
    setLoading(true);setErr("");setExpiredInfo(null);
    const company = wsCompany.trim();
    // Check main workshop account
    let q = `username=eq.${encodeURIComponent(wsUser)}&password=eq.${encodeURIComponent(wsPass)}&role=eq.workshop&select=*`;
    if(company) q += `&name=ilike.*${encodeURIComponent(company)}*`;
    const res = await api.fresh("users", q);
    if(Array.isArray(res)&&res.length>0){
      const accErr=checkAccess(res[0]);
      if(accErr){setErr(accErr);setExpiredInfo({name:res[0].name,username:res[0].username,company:res[0].name});setLoading(false);return;}
      const userObj = applyPendingSpareShop(res[0]);
      logLogin(userObj);onLogin(userObj,{coworkMode});setLoading(false);return;
    }
    // Check workshop sub-users
    let suQ = `username=eq.${encodeURIComponent(wsUser)}&password=eq.${encodeURIComponent(wsPass)}&is_active=eq.true&select=*`;
    if(company) {
      const compRes = await api.fresh("users",`role=eq.workshop&name=ilike.*${encodeURIComponent(company)}*&select=id`);
      if(Array.isArray(compRes)&&compRes.length>0) suQ += `&workshop_id=eq.${compRes[0].id}`;
    }
    const suRes = await api.fresh("workshop_users", suQ);
    if(Array.isArray(suRes)&&suRes.length>0){
      const wu=suRes[0];
      const mainRes=await api.fresh("users",`id=eq.${wu.workshop_id}&select=*`);
      if(Array.isArray(mainRes)&&mainRes.length>0){
        const userObj={...mainRes[0],wsRole:wu.ws_role,wsUsername:wu.username,name:wu.name||mainRes[0].name};
        const accErr=checkAccess(userObj);
        if(accErr){setErr(accErr);setExpiredInfo({name:wu.name||mainRes[0].name,username:wu.username,company:mainRes[0].name});setLoading(false);return;}
        logLogin({...userObj,username:wu.username});
        onLogin(userObj,{coworkMode});
        setLoading(false);return;
      }
    }
    setErr("Invalid workshop credentials");
    setLoading(false);
  };

  const doScrapyardLogin = async () => {
    if(!scrapUser||!scrapPass){setErr(t.wrongPass);return;}
    setLoading(true);setErr("");setExpiredInfo(null);
    const company = scrapCompany.trim();
    let q = `username=eq.${encodeURIComponent(scrapUser)}&password=eq.${encodeURIComponent(scrapPass)}&role=in.(scrapyard,scrapyard_admin)&select=*`;
    if(company) q += `&name=ilike.*${encodeURIComponent(company)}*`;
    const res = await api.fresh("users", q);
    if(Array.isArray(res)&&res.length>0){
      const accErr=checkAccess(res[0]);
      if(accErr){setErr(accErr);setExpiredInfo({name:res[0].name,username:res[0].username,company:res[0].name});setLoading(false);return;}
      logLogin(res[0]);onLogin(res[0]);
    } else setErr(t.wrongPass);
    setLoading(false);
  };

  const doWsSignup = async () => {
    if(!wsRegName||!wsRegUser||!wsRegPass||!wsRegCity||!wsRegCountry){setErr("Workshop name, username, password, city and country are required");return;}
    if(!wsRegPhone||!wsRegPhone.trim()){setErr("Phone number is required");return;}
    if(wsRegPass!==wsRegPass2){setErr("Passwords don't match");return;}
    if(wsRegPass.length<4){setErr("Password must be at least 4 characters");return;}
    setLoading(true);setErr("");
    const ex=await api.fresh("users",`username=eq.${encodeURIComponent(wsRegUser)}&select=id`).catch(()=>[]);
    if(Array.isArray(ex)&&ex.length>0){setErr("Username already taken — choose another");setLoading(false);return;}
    const today=new Date().toISOString().slice(0,10);
    // Invited by another workshop (real ?ref= link) → bonus trial days for the newcomer
    const trialEnd=new Date(Date.now()+(30+(wsReferrerId?REF_NEWCOMER_BONUS_DAYS:0))*24*60*60*1000).toISOString().slice(0,10);
    // users.id is a DB-generated bigint — don't send our own id. api.insert resolves with the
    // Postgres error JSON on failure instead of throwing, so check the result, not just .catch.
    const newUser=await api.insert("users",{username:wsRegUser,password:wsRegPass,name:wsRegName,role:"workshop",phone:wsRegPhone||"",email:wsRegEmail||"",spare_shop_name:DEFAULT_SPARE_SHOP.name}).catch(e=>({message:e.message}));
    const loginUser=Array.isArray(newUser)?newUser[0]:newUser;
    if(!loginUser||loginUser.code||loginUser.message||!loginUser.id){setErr("Signup failed: "+(loginUser?.message||"unknown error"));setLoading(false);return;}
    const profRes=await api.upsert("workshop_profiles",{id:String(loginUser.id),name:wsRegName,phone:wsRegPhone||"",email:wsRegEmail||"",city:wsRegCity,country:wsRegCountry,trial_start:today,subscription_status:"trial",subscription_expires_at:trialEnd,referral_source:"referral",referred_by_user_id:wsReferrerId||DEFAULT_REFERRER_ID,linked_branch_id:DEFAULT_SPARE_SHOP.id}).catch(e=>({message:e.message}));
    if(profRes?.code||profRes?.message){setErr("Account created but profile save failed — "+(profRes.message||profRes.code)+". Please log in.");setLoading(false);return;}
    logLogin({...loginUser});onLogin({...loginUser});
    setLoading(false);
  };

  const doScrapyardSignup = async () => {
    if(!scrapRegName||!scrapRegUser||!scrapRegPass||!scrapRegCity||!scrapRegCountry){setErr("Scrapyard name, username, password, city and country are required");return;}
    if(scrapRegPass!==scrapRegPass2){setErr("Passwords don't match");return;}
    if(scrapRegPass.length<4){setErr("Password must be at least 4 characters");return;}
    setLoading(true);setErr("");
    const ex=await api.fresh("users",`username=eq.${encodeURIComponent(scrapRegUser)}&select=id`).catch(()=>[]);
    if(Array.isArray(ex)&&ex.length>0){setErr("Username already taken — choose another");setLoading(false);return;}
    const today=new Date().toISOString().slice(0,10);
    const trialEnd=new Date(Date.now()+30*24*60*60*1000).toISOString().slice(0,10);
    const newUser=await api.insert("users",{username:scrapRegUser,password:scrapRegPass,name:scrapRegName,role:"scrapyard_admin",phone:scrapRegPhone||"",email:scrapRegEmail||""}).catch(e=>{setErr("Signup failed: "+e.message);return null;});
    if(!newUser||newUser.code){setErr("Signup failed: "+(newUser?.message||"unknown error"));setLoading(false);return;}
    const loginUser=Array.isArray(newUser)?newUser[0]:newUser;
    if(!loginUser||loginUser.code){setErr("Signup failed");setLoading(false);return;}
    const profRes=await api.upsert("scrapyard_profiles",{id:loginUser.id,name:scrapRegName,phone:scrapRegPhone||"",email:scrapRegEmail||"",city:scrapRegCity,country:scrapRegCountry,trial_start:today,subscription_status:"trial",subscription_expires_at:trialEnd}).catch(()=>null);
    if(profRes?.code) setErr("Account created but profile save failed — "+(profRes.message||"check DB"));
    if(!profRes?.code){logLogin({...loginUser});onLogin({...loginUser});}
    else setErr("Account created — please log in");
    setLoading(false);
  };

  const doRentalLogin = async () => {
    if(!rentUser||!rentPass){setErr(t.wrongPass);return;}
    setLoading(true);setErr("");setExpiredInfo(null);
    const company = rentCompany.trim();
    let q = `username=eq.${encodeURIComponent(rentUser)}&password=eq.${encodeURIComponent(rentPass)}&role=in.(rental,rental_admin)&select=*`;
    if(company) q += `&name=ilike.*${encodeURIComponent(company)}*`;
    const res = await api.fresh("users", q);
    if(Array.isArray(res)&&res.length>0){
      const accErr=checkAccess(res[0]);
      if(accErr){setErr(accErr);setExpiredInfo({name:res[0].name,username:res[0].username,company:res[0].name});setLoading(false);return;}
      logLogin(res[0]);onLogin(res[0]);
    } else setErr(t.wrongPass);
    setLoading(false);
  };

  const doRentalSignup = async () => {
    if(!rentRegName||!rentRegUser||!rentRegPass||!rentRegCity||!rentRegCountry){setErr("Rental business name, username, password, city and country are required");return;}
    if(rentRegPass!==rentRegPass2){setErr("Passwords don't match");return;}
    if(rentRegPass.length<4){setErr("Password must be at least 4 characters");return;}
    setLoading(true);setErr("");
    const ex=await api.fresh("users",`username=eq.${encodeURIComponent(rentRegUser)}&select=id`).catch(()=>[]);
    if(Array.isArray(ex)&&ex.length>0){setErr("Username already taken — choose another");setLoading(false);return;}
    const today=new Date().toISOString().slice(0,10);
    const trialEnd=new Date(Date.now()+30*24*60*60*1000).toISOString().slice(0,10);
    // users.id is a DB-generated identity column (like scrapyard_admin signup,
    // unlike workshop's pre-generated WS-id) — don't send an id, round-trip the
    // generated one back for the rental_profiles FK instead.
    const newUser=await api.insert("users",{username:rentRegUser,password:rentRegPass,name:rentRegName,role:"rental_admin",phone:rentRegPhone||"",email:rentRegEmail||""}).catch(e=>{setErr("Signup failed: "+e.message);return null;});
    if(!newUser||newUser.code){setErr("Signup failed: "+(newUser?.message||"unknown error"));setLoading(false);return;}
    const loginUser=Array.isArray(newUser)?newUser[0]:newUser;
    if(!loginUser||loginUser.code||!loginUser.id){setErr("Signup failed");setLoading(false);return;}
    const profRes=await api.upsert("rental_profiles",{id:loginUser.id,name:rentRegName,phone:rentRegPhone||"",email:rentRegEmail||"",city:rentRegCity,country:rentRegCountry,trial_start:today,subscription_status:"trial",subscription_expires_at:trialEnd}).catch(()=>null);
    if(profRes?.code) setErr("Account created but profile save failed — "+(profRes.message||"check DB"));
    if(!profRes?.code){logLogin({...loginUser});onLogin({...loginUser});}
    else setErr("Account created — please log in");
    setLoading(false);
  };

  // Resolves the typed Supplier field to a suppliers.id — same ilike-exact-name
  // lookup the old catalog-link effect used, just run on submit instead of on
  // mount so it works whether the name came from a link or was typed by hand.
  // Only resolves suppliers admin has explicitly marked is_catalogue_supplier —
  // a name that matches but isn't enabled is treated the same as not found, so
  // typing any supplier's name can't be used to register/log in under them
  // without admin having turned catalogue access on for that supplier first.
  const resolveCustSupplier = async () => {
    const n=custSupplierName.trim();
    if(!n) return {id:null,notFound:false};
    const r=await api.fresh("suppliers",`name=ilike.${encodeURIComponent(n)}&select=id,name,is_catalogue_supplier`);
    const match=Array.isArray(r)&&r.length>0?r[0]:null;
    return match&&match.is_catalogue_supplier ? {id:match.id,notFound:false} : {id:null,notFound:true};
  };

  const doCustLogin = async () => {
    if(!cPhone||!cPass){setErr("Fill phone & password");return;}
    setLoading(true);setErr("");
    let supId=null;
    if(custSupplierName.trim()){
      const {id,notFound}=await resolveCustSupplier();
      if(notFound){setErr(`"${custSupplierName}" doesn't have a customer catalogue`);setLoading(false);return;}
      supId=id;
    }
    const res = await api.fresh("customers",`phone=eq.${encodeURIComponent(cPhone)}&password=eq.${encodeURIComponent(cPass)}${supId?`&supplier_scope_id=eq.${supId}`:""}&select=*`);
    if(Array.isArray(res)&&res.length>0){const c=res[0];logLogin({...c,username:c.phone,role:"customer"});onLogin({...c,username:c.phone,role:"customer",_isCustomer:true});}
    else setErr(supId?`Phone/password incorrect, or this account isn't part of ${custSupplierName.trim()}'s catalogue`:"Phone or password incorrect");
    setLoading(false);
  };

  const doCustRegister = async () => {
    if(!cName||!cPhone||!cPass){setErr("Name, phone & password required");return;}
    if(cPass!==cPass2){setErr("Passwords don't match");return;}
    const digitsOnly=cPhone.replace(/[^0-9]/g,"");
    if(digitsOnly.length<9){setErr("Phone number too short (min 9 digits)");return;}
    setLoading(true);setErr("");
    let supId=null;
    if(custSupplierName.trim()){
      const {id,notFound}=await resolveCustSupplier();
      if(notFound){setErr(`"${custSupplierName}" doesn't have a customer catalogue`);setLoading(false);return;}
      supId=id;
    }
    const ex = await api.fresh("customers",`phone=eq.${encodeURIComponent(cPhone)}&select=id`);
    if(Array.isArray(ex)&&ex.length>0){setErr("Phone already registered — login instead");setLoading(false);return;}
    const res = await api.upsert("customers",{name:cName,phone:cPhone,email:cEmail,password:cPass,address:"",orders:0,total_spent:0,...(supId?{supplier_scope_id:supId}:{})});
    const c=Array.isArray(res)?res[0]:null;
    if(c){logLogin({username:cPhone,role:"customer"});onLogin({...c,username:c.phone,role:"customer",_isCustomer:true});}
    else setErr("Registration failed");
    setLoading(false);
  };

  const switchTab = (tab) => { setAuthTab(tab); setErr(""); setExpiredInfo(null); };

  const waRenewLink = (() => {
    if (!expiredInfo) return null;
    const s = loadedSettings || getSettings();
    const phone = s.whatsapp || s.phone || "";
    if (!phone) return null;
    const lines = ["Hi, my account has expired and I need to renew my subscription.", ""];
    if (expiredInfo.name) lines.push(`Name: ${expiredInfo.name}`);
    if (expiredInfo.company && expiredInfo.company !== expiredInfo.name) lines.push(`Company: ${expiredInfo.company}`);
    lines.push(`Username: ${expiredInfo.username}`);
    return (
      <a href={waLink(phone, lines.join("\n"))} target="_blank" rel="noreferrer"
         style={{display:"flex",alignItems:"center",justifyContent:"center",gap:8,padding:"11px 16px",borderRadius:10,background:"#25D366",color:"#fff",fontSize:14,fontWeight:600,textDecoration:"none",marginTop:2}}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z"/></svg>
        {t.loginMsgAdminWa||"Message Admin on WhatsApp"}
      </a>
    );
  })();

  // Grouped by what the tile actually is, not alphabetically. Everything
  // that isn't a self-signup business (staff, branch, supplier, licence
  // agent, catalogue) shares one row now — they were three separate
  // single-purpose sections before, which read as more structure than the
  // five tiles actually needed.
  // Two groups on the page; management (the "staff" login) is not a tab any more —
  // it is a separate link in the top-right corner (see below).
  const TAB_GROUPS = [
    {
      label: t.loginGroupStoreWorkshop||"Store & Workshop",
      sub: t.loginGroupBusinessSub||"Free 30-day trial, no credit card",
      tabs: [
        {id:"workshop", Icon:IcWrench, label:t.loginWorkshop||"Workshop", desc:t.loginWorkshopDesc||"Repairs & Maintenance", trial:true},
        {id:"scrapyard",Icon:IcCar,    label:t.loginScrapyard||"Scrapyard", desc:t.loginScrapyardDesc||"Parts & Recycling", trial:true},
        {id:"branch",   Icon:IcBox,    label:t.loginSpareShop||"Store", desc:t.loginSpareShopDesc||"Parts & Accessories"},
        {id:"customer", Icon:IcCart,   label:t.loginShop||"Catalogue", desc:t.loginShopDesc||"Explore Inventory"},
      ],
    },
    {
      label: t.loginGroupService||"Service",
      sub: t.loginGroupBusinessSub||"Free 30-day trial, no credit card",
      tabs: [
        {id:"supplier", Icon:IcFactory,label:t.loginSupplier||"Supplier", desc:t.loginSupplierDesc||"Your Parts Catalogue"},
        {id:"carsales", Icon:IcTag,    label:t.loginCarSales||"Car Sales", desc:t.loginCarSalesDesc||"Trade-ins & Used Cars", trial:true},
        {id:"rental",   Icon:IcKey,    label:t.loginRental||"Rental", desc:t.loginRentalDesc||"Vehicles & Bookings", trial:true},
        {id:"licagent", Icon:IcBadge,  label:t.loginLicAgent||"Licence Agent", desc:t.loginLicAgentDesc||"Licence Renewals", trial:true},
      ],
    },
  ];

  const inpStyle = {
    width:"100%",padding:"11px 38px 11px 14px",borderRadius:9,border:"1.5px solid var(--border2)",
    background:"var(--surface)",color:"var(--text)",fontSize:14,boxSizing:"border-box",
    outline:"none",fontFamily:"inherit",transition:"border-color .15s",
  };
  const companyInpStyle = {...inpStyle, borderColor:"rgba(37,99,235,.25)", background:"rgba(37,99,235,.03)"};

  return (
    <div className="lg-calm" style={{background:"var(--bg)",minHeight:"100vh",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",padding:"24px 16px",position:"relative"}}>
      <style>{CSS}</style>
      {/* Calmer, flatter hero for the login page only: solid graphite (the sidebar colour) instead of a
          gradient with diagonal stripes, and no animated light line. */}
      <style>{`.lg-calm .velg-banner{background:var(--surface);border:1px solid var(--border2)}
.lg-calm .velg-banner::before,.lg-calm .velg-mark-wrap::before,.lg-calm .velg-scanline{display:none}
.lg-calm .velg-mark path:first-child{fill:transparent;stroke:var(--text)}
.lg-calm .velg-mark circle{fill:var(--surface)}
.lg-calm .velg-wordmark{color:var(--text)}
.lg-calm .velg-tagline{color:var(--text2)}
.lg-calm .velg-dbstatus--disconnected{color:#dc2626}
.lg-seg{display:inline-flex;padding:4px;border-radius:999px;background:var(--surface2);border:1px solid var(--border2)}
.lg-seg-btn{border:0;background:transparent;padding:9px clamp(14px,4vw,26px);border-radius:999px;font:inherit;font-size:clamp(13px,3.6vw,15px);font-weight:700;color:var(--text2);cursor:pointer;white-space:nowrap;transition:background .18s,color .18s}
.lg-seg-btn:not(.on):hover{color:var(--text)}
.lg-seg-btn.on{background:var(--accent);color:#fff}
.lg-seg-btn:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.lg-tile{position:relative;display:flex;flex-direction:column;align-items:center;gap:14px;min-width:0;padding:24px 12px 20px;border-radius:14px;border:1px solid var(--border2);background:var(--surface);cursor:pointer;font-family:inherit;text-align:center;transition:background .18s,border-color .18s,transform .18s}
.lg-ti{display:flex;color:var(--accent);transform:scale(1.5);margin:6px 0 2px}
.lg-tl{font-size:15px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--text)}
.lg-td{font-size:12.5px;font-weight:500;line-height:1.3;color:var(--text3);margin-top:-10px}
.lg-tile:hover,.lg-tile.on{background:#2b2e3b;border-color:#2b2e3b}
.lg-tile:hover{transform:translateY(-2px)}
.lg-tile:hover .lg-tl,.lg-tile.on .lg-tl{color:#fff}
.lg-tile:hover .lg-td,.lg-tile.on .lg-td{color:#b8b5af}
.lg-tile.on{border-color:var(--accent)}
.lg-tile:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.lg-foot{display:flex;justify-content:center;flex-wrap:wrap;gap:6px 24px;margin-top:26px;font-size:15px;font-weight:600;color:var(--text3)}
.lg-foot a{color:var(--text2);text-decoration:none;border-bottom:1px solid var(--border2);padding-bottom:1px}
.lg-foot a.lg-foot-main{color:var(--accent);border-bottom-color:rgba(255,122,46,.5)}
.lg-foot a:hover{color:var(--accent);border-bottom-color:var(--accent)}
.lg-foot a:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
@media (prefers-reduced-motion:reduce){.lg-tile,.lg-seg-btn{transition:none}.lg-tile:hover{transform:none}}`}</style>
      {langs.length>1&&<LangMenu langs={langs} lang={lang} setLang={setLang}/>}
      {/* Management login — its own corner link instead of a tab, so staff find it
          without it competing with the customer-facing tiles. */}
      {!wsLoginOnly&&!catalogName&&(
        <button onClick={()=>switchTab("staff")} title={t.loginStaffSub||"Admin, manager and fulfilment access"}
          style={{position:"absolute",top:16,right:16,display:"inline-flex",alignItems:"center",gap:7,padding:"8px 14px",borderRadius:20,
            border:`1px solid ${authTab==="staff"?"var(--accent)":"var(--border2)"}`,background:"var(--surface)",color:authTab==="staff"?"var(--accent)":"var(--text2)",
            fontSize:13,fontWeight:700,cursor:"pointer",boxShadow:"var(--shadow)",fontFamily:"inherit"}}>
          <span style={{display:"flex"}}><IcStaff/></span>{t.loginMgmt||"Management"}
        </button>
      )}
      <div style={{width:"100%",maxWidth:640}}>

        {/* Logo card */}
        <div style={{borderRadius:14,marginBottom:14}}>
          <VelGeniusBanner t={t} dbStatus={dbStatus==="disconnected"?"disconnected":null}/>
        </div>

        {/* Module tabs — hidden in workshop-only mode, and on a supplier catalogue
            link (?catalog=) so a shared link only ever shows that one login form. */}
        {/* auto-fit packs more columns in per row as width allows (wider on a
            laptop, 2-across on a phone) instead of a fixed column count that
            forces 4 rows and pushes the bottom tiles off screen on shorter
            displays — the "automatic" sizing is the grid itself, not JS. */}
        {!wsLoginOnly&&!catalogName&&(()=>{
          const gi = Math.min(activeGroup, TAB_GROUPS.length-1);
          const group = TAB_GROUPS[gi];
          return (
        <div style={{marginBottom:16}}>
          {/* Segmented selector — picks which group's tiles show below, so a
              narrow/mobile screen scrolls through one group at a time instead
              of every group stacked at once. */}
          <div style={{display:"flex",justifyContent:"center",marginBottom:14}}>
            <div className="lg-seg" role="tablist">
              {TAB_GROUPS.map((g,i)=>(
                <button key={g.label} type="button" role="tab" aria-selected={i===gi} className={"lg-seg-btn"+(i===gi?" on":"")} onClick={()=>setActiveGroup(i)}>{g.label}</button>
              ))}
            </div>
          </div>
          <div key={group.label}>
            <div style={{display:"flex",alignItems:"baseline",gap:8,marginBottom:8,paddingLeft:2,minHeight:14}}>
              {group.sub&&group.tabs.some(tb=>tb.id===hoverTab&&tb.trial)&&<span style={{fontSize:11,color:"var(--text3)",opacity:.7}}>· {group.sub}</span>}
            </div>
            {/* A 1-2 tile group in the same stretching grid as the 3-4 tile
                groups would blow up into one full-width button — flex+fixed
                width instead, so a lone tile (Admin, Branch Login) stays the
                same compact size as everything else instead of stretching. */}
            <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:12}}>
              {group.tabs.map(({id,Icon,label,desc})=>(
                <button key={id} type="button" className={"lg-tile"+(authTab===id?" on":"")} onClick={()=>switchTab(id)}
                  onMouseEnter={()=>setHoverTab(id)} onMouseLeave={()=>setHoverTab(t=>t===id?"":t)}>
                  <span className="lg-ti"><Icon/></span>
                  <span className="lg-tl">{label}</span>
                  {desc&&<span className="lg-td">{desc}</span>}
                </button>
              ))}
            </div>
          </div>
        </div>
          );
        })()}

        {/* Card — popup for the module grid, inline for a locked single-module entry point */}
        <LoginCardShell authTab={authTab} locked={lockedSingleModule} onClose={()=>switchTab("")}>

          {/* ── Branch ── */}
          {authTab==="branch"&&(
            <div style={{display:"flex",flexDirection:"column",gap:10}}>
              <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:0}}>
                <div style={{width:32,height:32,borderRadius:9,background:"rgba(255,122,46,.12)",display:"flex",alignItems:"center",justifyContent:"center",color:"var(--accent)",flexShrink:0}}><IcBox/></div>
                <div>
                  <div style={{fontSize:15,fontWeight:700,color:"var(--text)"}}>{t.loginSpareShop||"Store"} {t.signIn||"Login"}</div>
                  <div style={{fontSize:12,color:"var(--text3)",marginTop:1}}>{t.loginSpareShopSub||"Sign in to your spare parts shop"}</div>
                </div>
              </div>
              <Field label={t.branchNameField||"Branch Name"}>
                <InpIcon inp={<input style={companyInpStyle} type="text" value={branchName} onChange={e=>setBranchName(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doBranchLogin()} placeholder={t.branchNamePlaceholder||"e.g. North Branch"} autoCapitalize="words"/>}><IcGrid/></InpIcon>
              </Field>
              <Field label={t.username||"Username"}>
                <InpIcon inp={<input style={inpStyle} type="text" value={branchUser} onChange={e=>setBranchUser(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doBranchLogin()} autoCapitalize="none" placeholder="Your login username"/>}><IcUser/></InpIcon>
              </Field>
              <Field label={t.password||"Password"}>
                <InpIcon inp={<input style={inpStyle} type="password" value={branchPass} onChange={e=>setBranchPass(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doBranchLogin()}/>}><IcLock/></InpIcon>
              </Field>
              {err&&<ErrBox msg={err}/>}
              {waRenewLink}
              <button className="btn btn-primary" style={{width:"100%",padding:"11px",fontSize:15,borderRadius:10,marginTop:0}} onClick={doBranchLogin} disabled={loading}>
                {loading?t.connecting||"Connecting…":t.signInArrow||"Sign In →"}
              </button>
            </div>
          )}

          {/* ── Workshop ── */}
          {authTab==="workshop"&&(
            <div style={{display:"flex",flexDirection:"column",gap:0}}>
              <div style={{display:"flex",borderBottom:"1px solid var(--border)",marginBottom:18}}>
                {[["login",t.signIn||"Sign In"],["signup",t.registerNew||"Register"]].map(([id,lb])=>(
                  <button key={id} className={`auth-tab ${wsTab===id?"on":""}`} onClick={()=>{setWsTab(id);setErr("");}}>{lb}</button>
                ))}
              </div>

              {wsTab==="login"&&(
                <div style={{display:"flex",flexDirection:"column",gap:13}}>
                  <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:2}}>
                    <div style={{width:38,height:38,borderRadius:10,background:"rgba(255,122,46,.12)",display:"flex",alignItems:"center",justifyContent:"center",color:"var(--accent)",flexShrink:0}}><IcWrench/></div>
                    <div>
                      <div style={{fontSize:16,fontWeight:700,color:"var(--text)"}}>{t.loginWorkshop||"Workshop"} {t.signIn||"Login"}</div>
                      <div style={{fontSize:12,color:"var(--text3)",marginTop:1}}>{t.loginWorkshopSub||"Sign in to your workshop account"}</div>
                    </div>
                  </div>

                  <Field label={t.companyNameField||"Company Name"} hint={t.optionalHint||"Optional"}>
                    <InpIcon inp={<input style={companyInpStyle} type="text" value={wsCompany} onChange={e=>setWsCompany(e.target.value)} placeholder="e.g. ABC Auto Workshop" autoCapitalize="words"/>}><IcGrid/></InpIcon>
                    <div style={{fontSize:11,color:"var(--text3)",marginTop:3}}>{t.companyNameHintWorkshop||"Helps identify your account if multiple workshops share a username"}</div>
                  </Field>

                  <Field label={t.username||"Username"}>
                    <InpIcon inp={<input style={inpStyle} type="text" value={wsUser} onChange={e=>setWsUser(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doWorkshopLogin()} autoCapitalize="none" placeholder="Your login username"/>}><IcUser/></InpIcon>
                  </Field>
                  <Field label={t.password||"Password"}>
                    <InpIcon inp={<input style={inpStyle} type="password" value={wsPass} onChange={e=>setWsPass(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doWorkshopLogin()}/>}><IcLock/></InpIcon>
                  </Field>
                  <label style={{display:"flex",alignItems:"center",gap:8,fontSize:12,color:"var(--text2)",cursor:"pointer"}}>
                    <input type="checkbox" checked={coworkMode} onChange={e=>setCoworkMode(e.target.checked)}/>
                    🤖 Cowork / automation session (skip 1-hour inactivity logout)
                  </label>
                  {err&&<ErrBox msg={err}/>}
              {waRenewLink}
                  <button className="btn btn-primary" style={{width:"100%",padding:"13px",fontSize:15,borderRadius:10,marginTop:2}} onClick={doWorkshopLogin} disabled={loading}>
                    {loading?t.connecting||"Connecting…":t.signInArrow||"Sign In →"}
                  </button>
                </div>
              )}

              {wsTab==="signup"&&(
                <div style={{display:"flex",flexDirection:"column",gap:12}}>
                  <div style={{background:"rgba(52,211,153,.08)",border:"1px solid rgba(52,211,153,.2)",borderRadius:9,padding:"10px 13px",fontSize:12,color:"var(--green)",lineHeight:1.5}}>
                    ✅ {t.freeTrial30||"30-day free trial — no credit card required"}
                  </div>
                  <Field label={(t.workshopNameField||"Workshop Name")+" *"}>
                    <input style={inpStyle} value={wsRegName} onChange={e=>setWsRegName(e.target.value)} placeholder="e.g. ABC Auto Workshop"/>
                  </Field>
                  <Field label={(t.username||"Username")+" *"}>
                    <input style={inpStyle} value={wsRegUser} onChange={e=>setWsRegUser(e.target.value)} autoCapitalize="none" placeholder="Choose a login username"/>
                  </Field>
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                    <Field label={(t.password||"Password")+" *"}>
                      <input style={inpStyle} type="password" value={wsRegPass} onChange={e=>setWsRegPass(e.target.value)}/>
                    </Field>
                    <Field label={(t.confirmPwd||"Confirm")+" *"}>
                      <input style={inpStyle} type="password" value={wsRegPass2} onChange={e=>setWsRegPass2(e.target.value)}/>
                    </Field>
                  </div>
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                    <Field label={t.email||"Email"}>
                      <input style={inpStyle} type="email" value={wsRegEmail} onChange={e=>setWsRegEmail(e.target.value)} placeholder="email@workshop.com"/>
                    </Field>
                    <Field label={t.phone||"Phone"}>
                      <input style={inpStyle} type="tel" value={wsRegPhone} onChange={e=>setWsRegPhone(e.target.value)} placeholder="+27..."/>
                    </Field>
                  </div>
                  <div>
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:5}}>
                      <label style={{fontSize:12,fontWeight:700,color:"var(--text3)"}}>City &amp; Country *</label>
                      <button type="button" className="btn btn-ghost btn-xs" disabled={detectingLoc} onClick={async()=>{
                        setDetectingLoc(true);
                        try{const loc=await detectGeoLocation();setWsRegCity(loc.city);setWsRegCountry(loc.country);}catch(e){/* ignore geolocation failures */}
                        setDetectingLoc(false);
                      }} style={{fontSize:11,padding:"3px 9px"}}>
                        {detectingLoc?"Detecting…":"📍 Auto-detect"}
                      </button>
                    </div>
                    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                      <input style={inpStyle} value={wsRegCity} onChange={e=>setWsRegCity(e.target.value)} placeholder="City"/>
                      <input style={inpStyle} value={wsRegCountry} onChange={e=>setWsRegCountry(e.target.value)} placeholder="Country"/>
                    </div>
                  </div>
                  {err&&<ErrBox msg={err}/>}
              {waRenewLink}
                  <button className="btn btn-primary" style={{width:"100%",padding:"13px",fontSize:15,borderRadius:10}} onClick={doWsSignup} disabled={loading}>
                    {loading?t.connecting||"Connecting…":"🚀 "+(t.startFreeTrial||"Start Free Trial")}
                  </button>
                  <p style={{fontSize:12,color:"var(--text3)",textAlign:"center",margin:0}}>
                    Already have an account? <span style={{color:"var(--accent)",cursor:"pointer",fontWeight:600}} onClick={()=>{setWsTab("login");setErr("");}}>Sign In</span>
                  </p>
                </div>
              )}
            </div>
          )}

          {/* ── Scrapyard ── */}
          {authTab==="scrapyard"&&(
            <div style={{display:"flex",flexDirection:"column",gap:0}}>
              <div style={{display:"flex",borderBottom:"1px solid var(--border)",marginBottom:18}}>
                {[["login",t.signIn||"Sign In"],["signup",t.registerScrapyard||"Register"]].map(([id,lb])=>(
                  <button key={id} className={`auth-tab ${scrapTab===id?"on":""}`} onClick={()=>{setScrapTab(id);setErr("");}}>{lb}</button>
                ))}
              </div>

              {scrapTab==="login"&&(
                <div style={{display:"flex",flexDirection:"column",gap:13}}>
                  <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:2}}>
                    <div style={{width:38,height:38,borderRadius:10,background:"rgba(255,122,46,.12)",display:"flex",alignItems:"center",justifyContent:"center",color:"var(--accent)",flexShrink:0}}><IcCar/></div>
                    <div>
                      <div style={{fontSize:16,fontWeight:700,color:"var(--text)"}}>{t.loginScrapyard||"Scrapyard"} {t.signIn||"Login"}</div>
                      <div style={{fontSize:12,color:"var(--text3)",marginTop:1}}>{t.loginScrapyardSub||"Sign in to your scrapyard account"}</div>
                    </div>
                  </div>

                  <Field label={t.companyNameField||"Company Name"} hint={t.optionalHint||"Optional"}>
                    <InpIcon inp={<input style={companyInpStyle} type="text" value={scrapCompany} onChange={e=>setScrapCompany(e.target.value)} placeholder="e.g. City Scrapyard" autoCapitalize="words"/>}><IcGrid/></InpIcon>
                    <div style={{fontSize:11,color:"var(--text3)",marginTop:3}}>{t.companyNameHintScrapyard||"Helps identify your account if multiple scrapyards share a username"}</div>
                  </Field>

                  <Field label={t.username||"Username"}>
                    <InpIcon inp={<input style={inpStyle} type="text" value={scrapUser} onChange={e=>setScrapUser(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doScrapyardLogin()} autoCapitalize="none" placeholder="Your login username"/>}><IcUser/></InpIcon>
                  </Field>
                  <Field label={t.password||"Password"}>
                    <InpIcon inp={<input style={inpStyle} type="password" value={scrapPass} onChange={e=>setScrapPass(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doScrapyardLogin()}/>}><IcLock/></InpIcon>
                  </Field>

                  {err&&<ErrBox msg={err}/>}
              {waRenewLink}
                  <button className="btn btn-primary" style={{width:"100%",padding:"13px",fontSize:15,borderRadius:10,marginTop:2}} onClick={doScrapyardLogin} disabled={loading}>
                    {loading?t.connecting||"Connecting…":t.signInArrow||"Sign In →"}
                  </button>
                </div>
              )}

              {scrapTab==="signup"&&(
                <div style={{display:"flex",flexDirection:"column",gap:12}}>
                  <div style={{background:"rgba(52,211,153,.08)",border:"1px solid rgba(52,211,153,.2)",borderRadius:9,padding:"10px 13px",fontSize:12,color:"var(--green)",lineHeight:1.5}}>
                    ✅ {t.freeTrial30||"30-day free trial — no credit card required"}
                  </div>
                  <Field label={(t.scrapyardNameField||"Scrapyard Name")+" *"}>
                    <input style={inpStyle} value={scrapRegName} onChange={e=>setScrapRegName(e.target.value)} placeholder="e.g. City Scrapyard"/>
                  </Field>
                  <Field label={(t.username||"Username")+" *"}>
                    <input style={inpStyle} value={scrapRegUser} onChange={e=>setScrapRegUser(e.target.value)} autoCapitalize="none" placeholder="Choose a login username"/>
                  </Field>
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                    <Field label={(t.password||"Password")+" *"}>
                      <input style={inpStyle} type="password" value={scrapRegPass} onChange={e=>setScrapRegPass(e.target.value)}/>
                    </Field>
                    <Field label={(t.confirmPwd||"Confirm")+" *"}>
                      <input style={inpStyle} type="password" value={scrapRegPass2} onChange={e=>setScrapRegPass2(e.target.value)}/>
                    </Field>
                  </div>
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                    <Field label={t.email||"Email"}>
                      <input style={inpStyle} type="email" value={scrapRegEmail} onChange={e=>setScrapRegEmail(e.target.value)} placeholder="email@scrapyard.com"/>
                    </Field>
                    <Field label={t.phone||"Phone"}>
                      <input style={inpStyle} type="tel" value={scrapRegPhone} onChange={e=>setScrapRegPhone(e.target.value)} placeholder="+27..."/>
                    </Field>
                  </div>
                  <div>
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:5}}>
                      <label style={{fontSize:12,fontWeight:700,color:"var(--text3)"}}>City &amp; Country *</label>
                      <button type="button" className="btn btn-ghost btn-xs" disabled={detectingLoc} onClick={async()=>{
                        setDetectingLoc(true);
                        try{const loc=await detectGeoLocation();setScrapRegCity(loc.city);setScrapRegCountry(loc.country);}catch(e){/* ignore geolocation failures */}
                        setDetectingLoc(false);
                      }} style={{fontSize:11,padding:"3px 9px"}}>
                        {detectingLoc?"Detecting…":"📍 Auto-detect"}
                      </button>
                    </div>
                    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                      <input style={inpStyle} value={scrapRegCity} onChange={e=>setScrapRegCity(e.target.value)} placeholder="City"/>
                      <input style={inpStyle} value={scrapRegCountry} onChange={e=>setScrapRegCountry(e.target.value)} placeholder="Country"/>
                    </div>
                  </div>
                  {err&&<ErrBox msg={err}/>}
              {waRenewLink}
                  <button className="btn btn-primary" style={{width:"100%",padding:"13px",fontSize:15,borderRadius:10}} onClick={doScrapyardSignup} disabled={loading}>
                    {loading?t.connecting||"Connecting…":"🚗 Start Free Trial"}
                  </button>
                  <p style={{fontSize:12,color:"var(--text3)",textAlign:"center",margin:0}}>
                    Already have an account? <span style={{color:"var(--accent)",cursor:"pointer",fontWeight:600}} onClick={()=>{setScrapTab("login");setErr("");}}>Sign In</span>
                  </p>
                </div>
              )}
            </div>
          )}

          {/* ── Rental ── */}
          {authTab==="rental"&&(
            <div style={{display:"flex",flexDirection:"column",gap:0}}>
              <div style={{display:"flex",borderBottom:"1px solid var(--border)",marginBottom:18}}>
                {[["login",t.signIn||"Sign In"],["signup",t.registerRental||"Register"]].map(([id,lb])=>(
                  <button key={id} className={`auth-tab ${rentTab===id?"on":""}`} onClick={()=>{setRentTab(id);setErr("");}}>{lb}</button>
                ))}
              </div>

              {rentTab==="login"&&(
                <div style={{display:"flex",flexDirection:"column",gap:13}}>
                  <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:2}}>
                    <div style={{width:38,height:38,borderRadius:10,background:"rgba(45,212,191,.12)",display:"flex",alignItems:"center",justifyContent:"center",color:"#2dd4bf",flexShrink:0}}><IcKey/></div>
                    <div>
                      <div style={{fontSize:16,fontWeight:700,color:"var(--text)"}}>{t.loginRental||"Rental"} {t.signIn||"Login"}</div>
                      <div style={{fontSize:12,color:"var(--text3)",marginTop:1}}>{t.loginRentalSub||"Sign in to your rental business account"}</div>
                    </div>
                  </div>

                  <Field label={t.companyNameField||"Company Name"} hint={t.optionalHint||"Optional"}>
                    <InpIcon inp={<input style={companyInpStyle} type="text" value={rentCompany} onChange={e=>setRentCompany(e.target.value)} placeholder="e.g. City Car Rentals" autoCapitalize="words"/>}><IcGrid/></InpIcon>
                    <div style={{fontSize:11,color:"var(--text3)",marginTop:3}}>{t.companyNameHintRental||"Helps identify your account if multiple rental businesses share a username"}</div>
                  </Field>

                  <Field label={t.username||"Username"}>
                    <InpIcon inp={<input style={inpStyle} type="text" value={rentUser} onChange={e=>setRentUser(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doRentalLogin()} autoCapitalize="none" placeholder="Your login username"/>}><IcUser/></InpIcon>
                  </Field>
                  <Field label={t.password||"Password"}>
                    <InpIcon inp={<input style={inpStyle} type="password" value={rentPass} onChange={e=>setRentPass(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doRentalLogin()}/>}><IcLock/></InpIcon>
                  </Field>

                  {err&&<ErrBox msg={err}/>}
              {waRenewLink}
                  <button className="btn btn-primary" style={{width:"100%",padding:"13px",fontSize:15,borderRadius:10,marginTop:2}} onClick={doRentalLogin} disabled={loading}>
                    {loading?t.connecting||"Connecting…":t.signInArrow||"Sign In →"}
                  </button>
                </div>
              )}

              {rentTab==="signup"&&(
                <div style={{display:"flex",flexDirection:"column",gap:12}}>
                  <div style={{background:"rgba(52,211,153,.08)",border:"1px solid rgba(52,211,153,.2)",borderRadius:9,padding:"10px 13px",fontSize:12,color:"var(--green)",lineHeight:1.5}}>
                    ✅ {t.freeTrial30||"30-day free trial — no credit card required"}
                  </div>
                  <Field label={(t.rentalNameField||"Rental Business Name")+" *"}>
                    <input style={inpStyle} value={rentRegName} onChange={e=>setRentRegName(e.target.value)} placeholder="e.g. City Car Rentals"/>
                  </Field>
                  <Field label={(t.username||"Username")+" *"}>
                    <input style={inpStyle} value={rentRegUser} onChange={e=>setRentRegUser(e.target.value)} autoCapitalize="none" placeholder="Choose a login username"/>
                  </Field>
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                    <Field label={(t.password||"Password")+" *"}>
                      <input style={inpStyle} type="password" value={rentRegPass} onChange={e=>setRentRegPass(e.target.value)}/>
                    </Field>
                    <Field label={(t.confirmPwd||"Confirm")+" *"}>
                      <input style={inpStyle} type="password" value={rentRegPass2} onChange={e=>setRentRegPass2(e.target.value)}/>
                    </Field>
                  </div>
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                    <Field label={t.email||"Email"}>
                      <input style={inpStyle} type="email" value={rentRegEmail} onChange={e=>setRentRegEmail(e.target.value)} placeholder="email@rentals.com"/>
                    </Field>
                    <Field label={t.phone||"Phone"}>
                      <input style={inpStyle} type="tel" value={rentRegPhone} onChange={e=>setRentRegPhone(e.target.value)} placeholder="+27..."/>
                    </Field>
                  </div>
                  <div>
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:5}}>
                      <label style={{fontSize:12,fontWeight:700,color:"var(--text3)"}}>City &amp; Country *</label>
                      <button type="button" className="btn btn-ghost btn-xs" disabled={detectingLoc} onClick={async()=>{
                        setDetectingLoc(true);
                        try{const loc=await detectGeoLocation();setRentRegCity(loc.city);setRentRegCountry(loc.country);}catch(e){/* ignore geolocation failures */}
                        setDetectingLoc(false);
                      }} style={{fontSize:11,padding:"3px 9px"}}>
                        {detectingLoc?"Detecting…":"📍 Auto-detect"}
                      </button>
                    </div>
                    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                      <input style={inpStyle} value={rentRegCity} onChange={e=>setRentRegCity(e.target.value)} placeholder="City"/>
                      <input style={inpStyle} value={rentRegCountry} onChange={e=>setRentRegCountry(e.target.value)} placeholder="Country"/>
                    </div>
                  </div>
                  {err&&<ErrBox msg={err}/>}
              {waRenewLink}
                  <button className="btn btn-primary" style={{width:"100%",padding:"13px",fontSize:15,borderRadius:10}} onClick={doRentalSignup} disabled={loading}>
                    {loading?t.connecting||"Connecting…":"🔑 Start Free Trial"}
                  </button>
                  <p style={{fontSize:12,color:"var(--text3)",textAlign:"center",margin:0}}>
                    Already have an account? <span style={{color:"var(--accent)",cursor:"pointer",fontWeight:600}} onClick={()=>{setRentTab("login");setErr("");}}>Sign In</span>
                  </p>
                </div>
              )}
            </div>
          )}

          {/* ── Shop / Customer ── */}
          {authTab==="customer"&&(
            <div style={{display:"flex",flexDirection:"column",gap:0}}>
              {catalogName&&(
                <div style={{background:"rgba(255,122,46,.08)",border:"1px solid rgba(255,122,46,.25)",borderRadius:9,padding:"9px 12px",marginBottom:14,fontSize:12,color:"var(--text2)"}}>
                  📦 Signing in to the <strong>{catalogName}</strong> parts catalogue
                </div>
              )}
              <div style={{display:"flex",borderBottom:"1px solid var(--border)",marginBottom:18}}>
                {[["login",t.signIn||"Sign In"],["register",t.registerNew||"Register"]].map(([id,lb])=>(
                  <button key={id} className={`auth-tab ${custTab===id?"on":""}`} onClick={()=>{setCustTab(id);setErr("");}}>{lb}</button>
                ))}
              </div>

              {custTab==="login"&&(
                <div style={{display:"flex",flexDirection:"column",gap:13}}>
                  <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:2}}>
                    <div style={{width:38,height:38,borderRadius:10,background:"rgba(255,122,46,.12)",display:"flex",alignItems:"center",justifyContent:"center",color:"var(--accent)",flexShrink:0}}><IcCart/></div>
                    <div>
                      <div style={{fontSize:16,fontWeight:700,color:"var(--text)"}}>{t.loginShop||"Catalogue"} {t.signIn||"Login"}</div>
                      <div style={{fontSize:12,color:"var(--text3)",marginTop:1}}>{t.loginShopSub||"Browse and order parts"}</div>
                    </div>
                  </div>
                  <Field label={t.catalogSupplierLabel||"Supplier"} hint={t.catalogSupplierHint||"Leave blank for the main shop"}>
                    <InpIcon inp={<input style={inpStyle} type="text" value={custSupplierName} onChange={e=>setCustSupplierName(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doCustLogin()} placeholder="e.g. MCK" autoCapitalize="words"/>}><IcGrid/></InpIcon>
                  </Field>
                  <Field label={t.phone||"Phone"}>
                    <InpIcon inp={<input style={inpStyle} type="tel" value={cPhone} onChange={e=>setCPhone(e.target.value)} placeholder="+27..."/>}><IcUser/></InpIcon>
                  </Field>
                  <Field label={t.password||"Password"}>
                    <InpIcon inp={<input style={inpStyle} type="password" value={cPass} onChange={e=>setCPass(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doCustLogin()}/>}><IcLock/></InpIcon>
                  </Field>
                  {err&&<ErrBox msg={err}/>}
              {waRenewLink}
                  <button className="btn btn-primary" style={{width:"100%",padding:"13px",fontSize:15,borderRadius:10,marginTop:2}} onClick={doCustLogin} disabled={loading}>
                    {loading?t.connecting||"Connecting…":t.signInArrow||"Sign In →"}
                  </button>
                  <p style={{fontSize:12,color:"var(--text3)",textAlign:"center",margin:"4px 0 0"}}>
                    {t.noAccount||"No account?"} <span style={{color:"var(--accent)",cursor:"pointer",fontWeight:600}} onClick={()=>{setCustTab("register");setErr("");}}>{t.registerNew||"Register"}</span>
                  </p>
                </div>
              )}

              {custTab==="register"&&(
                <div style={{display:"flex",flexDirection:"column",gap:12}}>
                  <Field label={t.catalogSupplierLabel||"Supplier"} hint={t.catalogSupplierHint||"Leave blank for the main shop"}>
                    <input style={inpStyle} type="text" value={custSupplierName} onChange={e=>setCustSupplierName(e.target.value)} placeholder="e.g. MCK" autoCapitalize="words"/>
                  </Field>
                  <Field label={(t.name||"Name")+" *"}>
                    <input style={inpStyle} value={cName} onChange={e=>setCName(e.target.value)}/>
                  </Field>
                  <Field label={(t.phone||"Phone")+" *"} hint={t.minDigitsHint||"Min 9 digits"}>
                    <input style={inpStyle} type="tel" value={cPhone} onChange={e=>setCPhone(e.target.value)} placeholder="+27..."/>
                  </Field>
                  <Field label={t.email||"Email"}>
                    <input style={inpStyle} type="email" value={cEmail} onChange={e=>setCEmail(e.target.value)}/>
                  </Field>
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                    <Field label={(t.password||"Password")+" *"}>
                      <input style={inpStyle} type="password" value={cPass} onChange={e=>setCPass(e.target.value)}/>
                    </Field>
                    <Field label={(t.confirmPwd||"Confirm")+" *"}>
                      <input style={inpStyle} type="password" value={cPass2} onChange={e=>setCPass2(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doCustRegister()}/>
                    </Field>
                  </div>
                  {err&&<ErrBox msg={err}/>}
              {waRenewLink}
                  <button className="btn btn-primary" style={{width:"100%",padding:"13px",fontSize:15,borderRadius:10}} onClick={doCustRegister} disabled={loading}>
                    {loading?t.connecting||"Connecting…":t.createAccount||"Create Account"}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ── Supplier ── */}
          {authTab==="supplier"&&(
            <div style={{display:"flex",flexDirection:"column",gap:13}}>
              <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:2}}>
                <div style={{width:38,height:38,borderRadius:10,background:"rgba(192,132,252,.12)",display:"flex",alignItems:"center",justifyContent:"center",color:"#c084fc",flexShrink:0}}><IcFactory/></div>
                <div>
                  <div style={{fontSize:16,fontWeight:700,color:"var(--text)"}}>{t.loginSupplier||"Supplier"} {t.signIn||"Login"}</div>
                  <div style={{fontSize:12,color:"var(--text3)",marginTop:1}}>{t.loginSupplierSub||"Manage your own parts catalogue"}</div>
                </div>
              </div>
              <Field label={t.username||"Username"}>
                <InpIcon inp={<input style={inpStyle} type="text" value={supplierUser} onChange={e=>setSupplierUser(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doSupplierLogin()} autoCapitalize="none" placeholder="Username"/>}><IcUser/></InpIcon>
              </Field>
              <Field label={t.password||"Password"}>
                <InpIcon inp={<input style={inpStyle} type="password" value={supplierPass} onChange={e=>setSupplierPass(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doSupplierLogin()}/>}><IcLock/></InpIcon>
              </Field>
              {err&&<ErrBox msg={err}/>}
              {waRenewLink}
              <button className="btn btn-primary" style={{width:"100%",padding:"13px",fontSize:15,borderRadius:10,marginTop:2}} onClick={doSupplierLogin} disabled={loading}>
                {loading?t.connecting||"Connecting…":t.signInArrow||"Sign In →"}
              </button>
              <p style={{fontSize:12,color:"var(--text3)",textAlign:"center",margin:"4px 0 0"}}>
                Don't have a login? Ask your account contact to set one up for you.
              </p>
            </div>
          )}

          {/* ── Staff ── */}
          {authTab==="staff"&&(
            <div style={{display:"flex",flexDirection:"column",gap:13}}>
              <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:2}}>
                <div style={{width:38,height:38,borderRadius:10,background:"rgba(255,122,46,.12)",display:"flex",alignItems:"center",justifyContent:"center",color:"var(--accent)",flexShrink:0}}><IcStaff/></div>
                <div>
                  <div style={{fontSize:16,fontWeight:700,color:"var(--text)"}}>{t.loginStaff||"Staff"} {t.signIn||"Login"}</div>
                  <div style={{fontSize:12,color:"var(--text3)",marginTop:1}}>{t.loginStaffSub||"Admin, manager and fulfilment access"}</div>
                </div>
              </div>
              <Field label={t.username||"Username"}>
                <InpIcon inp={<input style={inpStyle} type="text" value={staffUser} onChange={e=>setStaffUser(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doStaffLogin()} autoCapitalize="none" placeholder="Username"/>}><IcUser/></InpIcon>
              </Field>
              <Field label={t.password||"Password"}>
                <InpIcon inp={<input style={inpStyle} type="password" value={staffPass} onChange={e=>setStaffPass(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doStaffLogin()}/>}><IcLock/></InpIcon>
              </Field>
              <label style={{display:"flex",alignItems:"center",gap:8,fontSize:12,color:"var(--text2)",cursor:"pointer"}}>
                <input type="checkbox" checked={coworkMode} onChange={e=>setCoworkMode(e.target.checked)}/>
                🤖 Cowork / automation session (skip 1-hour inactivity logout)
              </label>
              {err&&<ErrBox msg={err}/>}
              {waRenewLink}
              <button className="btn btn-primary" style={{width:"100%",padding:"13px",fontSize:15,borderRadius:10,marginTop:2}} onClick={doStaffLogin} disabled={loading}>
                {loading?t.connecting||"Connecting…":t.signInArrow||"Sign In →"}
              </button>
            </div>
          )}

          {/* ── Licence Renewal Agent ── */}
          {authTab==="licagent"&&(
            <div style={{display:"flex",flexDirection:"column",gap:13}}>
              <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:2}}>
                <div style={{width:38,height:38,borderRadius:10,background:"rgba(34,211,238,.12)",display:"flex",alignItems:"center",justifyContent:"center",color:"#22d3ee",flexShrink:0}}><IcBadge/></div>
                <div>
                  <div style={{fontSize:16,fontWeight:700,color:"var(--text)"}}>{t.loginLicAgent||"Licence Agent"} {t.signIn||"Login"}</div>
                  <div style={{fontSize:12,color:"var(--text3)",marginTop:1}}>{t.loginLicAgentSub||"Manage licence renewals across all workshops"}</div>
                </div>
              </div>
              <Field label={t.username||"Username"}>
                <InpIcon inp={<input style={inpStyle} type="text" value={licAgentUser} onChange={e=>setLicAgentUser(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doLicAgentLogin()} autoCapitalize="none" placeholder="Username"/>}><IcUser/></InpIcon>
              </Field>
              <Field label={t.password||"Password"}>
                <InpIcon inp={<input style={inpStyle} type="password" value={licAgentPass} onChange={e=>setLicAgentPass(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doLicAgentLogin()}/>}><IcLock/></InpIcon>
              </Field>
              {err&&<ErrBox msg={err}/>}
              <button className="btn btn-primary" style={{width:"100%",padding:"13px",fontSize:15,borderRadius:10,marginTop:2}} onClick={doLicAgentLogin} disabled={loading}>
                {loading?t.connecting||"Connecting…":t.signInArrow||"Sign In →"}
              </button>
              <p style={{fontSize:12,color:"var(--text3)",textAlign:"center",margin:"4px 0 0"}}>
                Don't have a login? Ask an admin to set one up for you.
              </p>
            </div>
          )}

          {/* ── Car Sales ── */}
          {authTab==="carsales"&&(
            <div style={{display:"flex",flexDirection:"column",gap:0}}>
              <div style={{display:"flex",borderBottom:"1px solid var(--border)",marginBottom:18}}>
                {[["login",t.signIn||"Sign In"],["signup",t.registerCarSales||"Register"]].map(([id,lb])=>(
                  <button key={id} className={`auth-tab ${carSalesTab===id?"on":""}`} onClick={()=>{setCarSalesTab(id);setErr("");}}>{lb}</button>
                ))}
              </div>

              {carSalesTab==="login"&&(
                <div style={{display:"flex",flexDirection:"column",gap:13}}>
                  <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:2}}>
                    <div style={{width:38,height:38,borderRadius:10,background:"rgba(251,146,60,.12)",display:"flex",alignItems:"center",justifyContent:"center",color:"#fb923c",flexShrink:0}}><IcTag/></div>
                    <div>
                      <div style={{fontSize:16,fontWeight:700,color:"var(--text)"}}>{t.loginCarSales||"Car Sales"} {t.signIn||"Login"}</div>
                      <div style={{fontSize:12,color:"var(--text3)",marginTop:1}}>{t.loginCarSalesSub||"Manage trade-in & used car listings"}</div>
                    </div>
                  </div>
                  <Field label={t.username||"Username"}>
                    <InpIcon inp={<input style={inpStyle} type="text" value={carSalesUser} onChange={e=>setCarSalesUser(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doCarSalesLogin()} autoCapitalize="none" placeholder="Username"/>}><IcUser/></InpIcon>
                  </Field>
                  <Field label={t.password||"Password"}>
                    <InpIcon inp={<input style={inpStyle} type="password" value={carSalesPass} onChange={e=>setCarSalesPass(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doCarSalesLogin()}/>}><IcLock/></InpIcon>
                  </Field>
                  {err&&<ErrBox msg={err}/>}
                  <button className="btn btn-primary" style={{width:"100%",padding:"13px",fontSize:15,borderRadius:10,marginTop:2}} onClick={doCarSalesLogin} disabled={loading}>
                    {loading?t.connecting||"Connecting…":t.signInArrow||"Sign In →"}
                  </button>
                  <p style={{fontSize:12,color:"var(--text3)",textAlign:"center",margin:"4px 0 0"}}>
                    {t.noAccount||"No account?"} <span style={{color:"var(--accent)",cursor:"pointer",fontWeight:600}} onClick={()=>{setCarSalesTab("signup");setErr("");}}>{t.registerNew||"Register"}</span>
                  </p>
                </div>
              )}

              {carSalesTab==="signup"&&(
                <div style={{display:"flex",flexDirection:"column",gap:12}}>
                  <Field label={(t.carSalesNameField||"Business Name")+" *"}>
                    <input style={inpStyle} value={carSalesRegName} onChange={e=>setCarSalesRegName(e.target.value)} placeholder="e.g. ABC Car Sales"/>
                  </Field>
                  <Field label={(t.username||"Username")+" *"}>
                    <input style={inpStyle} value={carSalesRegUser} onChange={e=>setCarSalesRegUser(e.target.value)} autoCapitalize="none" placeholder="Choose a login username"/>
                  </Field>
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                    <Field label={(t.password||"Password")+" *"}>
                      <input style={inpStyle} type="password" value={carSalesRegPass} onChange={e=>setCarSalesRegPass(e.target.value)}/>
                    </Field>
                    <Field label={(t.confirmPwd||"Confirm")+" *"}>
                      <input style={inpStyle} type="password" value={carSalesRegPass2} onChange={e=>setCarSalesRegPass2(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doCarSalesSignup()}/>
                    </Field>
                  </div>
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                    <Field label={t.email||"Email"}>
                      <input style={inpStyle} type="email" value={carSalesRegEmail} onChange={e=>setCarSalesRegEmail(e.target.value)}/>
                    </Field>
                    <Field label={t.phone||"Phone"}>
                      <input style={inpStyle} type="tel" value={carSalesRegPhone} onChange={e=>setCarSalesRegPhone(e.target.value)} placeholder="+27..."/>
                    </Field>
                  </div>
                  {err&&<ErrBox msg={err}/>}
                  <button className="btn btn-primary" style={{width:"100%",padding:"13px",fontSize:15,borderRadius:10}} onClick={doCarSalesSignup} disabled={loading}>
                    {loading?t.connecting||"Connecting…":t.createAccount||"Create Account"}
                  </button>
                  <p style={{fontSize:12,color:"var(--text3)",textAlign:"center",margin:0}}>
                    {t.alreadyAccount||"Already have an account?"} <span style={{color:"var(--accent)",cursor:"pointer",fontWeight:600}} onClick={()=>{setCarSalesTab("login");setErr("");}}>{t.signIn||"Sign In"}</span>
                  </p>
                </div>
              )}
            </div>
          )}

        </LoginCardShell>

        {/* Footer — plain text links (the three white pills were heavy and looked like buttons for dead links) */}
        <div className="lg-foot">
          <a href={helpUrl()} title="Search tutorials and learn how to use VelGenius" className="lg-foot-main">{t.loginTutorials||"Tutorials"}</a>
          <span>{t.loginHelpDesk||"Help Desk"}</span>
          <span>{t.loginSecurityPolicy||"Security Policy"}</span>
        </div>

      </div>
    </div>
  );
}

export function PaywallPage({user,onLogout,lang}) {
  const s = getSettings();
  return (
    <div style={{background:"var(--bg)",minHeight:"100vh",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
      <style>{CSS}</style>
      <div style={{maxWidth:420,width:"100%",textAlign:"center"}}>
        <ShopLogo settings={getSettings()} size="md"/>
        <div className="card" style={{padding:34,marginTop:22,boxShadow:"var(--shadow-lg)"}}>
          <div style={{fontSize:50,marginBottom:14}}>🔒</div>
          <h2 style={{fontSize:20,fontWeight:700,marginBottom:8}}>{lang==="zh"?"試用期已結束":"Trial Expired"}</h2>
          <p style={{color:"var(--text2)",fontSize:14,lineHeight:1.8,marginBottom:24}}>{lang==="zh"?"請聯絡管理員升級付費方案":"Please contact administrator to upgrade."}</p>
          <div style={{background:"var(--surface2)",borderRadius:10,padding:"11px 15px",marginBottom:18,fontSize:13,color:"var(--text2)"}}>📧 {s.email||"admin@autoparts.com"}</div>
          <button className="btn btn-ghost" style={{width:"100%"}} onClick={onLogout}>{lang==="zh"?"登出":"Sign Out"}</button>
        </div>
      </div>
    </div>
  );
}
