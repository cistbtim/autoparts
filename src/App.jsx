import { hasSupplierTerms, pickedBy } from "./lib/supplierPrices.js";
import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { api, tolerantWrite, setDemoMode, SUPABASE_URL, SUPABASE_KEY } from "./lib/api.js";
import { getSettings, updateSettings, loadSettings, C, curSym } from "./lib/settings.js";
import { T, registerLang, getLangs, setCurrentLang, tSt, ts, tk } from "./lib/i18n.js";
import { takeNotice, turnOff, wantedNotice } from "./lib/push.js";
import { openMonthPage, openReadyReport } from "./lib/reportReady.js";
import { agreedSince, canAutoMove, hasStages, isFullFlow, quotingMore, stageDef, stageOf } from "./lib/jobStages.js";
import { isPayLock } from "./lib/payLock.js";
import { roundInvoice, settleInvoices } from "./lib/invoiceMoney.js";
import { mergeJobRows, readJobRows, useLiveJobs } from "./lib/live.js";
import { RoleAvatar, RoleBadge, RoleBar } from "./components/ws/RoleAvatar.jsx";
import { openJobs } from "./lib/jobActivity.js";
import { sellPrice, nameWithTags, toImgUrl, toSaveUrl, toLogoUrl, extractDriveId, stripCacheBuster, toFullUrl, partPhotoUrls, today, fmtAmt, fmtDT, fmtD, makeId, makeToken, detectGeoLocation, waLink, mailLink, stripFlag, openPartLabelsWindow, normMake, REF_REFERRER_REWARD_DAYS } from "./lib/helpers.js";
import { partNoKind, ensureLinks } from "./lib/partNo.js";
import { ROLES, BRANCH_ROLES, OC, CATS_EN, CATS_ZH, CAR_MAKES, DEFAULT_CATS, getCategories, TRIAL_DAYS, getSubInfo, canAccess, CITY_PROVINCE } from "./lib/constants.js";
import { getDynamsoftReader, decodePDF417fromImage, parseLicenceDisc } from "./lib/barcode.js";
import { CSS } from "./styles.js";
import { ErrorBoundary, LogoSVG, ShopLogo, Overlay, MHead, FL, FG, FD, DriveImg, StatusBadge, ImgPreview, ImgLightbox, AdBanner, AdGridCard, Flag, LangPicker } from "./components/shared.jsx";

import { WorkshopProfilePage, ScrapyardProfilePage, ChangePasswordModal, WsLocationSetupModal, WsSubscriptionExpiredPage, WsSubscriptionsPage, OrdersTable, LogoUploader, SettingsPage, LineItemEditor, InvTotals, SupplierInvoiceModal, ViewSupplierInvoiceModal, SupplierReturnModal, CustomerInvoiceModal, ViewCustomerInvoiceModal, CustomerReturnModal, PartActionsMenu, PartModal, AdjustModal, CheckoutModal, SupplierModal, PartSupplierModal, SupplierPartsModal, SupplierCatalogueModal, CustomerQueryModal, CustomerQueryReplyModal, InquiryModal, InquiryDetailModal, CustomerModal, UserModal, CustHistoryModal, PdfInvoiceModal, AddPaymentModal, ReportsPage, SalesmanStatementPage, StockMoveModal, StockTakePage, PartPhotoCapturePage, BranchesPage, PartRequestModal, PartRequestsPage, BranchStockModal, BranchProfilePage, BranchUsersPage, BranchTransferRequestsPage, PrintPartLabelModal, PrintShelfLabelModal, WorkshopRequestsPage, AdContractsPage, CatalogueImportModal, BulkImageImportModal, VehicleRequestsPage, PartOcrScanModal, resolveMarginOptions } from "./components/Modals.jsx";
import { RfqPage, PickingPage, PartPhotoUploader, VehicleFitmentTab, VehicleSearchBar, VehiclesPage, VehiclePhotoUploader } from "./components/RfqVehicles.jsx";
import { WorkshopPage, WsShareButtons } from "./components/Workshop.jsx";
import { MarketplaceAdminPage } from "./components/MarketplaceAdmin.jsx";
import { WorkshopTour, tourSeenKey } from "./components/WorkshopTour.jsx";
import { HelpPage } from "./pages/HelpPage.jsx";
import { RfqBatchPortalPage } from "./pages/RfqBatchPortal.jsx";
import { HelpIcon } from "./components/HelpIcon.jsx";
import { helpUrl } from "./lib/tutorials.js";
import { SystemMapPage } from "./components/SystemMap.jsx";
import { AgentOfficePage } from "./components/AgentOffice.jsx";
import { AutomationSettingsPage } from "./components/AutomationSettings.jsx";
import { RequestsKanbanPage } from "./components/RequestsKanban.jsx";
import db from "./lib/db.js";
import { SupplierImportModal } from "./components/SupplierImport.jsx";
import { PosPage, MyRequestsPage } from "./components/Pos.jsx";
import { BuyerDeskPage } from "./components/BuyerDesk.jsx";
import { ScrapyardVehiclesPage, ScrapyardPartsPage, ScrapyardAdminPage, ScrapyardPartsAdminPage } from "./components/Scrapyard.jsx";
import { SyOrdersPage, SyCustomersPage, SyInvoicesPage, SyPickingPage, SyReturnsPage, SyGatePage, SyDashboardPage } from "./components/ScrapyardSales.jsx";
import { RentalDashboardPage, RentalVehiclesPage, RentalBookingsPage, RentalCustomersPage, RentalProfilePage } from "./components/Rental.jsx";
import { PartTags, SupplierPartsPage, SupplierPricingPage, SupplierQueriesPage, SupplierCustomersPage, SupplierStockPage, SupplierPurchaseInvoicesPage, SupplierStockTakePage, SupplierScanStockPage, SupplierStockLogPage, SupplierOrdersPage, SupplierTeamPage } from "./components/SupplierPortal.jsx";
import { LicenceAgentPage, ManageOfficeAgentsModal, CarSalesPage } from "./components/AgentPages.jsx";
import { MindMapPage } from "./components/MindMap.jsx";
import { LoginPage, PaywallPage } from "./pages/LoginPage.jsx";
import { PartMatchingPage } from "./components/PartMatching.jsx";
import { RfqReplyPage, RfqQuoteReplyPage, RfqBatchReplyPage, SupplierSetupPage, JobCardPage, MechanicStatementPage, QuoteConfirmPage, WsSupplierQuoteReplyPage, WorkshopBookingPage, BranchRegPage, BranchActivatePage, BranchStockRequestConfirmPage, WorkshopRegisterPage, CarListingPage, CarShopPage } from "./pages/PublicPages.jsx";

// ── Trap browser back button so the page never goes blank ─────
if(window.history.state?.appLoaded !== true){
  window.history.replaceState({appLoaded:true},"");
  window.history.pushState({appLoaded:true},"");
}
window.addEventListener("popstate",()=>{
  window.history.pushState({appLoaded:true},"");
},{capture:true});

// Retries a write, stripping whatever column PostgREST says it can't find
// ("Could not find the 'x' column of 'y' in the schema cache") and trying
// again — so one field whose SQL migration hasn't been run yet doesn't block
// every other field in the same save. `write(payload)` performs the actual
// insert/patch/upsert; returns {res, payload: the payload that actually saved}.
// Two-note chime for a new customer booking — Web Audio, so no asset to load. Silent if the browser blocks audio.
function playBookingChime() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const t0 = ctx.currentTime;
    [[880, 0], [1175, 0.2]].forEach(([freq, d]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine"; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t0 + d);
      g.gain.exponentialRampToValueAtTime(0.3, t0 + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.3);
      o.connect(g); g.connect(ctx.destination);
      o.start(t0 + d); o.stop(t0 + d + 0.35);
    });
    setTimeout(() => { try { ctx.close(); } catch { /* already closed */ } }, 900);
  } catch { /* audio unavailable */ }
}

async function writeTolerant(write, payload) {
  let current = { ...payload };
  let res = await write(current).catch(e => ({ message: e.message }));
  let guard = 0;
  while (res && !Array.isArray(res) && res.message && guard < 10) {
    const m = /Could not find the '([^']+)' column/.exec(res.message);
    if (!m || !(m[1] in current)) break;
    delete current[m[1]];
    res = await write(current).catch(e => ({ message: e.message }));
    guard++;
  }
  return { res, payload: current };
}

const APP_VERSION = "2.0.0.1";
const APP_UPDATE_DATE = __BUILD_DATE__;

// Every tab id rendered by <WorkshopPage> — shared between the tab gate below and
// the tablet-only compact-header logic (hides the big global brand strip and lets
// WorkshopPage show its own combined logo+ad row instead, see .ws-compact-header).
const WS_TAB_IDS = ["wsdash","workshop","wstimer","wscustomers","wsbookings","wsreminders","wsquotations","wsinvoices","wspayments","wsstock","wsservices","wssuppliers","wssuporders","wssupinv","wstransfer","wsstatement","wsreport","wsspareshop","wsdocs","wslicencerenewal","wsmatch","wsmechpay","wscarforsale","wscarsold","wscarcancelled"];

// ── Root ──────────────────────────────────────────────────────
// Mirror horizontal scrollbar shown ABOVE a wide table so users at the top of a
// long list can scroll sideways without hunting for the bottom scrollbar.
function TopHScroll({targetId, dep}) {
  const barRef = useRef(null);
  const [w, setW] = useState(0);
  const [show, setShow] = useState(false);
  useEffect(() => {
    const bar = barRef.current, tgt = document.getElementById(targetId);
    if (!bar || !tgt) return;
    const measure = () => { setW(tgt.scrollWidth); setShow(tgt.scrollWidth > tgt.clientWidth + 2); };
    measure();
    let lock = false;
    const fromBar = () => { if (lock) { lock = false; return; } if (tgt.scrollLeft !== bar.scrollLeft) { lock = true; tgt.scrollLeft = bar.scrollLeft; } };
    const fromTgt = () => { if (lock) { lock = false; return; } if (bar.scrollLeft !== tgt.scrollLeft) { lock = true; bar.scrollLeft = tgt.scrollLeft; } };
    bar.addEventListener("scroll", fromBar); tgt.addEventListener("scroll", fromTgt);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (ro) { ro.observe(tgt); if (tgt.firstElementChild) ro.observe(tgt.firstElementChild); }
    return () => { bar.removeEventListener("scroll", fromBar); tgt.removeEventListener("scroll", fromTgt); if (ro) ro.disconnect(); };
  }, [targetId, dep]);
  return (
    <div ref={barRef} aria-hidden="true" className="tbl-wrap" style={{display: show ? "block" : "none", overflowY: "hidden", height: 14}}>
      <div style={{width: w, height: 1}}/>
    </div>
  );
}

export default function App() {
  const [lang,setLang] = useState(localStorage.getItem("ap_lang")||"en");
  const _today = ()=>new Date().toISOString().slice(0,10);
  const IDLE_LIMIT = 60*60*1000; // auto-logout after 1hr with no clicks/keys/scroll/touch
  const _touchActivity = ()=>{ try{localStorage.setItem("ap_last_activity",String(Date.now()));}catch{} };
  const _sessionValid = ()=>{
    try{
      if(localStorage.getItem("ap_login_date")!==_today()) return false;
      if(localStorage.getItem("ap_cowork_mode")==="1") return true; // automation session — no idle auto-logout
      const last=Number(localStorage.getItem("ap_last_activity")||0);
      if(last && Date.now()-last>IDLE_LIMIT) return false;
      return true;
    }catch{return false;}
  };
  const [user,setUser] = useState(()=>{
    try{
      if(!_sessionValid()){localStorage.removeItem("ap_user");localStorage.removeItem("ap_login_date");localStorage.removeItem("ap_last_activity");return null;}
      const s=localStorage.getItem("ap_user");return s?JSON.parse(s):null;
    }catch{return null;}
  });
  const [sessionExpiredMsg,setSessionExpiredMsg] = useState("");
  const handleLogin=(u,opts={})=>{api.cacheClearAll();setUser(u);setSessionExpiredMsg("");try{localStorage.setItem("ap_user",JSON.stringify(u));localStorage.setItem("ap_login_date",_today());if(opts.coworkMode)localStorage.setItem("ap_cowork_mode","1");else localStorage.removeItem("ap_cowork_mode");_touchActivity();}catch{}};
  const handleLogout=()=>{turnOff().catch(()=>{});try{sessionStorage.removeItem("ws_ads_hidden");}catch{}setUser(null);localStorage.removeItem("ap_user");localStorage.removeItem("ap_login_date");localStorage.removeItem("ap_last_activity");localStorage.removeItem("ap_cowork_mode");db.parts.clear().catch(()=>{});db.workshopJobs.clear().catch(()=>{});db.workshopJobItems.clear().catch(()=>{});};
  const [settingsLoaded,setSettingsLoaded] = useState(false);
  const [availLangs,setAvailLangs] = useState(getLangs());
  useEffect(()=>{ document.documentElement.setAttribute("data-theme","light"); localStorage.removeItem("ap_theme"); },[]);
  // Force re-login if the calendar day changes, or the user is idle for 1hr+, while the app is open
  useEffect(()=>{
    if(!user) return;
    _touchActivity();
    const expire=()=>{
      setUser(null);
      localStorage.removeItem("ap_user");localStorage.removeItem("ap_login_date");localStorage.removeItem("ap_last_activity");
      setSessionExpiredMsg("Session expired after 1 hour of inactivity — please log in again.");
    };
    const check=()=>{ if(!_sessionValid()) expire(); };
    let lastTouch=0;
    const touch=()=>{ const now=Date.now(); if(now-lastTouch>5000){ lastTouch=now; _touchActivity(); } };
    const events=["mousedown","keydown","touchstart","scroll"];
    events.forEach(e=>window.addEventListener(e,touch,{passive:true}));
    document.addEventListener("visibilitychange",check);
    const iv=setInterval(check,30000);
    return()=>{
      events.forEach(e=>window.removeEventListener(e,touch));
      document.removeEventListener("visibilitychange",check);
      clearInterval(iv);
    };
  },[user]);
  const changeLang = (l)=>{setLang(l);localStorage.setItem("ap_lang",l);api.patch("settings","id",1,{default_lang:l}).catch(()=>{});};
  const t = T[lang] || T.en;

  useEffect(()=>{
    const init=async()=>{
      await loadSettings();
      const rows=await api.get("app_translations","active=eq.true&select=lang,name,flag,t,status_t").catch(()=>[]);
      if(Array.isArray(rows)) rows.forEach(r=>registerLang(r.lang,r.name,r.flag,r.t||{},r.status_t||{}));
      const loaded=getLangs();
      setAvailLangs(loaded);
      // Prefer localStorage; fall back to shop's saved default_lang; then English
      const storedLang=localStorage.getItem("ap_lang")||getSettings().default_lang||"en";
      if(!loaded.find(l=>l.lang===storedLang)) changeLang("en");
      else if(storedLang!==lang){ setLang(storedLang); localStorage.setItem("ap_lang",storedLang); }
      setSettingsLoaded(true);
    };
    init().catch(()=>setSettingsLoaded(true));
  },[]);

  // Public Help Center (?help or ?help=<tutorial id>) — no login, no settings needed
  if(new URLSearchParams(window.location.search).has("help")) return <HelpPage/>;
  // Supplier batch quote (?rfqb=<batch_token>) — public, one link per supplier
  const rfqbToken = new URLSearchParams(window.location.search).get("rfqb");
  if(rfqbToken!==null) return <RfqBatchPortalPage token={rfqbToken}/>;
  const rfqToken = new URLSearchParams(window.location.search).get("rfq");
  if(rfqToken) return <RfqReplyPage token={rfqToken} lang={lang}/>;
  const rfqQuoteToken = new URLSearchParams(window.location.search).get("rfq_quote");
  if(rfqQuoteToken) return <RfqQuoteReplyPage token={rfqQuoteToken}/>;
  const rfqBatchToken = new URLSearchParams(window.location.search).get("rfq_batch");
  if(rfqBatchToken) return <RfqBatchReplyPage token={rfqBatchToken}/>;
  const mechPayToken = new URLSearchParams(window.location.search).get("mechpay");
  if(mechPayToken) return <MechanicStatementPage token={mechPayToken}/>;
  const jobCardToken = new URLSearchParams(window.location.search).get("jobcard");
  if(jobCardToken) return <JobCardPage token={jobCardToken}/>;
  const supplierSetupToken = new URLSearchParams(window.location.search).get("supplier_setup");
  if(supplierSetupToken) return <SupplierSetupPage token={supplierSetupToken}/>;
  const wsqToken = new URLSearchParams(window.location.search).get("wsq");
  if(wsqToken) return <QuoteConfirmPage token={wsqToken}/>;
  const wsSupReqToken = new URLSearchParams(window.location.search).get("ws_supreq");
  if(wsSupReqToken) return <WsSupplierQuoteReplyPage token={wsSupReqToken}/>;
  const wsbooking = new URLSearchParams(window.location.search).get("wsbooking");
  if(wsbooking) return <WorkshopBookingPage token={wsbooking}/>;
  const branchReg = new URLSearchParams(window.location.search).get("branch_reg");
  if(branchReg) return <BranchRegPage/>;
  const activateBranch = new URLSearchParams(window.location.search).get("activate_branch");
  if(activateBranch) return <BranchActivatePage/>;
  const bsrConfirmToken = new URLSearchParams(window.location.search).get("bsr_confirm");
  if(bsrConfirmToken) return <BranchStockRequestConfirmPage token={bsrConfirmToken}/>;
  const wsRegToken = new URLSearchParams(window.location.search).get("ws_register");
  if(wsRegToken) return <WorkshopRegisterPage token={wsRegToken}/>;
  const carListingId = new URLSearchParams(window.location.search).get("car");
  if(carListingId) return <CarListingPage id={carListingId}/>;
  const carShop = new URLSearchParams(window.location.search).get("cars");
  if(carShop) return <CarShopPage/>;
  if(new URLSearchParams(window.location.search).get("sysmap")==="1") return(
    <div style={{minHeight:"100vh"}} data-theme={document.documentElement.getAttribute("data-theme")||"dark"}>
      <style>{CSS}</style>
      <SystemMapPage onNavigate={null}/>
    </div>
  );
  if(!settingsLoaded) return <div style={{background:"var(--bg)",minHeight:"100vh",display:"flex",alignItems:"center",justifyContent:"center"}}><style>{CSS}</style><div style={{color:"var(--accent)",fontSize:15,fontWeight:600}}>⚙ Loading...</div></div>;
  const wsLoginOnly = !!new URLSearchParams(window.location.search).get("ws_login");
  if(!user) return <LoginPage onLogin={handleLogin} t={t} lang={lang} setLang={changeLang} loadedSettings={getSettings()} langs={availLangs} wsLoginOnly={wsLoginOnly} initialError={sessionExpiredMsg}/>;
  if(!canAccess(user)) return <PaywallPage user={user} onLogout={handleLogout} lang={lang}/>;
  const vehiclesMakeParam = new URLSearchParams(window.location.search).get("vehiclesMake");
  return <MainApp user={user} onLogout={handleLogout} t={t} lang={lang} setLang={changeLang} langs={availLangs} initialVehiclesMake={vehiclesMakeParam}/>;
}

// ═══════════════════════════════════════════════════════════════
// MAIN APP
// ═══════════════════════════════════════════════════════════════
function MainApp({user,onLogout,t,lang,setLang,langs=[],initialVehiclesMake=null}) {
  setCurrentLang(lang); // sync for tSt
  const role = user.role;
  const wsSubRole = user.wsRole || "main"; // workshop sub-role: "main" | "manager" | "estimator" | "controller" | "mechanic"
  // A job controller runs job progress but never sees money, so everywhere else in the app
  // they count as "mechanic" (every price/invoice screen is already closed to that role)
  // and wsController opens the few extra things they may do.
  const wsController = role==="workshop" && wsSubRole==="controller";
  // An estimator works with quotes, orders and payments like a manager, but the reports, pay,
  // car sales, licence and settings pages are closed (wsEstimator).
  const wsEstimator = role==="workshop" && wsSubRole==="estimator";
  const wsRole = wsController ? "mechanic" : wsEstimator ? "manager" : wsSubRole;
  // Admin "acting as" a workshop — lets admin assist a workshop (fix data, create jobs, etc.)
  // as that workshop's main user, without a separate login. Persisted so a page refresh
  // doesn't drop back to the aggregate all-workshops view mid-task.
  const [adminActingAsWsId, setAdminActingAsWsId] = useState(()=>{
    if(role!=="admin") return "";
    try{ return localStorage.getItem("admin_acting_as_ws")||""; }catch{ return ""; }
  });
  const switchActingAsWorkshop=useCallback((id)=>{
    try{ if(id) localStorage.setItem("admin_acting_as_ws",id); else localStorage.removeItem("admin_acting_as_ws"); }catch{}
    setAdminActingAsWsId(id||"");
  },[]);
  // workshop_id scopes all workshop data to this user's own records
  const wsId  = role==="workshop" ? String(user.id) : (role==="admin"&&adminActingAsWsId) ? adminActingAsWsId : null;
  const scrapId = (role==="scrapyard"||role==="scrapyard_admin") ? String(user.id) : null;
  const rentalId = (role==="rental"||role==="rental_admin") ? String(user.id) : null;
  const wsF  = wsId ? `&workshop_id=eq.${wsId}` : ""; // query filter
  const isBranchUser = BRANCH_ROLES.includes(role);
  const isMobileDevice = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || window.innerWidth<768;
  const initTab = initialVehiclesMake&&role==="admin"?"vehicles":role==="customer"?"shop":role==="supplier"?"supplierParts":role==="licence_agent"?"licenceAgentQueue":(role==="car_sales"||role==="carsales_admin")?"carSalesListings":role==="shipper"?"orders":role==="stockman"?"inventory":role==="manager"?"stocktake":role==="workshop"?(wsEstimator||wsController||wsSubRole==="manager"?"wsdash":wsRole==="mechanic"?"workshop":"wsreport"):(role==="scrapyard"||role==="scrapyard_admin")?"sy_dashboard":(role==="rental"||role==="rental_admin")?"rental_dashboard":role==="branch_picker"?"orders":role==="branch_salesman"?"pos":role==="branch_admin"?"requestsKanban":role==="branch_manager"?"requestsKanban":isBranchUser?"inventory":role==="demo"?"inventory":role==="admin"?"requestsKanban":"dashboard";
  const [tab,setTab] = useState(initTab);
  // Remember which menu the user came from, so the WS Report can offer "← Back"
  const prevTabRef = useRef(null), curTabRef = useRef(initTab);
  if(curTabRef.current!==tab){ if(curTabRef.current!=="wsreport") prevTabRef.current=curTabRef.current; curTabRef.current=tab; }
  // Data
  const [pendingFitsCopy,setPendingFitsCopy]=useState(null); // partId to copy fitments from on next new-part save
  const [pendingVehicleIds,setPendingVehicleIds]=useState(null); // vehicle IDs to auto-link on next new-part save
  const [newPartInitialF,setNewPartInitialF]=useState(null); // prefill values for next new part form
  const [pendingCatalogueLink,setPendingCatalogueLink]=useState(null); // {supplier_id,supplier_part_no} to auto-link after new part save
  const [returnToCatalogue,setReturnToCatalogue]=useState(null); // supplier to reopen catalogue when user clicks back
  const [parts,setParts]=useState([]);
  const [orders,setOrders]=useState([]);
  const [customers,setCustomers]=useState([]);
  const [users,setUsers]=useState([]);
  const [logs,setLogs]=useState([]);
  const [logSearch,setLogSearch]=useState("");
  const [loginLogs,setLoginLogs]=useState([]);
  const [adClicks,setAdClicks]=useState([]);
  const [adClicksLoading,setAdClicksLoading]=useState(false);
  const [trialRegs,setTrialRegs]=useState([]);
  const [trialRegsLoading,setTrialRegsLoading]=useState(false);
  const [loginLogsLoading,setLoginLogsLoading]=useState(false);
  const [confirmRefreshLogs,setConfirmRefreshLogs]=useState(false);
  const [selectedMapCountry,setSelectedMapCountry]=useState(null);
  const [selectedMapProvince,setSelectedMapProvince]=useState(null);
  const [provMapZoom,setProvMapZoom]=useState({prov:null,z:1}); // zoom level of the province map, remembered per province
  const [selectedMapCity,setSelectedMapCity]=useState(null);
  const [llCountryFilter,setLlCountryFilter]=useState(null);
  const [adContracts,setAdContracts]=useState([]);
  const [wsRewardMap,setWsRewardMap]=useState({}); // workshop_profiles.id → true once its referrer got the reward (needs referral_rewarded column)
  const [wsGrowthProfiles,setWsGrowthProfiles]=useState([]); // workshop_profiles + trial/referral fields, admin-only, for Workshop Growth dashboard
  const [wsGrowthLoginLogs,setWsGrowthLoginLogs]=useState([]); // full (unlimited) login_logs, workshop role only, for the same dashboard
  const [suppliers,setSuppliers]=useState([]);
  const [supplierParts,setSupplierParts]=useState([]); // self-service catalogue for role:"supplier" logins
  const [licenceAgentQueue,setLicenceAgentQueue]=useState([]); // ws_licence_renewals across ALL workshops, for role:"licence_agent"
  const [licenceAgentWsNames,setLicenceAgentWsNames]=useState({}); // {workshop_id: {name, phone}} lookup for the queue above
  const [carSalesListings,setCarSalesListings]=useState([]); // car_sales_listings, for role:"car_sales"
  const [supplierExistingParts,setSupplierExistingParts]=useState([]); // their parts already in the main inventory
  const [allSupplierParts,setAllSupplierParts]=useState([]); // admin: every supplier's self-added parts (for pricing)
  const [supplierCostUpdates,setSupplierCostUpdates]=useState([]); // admin: existing parts whose supplier just updated their cost
  const [supplierOrders,setSupplierOrders]=useState([]); // orders placed by this supplier's scoped customers
  const [supplierCustomers,setSupplierCustomers]=useState([]); // customers registered through this supplier's ?catalog= link
  const [supplierQueries,setSupplierQueries]=useState([]); // customer_queries against this supplier's own self-added parts
  const [supplierTeam,setSupplierTeam]=useState([]); // users.role='supplier' rows for this supplier — the multi-user team
  const [supplierPartChanges,setSupplierPartChanges]=useState([]); // part_change_log — name/description edits by admin or supplier users
  const [supplierStockLogs,setSupplierStockLogs]=useState([]); // supplier_stock_logs — this supplier's own stock movement ledger
  const [supplierStockTakes,setSupplierStockTakes]=useState([]); // supplier_stock_takes — this supplier's own stock-take headers
  const [supplierStockTakeItems,setSupplierStockTakeItems]=useState([]); // supplier_stock_take_items for the currently-open stock take
  const [supplierBookings,setSupplierBookings]=useState([]); // supplier_bookings — confirmed/invoiced orders + manual bookings, this supplier only
  const [supplierBookingItems,setSupplierBookingItems]=useState([]); // supplier_booking_items for supplierBookings above
  const [supplierPurchaseInvoices,setSupplierPurchaseInvoices]=useState([]); // supplier_purchase_invoices — stock this supplier received onto their own shelf
  const [supplierPurchaseInvoiceItems,setSupplierPurchaseInvoiceItems]=useState([]); // supplier_purchase_invoice_items for supplierPurchaseInvoices above
  const [supplierMarginOptions,setSupplierMarginOptions]=useState(null); // this supplier's own custom quick-margin %s (suppliers.margin_options), null = using shop default
  const [supplierDiscountPct,setSupplierDiscountPct]=useState(0); // % this supplier offers customers scoped to their own ?catalog= link (suppliers.customer_discount_pct)
  const [supplierMaxDiscountPct,setSupplierMaxDiscountPct]=useState(0); // this supplier's own self-set ceiling for their discount (suppliers.max_discount_pct) — scoped to just their catalogue, doesn't touch other suppliers
  const [supplierProfile,setSupplierProfile]=useState({full_name:"",address:"",contact_person:"",phone:"",supplier_types:[]}); // this supplier's own editable company details — same fields as admin's Edit Supplier modal minus the nickname
  const [supplierSearch,setSupplierSearch]=useState("");
  const [supplierOriginFilter,setSupplierOriginFilter]=useState("all");
  const [supplierTypeFilter,setSupplierTypeFilter]=useState([]);
  const [supplierCatalogueFilter,setSupplierCatalogueFilter]=useState(false); // show only suppliers marked is_catalogue_supplier
  const [partSuppliers,setPartSuppliers]=useState([]);
  const [inquiries,setInquiries]=useState([]);
  const [customerQueries,setCustomerQueries]=useState([]);
  const [workshopFeedback,setWorkshopFeedback]=useState([]);
  const [supplierInvoices,setSupplierInvoices]=useState([]);
  const [customerInvoices,setCustomerInvoices]=useState([]);
  const [supplierReturns,setSupplierReturns]=useState([]);
  const [customerReturns,setCustomerReturns]=useState([]);
  const [vehicles,setVehicles]=useState([]);
  const [partFitments,setPartFitments]=useState([]);
  const [ads,setAds]=useState([]);
  // Ads whose linked contract (if any) hasn't expired or been cancelled
  const _today=new Date().toISOString().slice(0,10);
  const liveAds=ads.filter(a=>{
    if(!a.contract_id) return true;
    const c=adContracts.find(x=>String(x.id)===String(a.contract_id));
    if(!c) return true;
    if(c.status==="cancelled") return false;
    if(c.end_date&&c.end_date<_today) return false;
    return true;
  });
  const [payments,setPayments]=useState([]);
  const [rfqSessions,setRfqSessions]=useState([]);
  const [rfqItems,setRfqItems]=useState([]);
  const [rfqQuotes,setRfqQuotes]=useState([]);
  const [stockMoves,setStockMoves]=useState([]);
  const [stockTakes,setStockTakes]=useState([]);
  const [settings,setSettings]=useState(getSettings());
  const [branches,setBranches]=useState([]);
  const [currentBranch,setCurrentBranch]=useState(null); // null = all branches (admin); object = active branch
  const [partRequests,setPartRequests]=useState([]);
  const [vehicleRequests,setVehicleRequests]=useState([]);
  const [branchStock,setBranchStock]=useState([]);
  const [branchStockRequests,setBranchStockRequests]=useState([]);
  const [wsShopRequests,setWsShopRequests]=useState([]);
  const wsShopReqSeenRef=useRef(null);
  const [wsReadyPopup,setWsReadyPopup]=useState(null); // confirmed BSRs to show after invoice save
  // Sync settings state from _settings cache after it loads from DB
  useEffect(()=>{ setSettings({...getSettings()}); },[]);
  const [loading,setLoading]=useState(true);
  const [loadingItems,setLoadingItems]=useState([]);  // per-table timing for loading screen
  const [bgLoading,setBgLoading]=useState(0);         // count of background tables still fetching
  const [partsLoading,setPartsLoading]=useState(false); // true while background-fetching remaining parts pages
  const [cart,setCart]=useState([]);
  // Filters
  const [searchPart,setSearchPart]=useState("");
  const [searchDebounced,setSearchDebounced]=useState("");
  const [filterCat,setFilterCat]=useState("__all__");
  const [filterLow,setFilterLow]=useState(false);
  const [filterPendingReview,setFilterPendingReview]=useState(false);
  const [filterNeedsReview,setFilterNeedsReview]=useState(false);
  const [filterFits,setFilterFits]=useState("__all__"); // __all__ | none | has
  const [filterBranch,setFilterBranch]=useState("__all__"); // __all__ | "main" | branch_id
  const [filterQuantum,setFilterQuantum]=useState(false);
  const [filterInStock,setFilterInStock]=useState(false);
  const [filterNoPhoto,setFilterNoPhoto]=useState(false);
  const [filterSupplier,setFilterSupplier]=useState("__all__");
  const [invVehicleFilterIds,setInvVehicleFilterIds]=useState(null);
  const [invRefreshing,setInvRefreshing]=useState(false);
  const [clearingReview,setClearingReview]=useState(false);
  const [filterHiace,setFilterHiace]=useState(false);
  const [branchMatchedOnly,setBranchMatchedOnly]=useState("matched"); // "matched"|"own"|"all"
  const [invPage,setInvPage]=useState(0);   // inventory page
  const [invSort,setInvSort]=useState("sku"); // "default"|"sku"
  const [invZoom,setInvZoom]=useState(()=>{try{return +localStorage.getItem("inv_zoom")||1;}catch{return 1;}}); // table image/text zoom, 0.7–1.6
  const setInvZoomPersist=useCallback(z=>{setInvZoom(z);try{localStorage.setItem("inv_zoom",String(z));}catch{/* ignore */}},[]);
  const [invReport,setInvReport]=useState(null); // null | "quantum" | "hiace" | "others"
  // Bulk price update — select parts (from the current search/filter results) with
  // a cost already set, then recompute + save price from cost via one markup %.
  const [bulkPriceMode,setBulkPriceMode]=useState(false);
  const [bulkPriceSelected,setBulkPriceSelected]=useState(new Set());
  const [bulkPriceApplying,setBulkPriceApplying]=useState(false);
  const [activePicker,setActivePicker]=useState(null); // {userId, date} — inline expiry date picker in Users table
  const [shopPage,setShopPage]=useState(0); // shop page
  const [shopSort,setShopSort]=useState("sku"); // "default"|"sku"
  const PAGE_SIZE=20;
  const [filterOS,setFilterOS]=useState(role==="shipper"?"__active__":"__all__");
  const [vehicleFilterIds,setVehicleFilterIds]=useState(null);
  const [shopVehicleFilter,setShopVehicleFilter]=useState({make:"",model:""});
  const [shopFilterSel,setShopFilterSel]=useState(null); // {make,model,vehicles[]} — the exact vehicle(s) picked in the Shop's vehicle filter
  const [unlinkArm,setUnlinkArm]=useState(null);         // part id armed for the "click again to unlink" confirmation
  // Part ids linked (via part_fitments) to the vehicle(s) picked in the Shop filter — drives the admin Unlink shortcut.
  const selLinkedPartIds=useMemo(()=>{
    if(!shopFilterSel) return null;
    const vids=new Set(shopFilterSel.vehicles.map(v=>String(v.id)));
    const s=new Set();
    partFitments.forEach(f=>{ if(vids.has(String(f.vehicle_id))) s.add(String(f.part_id)); });
    return s;
  },[shopFilterSel,partFitments]);
  const [jobToOpen,setJobToOpen]=useState(null); // job card the Workshop page should open on arrival (set by Scrapyard Match's "Back to job card")
  const [scrapMatchJobId,setScrapMatchJobId]=useState(null); // job whose car Scrapyard Match should open with (set by the job-card button)
  const [shopReturnTo,setShopReturnTo]=useState(null); // {make,model,search} when the Shop was opened from Vehicle Management — drives the "Back to Vehicles" button
  const [workshopJobFilter,setWorkshopJobFilter]=useState(null); // {label,jobIds} — one-shot nav from Vehicle Management's job-card badge
  const [headerBookInTrigger,setHeaderBookInTrigger]=useState(0); // bumped by the header-strip "Book In Car" button (desktop) to open Workshop's modal
  const [rfqJumpSessionId,setRfqJumpSessionId]=useState(null); // one-shot nav — jump straight into an RFQ session's quotes from a Branch Transfer Request card
  const [stockingInId,setStockingInId]=useState(null); // supplier_invoices.id currently mid-"Stock In" — disables the button so a double-click can't double-apply stock
  const [vehiclesJumpMake,setVehiclesJumpMake]=useState(initialVehiclesMake||null);
  const [vehiclesJumpModel,setVehiclesJumpModel]=useState(null);
  const [vehiclesJumpSearch,setVehiclesJumpSearch]=useState("");
  const [workshopJobs,setWorkshopJobs]=useState([]);
  const [workshopJobItems,setWorkshopJobItems]=useState([]);
  const [workshopInvoices,setWorkshopInvoices]=useState([]);
  const [workshopQuotes,setWorkshopQuotes]=useState([]);
  const [workshopCustomers,setWorkshopCustomers]=useState([]);
  const [workshopVehicles,setWorkshopVehicles]=useState([]);
  const [workshopStock,setWorkshopStock]=useState([]);
  const [workshopServices,setWorkshopServices]=useState([]);
  const [workshopSuppliers,setWorkshopSuppliers]=useState([]);
  const [workshopFriends,setWorkshopFriends]=useState([]); // workshops this workshop has added as quick-pick move targets
  const [wsSupplierRequests,setWsSupplierRequests]=useState([]);
  const [wsSupplierQuotes,  setWsSupplierQuotes]  =useState([]);
  const [wsSupplierInvoices,setWsSupplierInvoices]=useState([]);
  const [wsSupplierInvItems,setWsSupplierInvItems]=useState([]);
  const [wsSupplierPayments,setWsSupplierPayments]=useState([]);
  const [wsSupplierReturns, setWsSupplierReturns] =useState([]);
  const [wsSqReplies,       setWsSqReplies]       =useState([]);
  const [wsPurchaseOrders,  setWsPurchaseOrders]  =useState([]);
  const [wsPoItems,         setWsPoItems]         =useState([]);
  const [wsLicenceRenewals, setWsLicenceRenewals] =useState([]);
  const [wsBookings,        setWsBookings]        =useState([]);
  const [workshopDocuments,setWorkshopDocuments]=useState([]);
  const [workshopProfile,setWorkshopProfile]=useState({});
  // A mechanic starts on "waiting for me" in the full workflow. The profile loads after the first screen, so move there once, unless they already went elsewhere.
  const wsMechHome=role==="workshop"&&wsSubRole==="mechanic"&&isFullFlow(workshopProfile);
  const mechMoved=useRef(false);
  useEffect(()=>{ if(wsMechHome&&!mechMoved.current){ mechMoved.current=true; setTab(p=>p==="workshop"?"wsdash":p); } },[wsMechHome]);
  const [scrapVehicles,setScrapVehicles]=useState([]);
  const [scrapParts,setScrapParts]=useState([]);
  const [syCustomers,setSyCustomers]=useState([]);
  const [syOrders,setSyOrders]=useState([]);
  const [syInvoices,setSyInvoices]=useState([]);
  const [syReturns,setSyReturns]=useState([]);
  const [rentalVehicles,setRentalVehicles]=useState([]);
  const [rentalCustomers,setRentalCustomers]=useState([]);
  const [rentalBookings,setRentalBookings]=useState([]);
  const [rentalProfile,setRentalProfile]=useState({});
  const [allWsProfiles,setAllWsProfiles]=useState([]); // all workshop profiles for admin name lookup
  const [allScrapVehicles,setAllScrapVehicles]=useState([]);
  const [allScrapParts,setAllScrapParts]=useState([]);
  const [allScrapProfiles,setAllScrapProfiles]=useState([]);
  const [showLocationSetup,setShowLocationSetup]=useState(false);
  const [subStatus,setSubStatus]=useState(null); // null | {status,daysLeft,expiresAt}
  const [completedDays,setCompletedDays]=useState(7); // filter completed orders to last N days
  const [searchCust,setSearchCust]=useState("");
  const [searchUser,setSearchUser]=useState("");
  const [inqFilter,setInqFilter]=useState("all");
  const [toast,setToast]=useState(null);
  const [busyMsg,setBusyMsg]=useState(null); // full-screen blocking spinner
  const [lightbox,setLightbox]=useState(null);
  const [poConfirmRemark,setPoConfirmRemark]=useState("");
  const [drawerOpen,setDrawerOpen]=useState(false);
  const [crossBranchSearch,setCrossBranchSearch]=useState("");
  const [showCrossBranch,setShowCrossBranch]=useState(false);
  const [invToolsOpen,setInvToolsOpen]=useState(false);
  const [invFiltersOpen,setInvFiltersOpen]=useState(false);
  const [showSupplierCodes,setShowSupplierCodes]=useState(false);
  const [wsMoreOpen,setWsMoreOpen]=useState(false);
  const [versionTip,setVersionTip]=useState(false);

  // Debounce search input — only filter after 250ms of no typing
  useEffect(()=>{
    const t=setTimeout(()=>{ setSearchDebounced(searchPart); setInvPage(0); },250);
    return()=>clearTimeout(t);
  },[searchPart]);

  // Reset page when filters change
  useEffect(()=>{ setInvPage(0); },[filterCat,filterLow,filterFits,filterQuantum,filterHiace,filterInStock,filterNoPhoto,filterSupplier,filterPendingReview,filterNeedsReview,invVehicleFilterIds]);
  useEffect(()=>{ setShopPage(0); },[searchPart]);
  // Modals
  const [M,setM]=useState({});
  const openM=(k,data)=>setM(p=>({...p,[k]:{open:true,data:data??null}}));
  const closeM=(k)=>setM(p=>({...p,[k]:{open:false,data:null}}));
  const isOpen=(k)=>M[k]?.open===true;
  const mData=(k)=>M[k]?.data??null;

  // ── Record Locking ──────────────────────────────────────────
  const [locks,setLocks]=useState({}); // { "part:123": {locked_by_name, locked_at} }
  const myLocks=useRef(new Set()); // track locks I own so I can release them

  const acquireLock=async(type,id)=>{
    if(!id)return true;
    const lockId=`${type}:${id}`;
    const expires=new Date(Date.now()+5*60*1000).toISOString(); // 5 min
    try{
      // Check if already locked by someone else
      const existing=await api.get("record_locks",`record_type=eq.${type}&record_id=eq.${id}&select=*`);
      if(Array.isArray(existing)&&existing.length>0){
        const lock=existing[0];
        const expired=new Date(lock.expires_at)<new Date();
        if(!expired&&lock.locked_by!==user.username){
          showToast(`🔒 Locked by ${lock.locked_by_name||lock.locked_by}`, "err");
          return false; // blocked
        }
      }
      // Acquire/renew lock
      await api.upsert("record_locks",{
        id:lockId, record_type:type, record_id:String(id),
        locked_by:user.username, locked_by_name:user.name||user.username,
        locked_at:new Date().toISOString(), expires_at:expires
      });
      myLocks.current.add(lockId);
      await refreshLocks();
      return true;
    }catch{ return true; } // fail open — don't block if table missing
  };

  const releaseLock=async(type,id)=>{
    if(!id)return;
    const lockId=`${type}:${id}`;
    try{ await api.delete("record_locks","id",lockId); myLocks.current.delete(lockId); await refreshLocks(); }catch{}
  };

  const refreshLocks=async()=>{
    try{
      const r=await api.get("record_locks","select=*");
      if(Array.isArray(r)){
        const now=new Date();
        const active={};
        r.forEach(l=>{
          if(new Date(l.expires_at)>now&&l.locked_by!==user.username)
            active[`${l.record_type}:${l.record_id}`]=l;
        });
        setLocks(active);
      }
    }catch{}
  };

  const isLocked=(type,id)=>locks[`${type}:${id}`];

  // Refresh locks every 30s and release on unmount
  useEffect(()=>{
    refreshLocks();
    const t=setInterval(refreshLocks,30000);
    return()=>{
      clearInterval(t);
      // Release all my locks on unmount
      myLocks.current.forEach(lockId=>{
        try{ api.delete("record_locks","id",lockId); }catch{}
      });
    };
  },[]);

  const showToast=(msg,type="ok")=>{setToast({msg,type});setTimeout(()=>setToast(null),2800);};

  // Forces a genuinely fresh copy of the app — clears the SWR response cache and the
  // Dexie offline cache, then reloads via a cache-busted URL. A plain location.reload()
  // isn't reliable for this: browsers (mobile especially) can keep serving the old
  // index.html — and therefore the old JS bundle — straight from HTTP cache regardless.
  // Doesn't touch login session or preferences (ap_user/ap_lang/etc.) — this is for
  // "the app looks out of date", not for signing out.
  const clearAppCache=()=>{
    if(!window.confirm("Reload the app with a fresh copy from the server?\n\nAny unsaved changes will be lost.")) return;
    try{ api.cacheClearAll(); }catch{}
    try{ db.tables.forEach(t=>t.clear().catch(()=>{})); }catch{}
    if(window.caches) caches.keys().then(keys=>keys.forEach(k=>caches.delete(k))).catch(()=>{});
    const url=new URL(window.location.href);
    url.searchParams.set("_r",Date.now());
    window.location.replace(url.toString());
  };

  // Alarm: notify admin/manager when new workshop parts requests arrive
  useEffect(()=>{
    if(!["admin","manager","branch_admin","branch_manager"].includes(role)) return;
    const pending=wsShopRequests.filter(r=>r.status==="pending");
    if(wsShopReqSeenRef.current===null){wsShopReqSeenRef.current=new Set(pending.map(r=>r.id));return;}
    const newOnes=pending.filter(r=>!wsShopReqSeenRef.current.has(r.id));
    if(newOnes.length){
      const first=newOnes[0];
      showToast(`📬 Workshop request from ${first.workshop_name||"Workshop"} — ${newOnes.length} new`);
      newOnes.forEach(r=>wsShopReqSeenRef.current.add(r.id));
    }
  },[wsShopRequests]);

  // Demo mode — block all writes, show toast
  const isDemo = user?.role==="demo";
  setDemoMode(isDemo, ()=>showToast("🔒 Demo mode — sign up to save changes","err"));

  // Spare shop mode: scrapyard account that only manages parts, no sales/orders system
  const isSpareShop = (role==="scrapyard"||role==="scrapyard_admin") && !!workshopProfile.spare_shop_mode;

  // Country/province default renewal agent — used only when the workshop hasn't
  // picked their own agent (licence_renewal_agent_name/_phone left blank). A
  // country+province match wins; a country-only entry (blank province) is the
  // fallback for any workshop in that country with no closer match. There is
  // deliberately NO further fallback to settings.licence_renewal_agent_name/
  // phone — that pair is just the "want to become our agent" contact shown to
  // a workshop with no real agent yet, never a stand-in used to actually send
  // renewal requests.
  const eqCi = (a,b) => !!a && !!b && a.trim().toLowerCase()===b.trim().toLowerCase();
  const licenceAgentCandidates = settings.licence_renewal_agents||[];
  const provinceLicenceAgent =
    licenceAgentCandidates.find(a=>eqCi(a.country,workshopProfile.country)&&eqCi(a.province,workshopProfile.province)) ||
    licenceAgentCandidates.find(a=>eqCi(a.country,workshopProfile.country)&&!a.province);

  // For workshop/scrapyard roles: merge their profile over shop settings so logo/name/contacts show correctly
  const wsDisplaySettings = (wsId || scrapId) ? {
    ...settings,
    shop_name:  workshopProfile.name      || settings.shop_name,
    logo_url:   workshopProfile.logo_url  || "",
    logo_data:  workshopProfile.logo_data || "",
    phone:      workshopProfile.phone     || settings.phone,
    whatsapp:   workshopProfile.whatsapp  || settings.whatsapp,
    email:      workshopProfile.email     || settings.email,
    address:    workshopProfile.address   || settings.address,
    vat_number: workshopProfile.vat_number|| settings.vat_number,
    tax_rate:   workshopProfile.tax_rate  ?? settings.tax_rate,
    currency:   workshopProfile.currency  || settings.currency || "ZAR R",
    city:       workshopProfile.city      || "",
    country:    workshopProfile.country   || "",
    licence_renewal_agent_name:  workshopProfile.licence_renewal_agent_name  || provinceLicenceAgent?.name  || "",
    licence_renewal_agent_phone: workshopProfile.licence_renewal_agent_phone || provinceLicenceAgent?.phone || "",
    // The workshop's own saved agent list — lets the renewal-request modal
    // itself offer a per-request override, not just the Workshop Settings default.
    custom_licence_agents: workshopProfile.custom_licence_agents || [],
    // "Want to become our agent" contact — always passed through as-is, kept
    // separate from the operational pair above so it's never mistaken for a
    // working fallback agent.
    licence_agent_recruit_name:  settings.licence_renewal_agent_name  || "",
    licence_agent_recruit_phone: settings.licence_renewal_agent_phone || "",
    whatsapp_country_code: workshopProfile.whatsapp_country_code || settings.whatsapp_country_code || "",
    label_width_mm:  workshopProfile.label_width_mm  || 98,
    label_height_mm: workshopProfile.label_height_mm || 45,
    bank_name:            workshopProfile.bank_name            || "",
    bank_account_holder:  workshopProfile.bank_account_holder  || "",
    bank_account_number:  workshopProfile.bank_account_number  || "",
    bank_branch_code:     workshopProfile.bank_branch_code     || "",
    bank_swift:           workshopProfile.bank_swift           || "",
    bank_reference_note:  workshopProfile.bank_reference_note  || "",
  } : isBranchUser&&currentBranch ? {
    ...settings,
    shop_name: currentBranch.shop_name || currentBranch.name || settings.shop_name,
    logo_url:  currentBranch.logo_url  || "",
    logo_data: currentBranch.logo_data || "",
    phone:     currentBranch.phone     || settings.phone,
    email:     currentBranch.email     || settings.email,
    address:   currentBranch.address   || settings.address,
    currency:  currentBranch.currency  || settings.currency || "ZAR R",
  } : settings;

  // Branch-scoped tax override for the main shop invoice/report flow (not workshop/scrapyard —
  // those use wsDisplaySettings above). Falls back to global settings when the branch has no
  // override, so single-country (South Africa) behavior is unchanged.
  const invoiceSettings = currentBranch ? {
    ...settings,
    tax_rate:   currentBranch.tax_rate ?? settings.tax_rate,
    vat_number: currentBranch.vat_number || settings.vat_number,
  } : settings;

  const _bId=isBranchUser?user.branch_id||null:null; // branch_id for save-side isolation
  const logInv=async(part,before,after,action,reason="")=>{
    await api.upsert("inventory_logs",{part_id:part.id,part_name:part.name,part_sku:part.sku,action,qty_before:before,qty_after:after,changed_by:user.name||user.username,reason,...(_bId?{branch_id:_bId}:{})});
  };

  // Who changed a part's description/name — admin or a supplier user. One row per
  // supplier the part belongs to, so each supplier's "My Stock Records" can show
  // changes made by VelGenius admin as well as by their own users.
  const logPartChange=({partId,sku,name,supplierIds=[],source,field,oldV,newV})=>{
    if(String(oldV??"")===String(newV??"")) return;
    const by=user.name||user.username||"",byRole=user.role==="supplier"?"supplier":"admin";
    [...new Set(supplierIds.filter(Boolean))].forEach(sid=>{
      const row={id:makeId("PCL"),supplier_id:sid,part_id:String(partId),source_type:source,sku:sku||"",item_name:name||"",field,
        old_value:String(oldV??""),new_value:String(newV??""),changed_by:by,changed_by_role:byRole,created_at:new Date().toISOString()};
      Promise.resolve(api.insert("part_change_log",row)).catch(()=>{});
      if(user.role==="supplier"&&String(sid)===String(user.supplier_id)) setSupplierPartChanges(prev=>[row,...prev]); // show instantly in "last edited by"
    });
  };
  // Extra-photo list changes (add / delete / reorder) → one summarised log row.
  const logPhotoChange=({partId,sku,name,supplierIds,source,prevArr,nextArr})=>{
    const a=Array.isArray(prevArr)?prevArr:[],b=Array.isArray(nextArr)?nextArr:[];
    if(JSON.stringify(a)===JSON.stringify(b)) return;
    const nv=b.length>a.length?`${b.length} extra photos (${b.length-a.length} added)`:b.length<a.length?`${b.length} extra photos (${a.length-b.length} deleted)`:`${b.length} extra photos (replaced / reordered)`;
    logPartChange({partId,sku,name,supplierIds,source,field:"photos",oldV:`${a.length} extra photos`,newV:nv});
  };

  const loadAll=useCallback(async()=>{
    // Branch filter prefix — limits fetch to this branch's records for branch users
    const bF=isBranchUser&&user.branch_id?`branch_id=eq.${user.branch_id}&`:"";
    const isSalesman=role==="branch_salesman"; // POS-only role — skip unneeded tables
    const isScopedCustomer=role==="customer"&&!!user.supplier_scope_id; // one-supplier catalogue login
    const isInitial=!firstLoadDoneRef.current;
    if(isInitial){ setLoading(true); setLoadingItems([]); }

    // Supplier portal login — none of the main-shop pipeline below applies (no parts
    // table, no orders/customers/suppliers list, none of the 40-odd background tables).
    // Its own data (supplier_parts) is loaded by a separate dedicated effect. Just pull
    // settings for branding and get the loading screen out of the way.
    if(role==="supplier"){
      const st=await api.get("settings","id=eq.1&select=*");
      if(Array.isArray(st)&&st[0]){ updateSettings(st[0]); setSettings(getSettings()); }
      firstLoadDoneRef.current=true;
      if(isInitial) setLoading(false);
      return;
    }

    // Wrap a get call with per-table timing tracking (initial load only)
    const track=(label,promise)=>{
      if(!isInitial) return promise;
      const t0=Date.now();
      setLoadingItems(prev=>[...prev,{label,status:'loading',ms:null,rows:null}]);
      return promise.then(data=>{
        const ms=Date.now()-t0;
        const rows=Array.isArray(data)?data.length:1;
        const cached=ms<15; // heuristic: <15ms = served from localStorage cache
        setLoadingItems(prev=>prev.map(item=>
          item.label===label?{label,status:cached?'cached':'done',ms,rows}:item
        ));
        return data;
      });
    };

    // Supplier-scoped customer login: skip the whole 44k-row parts pipeline (IndexedDB
    // cache, pagination, background sync — all built for staff needing the full
    // catalogue) and go straight to just this supplier's own parts. Small, one request,
    // no "loading full catalogue" wait. Everything else below (orders/suppliers/settings/
    // branches, setLoading(false)) still runs unconditionally for every role.
    const PARTS_Q="select=*&order=id.asc";
    const SLIM_Q="select=id,price,stock,cost_price&order=id.asc";
    let idbHasData=false, partsFirst=[];
    if(isScopedCustomer){
      // select=* (not just part_id) so supplier_part_no etc. is available for search,
      // same shape the old dedicated scoped-load effect used to fetch separately.
      const links=await api.fresh("part_suppliers",`supplier_id=eq.${user.supplier_scope_id}&select=*`);
      const linksArr=Array.isArray(links)?links:[];
      const ids=linksArr.map(l=>l.part_id);
      const scopedPartsRaw=ids.length?await api.fresh("parts",`id=in.(${ids.join(",")})&select=*`):[];
      // Stock/bin for a catalogue-linked part is this SUPPLIER's own count (part_suppliers.stock/
      // bin_location, kept current by their own stock takes), not the shared parts.stock — same
      // rule the self-added ("own") parts below already follow.
      const scopedParts=(Array.isArray(scopedPartsRaw)?scopedPartsRaw:[]).map(p=>{
        const link=linksArr.find(l=>String(l.part_id)===String(p.id));
        return {...p, stock:link?.stock??0, bin_location:link?.bin_location||""};
      });
      // Priced (live) parts the supplier added themselves via their own portal —
      // merged in alongside the main-catalogue parts admin linked to them. Namespaced
      // "sp_" id keeps these from ever colliding with (or being patched as) a real
      // parts.id — stock for these lives on supplier_parts.stock, not parts.stock.
      const supSelf=await api.fresh("supplier_parts",`supplier_id=eq.${user.supplier_scope_id}&price=not.is.null&select=*`);
      const supRow=await api.fresh("suppliers",`id=eq.${user.supplier_scope_id}&select=code,name`);
      const supCode=(Array.isArray(supRow)&&supRow[0]&&(supRow[0].code||supRow[0].name))||"SUP";
      const selfParts=(Array.isArray(supSelf)?supSelf:[]).map(row=>({
        id:`sp_${row.id}`, sku:`${supCode}-${row.part_code}`, name:row.name, chinese_desc:row.chinese_desc||"",
        category:row.category||"", price:row.price, cost_price:row.cost_price, stock:row.stock??0,
        image_url:row.image_url||"", make:row.make||"", model:row.model||"", year_range:row.year_range||"",
        oe_number:row.oe_number||"", part_condition:row.part_condition||"", grade:row.grade||"", colour:row.colour||"", _isSupplierPart:true, _supplierPartId:row.id,
      }));
      setParts([...(Array.isArray(scopedParts)?scopedParts:[]),...selfParts]);
      setPartSuppliers(Array.isArray(links)?links:[]);
      setPartsLoading(false);
    } else {
      // FAST: load parts from IndexedDB (persists across sessions, handles 44k+ rows)
      const idbParts=await db.parts.toArray().catch(()=>[]);
      idbHasData=idbParts.length>0;

      if(idbHasData){
        setLoadingItems(prev=>[...prev,{label:'parts',status:'cached',ms:1,rows:idbParts.length}]);
        setParts(idbParts);
        partsFirst=idbParts;
      } else {
        // Cold start — fetch first 200 rows only so loading screen clears fast
        const t0p=Date.now();
        setLoadingItems(prev=>[...prev,{label:'parts (first 200)',status:'loading',ms:null,rows:null}]);
        partsFirst=await api.getFirst("parts",PARTS_Q,200);
        const msp=Date.now()-t0p;
        setLoadingItems(prev=>prev.map(i=>i.label==='parts (first 200)'
          ?{label:'parts (first 200)',status:'done',ms:msp,rows:Array.isArray(partsFirst)?partsFirst.length:0}:i));
        setParts(Array.isArray(partsFirst)?partsFirst:[]);
      }
    }

    const [o,s,st,br]=await Promise.all([
      isSalesman ? Promise.resolve([]) : track('orders',    api.get("orders",`${isBranchUser&&user.branch_id?`branch_id=eq.${user.branch_id}&`:""}select=*&order=created_at.desc`)),
      isSalesman ? Promise.resolve([]) : track('suppliers', api.get("suppliers",isBranchUser&&user.branch_id?`or=(branch_id.is.null,branch_id.eq.${user.branch_id})&order=name.asc`:"select=*&order=name.asc")),
      track('settings',  api.get("settings","id=eq.1&select=*")),
      track('branches',  api.get("branches","select=*&order=is_main.desc,name.asc").catch(()=>[])),
    ]);
    setOrders(Array.isArray(o)?o:[]);
    setSuppliers(Array.isArray(s)?s:[]);
    if(Array.isArray(br)&&br.length){
      setBranches(br);
      setCurrentBranch(prev=>{
        // Non-admin users locked to their branch — always sync fresh data so suspend/reactivate takes effect immediately
        if(role!=="admin"&&user.branch_id) return br.find(b=>b.id===user.branch_id)||br.find(b=>b.is_main)||br[0];
        if(prev) return prev; // admin: keep their manual selection
        // admin defaults to main branch (can switch to null for all)
        return br.find(b=>b.is_main)||br[0];
      });
      // On first login, redirect admin to Branches if there are pending registrations
      if(!firstLoadDoneRef.current && role==="admin"){
        const hasPending=br.some(b=>b.status==="pending");
        if(hasPending) setTab("branches");
      }
    }
    firstLoadDoneRef.current=true; // first loadAll() of the session is done — every role, always
    if(Array.isArray(st)&&st[0]){
      updateSettings(st[0]); // update global cache — used by ShopLogo on login page
      setSettings(getSettings());
      // Also refresh categories from DB
      try{ if(st[0].categories){ const c=typeof st[0].categories==="string"?JSON.parse(st[0].categories):st[0].categories; if(Array.isArray(c)&&c.length) updateSettings({categories:st[0].categories}); } }catch{}
    }
    if(isInitial) setLoading(false); // ← show UI immediately after critical data (initial load only)

    // Background sync: full IndexedDB write on cold start AND on login (even with a warm
    // cache) so parts added/edited elsewhere since the last session show up immediately —
    // not just price/stock. Periodic/focus refreshes during the session stay on the cheap
    // slim price-only sync (a full 44k-row reload every 5 min would be too slow/disruptive).
    // Scoped customers already have exactly the rows they need — nothing to sync.
    if(!isScopedCustomer){
      setPartsLoading(true);
      if(!idbHasData){
        // True cold start — partsFirst is already a fresh first-page fetch, keep paginating from it
        api.loadRest("parts",PARTS_Q,partsFirst.length,(extra)=>{
          setParts([...partsFirst,...extra]);
        }).then(async extra=>{
          const full=[...partsFirst,...extra];
          setParts(full);
          try{await db.parts.bulkPut(full);}catch{}
          setPartsLoading(false);
        });
      } else if(isInitial){
        // Warm cache, but this is the first load of the session (post-login) — the cached
        // rows were already painted for a fast screen, but they may be stale, so re-fetch
        // everything from scratch (ignoring cache count) and replace outright.
        api.loadRest("parts",PARTS_Q,0,(extra)=>{
          setParts(extra);
        }).then(async extra=>{
          setParts(extra);
          try{await db.parts.clear(); await db.parts.bulkPut(extra);}catch{}
          setPartsLoading(false);
        });
      } else {
        // Warm, mid-session refresh — slim fetch refreshes price/qty/cost_price only
        api.fresh("parts",SLIM_Q).then(async slim=>{
          if(!Array.isArray(slim)||slim.length===0){setPartsLoading(false);return;}
          const slimMap=new Map(slim.map(r=>[String(r.id),r]));
          setParts(prev=>prev.map(p=>{const s=slimMap.get(String(p.id));return s?{...p,price:s.price,stock:s.stock,cost_price:s.cost_price}:p;}));
          try{await db.parts.toCollection().modify(p=>{const s=slimMap.get(String(p.id));if(s){p.price=s.price;p.stock=s.stock;p.cost_price=s.cost_price;}});}catch{}
          setPartsLoading(false);
        }).catch(()=>setPartsLoading(false));
      }
    }

    // LAZY: load secondary data in background
    // Role-scoped: skip tables the current role will never use
    const needsWs  = !isSalesman&&(role==="admin"||role==="manager"||role==="workshop"||role==="demo");
    const needsScrap = !isSalesman&&(role==="admin"||role==="scrapyard"||role==="scrapyard_admin"||role==="demo");
    const needsAdmin = !isSalesman&&(role==="admin"||role==="demo");
    // FAST: paint workshop Jobs board instantly from IndexedDB cache while fresh data loads in background.
    // Force-bust the localStorage SWR cache for these two tables so the background fetch below
    // always hits the network — jobs get edited from other devices (e.g. phone) and a stale
    // same-device 5-min cache would otherwise mask those changes on reload.
    if(needsWs){
      const [idbJobs,idbJobItems]=await Promise.all([db.workshopJobs.toArray().catch(()=>[]),db.workshopJobItems.toArray().catch(()=>[])]);
      // db.workshopJobs is one shared IndexedDB store for the whole browser/device — it can still
      // hold another workshop's rows from a prior login (or an admin's "acting as" session) here.
      // Filter to this workshop before painting so that stale cache is never shown, even briefly.
      const scopedJobs  = wsId ? idbJobs.filter(j=>String(j.workshop_id)===String(wsId))     : idbJobs;
      const scopedItems = wsId ? idbJobItems.filter(i=>String(i.workshop_id)===String(wsId)) : idbJobItems;
      if(scopedJobs.length) setWorkshopJobs(scopedJobs);
      if(scopedItems.length) setWorkshopJobItems(scopedItems);
      api.cacheInvalidate("workshop_jobs");
      api.cacheInvalidate("workshop_job_items");
    }
    const BG_TABLES=["customers","users","inventory_logs",needsAdmin?"login_logs":null,"inquiries","supplier_invoices","customer_invoices","supplier_returns","customer_returns","vehicles","part_fitments","payments","rfq_sessions","rfq_items","rfq_quotes","stock_moves","stock_takes",needsWs?"workshop_jobs":null,needsWs?"workshop_job_items":null,needsWs?"workshop_invoices":null,needsWs?"workshop_quotes":null,needsWs?"workshop_customers":null,needsWs?"workshop_vehicles":null,"customer_queries",needsWs?"workshop_stock":null,needsWs?"workshop_services":null,needsWs?"workshop_documents":null,needsWs?"workshop_profiles":null,needsWs?"workshop_suppliers":null,needsWs?"ws_supplier_requests":null,needsWs?"ws_supplier_quotes":null,needsWs?"ws_supplier_invoices":null,needsWs?"ws_supplier_invoice_items":null,needsWs?"ws_supplier_payments":null,needsWs?"ws_supplier_returns":null,needsWs?"ws_sq_replies":null,needsWs?"ws_purchase_orders":null,needsWs?"ws_po_items":null,needsWs?"ws_licence_renewals":null,needsWs?"workshop_bookings":null,needsScrap?"scrapyard_vehicles":null,needsScrap?"scrapyard_parts":null,needsScrap?"scrapyard_profiles":null,needsAdmin?"workshop_feedback":null].filter(Boolean);
    setBgLoading(BG_TABLES.length);
    const [c,u,l,ll,inq,si,ci,sr,cr,veh,fit,py,...rest]=await Promise.all([
      api.get("customers","select=*&order=total_spent.desc"),
      isSalesman ? Promise.resolve([]) : api.get("users","select=*&order=id.asc"),
      isSalesman ? Promise.resolve([]) : api.get("inventory_logs",`${bF}select=*&order=created_at.desc&limit=200`),
      needsAdmin ? api.get("login_logs","select=*&order=created_at.desc&limit=200") : Promise.resolve([]),
      isSalesman ? Promise.resolve([]) : api.get("inquiries",`${bF}select=*&order=created_at.desc`),
      isSalesman ? Promise.resolve([]) : api.get("supplier_invoices",`${bF}select=*&order=created_at.desc`),
      api.get("customer_invoices",`${bF}select=*&order=created_at.desc`),
      isSalesman ? Promise.resolve([]) : api.get("supplier_returns",`${bF}select=*&order=created_at.desc`),
      api.get("customer_returns",`${bF}select=*&order=created_at.desc`),
      api.get("vehicles","select=*&order=make.asc,model.asc,year_from.asc").catch(()=>[]),
      api.get("part_fitments","select=*").catch(()=>[]),
      isSalesman ? Promise.resolve([]) : api.get("payments",`${bF}select=*&order=payment_date.desc`).catch(()=>[]),
      api.get("rfq_sessions",`${bF}select=*&order=created_at.desc`).catch(()=>[]),
      api.get("rfq_items","select=*").catch(()=>[]),
      isSalesman ? Promise.resolve([]) : api.get("rfq_quotes","select=*&order=created_at.desc").catch(()=>[]),
      isSalesman ? Promise.resolve([]) : api.get("stock_moves",`${bF}select=*&order=moved_at.desc&limit=200`).catch(()=>[]),
      isSalesman ? Promise.resolve([]) : api.get("stock_takes",`${bF}select=*&order=created_at.desc`).catch(()=>[]),
      needsWs ? api.get("workshop_jobs",`select=*&order=date_in.desc${wsF}`).catch(()=>[]) : Promise.resolve([]),
      needsWs ? api.get("workshop_job_items",`select=*${wsF}`).catch(()=>[]) : Promise.resolve([]),
      needsWs ? api.get("workshop_invoices",`select=*&order=invoice_date.desc${wsF}`).catch(()=>[]) : Promise.resolve([]),
      needsWs ? api.get("workshop_quotes",`select=*&order=quote_date.desc${wsF}`).catch(()=>[]) : Promise.resolve([]),
      needsWs ? api.get("workshop_customers",`select=*&order=name.asc${wsF}`).catch(()=>[]) : Promise.resolve([]),
      needsWs ? api.get("workshop_vehicles",`select=*&order=reg.asc${wsF}`).catch(()=>[]) : Promise.resolve([]),
      (isSalesman||isBranchUser) ? Promise.resolve([]) : api.get("customer_queries","select=*&order=created_at.desc").catch(()=>[]),
      needsWs ? api.get("workshop_stock",`select=*&order=name.asc${wsF}`).catch(()=>[]) : Promise.resolve([]),
      needsWs ? api.get("workshop_services",`select=*&order=name.asc${wsF}`).catch(()=>[]) : Promise.resolve([]),
      needsWs ? api.get("workshop_documents",`select=*&order=uploaded_at.desc${wsF}`).catch(()=>[]) : Promise.resolve([]),
      needsWs ? api.get("workshop_profiles","select=id,name,city,country&order=name.asc").catch(()=>[]) : Promise.resolve([]),
      needsWs ? api.get("workshop_suppliers",`select=*&order=name.asc${wsF}`).catch(()=>[]) : Promise.resolve([]),
      needsWs ? api.get("workshop_friends",`select=*&order=created_at.desc${wsF}`).catch(()=>[]) : Promise.resolve([]),
      needsWs ? api.get("ws_supplier_requests",`select=*&order=sent_at.desc${wsF}`).catch(()=>[]) : Promise.resolve([]),
      needsWs ? api.get("ws_supplier_quotes",`select=*&order=quoted_at.desc${wsF}`).catch(()=>[]) : Promise.resolve([]),
      needsWs ? api.get("ws_supplier_invoices",`select=*&order=invoice_date.desc${wsF}`).catch(()=>[]) : Promise.resolve([]),
      needsWs ? api.get("ws_supplier_invoice_items",`select=*${wsF}`).catch(()=>[]) : Promise.resolve([]),
      needsWs ? api.get("ws_supplier_payments",`select=*&order=payment_date.desc${wsF}`).catch(()=>[]) : Promise.resolve([]),
      needsWs ? api.get("ws_supplier_returns",`select=*&order=return_date.desc${wsF}`).catch(()=>[]) : Promise.resolve([]),
      needsWs ? api.get("ws_sq_replies",`select=*${wsF}`).catch(()=>[]) : Promise.resolve([]),
      needsWs ? api.get("ws_purchase_orders",`select=*&order=created_at.desc${wsF}`).catch(()=>[]) : Promise.resolve([]),
      needsWs ? api.get("ws_po_items",`select=*${wsF}`).catch(()=>[]) : Promise.resolve([]),
      needsWs ? api.get("ws_licence_renewals",`select=*&order=submitted_at.desc${wsF}`).catch(()=>[]) : Promise.resolve([]),
      needsWs ? api.get("workshop_bookings",`select=*&order=created_at.desc${wsF}`).catch(()=>[]) : Promise.resolve([]),
      needsScrap ? api.get("scrapyard_vehicles","select=*&order=created_at.desc").catch(()=>[]) : Promise.resolve([]),
      needsScrap ? api.get("scrapyard_parts","select=*&order=created_at.desc").catch(()=>[]) : Promise.resolve([]),
      needsScrap ? api.get("scrapyard_profiles","select=*&order=id.asc").catch(()=>[]) : Promise.resolve([]),
      needsAdmin ? api.get("workshop_feedback","select=*&order=created_at.desc").catch(()=>[]) : Promise.resolve([]),
    ]);
    setCustomers(Array.isArray(c)?c:[]);
    setUsers(Array.isArray(u)?u:[]);
    setLogs(Array.isArray(l)?l:[]);
    setLoginLogs(Array.isArray(ll)?ll:[]);
    setInquiries(Array.isArray(inq)?inq:[]);
    setSupplierInvoices(Array.isArray(si)?si:[]);
    setCustomerInvoices(Array.isArray(ci)?ci:[]);
    setSupplierReturns(Array.isArray(sr)?sr:[]);
    setCustomerReturns(Array.isArray(cr)?cr:[]);
    setVehicles(Array.isArray(veh)?veh:[]);
    setPartFitments(Array.isArray(fit)?fit:[]);
    setPayments(Array.isArray(py)?py:[]);
    // rest[] order: rest[0]=rfq_sessions, rest[1]=rfq_items, rest[2]=rfq_quotes, rest[3]=stock_moves, rest[4]=stock_takes
    setRfqSessions(Array.isArray(rest[0])?rest[0]:[]);
    setRfqItems(Array.isArray(rest[1])?rest[1]:[]);
    setRfqQuotes(Array.isArray(rest[2])?rest[2]:[]);
    setStockMoves(Array.isArray(rest[3])?rest[3]:[]);
    setStockTakes(Array.isArray(rest[4])?rest[4]:[]);
    setWorkshopJobs(Array.isArray(rest[5])?rest[5]:[]);
    setWorkshopJobItems(Array.isArray(rest[6])?rest[6]:[]);
    if(needsWs){
      const freshJobs=Array.isArray(rest[5])?rest[5]:[];
      const freshItems=Array.isArray(rest[6])?rest[6]:[];
      db.workshopJobs.clear().then(()=>db.workshopJobs.bulkPut(freshJobs)).catch(()=>{});
      db.workshopJobItems.clear().then(()=>db.workshopJobItems.bulkPut(freshItems)).catch(()=>{});
    }
    setWorkshopInvoices(settleInvoices(rest[7]));
    setWorkshopQuotes(Array.isArray(rest[8])?rest[8]:[]);
    setWorkshopCustomers(Array.isArray(rest[9])?rest[9]:[]);
    setWorkshopVehicles(Array.isArray(rest[10])?rest[10]:[]);
    setCustomerQueries(Array.isArray(rest[11])?rest[11]:[]);
    setWorkshopStock(Array.isArray(rest[12])?rest[12]:[]);
    setWorkshopServices(Array.isArray(rest[13])?rest[13]:[]);
    setWorkshopDocuments(Array.isArray(rest[14])?rest[14]:[]);
    setAllWsProfiles(Array.isArray(rest[15])?rest[15]:[]);
    setWorkshopSuppliers(Array.isArray(rest[16])?rest[16]:[]);
    setWorkshopFriends(Array.isArray(rest[17])?rest[17]:[]);
    setWsSupplierRequests(Array.isArray(rest[18])?rest[18]:[]);
    setWsSupplierQuotes(Array.isArray(rest[19])?rest[19]:[]);
    setWsSupplierInvoices(Array.isArray(rest[20])?rest[20]:[]);
    setWsSupplierInvItems(Array.isArray(rest[21])?rest[21]:[]);
    setWsSupplierPayments(Array.isArray(rest[22])?rest[22]:[]);
    setWsSupplierReturns(Array.isArray(rest[23])?rest[23]:[]);
    setWsSqReplies(Array.isArray(rest[24])?rest[24]:[]);
    setWsPurchaseOrders(Array.isArray(rest[25])?rest[25]:[]);
    setWsPoItems(Array.isArray(rest[26])?rest[26]:[]);
    setWsLicenceRenewals(Array.isArray(rest[27])?rest[27]:[]);
    setWsBookings(Array.isArray(rest[28])?rest[28]:[]);
    setAllScrapVehicles(Array.isArray(rest[29])?rest[29]:[]);
    setAllScrapParts(Array.isArray(rest[30])?rest[30]:[]);
    setAllScrapProfiles(Array.isArray(rest[31])?rest[31]:[]);
    setWorkshopFeedback(Array.isArray(rest[32])?rest[32]:[]);
    setBgLoading(0); // all background tables done
    // Ads — load for everyone, fail silently if table doesn't exist yet
    api.get("ads","select=*&order=created_at.desc").catch(()=>[]).then(r=>{if(Array.isArray(r))setAds(r);});
    // Ad clicks — admin only
    if(needsAdmin) api.get("ad_clicks","select=*&order=clicked_at.desc&limit=500").catch(()=>[]).then(r=>{if(Array.isArray(r))setAdClicks(r);});
    if(needsAdmin) api.get("ad_contracts","select=*&order=created_at.desc").catch(()=>[]).then(r=>{if(Array.isArray(r))setAdContracts(r);});
    // Workshop Growth dashboard — separate from allWsProfiles (which other features depend on) so a
    // missing referral_source/referred_by_user_id column (until the SQL below is run) can't break them.
    if(needsAdmin){
      api.get("workshop_profiles","select=id,name,city,country,trial_start,subscription_status,referral_source,referred_by_user_id&order=trial_start.asc").catch(()=>[]).then(r=>{if(Array.isArray(r))setWsGrowthProfiles(r);});
      // Separate query: referral_rewarded only exists after the reward SQL is run — must not break the one above.
      api.get("workshop_profiles","select=id,referral_rewarded&referral_rewarded=eq.true").catch(()=>[]).then(r=>{if(Array.isArray(r))setWsRewardMap(Object.fromEntries(r.map(x=>[x.id,true])));});
      // No &limit= — api.get paginates automatically, unlike the capped Login Logs page query.
      // All roles (not just workshop) — also powers the "Last Login" column on the Users table.
      api.get("login_logs","select=username,created_at,user_role&order=created_at.asc").catch(()=>[]).then(r=>{if(Array.isArray(r))setWsGrowthLoginLogs(r);});
    }

    // Check for overdue auto-RFQs on every app load (runs after state is set)
    if(!isSalesman) setTimeout(()=>checkStaleRfqs(),2000);
    // Part requests: admin sees all, branch users see their own
    if(!isSalesman&&(role==="admin"||isBranchUser)){
      const prF=isBranchUser&&user.branch_id?`branch_id=eq.${user.branch_id}&`:"";
      api.get("part_requests",`${prF}select=*&order=created_at.desc`).catch(()=>[]).then(r=>{if(Array.isArray(r))setPartRequests(r);});
      api.get("vehicle_requests",`${prF}select=*&order=created_at.desc`).catch(()=>[]).then(r=>{if(Array.isArray(r))setVehicleRequests(r);});
    }
    // Branch stock requests: workshop sees own, branch users see both sides (requesting or supplying), admin sees all
    if(!isSalesman){
      const bsrQ=role==="workshop"
        ?`workshop_id=eq.${wsId}&select=*&order=created_at.desc`
        :isBranchUser&&user.branch_id
        ?`or=(requesting_branch_id.eq.${user.branch_id},supplying_branch_id.eq.${user.branch_id})&select=*&order=created_at.desc`
        :"select=*&order=created_at.desc";
      api.get("branch_stock_requests",bsrQ).catch(()=>[]).then(r=>{if(Array.isArray(r))setBranchStockRequests(r);});
    }
    // Branch stock: per-branch qty/price/bin overlay (branch users) + all entries for admin branch filter
    if(isBranchUser&&user.branch_id){
      api.get("branch_stock",`branch_id=eq.${user.branch_id}&select=*`).catch(()=>[]).then(r=>{if(Array.isArray(r))setBranchStock(r);});
    } else if(role==="admin"){
      api.get("branch_stock","select=*").catch(()=>[]).then(r=>{if(Array.isArray(r))setBranchStock(r);});
    }
    // Load workshop profile for workshop role
    if(wsId){
      // Always fresh: a saved copy hid new settings for up to 5 minutes
      const prof=await api.fresh("workshop_profiles",`id=eq.${wsId}&select=*`).catch(()=>[]);
      const p=Array.isArray(prof)&&prof[0]?prof[0]:{};
      setWorkshopProfile(p);
      // Check subscription
      if(p.subscription_expires_at){
        const today=new Date(); today.setHours(0,0,0,0);
        const exp=new Date(p.subscription_expires_at); exp.setHours(0,0,0,0);
        const daysLeft=Math.ceil((exp-today)/(1000*60*60*24));
        const status=p.subscription_status||"trial";
        setSubStatus({status, daysLeft, expiresAt:p.subscription_expires_at, expired:daysLeft<0||(status==="expired")});
      }
      // Prompt for city/country if missing (main role only)
      if(wsRole==="main"&&(!p.city||!p.country)) setShowLocationSetup(true);
    }
    // Load scrapyard profile + data
    if(scrapId){
      const [prof,veh,prt,syC,syO,syI,syR]=await Promise.all([
        api.get("scrapyard_profiles",`id=eq.${scrapId}&select=*`).catch(()=>[]),
        api.get("scrapyard_vehicles",`scrapyard_id=eq.${scrapId}&select=*&order=created_at.desc`).catch(()=>[]),
        api.get("scrapyard_parts",`scrapyard_id=eq.${scrapId}&select=*&order=created_at.desc`).catch(()=>[]),
        api.get("sy_customers",`scrapyard_id=eq.${scrapId}&select=*&order=name.asc`).catch(()=>[]),
        api.get("sy_orders",`scrapyard_id=eq.${scrapId}&select=*&order=created_at.desc`).catch(()=>[]),
        api.get("sy_invoices",`scrapyard_id=eq.${scrapId}&select=*&order=invoice_date.desc`).catch(()=>[]),
        api.get("sy_returns",`scrapyard_id=eq.${scrapId}&select=*&order=return_date.desc`).catch(()=>[]),
      ]);
      const p=Array.isArray(prof)&&prof[0]?prof[0]:{};
      setWorkshopProfile(p);
      if(p.label_width_mm||p.label_height_mm) updateSettings({label_width_mm:p.label_width_mm||98,label_height_mm:p.label_height_mm||45});
      if(p.name) updateSettings({scrapyard_name:p.name});
      setScrapVehicles(Array.isArray(veh)?veh:[]);
      setScrapParts(Array.isArray(prt)?prt:[]);
      setSyCustomers(Array.isArray(syC)?syC:[]);
      setSyOrders(Array.isArray(syO)?syO:[]);
      setSyInvoices(Array.isArray(syI)?syI:[]);
      setSyReturns(Array.isArray(syR)?syR:[]);
    }
    // Load rental profile + data
    if(rentalId){
      const [rProf,rVeh,rCust,rBook]=await Promise.all([
        api.get("rental_profiles",`id=eq.${rentalId}&select=*`).catch(()=>[]),
        api.get("rental_vehicles",`rental_id=eq.${rentalId}&select=*&order=created_at.desc`).catch(()=>[]),
        api.get("rental_customers",`rental_id=eq.${rentalId}&select=*&order=name.asc`).catch(()=>[]),
        api.get("rental_bookings",`rental_id=eq.${rentalId}&select=*&order=created_at.desc`).catch(()=>[]),
      ]);
      const rp=Array.isArray(rProf)&&rProf[0]?rProf[0]:{};
      setRentalProfile(rp);
      setRentalVehicles(Array.isArray(rVeh)?rVeh:[]);
      setRentalCustomers(Array.isArray(rCust)?rCust:[]);
      setRentalBookings(Array.isArray(rBook)?rBook:[]);
    }
    lastLoadRef.current = Date.now();
  },[]);

  // Lazy load part_suppliers — only when inventory or suppliers tab is opened
  const psLoadedRef=useRef(false);
  const [psLoading,setPsLoading]=useState(false);
  const loadPartSuppliers=useCallback(async()=>{
    if(psLoadedRef.current) return;
    setPsLoading(true);
    const data=await api.get("part_suppliers","select=*");
    setPartSuppliers(Array.isArray(data)?data:[]);
    psLoadedRef.current=true;
    setPsLoading(false);
  },[]);
  const reloadPartSuppliers=useCallback(async()=>{
    const data=await api.fresh("part_suppliers","select=*");
    setPartSuppliers(Array.isArray(data)?data:[]);
  },[]);
  useEffect(()=>{
    // Also load on the request pages that offer "Ask Suppliers" — otherwise the
    // matched-supplier badge/filter in that modal has nothing to match against.
    // transferRequests is excluded here on purpose: TransferRequestCard fetches only
    // the part_suppliers rows it actually needs (its own request's items) instead of
    // the full 69k+ row table — that full fetch was the slow part on mobile data.
    if(["inventory","suppliers","pos","partRequests","wsShopRequests","requestsKanban","buyerdesk"].includes(tab)) loadPartSuppliers();
  },[tab,loadPartSuppliers]);

  // Scoped load — always runs fresh (bypassing the SWR cache) whenever the Edit Part modal
  // opens for a specific part, so a stale full-table snapshot from earlier in the session
  // (or a stale localStorage cache entry) can never hide supplier links that were just added.
  // Re-fires whenever the open part changes so switching parts always shows the right data.
  useEffect(()=>{
    const pid=M.editPart?.data?.id;
    if(!pid) return;
    let cancelled=false;
    (async()=>{
      const data=await api.fresh("part_suppliers",`part_id=eq.${pid}&select=*`);
      if(cancelled||!Array.isArray(data)) return;
      setPartSuppliers(prev=>[...prev.filter(ps=>ps.part_id!==pid),...data]);
    })();
    return ()=>{cancelled=true;};
  },[M.editPart?.data?.id]);

  // Supplier portal login — scoped load of just this supplier's own self-service
  // catalogue. Kept as its own small effect (not folded into the big loadAll pipeline)
  // since a supplier login's data needs are completely different from every other role.
  const reloadSupplierParts=useCallback(async()=>{
    if(role!=="supplier"||!user.supplier_id) return;
    const data=await api.fresh("supplier_parts",`supplier_id=eq.${user.supplier_id}&select=*&order=created_at.desc`);
    setSupplierParts(Array.isArray(data)?data:[]);
    api.fresh("suppliers",`id=eq.${user.supplier_id}&select=margin_options,customer_discount_pct,max_discount_pct`).then(r=>{
      const row=Array.isArray(r)&&r[0];
      const opts=row?.margin_options;
      setSupplierMarginOptions(Array.isArray(opts)&&opts.length?opts:null);
      setSupplierDiscountPct(+row?.customer_discount_pct||0);
      setSupplierMaxDiscountPct(+row?.max_discount_pct||0);
    }).catch(()=>{});
    // Separate request (not merged into the one above) so that if full_name/address
    // don't exist yet on an older DB — before the ALTER TABLE for them has been run —
    // that failure can't also blank out the margin/discount fields it's fetched with.
    api.fresh("suppliers",`id=eq.${user.supplier_id}&select=full_name,address,contact_person,phone,supplier_types`).then(r=>{
      const row=Array.isArray(r)&&r[0];
      if(!row) return;
      setSupplierProfile({
        full_name:row.full_name||"", address:row.address||"",
        contact_person:row.contact_person||"", phone:row.phone||"",
        supplier_types:Array.isArray(row.supplier_types)?row.supplier_types:[],
      });
    }).catch(()=>{});
    // Queries customers submitted — either against this supplier's own self-added
    // parts (matched via supplier_part_id) or against any part while browsing this
    // supplier's scoped catalogue, including existing-catalogue parts that have no
    // supplier_part_id of their own (matched via supplier_scope_id, same column
    // orders already use). Merged and de-duped since a self-added part queried
    // through the scoped catalogue could technically match both.
    const partIds=(Array.isArray(data)?data:[]).map(p=>p.id);
    const [qrBySelfPart,qrByScope]=await Promise.all([
      partIds.length?api.fresh("customer_queries",`supplier_part_id=in.(${partIds.join(",")})&select=*&order=created_at.desc`):Promise.resolve([]),
      api.fresh("customer_queries",`supplier_scope_id=eq.${user.supplier_id}&select=*&order=created_at.desc`).catch(()=>[]),
    ]);
    const seenQ=new Set();
    const qr=[...(Array.isArray(qrBySelfPart)?qrBySelfPart:[]),...(Array.isArray(qrByScope)?qrByScope:[])]
      .filter(q=>seenQ.has(q.id)?false:(seenQ.add(q.id),true));
    setSupplierQueries(qr);
    // Parts already in the main inventory that admin has linked to this supplier
    // (via Link Supplier / catalogue import) — shown read-only (name/customer price/
    // stock stay admin-controlled) except for their own cost price, which lives on
    // the part_suppliers link row itself and is fair game for them to keep current.
    const links=await api.fresh("part_suppliers",`supplier_id=eq.${user.supplier_id}&select=*`);
    const linksArr=Array.isArray(links)?links:[];
    const ids=linksArr.map(l=>l.part_id);
    const existingRaw=ids.length?await api.fresh("parts",`id=in.(${ids.join(",")})&select=*`):[];
    const existing=(Array.isArray(existingRaw)?existingRaw:[]).map(p=>{
      const link=linksArr.find(l=>String(l.part_id)===String(p.id));
      return {...p, _linkId:link?.id, _supplierPrice:link?.supplier_price, _suggestedPrice:link?.suggested_price,
        _supplierStock:link?.stock??0, _supplierBinLocation:link?.bin_location||""};
    });
    setSupplierExistingParts(existing);
    // Vehicle fitments — the supplier login skips loadAll() entirely (see loadAll's
    // early return for role==="supplier"), so vehicles/part_fitments are otherwise
    // never loaded here. Reuses the same shared state (and saveFitment/deleteFitment/
    // addSupplierSelfFitment below) as the admin Inventory page's Vehicle Fits tab —
    // fetched for both existing-catalogue parts (part_id) and this supplier's own
    // self-added parts (supplier_part_id) and merged into one list.
    const [vehRows,fitRowsExisting,fitRowsSelf]=await Promise.all([
      api.fresh("vehicles","select=*&order=make.asc,model.asc,year_from.asc").catch(()=>[]),
      ids.length?api.fresh("part_fitments",`part_id=in.(${ids.join(",")})&select=*`).catch(()=>[]):Promise.resolve([]),
      partIds.length?api.fresh("part_fitments",`supplier_part_id=in.(${partIds.join(",")})&select=*`).catch(()=>[]):Promise.resolve([]),
    ]);
    setVehicles(Array.isArray(vehRows)?vehRows:[]);
    setPartFitments([...(Array.isArray(fitRowsExisting)?fitRowsExisting:[]),...(Array.isArray(fitRowsSelf)?fitRowsSelf:[])]);
    // Orders that touch this supplier — either the customer logged in via this
    // supplier's own ?catalog= link (supplier_scope_id), OR a regular shop order
    // contains a line item attributed to this supplier at checkout (partSuppliersId
    // for an existing-catalogue part, or a self-added "sp_" item). No JSONB
    // containment query available here, so this pulls all orders (same unbounded
    // fetch the admin Orders tab already does) and filters client-side — fine at
    // this app's scale.
    const linkIdSet=new Set(linksArr.map(l=>String(l.id)));
    const ownPartIdSet=new Set(partIds.map(String));
    const allOrdersRaw=await api.fresh("orders","select=*&order=created_at.desc");
    const relevantOrders=(Array.isArray(allOrdersRaw)?allOrdersRaw:[]).filter(o=>{
      if(String(o.supplier_scope_id)===String(user.supplier_id)) return true;
      const items=Array.isArray(o.items)?o.items:[];
      return items.some(it=>
        (it.partSuppliersId&&linkIdSet.has(String(it.partSuppliersId)))||
        (String(it.partId||"").startsWith("sp_")&&ownPartIdSet.has(String(it.partId).slice(3)))
      );
    });
    setSupplierOrders(relevantOrders);
    // Customers who registered through this supplier's own ?catalog= link — lets
    // them set an individual discount % per customer (capped by settings.max_customer_discount_pct).
    const custs=await api.fresh("customers",`supplier_scope_id=eq.${user.supplier_id}&select=*&order=name.asc`);
    setSupplierCustomers(Array.isArray(custs)?custs:[]);
    // Team members (other logins for this same supplier). Password column is never pulled.
    {
      let team=await api.fresh("users",`role=eq.supplier&supplier_id=eq.${user.supplier_id}&select=id,username,name,supplier_role&order=id.asc`).catch(()=>null);
      if(!Array.isArray(team)||(team.code||team.message)) team=await api.fresh("users",`role=eq.supplier&supplier_id=eq.${user.supplier_id}&select=id,username,name&order=id.asc`).catch(()=>[]);
      setSupplierTeam(Array.isArray(team)?team:[]);
    }
    // Stock movement ledger + manual/confirmed bookings — this supplier only.
    const [stockLogs,bookings,partChanges]=await Promise.all([
      api.fresh("supplier_stock_logs",`supplier_id=eq.${user.supplier_id}&select=*&order=created_at.desc&limit=300`).catch(()=>[]),
      api.fresh("supplier_bookings",`supplier_id=eq.${user.supplier_id}&select=*&order=created_at.desc`).catch(()=>[]),
      api.fresh("part_change_log",`supplier_id=eq.${user.supplier_id}&select=*&order=created_at.desc&limit=300`).catch(()=>[]),
    ]);
    setSupplierStockLogs(Array.isArray(stockLogs)?stockLogs:[]);
    setSupplierPartChanges(Array.isArray(partChanges)?partChanges:[]);
    const bookingsArr=Array.isArray(bookings)?bookings:[];
    setSupplierBookings(bookingsArr);
    const bookingIds=bookingsArr.map(b=>b.id);
    const bookingItems=bookingIds.length?await api.fresh("supplier_booking_items",`booking_id=in.(${bookingIds.join(",")})&select=*`).catch(()=>[]):[];
    setSupplierBookingItems(Array.isArray(bookingItems)?bookingItems:[]);
    // Stock takes — headers only here; items are loaded on-demand when one is opened
    // (startSupplierStockTake / openSupplierStockTake below), same lazy pattern the
    // main StockTakePage uses.
    const takes=await api.fresh("supplier_stock_takes",`supplier_id=eq.${user.supplier_id}&select=*&order=created_at.desc`).catch(()=>[]);
    setSupplierStockTakes(Array.isArray(takes)?takes:[]);
    // Purchase invoices — stock this supplier received onto their own shelf.
    const purchInvs=await api.fresh("supplier_purchase_invoices",`supplier_id=eq.${user.supplier_id}&select=*&order=created_at.desc`).catch(()=>[]);
    const purchInvsArr=Array.isArray(purchInvs)?purchInvs:[];
    setSupplierPurchaseInvoices(purchInvsArr);
    const purchInvIds=purchInvsArr.map(i=>i.id);
    const purchItems=purchInvIds.length?await api.fresh("supplier_purchase_invoice_items",`invoice_id=in.(${purchInvIds.join(",")})&select=*`).catch(()=>[]):[];
    setSupplierPurchaseInvoiceItems(Array.isArray(purchItems)?purchItems:[]);
  },[role,user.supplier_id]);
  useEffect(()=>{ reloadSupplierParts(); },[reloadSupplierParts]);

  // Licence Renewal Agent: the combined renewal queue across every workshop (not
  // scoped by workshop_id like the workshop's own view of this same table) plus a
  // name lookup so the queue can show which workshop each row belongs to.
  const reloadLicenceAgentQueue=useCallback(async()=>{
    if(role!=="licence_agent") return;
    const data=await api.fresh("ws_licence_renewals","select=*&order=submitted_at.desc").catch(()=>[]);
    const rows=Array.isArray(data)?data:[];
    setLicenceAgentQueue(rows);
    const wsIds=[...new Set(rows.map(r=>r.workshop_id).filter(Boolean))];
    if(wsIds.length){
      // whatsapp/phone included so the agent's contact button on a
      // workshop-submitted renewal messages the WORKSHOP (who has to action
      // it), not the end customer — only a walk-in (no workshop_id) messages
      // the customer's own phone directly.
      const profs=await api.fresh("workshop_profiles",`id=in.(${wsIds.join(",")})&select=id,name,phone,whatsapp`).catch(()=>[]);
      const map={};
      (Array.isArray(profs)?profs:[]).forEach(p=>{ map[p.id]={name:p.name, phone:p.whatsapp||p.phone||""}; });
      setLicenceAgentWsNames(map);
    }
  },[role]);
  useEffect(()=>{ reloadLicenceAgentQueue(); },[reloadLicenceAgentQueue]);

  // Car Sales: trade-in / used car listings, global — not tied to any one workshop.
  const reloadCarSalesListings=useCallback(async()=>{
    if(role!=="car_sales"&&role!=="carsales_admin") return;
    const data=await api.fresh("car_sales_listings","select=*&order=created_at.desc").catch(()=>[]);
    setCarSalesListings(Array.isArray(data)?data:[]);
  },[role]);
  useEffect(()=>{ reloadCarSalesListings(); },[reloadCarSalesListings]);

  // Admin: every supplier's self-added parts, so pending ones can be priced.
  // Small table (each supplier's own additions) — its own effect, same reasoning as above.
  const reloadAllSupplierParts=useCallback(async()=>{
    if(role!=="admin") return;
    const data=await api.fresh("supplier_parts","select=*&order=created_at.desc");
    setAllSupplierParts(Array.isArray(data)?data:[]);
    // Existing-inventory parts where a supplier updated their own cost price via the
    // portal — small, targeted query (not the full 69k-row part_suppliers table).
    const links=await api.fresh("part_suppliers","cost_updated_at=not.is.null&select=*&order=cost_updated_at.desc");
    const linksArr=Array.isArray(links)?links:[];
    const ids=linksArr.map(l=>l.part_id);
    const linkedParts=ids.length?await api.fresh("parts",`id=in.(${ids.join(",")})&select=id,sku,name,price,image_url`):[];
    setSupplierCostUpdates(linksArr.map(l=>({...l,_part:linkedParts.find(p=>String(p.id)===String(l.part_id))})));
  },[role]);
  useEffect(()=>{ reloadAllSupplierParts(); },[reloadAllSupplierParts]);

  // Targeted refresh — fetch only the tables that a mutation actually dirtied.
  // Cuts ~40-table loadAll() down to 1-4 requests per save operation.
  const refreshTables=useCallback(async(...names)=>{
    const bF=isBranchUser&&user.branch_id?`branch_id=eq.${user.branch_id}&`:"";
    const D={
      parts:                    ["select=*&order=id.asc",                                         d=>setParts(Array.isArray(d)?d:[])],
      orders:                   [`${bF}select=*&order=created_at.desc`,                          d=>setOrders(Array.isArray(d)?d:[])],
      suppliers:                [isBranchUser&&user.branch_id?`or=(branch_id.is.null,branch_id.eq.${user.branch_id})&order=name.asc`:"select=*&order=name.asc", d=>setSuppliers(Array.isArray(d)?d:[])],
      customers:                ["select=*&order=total_spent.desc",                               d=>setCustomers(Array.isArray(d)?d:[])],
      users:                    ["select=*&order=id.asc",                                         d=>setUsers(Array.isArray(d)?d:[])],
      inventory_logs:           [`${bF}select=*&order=created_at.desc&limit=200`,                 d=>setLogs(Array.isArray(d)?d:[])],
      inquiries:                [`${bF}select=*&order=created_at.desc`,                           d=>setInquiries(Array.isArray(d)?d:[])],
      supplier_invoices:        [`${bF}select=*&order=created_at.desc`,                           d=>setSupplierInvoices(Array.isArray(d)?d:[])],
      customer_invoices:        [`${bF}select=*&order=created_at.desc`,                           d=>setCustomerInvoices(Array.isArray(d)?d:[])],
      supplier_returns:         [`${bF}select=*&order=created_at.desc`,                           d=>setSupplierReturns(Array.isArray(d)?d:[])],
      customer_returns:         [`${bF}select=*&order=created_at.desc`,                           d=>setCustomerReturns(Array.isArray(d)?d:[])],
      vehicles:                 ["select=*&order=make.asc,model.asc,year_from.asc",               d=>setVehicles(Array.isArray(d)?d:[])],
      part_fitments:            ["select=*",                                                       d=>setPartFitments(Array.isArray(d)?d:[])],
      payments:                 [`${bF}select=*&order=payment_date.desc`,                         d=>setPayments(Array.isArray(d)?d:[])],
      rfq_sessions:             [`${bF}select=*&order=created_at.desc`,                           d=>setRfqSessions(Array.isArray(d)?d:[])],
      rfq_items:                ["select=*",                                                       d=>setRfqItems(Array.isArray(d)?d:[])],
      rfq_quotes:               ["select=*&order=created_at.desc",                                d=>setRfqQuotes(Array.isArray(d)?d:[])],
      stock_moves:              [`${bF}select=*&order=moved_at.desc&limit=200`,                   d=>setStockMoves(Array.isArray(d)?d:[])],
      stock_takes:              ["select=*&order=created_at.desc",                   d=>setStockTakes(Array.isArray(d)?d:[])],
      part_requests:            [isBranchUser&&user.branch_id?`branch_id=eq.${user.branch_id}&select=*&order=created_at.desc`:"select=*&order=created_at.desc", d=>setPartRequests(Array.isArray(d)?d:[])],
      vehicle_requests:         [isBranchUser&&user.branch_id?`branch_id=eq.${user.branch_id}&select=*&order=created_at.desc`:"select=*&order=created_at.desc", d=>setVehicleRequests(Array.isArray(d)?d:[])],
      branch_stock_requests:    [role==="workshop"?`workshop_id=eq.${wsId}&select=*&order=created_at.desc`:isBranchUser&&user.branch_id?`or=(requesting_branch_id.eq.${user.branch_id},supplying_branch_id.eq.${user.branch_id})&select=*&order=created_at.desc`:"select=*&order=created_at.desc", d=>setBranchStockRequests(Array.isArray(d)?d:[])],
      ws_shop_requests:         [role==="workshop"?`workshop_id=eq.${wsId}&select=*&order=created_at.desc`:isBranchUser&&user.branch_id?`branch_id=eq.${user.branch_id}&status=in.(pending,escalated,main_replied,ordered)&select=*&order=created_at.desc`:`status=in.(escalated,main_replied,ordered)&select=*&order=created_at.desc`, d=>setWsShopRequests(Array.isArray(d)?d:[])],
      branch_stock:             [isBranchUser&&user.branch_id?`branch_id=eq.${user.branch_id}&select=*`:"select=*", d=>setBranchStock(Array.isArray(d)?d:[])],
      workshop_jobs:            [`select=*&order=date_in.desc${wsF}`,                d=>{const arr=Array.isArray(d)?d:[]; setWorkshopJobs(arr); db.workshopJobs.clear().then(()=>db.workshopJobs.bulkPut(arr)).catch(()=>{});}],
      workshop_job_items:       [`select=*${wsF}`,                                   d=>{const arr=Array.isArray(d)?d:[]; setWorkshopJobItems(arr); db.workshopJobItems.clear().then(()=>db.workshopJobItems.bulkPut(arr)).catch(()=>{});}],
      workshop_invoices:        [`select=*&order=invoice_date.desc${wsF}`,           d=>setWorkshopInvoices(settleInvoices(d))],
      workshop_quotes:          [`select=*&order=quote_date.desc${wsF}`,             d=>setWorkshopQuotes(Array.isArray(d)?d:[])],
      workshop_customers:       [`select=*&order=name.asc${wsF}`,                    d=>setWorkshopCustomers(Array.isArray(d)?d:[])],
      workshop_vehicles:        [`select=*&order=reg.asc${wsF}`,                     d=>setWorkshopVehicles(Array.isArray(d)?d:[])],
      customer_queries:         [`select=*&order=created_at.desc`, d=>setCustomerQueries(Array.isArray(d)?d:[])],
      workshop_stock:           [`select=*&order=name.asc${wsF}`,                    d=>setWorkshopStock(Array.isArray(d)?d:[])],
      workshop_services:        [`select=*&order=name.asc${wsF}`,                    d=>setWorkshopServices(Array.isArray(d)?d:[])],
      workshop_documents:       [`select=*&order=uploaded_at.desc${wsF}`,            d=>setWorkshopDocuments(Array.isArray(d)?d:[])],
      workshop_suppliers:       [`select=*&order=name.asc${wsF}`,                    d=>setWorkshopSuppliers(Array.isArray(d)?d:[])],
      ws_supplier_requests:     [`select=*&order=sent_at.desc${wsF}`,                d=>setWsSupplierRequests(Array.isArray(d)?d:[])],
      ws_supplier_quotes:       [`select=*&order=quoted_at.desc${wsF}`,              d=>setWsSupplierQuotes(Array.isArray(d)?d:[])],
      ws_supplier_invoices:     [`select=*&order=invoice_date.desc${wsF}`,           d=>setWsSupplierInvoices(Array.isArray(d)?d:[])],
      ws_supplier_invoice_items:[`select=*${wsF}`,                                   d=>setWsSupplierInvItems(Array.isArray(d)?d:[])],
      ws_supplier_payments:     [`select=*&order=payment_date.desc${wsF}`,           d=>setWsSupplierPayments(Array.isArray(d)?d:[])],
      ws_supplier_returns:      [`select=*&order=return_date.desc${wsF}`,            d=>setWsSupplierReturns(Array.isArray(d)?d:[])],
      ws_sq_replies:            [`select=*${wsF}`,                                   d=>setWsSqReplies(Array.isArray(d)?d:[])],
      ws_purchase_orders:       [`select=*&order=created_at.desc${wsF}`,             d=>setWsPurchaseOrders(Array.isArray(d)?d:[])],
      ws_po_items:              [`select=*${wsF}`,                                   d=>setWsPoItems(Array.isArray(d)?d:[])],
      ws_licence_renewals:      [`select=*&order=submitted_at.desc${wsF}`,           d=>setWsLicenceRenewals(Array.isArray(d)?d:[])],
      workshop_bookings:        [`select=*&order=created_at.desc${wsF}`,             d=>setWsBookings(Array.isArray(d)?d:[])],
      workshop_feedback:        ["select=*&order=created_at.desc",                   d=>setWorkshopFeedback(Array.isArray(d)?d:[])],
    };
    await Promise.all(names.map(async name=>{
      const def=D[name]; if(!def) return;
      api.cacheInvalidate(name); // always fetch fresh — never serve stale cache on explicit refresh
      const data=await api.get(name,def[0]).catch(()=>[]);
      def[1](data);
    }));
  },[wsF]); // wsF must be current — stale here meant refreshes after admin "acting as" a workshop used the wrong/frozen scope

  // Silent workshop-only refresh — does NOT set loading=true so WorkshopPage stays mounted.
  // Always hits the network (api.fresh, never api.get's cache) — the manual refresh button
  // exists precisely to pull changes made on another device, which a local SWR cache can't know about.
  const refreshWorkshopData=useCallback(async()=>{
    const [jobs,items,invoices,quotes,wsCustomers,wsVehicles,wsStock,wsServices,wsDocs,wsSupps,wsReqs,wsQts,wsInvs,wsInvItems,wsPayms,wsRets]=await Promise.all([
      api.fresh("workshop_jobs",`select=*&order=date_in.desc${wsF}`).catch(()=>[]),
      api.fresh("workshop_job_items",`select=*${wsF}`).catch(()=>[]),
      api.fresh("workshop_invoices",`select=*&order=invoice_date.desc${wsF}`).catch(()=>[]),
      api.fresh("workshop_quotes",`select=*&order=quote_date.desc${wsF}`).catch(()=>[]),
      api.fresh("workshop_customers",`select=*&order=name.asc${wsF}`).catch(()=>[]),
      api.fresh("workshop_vehicles",`select=*&order=reg.asc${wsF}`).catch(()=>[]),
      api.fresh("workshop_stock",`select=*&order=name.asc${wsF}`).catch(()=>[]),
      api.fresh("workshop_services",`select=*&order=name.asc${wsF}`).catch(()=>[]),
      api.fresh("workshop_documents",`select=*&order=uploaded_at.desc${wsF}`).catch(()=>[]),
      api.fresh("workshop_suppliers",`select=*&order=name.asc${wsF}`).catch(()=>[]),
      api.fresh("ws_supplier_requests",`select=*&order=sent_at.desc${wsF}`).catch(()=>[]),
      api.fresh("ws_supplier_quotes",`select=*&order=quoted_at.desc${wsF}`).catch(()=>[]),
      api.fresh("ws_supplier_invoices",`select=*&order=invoice_date.desc${wsF}`).catch(()=>[]),
      api.fresh("ws_supplier_invoice_items",`select=*${wsF}`).catch(()=>[]),
      api.fresh("ws_supplier_payments",`select=*&order=payment_date.desc${wsF}`).catch(()=>[]),
      api.fresh("ws_supplier_returns",`select=*&order=return_date.desc${wsF}`).catch(()=>[]),
    ]);
    setWorkshopJobs(Array.isArray(jobs)?jobs:[]);
    setWorkshopJobItems(Array.isArray(items)?items:[]);
    db.workshopJobs.clear().then(()=>db.workshopJobs.bulkPut(Array.isArray(jobs)?jobs:[])).catch(()=>{});
    db.workshopJobItems.clear().then(()=>db.workshopJobItems.bulkPut(Array.isArray(items)?items:[])).catch(()=>{});
    setWorkshopInvoices(settleInvoices(invoices));
    setWorkshopQuotes(Array.isArray(quotes)?quotes:[]);
    setWorkshopCustomers(Array.isArray(wsCustomers)?wsCustomers:[]);
    setWorkshopVehicles(Array.isArray(wsVehicles)?wsVehicles:[]);
    setWorkshopStock(Array.isArray(wsStock)?wsStock:[]);
    setWorkshopServices(Array.isArray(wsServices)?wsServices:[]);
    setWorkshopDocuments(Array.isArray(wsDocs)?wsDocs:[]);
    setWorkshopSuppliers(Array.isArray(wsSupps)?wsSupps:[]);
    setWsSupplierRequests(Array.isArray(wsReqs)?wsReqs:[]);
    setWsSupplierQuotes(Array.isArray(wsQts)?wsQts:[]);
    setWsSupplierInvoices(Array.isArray(wsInvs)?wsInvs:[]);
    setWsSupplierInvItems(Array.isArray(wsInvItems)?wsInvItems:[]);
    setWsSupplierPayments(Array.isArray(wsPayms)?wsPayms:[]);
    setWsSupplierReturns(Array.isArray(wsRets)?wsRets:[]);
    const [sqReps,wsPOs,wsPOItems,wsLicRen,wsBk,wsShopReqs]=await Promise.all([
      api.fresh("ws_sq_replies",`select=*${wsF}`).catch(()=>[]),
      api.fresh("ws_purchase_orders",`select=*&order=created_at.desc${wsF}`).catch(()=>[]),
      api.fresh("ws_po_items",`select=*${wsF}`).catch(()=>[]),
      api.fresh("ws_licence_renewals",`select=*&order=submitted_at.desc${wsF}`).catch(()=>[]),
      api.fresh("workshop_bookings",`select=*&order=created_at.desc${wsF}`).catch(()=>[]),
      api.fresh("ws_shop_requests",role==="workshop"?`workshop_id=eq.${wsId}&select=*&order=created_at.desc`:isBranchUser&&user?.branch_id?`branch_id=eq.${user.branch_id}&status=in.(pending,escalated,main_replied,ordered)&select=*&order=created_at.desc`:`status=in.(escalated,main_replied,ordered)&select=*&order=created_at.desc`).catch(()=>[]),
    ]);
    setWsSqReplies(Array.isArray(sqReps)?sqReps:[]);
    setWsPurchaseOrders(Array.isArray(wsPOs)?wsPOs:[]);
    setWsPoItems(Array.isArray(wsPOItems)?wsPOItems:[]);
    setWsLicenceRenewals(Array.isArray(wsLicRen)?wsLicRen:[]);
    setWsBookings(Array.isArray(wsBk)?wsBk:[]);
    setWsShopRequests(Array.isArray(wsShopReqs)?wsShopReqs:[]);
    if(wsId){
      const prof=await api.fresh("workshop_profiles",`id=eq.${wsId}&select=*`).catch(()=>[]);
      setWorkshopProfile(Array.isArray(prof)&&prof[0]?prof[0]:{});
    } else {
      setWorkshopProfile({});
    }
  },[wsF]); // wsF must be current — this is re-run live when admin switches "acting as" workshop

  // Re-pull all workshop-scoped tables whenever admin switches which workshop they're
  // "acting as" (see adminActingAsWsId above). Skipped on mount — loadAll() already used
  // the correct wsF there since adminActingAsWsId is read from localStorage synchronously.
  const actingAsMountRef = useRef(true);
  useEffect(()=>{
    if(role!=="admin") return;
    if(actingAsMountRef.current){ actingAsMountRef.current=false; return; }
    refreshWorkshopData();
  },[adminActingAsWsId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Lean refresh for the Jobs board poll — only the 4 tables that drive what a job card shows
  // (status, item/quote/invoice badges). Deliberately skips the other ~18 workshop tables that
  // refreshWorkshopData covers, so polling every 30s doesn't reintroduce the full-refetch cost.
  const refreshJobsBoard=useCallback(()=>refreshTables("workshop_jobs","workshop_job_items","workshop_quotes","workshop_invoices"),[refreshTables]);
  // Live updates (lib/live.js): read only the jobs that changed and put them in the lists on screen.
  // Starts after the first load, so older saved data can no longer overwrite it.
  const [wsFirstLoadDone,setWsFirstLoadDone]=useState(false);
  useEffect(()=>{ if(!loading&&bgLoading===0) setWsFirstLoadDone(true); },[loading,bgLoading]);
  useLiveJobs(wsFirstLoadDone&&(role==="workshop"||role==="admin")?wsId:null,async(table,jobIds,isStopped)=>{
    if(!jobIds){ await refreshTables(table); return true; }
    const rows=await readJobRows(table,jobIds,wsF);
    if(isStopped()) return true;
    if(!rows) return false;
    const put=(set,dateKey,list=rows)=>set(old=>mergeJobRows(old,list,table,jobIds,dateKey));
    if(table==="workshop_jobs"){
      put(setWorkshopJobs,"date_in");
      const gone=jobIds.filter(id=>!rows.some(r=>String(r.id)===id));
      db.workshopJobs.bulkPut(rows).then(()=>db.workshopJobs.bulkDelete(gone)).catch(()=>{});
    } else if(table==="workshop_job_items"){ put(setWorkshopJobItems); db.workshopJobItems.bulkPut(rows).catch(()=>{}); }
    else if(table==="workshop_quotes") put(setWorkshopQuotes,"quote_date");
    else if(table==="workshop_invoices") put(setWorkshopInvoices,"invoice_date",settleInvoices(rows));
    return true;
  });
  // A tapped phone notice (lib/push.js): open that job, the report or the start page, with fresh data
  useEffect(()=>{
    if(role!=="workshop") return undefined;
    const go=async()=>{
      const kind=wantedNotice()?.page, monthly=kind==="goal"||kind==="debt", report=monthly||kind==="day"||kind==="week"||kind==="month";
      if(report&&!workshopProfile.id) return; // which report is the newest depends on the times in the profile; this runs again once it is here
      const w=takeNotice(); if(!w) return;
      if(report&&wsRole!=="main") return; // somebody else signed in
      await refreshJobsBoard();
      if(document.querySelector(".overlay")&&!window.confirm(tk("pnLeave"))) return;
      if(w.job){ setJobToOpen(w.job); setTab(p=>WS_TAB_IDS.includes(p)?p:"workshop"); }
      else if(report){ setTab("wsreport"); if(monthly) openMonthPage(wsId,kind); else openReadyReport(wsId,workshopProfile,kind); }
      else setTab(initTab);
    };
    go();
    window.addEventListener("ws-notice",go);
    return ()=>window.removeEventListener("ws-notice",go);
  },[role,refreshJobsBoard,workshopProfile,wsRole,wsId,initTab]);
  // liveOnly===true: only what live updates do not cover
  const refreshEstimatorDash=useCallback((liveOnly)=>refreshTables(...(liveOnly===true?[]:["workshop_jobs","workshop_invoices","workshop_quotes"]),"ws_supplier_requests","ws_supplier_quotes","ws_sq_replies","ws_purchase_orders"),[refreshTables]);

  const refreshLoginLogs=useCallback(async()=>{
    setLoginLogsLoading(true);
    try { api.cacheInvalidate("login_logs"); const r=await api.get("login_logs","select=*&order=created_at.desc&limit=200").catch(()=>[]); if(Array.isArray(r))setLoginLogs(r); } finally { setLoginLogsLoading(false); }
  },[]);

  const refreshAdClicks=useCallback(async()=>{
    setAdClicksLoading(true);
    try { const r=await api.get("ad_clicks","select=*&order=clicked_at.desc&limit=500").catch(()=>[]); if(Array.isArray(r))setAdClicks(r); } finally { setAdClicksLoading(false); }
  },[]);

  const refreshScrapyardData=useCallback(async()=>{
    if(!scrapId) return;
    const [veh,prt,syC,syO,syI,syR]=await Promise.all([
      api.get("scrapyard_vehicles",`scrapyard_id=eq.${scrapId}&select=*&order=created_at.desc`).catch(()=>[]),
      api.get("scrapyard_parts",`scrapyard_id=eq.${scrapId}&select=*&order=created_at.desc`).catch(()=>[]),
      api.get("sy_customers",`scrapyard_id=eq.${scrapId}&select=*&order=name.asc`).catch(()=>[]),
      api.get("sy_orders",`scrapyard_id=eq.${scrapId}&select=*&order=created_at.desc`).catch(()=>[]),
      api.get("sy_invoices",`scrapyard_id=eq.${scrapId}&select=*&order=invoice_date.desc`).catch(()=>[]),
      api.get("sy_returns",`scrapyard_id=eq.${scrapId}&select=*&order=return_date.desc`).catch(()=>[]),
    ]);
    setScrapVehicles(Array.isArray(veh)?veh:[]);
    setScrapParts(Array.isArray(prt)?prt:[]);
    setSyCustomers(Array.isArray(syC)?syC:[]);
    setSyOrders(Array.isArray(syO)?syO:[]);
    setSyInvoices(Array.isArray(syI)?syI:[]);
    setSyReturns(Array.isArray(syR)?syR:[]);
  },[scrapId]);

  const refreshRentalData=useCallback(async()=>{
    if(!rentalId) return;
    const [veh,cust,book]=await Promise.all([
      api.get("rental_vehicles",`rental_id=eq.${rentalId}&select=*&order=created_at.desc`).catch(()=>[]),
      api.get("rental_customers",`rental_id=eq.${rentalId}&select=*&order=name.asc`).catch(()=>[]),
      api.get("rental_bookings",`rental_id=eq.${rentalId}&select=*&order=created_at.desc`).catch(()=>[]),
    ]);
    setRentalVehicles(Array.isArray(veh)?veh:[]);
    setRentalCustomers(Array.isArray(cust)?cust:[]);
    setRentalBookings(Array.isArray(book)?book:[]);
  },[rentalId]);

  const saveRentalProfile=useCallback(async(data)=>{
    if(!rentalId) return;
    const payload={...data,id:rentalId};
    const existing=await api.get("rental_profiles",`id=eq.${rentalId}&select=id`).catch(()=>[]);
    const res=(Array.isArray(existing)&&existing.length>0)
      ? await api.patch("rental_profiles","id",rentalId,payload)
      : await api.insert("rental_profiles",payload);
    if(res&&!Array.isArray(res)&&res.message){ showToast(`❌ Save failed: ${res.message}`,"err"); return; }
    setRentalProfile(p=>({...p,...data}));
    showToast("Profile saved");
  },[rentalId]);

  // Sync Apps Script URL to window whenever settings changes
  useEffect(()=>{
    window._APPS_SCRIPT_URL    = settings?.apps_script_url    || "";
    window._VEHICLE_SCRIPT_URL = settings?.vehicle_script_url || "";
  },[settings?.apps_script_url, settings?.vehicle_script_url]);

  // Track if any modal is open — pause refresh when busy
  // Use a ref to track modal state — avoids stale closure problem
  const modalOpenRef = useRef(false);
  useEffect(()=>{
    modalOpenRef.current = Object.values(M).some(v=>v?.open===true);
  },[M]);

  // Track last user interaction time
  const lastActivityRef = useRef(Date.now());
  const lastLoadRef = useRef(0); // timestamp of last full loadAll — used to skip redundant focus refreshes
  const firstLoadDoneRef = useRef(false); // true after initial loadAll — prevents repeat auto-redirects
  // Track current tab — pause refresh during stock count
  const tabRef = useRef(tab);
  useEffect(()=>{ tabRef.current = tab; },[tab]);
  // Latest modal/search state for the (mount-once) back-button handler below — it would otherwise read stale values.
  const mRef = useRef(M); mRef.current = M;
  const searchPartRef = useRef(searchPart); searchPartRef.current = searchPart;
  useEffect(()=>{ if(tab!=="shop") setShopReturnTo(null); },[tab]); // the "Back to Vehicle Management" button only lives while the Shop it was opened into is showing

  const isBusy = () =>
    modalOpenRef.current ||
    tabRef.current === "stocktake" ||   // always pause when on stock take
    tabRef.current === "stockmove" ||   // always pause when on stock move
    tabRef.current === "picking" ||     // always pause when picking orders
    tabRef.current === "vehicles" ||    // always pause when managing vehicles
    tabRef.current === "workshop" ||    // always pause on workshop
    tabRef.current === "wssuppliers" || // always pause on suppliers sub-tab
    tabRef.current === "sy_vehicles" || // always pause on scrapyard
    tabRef.current === "sy_parts" ||
    tabRef.current === "wscustomers" ||
    tabRef.current === "wsquotations" ||
    tabRef.current === "wsinvoices" ||
    tabRef.current === "wspayments" ||
    tabRef.current === "wssuporders" ||
    tabRef.current === "wsstatement" ||
    tabRef.current === "wsreport" ||
    tabRef.current === "suppliers" ||   // always pause on suppliers
    tabRef.current === "pos" ||         // manual refresh only on POS
    tabRef.current === "shop" ||        // manual refresh only on shop
    tabRef.current === "inventory" ||   // manual refresh only on inventory
    tabRef.current === "partPhotos" ||  // always pause — auto-refresh mid-upload interrupts photo capture
    tabRef.current === "vehicleRequests" || // always pause on vehicle requests
    tabRef.current === "settings" ||    // always pause on settings page
    tabRef.current === "wsprofile" ||   // always pause on workshop profile/settings
    (Date.now() - lastActivityRef.current) < 8000;

  useEffect(()=>{
    loadAll();

    // Mark user active on any interaction
    const onActivity = () => { lastActivityRef.current = Date.now(); };
    ["mousedown","keydown","touchstart","input","scroll"].forEach(e=>
      document.addEventListener(e, onActivity, {passive:true})
    );

    // Auto-refresh every 5 minutes — only when user is idle AND no modal open
    const interval = setInterval(()=>{
      if(isBusy()) return;
      loadAll();
    }, 300000);

    // On tab/window focus — skip if last full load was less than 5 minutes ago
    const onFocus = () => {
      if(isBusy()) return;
      if(Date.now()-lastLoadRef.current < 300000) return;
      loadAll();
    };
    window.addEventListener("focus", onFocus);

    // On visibility change (phone wake, alt+tab back) — same 5-minute gate
    const onVisible = () => {
      if(document.visibilityState==="visible" && !isBusy() && Date.now()-lastLoadRef.current >= 300000) loadAll();
    };
    document.addEventListener("visibilitychange", onVisible);

    // ── Back button trap (mobile) ──────────────────────────────
    // Push a dummy history entry so back button doesn't close the app
    // Instead: close modal → clear search → go to dashboard
    window.history.pushState({app:true}, "");
    const onPopState = (e) => {
      // Always push again to keep trapping
      window.history.pushState({app:true}, "");
      // Priority: close modal first, then clear search, then go to dashboard
      const anyOpen = Object.values(mRef.current).some(v=>v?.open===true);
      if(anyOpen){
        setM({}); // close all modals
      } else if(searchPartRef.current){
        setSearchPart("");
      } else if(tabRef.current !== initTab){
        setTab(initTab); // each role's own home tab (not "dashboard", which many roles can't open → blank page)
      }
      // else: already on home tab — do nothing (don't exit)
    };
    window.addEventListener("popstate", onPopState);

    return ()=>{
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("popstate", onPopState);
      ["mousedown","keydown","touchstart","input","scroll"].forEach(e=>
        document.removeEventListener(e, onActivity)
      );
    };
  },[]);

  // Requests board — poll for incoming workshop/branch requests every 20s while open.
  // These queries are branch-scoped (cheap), unlike the 5-minute full loadAll() above.
  useEffect(()=>{
    if(tab!=="requestsKanban") return;
    const poll=setInterval(()=>{
      refreshTables("ws_shop_requests","branch_stock_requests","vehicle_requests","part_requests");
    },20000);
    return ()=>clearInterval(poll);
  },[tab,refreshTables]);

  // Discount % a supplier can offer customers scoped to their own catalogue
  // (registered through their ?catalog= link) — applied at display time (Shop,
  // Checkout) and baked into the order total at checkout, but never mutates a
  // cart item's own .price, so the stock/price-recheck in placeOrder below still
  // compares against the real un-discounted price from the parts table.
  // This customer's own individual override (customers.discount_pct, set by the
  // supplier in their "My Customers" list) wins if set; otherwise falls back to
  // the supplier's blanket default (suppliers.customer_discount_pct). Note this
  // only reflects what was true at login — a discount changed mid-session won't
  // show until the customer logs in again.
  const customerDiscountPct=(role==="customer"&&user.supplier_scope_id)
    ? (user.discount_pct!=null ? +user.discount_pct : (+(suppliers.find(s=>String(s.id)===String(user.supplier_scope_id))?.customer_discount_pct)||0))
    : 0;
  // Scoped-supplier customer login (see isScopedCustomer in loadAll) — a zero-stock
  // part for these customers skips the in-app query form entirely and goes straight
  // to WhatsApp with this supplier, since a reseller wants a live-in-chat answer, not
  // a query sitting in the supplier's inbox.
  const scopedSupplier=(role==="customer"&&user.supplier_scope_id)
    ? suppliers.find(s=>String(s.id)===String(user.supplier_scope_id))
    : null;
  const discountPrice=(price)=>customerDiscountPct>0?Math.round((+price||0)*(1-customerDiscountPct/100)*100)/100:(+price||0);

  // Cart
  const addToCart=(part)=>{setCart(p=>{const ex=p.find(i=>i.id===part.id);return ex?p.map(i=>i.id===part.id?{...i,qty:i.qty+1}:i):[...p,{...part,qty:1}];});showToast(`Added: ${part.name}`);};
  const removeFromCart=(id)=>setCart(p=>p.filter(i=>i.id!==id));
  const qtyCart=(id,qty)=>{if(qty<1)return;setCart(p=>p.map(i=>i.id===id?{...i,qty}:i));};
  const cartTotal=cart.reduce((s,i)=>s+i.price*i.qty,0);
  const cartDiscountedTotal=discountPrice(cartTotal);
  const cartSaved=cartTotal-cartDiscountedTotal;
  const cartCount=cart.reduce((s,i)=>s+i.qty,0);

  // Orders
  const placeOrder=async(form)=>{
    if(!form.name||!form.phone){showToast("Fill name & phone","err");return;}

    // Check latest stock & price before confirming — supplier-portal cart items live in
    // supplier_parts (real numeric id kept as _supplierPartId), not parts, so they're
    // checked separately rather than joined into one id=in.(...) query against parts.
    const realIds=cart.filter(i=>!i._isSupplierPart).map(i=>i.id);
    const supIds=cart.filter(i=>i._isSupplierPart).map(i=>i._supplierPartId);
    const [freshParts,freshSupParts,supplierLinks]=await Promise.all([
      realIds.length?api.getFirst("parts",`id=in.(${realIds.join(",")})&select=id,name,price,stock`,500):Promise.resolve([]),
      supIds.length?api.fresh("supplier_parts",`id=in.(${supIds.join(",")})&select=id,price,stock`):Promise.resolve([]),
      // A catalogue part fulfilled by exactly one supplier draws its availability from
      // that supplier's own count (part_suppliers.stock), not the shared parts.stock —
      // same rule the supplier's own scoped catalogue view already follows. A part with
      // multiple suppliers still falls back to parts.stock, since choosing which
      // supplier a multi-supplier purchase draws from is a checkout-UI question of its
      // own, not solved here.
      realIds.length?api.get("part_suppliers",`part_id=in.(${realIds.join(",")})&select=id,part_id,supplier_id,stock`):Promise.resolve([]),
    ]);
    const linksByPart={};
    for(const l of (Array.isArray(supplierLinks)?supplierLinks:[])) (linksByPart[l.part_id]=linksByPart[l.part_id]||[]).push(l);
    // Sync the just-fetched real stock/price back into the catalogue so the part's
    // card stops showing the stale number this check just caught — independent of
    // whether checkout itself succeeds this attempt.
    if(Array.isArray(freshParts)&&freshParts.length) setParts(prev=>prev.map(p=>{const fp=freshParts.find(f=>String(f.id)===String(p.id));return fp?{...p,stock:fp.stock,price:fp.price}:p;}));
    if(Array.isArray(freshSupParts)&&freshSupParts.length) setSupplierParts(prev=>prev.map(p=>{const fp=freshSupParts.find(f=>String(f.id)===String(p.id));return fp?{...p,stock:fp.stock,price:fp.price}:p;}));
    {
      const stockIssues=[];
      const priceChanges=[];
      for(const item of cart){
        const fp=item._isSupplierPart
          ?(Array.isArray(freshSupParts)?freshSupParts.find(p=>String(p.id)===String(item._supplierPartId)):null)
          :(Array.isArray(freshParts)?freshParts.find(p=>String(p.id)===String(item.id)):null);
        if(!fp) continue;
        const singleLink=!item._isSupplierPart&&linksByPart[item.id]?.length===1?linksByPart[item.id][0]:null;
        const availableStock=singleLink?(singleLink.stock??0):(fp.stock??0);
        if(availableStock<item.qty) stockIssues.push({id:item.id,name:item.name,available:availableStock});
        else if(fp.price!==item.price) priceChanges.push({id:item.id,newPrice:fp.price,name:item.name,oldPrice:item.price});
      }
      if(stockIssues.length>0){
        // Correct the cart to what's actually available (drop to 0, clamp otherwise) so
        // the customer isn't stuck retrying "Place Order" against the same stale stock —
        // matches the priceChanges handling just below, which already does this for price.
        setCart(prev=>prev
          .filter(i=>!stockIssues.some(s=>String(s.id)===String(i.id)&&s.available===0))
          .map(i=>{const iss=stockIssues.find(s=>String(s.id)===String(i.id));return iss?{...i,qty:iss.available}:i;}));
        showToast(`Cart updated — not enough stock: ${stockIssues.map(s=>`${s.name} (only ${s.available} left)`).join("; ")}`,"err");
        return;
      }
      if(priceChanges.length>0){
        setCart(prev=>prev.map(i=>{const ch=priceChanges.find(c=>String(c.id)===String(i.id));return ch?{...i,price:ch.newPrice}:i;}));
        showToast(`Prices updated — please review and confirm`,"err");
        return;
      }
    }

    const oid=makeId("ORD");
    // linksByPart (built above, alongside the stock check) also drives which items get
    // partSuppliersId stamped on — this is what routes fulfillment to the supplier's own
    // stock instead of parts.stock (see updateOrderStatus).
    // Item price is the discounted unit price actually charged; orig_price/discount_pct
    // kept alongside for an audit trail even after the supplier changes their %. total/
    // discount_total on the order likewise reflect what was actually charged, not the
    // pre-discount cartTotal (that's what customers.total_spent should track too).
    const orderObj={id:oid,customer_name:form.name,customer_phone:form.phone,customer_email:form.email||"",date:today(),status:"Processing",
      items:cart.map(i=>{
        const base={partId:i.id,sku:i.sku||"",qty:i.qty,name:nameWithTags(i.name,i),...(i.part_condition?{part_condition:i.part_condition}:{}),...(i.grade?{grade:i.grade}:{}),...(i.colour?{colour:i.colour}:{}),price:discountPrice(i.price),...(customerDiscountPct>0?{orig_price:i.price,discount_pct:customerDiscountPct}:{})};
        if(i._isSupplierPart) return base; // already identifiable via the "sp_" id prefix
        const links=linksByPart[i.id];
        return links?.length===1 ? {...base,partSuppliersId:links[0].id,supplierId:links[0].supplier_id} : base;
      }),
      total:cartDiscountedTotal,discount_total:cartSaved||0,branch_id:currentBranch?.id||null,supplier_scope_id:user.supplier_scope_id||null};
    await api.upsert("orders",orderObj);
    // NO stock deduction on order — stock deducted when shipper sets 待出貨
    const ex=customers.find(c=>c.phone===form.phone);
    if(ex) await api.patch("customers","phone",form.phone,{orders:ex.orders+1,total_spent:ex.total_spent+cartDiscountedTotal});
    else await api.upsert("customers",{name:form.name,phone:form.phone,email:form.email||"",address:form.address||"",orders:1,total_spent:cartDiscountedTotal,branch_id:currentBranch?.id||null});
    await refreshTables("orders","customers");setCart([]);closeM("checkout");
    openM("orderConfirm",{order:orderObj,phone:form.phone,email:form.email||""});
    setTab(role==="customer"?"myorders":"orders");
  };

  // A line item attributed to a supplier (either partSuppliersId for a catalogue
  // part, or the "sp_" id prefix for a self-added one) owns its own stock — the
  // supplier deducts it themselves via confirmSupplierOrderItem, never this admin
  // fulfillment step. Skipping here (rather than falling through to a no-op
  // parts.find() miss) also fixes the old bug where self-added items were silently
  // never deducted anywhere at all.
  const isSupplierOwnedItem=(item)=>!!item.partSuppliersId||String(item.partId||"").startsWith("sp_");

  const updateOrderStatus=async(id,ns)=>{
    const o=orders.find(o=>o.id===id);if(!o)return;
    const prev=o.status;

    // 處理中 → 待出貨 : DEDUCT stock (picker confirmed items)
    if(prev!=="Ready to Ship"&&ns==="Ready to Ship"&&Array.isArray(o.items)){
      for(const item of o.items){
        if(isSupplierOwnedItem(item)) continue;
        const p=parts.find(p=>p.id===item.partId);
        if(p){const ns2=Math.max(0,p.stock-item.qty);await api.patch("parts","id",item.partId,{stock:ns2});await logInv(p,p.stock,ns2,"Picked",id);await checkAutoReorder(item.partId,ns2);}
        // Branch: also deduct branch_stock and check branch reorder
        if(_bId){
          const bs=branchStock.find(b=>String(b.branch_id)===String(_bId)&&String(b.part_id)===String(item.partId));
          if(bs?.id){const nbq=Math.max(0,(+bs.stock||0)-item.qty);await api.patch("branch_stock","id",bs.id,{stock:nbq,updated_at:new Date().toISOString()});await checkAutoReorder(item.partId,nbq,_bId);}
        }
      }
      showToast("✅ Stock deducted — ready to ship");
    }
    // → 已取消 : RESTORE stock (only if was already deducted i.e. was 待出貨 or 已完成)
    else if(ns==="Cancelled"&&(prev==="Ready to Ship"||prev==="Completed")&&Array.isArray(o.items)){
      for(const item of o.items){
        if(isSupplierOwnedItem(item)) continue;
        const p=parts.find(p=>p.id===item.partId);
        if(p){await api.patch("parts","id",item.partId,{stock:p.stock+item.qty});await logInv(p,p.stock,p.stock+item.qty,"Cancel Restore",id);}
      }
      showToast("Cancelled — stock restored","err");
    }
    // 已取消 → restore back to active (re-deduct)
    else if(prev==="Cancelled"&&ns==="Ready to Ship"&&Array.isArray(o.items)){
      for(const item of o.items){
        if(isSupplierOwnedItem(item)) continue;
        const p=parts.find(p=>p.id===item.partId);
        if(p){const ns2=Math.max(0,p.stock-item.qty);await api.patch("parts","id",item.partId,{stock:ns2});await logInv(p,p.stock,ns2,"Re-Picked",id);await checkAutoReorder(item.partId,ns2);}
        if(_bId){
          const bs=branchStock.find(b=>String(b.branch_id)===String(_bId)&&String(b.part_id)===String(item.partId));
          if(bs?.id){const nbq=Math.max(0,(+bs.stock||0)-item.qty);await api.patch("branch_stock","id",bs.id,{stock:nbq,updated_at:new Date().toISOString()});await checkAutoReorder(item.partId,nbq,_bId);}
        }
      }
      showToast("Order restored & stock deducted");
    }
    else showToast("Status updated");

    await api.patch("orders","id",id,{status:ns});await refreshTables("orders","parts","inventory_logs");
  };

  // Admin-only: delete an order straight from the Picking queue. Only ever offered while
  // the order is still "Processing" — no stock has been deducted yet at that point (stock
  // deduction happens on the Processing → Ready to Ship transition above), so there's
  // nothing to restore.
  const deletePickingOrder=async(id)=>{
    await api.delete("orders","id",id);
    await refreshTables("orders");
    showToast("Order deleted","err");
  };

  // Lightweight photo-only save for PartPhotoCapturePage — no modal/lock machinery needed
  const savePartPhotos=async(partId,patch)=>{
    patch={...patch,photos_updated_at:new Date().toISOString(),photos_updated_by:user.name||user.username||""};
    const result=await api.patch("parts","id",partId,patch);
    if(!Array.isArray(result)){ showToast(`Save failed: ${result?.message||"Unknown error"}`,"err"); return; }
    setParts(prev=>prev.map(p=>String(p.id)===String(partId)?{...p,...patch}:p));
    const updated=result[0];
    if(updated) db.parts.put(updated).catch(()=>{});
  };

  // Generic single-field save for PartPhotoCapturePage (e.g. bin_location) — no photo attribution stamp
  const savePartField=async(partId,field,value)=>{
    const result=await api.patch("parts","id",partId,{[field]:value});
    if(!Array.isArray(result)){ showToast(`Save failed: ${result?.message||"Unknown error"}`,"err"); return; }
    setParts(prev=>prev.map(p=>String(p.id)===String(partId)?{...p,[field]:value}:p));
    const updated=result[0];
    if(updated) db.parts.put(updated).catch(()=>{});
  };

  // Parts
  const savePart=async(data, keepOpen=false)=>{
    const ep=mData("editPart");
    if(ep?.id){
      const d2={...data,image_url:toSaveUrl(data.image_url)};
      // Stamped only when the price actually changes (not on every edit) so the
      // supplier portal's "price updated" badge is specific to price, not noise.
      // _origPrice (set when this edit was opened with a pre-filled suggested price,
      // e.g. from a supplier cost-update review) is the true old value to compare
      // against — ep.price itself would already equal the suggestion in that case.
      const origPrice=ep._origPrice??ep.price;
      const origCostPrice=ep._origCostPrice??ep.cost_price;
      if(+origPrice!==+d2.price) d2.price_updated_at=new Date().toISOString();
      setBusyMsg(`Saving ${d2.sku||ep.sku||"part"}…`);
      const result=await api.patch("parts","id",ep.id,d2).finally(()=>setBusyMsg(null));
      if(!Array.isArray(result)){
        showToast(`Save failed: ${result?.message||"Unknown error"}`,"err");
        return false;
      }
      if(result.length===0){
        showToast("Part not found — could not save","err");
        return false;
      }
      if(ep.stock!==d2.stock)await logInv({...ep,...d2},ep.stock,d2.stock,"Edit Part","Admin edit");
      {
        const sids=partSuppliers.filter(ps=>String(ps.part_id)===String(ep.id)).map(ps=>ps.supplier_id);
        if(sids.length){
          for(const field of ["name","chinese_desc","image_url"]) logPartChange({partId:ep.id,sku:d2.sku||ep.sku,name:d2.name||ep.name,supplierIds:sids,source:"catalogue",field,oldV:ep[field],newV:d2[field]});
          logPhotoChange({partId:ep.id,sku:d2.sku||ep.sku,name:d2.name||ep.name,supplierIds:sids,source:"catalogue",prevArr:ep.photos,nextArr:d2.photos});
        }
      }
      if(+origPrice!==+d2.price||+origCostPrice!==+d2.cost_price){
        api.insert("part_price_history",{part_id:ep.id,sku:d2.sku||ep.sku,old_price:origPrice||null,new_price:d2.price||null,
          old_cost_price:origCostPrice||null,new_cost_price:d2.cost_price||null,source:"admin_edit",changed_by:user.name||user.username||""}).catch(()=>{});
      }
      if(ep._dismissCostUpdateLinkId) dismissSupplierCostUpdate(ep._dismissCostUpdateLinkId);
      // Auto-fill the linked supplier's own cost (part_suppliers.supplier_price) to
      // match, when there's exactly one linked supplier and they haven't entered
      // their own value yet via their portal — a convenience default only, never
      // overwriting a supplier-entered price (that stays theirs to manage).
      if(+origCostPrice!==+d2.cost_price&&+d2.cost_price>0){
        const links=partSuppliers.filter(ps=>String(ps.part_id)===String(ep.id));
        if(links.length===1&&(links[0].supplier_price==null||links[0].supplier_price==="")){
          api.patch("part_suppliers","id",links[0].id,{supplier_price:d2.cost_price}).then(()=>{
            setPartSuppliers(prev=>prev.map(ps=>ps.id===links[0].id?{...ps,supplier_price:d2.cost_price}:ps));
          }).catch(()=>{});
        }
      }
      showToast("Part updated");
      // Update local parts state — no full reload needed
      const updated={...ep,...d2};
      setParts(prev=>prev.map(p=>String(p.id)===String(ep.id)?updated:p));
      db.parts.put(updated).catch(()=>{});
      if(!keepOpen) await releaseLock("part",ep.id);
      if(keepOpen){
        closeM("editPart");
        setTimeout(()=>openM("editPart",updated),0);
      } else {
        closeM("editPart");
        setTimeout(()=>{
          const el=document.getElementById(`part-row-${ep.id}`);
          if(el){ el.scrollIntoView({behavior:"smooth",block:"center"}); el.style.transition="background .5s"; el.style.background="rgba(255,154,92,.15)"; setTimeout(()=>el.style.background="",1500); }
        },300);
      }
    } else {
      const d2={...data,image_url:toSaveUrl(data.image_url),branch_id:currentBranch?.id||null};
      setBusyMsg(`Saving ${d2.sku||"new part"}…`);
      try {
        const r=await api.upsert("parts",d2);
        const newPart=Array.isArray(r)&&r[0]?r[0]:null;
        if(!newPart?.id){showToast("Failed to create part — check SKU/name","err");return;}
        await logInv(newPart,0,d2.stock,"New Part","Added");
        const copyFromId=pendingFitsCopy;
        const vehIds=pendingVehicleIds;
        const catLink=pendingCatalogueLink;
        setPendingFitsCopy(null);
        setPendingVehicleIds(null);
        setNewPartInitialF(null);
        setPendingCatalogueLink(null);
        if(catLink?.supplier_id){
          await api.upsert("part_suppliers",{part_id:newPart.id,supplier_id:catLink.supplier_id,supplier_part_no:catLink.supplier_part_no||"",supplier_price:null,lead_time:"",min_order:1});
          await reloadPartSuppliers();
          showToast(`✅ Supplier part ${catLink.supplier_part_no} linked`);
        }
        if(copyFromId){
          // Fetch fresh fitments from DB for the source part to avoid stale local state
          api.cacheInvalidate("part_fitments");
          const freshFits=await api.get("part_fitments",`part_id=eq.${copyFromId}&select=*`).catch(()=>[]);
          for(const fit of freshFits)
            await api.upsert("part_fitments",{part_id:newPart.id,vehicle_id:fit.vehicle_id,notes:fit.notes||""});
          await refreshTables("part_fitments");
          if(freshFits.length>0) showToast(`✅ Copied ${freshFits.length} vehicle fit${freshFits.length!==1?"s":""}`);
        }
        if(vehIds&&vehIds.length>0){
          for(const vid of vehIds)
            await api.upsert("part_fitments",{part_id:newPart.id,vehicle_id:vid,notes:""});
          await refreshTables("part_fitments");
          setParts(prev=>[...prev,newPart]);
          db.parts.put(newPart).catch(()=>{});
          // Add new part to active vehicle filter so it appears immediately in shop
          setVehicleFilterIds(prev=>{ const s=new Set(prev||[]); s.add(String(newPart.id)); return s; });
          closeM("editPart");
          showToast(`✅ ${d2.sku} added`);
          // Stay on shop — do not navigate away
        } else {
          setParts(prev=>[...prev,newPart]);
          db.parts.put(newPart).catch(()=>{});
          closeM("editPart");
          // Navigate to inventory, clear filters that could hide a new 0-stock/no-fitment part
          setFilterInStock(false);setFilterFits("__all__");setInvVehicleFilterIds(null);setFilterSupplier("__all__");
          setTab("inventory");
          setSearchPart(newPart.sku||d2.sku||"");
          setSearchDebounced(newPart.sku||d2.sku||"");
          showToast(`✅ ${d2.sku} added — add photos & vehicle fits`);
          setTimeout(()=>openM("editPart",{...newPart,_tab:"photo"}),300);
        }
      } finally {
        setBusyMsg(null);
      }
    }
  };
  const _getFlippedBase64=(url)=>new Promise((resolve,reject)=>{
    const img=new Image();
    img.crossOrigin="anonymous";
    img.onload=()=>{
      try{
        const w=img.naturalWidth||200,h=img.naturalHeight||200;
        const cv=document.createElement("canvas");
        cv.width=w;cv.height=h;
        const ctx=cv.getContext("2d");
        ctx.fillStyle="#ffffff";ctx.fillRect(0,0,w,h);
        ctx.translate(w,0);ctx.scale(-1,1);
        ctx.drawImage(img,0,0);
        resolve(cv.toDataURL("image/jpeg",0.92)); // throws SecurityError if canvas tainted
      }catch(e){reject(e);}
    };
    img.onerror=(e)=>reject(e);
    // cache-bust so browser re-fetches with CORS headers (not from opaque cache)
    img.src=url+(url.includes("?")?"&":"?")+"_cb="+Date.now();
  });
  const _flipAndUpload=async(srcUrl,sku)=>{
    const SCRIPT_URL=(window._APPS_SCRIPT_URL?.trim())||(window._VEHICLE_SCRIPT_URL?.trim())||"";
    if(!SCRIPT_URL){showToast("No Apps Script URL set — photo not flipped","warn");return srcUrl;}
    let base64=null;
    // Approach 1: fetch as blob → create object URL → draw to canvas (no CORS taint)
    try{
      const r=await fetch(srcUrl,{credentials:"omit"});
      if(r.ok){
        const blob=await r.blob();
        if(blob.type.startsWith("image/")){
          const objUrl=URL.createObjectURL(blob);
          base64=await new Promise((res,rej)=>{
            const img=new Image();
            img.onload=()=>{
              URL.revokeObjectURL(objUrl);
              try{
                const w=img.naturalWidth||200,h=img.naturalHeight||200;
                const cv=document.createElement("canvas");
                cv.width=w;cv.height=h;
                const ctx=cv.getContext("2d");
                ctx.fillStyle="#ffffff";ctx.fillRect(0,0,w,h);
                ctx.translate(w,0);ctx.scale(-1,1);
                ctx.drawImage(img,0,0);
                res(cv.toDataURL("image/jpeg",0.92));
              }catch(e){URL.revokeObjectURL(objUrl);rej(e);}
            };
            img.onerror=()=>{URL.revokeObjectURL(objUrl);rej(new Error("blob img load failed"));};
            img.src=objUrl;
          });
        }
      }
    }catch(e){console.warn("Flip fetch approach failed:",e);}
    // Approach 2: crossOrigin image element (works when Drive files are publicly shared)
    if(!base64){
      try{base64=await _getFlippedBase64(srcUrl);}
      catch(e){console.warn("Flip crossOrigin approach failed:",e);}
    }
    if(!base64){
      showToast("Could not flip photo (browser security) — upload manually on Photo tab","warn");
      return srcUrl;
    }
    try{
      const up=await fetch(SCRIPT_URL,{method:"POST",body:JSON.stringify({image:base64,filename:`${sku}_flipped.jpg`,mimeType:"image/jpeg"})});
      const result=await up.json();
      if(result.success&&result.url) return result.url;
      console.warn("Flip upload result:",result);
      showToast("Photo flip upload failed — upload manually on Photo tab","warn");
      return srcUrl;
    }catch(e){console.warn("Flip upload error:",e);showToast("Photo flip upload error — upload manually","warn");return srcUrl;}
  };
  const createOpposite=async({sku,name,chineseDesc,originalPart,originalF,flipPhoto,skipPhoto=false,copyFits=true,copyVehicleInfo=true})=>{
    if(parts.find(p=>p.sku?.trim().toLowerCase()===sku.trim().toLowerCase())){
      showToast(`SKU "${sku}" already exists`,"err"); return;
    }
    setBusyMsg(`Creating ${sku}…`);
    try{
      // skipPhoto (similar part): the new part starts with NO photo — its own is added afterwards
      let finalImageUrl=skipPhoto?"":toSaveUrl(originalF.image_url||"");
      if(!skipPhoto&&flipPhoto&&originalF.image_url){
        setBusyMsg(`Flipping photo for ${sku}…`);
        const srcUrl=toImgUrl(originalF.image_url)||originalF.image_url;
        finalImageUrl=await _flipAndUpload(srcUrl,sku.trim());
        finalImageUrl=toSaveUrl(finalImageUrl)||finalImageUrl;
        setBusyMsg(`Creating ${sku}…`);
      }
      const newData={
        sku:sku.trim(), name:name.trim(), chinese_desc:chineseDesc||"",
        brand:originalF.brand||"", category:originalF.category||"Engine",
        price:+originalF.price||0, cost_price:+originalF.cost_price||0,
        stock:0, min_stock:+originalF.minStock||0,
        image_url:finalImageUrl,
        make:copyVehicleInfo?(originalF.make||""):"", model:copyVehicleInfo?(originalF.model||""):"",
        year_range:copyVehicleInfo?(originalF.year_range||""):"", oe_number:originalF.oe_number||"",
        bin_location:originalF.bin_location||"",
      };
      const r=await api.upsert("parts",newData);
      const newPart=Array.isArray(r)&&r[0]?r[0]:null;
      if(!newPart?.id){showToast("Failed to create part","err");return;}
      await logInv(newPart,0,0,"New Part","Opposite side copy");
      const srcFits=copyFits?partFitments.filter(f=>String(f.part_id)===String(originalPart.id)):[];
      for(const fit of srcFits)
        await api.upsert("part_fitments",{part_id:newPart.id,vehicle_id:fit.vehicle_id,notes:fit.notes||""});
      const srcSupps=partSuppliers.filter(ps=>String(ps.part_id)===String(originalPart.id));
      for(const ps of srcSupps)
        await api.upsert("part_suppliers",{part_id:newPart.id,supplier_id:ps.supplier_id,supplier_part_no:"",supplier_price:ps.supplier_price||null,lead_time:ps.lead_time||"",min_order:ps.min_order||1});
      await refreshTables("parts","part_fitments");
      if(srcSupps.length>0) await reloadPartSuppliers();
      closeM("editPart");
      setFilterInStock(false);setFilterFits("__all__");setInvVehicleFilterIds(null);setFilterSupplier("__all__");
      setTab("inventory");
      setSearchPart(newPart.sku);
      setSearchDebounced(newPart.sku);
      showToast(`✅ ${sku} created`);
      setTimeout(()=>openM("editPart",{...newPart,_tab:skipPhoto?"photo":"info"}),300);
    }finally{setBusyMsg(null);}
  };
  // ── Workshop ──
  // Moves a job to another stage. auto = follows from an action (price request sent, quotation sent, …):
  // it only goes forward. The job is read fresh first, so an old screen never moves it backwards.
  const stageActor=user.name||user.wsUsername||user.username||"Staff";
  const moveJobStage=async(jobId,to,auto=false,extra=null)=>{
    if(!jobId) return false;
    const rows=await api.fresh("workshop_jobs",`id=eq.${encodeURIComponent(jobId)}&select=*`).catch(()=>null);
    const cur=Array.isArray(rows)?rows[0]:null;
    const fail=(m)=>{ showToast(isPayLock(m)?tk("plBlocked"):`❌ ${tk("stgMoveFailed")}${m?`: ${m}`:""}`,"err"); return false; };
    if(!cur) return fail();
    if(auto&&(cur.is_cancelled||!canAutoMove(stageOf(cur),to))) return true;
    if(auto&&quotingMore(cur)&&["checking","parts","repair"].includes(to)&&!agreedSince(cur,workshopQuotes)) return true;
    const patch=hasStages(cur)?{stage:to,stage_actor:stageActor}:{status:stageDef(to).status};
    if(cur.declined_at&&to!=="done") Object.assign(patch,{declined_at:null,decline_reason:null}); // the customer changed their mind
    if(cur.found_more_at&&(!quotingMore(cur)||!quotingMore({...cur,stage:to}))) patch.found_more_at=null; // that round is over
    if(extra) Object.assign(patch,extra);
    const res=await api.patch("workshop_jobs","id",jobId,patch).catch(e=>({message:e.message}));
    if(res&&!Array.isArray(res)&&(res.code||res.message)) return fail(res.message||res.code);
    const row=Array.isArray(res)&&res[0]?res[0]:{...cur,...patch};
    setWorkshopJobs(p=>p.map(j=>j.id===jobId?{...j,...row}:j));
    return true;
  };
  // The customer declined. Charging the inspection fee finishes the job, ready to invoice; waiving it cancels the job.
  const declineJob=async(jobId,{reason,charge})=>{
    const rows=await api.fresh("workshop_jobs",`id=eq.${encodeURIComponent(jobId)}&select=*`).catch(()=>null);
    const cur=Array.isArray(rows)?rows[0]:null;
    if(!cur) return false;
    const patch={declined_at:new Date().toISOString(),decline_reason:reason,is_problem:false,stage_actor:stageActor,
      ...(charge?{stage:"done"}:{is_cancelled:true,cancelled_prev_status:cur.status})};
    const res=await api.patch("workshop_jobs","id",jobId,patch).catch(e=>({message:e.message}));
    if(!Array.isArray(res)||!res[0]) return false;
    setWorkshopJobs(p=>p.map(j=>j.id===jobId?{...j,...res[0]}:j));
    return true;
  };
  const saveWorkshopJob=async(data, onProgress)=>{
    const chk=(r,label)=>{ if(r&&!Array.isArray(r)&&r.message){ throw new Error(isPayLock(r)?tk("plBlocked"):`${label}: ${r.message}`); } return r; };
    try {
      let d={...data};
      // If customer_id is set but the customer no longer exists locally, clear it so it gets re-created below
      if(d.workshop_customer_id && !workshopCustomers.some(c=>c.id===d.workshop_customer_id)){
        d.workshop_customer_id=null;
      }
      // Auto-create workshop_customer if not linked yet — dedup by name first
      if(!d.workshop_customer_id && d.customer_name?.trim()){
        const nameNorm=d.customer_name.trim().toLowerCase();
        const existing=workshopCustomers.find(c=>c.name?.trim().toLowerCase()===nameNorm);
        if(existing){
          d.workshop_customer_id=existing.id;
        } else {
          const custId=makeId("WSC");
          chk(await api.insert("workshop_customers",{id:custId,name:d.customer_name.trim(),phone:d.customer_phone||"",email:d.customer_email||"",workshop_id:wsId||null}),"Save customer");
          d.workshop_customer_id=custId;
        }
      }
      // Auto-create workshop_vehicle if not linked yet, or if the linked ID no longer exists
      const vehicleExists=d.workshop_vehicle_id&&workshopVehicles.some(v=>v.id===d.workshop_vehicle_id);
      if(!vehicleExists && d.vehicle_reg?.trim()){
        // Before creating, check if a vehicle with this plate already exists
        const regNorm=d.vehicle_reg.trim().toUpperCase().replace(/\s/g,"");
        const existingVeh=workshopVehicles.find(v=>v.reg?.trim().toUpperCase().replace(/\s/g,"")=== regNorm);
        if(existingVeh){
          // Reuse existing vehicle, update its customer link
          d.workshop_vehicle_id=existingVeh.id;
          await api.patch("workshop_vehicles","id",existingVeh.id,{workshop_customer_id:d.workshop_customer_id||null}).catch(()=>{});
        } else {
          const vehId=makeId("WSV");
          chk(await api.insert("workshop_vehicles",{id:vehId,workshop_customer_id:d.workshop_customer_id||null,reg:d.vehicle_reg.trim(),make:d.vehicle_make||"",model:d.vehicle_model||"",year:d.vehicle_year||"",color:d.vehicle_color||"",vin:d.vin||"",engine_no:d.engine_no||"",licence_disc_expiry:d.licence_disc_expiry||null,workshop_id:wsId||null}),"Save vehicle");
          d.workshop_vehicle_id=vehId;
        }
      } else if(vehicleExists){
        // Keep vehicle's customer link in sync with the job's customer
        const vPatch={workshop_customer_id:d.workshop_customer_id||null};
        if(d.licence_disc_expiry) vPatch.licence_disc_expiry=d.licence_disc_expiry;
        await api.patch("workshop_vehicles","id",d.workshop_vehicle_id,vPatch).catch(()=>{});
      }
      // Build job record — empty strings → null so Supabase doesn't choke on typed columns
      const str=v=>v?.toString().trim()||null;
      const int=v=>v?parseInt(v,10)||null:null;
      const jobRow={
        // Only tag ownership on create. On update, omitting the key (JSON.stringify
        // drops `undefined`) leaves the job's existing workshop_id untouched — any
        // admin editing a job while wsId is null/different (aggregate view, or acting
        // as a different workshop) must never overwrite/orphan its real owner.
        workshop_id:d.id?undefined:(wsId||null),
        workshop_customer_id:d.workshop_customer_id||null,
        workshop_vehicle_id:d.workshop_vehicle_id||null,
        customer_name:str(d.customer_name),
        customer_phone:str(d.customer_phone),
        vehicle_reg:str(d.vehicle_reg),
        vehicle_make:str(d.vehicle_make),
        vehicle_model:str(d.vehicle_model),
        vehicle_year:int(d.vehicle_year),
        vehicle_color:str(d.vehicle_color),
        vin:str(d.vin),
        engine_no:str(d.engine_no),
        mileage:int(d.mileage),
        complaint:str(d.complaint),
        diagnosis:str(d.diagnosis),
        mechanic:str(d.mechanic),
        date_in:str(d.date_in)||new Date().toISOString().slice(0,10),
        date_out:str(d.date_out),
        // Left out when this edit didn't change it, so saving a note never undoes a stage someone else just moved
        status:d.id&&d.status&&workshopJobs.find(j=>j.id===d.id)?.status===d.status?undefined:(d.status||"Pending"),
        stage_actor:workshopJobs.some(hasStages)?stageActor:undefined,
        return_reason:str(d.return_reason),
        parent_job_id:d.parent_job_id||null,
        is_problem:d.is_problem||false,
        problem_prev_status:str(d.problem_prev_status),
        is_cancelled:d.is_cancelled||false,
        cancelled_prev_status:str(d.cancelled_prev_status),
        // Opened again after the customer had declined
        ...(d.id&&!d.is_cancelled&&!["Done","Delivered"].includes(d.status)&&workshopJobs.some(j=>j.id===d.id&&j.declined_at)?{declined_at:null,decline_reason:null}:{}),
        notes:str(d.notes),
        // Left out when the caller didn't pass them, so other forms never clear them
        assigned_to:d.assigned_to===undefined?undefined:str(d.assigned_to),
        due_date:d.due_date===undefined?undefined:str(d.due_date),
      };
      let savedId=d.id;
      if(d.id){ chk(await api.patch("workshop_jobs","id",d.id,jobRow),"Update job"); }
      else { savedId=makeId("JOB"); chk(await api.insert("workshop_jobs",{...jobRow, id:savedId}),"Create job"); }

      // Save/upload condition photos — awaited so modal stays open until Drive URLs are back
      const allPhotoEntries=[
        {field:"photo_front",viewName:"front",data:d.photo_front},
        {field:"photo_rear", viewName:"rear", data:d.photo_rear},
        {field:"photo_side", viewName:"side", data:d.photo_side},
      ].filter(p=>p.data);
      const driveUrlEntries = allPhotoEntries.filter(p=>!p.data.startsWith("data:"));
      const uploadEntries   = allPhotoEntries.filter(p=>p.data.startsWith("data:"));
      if(allPhotoEntries.length&&d.workshop_vehicle_id){
        const vehId=d.workshop_vehicle_id;
        if(driveUrlEntries.length){
          const patch={};
          driveUrlEntries.forEach(p=>{ patch[p.field]=p.data; });
          try{ await api.patch("workshop_vehicles","id",vehId,patch); }catch{}
        }
        const SCRIPT_URL=(window._VEHICLE_SCRIPT_URL?.trim())||(window._APPS_SCRIPT_URL?.trim())||"";
        if(uploadEntries.length&&SCRIPT_URL){
          const _n=new Date(),_p=n=>String(n).padStart(2,"0");
          const _date=`${_n.getFullYear()}-${_p(_n.getMonth()+1)}-${_p(_n.getDate())}`;
          const _dt=`${_date.replace(/-/g,"")}_${_p(_n.getHours())}${_p(_n.getMinutes())}${_p(_n.getSeconds())}`;
          const _plate=(d.vehicle_reg||vehId).replace(/\s/g,"").toUpperCase();
          const folderPath="Tim_Car_Phot/"+_plate+"/"+_date;
          for(let _pi=0;_pi<uploadEntries.length;_pi++){
            const p=uploadEntries[_pi];
            onProgress?.({current:_pi+1,total:uploadEntries.length,name:p.viewName});
            try{
              const resized=await new Promise((res,rej)=>{
                const img=new Image();
                img.onload=()=>{
                  const MAX=1200; const canvas=document.createElement("canvas");
                  let w=img.width,h=img.height;
                  if(w>MAX||h>MAX){const r=Math.min(MAX/w,MAX/h);w=Math.round(w*r);h=Math.round(h*r);}
                  canvas.width=w;canvas.height=h;
                  canvas.getContext("2d").drawImage(img,0,0,w,h);
                  res(canvas.toDataURL("image/jpeg",0.88));
                };
                img.onerror=rej; img.src=p.data;
              });
              const filename=_dt+"_"+p.viewName+".jpg";
              const r=await(await fetch(SCRIPT_URL,{method:"POST",body:JSON.stringify({action:"upload",image:resized,filename,mimeType:"image/jpeg",folderPath})})).json();
              if(r.success) await api.patch("workshop_vehicles","id",vehId,{[p.field]:r.url});
            }catch{}
          }
        }
      }

      await refreshTables("workshop_jobs","workshop_customers","workshop_vehicles"); showToast("Job saved");
      return savedId;
    } catch(e){ alert("Save failed: "+e.message); }
  };
  const deleteWorkshopJob=async(id)=>{
    await api.delete("workshop_jobs","id",id);
    await api.delete("workshop_job_messages","job_id",id).catch(()=>{});
    await refreshTables("workshop_jobs","workshop_job_items"); showToast("Deleted","err");
  };
  const moveWorkshopJob=async(jobId,targetWsId)=>{
    const tid=targetWsId.trim();
    if(!tid) throw new Error("Target workshop ID is required");
    // Check target workshop exists
    const check=await api.get("workshop_profiles",`id=eq.${tid}&select=id`).catch(()=>[]);
    if(!Array.isArray(check)||check.length===0) throw new Error(`Workshop "${tid}" not found`);
    const job=workshopJobs.find(j=>j.id===jobId);
    if(!job) throw new Error("Job not found");

    // The customer/vehicle records (incl. car photos) are scoped by workshop_id
    // just like everything else, so moving the job alone leaves them invisible
    // to the target workshop. Move them along with it — unless another job is
    // still using the same customer/vehicle and staying behind in this
    // workshop, in which case clone instead of stealing them out from under it.
    let newCustomerId=job.workshop_customer_id;
    if(job.workshop_customer_id){
      const sharedElsewhere=workshopJobs.some(j=>j.id!==jobId&&j.workshop_customer_id===job.workshop_customer_id);
      if(sharedElsewhere){
        const cust=workshopCustomers.find(c=>c.id===job.workshop_customer_id);
        if(cust){
          const {id,...rest}=cust;
          newCustomerId=makeId("WSC");
          await api.insert("workshop_customers",{...rest,id:newCustomerId,workshop_id:tid});
        }
      } else {
        await api.patch("workshop_customers","id",job.workshop_customer_id,{workshop_id:tid});
      }
    }
    let newVehicleId=job.workshop_vehicle_id;
    if(job.workshop_vehicle_id){
      const sharedElsewhere=workshopJobs.some(j=>j.id!==jobId&&j.workshop_vehicle_id===job.workshop_vehicle_id);
      if(sharedElsewhere){
        const veh=workshopVehicles.find(v=>v.id===job.workshop_vehicle_id);
        if(veh){
          const {id,...rest}=veh;
          newVehicleId=makeId("WSV");
          await api.insert("workshop_vehicles",{...rest,id:newVehicleId,workshop_customer_id:newCustomerId,workshop_id:tid});
        }
      } else {
        await api.patch("workshop_vehicles","id",job.workshop_vehicle_id,{workshop_id:tid,workshop_customer_id:newCustomerId});
      }
    }

    // Move job and all related records
    await api.patch("workshop_jobs","id",jobId,{workshop_id:tid,workshop_customer_id:newCustomerId,workshop_vehicle_id:newVehicleId});
    await api.patch("workshop_job_items","job_id",jobId,{workshop_id:tid});
    // Move invoice(s) for this job
    const jobInvoices=workshopInvoices.filter(i=>i.job_id===jobId);
    for(const inv of jobInvoices) await api.patch("workshop_invoices","id",inv.id,{workshop_id:tid});
    // Move quote(s) for this job
    const jobQuotes=workshopQuotes.filter(q=>q.job_id===jobId);
    for(const q of jobQuotes) await api.patch("workshop_quotes","id",q.id,{workshop_id:tid});
    await api.patch("workshop_job_messages","job_id",jobId,{workshop_id:tid}).catch(()=>{});
    await refreshTables("workshop_jobs","workshop_job_items","workshop_invoices","workshop_quotes","workshop_customers","workshop_vehicles");
    showToast(`Job moved to workshop ${tid}`);
  };
  const saveJobItem=async(item)=>{
    // Strip client-only fields not in the DB schema
    const {part_id, ws_stock_id, id, ...dbItem} = item;
    let res;
    if(id){
      res=await api.patch("workshop_job_items","id",id,dbItem);
    } else {
      res=await api.insert("workshop_job_items",{...dbItem,workshop_id:wsId||null});
      // Deduct from workshop stock when adding a part to a job (skip quote_only items)
      if(ws_stock_id && item.type==="part"){
        const wsi=workshopStock.find(w=>w.id===ws_stock_id);
        if(wsi && !wsi.quote_only){
          const nq=Math.max(0,(+wsi.qty||0)-(+item.qty||1));
          await api.patch("workshop_stock","id",ws_stock_id,{qty:nq});
          await api.insert("workshop_stock_moves",{
            id:makeId("WSM"),stock_id:ws_stock_id,stock_name:wsi.name,
            move_type:"job_use",qty_change:-(+item.qty||1),qty_after:nq,
            reference:item.job_id,notes:`Used in job ${item.job_id}`,
            moved_at:new Date().toISOString(),
          });
        }
      }
    }
    if(res&&!Array.isArray(res)&&res.message) throw new Error(res.message);
    await refreshTables("workshop_job_items","workshop_stock");
    return Array.isArray(res)?res[0]:res;
  };
  const deleteJobItem=async(id)=>{
    await api.delete("workshop_job_items","id",id);
    await refreshTables("workshop_job_items");
  };
  const saveWorkshopInvoice=async(inv)=>{
    const {id,...rest}=inv;
    const payload={...roundInvoice(rest), id:id||makeId("WSI"), workshop_id:wsId||null};
    const res=await api.insert("workshop_invoices",payload);
    if(res&&!Array.isArray(res)&&(res.code||res.message))
      throw new Error(res.message||res.hint||res.code);
    await api.patch("workshop_jobs","id",inv.job_id,{status:"Done",...(workshopJobs.some(hasStages)?{stage_actor:stageActor}:{})});
    await refreshTables("workshop_invoices","workshop_jobs"); showToast("Invoice created");
  };
  const updateWorkshopInvoice=async(id,data)=>{
    const res=await api.patch("workshop_invoices","id",id,roundInvoice(data));
    if(res&&!Array.isArray(res)&&res.message) throw new Error(res.message);
    await refreshTables("workshop_invoices"); showToast("Invoice updated");
  };
  const deleteWorkshopInvoice=async(id,jobId)=>{
    await api.delete("workshop_invoices","id",id);
    // A declined job stays finished: only its inspection fee is invoiced
    if(jobId&&!workshopJobs.some(j=>j.id===jobId&&j.declined_at)) await api.patch("workshop_jobs","id",jobId,{status:"In Progress",...(workshopJobs.some(hasStages)?{stage_actor:stageActor}:{})});
    await refreshTables("workshop_invoices","workshop_jobs"); showToast("Invoice deleted","err");
  };
  const saveWorkshopQuote=async(q)=>{
    const {id,...rest}=q;
    const savedId=id||makeId("WSQ");
    if(id){ await api.patch("workshop_quotes","id",id,rest); showToast("Quote updated"); }
    else {
      // A deposit kept on the job (from a deleted quotation) moves onto this new quotation
      const j=workshopJobs.find(x=>x.id===rest.job_id);
      const carry=j&&(+j.deposit_paid||0)>0&&!(+rest.deposit_paid>0)
        ?{deposit_paid:+j.deposit_paid,deposit_method:j.deposit_method||null,deposit_date:j.deposit_date||null,deposit_ref:j.deposit_ref||null}:null;
      await api.insert("workshop_quotes",{...rest,...(carry||{}),id:savedId,workshop_id:wsId||null});
      if(carry){
        const clr={deposit_paid:0,deposit_method:null,deposit_date:null,deposit_ref:null};
        await api.patch("workshop_jobs","id",j.id,clr).catch(()=>{});
        setWorkshopJobs(p=>p.map(x=>x.id===j.id?{...x,...clr}:x));
      }
      showToast("Quote created");
    }
    if(rest.job_id&&["sent","accepted"].includes(rest.status)) await moveJobStage(rest.job_id,"await_customer",true);
    await refreshTables("workshop_quotes");
    return savedId;
  };
  const sendQuoteForApproval=async(quoteId,depositMessage,priceView)=>{
    const token=makeToken();
    // Shrink base64 logo to ~150px JPEG so it's small enough to store reliably in the quote record
    const rawLogo=workshopProfile.logo_url||workshopProfile.logo_data||"";
    let storedLogo=rawLogo;
    if(rawLogo.startsWith("data:")){
      storedLogo=await new Promise(res=>{
        const img=new Image();
        img.onload=()=>{
          const MAX=150;
          const canvas=document.createElement("canvas");
          let w=img.width,h=img.height;
          if(w>MAX||h>MAX){const r=Math.min(MAX/w,MAX/h);w=Math.round(w*r);h=Math.round(h*r);}
          canvas.width=w;canvas.height=h;
          canvas.getContext("2d").drawImage(img,0,0,w,h);
          res(canvas.toDataURL("image/jpeg",0.6));
        };
        img.onerror=()=>res(rawLogo);
        img.src=rawLogo;
      });
    }
    const patchPayload={
      confirm_token:token,confirm_status:"pending",
      ws_name:workshopProfile.name||"",
      ws_phone:workshopProfile.phone||workshopProfile.whatsapp||"",
      ws_email:workshopProfile.email||"",
      ws_address:workshopProfile.address||"",
      ws_logo_url:storedLogo,
      ws_vat:workshopProfile.vat_number||"",
      deposit_message:depositMessage||null,
      price_view:priceView?JSON.stringify(priceView):null,
    };
    // Sending the approval link counts as sending the quotation (draft -> sent)
    if(workshopQuotes.find(q=>q.id===quoteId)?.status==="draft") patchPayload.status="sent";
    let res=await api.patch("workshop_quotes","id",quoteId,patchPayload);
    if(res&&!Array.isArray(res)&&res.message){
      // deposit_message column may not exist yet (SQL migration not run) — a
      // rejected column makes PostgREST fail the WHOLE patch, which would
      // otherwise silently break the confirm_token write too. Retry without
      // it so the core approval-link flow still works either way.
      // price_view may be missing too — drop only the columns the table doesn't have
      const missing=c=>String(res.message).includes(c);
      const {deposit_message,price_view,...core}=patchPayload;
      const fallbackPayload={...core,...(missing("deposit_message")?{}:{deposit_message}),...(missing("price_view")?{}:{price_view})};
      let r2=await api.patch("workshop_quotes","id",quoteId,fallbackPayload);
      if(r2&&!Array.isArray(r2)&&r2.message) await api.patch("workshop_quotes","id",quoteId,core);
    }
    const sentJobId=workshopQuotes.find(q=>q.id===quoteId)?.job_id;
    if(sentJobId) await moveJobStage(sentJobId,"await_customer",true);
    await refreshTables("workshop_quotes");
    return token;
  };
  const deleteWorkshopQuote=async(id)=>{
    await api.delete("workshop_quotes","id",id);
    await refreshTables("workshop_quotes"); showToast("Quote deleted","err");
  };
  const convertQuoteToInvoice=async(quote,job,subtotal,tax,total)=>{
    const invId=makeId("WSI");
    await api.insert("workshop_invoices",{
      id:invId, job_id:job.id, workshop_id:wsId||null,
      invoice_customer:quote.quote_customer, inv_phone:quote.quote_phone, inv_email:quote.quote_email,
      vehicle_reg:job.vehicle_reg||"",
      invoice_date:new Date().toISOString().slice(0,10),
      due_date:quote.valid_until||"",
      ...roundInvoice({subtotal, tax, total}), status:"unpaid",
      notes:`Converted from Quote ${quote.id}${quote.notes?"\n"+quote.notes:""}`,
    });
    await api.patch("workshop_quotes","id",quote.id,{status:"converted"});
    await api.patch("workshop_jobs","id",job.id,{status:"Done",...(workshopJobs.some(hasStages)?{stage_actor:stageActor}:{})});
    await refreshTables("workshop_invoices","workshop_quotes","workshop_jobs"); showToast("Invoice created from quote");
  };
  const saveWorkshopCustomer=async(data)=>{
    const {id,...rest}=data;
    const res=id?await api.patch("workshop_customers","id",id,rest)
      :await api.insert("workshop_customers",{...data, id:makeId("WSC"), workshop_id:wsId||null});
    await refreshTables("workshop_customers");
    if(res&&!Array.isArray(res)&&(res.code||res.message)){ showToast(`❌ ${tk("cdSaveFail")}: ${res.message||res.code}`,"err"); return; }
    showToast("Customer saved");
  };
  const deleteWorkshopCustomer=async(id)=>{
    await api.delete("workshop_customers","id",id);
    await refreshTables("workshop_customers"); showToast("Deleted","err");
  };
  const saveWorkshopVehicle=async(data)=>{
    const {id,...rest}=data;
    if(id){ await api.patch("workshop_vehicles","id",id,rest); }
    else { await api.insert("workshop_vehicles",{...data, id:makeId("WSV"), workshop_id:wsId||null}); }
    await refreshTables("workshop_vehicles"); showToast("Vehicle saved");
  };
  const patchWsVehicleLocal=(id,patch)=>setWorkshopVehicles(prev=>prev.map(v=>v.id===id?{...v,...patch}:v));
  const deleteWorkshopVehicle=async(id)=>{
    await api.delete("workshop_vehicles","id",id);
    await refreshTables("workshop_vehicles"); showToast("Deleted","err");
  };

  // ── Workshop Stock ────────────────────────────────────────────
  const saveWsStockItem=async(item)=>{
    const {id,...rest}=item;
    const chkR=(r,label)=>{ if(r&&!Array.isArray(r)&&(r.code||r.message))throw new Error(`${label}: ${r.message||r.code}`); return r; };
    if(id){ chkR(await api.patch("workshop_stock","id",id,rest),"Update stock"); showToast("Stock item updated"); }
    else { chkR(await api.insert("workshop_stock",{...rest,id:makeId("WSK"),workshop_id:wsId||null}),"Add stock"); showToast("Stock item added"); }
    await refreshTables("workshop_stock");
  };
  const deleteWsStockItem=async(id)=>{
    await api.delete("workshop_stock","id",id);
    await refreshTables("workshop_stock"); showToast("Deleted","err");
  };
  const adjustWsStock=async({id,delta,reason,new_qty})=>{
    const stockItem=workshopStock.find(s=>s.id===id);
    await api.patch("workshop_stock","id",id,{qty:new_qty});
    await api.insert("workshop_stock_moves",{
      id:makeId("WSM"),stock_id:id,stock_name:stockItem?.name||"",
      move_type:"adjustment",qty_change:delta,qty_after:new_qty,
      notes:reason||"Manual adjustment",moved_at:new Date().toISOString(),
    });
    await refreshTables("workshop_stock"); showToast(`Stock → ${new_qty}`);
  };

  // ── Workshop Services ─────────────────────────────────────────
  const saveWsService=async(svc)=>{
    const {id,...rest}=svc;
    const chkR=(r,label)=>{ if(r&&!Array.isArray(r)&&(r.code||r.message))throw new Error(`${label}: ${r.message||r.code}`); return r; };
    if(id){ chkR(await api.patch("workshop_services","id",id,rest),"Update service"); showToast("Service updated"); }
    else { chkR(await api.insert("workshop_services",{...rest,id:makeId("WSS"),workshop_id:wsId||null}),"Add service"); showToast("Service added"); }
    await refreshTables("workshop_services");
  };
  const deleteWsService=async(id)=>{
    await api.delete("workshop_services","id",id);
    await refreshTables("workshop_services"); showToast("Deleted","err");
  };

  // ── Workshop Suppliers ────────────────────────────────────────
  const saveWsSupplier=async(sup)=>{
    const {id,...rest}=sup;
    const chkR=(r,label)=>{ if(r&&!Array.isArray(r)&&(r.code||r.message))throw new Error(`${label}: ${r.message||r.code}`); return r; };
    const clean=Object.fromEntries(Object.entries(rest).filter(([,v])=>v!=null));
    if(id){
      chkR(await api.patch("workshop_suppliers","id",id,clean),"Update supplier");
      setWorkshopSuppliers(prev=>prev.map(s=>s.id===id?{...s,...clean}:s));
      showToast("Supplier updated");
      return {...clean,id};
    } else {
      const newId=makeId("WSUP");
      const newSup={...clean,id:newId,workshop_id:wsId||null};
      chkR(await api.insert("workshop_suppliers",newSup),"Add supplier");
      setWorkshopSuppliers(prev=>[...prev,newSup].sort((a,b)=>(a.name||"").localeCompare(b.name||"")));
      showToast("Supplier added");
      return newSup;
    }
  };
  const deleteWsSupplier=async(id)=>{
    await api.delete("workshop_suppliers","id",id);
    setWorkshopSuppliers(prev=>prev.filter(s=>s.id!==id));
    showToast("Deleted","err");
  };
  const importWsSuppliers=async(list)=>{
    if(!Array.isArray(list)||!list.length){showToast("Nothing to import","err");return;}
    const existingNames=new Set(workshopSuppliers.map(s=>(s.name||"").trim().toLowerCase()));
    const seen=new Set();
    const rows=[];
    let skipped=0;
    const terms=hasSupplierTerms(workshopSuppliers);
    for(const item of list){
      const name=(item?.name||"").trim();
      const key=name.toLowerCase();
      if(!name||!key||existingNames.has(key)||seen.has(key)){ skipped++; continue; }
      seen.add(key);
      rows.push({
        id:makeId("WSUP"), workshop_id:wsId||null,
        name,
        phone:item.phone||null,
        group_link:item.group_link||null,
        email:item.email||null,
        notes:item.notes||null,
        vat_inclusive:!!item.vat_inclusive,
        supplier_type:item.supplier_type?(typeof item.supplier_type==="string"?item.supplier_type:JSON.stringify(item.supplier_type)):null,
        car_brands:item.car_brands?(typeof item.car_brands==="string"?item.car_brands:JSON.stringify(item.car_brands)):null,
        ...(terms?{discount_pct:Math.min(99,Math.max(0,+item.discount_pct||0)),vat_confirmed:!!item.vat_confirmed||!!item.vat_inclusive}:{}),
      });
    }
    if(!rows.length){showToast(`Nothing new to import (${skipped} skipped, already exist)`,"err");return;}
    const r=await api.insert("workshop_suppliers",rows);
    if(r&&!Array.isArray(r)&&(r.code||r.message)){showToast(`Import failed: ${r.message||r.code}`,"err");return;}
    setWorkshopSuppliers(prev=>[...prev,...rows].sort((a,b)=>(a.name||"").localeCompare(b.name||"")));
    showToast(`Imported ${rows.length} supplier${rows.length!==1?"s":""}${skipped?` (${skipped} skipped, already exist)`:""}`);
  };
  const addWorkshopFriend=async(friendWsId)=>{
    if(!wsId||!friendWsId||String(friendWsId)===String(wsId)) return;
    if(workshopFriends.some(f=>String(f.friend_workshop_id)===String(friendWsId))) return;
    const newFriend={id:makeId("WSF"),workshop_id:wsId,friend_workshop_id:String(friendWsId),created_at:new Date().toISOString()};
    const r=await api.insert("workshop_friends",newFriend);
    if(r&&!Array.isArray(r)&&(r.code||r.message)) throw new Error(r.message||r.code);
    setWorkshopFriends(prev=>[newFriend,...prev]);
    showToast("Added to workshop friends");
  };
  const removeWorkshopFriend=async(id)=>{
    await api.delete("workshop_friends","id",id);
    setWorkshopFriends(prev=>prev.filter(f=>f.id!==id));
  };
  // Apply a chosen supplier price to a job item: cost_price + markup -> unit_price/total.
  // Shared by the auto-apply-on-save-quote path and the interactive picker in the customer quote screen.
  // price_locked (toggled by the "lock price" checkbox on a job item, or set automatically when
  // the user picks a price) is checked by every auto-apply path below —
  // a locked item is skipped entirely so an incoming supplier quote never overwrites its sell price.
  const applySupplierPriceToItem=async(itemId,price,auto=false,supplier=null)=>{
    const match=workshopJobItems.find(i=>i.id===itemId);
    if(!match||!(price>0)) return;
    const mu=+(match.markup_pct||workshopProfile?.default_markup_pct||0);
    const newPrice=sellPrice(price,mu,!!workshopProfile?.round_price_10); // rounds up to a multiple of 10 when the workshop setting is on
    const patch={...(auto?{}:{price_locked:true,...pickedBy(match,supplier)}),cost_price:price,unit_price:newPrice,total:+(newPrice*(+match.qty||1)).toFixed(2),markup_pct:mu};
    await api.patch("workshop_job_items","id",itemId,patch).catch(()=>{});
    setWorkshopJobItems(prev=>prev.map(i=>i.id===itemId?{...i,...patch}:i));
  };
  const saveWsSupplierQuote=async(qt)=>{
    const {id,...rest}=qt;
    const chkR=(r,label)=>{ if(r&&!Array.isArray(r)&&(r.code||r.message))throw new Error(`${label}: ${r.message||r.code}`); return r; };
    if(id){ chkR(await api.patch("ws_supplier_quotes","id",id,rest),"Update quote"); }
    else { chkR(await api.insert("ws_supplier_quotes",{...rest,id:makeId("WSQT"),workshop_id:wsId||null,quoted_at:new Date().toISOString()}),"Save quote"); }
    // Apply supplier prices as cost_price + recalculate unit_price on matching job items.
    // Cost is always the price including VAT (what the workshop really pays), as when a price is picked by hand.
    if(qt.job_id && qt.line_items){
      const jobItems=workshopJobItems.filter(i=>i.job_id===qt.job_id);
      let lineItems=[]; try{ lineItems=JSON.parse(qt.line_items||"[]"); }catch{}
      const findItem=li=>{ const sku=(li.sku||"").trim(); return jobItems.find(i=>sku?(i.part_sku||"").trim()===sku:(i.description||"").toLowerCase().trim()===(li.name||"").toLowerCase().trim()); };
      const costOf=li=>+li.price>0?Math.round((+(li.vat_incl_price||li.price)||0)*100)/100:0;
      const rule=workshopProfile?.quote_price_rule||"latest";
      if(rule==="highest"||rule==="lowest"){
        // Pick the highest/lowest supplier price per row across ALL suppliers' quotes for this job.
        // Rows the user picked manually (price_locked) are left alone.
        const otherQuotes=wsSupplierQuotes.filter(q=>q.job_id===qt.job_id&&q.request_id!==qt.request_id);
        const best={};
        for(const q of [...otherQuotes,{line_items:qt.line_items}]){
          let lis=[]; try{ lis=JSON.parse(q.line_items||"[]"); }catch{}
          for(const li of lis){
            const price=costOf(li); if(!(price>0)) continue;
            const m=findItem(li); if(!m) continue;
            const cur=best[m.id];
            if(!cur||(rule==="highest"?price>cur:price<cur)) best[m.id]=price;
          }
        }
        for(const [itemId,price] of Object.entries(best)){
          const it=jobItems.find(i=>String(i.id)===itemId);
          if(!it||it.price_locked||+it.cost_price===price) continue;
          await applySupplierPriceToItem(it.id,price,true);
        }
      } else {
        for(const li of lineItems){
          const price=costOf(li);
          if(!(price>0)) continue;
          const match=findItem(li);
          if(!match||match.price_locked) continue;
          await applySupplierPriceToItem(match.id,price,true);
        }
      }
    }
    // Every priced line is kept in supplier_quote_lines for the Supplier Price Book; for suppliers flagged
    // "record part numbers" (CS) the part # is also appended to the part's remark as "CS: partno".
    // Never touches prices.
    const sup=workshopSuppliers.find(s=>String(s.id)===String(qt.supplier_id));
    if(qt.job_id && qt.line_items){
      try{
        const short=(sup.short_name||sup.name||"").trim().split(/\s+/)[0];
        const jobItems=workshopJobItems.filter(i=>i.job_id===qt.job_id);
        let lis=[]; try{ lis=JSON.parse(qt.line_items||"[]"); }catch{}
        const findItem=li=>{ const sku=(li.sku||"").trim(); return jobItems.find(i=>sku?(i.part_sku||"").trim()===sku:(i.description||"").toLowerCase().trim()===(li.name||"").toLowerCase().trim()); };
        const remarkAdd={};
        for(const li of lis){
          const pn=sup?.record_part_no?(li.supplier_part_no||"").trim():""; if(!pn) continue;
          const m=findItem(li); if(!m) continue;
          const tag=`${short}: ${pn}`;
          const cur=remarkAdd[m.id]??(m.remark||"");
          // Re-saving the same quote must not duplicate the tag; a changed part # replaces this supplier's old tag
          const parts=cur.split(/\s*;\s*|\n/).map(s=>s.trim()).filter(s=>s&&!s.toLowerCase().startsWith(short.toLowerCase()+":"));
          remarkAdd[m.id]=[...parts,tag].join("; ");
        }
        for(const [itemId,remark] of Object.entries(remarkAdd)){
          await api.patch("workshop_job_items","id",itemId,{remark}).catch(()=>{});
          setWorkshopJobItems(prev=>prev.map(i=>String(i.id)===String(itemId)?{...i,remark}:i));
        }
        const quotedAt=new Date().toISOString();
        await api.delete("supplier_quote_lines","quote_request_id",qt.request_id).catch(()=>{});
        const pnKind=partNoKind(qt.supplier_name||sup?.name);
        const rows=lis.filter(li=>+li.price>0||li.available==="No stock").map(li=>({
          id:makeId("SQL"), workshop_id:wsId||null, quote_request_id:qt.request_id, job_id:qt.job_id,
          supplier_id:qt.supplier_id||null, supplier_name:qt.supplier_name||"", vehicle_reg:qt.vehicle_reg||"",
          part_id:li.part_id!=null?String(li.part_id):null, part_no_norm:li.pn_norm||null,
          part_name:li.name||"", supplier_part_no:(sup?.record_part_no||pnKind)?((pnKind&&li.pn_norm)||(li.supplier_part_no||"").trim()||null):null, brand:li.brand||null,
          sku:(li.sku||"").trim()||null,
          price_ex_vat:+li.price_ex_vat||0, price_incl_vat:+(li.vat_incl_price||li.price)||0,
          vat_included:!qt.vat_excluded, quote_ref:qt.quote_ref||null,
          no_stock:li.available==="No stock", quoted_at:quotedAt, source:"return_quote",
        }));
        if(rows.length){
          let ir=await api.insert("supplier_quote_lines",rows);
          // part_id / part_no_norm columns not added yet → save the lines without them
          if(ir&&!Array.isArray(ir)&&ir.code==="PGRST204") ir=await api.insert("supplier_quote_lines",rows.map(({part_id:_a,part_no_norm:_b,...r})=>r));
          if(ir&&!Array.isArray(ir)&&(ir.code||ir.message)) console.warn("Quote lines not saved:",ir.message||ir.code);
        }
        // CS / Jabu / Grandmark: file each matched number under the part's Linked Suppliers (never twice, never touches prices)
        if(pnKind){
          let blocked=false; const addedAll=[];
          for(const li of lis){
            if(!li.part_id||!li.pn_norm) continue;
            const r=await ensureLinks(pnKind,li.part_id,li.pn_norm).catch(()=>({added:[],blocked:false}));
            addedAll.push(...r.added); if(r.blocked) blocked=true;
          }
          if(addedAll.length&&psLoadedRef.current) setPartSuppliers(prev=>[...prev,...addedAll]);
          if(blocked) showToast("Number saved on the quote, but this part already has this supplier linked with another number — the database allows one number per supplier (see SQL note).","err");
        }
      }catch(e){ console.warn("Supplier part-no save skipped:",e); }
    }
    await refreshTables("ws_supplier_quotes","workshop_job_items");
  };

  const saveWsSupplierRequest=async(req)=>{
    const reqId=makeId("WSRQ");
    const sentAt=new Date().toISOString();
    await api.insert("ws_supplier_requests",{...req,id:reqId,workshop_id:wsId||null,sent_at:sentAt}).catch(e=>console.warn("Log send failed:",e));
    setWsSupplierRequests(p=>[{...req,id:reqId,sent_at:sentAt},...p]);
  };

  const deleteWsSupplierRequest=async(id)=>{
    await Promise.all([
      api.delete("ws_supplier_requests","id",id).catch(e=>console.warn("Delete send failed:",e)),
      api.delete("ws_supplier_quotes","request_id",id).catch(()=>{}),
    ]);
    setWsSupplierRequests(p=>p.filter(r=>r.id!==id));
    setWsSupplierQuotes(p=>p.filter(q=>q.request_id!==id));
  };

  // Returns {url, saved} at once (saved = promise of true/false) so the caller can open WhatsApp inside the click
  const generateWsSupplierQuoteLink=(info,items)=>{
    // Reuse an identical still-pending request (same job + supplier + items) instead of piling up duplicates
    const itemsStr=JSON.stringify(items);
    const same=wsSupplierRequests.find(r=>r.token&&r.job_id===(info.job_id||null)
      &&((info.supplier_id&&String(r.supplier_id)===String(info.supplier_id))||(!info.supplier_id&&(r.supplier_phone||"")===(info.supplier_phone||"")))
      &&r.items_json===itemsStr
      &&!wsSupplierQuotes.some(q=>q.request_id===r.id));
    if(same) return {url:`${window.location.origin}${window.location.pathname}?ws_supreq=${same.token}`,saved:Promise.resolve(true)};
    const token=makeToken();
    const reqId=makeId("WSRQ");
    const now=new Date().toISOString();
    const rec={id:reqId,workshop_id:wsId||null,job_id:info.job_id||null,vehicle_reg:info.vehicle_reg||"",
      supplier_id:info.supplier_id||null,supplier_name:info.supplier_name||"",supplier_phone:info.supplier_phone||"",
      supplier_vat_inclusive:info.supplier_vat_inclusive||false,
      vehicle_make:info.vehicle_make||"",vehicle_model:info.vehicle_model||"",vehicle_year:info.vehicle_year||"",
      vehicle_color:info.vehicle_color||"",vin:info.vin||"",engine_no:info.engine_no||"",
      photo_front:info.photo_front||"",photo_front_left:info.photo_front_left||"",photo_front_right:info.photo_front_right||"",
      photo_left:info.photo_left||"",photo_right:info.photo_right||"",
      photo_rear:info.photo_rear||"",photo_rear_left:info.photo_rear_left||"",photo_rear_right:info.photo_rear_right||"",
      photo_side:info.photo_side||"",
      parts_list:JSON.stringify(items.map(i=>i.label||i.description||"")),message:"",token,
      items_json:JSON.stringify(items),sent_at:now};
    const saved=api.insert("ws_supplier_requests",rec).then(r=>{
      if(!Array.isArray(r)&&r&&(r.code||r.message)) throw new Error(r.message||r.code);
      setWsSupplierRequests(p=>[rec,...p]);
      return true;
    }).catch(e=>{ console.warn("Link gen failed:",e); return false; });
    return {url:`${window.location.origin}${window.location.pathname}?ws_supreq=${token}`,saved};
  };

  const saveWsPurchaseOrder=async(po,items=[])=>{
    const chk=(r,l)=>{ if(isPayLock(r))throw new Error(tk("plBlocked")); if(r&&!Array.isArray(r)&&(r.code||r.message))throw new Error(`${l}: ${r.message||r.code}`); return r; };
    const {id,items:_poItems,...rest}=po; // strip items from po object before DB insert
    if(rest.status==="sent"&&!rest.ordered_at) rest.ordered_at=new Date().toISOString(); // start the "no delivery time" clock
    const isNew=!id;
    const poId=id||makeId("WSPO");
    const total=items.reduce((s,i)=>s+(+i.qty||0)*(+i.unit_price||0),0);
    if(isNew){
      chk(await api.insert("ws_purchase_orders",{...rest,id:poId,workshop_id:wsId||null,total_amount:total,created_at:new Date().toISOString()}),"Create PO");
    } else {
      chk(await api.patch("ws_purchase_orders","id",poId,{...rest,total_amount:total}),"Update PO");
      await api.delete("ws_po_items","po_id",poId);
    }
    for(const it of items){
      chk(await api.insert("ws_po_items",{...it,id:makeId("WSPI"),po_id:poId,workshop_id:wsId||null}),"Add PO item");
    }
    await refreshTables("ws_purchase_orders","ws_po_items");
    showToast(isNew?"Purchase order created":"Purchase order updated");
    return {id:poId,...rest};
  };

  const deleteWsPurchaseOrder=async(id)=>{
    await api.delete("ws_po_items","po_id",id);
    await api.delete("ws_purchase_orders","id",id);
    await refreshTables("ws_purchase_orders","ws_po_items");
    showToast("Purchase order deleted","err");
  };

  const receiveWsPurchaseOrder=async(poId,receivedItems)=>{
    const chk=(r,l)=>{ if(r&&!Array.isArray(r)&&(r.code||r.message))throw new Error(`${l}: ${r.message||r.code}`); return r; };
    const po=wsPurchaseOrders.find(p=>p.id===poId);
    if(!po) return;
    const toReceive=receivedItems.filter(i=>+i.receive_qty>0);
    if(!toReceive.length){showToast("Enter qty to receive","err");return;}
    const invId=makeId("WSIN");
    const total=toReceive.reduce((s,i)=>s+(+i.receive_qty)*(+i.unit_price||0),0);
    chk(await api.insert("ws_supplier_invoices",{id:invId,workshop_id:wsId||null,
      supplier_id:po.supplier_id||null,supplier_name:po.supplier_name||"",
      invoice_ref:`PO-${poId}`,invoice_date:new Date().toISOString().slice(0,10),
      total,paid_amount:0,status:"pending"}),"Create invoice");
    for(const it of toReceive){
      chk(await api.insert("ws_supplier_invoice_items",{id:makeId("WSII"),invoice_id:invId,workshop_id:wsId||null,
        part_name:it.description,part_sku:it.sku||"",qty:+it.receive_qty,
        unit_cost:+it.unit_price||0,total:(+it.receive_qty)*(+it.unit_price||0),stock_id:it.stock_id||null}),"Add item");
      if(it.stock_id){
        const wsi=workshopStock.find(w=>w.id===it.stock_id);
        if(wsi&&!wsi.quote_only){
          const nq=(+wsi.qty||0)+(+it.receive_qty);
          await api.patch("workshop_stock","id",it.stock_id,{qty:nq,unit_cost:+it.unit_price||+wsi.unit_cost||0});
          await api.insert("workshop_stock_moves",{id:makeId("WSM"),stock_id:it.stock_id,stock_name:wsi.name,
            move_type:"purchase",qty_change:+it.receive_qty,qty_after:nq,reference:invId,
            notes:`PO ${poId}`,moved_at:new Date().toISOString()});
        }
      }
      if(it.po_item_id){
        const poi=wsPoItems.find(p=>p.id===it.po_item_id);
        if(poi) await api.patch("ws_po_items","id",it.po_item_id,{received_qty:(+poi.received_qty||0)+(+it.receive_qty)});
      }
    }
    // Determine new PO status
    const allItems=wsPoItems.filter(i=>i.po_id===poId);
    const updatedItems=allItems.map(i=>{const r=receivedItems.find(x=>x.po_item_id===i.id);return{...i,received_qty:(+i.received_qty||0)+(r?+r.receive_qty:0)};});
    const allDone=updatedItems.every(i=>(+i.received_qty||0)>=(+i.qty||0));
    const anyDone=updatedItems.some(i=>(+i.received_qty||0)>0);
    await api.patch("ws_purchase_orders","id",poId,{status:allDone?"received":anyDone?"partial":po.status});
    await refreshTables("ws_purchase_orders","ws_po_items","ws_supplier_invoices","ws_supplier_invoice_items","workshop_stock");
    // Every order for this job is in: the car can go to repair
    const partsJob=po.job_id&&workshopJobs.find(j=>j.id===po.job_id);
    if(allDone&&partsJob&&stageOf(partsJob)==="parts"&&!wsPurchaseOrders.some(p=>p.job_id===po.job_id&&p.id!==poId&&!["received","cancelled"].includes(p.status)))
      await moveJobStage(po.job_id,"repair",true);
    showToast("Goods received & stock updated");
  };

  // ── Workshop Licence Renewals ─────────────────────────────────
  // writeTolerant silently drops whatever column doesn't exist yet so the
  // rest of the row still saves — but silently is the problem: without this,
  // a field can appear saved in the UI (local state gets it either way) and
  // then vanish once the page reloads from the real (unpatched) database,
  // with nothing telling the user why. Compare what was asked to save against
  // what `writeTolerant` actually managed to and say so if they differ.
  const warnDroppedFields = (asked, saved) => {
    const dropped = Object.keys(asked).filter(k=>!(k in saved));
    if(dropped.length) showToast(`⚠️ Saved, but "${dropped.join(", ")}" isn't set up in the database yet — ask admin to run the pending SQL migration`,"err");
  };

  const saveWsLicenceRenewal=async(rec)=>{
    const id=rec.id||makeId("WSLR");
    const row={...rec,id,workshop_id:wsId||null};
    const {res,payload}=await writeTolerant(p=>api.insert("ws_licence_renewals",p),row);
    if(res&&!Array.isArray(res)&&res.message){ console.warn("Save renewal failed:",res); return; }
    warnDroppedFields(row,payload);
    setWsLicenceRenewals(p=>[payload,...p.filter(r=>r.id!==id)]);
  };

  // Licence Agent creating a walk-in renewal directly (no workshop involved) —
  // same insert as above, but always workshop_id:null and updates the agent's
  // own cross-workshop queue state instead of the workshop-scoped one.
  const saveLicenceAgentRenewal=async(rec)=>{
    const id=rec.id||makeId("WSLR");
    const row={...rec,id,workshop_id:rec.workshop_id||null};
    const {res,payload}=await writeTolerant(p=>api.insert("ws_licence_renewals",p),row);
    if(res&&!Array.isArray(res)&&res.message){ console.warn("Save renewal failed:",res); return; }
    warnDroppedFields(row,payload);
    setLicenceAgentQueue(p=>[payload,...p.filter(r=>r.id!==id)]);
  };

  const updateWsLicenceRenewal=async(id,patch)=>{
    const {res,payload}=await writeTolerant(p=>api.patch("ws_licence_renewals","id",id,p),patch);
    if(res&&!Array.isArray(res)&&res.message){ showToast(`❌ Update failed: ${res.message}`,"err"); return; }
    warnDroppedFields(patch,payload);
    setWsLicenceRenewals(p=>p.map(r=>r.id===id?{...r,...payload}:r));
  };

  // Licence Agent's own update — same table/patch as above, but updates the
  // agent's cross-workshop queue state (licenceAgentQueue) instead of the
  // workshop-scoped wsLicenceRenewals state, since an agent isn't scoped to one.
  const updateLicenceAgentRenewal=async(id,patch)=>{
    const {res,payload}=await writeTolerant(p=>api.patch("ws_licence_renewals","id",id,p),patch);
    if(res&&!Array.isArray(res)&&res.message){ showToast(`❌ Update failed: ${res.message}`,"err"); return; }
    warnDroppedFields(patch,payload);
    setLicenceAgentQueue(p=>p.map(r=>r.id===id?{...r,...payload}:r));
  };
  const deleteLicenceAgentRenewal=async(id)=>{
    await api.delete("ws_licence_renewals","id",id).catch(e=>console.warn("Delete renewal failed:",e));
    setLicenceAgentQueue(p=>p.filter(r=>r.id!==id));
  };

  // ── Car Sales listings ────────────────────────────────────────
  const saveCarSalesListing=async(rec)=>{
    const id=rec.id||makeId("CS");
    const row={...rec,id};
    const exists=carSalesListings.some(l=>l.id===id);
    if(exists) await api.patch("car_sales_listings","id",id,row).catch(e=>console.warn("Save listing failed:",e));
    else await api.insert("car_sales_listings",row).catch(e=>console.warn("Save listing failed:",e));
    setCarSalesListings(p=>exists?p.map(l=>l.id===id?row:l):[row,...p]);
  };
  const updateCarSalesListing=async(id,patch)=>{
    await api.patch("car_sales_listings","id",id,patch).catch(e=>console.warn("Update listing failed:",e));
    setCarSalesListings(p=>p.map(l=>l.id===id?{...l,...patch}:l));
  };
  const deleteCarSalesListing=async(id)=>{
    await api.delete("car_sales_listings","id",id).catch(e=>console.warn("Delete listing failed:",e));
    setCarSalesListings(p=>p.filter(l=>l.id!==id));
  };

  // A workshop customer asking "just buy it instead of fixing it" — creates a
  // car_sales_listings row from the job's own vehicle data. Unlike
  // saveCarSalesListing above, failures here must be visible: the whole point
  // is capturing offers that would otherwise be silently lost, so this uses
  // writeTolerant + an explicit ok/message result instead of swallowing errors.
  const submitWorkshopBuyoutOffer = async (job, {price, notes, year, mileage, model, phone, forPartsOnly}) => {
    const reg = (job.vehicle_reg||"").trim();
    if(!reg) return {ok:false, message:"This job has no vehicle registration on file."};
    // D5: block a duplicate offer for the same car — checked right before insert
    // (the calling UI already hides the button once one exists, this is the
    // race-safe backstop).
    const existing = await api.fresh("car_sales_listings", `vehicle_reg=eq.${encodeURIComponent(reg)}&status=in.(pending_confirmation,pending_review)&select=id,status,price&limit=1`).catch(()=>null);
    if(Array.isArray(existing) && existing.length>0){
      return {ok:false, message:"An offer for this vehicle is already pending.", existing:existing[0]};
    }
    // D2: photos live in workshop_job_photos (repair-in-progress shots), plus the
    // vehicle's own profile photos (front/rear/side etc.) on its workshop_vehicles
    // record — a job like a licence renewal often has no repair photos at all, so
    // without the profile shots the listing goes out with no image.
    const jobPhotos = await api.fresh("workshop_job_photos", `job_id=eq.${job.id}&select=url`).catch(()=>[]);
    const vehicleRec = workshopVehicles.find(v=>v.id===job.workshop_vehicle_id);
    const vehiclePhotoFields = ["photo_front","photo_front_left","photo_front_right","photo_left","photo_right","photo_rear","photo_rear_left","photo_rear_right","photo_side"];
    const vehiclePhotos = vehicleRec ? vehiclePhotoFields.map(f=>vehicleRec[f]).filter(Boolean) : [];
    const photos = [
      ...vehiclePhotos,
      ...(Array.isArray(jobPhotos) ? jobPhotos.map(p=>p.url).filter(Boolean) : []),
    ];
    // D2: job.vehicle_model is often an internal catalog code (e.g. "BM001D"), not
    // a display name — resolve it the same way resolvedVehicleModel does elsewhere
    // in Workshop.jsx before writing it to a listing anyone will actually read.
    // The UI pre-fills its own editable field from this same resolution, so
    // `model` here is only the fallback if that field was somehow left blank.
    const resolvedModel = (job.vehicle_model && job.vehicle_make)
      ? (vehicles.find(v=>(v.code===job.vehicle_model||v.model===job.vehicle_model)&&normMake(v.make)===normMake(job.vehicle_make))?.model || job.vehicle_model)
      : (job.vehicle_model||"");
    // D8: a mechanic's offer isn't yet a price they may speak to the customer —
    // it needs main/manager confirmation. main/manager submissions skip that gate.
    const needsConfirmation = wsRole==="mechanic";
    const row = {
      id: makeId("CS"),
      vehicle_reg: reg,
      make: job.vehicle_make||"",
      model: model||resolvedModel,
      year: year||job.vehicle_year||null,
      vin: job.vin||"",
      color: job.vehicle_color||"",
      mileage: mileage||job.mileage||null,
      price: price||null,
      status: needsConfirmation ? "pending_confirmation" : "pending_review",
      source: "workshop_buyout",
      for_parts_only: !!forPartsOnly,
      photos,
      notes: notes||"",
      // D-buyout-contact: contact name still comes from the workshop's own
      // profile, but the phone is whatever the submitting user typed/edited —
      // it defaults from the profile in the UI, but they may swap in a
      // specific salesperson's number instead.
      contact_name: workshopProfile.name||"",
      contact_phone: phone||workshopProfile.whatsapp||workshopProfile.phone||"",
      country: workshopProfile.country||"",
      province: workshopProfile.province||"",
      city: workshopProfile.city||"",
    };
    const {res} = await writeTolerant(p=>api.insert("car_sales_listings",p), row);
    if(!Array.isArray(res) || !res[0]?.id){
      return {ok:false, message: res?.message || "Failed to save the offer — check your connection and try again."};
    }
    const saved = res[0];
    setCarSalesListings(p=>[saved,...p]);
    return {ok:true, listing:saved};
  };

  // D8: main/manager confirms a mechanic-submitted price before it may be spoken
  // to the customer.
  const confirmWorkshopBuyoutOffer = async (id) => {
    const {res} = await writeTolerant(p=>api.patch("car_sales_listings","id",id,p), {status:"pending_review"});
    if(!Array.isArray(res) || !res[0]?.id){
      return {ok:false, message: res?.message || "Failed to confirm the offer — check your connection and try again."};
    }
    setCarSalesListings(p=>p.map(l=>l.id===id?{...l,status:"pending_review"}:l));
    return {ok:true};
  };

  const patchWsBooking=async(id,patch)=>{
    await api.patch("workshop_bookings","id",id,patch).catch(e=>console.warn("Patch booking failed:",e));
    setWsBookings(p=>p.map(b=>b.id===id?{...b,...patch}:b));
  };

  // Staff-side booking, e.g. from a job card's "New Booking for this Vehicle" button —
  // vehicle/customer details come from the job already on file, so unlike the public
  // booking link (which requires a licence-disc scan to identify the vehicle) this
  // skips straight to complaint + preferred date.
  const createWsBooking=async(data)=>{
    const id="WB-"+Date.now()+"-"+Math.floor(Math.random()*9000+1000);
    const record={id,workshop_id:wsId||null,status:"pending",created_at:new Date().toISOString(),...data};
    const res=await api.insert("workshop_bookings",record);
    if(!Array.isArray(res)&&res?.code){showToast(`❌ Error creating booking: ${res.message||res.code}`,"err");return null;}
    setWsBookings(p=>[record,...p]);
    showToast("✅ Booking created");
    return id;
  };

  const deleteWsBooking=async(id,meta={})=>{
    const patch={
      status:"deleted",
      deleted_by:meta.deleted_by||"",
      deleted_reason:meta.deleted_reason||"",
      deleted_at:new Date().toISOString(),
    };
    const res=await api.patch("workshop_bookings","id",id,patch).catch(e=>{console.error("Delete booking failed:",e);return null;});
    if(res&&!Array.isArray(res)&&res.message) console.error("Delete booking DB error:",res.message);
    if(Array.isArray(res)&&res.length===0) console.warn("Delete booking: 0 rows updated — check Supabase RLS on workshop_bookings");
    setWsBookings(p=>p.map(b=>b.id===id?{...b,...patch}:b));
  };

  const refreshWsBookings=async()=>{
    const bk=await api.get("workshop_bookings",`select=*&order=created_at.desc${wsF}`).catch(()=>[]);
    setWsBookings(Array.isArray(bk)?bk:[]);
  };

  // ── Lightweight booking poll ────────────────────────────────────
  // Runs without re-triggering the full loadAll() sync. Each tick is a HEAD request — no row
  // data — so it's cheap enough to run every 45s. It counts ALL bookings (deleting a booking only
  // patches its status, so the total never goes down), which means a new booking is caught even
  // if the owner confirmed or cancelled another one in between. On a new booking: refresh the
  // list, toast, chime, and flash the browser tab title until the owner looks at it.
  // A workshop account is checked from every page and while the tab is in the background;
  // admin/manager keep the old behaviour (workshop pages only, tab visible).
  const wsBookingCountRef = useRef(null); // null until first successful check
  useEffect(()=>{
    if(!(role==="workshop"||role==="admin"||role==="manager")) return;
    const isWorkshopUser = role==="workshop";
    const WORKSHOP_TABS=["wsdash","workshop","wscustomers","wsbookings","wsquotations","wsinvoices","wspayments","wsstock","wsservices","wssuppliers","wssuporders","wssupinv","wstransfer","wsstatement","wsreport","wsspareshop"];
    const baseTitle=document.title;
    let flashTimer=null;
    const stopFlash=()=>{ if(flashTimer){ clearInterval(flashTimer); flashTimer=null; document.title=baseTitle; } };
    const startFlash=(n)=>{
      stopFlash();
      let on=false;
      flashTimer=setInterval(()=>{ on=!on; document.title=on?`🔔 ${n} new booking${n>1?"s":""}!`:baseTitle; },1000);
    };
    const check=async()=>{
      if(!isWorkshopUser){
        if(document.hidden) return; // don't burn quota while backgrounded/minimized
        if(!WORKSHOP_TABS.includes(tabRef.current)) return;
      }
      const n=await api.count("workshop_bookings",`select=id${wsF}`).catch(()=>null);
      if(n===null) return;
      if(wsBookingCountRef.current!==null && n>wsBookingCountRef.current){
        const added=n-wsBookingCountRef.current;
        api.cacheInvalidate("workshop_bookings");
        await refreshWsBookings();
        showToast(`🔔 ${added} new booking${added>1?"s":""} received`);
        playBookingChime();
        if(document.hidden||!document.hasFocus()) startFlash(added);
      }
      wsBookingCountRef.current=n;
    };
    const onVisible=()=>{ if(!document.hidden){ stopFlash(); check(); } };
    check();
    const id=setInterval(check,45000);
    document.addEventListener("visibilitychange",onVisible);
    window.addEventListener("focus",stopFlash);
    return ()=>{ clearInterval(id); stopFlash(); document.removeEventListener("visibilitychange",onVisible); window.removeEventListener("focus",stopFlash); };
  },[role,wsF]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Workshop Supplier Invoices ────────────────────────────────
  const saveWsSupplierInvoice=async(inv,lineItems=[])=>{
    const chk=(r,l)=>{ if(r&&!Array.isArray(r)&&(r.code||r.message))throw new Error(`${l}: ${r.message||r.code}`); return r; };
    const {id,...rest}=inv;
    const isNew=!id;
    const invId=id||makeId("WSIN");
    if(isNew){
      chk(await api.insert("ws_supplier_invoices",{...rest,id:invId,workshop_id:wsId||null}),"Create invoice");
      for(const li of lineItems){
        const liId=makeId("WSII");
        chk(await api.insert("ws_supplier_invoice_items",{...li,id:liId,invoice_id:invId,workshop_id:wsId||null}),"Add item");
        // Update workshop stock qty
        if(li.stock_id){
          const wsi=workshopStock.find(w=>w.id===li.stock_id);
          if(wsi&&!wsi.quote_only){
            const nq=(+wsi.qty||0)+(+li.qty||0);
            await api.patch("workshop_stock","id",li.stock_id,{qty:nq,unit_cost:+li.unit_cost||+wsi.unit_cost||0});
            await api.insert("workshop_stock_moves",{id:makeId("WSM"),stock_id:li.stock_id,stock_name:wsi.name,move_type:"purchase",qty_change:+li.qty,qty_after:nq,reference:invId,notes:`Supplier invoice ${invId}`,moved_at:new Date().toISOString()});
          }
        }
      }
      showToast("Invoice saved & stock updated");
    } else {
      chk(await api.patch("ws_supplier_invoices","id",invId,rest),"Update invoice");
      showToast("Invoice updated");
    }
    await refreshTables("ws_supplier_invoices","ws_supplier_invoice_items","workshop_stock");
  };
  const deleteWsSupplierInvoice=async(id)=>{
    await api.delete("ws_supplier_invoice_items","invoice_id",id);
    await api.delete("ws_supplier_invoices","id",id);
    await refreshTables("ws_supplier_invoices","ws_supplier_invoice_items"); showToast("Invoice deleted","err");
  };
  const saveWsSupplierPayment=async(pay)=>{
    const chk=(r,l)=>{ if(r&&!Array.isArray(r)&&(r.code||r.message))throw new Error(`${l}: ${r.message||r.code}`); return r; };
    chk(await api.insert("ws_supplier_payments",{...pay,id:makeId("WSPM"),workshop_id:wsId||null}),"Save payment");
    // Update invoice paid_amount and status
    const inv=wsSupplierInvoices.find(i=>i.id===pay.invoice_id);
    if(inv){
      const allPays=[...wsSupplierPayments,pay];
      const paid=allPays.filter(p=>p.invoice_id===pay.invoice_id).reduce((s,p)=>s+(+p.amount||0),0);
      const total=+inv.total||0;
      const status=paid>=total?"paid":paid>0?"partial":"pending";
      await api.patch("ws_supplier_invoices","id",pay.invoice_id,{paid_amount:paid,status});
    }
    await refreshTables("ws_supplier_payments","ws_supplier_invoices"); showToast("Payment recorded");
  };
  const deleteWsSupplierPayment=async(id,invoiceId)=>{
    await api.delete("ws_supplier_payments","id",id);
    // Recalc paid_amount
    const remaining=wsSupplierPayments.filter(p=>p.id!==id&&p.invoice_id===invoiceId);
    const paid=remaining.reduce((s,p)=>s+(+p.amount||0),0);
    const inv=wsSupplierInvoices.find(i=>i.id===invoiceId);
    if(inv){
      const total=+inv.total||0;
      const status=paid>=total?"paid":paid>0?"partial":"pending";
      await api.patch("ws_supplier_invoices","id",invoiceId,{paid_amount:paid,status});
    }
    await refreshTables("ws_supplier_payments","ws_supplier_invoices"); showToast("Payment removed","err");
  };
  const saveWsSupplierReturn=async(ret,lineItems=[])=>{
    const chk=(r,l)=>{ if(r&&!Array.isArray(r)&&(r.code||r.message))throw new Error(`${l}: ${r.message||r.code}`); return r; };
    const retId=makeId("WSRT");
    chk(await api.insert("ws_supplier_returns",{...ret,id:retId,workshop_id:wsId||null,items:JSON.stringify(lineItems)}),"Save return");
    // Reverse stock for returned items
    for(const li of lineItems){
      if(li.stock_id){
        const wsi=workshopStock.find(w=>w.id===li.stock_id);
        if(wsi&&!wsi.quote_only){
          const nq=Math.max(0,(+wsi.qty||0)-(+li.qty||0));
          await api.patch("workshop_stock","id",li.stock_id,{qty:nq});
          await api.insert("workshop_stock_moves",{id:makeId("WSM"),stock_id:li.stock_id,stock_name:wsi.name,move_type:"return_out",qty_change:-(+li.qty),qty_after:nq,reference:retId,notes:`Return to supplier ${ret.supplier_name||""}`,moved_at:new Date().toISOString()});
        }
      }
    }
    await refreshTables("ws_supplier_returns","workshop_stock"); showToast("Return recorded & stock adjusted");
  };

  // ── Workshop Documents ────────────────────────────────────────
  const saveWsDocument=async(doc)=>{
    const chkR=(r,label)=>{ if(r&&!Array.isArray(r)&&(r.code||r.message))throw new Error(`${label}: ${r.message||r.code}`); return r; };
    chkR(await api.insert("workshop_documents",{...doc,id:makeId("WSD"),workshop_id:wsId||null,uploaded_at:new Date().toISOString()}),"Save document");
    await refreshTables("workshop_documents"); showToast("Document saved");
  };
  const deleteWsDocument=async(id)=>{
    await api.delete("workshop_documents","id",id);
    await refreshTables("workshop_documents"); showToast("Deleted","err");
  };

  // ── Workshop Transfer (Shop → Workshop Stock) ─────────────────
  const saveWsTransfer=async(transfer,lines)=>{
    const txId=makeId("WST");
    await api.insert("workshop_transfers",{
      id:txId,transfer_date:transfer.date,status:"completed",
      notes:transfer.notes||"",created_by:user?.name||user?.username||"",
    });
    for(const ln of lines){
      await api.insert("workshop_transfer_items",{
        id:makeId("WSTI"),transfer_id:txId,
        part_id:ln.part_id,part_name:ln.part_name,part_sku:ln.part_sku||"",
        workshop_stock_id:ln.ws_stock_id||"",workshop_stock_name:ln.ws_stock_name||"",
        qty:ln.qty,unit_cost:ln.unit_cost,total:(ln.qty||0)*(ln.unit_cost||0),
      });
      // Deduct from main shop stock
      const shopPart=parts.find(p=>p.id===ln.part_id);
      if(shopPart){
        const nq=Math.max(0,(+shopPart.stock||0)-(+ln.qty||0));
        await api.patch("parts","id",shopPart.id,{stock:nq});
      }
      // Credit workshop stock
      if(ln.ws_stock_id){
        const wsi=workshopStock.find(w=>w.id===ln.ws_stock_id);
        const nq=(+(wsi?.qty||0))+(+ln.qty||0);
        await api.patch("workshop_stock","id",ln.ws_stock_id,{qty:nq});
        await api.insert("workshop_stock_moves",{
          id:makeId("WSM"),stock_id:ln.ws_stock_id,stock_name:ln.ws_stock_name||"",
          move_type:"transfer_in",qty_change:+ln.qty,qty_after:nq,
          reference:txId,notes:`Transfer from shop: ${ln.part_name}`,
          moved_at:new Date().toISOString(),
        });
      } else {
        // Auto-create new workshop stock item
        const newId=makeId("WSK");
        await api.insert("workshop_stock",{
          id:newId,sku:ln.part_sku||"",name:ln.part_name||"",
          qty:+ln.qty,min_qty:0,unit_cost:+ln.unit_cost,unit_price:+ln.unit_cost,
        });
        await api.insert("workshop_stock_moves",{
          id:makeId("WSM"),stock_id:newId,stock_name:ln.part_name||"",
          move_type:"transfer_in",qty_change:+ln.qty,qty_after:+ln.qty,
          reference:txId,notes:`Transfer from shop: ${ln.part_name}`,
          moved_at:new Date().toISOString(),
        });
      }
    }
    await refreshTables("workshop_stock","parts","stock_moves","inventory_logs");
    showToast("Transfer completed ✅");
  };

  const saveFitment=async(partId,vehicleId,notes="")=>{
    const r=await api.upsert("part_fitments",{part_id:partId,vehicle_id:vehicleId,notes});
    if(r&&!Array.isArray(r)&&(r.code||r.message)) throw new Error(r.message||r.code);
    const row=Array.isArray(r)&&r[0]?r[0]:{part_id:partId,vehicle_id:vehicleId,notes};
    setPartFitments(prev=>{
      const exists=prev.find(f=>String(f.part_id)===String(partId)&&String(f.vehicle_id)===String(vehicleId));
      return exists?prev.map(f=>(String(f.part_id)===String(partId)&&String(f.vehicle_id)===String(vehicleId))?{...f,...row}:f):[...prev,row];
    });
    showToast("Vehicle linked");
  };
  // Many (part, vehicle) links in one go — pairs already linked (checked against local state) are skipped.
  // Posted in chunks; local state is updated once from whatever was saved, even if a later chunk fails.
  const saveFitmentsBulk=async(pairs)=>{
    const have=new Set(partFitments.map(f=>`${f.part_id}|${f.vehicle_id}`));
    const seen=new Set();
    const todo=[];
    for(const pr of pairs){
      const k=`${pr.part_id}|${pr.vehicle_id}`;
      if(have.has(k)||seen.has(k)) continue;
      seen.add(k); todo.push({part_id:pr.part_id,vehicle_id:pr.vehicle_id,notes:""});
    }
    if(!todo.length) return 0;
    const added=[];
    try{
      for(let i=0;i<todo.length;i+=200){
        const chunk=todo.slice(i,i+200);
        const r=await api.upsert("part_fitments",chunk);
        if(r&&!Array.isArray(r)&&(r.code||r.message)) throw new Error(r.message||r.code);
        added.push(...(Array.isArray(r)&&r.length?r:chunk));
      }
    } finally {
      if(added.length){
        setPartFitments(prev=>{
          const have2=new Set(prev.map(f=>`${f.part_id}|${f.vehicle_id}`));
          return [...prev,...added.filter(f=>!have2.has(`${f.part_id}|${f.vehicle_id}`))];
        });
        showToast(`${added.length} link${added.length!==1?"s":""} added`);
      }
    }
    return added.length;
  };
  // Admin shortcut in the Shop: remove ONE part's link to the vehicle(s) picked in the vehicle filter
  // (the part stays in inventory and on every other vehicle).
  const unlinkPartFromSelection=async(p)=>{
    const sel=shopFilterSel;
    if(!sel) return;
    const vids=new Set(sel.vehicles.map(v=>String(v.id)));
    setUnlinkArm(null);
    try{
      let rows=partFitments.filter(f=>String(f.part_id)===String(p.id)&&vids.has(String(f.vehicle_id)));
      if(rows.some(r=>r.id==null)){ // rows fetched without their id — look them up
        const fresh=await api.fresh("part_fitments",`part_id=eq.${p.id}&select=*`);
        rows=(Array.isArray(fresh)?fresh:[]).filter(f=>vids.has(String(f.vehicle_id)));
      }
      if(!rows.length) return;
      for(const r of rows){
        const res=await api.delete("part_fitments","id",r.id);
        if(res&&!Array.isArray(res)&&(res.code||res.message)) throw new Error(res.message||res.code);
      }
      const gone=new Set(rows.map(r=>`${r.part_id}|${r.vehicle_id}`));
      setPartFitments(prev=>prev.filter(f=>!gone.has(`${f.part_id}|${f.vehicle_id}`)));
      setVehicleFilterIds(prev=>{ if(!prev) return prev; const n=new Set(prev); n.delete(String(p.id)); return n.size?n:new Set(["__none__"]); });
      showToast(`✂ Unlinked from ${sel.vehicles.map(v=>v.code||v.model).join(", ")}`);
    }catch(e){ showToast("❌ Unlink failed: "+(e.message||e),"err"); }
  };
  const deleteFitment=async(id)=>{
    await api.delete("part_fitments","id",id);
    setPartFitments(prev=>prev.filter(f=>String(f.id)!==String(id)));
    showToast("Removed","err");
  };
  // Auto-logged (not user-initiated) when a Vehicle Fits search comes up empty —
  // parks the missing model in the existing Vehicle Requests review queue (tagged
  // source:"fitment_search", carrying part_id/part_sku) so it can be reviewed and
  // approved from one central place instead of created inline per-part. Silent
  // best-effort: never surfaces an error to the user, this is background telemetry.
  const logVehicleFitmentMiss=async(partId,partSku,make,model)=>{
    const modelTrim=(model||"").trim();
    if(!modelTrim||!partId) return;
    const dup=vehicleRequests.some(r=>
      r.source==="fitment_search" && r.status==="pending" &&
      String(r.part_id)===String(partId) &&
      (r.model||"").trim().toUpperCase()===modelTrim.toUpperCase());
    if(dup) return;
    try{
      const res=await api.insert("vehicle_requests",{
        source:"fitment_search", part_id:partId, part_sku:partSku||null,
        make:(make||"").trim()||null, model:modelTrim,
        status:"pending", requested_by:user.id,
        branch_id: currentBranch?.id||user.branch_id||null,
      });
      const row=Array.isArray(res)&&res[0]?res[0]:null;
      if(row) setVehicleRequests(prev=>[row,...prev]);
    }catch{/* best-effort background log, don't disrupt the user's search */}
  };
  // Same as saveFitment but for a supplier's own self-added part (supplier_parts.id,
  // not a real parts.id) — links via part_fitments.supplier_part_id instead of
  // part_id so self-added parts can share the exact same Vehicle Fits UI/table as
  // existing-catalogue parts. deleteFitment above works unchanged for either kind
  // since it just deletes by the fitment row's own id.
  const saveSupplierSelfFitment=async(supplierPartId,vehicleId)=>{
    const r=await api.upsert("part_fitments",{supplier_part_id:supplierPartId,vehicle_id:vehicleId});
    if(r&&!Array.isArray(r)&&(r.code||r.message)) throw new Error(r.message||r.code);
    const row=Array.isArray(r)&&r[0]?r[0]:{supplier_part_id:supplierPartId,vehicle_id:vehicleId};
    setPartFitments(prev=>{
      const exists=prev.find(f=>String(f.supplier_part_id)===String(supplierPartId)&&String(f.vehicle_id)===String(vehicleId));
      return exists?prev.map(f=>(String(f.supplier_part_id)===String(supplierPartId)&&String(f.vehicle_id)===String(vehicleId))?{...f,...row}:f):[...prev,row];
    });
    showToast("Vehicle linked");
  };

  // Every table scoped by workshop_id — used to fully wipe a workshop account.
  // workshop_stock_moves is deliberately excluded: it has no workshop_id column
  // (only stock_id), so a handful of orphaned log rows may remain — harmless clutter,
  // not linked data that could resurface under a different workshop.
  const WORKSHOP_SCOPED_TABLES=["workshop_jobs","workshop_job_items","workshop_invoices","workshop_quotes",
    "workshop_customers","workshop_vehicles","workshop_stock","workshop_services","workshop_suppliers",
    "workshop_documents","workshop_users","workshop_bookings","ws_supplier_requests","ws_supplier_quotes",
    "ws_supplier_invoices","ws_supplier_invoice_items","ws_supplier_payments","ws_supplier_returns",
    "ws_purchase_orders","ws_po_items","ws_licence_renewals","ws_sq_replies","ws_shop_requests",
    "branch_stock_requests","workshop_job_messages"];
  const deleteWorkshopAccount=async(targetWsId)=>{
    await Promise.all(WORKSHOP_SCOPED_TABLES.map(t=>api.delete(t,"workshop_id",targetWsId).catch(()=>{})));
    await api.delete("workshop_profiles","id",targetWsId).catch(()=>{});
    await api.delete("users","id",targetWsId).catch(()=>{});
    if(String(adminActingAsWsId)===String(targetWsId)) switchActingAsWorkshop("");
    setAllWsProfiles(prev=>prev.filter(p=>String(p.id)!==String(targetWsId)));
    setUsers(prev=>prev.filter(u=>String(u.id)!==String(targetWsId)));
    showToast("Workshop account deleted","err");
  };
  // parts.sku is derived from vehicle.code (e.g. "CR050B-002NH" under code "CR050B"),
  // and the fitment-suggestion logic (RfqVehicles VehicleFitmentTab) matches a part's
  // SKU prefix straight back to vehicles.code — so renaming a vehicle's code without
  // renaming its parts' SKUs would silently break that match. Cascade the rename here.
  const renameVehicleCodeInParts=async(oldCode,newCode)=>{
    const affected=parts.filter(p=>p.sku===oldCode||(p.sku||"").toUpperCase().startsWith(oldCode+"-"));
    if(!affected.length) return;
    const updates=affected.map(p=>({
      id:p.id,
      sku:newCode+p.sku.slice(oldCode.length),
      name:p.name&&p.name.includes(`=${oldCode}-`)?p.name.split(`=${oldCode}-`).join(`=${newCode}-`):p.name,
    }));
    await Promise.all(updates.map(u=>api.patch("parts","id",u.id,{sku:u.sku,name:u.name})));
    setParts(prev=>prev.map(p=>{
      const u=updates.find(x=>x.id===p.id);
      return u?{...p,sku:u.sku,name:u.name}:p;
    }));
  };
  const saveVehicle=async(v)=>{
    const {id, ...data} = v;
    const existing = id ? vehicles.find(x=>String(x.id)===String(id)) : null;
    const oldCode = (existing?.code||"").trim().toUpperCase();
    const newCode = (data.code||"").trim().toUpperCase();
    const codeChanged = id && oldCode && newCode && oldCode!==newCode;
    // Pre-check for a SKU collision before writing anything, so a blocked rename
    // never leaves the vehicle record and its parts out of sync with each other.
    if(codeChanged && parts.some(p=>p.sku===newCode||(p.sku||"").toUpperCase().startsWith(newCode+"-"))){
      throw new Error("sku_conflict");
    }
    const res = id ? await api.patch("vehicles","id",id,data) : await api.insert("vehicles",data);
    if(res?.code||res?.message){
      if(res.code==="23505"&&(res.message||"").includes("code")){throw new Error("code_exists");}
      showToast("Unable to save vehicle","err");throw new Error("save failed");
    }
    if(codeChanged) await renameVehicleCodeInParts(oldCode,newCode);
    await refreshTables("vehicles"); showToast("Vehicle saved");
    const saved = Array.isArray(res) ? res[0] : res;
    return saved || (id ? {id, ...data} : null);
  };
  const deleteVehicle=async(id)=>{
    await api.delete("vehicles","id",id);
    await refreshTables("vehicles"); showToast("Deleted","err");
  };
  // updates: [{id, code}, ...] — caller orders highest-code-first so no two rows ever
  // briefly share a code mid-shift. One refresh at the end, not per-row.
  const shiftVehicleCodes=async(updates)=>{
    if(!updates?.length) return;
    for(const {id,code} of updates){
      const res = await api.patch("vehicles","id",id,{code});
      if(res?.code||res?.message){ showToast("Unable to shift codes","err"); throw new Error("shift failed"); }
    }
    await refreshTables("vehicles");
  };
  const deletePart=async(id)=>{const p=parts.find(pt=>pt.id===id);setBusyMsg(`Deleting ${p?.sku||""}${p?.name?" · "+p.name:""}`);const t0=Date.now();try{if(p)await logInv(p,p.stock,0,"Delete Part","Deleted");await Promise.all([api.delete("part_suppliers","part_id",id),api.delete("part_fitments","part_id",id),api.delete("parts","id",id)]);setParts(prev=>prev.filter(pt=>String(pt.id)!==String(id)));db.parts.delete(id).catch(()=>{});setPartSuppliers(prev=>prev.filter(ps=>String(ps.part_id)!==String(id)));setPartFitments(prev=>prev.filter(f=>String(f.part_id)!==String(id)));const ms=Date.now()-t0;showToast(`Deleted in ${ms<1000?(ms+"ms"):((ms/1000).toFixed(1)+"s")}`,"err");}finally{setBusyMsg(null);}};
  const approvePart=async(id)=>{await api.patch("parts","id",id,{review_status:null,created_by_branch_id:null});await refreshTables("parts");showToast("✅ Part approved");};
  const applyAdjust=async(part,nq,reason)=>{
    await api.patch("parts","id",part.id,{stock:nq});
    await logInv(part,part.stock,nq,"Manual Adj.",reason||"Manual");
    setParts(prev=>prev.map(p=>String(p.id)===String(part.id)?{...p,stock:nq}:p));
    db.parts.update(part.id,{stock:nq}).catch(()=>{});
    closeM("adjust");
    showToast(`Stock → ${nq}`);
    if(nq<part.stock) await checkAutoReorder(part.id,nq);
    // Branch: also update branch_stock and check branch reorder
    if(_bId&&nq<part.stock){
      const bs=branchStock.find(b=>String(b.branch_id)===String(_bId)&&String(b.part_id)===String(part.id));
      if(bs?.id){await api.patch("branch_stock","id",bs.id,{stock:nq,updated_at:new Date().toISOString()});await checkAutoReorder(part.id,nq,_bId);}
    }
  };

  // Suppliers
  const saveSupplier=async(data)=>{
    const es=mData("editSupplier");
    if(es){
      // only allow editing branch-owned suppliers (or admin editing any)
      if(role!=="admin"&&es.branch_id!==user.branch_id)return showToast("Cannot edit a global supplier","err");
      await api.patch("suppliers","id",es.id,data);
    } else {
      await api.upsert("suppliers",{...data,...(isBranchUser?{branch_id:user.branch_id}:{})});
    }
    await refreshTables("suppliers");closeM("editSupplier");showToast(es?"Supplier updated":"Supplier added");
  };
  // Several logins per supplier: each is its own users row (role "supplier", same supplier_id).
  // supplier_role "owner" can manage the team from the portal; "staff" cannot.
  const createSupplierPortalLogin=async({username,password,name,supplier_role})=>{
    const es=mData("editSupplier");
    if(!es?.id)return;
    const existing=await api.fresh("users",`username=ilike.${encodeURIComponent(username)}&select=id`);
    if(Array.isArray(existing)&&existing.length>0){showToast(`Username "${username}" already exists`,"err");return;}
    const res=await api.upsert("users",{username,password,role:"supplier",supplier_id:es.id,name:(name||"").trim()||es.name,supplier_role:supplier_role||"staff"});
    if(res&&!Array.isArray(res)&&(res.code||res.message)){showToast(`❌ ${res.message||res.code}`,"err");return;}
    await refreshTables("users");
    showToast(`✅ Portal login created for ${(name||"").trim()||es.name}`);
  };
  const deleteSupplierPortalUser=async(userId)=>{
    if(!window.confirm("Remove this portal login? They will no longer be able to sign in."))return;
    await api.delete("users","id",userId);
    await refreshTables("users");
    showToast("Login removed");
  };
  // ── Supplier portal: the supplier's own team management ──
  const addSupplierTeamUser=async({username,password,name,supplier_role})=>{
    if(user.supplier_role==="staff"){showToast("Only the account owner can add users","err");return false;}
    const existing=await api.fresh("users",`username=ilike.${encodeURIComponent(username)}&select=id`);
    if(Array.isArray(existing)&&existing.length>0){showToast(`Username "${username}" is already taken`,"err");return false;}
    const res=await api.upsert("users",{username,password,role:"supplier",supplier_id:user.supplier_id,name:name||username,supplier_role:supplier_role||"staff"});
    if(res&&!Array.isArray(res)&&(res.code||res.message)){showToast(`❌ ${res.message||res.code}`,"err");return false;}
    showToast(`✅ ${name||username} added`);
    await reloadSupplierParts();
    return true;
  };
  const resetSupplierTeamPassword=async(userId,password)=>{
    if(user.supplier_role==="staff"&&String(userId)!==String(user.id)){showToast("Only the account owner can reset other passwords","err");return false;}
    await api.patch("users","id",userId,{password});
    showToast("✅ Password updated");
    return true;
  };
  const removeSupplierTeamUser=async(userId)=>{
    if(user.supplier_role==="staff"){showToast("Only the account owner can remove users","err");return false;}
    if(String(userId)===String(user.id)){showToast("You can't remove your own login","err");return false;}
    await api.delete("users","id",userId);
    showToast("Login removed");
    await reloadSupplierParts();
    return true;
  };
  // One-time link (valid 7 days) the supplier opens to choose their own username + password.
  const createSupplierSetupLink=async()=>{
    const es=mData("editSupplier");
    if(!es?.id)return "";
    const token=makeToken()+makeToken();
    const expires=new Date(Date.now()+7*24*3600*1000).toISOString();
    await api.patch("suppliers","id",es.id,{setup_token:token,setup_token_expires:expires});
    return `${window.location.origin}${window.location.pathname}?supplier_setup=${token}`;
  };
  const resetSupplierPortalPassword=async(userId,password)=>{
    await api.patch("users","id",userId,{password});
    await refreshTables("users");
    showToast("✅ Password updated");
  };
  const saveSupplierPart=async(data)=>{
    const {id,...rest}=data;
    const payload={...rest,supplier_id:user.supplier_id,cost_price:data.cost_price===""?null:+data.cost_price,
      suggested_price:data.suggested_price===""||data.suggested_price==null?null:+data.suggested_price};
    let res;
    const prevOwn=id?supplierParts.find(p=>p.id===id):null;
    try{
      res=id?await api.patch("supplier_parts","id",id,payload):await api.upsert("supplier_parts",payload);
    }catch(err){
      // A thrown network/fetch error (not a structured Supabase error object)
      // never hit the check below, so it failed with literally nothing shown —
      // this is that missing feedback.
      showToast(`❌ Save failed: ${err.message||"network error"}`,"err");
      return false;
    }
    if(res&&!Array.isArray(res)&&(res.code||res.message)){
      showToast(`❌ Save failed: ${res.message||res.code}`,"err");
      return false;
    }
    // A successful PATCH that matches zero rows still returns [] (not an error) —
    // e.g. this part's id no longer exists — so an empty result on an update is
    // itself a failure, not silently "nothing to report".
    if(id&&Array.isArray(res)&&res.length===0){
      showToast("❌ Save failed: no matching part found — it may have been deleted or recreated with a different id","err");
      return false;
    }
    if(prevOwn){
      for(const field of ["name","chinese_desc","image_url","part_code","category"]) if(payload[field]!==undefined) logPartChange({partId:id,sku:prevOwn.part_code,name:payload.name||prevOwn.name,supplierIds:[user.supplier_id],source:"own",field,oldV:prevOwn[field],newV:payload[field]});
      if(payload.photos!==undefined) logPhotoChange({partId:id,sku:prevOwn.part_code,name:payload.name||prevOwn.name,supplierIds:[user.supplier_id],source:"own",prevArr:prevOwn.photos,nextArr:payload.photos});
    }
    await reloadSupplierParts();
    showToast(data.id?"✅ Part updated":"✅ Part added");
    return true;
  };
  // Fixing name/OE/fitment on a catalogue-linked part (parts table) right from
  // Receive Stock — unlike supplier_parts, this record is shared with admin and
  // every other supplier of the same part, so a save here updates what everyone
  // sees, not just this supplier's own listing (stock/bin_location/cost stay on
  // their own part_suppliers link row and are untouched by this).
  // ExtraPhotosStrip autosaves straight to the DB the moment a photo is added/deleted, so log it
  // then (and sync local state so the later Save doesn't log the same change twice).
  const logCatalogPhotosAutosaved=(part,nextArr)=>{
    const cur=supplierExistingParts.find(p=>p.id===part.id)||part;
    logPhotoChange({partId:part.id,sku:part.sku,name:part.name,supplierIds:[user.supplier_id],source:"catalogue",prevArr:cur.photos,nextArr});
    setSupplierExistingParts(prev=>prev.map(p=>p.id===part.id?{...p,photos:nextArr}:p));
  };
  const updateCatalogPartDetails=async({id,name,oe_number,make,model,year_range,image_url,photos})=>{
    const payload={name,oe_number:oe_number||null,make:make||null,model:model||null,year_range:year_range||null,
      ...(image_url!==undefined?{image_url}:{}),...(photos!==undefined?{photos}:{})};
    const prevCat=supplierExistingParts.find(p=>p.id===id);
    const res=await api.patch("parts","id",id,payload);
    if(res&&!Array.isArray(res)&&(res.code||res.message)){
      showToast(`❌ Update failed: ${res.message||res.code}`,"err");
      return false;
    }
    if(prevCat){
      for(const field of ["name","oe_number","make","model","year_range","image_url"]) if(payload[field]!==undefined) logPartChange({partId:id,sku:prevCat.sku,name,supplierIds:[user.supplier_id],source:"catalogue",field,oldV:prevCat[field],newV:payload[field]});
      if(payload.photos!==undefined) logPhotoChange({partId:id,sku:prevCat.sku,name,supplierIds:[user.supplier_id],source:"catalogue",prevArr:prevCat.photos,nextArr:payload.photos});
    }
    setSupplierExistingParts(prev=>prev.map(p=>p.id===id?{...p,...payload}:p));
    showToast("✅ Part details updated");
    return true;
  };
  // Minimal add-a-part, used inline from Receive Stock when the item being
  // unpacked isn't in the catalogue yet — unlike saveSupplierPart (used by the
  // full My Parts form), this returns the created row itself so the invoice form
  // can immediately use its id as a line item, without a second round trip.
  const quickAddSupplierPart=async({partCode,name,costPrice,suggestedPrice,oeNumber,make,model,yearRange})=>{
    const res=await api.upsert("supplier_parts",{
      part_code:partCode.trim().toUpperCase(),name:name.trim(),
      cost_price:costPrice===""?null:+costPrice,suggested_price:suggestedPrice?+suggestedPrice:null,stock:0,supplier_id:user.supplier_id,
      oe_number:oeNumber?.trim()||null,make:make?.trim()||null,model:model?.trim()||null,year_range:yearRange?.trim()||null,
    });
    const row=Array.isArray(res)&&res[0];
    if(!row){showToast("Failed to add part","err");return null;}
    await reloadSupplierParts();
    showToast("✅ New part added");
    return row;
  };
  const deleteSupplierPart=async(id)=>{
    await api.delete("supplier_parts","id",id);
    await reloadSupplierParts();
    showToast("Deleted","err");
  };
  // Setting a price on a supplier's self-added part "graduates" it into a real
  // Inventory part — until now it only ever lived in supplier_parts (invisible to
  // admin's Inventory search/list even after being priced). Once priced: create
  // the real parts row, link it back to the supplier via part_suppliers (so it
  // shows up as an "Existing Catalogue" item in that supplier's own portal from
  // now on, not "Added by You"), re-point any fitments/queries that referenced
  // the old supplier_part_id, then remove the now-redundant supplier_parts row.
  // price=0/falsy just clears the price and leaves it un-graduated, same as before.
  const setSupplierPartPrice=async(id,price)=>{
    if(!price){
      await api.patch("supplier_parts","id",id,{price:null});
      await reloadAllSupplierParts();
      showToast("Price cleared");
      return;
    }
    const sp=allSupplierParts.find(p=>String(p.id)===String(id));
    if(!sp){ showToast("Part not found","err"); return; }
    const supplier=suppliers.find(s=>String(s.id)===String(sp.supplier_id));
    const supplierCode=supplier?.code||supplier?.name||"SUP";
    setBusyMsg(`Setting price for ${supplierCode}-${sp.part_code}…`);
    const chk=(r,label)=>{ if(r&&!Array.isArray(r)&&(r.code||r.message)) throw new Error(`${label}: ${r.message||r.code}`); return r; };
    try{
      const newPartPayload={
        sku:`${supplierCode}-${sp.part_code}`, name:sp.name||"", chinese_desc:sp.chinese_desc||"",
        category:sp.category||"", price:+price, cost_price:+sp.cost_price||0, stock:+sp.stock||0,
        image_url:sp.image_url||"", photos:Array.isArray(sp.photos)?sp.photos:[],
        make:sp.make||"", model:sp.model||"", year_range:sp.year_range||"", oe_number:sp.oe_number||"",
      };
      const r=chk(await api.upsert("parts",newPartPayload),"Create part");
      const newPart=Array.isArray(r)&&r[0]?r[0]:null;
      if(!newPart?.id) throw new Error("Create part: no row returned");
      const linkR=chk(await api.upsert("part_suppliers",{
        part_id:newPart.id, supplier_id:sp.supplier_id, supplier_part_no:sp.part_code,
        supplier_price:sp.cost_price||null, suggested_price:sp.suggested_price||null,
      }),"Link supplier");
      const newLink=Array.isArray(linkR)&&linkR[0]?linkR[0]:null;
      // Re-point anything that referenced the old supplier_part_id onto the new real part.
      await Promise.all([
        api.patch("part_fitments","supplier_part_id",sp.id,{part_id:newPart.id,supplier_part_id:null}).catch(()=>{}),
        api.patch("customer_queries","supplier_part_id",sp.id,{part_id:newPart.id,supplier_part_id:null}).catch(()=>{}),
        // Past purchase invoice lines recorded this part as source_type "own" — without this,
        // deleting the supplier_parts row below orphans them (Edit opens on a near-empty record).
        api.patch("supplier_purchase_invoice_items","supplier_part_id",sp.id,{source_type:"catalogue",part_id:newPart.id,part_suppliers_id:newLink?.id||null,supplier_part_id:null}).catch(()=>{}),
      ]);
      await api.delete("supplier_parts","id",sp.id);
      // parts/part_suppliers/part_fitments are large tables — update local state
      // directly instead of refetching (see memory: refreshTables("parts") ~28s).
      setParts(prev=>[...prev,newPart]);
      if(newLink) setPartSuppliers(prev=>[...prev,newLink]);
      setPartFitments(prev=>prev.map(f=>String(f.supplier_part_id)===String(sp.id)?{...f,part_id:newPart.id,supplier_part_id:null}:f));
      setCustomerQueries(prev=>prev.map(q=>String(q.supplier_part_id)===String(sp.id)?{...q,part_id:newPart.id,supplier_part_id:null}:q));
      await reloadAllSupplierParts();
      showToast(`✅ ${newPartPayload.sku} is now live in Inventory`);
    } catch(e){
      showToast(`❌ ${e.message||"Failed to set price"}`,"err");
    } finally {
      setBusyMsg(null);
    }
  };
  const dismissSupplierCostUpdate=async(linkId)=>{
    await api.patch("part_suppliers","id",linkId,{cost_updated_at:null});
    setSupplierCostUpdates(prev=>prev.filter(l=>l.id!==linkId));
  };
  // Shared by the single "Update Price" flow (pre-fills the PartModal) and the
  // bulk-approve flow below — the supplier's own suggested retail price if they
  // gave one, else the top markup % on the new cost (that supplier's own numbers
  // if they've set any, else the shop default), or the part's current price if
  // that's already higher (never auto-suggest a cut).
  const resolveCostUpdateNewPrice=(link,p)=>{
    const newCost=+link.supplier_price||0;
    const fallbackSupplier=suppliers.find(s=>String(s.id)===String(link.supplier_id));
    const fallbackMarginOptions=(fallbackSupplier?.margin_options?.length?fallbackSupplier.margin_options:null)
      ||(settings.margin_options?.length?settings.margin_options:null)||[30,25,22];
    const suggestedFallback=newCost>0?Math.round((newCost*(1+fallbackMarginOptions[0]/100))/10)*10:0;
    return {newCost, newSellPrice:Math.max(+link.suggested_price||suggestedFallback,+p.price||0)};
  };
  // Bulk-apply the same "Update Price" logic across many cost-update links at
  // once, without opening the part editor for each — admin reviewing 40+ supplier
  // cost updates individually was the actual blocker for prices ever going live.
  // Every failure/skip is tracked and reported — silently swallowing them made an
  // earlier version of this look like "nothing happened" with no way to tell why.
  const bulkApproveSupplierCostUpdates=async(links)=>{
    if(!links.length) return;
    setBusyMsg(`Approving ${links.length} price update${links.length!==1?"s":""}…`);
    let ok=0, unchanged=0, failed=0; let firstError="";
    try{
      await Promise.all(links.map(async link=>{
        // parts may still be mid-load (background sync) — fall back to a fresh
        // fetch instead of silently skipping if it's not in local state yet.
        let p=parts.find(pt=>String(pt.id)===String(link.part_id));
        if(!p){
          const fresh=await api.fresh("parts",`id=eq.${link.part_id}&select=*`).catch(()=>null);
          p=Array.isArray(fresh)&&fresh[0]?fresh[0]:null;
        }
        if(!p){ failed++; firstError=firstError||`Part #${link.part_id} not found`; return; }
        const {newCost,newSellPrice}=resolveCostUpdateNewPrice(link,p);
        const origPrice=p.price, origCost=p.cost_price;
        if(+origPrice===+newSellPrice&&+origCost===+newCost){ unchanged++; await dismissSupplierCostUpdate(link.id); return; }
        const d2={cost_price:newCost, price:newSellPrice};
        if(+origPrice!==+newSellPrice) d2.price_updated_at=new Date().toISOString();
        const result=await api.patch("parts","id",p.id,d2);
        if(!Array.isArray(result)||!result.length){
          failed++;
          firstError=firstError||(result&&result.message)||`${p.sku||p.id}: save failed`;
          return;
        }
        ok++;
        if(+origPrice!==+newSellPrice||+origCost!==+newCost){
          api.insert("part_price_history",{part_id:p.id,sku:p.sku,old_price:origPrice||null,new_price:newSellPrice||null,
            old_cost_price:origCost||null,new_cost_price:newCost||null,source:"admin_edit",changed_by:user.name||user.username||""}).catch(()=>{});
        }
        const updated={...p,...d2};
        setParts(prev=>prev.map(pt=>String(pt.id)===String(p.id)?updated:pt));
        db.parts.put(updated).catch(()=>{});
        await dismissSupplierCostUpdate(link.id);
      }));
      if(failed>0) showToast(`⚠️ ${ok} updated, ${failed} failed (${firstError})${unchanged?`, ${unchanged} already matched`:""}`,"err");
      else showToast(`✅ ${ok} price${ok!==1?"s":""} updated${unchanged?`, ${unchanged} already matched (dismissed)`:""}`);
    } finally {
      setBusyMsg(null);
    }
  };
  const replySupplierQuery=async(id,data)=>{
    await api.patch("customer_queries","id",id,data);
    setSupplierQueries(p=>p.map(q=>q.id===id?{...q,...data}:q));
    showToast("✅ Reply sent to customer!");
  };
  // Supplier updating their own cost price on a part already in the main inventory —
  // patches the part_suppliers link row (supplier_price), never parts.cost_price
  // directly, so this can never silently change admin's own margin numbers.
  // suggestedPrice is just a hint for admin's "Supplier Pricing" review — it never
  // touches parts.price itself. imageUrl (if changed) does patch parts.image_url
  // directly since the product photo isn't admin-exclusive like name/price/stock.
  const updateSupplierCostPrice=async(part,{price,suggestedPrice,imageUrl,photos})=>{
    // cost_updated_at flags this link for admin's "Supplier Pricing" review list —
    // cleared (not just left stale) once admin dismisses/reviews it, so the flag
    // means "needs a look", not "was ever changed".
    await api.patch("part_suppliers","id",part._linkId,{supplier_price:price,suggested_price:suggestedPrice??null,cost_updated_at:new Date().toISOString()});
    const photoChanged=imageUrl!=null&&imageUrl!==part.image_url;
    // parts.photos is jsonb — Supabase already returns it as a real array, not a
    // JSON string (same convention as the main Inventory PartModal), so this is
    // just a defensive normalize, not a parse of stringified JSON.
    const prevPhotos=Array.isArray(part.photos)?part.photos:[];
    const photosChanged=photos!=null&&JSON.stringify(photos)!==JSON.stringify(prevPhotos);
    if(photoChanged||photosChanged) await api.patch("parts","id",part.id,{...(photoChanged?{image_url:imageUrl}:{}),...(photosChanged?{photos}:{})});
    {
      const cur=supplierExistingParts.find(p=>p._linkId===part._linkId)||part;
      if(photoChanged) logPartChange({partId:part.id,sku:part.sku,name:part.name,supplierIds:[user.supplier_id],source:"catalogue",field:"image_url",oldV:cur.image_url,newV:imageUrl});
      if(photosChanged) logPhotoChange({partId:part.id,sku:part.sku,name:part.name,supplierIds:[user.supplier_id],source:"catalogue",prevArr:cur.photos,nextArr:photos});
    }
    setSupplierExistingParts(prev=>prev.map(p=>p._linkId===part._linkId?{...p,_supplierPrice:price,_suggestedPrice:suggestedPrice??null,...(photoChanged?{image_url:imageUrl}:{}),...(photosChanged?{photos}:{})}:p));
    api.insert("part_price_history",{part_id:part.id,sku:part.sku,old_cost_price:part._supplierPrice||null,new_cost_price:price||null,
      source:"supplier_cost_update",changed_by:user.supplier_name||user.supplier_code||user.username||""}).catch(()=>{});
    showToast("✅ Cost price updated");
  };
  // Supplier self-editing their own business details (company name, address,
  // contact, phone, supplier type) — patches suppliers directly, then updates
  // supplierProfile (same live-state pattern as margin/discount above) so the
  // portal and the PDF export both reflect the change immediately.
  const updateSupplierBusinessInfo=async(data)=>{
    if(!user.supplier_id) return;
    await api.patch("suppliers","id",user.supplier_id,data);
    setSupplierProfile(prev=>({...prev,...data}));
    showToast("✅ Business info updated");
  };

  // ═══ SUPPLIER-OWNED STOCK ═══
  // Suppliers hold their own stock (qty + location) for both kinds of parts they sell:
  // catalogue-linked (stock/bin_location live on their part_suppliers link row) and
  // self-added (stock/bin_location live on supplier_parts directly). VelGenius's own
  // parts.stock is never touched by any of this — see updateOrderStatus, which now
  // skips any line item attributed to a supplier.
  const saveSupplierStockField=async(sourceType,id,{stock,binLocation})=>{
    const table=sourceType==="catalogue"?"part_suppliers":"supplier_parts";
    const patch={};
    if(stock!=null) patch.stock=Math.max(0,+stock||0);
    if(binLocation!=null) patch.bin_location=binLocation;
    const prev=sourceType==="catalogue"?supplierExistingParts.find(p=>p._linkId===id):supplierParts.find(p=>p.id===id);
    const before=+(sourceType==="catalogue"?prev?._supplierStock:prev?.stock)||0;
    await api.patch(table,"id",id,patch);
    if(stock!=null&&patch.stock!==before){
      Promise.resolve(api.insert("supplier_stock_logs",{
        id:makeId("SSL"),supplier_id:user.supplier_id,source_type:sourceType,
        part_suppliers_id:sourceType==="catalogue"?id:null,supplier_part_id:sourceType==="own"?id:null,
        item_name:prev?.name||"",sku:(sourceType==="catalogue"?prev?.sku:prev?.part_code)||"",
        change_qty:patch.stock-before,before_qty:before,after_qty:patch.stock,reason:"manual_edit",
        created_by:user.name||user.username,created_by_role:user.role==="supplier"?"supplier":"admin",created_at:new Date().toISOString(),
      })).then(()=>reloadSupplierParts()).catch(()=>{});
    }
    if(sourceType==="catalogue"){
      setSupplierExistingParts(prev=>prev.map(p=>p._linkId===id?{...p,...(stock!=null?{_supplierStock:patch.stock}:{}),...(binLocation!=null?{_supplierBinLocation:binLocation}:{})}:p));
    } else {
      setSupplierParts(prev=>prev.map(p=>p.id===id?{...p,...patch}:p));
    }
  };

  // One-time cleanup: now that this supplier tracks their own stock (part_suppliers.
  // stock), the old parts.stock number still showing on their catalogue-linked cards
  // is VelGenius's own (shared) inventory field — leaving it non-zero would make it
  // look like VelGenius also physically holds these units. Zeroes just this
  // supplier's linked parts, not the main parts table wholesale, and only the ones
  // that actually still show a nonzero count (skips needless writes).
  const zeroOutSupplierMainStock=async()=>{
    // Scoped strictly by this supplier's own SKU prefix (e.g. "MCK-"), not just the
    // part_suppliers link — belt-and-braces so this can never touch a part that
    // merely happens to also be linked to this supplier without actually being one
    // of their own SKUs. Detects the prefix from the actual SKUs (always accurate)
    // rather than trusting user.supplier_code, which falls back to the full company
    // name (not the short SKU prefix) whenever suppliers.code is blank.
    const prefixCounts={};
    for(const p of supplierExistingParts){
      const m=(p.sku||"").match(/^([A-Z0-9]+)-/i);
      if(m) prefixCounts[m[1].toUpperCase()]=(prefixCounts[m[1].toUpperCase()]||0)+1;
    }
    const detectedPrefix=Object.entries(prefixCounts).sort((a,b)=>b[1]-a[1])[0]?.[0]||"";
    const codePrefix=detectedPrefix||(user.supplier_code||user.supplier_name||"").trim().toUpperCase();
    const toZero=supplierExistingParts.filter(p=>+p.stock>0&&codePrefix&&(p.sku||"").toUpperCase().startsWith(codePrefix+"-"));
    if(!toZero.length){showToast("Already zero","err");return;}
    for(const p of toZero){
      await api.patch("parts","id",p.id,{stock:0});
      await logInv(p,p.stock,0,"Moved to Supplier Stock",user.supplier_name||user.supplier_code||"");
    }
    await reloadSupplierParts();
    showToast(`✅ Zeroed VelGenius inventory for ${toZero.length} part${toZero.length>1?"s":""}`);
  };

  // Shared by order confirmation, manual bookings, and stock-take completion — the
  // one place that actually moves a supplier's own stock number and logs it, so the
  // ledger (My Stock Records) always has a complete picture regardless of trigger.
  const deductSupplierStock=async({sourceType,targetId,qty,reason,sourceRefType,sourceRefId,itemName,sku})=>{
    const table=sourceType==="catalogue"?"part_suppliers":"supplier_parts";
    const fresh=await api.fresh(table,`id=eq.${targetId}&select=id,stock`);
    const row=Array.isArray(fresh)&&fresh[0];
    const before=+(row?.stock)||0;
    const after=Math.max(0,before-qty);
    await api.patch(table,"id",targetId,{stock:after});
    await api.insert("supplier_stock_logs",{
      // item_name/sku are captured here (not looked up later) so the ledger stays
      // readable even if the part is later removed or renamed.
      id:makeId("SSL"),supplier_id:user.supplier_id,source_type:sourceType,
      part_suppliers_id:sourceType==="catalogue"?targetId:null,
      supplier_part_id:sourceType==="own"?targetId:null,
      item_name:itemName||"",sku:sku||"",
      change_qty:-qty,before_qty:before,after_qty:after,
      reason,ref_type:sourceRefType||null,ref_id:sourceRefId||null,
      created_by:user.name||user.username,created_at:new Date().toISOString(),
    });
    return after;
  };

  // Supplier confirms one line item from a real Spare Shop order (identified in
  // reloadSupplierParts via partSuppliersId / the "sp_" id prefix) — creates their
  // own booking record (their receipt of the sale) and deducts their stock. Deliberately
  // NOT triggered by admin's Ready-to-Ship click (see updateOrderStatus) — the supplier
  // decides when their own stock actually moves.
  const confirmSupplierOrderItem=async(order,item)=>{
    const isOwn=String(item.partId||"").startsWith("sp_");
    const sourceType=isOwn?"own":"catalogue";
    const targetId=isOwn?item.partId.slice(3):item.partSuppliersId;
    if(!targetId){showToast("Can't identify which of your items this is","err");return;}
    // item.price is already the discounted per-unit price actually charged at checkout
    // (see placeOrder); orig_price/discount_pct only exist on the item when that
    // customer had a discount applied — fall back to price/0 when they didn't.
    const lineTotal=item.price*item.qty;
    const lineSubtotal=(item.orig_price??item.price)*item.qty;
    const bookingRes=await api.insert("supplier_bookings",{
      id:makeId("SB"),supplier_id:user.supplier_id,source_order_id:order.id,
      customer_name:order.customer_name||"",customer_phone:order.customer_phone||"",
      status:"confirmed",created_by:user.name||user.username,
      discount_pct:item.discount_pct||0,subtotal:lineSubtotal,total:lineTotal,
      created_at:new Date().toISOString(),confirmed_at:new Date().toISOString(),
    });
    const bookingRow=Array.isArray(bookingRes)&&bookingRes[0];
    if(!bookingRow){showToast("Failed to confirm","err");return;}
    await api.insert("supplier_booking_items",{
      id:makeId("SBI"),booking_id:bookingRow.id,source_type:sourceType,
      part_id:sourceType==="catalogue"?item.partId:null,supplier_part_id:sourceType==="own"?targetId:null,
      part_suppliers_id:sourceType==="catalogue"?targetId:null, // the actual stock row — needed to restore stock if this booking is later deleted
      part_name:item.name,sku:item.sku||"",qty:item.qty,unit_price:item.price,unit_cost:0,
    });
    await deductSupplierStock({sourceType,targetId,qty:item.qty,reason:"sale",sourceRefType:"order",sourceRefId:order.id,itemName:item.name,sku:item.sku});
    await reloadSupplierParts();
    showToast("✅ Confirmed — stock deducted");
  };

  const convertSupplierBookingToInvoice=async(bookingId)=>{
    await api.patch("supplier_bookings","id",bookingId,{status:"invoiced",invoiced_at:new Date().toISOString()});
    await reloadSupplierParts();
    showToast("🧾 Converted to invoice");
  };

  // Deleting a booking (confirmed or already invoiced) restores whatever stock it
  // deducted first — same "undo" as cancelling a regular order restores parts.stock
  // — logging the reversal so My Stock Records doesn't just silently lose a movement.
  const deleteSupplierBooking=async(bookingId)=>{
    const items=await api.fresh("supplier_booking_items",`booking_id=eq.${bookingId}&select=*`);
    for(const it of (Array.isArray(items)?items:[])){
      const targetId=it.source_type==="catalogue"?it.part_suppliers_id:it.supplier_part_id;
      if(!targetId) continue;
      const table=it.source_type==="catalogue"?"part_suppliers":"supplier_parts";
      const fresh=await api.fresh(table,`id=eq.${targetId}&select=id,stock`);
      const row=Array.isArray(fresh)&&fresh[0];
      const before=+(row?.stock)||0;
      const after=before+it.qty;
      await api.patch(table,"id",targetId,{stock:after});
      await api.insert("supplier_stock_logs",{
        id:makeId("SSL"),supplier_id:user.supplier_id,source_type:it.source_type,
        part_suppliers_id:it.source_type==="catalogue"?targetId:null,
        supplier_part_id:it.source_type==="own"?targetId:null,
        item_name:it.part_name||"",sku:it.sku||"",
        change_qty:it.qty,before_qty:before,after_qty:after,
        reason:"booking_deleted",ref_type:"booking",ref_id:bookingId,
        created_by:user.name||user.username,created_at:new Date().toISOString(),
      });
    }
    await api.delete("supplier_booking_items","booking_id",bookingId);
    await api.delete("supplier_bookings","id",bookingId);
    await reloadSupplierParts();
    showToast("Booking deleted — stock restored","err");
  };

  // Supplier creates a booking directly (no underlying Spare Shop order) — a phone/
  // walk-in sale they're recording themselves. items: [{sourceType,targetId,partId?,name,sku,qty,unitPrice}]
  const createManualSupplierBooking=async({customerName,customerPhone,items,discountPct,subtotal,total})=>{
    if(!customerName?.trim()||!items?.length){showToast("Add a customer name and at least one item","err");return;}
    const bookingRes=await api.insert("supplier_bookings",{
      id:makeId("SB"),supplier_id:user.supplier_id,source_order_id:null,
      customer_name:customerName.trim(),customer_phone:customerPhone||"",
      status:"confirmed",created_by:user.name||user.username,
      discount_pct:discountPct||0,subtotal:subtotal??null,total:total??null,
      created_at:new Date().toISOString(),confirmed_at:new Date().toISOString(),
    });
    const bookingRow=Array.isArray(bookingRes)&&bookingRes[0];
    if(!bookingRow){showToast("Failed to create booking","err");return;}
    for(const it of items){
      await api.insert("supplier_booking_items",{
        id:makeId("SBI"),booking_id:bookingRow.id,source_type:it.sourceType,
        part_id:it.sourceType==="catalogue"?(it.partId||null):null,supplier_part_id:it.sourceType==="own"?it.targetId:null,
        part_suppliers_id:it.sourceType==="catalogue"?it.targetId:null,
        part_name:it.name,sku:it.sku||"",qty:it.qty,unit_price:it.unitPrice,unit_cost:0,
      });
      await deductSupplierStock({sourceType:it.sourceType,targetId:it.targetId,qty:it.qty,reason:"manual_booking",sourceRefType:"booking",sourceRefId:bookingRow.id,itemName:it.name,sku:it.sku});
    }
    await reloadSupplierParts();
    showToast("✅ Booking created — stock deducted");
  };

  // Supplier-side stock take — same start/count/complete shape as the main StockTakePage
  // (startStockTake/saveCountedQty/completeStockTake above), scoped to this supplier's
  // own items across both catalogue links and self-added parts.
  const startSupplierStockTake=async(name)=>{
    const stId=makeId("SST");
    await api.insert("supplier_stock_takes",{
      id:stId,supplier_id:user.supplier_id,name:name||`Stock Take ${today()}`,status:"open",
      created_by:user.name||user.username,created_at:new Date().toISOString(),
    });
    const catalogueItems=supplierExistingParts.map(p=>({
      id:makeId("SSTI"),stock_take_id:stId,source_type:"catalogue",
      part_suppliers_id:p._linkId,supplier_part_id:null,
      item_name:p.name||"",sku:p.sku||"",bin_location:p._supplierBinLocation||"",
      system_qty:+(p._supplierStock)||0,counted_qty:null,variance:null,counted_at:null,
    }));
    const ownItems=supplierParts.map(p=>({
      id:makeId("SSTI"),stock_take_id:stId,source_type:"own",
      part_suppliers_id:null,supplier_part_id:p.id,
      item_name:p.name||"",sku:p.part_code||"",bin_location:p.bin_location||"",
      system_qty:+(p.stock)||0,counted_qty:null,variance:null,counted_at:null,
    }));
    for(const item of [...catalogueItems,...ownItems]) await api.insert("supplier_stock_take_items",item).catch(()=>{});
    await reloadSupplierParts();
    showToast(`✅ Stock take started — ${catalogueItems.length+ownItems.length} items`);
    return stId;
  };

  const loadSupplierStockTakeItems=async(stId)=>{
    const items=await api.fresh("supplier_stock_take_items",`stock_take_id=eq.${stId}&select=*&order=item_name.asc`).catch(()=>[]);
    setSupplierStockTakeItems(Array.isArray(items)?items:[]);
  };

  const saveSupplierCountedQty=async(itemId,countedQty,systemQty)=>{
    const variance=countedQty-systemQty;
    await api.patch("supplier_stock_take_items","id",itemId,{counted_qty:countedQty,variance,counted_at:new Date().toISOString()});
    setSupplierStockTakeItems(prev=>prev.map(i=>i.id===itemId?{...i,counted_qty:countedQty,variance}:i));
  };

  // Scan Stock Take: each physical unit scanned bumps counted_qty by 1 (same additive
  // idea as the old Scan Stock In, but staged on the stock-take item instead of live
  // stock — nothing touches part_suppliers/supplier_parts until Complete, same as a
  // manually-typed count). counted_location is only set when the scan happened at a
  // different bin than the item's system bin_location AND the user confirmed the move
  // (see the red mismatch prompt in SupplierScanStockPage) — left null otherwise, so
  // Complete falls back to the original system location.
  const scanCountSupplierStockTakeItem=async(itemId,foundLocation,moveHere)=>{
    const item=supplierStockTakeItems.find(i=>i.id===itemId);
    if(!item) return;
    const countedQty=(+item.counted_qty||0)+1;
    const patch={counted_qty:countedQty,variance:countedQty-(+item.system_qty||0),counted_at:new Date().toISOString()};
    if(moveHere) patch.counted_location=foundLocation;
    await api.patch("supplier_stock_take_items","id",itemId,patch);
    setSupplierStockTakeItems(prev=>prev.map(i=>i.id===itemId?{...i,...patch}:i));
  };

  // Manual override for a stock-take item (item 7 of the scan-take spec) — lets you
  // type a corrected count/location directly when a label can't be scanned, using the
  // same fields the scan path writes so Complete treats both identically.
  const manualSetSupplierStockTakeItem=async(itemId,countedQty,location)=>{
    const item=supplierStockTakeItems.find(i=>i.id===itemId);
    if(!item) return;
    const patch={counted_qty:countedQty,variance:countedQty-(+item.system_qty||0),counted_at:new Date().toISOString()};
    if(location!=null) patch.counted_location=location.trim();
    await api.patch("supplier_stock_take_items","id",itemId,patch);
    setSupplierStockTakeItems(prev=>prev.map(i=>i.id===itemId?{...i,...patch}:i));
  };

  const completeSupplierStockTake=async(stId)=>{
    const items=await api.fresh("supplier_stock_take_items",`stock_take_id=eq.${stId}&counted_qty=not.is.null&select=*`);
    if(Array.isArray(items)){
      for(const item of items){
        // counted_location (set when a scan-mismatch move was confirmed, or via manual
        // override) wins over the item's original system bin_location — that's the
        // corrected location a stock take exists to establish.
        const finalLocation=(item.counted_location??item.bin_location)||"";
        const locationChanged=finalLocation!==(item.bin_location||"");
        if(item.variance||locationChanged){
          const table=item.source_type==="catalogue"?"part_suppliers":"supplier_parts";
          const targetId=item.source_type==="catalogue"?item.part_suppliers_id:item.supplier_part_id;
          await api.patch(table,"id",targetId,{stock:item.counted_qty,bin_location:finalLocation});
          await api.insert("supplier_stock_logs",{
            id:makeId("SSL"),supplier_id:user.supplier_id,source_type:item.source_type,
            part_suppliers_id:item.source_type==="catalogue"?targetId:null,
            supplier_part_id:item.source_type==="own"?targetId:null,
            item_name:item.item_name||"",sku:item.sku||"",
            change_qty:item.variance,before_qty:item.system_qty,after_qty:item.counted_qty,
            reason:"stock_take",ref_type:"stock_take",ref_id:stId,
            created_by:user.name||user.username,created_at:new Date().toISOString(),
          });
        }
      }
    }
    const completedAt=new Date().toISOString();
    await api.patch("supplier_stock_takes","id",stId,{status:"completed",completed_at:completedAt});
    setSupplierStockTakes(prev=>prev.map(st=>st.id===stId?{...st,status:"completed",completed_at:completedAt}:st));
    await reloadSupplierParts();
    showToast("✅ Stock take completed — stock updated");
  };

  const deleteSupplierStockTake=async(stId)=>{
    if(!window.confirm("Delete this stock take? This can't be undone.")) return;
    await api.delete("supplier_stock_take_items","stock_take_id",stId);
    await api.delete("supplier_stock_takes","id",stId);
    setSupplierStockTakes(prev=>prev.filter(st=>st.id!==stId));
    setSupplierStockTakeItems(prev=>prev.filter(i=>i.stock_take_id!==stId));
    showToast("Deleted","err");
  };

  // Supplier receiving stock onto their own shelf (their own purchase invoice, not
  // one VelGenius issues) — adds qty to whichever stock row each item belongs to
  // (part_suppliers for catalogue items, supplier_parts for self-added ones),
  // records the bin location they typed (only where given, so leaving it blank
  // never wipes out a location already on file), logs the movement, then prints
  // one label per physical unit with a 1/N.."N/N sequence — same seq convention
  // openPartLabelsWindow already uses for multi-copy admin labels.
  // items: [{sourceType,targetId,partId?,name,sku,qty,unitCost,binLocation}]
  // Shared by every stock adjustment the invoice-edit reconciliation below makes
  // (line removed, qty changed, or a new line added) — floors at 0 rather than
  // letting a correction push stock negative (possible if some of it was already
  // sold/moved elsewhere since the original apply), and always logs so the ledger
  // explains exactly what an edit did to live stock, not just to the invoice record.
  const adjustSupplierStockForInvoiceLine=async({sourceType,targetId,deltaQty,itemName,sku,binLocation,reason,refId})=>{
    if(!targetId||!deltaQty) return true;
    const table=sourceType==="catalogue"?"part_suppliers":"supplier_parts";
    const fresh=await api.fresh(table,`id=eq.${targetId}&select=id,stock`);
    const row=Array.isArray(fresh)&&fresh[0];
    const before=+(row?.stock)||0;
    const after=Math.max(0,before+deltaQty);
    const patch={stock:after};
    if(binLocation) patch.bin_location=binLocation;
    await api.patch(table,"id",targetId,patch);
    await api.insert("supplier_stock_logs",{
      id:makeId("SSL"),supplier_id:user.supplier_id,source_type:sourceType,
      part_suppliers_id:sourceType==="catalogue"?targetId:null,
      supplier_part_id:sourceType==="own"?targetId:null,
      item_name:itemName||"",sku:sku||"",
      change_qty:after-before,before_qty:before,after_qty:after,
      reason,ref_type:"purchase_invoice",ref_id:refId,
      created_by:user.name||user.username,created_at:new Date().toISOString(),
    });
    return before+deltaQty>=0; // false means the clamp actually kicked in
  };

  // Editing an invoice whose stock was already applied ("received") can't just
  // rewrite its line items like the pending-invoice path does below — that would
  // silently desync live stock from what the invoice now says. Diffs old vs new
  // items by line id (present on every line already in the DB, absent on any line
  // added fresh in this edit) and adjusts only what actually changed: a removed
  // line reverses its full qty, a kept line with a different qty gets the delta,
  // and a brand-new line (e.g. the other half of a part that turned out to be a
  // left/right pair) adds its full qty — exactly what's needed to split "qty 2,
  // one part" into "qty 1 + qty 1, two parts" without touching anything else.
  const reconcileSupplierPurchaseInvoiceEdit=async({invoiceId,invoiceNo,invoiceDate,fromName,notes,shippingCost,customsCostUsd,exchangeRate,invoiceTotal,items})=>{
    if(!items?.length){showToast("Add at least one item","err");return;}
    const oldItems=await api.fresh("supplier_purchase_invoice_items",`invoice_id=eq.${invoiceId}&select=*`);
    const oldItemsArr=Array.isArray(oldItems)?oldItems:[];
    const oldById=new Map(oldItemsArr.map(it=>[it.id,it]));
    const keptIds=new Set(items.filter(it=>it.id).map(it=>it.id));
    let clamped=false;

    for(const old of oldItemsArr){
      if(keptIds.has(old.id)) continue; // line removed in this edit — reverse it fully
      const ok=await adjustSupplierStockForInvoiceLine({sourceType:old.source_type,targetId:old.source_type==="catalogue"?old.part_suppliers_id:old.supplier_part_id,
        deltaQty:-old.qty,itemName:old.part_name,sku:old.sku,reason:"invoice_edit_removed",refId:invoiceId});
      if(!ok) clamped=true;
    }
    for(const it of items){
      if(!it.id) continue; // handled in the "new line" pass below
      const old=oldById.get(it.id);
      const delta=it.qty-(old?.qty||0);
      if(delta===0) continue;
      const ok=await adjustSupplierStockForInvoiceLine({sourceType:it.sourceType,targetId:it.targetId,deltaQty:delta,
        itemName:it.name,sku:it.sku,binLocation:it.binLocation?.trim(),reason:"invoice_edit_adjusted",refId:invoiceId});
      if(!ok) clamped=true;
    }
    for(const it of items){
      if(it.id) continue; // a genuinely new line added during this edit
      const ok=await adjustSupplierStockForInvoiceLine({sourceType:it.sourceType,targetId:it.targetId,deltaQty:it.qty,
        itemName:it.name,sku:it.sku,binLocation:it.binLocation?.trim(),reason:"invoice_edit_added",refId:invoiceId});
      if(!ok) clamped=true;
    }

    const itemsTotal=items.reduce((s,it)=>s+it.qty*(+it.unitCost||0),0);
    const totalQty=items.reduce((s,it)=>s+it.qty,0);
    const shipping=+shippingCost||0;
    const customsLocal=(+customsCostUsd||0)*(+exchangeRate||0);
    const total=itemsTotal+shipping+customsLocal;
    await api.patch("supplier_purchase_invoices","id",invoiceId,{
      invoice_no:invoiceNo||"",invoice_date:invoiceDate||null,from_name:fromName||"",notes:notes||"",
      shipping_cost:shipping,customs_cost_usd:+customsCostUsd||0,exchange_rate:exchangeRate===""?null:+exchangeRate,
      invoice_total:invoiceTotal===""||invoiceTotal==null?null:+invoiceTotal,
      total,total_qty:totalQty,
    });
    await api.delete("supplier_purchase_invoice_items","invoice_id",invoiceId);
    for(const it of items){
      await api.insert("supplier_purchase_invoice_items",{
        id:makeId("SPII"),invoice_id:invoiceId,source_type:it.sourceType,
        part_id:it.sourceType==="catalogue"?(it.partId||null):null,
        part_suppliers_id:it.sourceType==="catalogue"?it.targetId:null,
        supplier_part_id:it.sourceType==="own"?it.targetId:null,
        part_name:it.name,sku:it.sku||"",qty:it.qty,unit_cost:+it.unitCost||0,bin_location:it.binLocation?.trim()||null,
      });
    }
    await reloadSupplierParts();
    showToast(clamped?"⚠️ Invoice updated — some stock couldn't fully reverse (already moved elsewhere), check My Stock Records":"✅ Invoice updated — stock adjusted to match");
  };

  const saveSupplierPurchaseInvoice=async({invoiceId,invoiceNo,invoiceDate,fromName,notes,shippingCost,customsCostUsd,exchangeRate,invoiceTotal,printLabels,items,labelWin})=>{
    if(!items?.length){showToast("Add at least one item","err");labelWin?.close();return;}
    if(invoiceId){
      // A received invoice's stock is already live — editing it needs the diff-based
      // reconciliation above, not the wholesale delete+reinsert this function does
      // for a still-pending one. Check the CURRENT status fresh rather than trusting
      // whatever the caller passed, same reasoning as the double-apply race fix.
      const freshInv=await api.fresh("supplier_purchase_invoices",`id=eq.${invoiceId}&select=status`);
      if((Array.isArray(freshInv)&&freshInv[0]?.status)==="received"){
        labelWin?.close(); // labels don't apply to a post-hoc edit of an already-stocked invoice
        return reconcileSupplierPurchaseInvoiceEdit({invoiceId,invoiceNo,invoiceDate,fromName,notes,shippingCost,customsCostUsd,exchangeRate,invoiceTotal,items});
      }
    }
    // Landed cost = the items themselves + shipping + customs (paid in USD,
    // converted at the given rate) — shown as one Total so the real cost of this
    // shipment is clear, even though per-item unit_cost stays exactly what was typed
    // (this doesn't redistribute shipping/customs back into each line's unit cost).
    // invoice_total is typed from the actual paper invoice, kept alongside so a
    // mismatch against the computed total is easy to spot later (e.g. a missed line
    // or a wrong unit cost).
    const itemsTotal=items.reduce((s,it)=>s+it.qty*(+it.unitCost||0),0);
    const totalQty=items.reduce((s,it)=>s+it.qty,0);
    const shipping=+shippingCost||0;
    const customsLocal=(+customsCostUsd||0)*(+exchangeRate||0);
    const total=itemsTotal+shipping+customsLocal;
    const headerFields={
      invoice_no:invoiceNo||"",invoice_date:invoiceDate||null,from_name:fromName||"",notes:notes||"",
      shipping_cost:shipping,customs_cost_usd:+customsCostUsd||0,exchange_rate:exchangeRate===""?null:+exchangeRate,
      invoice_total:invoiceTotal===""||invoiceTotal==null?null:+invoiceTotal,
      total,total_qty:totalQty,
    };
    // Recording the invoice and printing labels does NOT touch stock — that's a
    // separate, deliberate step (applySupplierPurchaseInvoiceStock, triggered by
    // "Add Stock to System" once the physical count is actually verified against
    // what's on the labels), so a shipment can be logged and labelled before you've
    // finished checking it without inflating stock counts prematurely.
    let invRow;
    if(invoiceId){
      // Continuing a previously-saved pending invoice — replace its line items
      // wholesale (simplest way to support both editing existing lines and adding
      // new ones) rather than trying to diff old vs new. Safe here specifically
      // because a pending invoice's items have no stock/log side effects yet.
      await api.patch("supplier_purchase_invoices","id",invoiceId,headerFields);
      await api.delete("supplier_purchase_invoice_items","invoice_id",invoiceId);
      invRow={id:invoiceId};
    } else {
      const invRes=await api.insert("supplier_purchase_invoices",{
        id:makeId("SPI"),supplier_id:user.supplier_id,...headerFields,
        status:"pending",created_by:user.name||user.username,created_at:new Date().toISOString(),
      });
      invRow=Array.isArray(invRes)&&invRes[0];
      if(!invRow){showToast("Failed to save invoice","err");labelWin?.close();return;}
    }

    const labelBatches=[];
    for(const it of items){
      await api.insert("supplier_purchase_invoice_items",{
        id:makeId("SPII"),invoice_id:invRow.id,source_type:it.sourceType,
        part_id:it.sourceType==="catalogue"?(it.partId||null):null,
        part_suppliers_id:it.sourceType==="catalogue"?it.targetId:null,
        supplier_part_id:it.sourceType==="own"?it.targetId:null,
        part_name:it.name,sku:it.sku||"",qty:it.qty,unit_cost:+it.unitCost||0,bin_location:it.binLocation?.trim()||null,
      });
      const full=it.sourceType==="catalogue"
        ?supplierExistingParts.find(p=>String(p._linkId)===String(it.targetId))
        :supplierParts.find(p=>String(p.id)===String(it.targetId));
      labelBatches.push({sku:it.sku,name:it.name,binLocation:it.binLocation?.trim()||"",qty:it.qty,
        make:full?.make||"",model:full?.model||"",yearRange:full?.year_range||"",oeNumber:full?.oe_number||""});
    }

    // One label per physical unit, sequenced within its own item (1/3, 2/3, 3/3),
    // all items printed together in one batch/window.
    const labels=[];
    for(const b of labelBatches){
      for(let i=1;i<=b.qty;i++){
        labels.push({sku:b.sku,name:b.name,binLocation:b.binLocation,invoiceNo:invoiceNo||"",seq:b.qty>1?`${i}/${b.qty}`:"",
          make:b.make,model:b.model,yearRange:b.yearRange,oeNumber:b.oeNumber});
      }
    }
    if(printLabels!==false&&labels.length) openPartLabelsWindow(labels,{widthMm:settings?.part_label_w||98,heightMm:settings?.part_label_h||45,shopName:user.supplier_name||"",win:labelWin});
    else labelWin?.close(); // e.g. printLabels was on when the tab was opened but got turned off, or saving failed before labels existed

    await reloadSupplierParts();
    showToast(printLabels!==false?"✅ Invoice saved — labels ready to print. Add to System once counted.":"✅ Invoice saved — Add to System once counted.");
  };

  // The actual stock commit — separate from saveSupplierPurchaseInvoice above so
  // recording + labelling a shipment never happens at the same moment as trusting
  // its count. Only runs once, guarded by status: a 'received' invoice can't be
  // applied again (double-adding the same stock).
  const applySupplierPurchaseInvoiceStock=async(invoiceId)=>{
    const inv=supplierPurchaseInvoices.find(i=>i.id===invoiceId);
    if(!inv){showToast("Invoice not found","err");return;}
    if(inv.status==="received"){showToast("Already added to system","err");return;}
    // Claim the invoice FIRST, atomically, before touching any stock — checking
    // inv.status above only reads stale local React state, which doesn't update
    // until this whole function finishes and reloads. A double-click (or a
    // duplicate network request — seen for real: 2026-09-08, one invoice's stock
    // got added twice, doubling 35 part rows) could get two calls past that check
    // before either completed. This dual-condition PATCH (id AND status=pending)
    // only ever succeeds for one caller — a second one targets a row that's no
    // longer status=pending and gets back zero rows, so it can bail out before
    // looping over items at all.
    const claimRes = await fetch(
      `${SUPABASE_URL}/rest/v1/supplier_purchase_invoices?id=eq.${invoiceId}&status=eq.pending`,
      { method:"PATCH",
        headers:{ apikey:SUPABASE_KEY, Authorization:`Bearer ${SUPABASE_KEY}`, "Content-Type":"application/json", Prefer:"return=representation" },
        body: JSON.stringify({status:"received",received_at:new Date().toISOString()}) }
    ).then(r=>r.json()).catch(()=>[]);
    if(!Array.isArray(claimRes)||claimRes.length===0){
      showToast("Already added to system","err");
      await reloadSupplierParts();
      return;
    }
    const items=await api.fresh("supplier_purchase_invoice_items",`invoice_id=eq.${invoiceId}&select=*`);
    for(const it of (Array.isArray(items)?items:[])){
      const table=it.source_type==="catalogue"?"part_suppliers":"supplier_parts";
      const targetId=it.source_type==="catalogue"?it.part_suppliers_id:it.supplier_part_id;
      if(!targetId) continue;
      const fresh=await api.fresh(table,`id=eq.${targetId}&select=id,stock`);
      const row=Array.isArray(fresh)&&fresh[0];
      const before=+(row?.stock)||0;
      const after=before+it.qty;
      const patch={stock:after};
      if(it.bin_location) patch.bin_location=it.bin_location;
      await api.patch(table,"id",targetId,patch);
      await api.insert("supplier_stock_logs",{
        id:makeId("SSL"),supplier_id:user.supplier_id,source_type:it.source_type,
        part_suppliers_id:it.source_type==="catalogue"?targetId:null,
        supplier_part_id:it.source_type==="own"?targetId:null,
        item_name:it.part_name||"",sku:it.sku||"",
        change_qty:it.qty,before_qty:before,after_qty:after,
        reason:"purchase_invoice",ref_type:"purchase_invoice",ref_id:invoiceId,
        created_by:user.name||user.username,created_at:new Date().toISOString(),
      });
    }
    await reloadSupplierParts();
    showToast("✅ Stock added to system");
  };
  // Supplier customizing their own quick-margin % buttons (suppliers.margin_options).
  // opts=null clears the customization back to the shop-wide default.
  const updateSupplierMarginOptions=async(opts)=>{
    await api.patch("suppliers","id",user.supplier_id,{margin_options:opts});
    setSupplierMarginOptions(opts);
    showToast(opts?"✅ Markup % updated":"Reset to shop default");
  };
  // The discount ceiling actually in effect for THIS supplier only — their own
  // self-set max (suppliers.max_discount_pct, edited in their own portal, never
  // touching other suppliers) further bounded by admin's shop-wide ceiling in
  // Settings if one's set. Whichever of the two is set and lower wins; 0 = no cap.
  const resolveSupplierDiscountCap=()=>{
    const adminCap=+settings.max_customer_discount_pct||0;
    const ownCap=+supplierMaxDiscountPct||0;
    if(ownCap>0&&adminCap>0) return Math.min(ownCap,adminCap);
    return ownCap>0?ownCap:adminCap;
  };
  // Discount % this supplier offers customers who signed up through their own
  // ?catalog= link (user.supplier_scope_id) — applied automatically in Shop/Cart/
  // Checkout for those customers, see customerDiscountPct/discountPrice above.
  const updateSupplierDiscountPct=async(pct)=>{
    const cap=resolveSupplierDiscountCap();
    const clamped=cap>0?Math.min(pct,cap):pct;
    await api.patch("suppliers","id",user.supplier_id,{customer_discount_pct:clamped});
    setSupplierDiscountPct(clamped);
    if(clamped<pct) showToast(`⚠️ Capped at ${clamped}% (your own maximum)`,"err");
    else showToast(clamped>0?`✅ Customer discount set to ${clamped}%`:"Customer discount removed");
  };
  // This supplier's own ceiling for their Customer Discount — set by the supplier
  // themselves in their own portal, scoped to only their own catalogue/customers,
  // never affecting any other supplier. Still bounded by admin's shop-wide cap
  // (if admin has set one) as an outer limit.
  const updateSupplierMaxDiscountPct=async(pct)=>{
    const adminCap=+settings.max_customer_discount_pct||0;
    const clamped=adminCap>0?Math.min(pct,adminCap):pct;
    await api.patch("suppliers","id",user.supplier_id,{max_discount_pct:clamped});
    setSupplierMaxDiscountPct(clamped);
    if(clamped<pct) showToast(`⚠️ Capped at ${clamped}% (shop-wide ceiling)`,"err");
    else showToast(clamped>0?`✅ Your maximum discount set to ${clamped}%`:"Maximum discount limit removed");
  };
  // Per-customer override on top of the blanket default above — lets a supplier
  // pick exactly who among their own catalogue signups gets a discount, and how
  // much, instead of it always applying to everyone. null = "use the supplier's
  // default"; any number (incl. 0) = an explicit override for just this customer.
  // Same cap as the blanket default.
  const updateCustomerDiscount=async(customerId,pct)=>{
    const cap=resolveSupplierDiscountCap();
    const clamped=pct==null?null:(cap>0?Math.min(pct,cap):pct);
    await api.patch("customers","id",customerId,{discount_pct:clamped});
    setSupplierCustomers(prev=>prev.map(c=>c.id===customerId?{...c,discount_pct:clamped}:c));
    if(clamped!=null&&pct!=null&&clamped<pct) showToast(`⚠️ Capped at ${clamped}% (your own maximum)`,"err");
    else showToast(clamped==null?"Using default discount":clamped>0?`✅ Discount set to ${clamped}%`:"Discount removed for this customer");
  };
  // Bulk-recompute suggested_price for many existing-catalogue parts at once, from
  // each part's own already-set cost — a one-time re-apply after the supplier
  // changes their markup %, without opening each part's cost modal individually.
  // updates: [{linkId, suggestedPrice}]. Doesn't touch supplier_price (cost) itself.
  // Also stamps cost_updated_at — the flag admin's Supplier Pricing → Cost Updates
  // review list actually keys off — otherwise a new suggested price here never
  // surfaces for admin to see or bulk-approve at all (only the cost-price flow set
  // this flag before, so a markup-only re-suggestion silently went nowhere).
  const bulkUpdateSupplierSuggestedPrices=async(updates)=>{
    if(!updates.length) return;
    const nowIso=new Date().toISOString();
    await Promise.all(updates.map(u=>api.patch("part_suppliers","id",u.linkId,{suggested_price:u.suggestedPrice,cost_updated_at:nowIso})));
    const byLinkId=new Map(updates.map(u=>[u.linkId,u.suggestedPrice]));
    setSupplierExistingParts(prev=>prev.map(p=>byLinkId.has(p._linkId)?{...p,_suggestedPrice:byLinkId.get(p._linkId)}:p));
    showToast(`✅ Updated suggested price for ${updates.length} part${updates.length!==1?"s":""} — sent to admin for review`);
  };
  // Admin bulk-recomputing selling price from cost across many Inventory parts at
  // once (same markup formula as the Stock tab's own quick-price buttons and the
  // supplier portal's bulk update) — parts must already have a cost price set.
  // Tracks per-part outcome instead of a blanket success toast, same reasoning as
  // bulkApproveSupplierCostUpdates: a large batch silently doing nothing for some
  // rows should never look identical to it fully succeeding.
  const bulkUpdateInventoryPrices=async(partIds,pct)=>{
    if(!partIds.length) return;
    setBusyMsg(`Updating price for ${partIds.length} part${partIds.length!==1?"s":""}…`);
    let ok=0, unchanged=0, failed=0; let firstError="";
    try{
      await Promise.all(partIds.map(async id=>{
        const p=parts.find(pt=>String(pt.id)===String(id));
        if(!p||!(+p.cost_price>0)){ failed++; firstError=firstError||`Part #${id}: no cost price set`; return; }
        const newPrice=Math.round((+p.cost_price*(1+pct/100))/10)*10;
        if(+p.price===newPrice){ unchanged++; return; }
        const d2={price:newPrice, price_updated_at:new Date().toISOString()};
        const result=await api.patch("parts","id",p.id,d2);
        if(!Array.isArray(result)||!result.length){
          failed++; firstError=firstError||(result&&result.message)||`${p.sku||p.id}: save failed`; return;
        }
        ok++;
        api.insert("part_price_history",{part_id:p.id,sku:p.sku,old_price:p.price||null,new_price:newPrice||null,
          old_cost_price:p.cost_price||null,new_cost_price:p.cost_price||null,source:"admin_edit",changed_by:user.name||user.username||""}).catch(()=>{});
        const updated={...p,...d2};
        setParts(prev=>prev.map(pt=>String(pt.id)===String(p.id)?updated:pt));
        db.parts.put(updated).catch(()=>{});
      }));
      if(failed>0) showToast(`⚠️ ${ok} updated, ${failed} failed (${firstError})${unchanged?`, ${unchanged} already matched`:""}`,"err");
      else showToast(`✅ ${ok} price${ok!==1?"s":""} updated${unchanged?`, ${unchanged} already matched`:""}`);
    } finally {
      setBusyMsg(null);
    }
  };
  const deleteSupplier=async(id)=>{
    const s=suppliers.find(x=>x.id===id);
    if(s&&role!=="admin"&&s.branch_id!==user.branch_id)return showToast("Cannot delete a global supplier","err");
    await api.delete("suppliers","id",id);await refreshTables("suppliers");showToast("Deleted","err");
  };
  const savePartSupplier=async(data)=>{
    // Save-time duplicate guard: check live DB for same supplier + part no on a different main-branch part
    if(data.supplier_part_no&&isBranchUser){
      const existing=await api.get("part_suppliers",`supplier_id=eq.${data.supplier_id}&supplier_part_no=eq.${encodeURIComponent(data.supplier_part_no)}`);
      if(Array.isArray(existing)){
        const mainBranchId=branches.find(b=>b.is_main)?.id;
        const conflict=existing.find(ps=>{
          if(String(ps.part_id)===String(data.part_id)) return false;
          const p=parts.find(x=>String(x.id)===String(ps.part_id));
          return p&&(!p.branch_id||p.branch_id===mainBranchId);
        });
        if(conflict){
          const cp=parts.find(x=>String(x.id)===String(conflict.part_id));
          showToast(cp?`🚫 Already linked to ${cp.sku} in main branch — use that part`:`🚫 Supplier code already linked to a main branch part`,"err");
          return;
        }
      }
    }
    // Only save columns that exist — supplier_part_no is safe after SQL migration
    const record = {
      part_id: data.part_id,
      supplier_id: data.supplier_id,
      supplier_part_no: data.supplier_part_no||"",
      supplier_price: data.supplier_price||null,
      lead_time: data.lead_time||"",
      min_order: data.min_order||1,
    };
    // A second number for a supplier already linked to this part is INSERTED (an upsert could overwrite the first one)
    const alreadyLinked=partSuppliers.some(ps=>String(ps.part_id)===String(record.part_id)&&String(ps.supplier_id)===String(record.supplier_id));
    const res = alreadyLinked ? await api.insert("part_suppliers", record) : await api.upsert("part_suppliers", record);
    if(!Array.isArray(res) && res?.code) {
      showToast(res.code==="23505"?"This supplier can only have one number per part in the database yet — run the SQL note, then try again":`Error saving: ${res.message||res.code}`, "err");
      return;
    }
    if(Array.isArray(res)&&res.length){
      setPartSuppliers(prev=>{
        const ids=new Set(res.map(r=>r.id));
        return [...prev.filter(ps=>!ids.has(ps.id)), ...res];
      });
    }
    showToast("Supplier linked!");
  };
  const updatePartSupplier=async(id,data)=>{
    const res = await api.patch("part_suppliers","id",id,data);
    if(res?.code) { showToast(`Error: ${res.message||res.code}`,"err"); return; }
    if(Array.isArray(res)&&res.length){
      setPartSuppliers(prev=>prev.map(ps=>ps.id===res[0].id?res[0]:ps));
    }
    showToast("Updated!");
  };
  const deletePartSupplier=async(id)=>{await api.delete("part_suppliers","id",id);setPartSuppliers(prev=>prev.filter(ps=>ps.id!==id));showToast("Removed","err");};
  const deletePartSupplierMany=async(ids)=>{for(const id of ids)await api.delete("part_suppliers","id",id);await reloadPartSuppliers();showToast(`Removed ${ids.length} link${ids.length>1?"s":""}`, "err");};
  const mergePart=async(sourceId,targetId)=>{
    // Move supplier links — skip if target already has same supplier
    const sourcePSs=partSuppliers.filter(ps=>String(ps.part_id)===String(sourceId));
    const targetSupIds=new Set(partSuppliers.filter(ps=>String(ps.part_id)===String(targetId)).map(ps=>ps.supplier_id));
    for(const ps of sourcePSs){
      if(targetSupIds.has(ps.supplier_id)) await api.delete("part_suppliers","id",ps.id);
      else await api.patch("part_suppliers","id",ps.id,{part_id:+targetId});
    }
    // Move inventory logs
    await api.patch("inventory_logs","part_id",sourceId,{part_id:+targetId});
    // Delete source part
    await api.delete("parts","id",sourceId);
    await refreshTables("parts","inventory_logs");
    closeM("partSupplier");
    showToast("Merged & deleted!");
  };

  // Inquiries — accepts one supplier's data or an array (batch send to multiple
  // suppliers at once). Creates an inquiries row per supplier, then opens a
  // one-by-one WhatsApp/email send queue so every selected supplier actually
  // gets stepped through instead of only the last one in the batch.
  const sendInquiry=async(dataOrList)=>{
    const list=Array.isArray(dataOrList)?dataOrList:[dataOrList];
    const queue=[];
    for(const data of list){
      const token=makeToken();
      // Only save columns that exist in inquiries table — strip unknown fields
      const {
        part_id, part_name, part_sku,
        part_oe_number, part_make, part_model, part_year,
        supplier_id, supplier_name, supplier_email, supplier_phone,
        qty_requested, message,
        // known_supplier_part_no is NOT a DB column — used only for message building
      } = data;
      const record = {
        id:makeId("INQ"),
        rfq_token:token,
        created_by:user.name||user.username,
        status:"pending",
        ...(_bId?{branch_id:_bId}:{}),
        part_id, part_name, part_sku,
        part_oe_number:part_oe_number||"",
        part_make:part_make||"",
        part_model:part_model||"",
        part_year:part_year||"",
        supplier_id, supplier_name,
        supplier_email:supplier_email||"",
        supplier_phone:supplier_phone||"",
        qty_requested, message,
      };
      const res = await api.upsert("inquiries", record);
      if(!Array.isArray(res) && res?.code) {
        showToast(`Error sending to ${supplier_name}: ${res.message||res.code}`, "err");
        continue;
      }
      queue.push({...data, token});
    }
    await refreshTables("inquiries");closeM("inquiry");
    if(queue.length>0) openM("rfqSend",{queue,index:0});
  };
  const updateInquiry=async(id,data)=>{await api.patch("inquiries","id",id,data);await refreshTables("inquiries");showToast("Updated");};

  // Record a supplier's quote directly (e.g. after a phone call) without going
  // through the WhatsApp/email RFQ round-trip. Updates the existing inquiry if
  // one's already open for this supplier+part, otherwise creates one pre-filled
  // as already replied.
  const saveManualQuote=async({part,supplier,qty,price,stock,notes,supplierPartNo,existingId})=>{
    const replyFields={
      reply_price:price!==""?+price:null,
      reply_stock:stock!==""?+stock:null,
      reply_notes:notes||"",
      supplier_part_no:supplierPartNo||"",
      status:"replied",
      replied_at:new Date().toISOString(),
    };
    if(existingId){
      await api.patch("inquiries","id",existingId,replyFields);
      await refreshTables("inquiries");
      showToast("Quote updated");
      return;
    }
    const record={
      id:makeId("INQ"),
      rfq_token:makeToken(),
      created_by:user.name||user.username,
      ...(_bId?{branch_id:_bId}:{}),
      part_id:part.id, part_name:part.name, part_sku:part.sku,
      part_oe_number:part.oe_number||"", part_make:part.make||"",
      part_model:part.model||"", part_year:part.year_range||"",
      supplier_id:supplier.id, supplier_name:supplier.name,
      supplier_email:supplier.email||"", supplier_phone:supplier.phone||"",
      qty_requested:qty||1, message:"(Manually recorded — no RFQ sent)",
      ...replyFields,
    };
    const res=await api.upsert("inquiries",record);
    if(!Array.isArray(res)&&res?.code){ showToast(`Error: ${res.message||res.code}`,"err"); return; }
    await refreshTables("inquiries");
    showToast("Quote saved");
  };

  const acceptInquiry=async(inq)=>{
    if(!inq.reply_price) return;
    const invId=makeId(settings.invoice_prefix||"INV");
    const lineItem={
      invoice_id:invId,
      part_id:inq.part_id?+inq.part_id:null, part_name:inq.part_name||"",
      part_sku:inq.part_sku||"", supplier_part_id:inq.supplier_part_no||"",
      qty:+inq.qty_requested||1, unit_cost:+inq.reply_price||0,
      total:(+inq.qty_requested||1)*(+inq.reply_price||0)
    };
    const inv={
      id:invId, supplier_id:+inq.supplier_id||null, supplier_name:inq.supplier_name,
      invoice_date:today(), status:"unpaid",
      total:lineItem.total, rfq_inquiry_id:inq.id,...(_bId?{branch_id:_bId}:{})
    };
    const invRes=await api.insert("supplier_invoices",inv);
    if(!Array.isArray(invRes)&&invRes?.code){ showToast(`Error creating invoice: ${invRes.message||invRes.code}`,"err"); return; }
    const itemRes=await api.insert("supplier_invoice_items",lineItem);
    if(!Array.isArray(itemRes)&&itemRes?.code){ showToast(`Error creating invoice line: ${itemRes.message||itemRes.code}`,"err"); return; }
    // Stock is added later via the "Stock In" button on this invoice (once parts
    // actually arrive) — same as any other purchase invoice — not here, so
    // ordering doesn't make stock look available before it physically is.
    await api.patch("inquiries","id",inq.id,{status:"ordered"});
    await refreshTables("inquiries","supplier_invoices","parts","inventory_logs");
    showToast(`✅ PO ${invId} created`);
    // Let the user notify the supplier (WhatsApp/email) or just note that they
    // phoned them — instead of yanking them away to the Purchase Invoices tab.
    openM("poConfirm",{
      invoiceId:invId, supplierName:inq.supplier_name,
      supplierPhone:inq.supplier_phone||"", supplierEmail:inq.supplier_email||"",
      partName:inq.part_name, partSku:inq.part_sku||"", supplierPartNo:inq.supplier_part_no||"",
      qty:inq.qty_requested||1, price:inq.reply_price,
    });
  };

  // Undo an accepted quote — deletes the PO it created (matched via the
  // rfq_inquiry_id acceptInquiry stamps on it), drops the inquiry back to
  // "replied" so it's actionable again, and — only if the invoice had already
  // been stocked in via the "Stock In" button — reverses that stock too.
  const cancelOrder=async(inq)=>{
    if(!window.confirm(`Cancel the order for ${inq.qty_requested||1} × ${inq.part_name} from ${inq.supplier_name}?\n\nThis deletes the purchase invoice it created.`)) return;
    const invs=await api.fresh("supplier_invoices",`rfq_inquiry_id=eq.${encodeURIComponent(inq.id)}&select=id,stocked_in`).catch(()=>[]);
    const wasStockedIn=Array.isArray(invs)&&invs.some(inv=>inv.stocked_in);
    for(const inv of (Array.isArray(invs)?invs:[])){
      await api.delete("supplier_invoice_items","invoice_id",inv.id);
      await api.delete("supplier_invoices","id",inv.id);
    }
    if(wasStockedIn){
      const part=parts.find(p=>String(p.id)===String(inq.part_id));
      if(part){
        const ns=Math.max(0,part.stock-(inq.qty_requested||1));
        await api.patch("parts","id",part.id,{stock:ns});
        await logInv(part,part.stock,ns,"Stock Out",`Cancelled PO — RFQ ${inq.id}`);
      }
    }
    await api.patch("inquiries","id",inq.id,{status:"replied"});
    await refreshTables("inquiries","supplier_invoices","parts","inventory_logs");
    showToast("Purchase order cancelled","err");
  };

  // Customer Queries
  const submitCustomerQuery=async(data)=>{
    // Customer accounts scoped to one supplier's catalogue notify that supplier
    // directly (their own WhatsApp/email on file) instead of the shop's own —
    // same pattern as the order-confirm flow, since they queried through that
    // supplier's own catalogue link. supplier_scope_id is also stamped onto the
    // row itself (same column orders already use for this) so it shows up in
    // that supplier's own "My Queries" portal page even for an existing-catalogue
    // part that has no supplier_part_id of its own.
    const scopedSupplier=(role==="customer"&&user.supplier_scope_id)?suppliers.find(s=>String(s.id)===String(user.supplier_scope_id)):null;
    await api.insert("customer_queries",{...data,...(_bId?{branch_id:_bId}:{}),...(user.supplier_scope_id?{supplier_scope_id:user.supplier_scope_id}:{})});
    const q=await api.get("customer_queries",`${_bId?`branch_id=eq.${_bId}&`:""}select=*&order=created_at.desc`).catch(()=>[]);
    setCustomerQueries(Array.isArray(q)?q:[]);
    showToast("✅ Query submitted! We'll reply soon.");
    const notifyWa=scopedSupplier?scopedSupplier.phone:settings.whatsapp;
    const notifyEmail=scopedSupplier?scopedSupplier.email:settings.email;
    if(notifyWa||notifyEmail){
      const msg=`Hello! I'd like to query price & quantity for a part 🔍\n\nPart: ${data.part_name}${data.part_sku?` (Part #: ${data.part_sku})`:""}\nQty requested: ${data.qty_requested}\n${data.notes?`Notes: ${data.notes}\n`:""}\nMy contact:\nName: ${data.customer_name}\nPhone: ${data.customer_phone}`;
      openM("queryConfirm",{message:msg,notifyWa,notifyEmail,notifyName:scopedSupplier?scopedSupplier.name:"Shop"});
    }
  };
  const replyToQuery=async(id,data)=>{
    await api.patch("customer_queries","id",id,data);
    setCustomerQueries(p=>p.map(q=>q.id===id?{...q,...data}:q));
    showToast("✅ Reply sent to customer!");
  };
  const markDepositPaid=async(id)=>{
    const d={status:"deposit_paid",deposit_paid_at:new Date().toISOString()};
    await api.patch("customer_queries","id",id,d);
    setCustomerQueries(p=>p.map(q=>q.id===id?{...q,...d}:q));
    showToast("✅ Deposit marked as paid!");
  };

  // Workshop Feedback — sent from the floating button inside the Workshop module.
  // One-way: workshop users never read this list back, only admin does (see workshopfeedback tab).
  const submitWorkshopFeedback=async(data)=>{
    await api.insert("workshop_feedback",{
      ...data, id:makeId("WSFB"),
      workshop_id:wsId||null, workshop_name:workshopProfile?.name||"",
      status:"new", created_at:new Date().toISOString(),
    }).catch(()=>{});
    showToast("✅ Feedback sent — thank you!");
  };
  const markWsFeedbackStatus=async(id,status)=>{
    await api.patch("workshop_feedback","id",id,{status});
    setWorkshopFeedback(p=>p.map(f=>f.id===id?{...f,status}:f));
  };
  const replyToWsFeedback=async(id,admin_reply)=>{
    await api.patch("workshop_feedback","id",id,{admin_reply,status:"read"});
    setWorkshopFeedback(p=>p.map(f=>f.id===id?{...f,admin_reply,status:"read"}:f));
    showToast("✅ Reply saved");
  };

  // Supplier Invoices
  const saveSupplierInvoice=async(data,items)=>{
    const {inv:invRaw,isNew}=data;
    // Use branch_admin's own branch (_bId) OR the currently-selected branch (branchId for admin viewing a branch)
    const effectiveBranchId=_bId||branchId||null;
    const inv={...invRaw,...(effectiveBranchId?{branch_id:effectiveBranchId}:{})};
    const saved=await api.upsert("supplier_invoices",inv);
    // Delete all existing line items then re-insert — handles row deletions correctly
    if(!isNew) await api.delete("supplier_invoice_items","invoice_id",inv.id);
    if(items.length){
      const rows=items.map(item=>{const {id:_id,_k,_st,_hits,_drop,_skuPart,_skuLinks,_needsBranchSetup,...clean}=item;return{...clean,invoice_id:inv.id,part_id:clean.part_id?+clean.part_id:null,qty:+clean.qty||1,unit_cost:+clean.unit_cost||0,total:(+clean.qty||1)*(+clean.unit_cost||0)};});
      await api.insert("supplier_invoice_items",rows);
    }
    const savedInv=Array.isArray(saved)&&saved[0]?saved[0]:inv;
    if(isNew) setSupplierInvoices(prev=>[savedInv,...prev]);
    else setSupplierInvoices(prev=>prev.map(si=>si.id===inv.id?{...si,...savedInv}:si));
    closeM("supplierInvoice");showToast(isNew?"Invoice saved":"Invoice updated");
  };
  const stockInInvoice=async(inv)=>{
    // Claim atomically before touching any stock — same TOCTOU race the supplier
    // portal's "Add Stock to System" had (fixed 2026-09-08, after a real double-
    // apply doubled 35 part rows): the button below only disables once React
    // re-renders, so a double-click can fire this twice before either finishes.
    // This dual-condition PATCH only succeeds for whichever call gets there first
    // — a second concurrent call finds zero rows still eligible and bails out.
    const claimRes = await fetch(
      `${SUPABASE_URL}/rest/v1/supplier_invoices?id=eq.${inv.id}&or=(stocked_in.eq.false,stocked_in.is.null)`,
      { method:"PATCH",
        headers:{ apikey:SUPABASE_KEY, Authorization:`Bearer ${SUPABASE_KEY}`, "Content-Type":"application/json", Prefer:"return=representation" },
        body: JSON.stringify({stocked_in:true}) }
    ).then(r=>r.json()).catch(()=>[]);
    if(!Array.isArray(claimRes)||claimRes.length===0){
      showToast("Already stocked in","err");
      await refreshTables("supplier_invoices");
      return;
    }
    const rows=await api.get("supplier_invoice_items",`invoice_id=eq.${encodeURIComponent(inv.id)}&select=*`);
    if(!Array.isArray(rows)||rows.length===0){
      await api.patch("supplier_invoices","id",inv.id,{stocked_in:false}); // release the claim — nothing to stock
      showToast("No line items found for this invoice","err");
      await refreshTables("supplier_invoices");
      return;
    }
    let stocked=0,skipped=0;
    const stockedPartIds=[];
    // Determine effective branch — no + coercion (branch IDs are UUIDs)
    const invBranchId=inv.branch_id||_bId||branchId||null;
    // Fetch FRESH branch_stock from DB to avoid stale React state
    const freshBranchStock=invBranchId
      ? await api.get("branch_stock",`branch_id=eq.${invBranchId}&select=*`)
      : [];
    for(const item of rows){
      if(!item.part_id){skipped++;continue;}
      const catalogPart=parts.find(p=>+p.id===+item.part_id);
      if(!catalogPart){skipped++;continue;}
      if(invBranchId){
        // Branch invoice → update branch_stock table (not parts.stock)
        const existing=Array.isArray(freshBranchStock)
          ? freshBranchStock.find(bs=>+bs.part_id===+item.part_id)
          : null;
        const before=+(existing?.stock)||0;
        const after=before+(+item.qty||0);
        if(existing?.id){
          await api.patch("branch_stock","id",existing.id,{stock:after,updated_at:new Date().toISOString()});
        } else {
          // Use upsert to handle unique constraint on (branch_id, part_id)
          await api.upsert("branch_stock",{branch_id:invBranchId,part_id:+item.part_id,stock:after,updated_at:new Date().toISOString()});
        }
        await logInv(catalogPart,before,after,"Stock In",`Invoice ${inv.id}`);
      } else {
        // Main branch invoice → update parts.stock directly
        const before=+catalogPart.stock||0;
        const after=before+(+item.qty||0);
        await api.patch("parts","id",+catalogPart.id,{stock:after});
        await logInv(catalogPart,before,after,"Stock In",`Invoice ${inv.id}`);
      }
      stockedPartIds.push(String(item.part_id));
      stocked++;
    }
    if(stocked===0) await api.patch("supplier_invoices","id",inv.id,{stocked_in:false}); // release the claim — nothing applied, so let this be retried once parts are linked
    await refreshTables("supplier_invoices","parts","branch_stock","inventory_logs");
    closeM("supplierInvoice");
    if(stocked>0){
      showToast(`Stocked in: ${stocked} part(s) updated${skipped?`, ${skipped} skipped (no part link)`:""}`);
      // Show popup if any confirmed/pending/quoted workshop BSRs contain these parts
      const matchedBsrs=branchStockRequests.filter(r=>
        ["pending","quoted","confirmed"].includes(r.status)&&r.workshop_id&&
        Array.isArray(r.items)&&r.items.some(i=>stockedPartIds.includes(String(i.partId)))
      );
      if(matchedBsrs.length) setWsReadyPopup(matchedBsrs);
    } else showToast(`No linked parts — ${skipped} item(s) have no part match. Link parts first.`,"err");
  };
  const deleteSupplierInvoice=async(id)=>{
    await api.delete("supplier_invoice_items","invoice_id",id);
    await api.delete("supplier_invoices","id",id);
    await refreshTables("supplier_invoices");closeM("supplierInvoice");showToast("Invoice deleted","err");
  };

  // Supplier Returns
  const saveSupplierReturn=async(data,items)=>{
    await api.upsert("supplier_returns",{...data,...(_bId?{branch_id:_bId}:{})});
    for(const item of items){
      await api.insert("supplier_return_items",{...item,return_id:data.id});
      const part=parts.find(p=>p.id===item.part_id);
      if(part){const ns=Math.max(0,part.stock-item.qty);await api.patch("parts","id",item.part_id,{stock:ns});await logInv(part,part.stock,ns,"Stock Out",`Return ${data.id}`);}
    }
    await refreshTables("supplier_returns","parts","inventory_logs");closeM("supplierReturn");showToast("Return recorded & stock adjusted");
  };

  // POS — instant sale: create invoice + items + deduct stock in one go
  const savePosInvoice=async(cart,customer,payMethod,cashReceived,change,discount,existingQuoteId=null)=>{
    const invId=existingQuoteId||makeId("INV");
    const subtotal=cart.reduce((s,i)=>s+(i.qty*i.price),0);
    const total=Math.max(0,subtotal-(discount||0));
    const payPayload={
      customer_id:customer?.id||null,
      customer_name:customer?.name||"Walk-in",
      customer_phone:customer?.phone||"",
      date:new Date().toISOString().slice(0,10),
      invoice_date:new Date().toISOString().slice(0,10),
      subtotal,
      discount:discount||0,
      total,
      status:"paid",
      payment_method:payMethod,
      cash_received:payMethod==="cash"?cashReceived:null,
      change_given:payMethod==="cash"?change:null,
      is_pos:true,
      created_by:user.name||user.username,
      ...(_bId?{branch_id:_bId}:{}),
    };
    if(existingQuoteId){
      // Convert saved quote to paid invoice — patch header, replace items
      await tolerantWrite(b=>api.patch("customer_invoices","id",existingQuoteId,b),payPayload);
      await api.delete("customer_invoice_items","invoice_id",existingQuoteId);
    } else {
      // tolerantWrite: older databases lack some columns (customer_id, discount, date, created_by) — drop them rather than lose the invoice
      await tolerantWrite(b=>api.insert("customer_invoices",b),{id:invId,...payPayload,created_at:new Date().toISOString()});
    }
    for(const it of cart){
      await tolerantWrite(b=>api.insert("customer_invoice_items",b),{
        id:makeId("CIVI"),
        invoice_id:invId,
        part_id:it.part_id,
        part_name:it.name,
        part_sku:it.sku,
        qty:it.qty,
        unit_price:it.price,
        total:it.qty*it.price,
      });
      const part=parts.find(p=>+p.id===+it.part_id);
      if(part){
        const ns=Math.max(0,(+part.stock||0)-it.qty);
        await api.patch("parts","id",it.part_id,{stock:ns});
        await logInv(part,part.stock,ns,"POS Sale",invId);
        await checkAutoReorder(it.part_id,ns);
      }
    }
    await refreshTables("customer_invoices","parts","inventory_logs");
    showToast(`✅ Sale complete — ${C()}${total.toFixed(2)}`);
    return invId;
  };

  // POS — add a customer on the spot; returns the saved row so the cart can use it straight away
  const addPosCustomer=async(data)=>{
    const r=await api.upsert("customers",{...data,orders:0,total_spent:0,branch_id:currentBranch?.id||null});
    const nc=Array.isArray(r)?r[0]:null;
    if(!nc?.id){showToast("Could not add customer: "+(r?.message||"unknown error"),"err");return null;}
    await refreshTables("customers");
    showToast("Customer added");
    return nc;
  };

  // Customer Invoices
  const saveCustomerInvoice=async(inv,items)=>{
    await api.upsert("customer_invoices",{...inv,...(_bId?{branch_id:_bId}:{})});
    for(const item of items) await api.insert("customer_invoice_items",{...item,invoice_id:inv.id});
    // Auto-update linked order status to Invoiced
    if(inv.order_id){
      await api.patch("orders","id",inv.order_id,{status:"Invoiced"});
    }
    await refreshTables("customer_invoices","orders");closeM("customerInvoice");showToast("✅ Invoice created — awaiting payment");
    // After saving, alert clerk if there are confirmed workshop requests awaiting preparation
    const wsConfirmed=branchStockRequests.filter(r=>r.status==="confirmed"&&r.workshop_id);
    if(wsConfirmed.length) setWsReadyPopup(wsConfirmed);
  };

  // Customer Returns
  const saveCustomerReturn=async(data,items)=>{
    await api.upsert("customer_returns",{...data,...(_bId?{branch_id:_bId}:{})});
    for(const item of items){
      await api.insert("customer_return_items",{...item,return_id:data.id});
      const part=parts.find(p=>p.id===item.part_id);
      if(part){const ns=part.stock+item.qty;await api.patch("parts","id",item.part_id,{stock:ns});await logInv(part,part.stock,ns,"Return In",`Customer Return ${data.id}`);}
    }
    await refreshTables("customer_returns","parts","inventory_logs");closeM("customerReturn");showToast("Return recorded & stock restored");
  };

  // Customers / Users
  const saveCustomer=async(data)=>{const ec=mData("editCustomer");if(ec)await api.patch("customers","id",ec.id,data);else await api.upsert("customers",{...data,orders:0,total_spent:0,branch_id:currentBranch?.id||null});await refreshTables("customers");closeM("editCustomer");showToast(ec?"Updated":"Added");};
  const deleteCustomer=async(id)=>{await api.delete("customers","id",id);await refreshTables("customers");showToast("Deleted","err");};
  const saveUser=async(data)=>{const eu=mData("editUser");if(eu?.id)await api.patch("users","id",eu.id,data);else await api.upsert("users",data);await refreshTables("users");closeM("editUser");showToast(eu?.id?"Updated":"Added");};
  const deleteUser=async(id)=>{if(id===user.id){showToast("Cannot delete yourself","err");return;}await api.delete("users","id",id);await refreshTables("users");showToast("Deleted","err");};
  const saveSettings=async(data)=>{
    // Include id:1 so upsert creates row if missing
    const merged = {...getSettings(),...settings,...data, id:1};
    const {res,payload} = await writeTolerant(p=>api.upsert("settings",p), merged);
    if(res&&!Array.isArray(res)&&res.message){
      showToast(`❌ Save failed: ${res.message}`,"err");
      return;
    }
    // Only the fields that actually saved should update local state/cache —
    // drop anything writeTolerant had to strip out.
    const savedData = Object.fromEntries(Object.entries(data).filter(([k])=>k in payload));
    updateSettings(savedData);
    setSettings(s=>({...s,...savedData}));
    showToast("✅ Settings saved");
  };

  const saveWorkshopProfile=async(data)=>{
    const payload={...data, id:wsId};
    // Auto-apply pending linked branch from QR registration if not already set
    if (!payload.linked_branch_id) {
      try { const pb=localStorage.getItem("ap_pending_linked_branch"); if(pb){payload.linked_branch_id=pb;localStorage.removeItem("ap_pending_linked_branch");} } catch {}
    }
    // Check if row already exists
    const existing=await api.get("workshop_profiles",`id=eq.${wsId}&select=id`).catch(()=>[]);
    const isNew = !(Array.isArray(existing)&&existing.length>0);
    if(isNew && !payload.name) payload.name = user.name||""; // new profile — seed name from the logged-in user
    const write = p => isNew ? api.insert("workshop_profiles",p) : api.patch("workshop_profiles","id",wsId,p);
    const {res,payload:savedPayload} = await writeTolerant(write, payload);
    if(res&&!Array.isArray(res)&&res.message){
      showToast(`❌ Save failed: ${res.message}`,"err");
      console.error("workshop_profiles save error:",res);
      return;
    }
    const savedData = Object.fromEntries(Object.entries(data).filter(([k])=>k in savedPayload));
    setWorkshopProfile(p=>({...p,...savedData}));
    showToast("✅ Workshop profile saved");
    return true;
  };

  const saveScrapProfile=async(data)=>{
    const payload={...data, id:scrapId};
    const existing=await api.get("scrapyard_profiles",`id=eq.${scrapId}&select=id`).catch(()=>[]);
    let res;
    if(Array.isArray(existing)&&existing.length>0){
      res=await api.patch("scrapyard_profiles","id",scrapId,payload);
    } else {
      res=await api.insert("scrapyard_profiles",payload);
    }
    if(res&&!Array.isArray(res)&&res.message){
      showToast(`❌ Save failed: ${res.message}`,"err");
      return;
    }
    setWorkshopProfile(p=>({...p,...data}));
    if(data.label_width_mm||data.label_height_mm) updateSettings({label_width_mm:data.label_width_mm||98,label_height_mm:data.label_height_mm||45});
    showToast("✅ Scrapyard settings saved");
  };
  // ── RFQ functions ──────────────────────────────────────────
  const createRfqSession=async(name,deadline,selectedParts,selectedSuppliers,silent=false)=>{
    const sid=makeId("RFQ");
    await api.insert("rfq_sessions",{
      id:sid, name, status:"draft", deadline:deadline||"",
      created_by:user.name||user.username, created_at:new Date().toISOString(),
      ...(_bId?{branch_id:_bId}:{})
    });
    // Create items
    const items=selectedParts.map(p=>({
      id:makeId("RFQI"), rfq_id:sid,
      part_id:String(p.id), part_name:p.name, part_sku:p.sku||"",
      part_chinese_desc:p.chinese_desc||"", oe_number:p.oe_number||"",
      make:p.make||"", model:p.model||"", qty_needed:p.qty_needed||1
    }));
    for(const item of items) await api.insert("rfq_items",item);
    // Create quotes (one per item per supplier)
    const quotes=[];
    for(const item of items){
      for(const sup of selectedSuppliers){
        quotes.push({
          id:makeId("RFQQ"), rfq_id:sid, rfq_item_id:item.id,
          supplier_id:String(sup.id), supplier_name:sup.name,
          supplier_part_no:"", unit_price:null, stock_qty:null, lead_days:null,
          notes:"", token:makeToken(), status:"pending",
          created_at:new Date().toISOString()
        });
      }
    }
    for(const q of quotes) await api.insert("rfq_quotes",q);
    await refreshTables("rfq_sessions","rfq_items","rfq_quotes");
    if(!silent) showToast(`✅ RFQ created — ${items.length} parts × ${selectedSuppliers.length} suppliers`);
    return sid;
  };

  // POS "Ask Supplier": only SAVES the request as a draft RFQ (parts, no suppliers yet) —
  // the buyer opens the RFQ screen, adds suppliers and collects price/stock there.
  const savePosSupplierRequest=async(cart,customer,quoteId)=>{
    const sel=cart.map(it=>{
      const p=parts.find(x=>String(x.id)===String(it.part_id))||{};
      return {...p, id:it.part_id, name:it.name||p.name, sku:it.sku||p.sku, qty_needed:Math.max(1,+it.qty||1)};
    });
    const name=`POS request${quoteId?` · ${quoteId}`:""} · ${customer?.name||"Walk-in"}`;
    const sid=await createRfqSession(name,"",sel,[],true);
    showToast(`📤 Request saved for the buyer — ${sel.length} part${sel.length!==1?"s":""} (RFQ)`);
    return sid;
  };

  // Buyer replies to the salesman: selling price / stock / note per item, then the request is marked "replied"
  const replyRfqToSales=async(sid,replies)=>{
    const by=user.name||user.username;
    for(const r of replies){
      const res=await api.patch("rfq_items","id",r.id,{reply_price:r.reply_price,reply_stock:r.reply_stock,reply_note:r.reply_note||"",replied_at:new Date().toISOString(),replied_by:by});
      if(res&&!Array.isArray(res)&&(res.code||res.message)){
        showToast(`❌ Reply not saved: ${res.message||res.code} — run the rfq_items reply_* SQL first`,"err");
        return false;
      }
    }
    await api.patch("rfq_sessions","id",sid,{status:"replied"});
    await refreshTables("rfq_sessions","rfq_items");
    showToast("✅ Reply sent to sales");
    return true;
  };

  // Salesman re-sends a request back to the buyer (status → draft so it shows up as new on the RFQ screen)
  const resendPosRequest=async(sid)=>{
    await api.patch("rfq_sessions","id",sid,{status:"draft"});
    await refreshTables("rfq_sessions");
    showToast("🔁 Request sent to the buyer again");
  };

  // Buyer adds suppliers to an existing (draft) RFQ session — one pending quote per item × supplier
  const addRfqSuppliers=async(sid,sups)=>{
    const items=rfqItems.filter(i=>i.rfq_id===sid);
    let n=0;
    for(const item of items){
      for(const sup of sups){
        if(rfqQuotes.some(q=>q.rfq_item_id===item.id&&String(q.supplier_id)===String(sup.id))) continue;
        await api.insert("rfq_quotes",{
          id:makeId("RFQQ"), rfq_id:sid, rfq_item_id:item.id,
          supplier_id:String(sup.id), supplier_name:sup.name,
          supplier_part_no:"", unit_price:null, stock_qty:null, lead_days:null,
          notes:"", token:makeToken(), status:"pending",
          created_at:new Date().toISOString()
        });
        n++;
      }
    }
    const sess=rfqSessions.find(s=>s.id===sid);
    if(sess?.status==="draft") await api.patch("rfq_sessions","id",sid,{status:"sent"});
    await refreshTables("rfq_sessions","rfq_quotes");
    showToast(`✅ ${n} quote request${n!==1?"s":""} created`);
  };

  const updateRfqStatus=async(sid,status)=>{
    await api.patch("rfq_sessions","id",sid,{status});
    await refreshTables("rfq_sessions");
  };

  const deleteRfqSession=async(sid)=>{
    await api.delete("rfq_quotes","rfq_id",sid);
    await api.delete("rfq_items","rfq_id",sid);
    await api.delete("rfq_sessions","id",sid);
    setRfqQuotes(prev=>prev.filter(q=>q.rfq_id!==sid));
    setRfqItems(prev=>prev.filter(i=>i.rfq_id!==sid));
    setRfqSessions(prev=>prev.filter(s=>s.id!==sid));
    showToast("🗑️ RFQ session deleted");
  };

  // ── Auto-reorder: create RFQ for one part → one supplier ─────────────────
  const REORDER_DEADLINE_HOURS=24;

  const createAutoRfq=async(part,sup,attemptCount=1,prevSid=null)=>{
    const sid=makeId("RFQ");
    const deadline=new Date(Date.now()+REORDER_DEADLINE_HOURS*3600*1000).toISOString();
    await api.insert("rfq_sessions",{
      id:sid, name:`Auto-Reorder: ${part.name}`, status:"pending",
      deadline:"", is_auto:true, auto_part_id:String(part.id),
      attempt_count:attemptCount, last_sent_at:new Date().toISOString(),
      reply_deadline:deadline, escalated_supplier_id:null,
      created_by:"system", created_at:new Date().toISOString(),
      ...(_bId?{branch_id:_bId}:{})
    });
    const itemId=makeId("RFQI");
    await api.insert("rfq_items",{
      id:itemId, rfq_id:sid,
      part_id:String(part.id), part_name:part.name, part_sku:part.sku||"",
      part_chinese_desc:part.chinese_desc||"", oe_number:part.oe_number||"",
      make:part.make||"", model:part.model||"", qty_needed:part.reorder_qty||1
    });
    await api.insert("rfq_quotes",{
      id:makeId("RFQQ"), rfq_id:sid, rfq_item_id:itemId,
      supplier_id:String(sup.id), supplier_name:sup.name,
      supplier_part_no:"", unit_price:null, stock_qty:null, lead_days:null,
      notes:"", token:makeToken(), status:"pending", availability:"pending",
      created_at:new Date().toISOString()
    });
    // Close previous session if escalating
    if(prevSid) await api.patch("rfq_sessions","id",prevSid,{status:"escalated"});
    await refreshTables("rfq_sessions","rfq_items","rfq_quotes");
    showToast(`📋 Auto-RFQ sent to ${sup.name} for ${part.name} (attempt ${attemptCount})`);
    return sid;
  };

  // Called after any stock decrease — creates auto-RFQ if configured
  // branchId: if provided, checks branch_stock reorder config instead of global part config
  const checkAutoReorder=async(partId,newStock,branchId=null)=>{
    if(branchId){
      // Per-branch reorder: use branch_stock entry config
      const bs=branchStock.find(b=>String(b.branch_id)===String(branchId)&&String(b.part_id)===String(partId));
      if(!bs?.auto_reorder||!bs.preferred_supplier_id)return;
      if(newStock>bs.reorder_point)return;
      const existing=rfqSessions.find(s=>s.is_auto&&s.auto_part_id===String(partId)&&String(s.branch_id)===String(branchId)&&["pending","draft"].includes(s.status));
      if(existing)return;
      const sup=suppliers.find(s=>+s.id===+bs.preferred_supplier_id);
      if(!sup)return;
      const part=parts.find(p=>+p.id===+partId);
      if(!part)return;
      await createAutoRfq({...part,reorder_qty:bs.reorder_qty||1},sup,1,null);
      return;
    }
    // Global part-level reorder
    const part=parts.find(p=>+p.id===+partId);
    if(!part?.auto_reorder||!part.preferred_supplier_id)return;
    if(newStock>part.reorder_point)return;
    const existing=rfqSessions.find(s=>s.is_auto&&s.auto_part_id===String(partId)&&!s.branch_id&&["pending","draft"].includes(s.status));
    if(existing)return;
    const sup=suppliers.find(s=>+s.id===+part.preferred_supplier_id);
    if(!sup)return;
    await createAutoRfq({...part,reorder_qty:part.reorder_qty||1},sup,1,null);
  };

  // Runs on app load — finds overdue auto-RFQs, resends or escalates
  const checkStaleRfqs=async()=>{
    const now=new Date();
    const stale=rfqSessions.filter(s=>
      s.is_auto&&s.status==="pending"&&s.reply_deadline&&new Date(s.reply_deadline)<now
    );
    for(const rfq of stale){
      const part=parts.find(p=>String(p.id)===String(rfq.auto_part_id));
      if(!part)continue;
      if((rfq.attempt_count||1)<3){
        // Resend to same supplier
        const quote=rfqQuotes.find(q=>q.rfq_id===rfq.id);
        if(!quote)continue;
        const sup=suppliers.find(s=>String(s.id)===String(quote.supplier_id));
        if(!sup)continue;
        await createAutoRfq(part,sup,(rfq.attempt_count||1)+1,rfq.id);
      } else {
        // Escalate — find next supplier from part_suppliers
        const partSupps=await api.get("part_suppliers",`part_id=eq.${part.id}&select=*`);
        const currentQuote=rfqQuotes.find(q=>q.rfq_id===rfq.id);
        const usedIds=rfqSessions
          .filter(s=>s.is_auto&&s.auto_part_id===String(part.id))
          .map(s=>rfqQuotes.find(q=>q.rfq_id===s.id)?.supplier_id).filter(Boolean).map(String);
        const nextPs=Array.isArray(partSupps)?partSupps.find(ps=>!usedIds.includes(String(ps.supplier_id))):null;
        if(nextPs){
          const nextSup=suppliers.find(s=>+s.id===+nextPs.supplier_id);
          if(nextSup){
            await createAutoRfq(part,nextSup,1,rfq.id);
            showToast(`⚠️ No reply from previous supplier — escalated to ${nextSup.name}`,"err");
            continue;
          }
        }
        // No more suppliers — mark failed, alert admin
        await api.patch("rfq_sessions","id",rfq.id,{status:"no_supplier"});
        await refreshTables("rfq_sessions");
        showToast(`❌ Auto-reorder failed for ${part.name} — no supplier responded. Manual action needed.`,"err");
      }
    }
  };

  const selectRfqQuote=async(quoteId,rfqItemId)=>{
    // Only the previous winner changes back (to "quoted"). Never reset the others to "pending":
    // that status means "waiting for the supplier" to n8n and to automatic Ask Suppliers.
    const nextStatus=(q)=>q.id===quoteId?"selected":q.status==="selected"?"quoted":q.status;
    const itemQuotes=rfqQuotes.filter(q=>q.rfq_item_id===rfqItemId);
    for(const q of itemQuotes){
      const status=nextStatus(q);
      if(status!==q.status) await api.patch("rfq_quotes","id",q.id,{status});
    }
    // Keep app-level rfqQuotes in sync immediately — createPOFromRfq (and anything
    // else reading rfqQuotes) needs the real status right away, not just RfqPage's
    // own optimistic local view, otherwise "Create PO" sees stale statuses and finds
    // nothing selected until the user happens to click Refresh first.
    setRfqQuotes(prev=>prev.map(q=>q.rfq_item_id===rfqItemId?{...q,status:nextStatus(q)}:q));
  };

  const unselectRfqQuote=async(quoteId)=>{
    await api.patch("rfq_quotes","id",quoteId,{status:"quoted"});
    setRfqQuotes(prev=>prev.map(q=>q.id===quoteId?{...q,status:"quoted"}:q));
  };

  const unselectAllRfq=async(sid)=>{
    const toUnselect=rfqQuotes.filter(q=>q.rfq_id===sid&&q.status==="selected");
    for(const q of toUnselect) await api.patch("rfq_quotes","id",q.id,{status:"quoted"});
    setRfqQuotes(prev=>prev.map(q=>q.rfq_id===sid&&q.status==="selected"?{...q,status:"quoted"}:q));
  };

  const createPOFromRfq=async(sid)=>{
    // Get all selected quotes for this session
    const sessionItems=rfqItems.filter(i=>i.rfq_id===sid);
    const selectedQuotes=rfqQuotes.filter(q=>q.rfq_id===sid&&q.status==="selected");
    if(selectedQuotes.length===0){showToast("⚠ No quotes selected","err");return;}
    // Group by supplier
    const bySupplier={};
    for(const q of selectedQuotes){
      if(!bySupplier[q.supplier_id]) bySupplier[q.supplier_id]={supplier_id:q.supplier_id,supplier_name:q.supplier_name,quotes:[]};
      bySupplier[q.supplier_id].quotes.push(q);
    }
    // Create one PO per supplier
    for(const [sid2,data] of Object.entries(bySupplier)){
      const invId=makeId(settings.invoice_prefix||"INV");
      // No client-supplied id — supplier_invoice_items.id is a GENERATED ALWAYS
      // identity column; sending one made every insert fail with 428C9, silently
      // (the result was never checked), leaving the PO header created but empty.
      const lineItems=data.quotes.map(q=>{
        const item=sessionItems.find(i=>i.id===q.rfq_item_id);
        return {
          invoice_id:invId,
          part_id:item?.part_id?+item.part_id:null, part_name:item?.part_name||"",
          part_sku:item?.part_sku||"", supplier_part_id:q.supplier_part_no||"",
          qty:item?.qty_needed||1, unit_cost:q.unit_price||0,
          total:(item?.qty_needed||1)*(q.unit_price||0)
        };
      });
      const total=lineItems.reduce((s,l)=>s+l.total,0);
      const inv={
        id:invId, supplier_id:+sid2, supplier_name:data.supplier_name,
        invoice_date:new Date().toISOString().slice(0,10),
        status:"unpaid", total, notes:`From RFQ ${sid}`,...(_bId?{branch_id:_bId}:{})
      };
      const invRes=await api.insert("supplier_invoices",inv);
      if(!Array.isArray(invRes)&&invRes?.code){showToast(`❌ Error creating invoice: ${invRes.message||invRes.code}`,"err");continue;}
      for(const li of lineItems){
        const liRes=await api.insert("supplier_invoice_items",li);
        if(!Array.isArray(liRes)&&liRes?.code){showToast(`❌ Error adding ${li.part_name||"line item"}: ${liRes.message||liRes.code}`,"err");}
      }
      // Update stock
      for(const li of lineItems){
        const p=parts.find(x=>String(x.id)===String(li.part_id));
        if(p){const ns=p.stock+li.qty;await api.patch("parts","id",p.id,{stock:ns});await logInv(p,p.stock,ns,"Stock In",`RFQ PO ${invId}`);}
      }
    }
    await api.patch("rfq_sessions","id",sid,{status:"ordered"});
    await refreshTables("rfq_sessions","supplier_invoices","parts","inventory_logs");
    showToast(`✅ ${Object.keys(bySupplier).length} Purchase Order(s) created`);
    setTab("purchaseInvoices");
  };

  const saveStockMove=async(data)=>{
    const mv={...data, id:makeId("MV"), moved_by:user.name||user.username, moved_at:new Date().toISOString(),...(_bId?{branch_id:_bId}:{})};
    await api.insert("stock_moves", mv);
    // Update part bin_location if specified
    if(data.to_bin&&data.part_id){
      await api.patch("parts","id",data.part_id,{bin_location:data.to_bin});
    }
    await refreshTables("stock_moves","parts"); closeM("stockMove"); showToast("✅ Stock moved");
  };

  const startStockTake=async(name, selectedPartIds)=>{
    if(!parts||parts.length===0){
      showToast("⚠ No parts found","err"); return null;
    }
    const stId=makeId("ST");
    const st={
      id:stId, name:name||`Stock Take ${today()}`, status:"open",
      created_by:user.name||user.username, created_at:new Date().toISOString(),
      ...(_bId?{branch_id:_bId}:{})
    };
    const stResult=await api.insert("stock_takes",st);
    if(stResult&&stResult.code){showToast("❌ "+stResult.message,"err");return null;}
    // Filter parts by selection
    const selectedParts=selectedPartIds&&selectedPartIds.length>0
      ? parts.filter(p=>selectedPartIds.includes(p.id))
      : parts;
    const items=selectedParts.map(p=>({
      id:makeId("STI"), stock_take_id:stId,
      part_id:String(p.id), part_name:p.name||"", part_sku:p.sku||"",
      bin_location:p.bin_location||"", system_qty:+(p.stock)||0,
      counted_qty:null, variance:null, counted_by:null, counted_at:null
    }));
    let inserted=0;
    for(let i=0;i<items.length;i++){
      const item=items[i];
      try{
        const r=await api.insert("stock_take_items",item);
        if(!r||!r.code) inserted++;
        else console.warn("Insert failed:",item.id, r);
      }catch(e){
        console.error("Insert error:",item.id,e);
      }
    }
    await refreshTables("stock_takes","parts");
    showToast(`✅ Stock take started — ${inserted} items`);
    return stId;
  };

  const saveCountedQty=async(itemId, countedQty, systemQty)=>{
    const variance=countedQty-systemQty;
    await api.patch("stock_take_items","id",itemId,{
      counted_qty:countedQty, variance,
      counted_by:user.name||user.username,
      counted_at:new Date().toISOString()
    });
  };

  const completeStockTake=async(stId, approve=false)=>{
    // Load all counted items
    const items=await api.get("stock_take_items",
      `stock_take_id=eq.${stId}&counted_qty=not.is.null&select=*`);
    if(approve && Array.isArray(items)){
      // Apply variances to actual stock
      for(const item of items){
        if(item.variance!==0){
          const part=parts.find(p=>String(p.id)===String(item.part_id));
          if(part){
            await api.patch("parts","id",part.id,{stock:item.counted_qty});
            await logInv(part,part.stock,item.counted_qty,"Stock Take",`ST ${stId}`);
          }
        }
      }
      await api.patch("stock_takes","id",stId,{
        status:"Completed",
        completed_at:new Date().toISOString()
      });
      showToast("✅ Stock take approved — inventory updated");
    } else {
      // Stockman submits — mark as counted, awaiting approval
      await api.patch("stock_takes","id",stId,{status:"Counted"});
      showToast("📦 Count submitted — awaiting manager approval");
    }
    await refreshTables("stock_takes","parts","inventory_logs");
  };

  const reopenStockTake=async(stId)=>{
    await api.patch("stock_takes","id",stId,{status:"open"});
    await refreshTables("stock_takes");
    showToast("🔄 Stock take reopened for double check");
  };

  const savePayment=async(data)=>{
    await api.upsert("payments",{...data,id:data.id||makeId("PAY"),created_by:user.name||user.username,...(_bId?{branch_id:_bId}:{})});
    // Auto-update linked invoice status to paid
    if(data.reference_id){
      if(data.type==="receipt"){
        await api.patch("customer_invoices","id",data.reference_id,{status:"paid"});
        // Also mark the linked order as Paid
        const inv=customerInvoices.find(i=>i.id===data.reference_id);
        if(inv?.order_id) await api.patch("orders","id",inv.order_id,{status:"Paid"});
      } else if(data.type==="payment"){
        await api.patch("supplier_invoices","id",data.reference_id,{status:"paid"});
      }
    }
    await refreshTables("payments","customer_invoices","supplier_invoices","orders");closeM("addPayment");showToast("✅ Payment recorded & invoice marked paid");
  };
  const deletePayment=async(id)=>{await api.delete("payments","id",id);await refreshTables("payments");showToast("Deleted","err");};

  // Derived
  const CATS=lang==="en"?CATS_EN:CATS_ZH;
  const allCat="__all__",allOS="__all__";
  const branchId=currentBranch?.id||null; // null = all branches (admin only)
  const mainBranchId=branches.find(b=>b.is_main)?.id||null;
  // branch_admin can only edit parts they own — not main catalog parts
  const canEditPart=(p)=>role==="admin"||(role==="branch_admin"&&p.branch_id===branchId);
  // branch_stock overlay — merge per-branch qty/price/bin over main catalog for branch_admin display
  const branchStockMap=Object.fromEntries(branchStock.map(bs=>[String(bs.part_id),bs]));
  // When admin filters by a specific branch, build a map of that branch's stock entries
  const filterBranchStockMap=(role==="admin"&&filterBranch!=="__all__"&&filterBranch!=="main")
    ?Object.fromEntries(branchStock.filter(bs=>String(bs.branch_id)===filterBranch).map(bs=>[String(bs.part_id),bs]))
    :null;
  const displayParts=isBranchUser
    ?parts.map(p=>{
        const isMainCatalog=!p.branch_id||p.branch_id===mainBranchId;
        if(!isMainCatalog)return {...p,_bsSet:true}; // branch's own part — stock is in parts table directly
        const bs=branchStockMap[String(p.id)];
        // Always replace stock & bin with branch values (0/blank until set)
        return{...p,
          stock:     bs ? bs.stock             : 0,
          bin_location: bs?.bin_location        ?? null,
          price:     bs?.price                  ?? p.price,
          cost_price:bs?.cost_price             ?? p.cost_price,
          min_stock: bs ? bs.min_stock          : 0,
          _bsId:     bs?.id,
          _bsSet:    !!bs, // false = branch_stock not yet configured for this part
        };
      })
    :parts;
  const pendingPartRequests=partRequests.filter(r=>r.status==="pending").length||0;
  const pendingVehicleRequests=vehicleRequests.filter(r=>r.status==="pending").length||0;
  const pendingTransferRequests=branchStockRequests.filter(r=>r.status==="pending"||r.status==="quoted"||r.status==="confirmed"||r.status==="dispatched").length||0;
  const pendingWsShopRequests=wsShopRequests.filter(r=>isBranchUser?r.status==="pending":r.status==="escalated").length||0;
  const pendingWsBookings=wsBookings.filter(b=>b.status==="pending").length||0; // customer booking requests still awaiting a reply (nav badge)
  // Multi-word search using DEBOUNCED value — fast typing won't lag UI
  const suppNoByPart={};
  partSuppliers.forEach(ps=>{if(ps.supplier_part_no)suppNoByPart[ps.part_id]=(suppNoByPart[ps.part_id]||[]).concat(ps.supplier_part_no.toLowerCase(),ps.supplier_part_no.toLowerCase().replace(/[\s-]+/g,""));});
  const supplierFilterPartIds=filterSupplier!=="__all__"
    ?new Set(partSuppliers.filter(ps=>String(ps.supplier_id)===filterSupplier).map(ps=>String(ps.part_id)))
    :null;
  // Customer accounts scoped to a single supplier's catalogue (e.g. a reseller who
  // should only ever see one supplier's parts) only see parts linked to that supplier.
  const customerScopePartIds=(role==="customer"&&user.supplier_scope_id)
    ?new Set(partSuppliers.filter(ps=>String(ps.supplier_id)===String(user.supplier_scope_id)).map(ps=>String(ps.part_id)))
    :null;
  // Precompute once (O(M)) instead of re-scanning all partFitments per part per row (was O(N*M) - very slow with many parts/fitments)
  const fitmentCountByPart={};
  partFitments.forEach(f=>{const k=String(f.part_id);fitmentCountByPart[k]=(fitmentCountByPart[k]||0)+1;});
  const fp=displayParts.filter(p=>{
    if(customerScopePartIds&&!p._isSupplierPart&&!customerScopePartIds.has(String(p.id)))return false;
    // role-based access filter
    if(role==="branch_admin"){
      const isMainCatalog=!p.branch_id||p.branch_id===mainBranchId;
      const isOwnBranch=p.branch_id===branchId;
      if(!isMainCatalog&&!isOwnBranch)return false;
    } else if(branchId){
      const isMain=!p.branch_id||p.branch_id===mainBranchId;
      if(!isMain&&p.branch_id!==branchId)return false;
    }
    // user-chosen branch sub-filter
    if(filterBranch!=="__all__"){
      if(filterBranch==="main"){
        if(p.branch_id&&p.branch_id!==mainBranchId)return false;
      } else if(filterBranchStockMap!==null){
        // admin filtering by a specific branch
        if(branchMatchedOnly==="matched"&&!filterBranchStockMap[String(p.id)])return false;
      } else if(role==="branch_admin"&&filterBranch===String(branchId)){
        // branch_admin viewing "My Branch"
        const isOwnPart=String(p.branch_id)===String(branchId);
        const isMainCatalog=!p.branch_id||p.branch_id===mainBranchId;
        if(branchMatchedOnly==="own"){
          if(!isOwnPart)return false; // only parts created by this branch
        } else if(branchMatchedOnly==="matched"){
          if(!isOwnPart&&!(isMainCatalog&&branchStockMap[String(p.id)]))return false;
        } else {
          // "all" — show own parts + all main catalog parts
          if(!isOwnPart&&!isMainCatalog)return false;
        }
      } else {
        if(p.branch_id!==filterBranch)return false;
      }
    }
    if(isDemo&&!(p.image_url||p.image_data))return false; // demo: only parts with photos
    if(filterLow&&p.stock>p.min_stock)return false;
    if(filterQuantum&&!p.is_quantum)return false;
    if(filterHiace&&!p.is_hiace)return false;
    if(filterInStock&&!(p.stock>0))return false;
    if(filterNoPhoto&&(p.image_url||p.image_data))return false;
    if(supplierFilterPartIds&&!supplierFilterPartIds.has(String(p.id)))return false;
    if(filterPendingReview&&p.review_status!=="pending")return false;
    if(filterNeedsReview&&!p.needs_review)return false;
    if(filterCat!=="__all__"&&p.category!==filterCat)return false;
    if(invVehicleFilterIds&&!invVehicleFilterIds.has(String(p.id)))return false;
    if(filterFits!=="__all__"){
      const hasFit=!!fitmentCountByPart[String(p.id)];
      if(filterFits==="none"&&hasFit)return false;
      if(filterFits==="has"&&!hasFit)return false;
    }
    if(!searchDebounced.trim())return true;
    const words=searchDebounced.trim().toLowerCase().split(" ").filter(Boolean);
    const fields=[
      p.name, p.chinese_desc, p.sku, p.brand,
      p.make, p.model, p.year_range, p.oe_number, p.category,
      p.colour, p.part_condition, p.grade&&`grade ${p.grade}`,
      ...(suppNoByPart[p.id]||[])
    ].map(v=>(v||"").toLowerCase()).join(" ");
    // case / space / dash-insensitive too, so "dhb-611121" finds supplier number DHB611121
    return words.every(w=>{ if(fields.includes(w)) return true; const wn=w.replace(/-+/g,""); return wn!==w&&wn.length>=4&&fields.includes(wn); });
  });
  const invSortedFp=invSort==="sku"?[...fp].sort((a,b)=>(a.sku||"").localeCompare(b.sku||"")):fp;
  const fo=orders.filter(o=>{
    if(branchId&&o.branch_id!==branchId)return false;
    if(filterOS==="__all__") return true;
    if(filterOS==="__active__") return o.status==="Processing"||o.status==="Ready to Ship";
    if(filterOS==="Completed"&&completedDays>0){
      const cutoff=new Date(); cutoff.setDate(cutoff.getDate()-completedDays);
      const orderDate=new Date(o.date||o.created_at||"2000-01-01");
      return o.status==="Completed" && orderDate>=cutoff;
    }
    return o.status===filterOS;
  });
  const myO=orders.filter(o=>o.customer_phone===user.phone||o.customer_name===user.name);
  const fc=customers.filter(c=>{
    if(branchId&&c.branch_id!==branchId)return false;
    return c.name?.includes(searchCust)||c.phone?.includes(searchCust);
  });
  const filteredUsers=users.filter(u=>{
    const q=searchUser.trim().toLowerCase();
    if(!q)return true;
    return [u.name,u.username,u.phone,u.email,u.role].some(v=>v?.toLowerCase().includes(q));
  });
  const pendingPartsReview=(role==="admin"||role==="manager")?parts.filter(p=>p.review_status==="pending").length:0;
  const needsReviewCount=(role==="admin"||role==="manager"||role==="branch_admin")?parts.filter(p=>p.needs_review).length:0;
  const lowStock=displayParts.filter(p=>{
    if(role==="branch_admin"){const isMain=!p.branch_id||p.branch_id===mainBranchId;const isOwn=p.branch_id===branchId;return (isMain||isOwn)&&p.stock<=p.min_stock;}
    return (branchId?p.branch_id===branchId:true)&&p.stock<=p.min_stock;
  });
  const _vatMult=1+(invoiceSettings.tax_rate||0)/100;
  const quantumStockValue=+displayParts.reduce((s,p)=>p.is_quantum&&(p.stock??0)>0?s+(p.stock??0)*(p.cost_price??0)*_vatMult:s,0).toFixed(2);
  const hiaceStockValue=+displayParts.reduce((s,p)=>p.is_hiace&&(p.stock??0)>0?s+(p.stock??0)*(p.cost_price??0)*_vatMult:s,0).toFixed(2);
  const othersStockValue=+displayParts.reduce((s,p)=>!p.is_quantum&&!p.is_hiace&&(p.stock??0)>0?s+(p.stock??0)*(p.cost_price??0)*_vatMult:s,0).toFixed(2);
  const scrapLowStock=scrapParts.filter(p=>p.quantity<=p.min_qty);
  const branchOrders=branchId?orders.filter(o=>o.branch_id===branchId):orders;
  const totalRev=branchOrders.filter(o=>o.status==="Completed").reduce((s,o)=>s+(o.total||0),0);
  const pendingCnt=branchOrders.filter(o=>o.status==="Processing"||o.status==="Ready to Ship").length;
  const pendingInq=inquiries.filter(i=>i.status==="pending").length;
  const overdueAutoRfq=rfqSessions.filter(s=>s.is_auto&&s.status==="pending"&&s.reply_deadline&&new Date(s.reply_deadline)<new Date()).length;
  // POS "Ask Supplier" requests: waiting for the buyer (draft) / replied to the salesman
  const _isPosReq=s=>/^POS request/.test(s.name||"");
  const _myReqName=user?.name||user?.username;
  const posReqPending=rfqSessions.filter(s=>_isPosReq(s)&&s.status==="draft").length+wsShopRequests.filter(r=>r.status==="pending"||r.status==="escalated").length; // buyer queue: shop (POS) + workshop requests
  const posReqReplied=rfqSessions.filter(s=>_isPosReq(s)&&s.status==="replied"&&s.created_by===_myReqName).length;
  const pendingCQ=customerQueries.filter(q=>q.status==="pending").length;
  const pendingWsFeedback=workshopFeedback.filter(f=>f.status==="new").length;
  const getPartSupps=(pid)=>partSuppliers.filter(ps=>ps.part_id===pid).map(ps=>({...ps,supplier:suppliers.find(s=>s.id===ps.supplier_id)}));
  const OS = role==="shipper"
    ? [
        ["__active__", t.activeOrders],
        ["Processing",  tSt("Processing")],
        ["Ready to Ship", tSt("Ready to Ship")],
        ["Completed",   tSt("Completed")],
        ["Cancelled",   tSt("Cancelled")],
      ]
    : [
        ["__all__",     t.all],
        ["Processing",  tSt("Processing")],
        ["Quoted",      "Quoted"],
        ["Ready to Ship", tSt("Ready to Ship")],
        ["Invoiced",    "Invoiced"],
        ["Paid",        "Paid"],
        ["Completed",   tSt("Completed")],
        ["Cancelled",   tSt("Cancelled")],
      ];
  const sub=getSubInfo(user);
  // "Is this workshop's subscription active" for gating paid-only features (e.g. Hide
  // Ads Banner) — for a workshop's own login, use the real status (subStatus is a
  // fresher server check, sub is the getSubInfo(user) fallback; same source that
  // drives the "Active · Nd left" badge and canAccess everywhere else). For an
  // admin/manager viewing someone else's workshop, there is no "own" subscription to
  // check, so fall back to the workshop's own stored field — imperfect (confirmed
  // 2026-09-22 it can go stale) but the only signal available for a workshop you're
  // not logged into.
  const wsSubActive = role==="workshop" ? (subStatus?.status??sub?.status)==="active" : workshopProfile?.subscription_status==="active";

  const saveWsShopRequest=async(data)=>{
    const res=await api.upsert("ws_shop_requests",data);
    if(res?.code){showToast(`Error: ${res.message||res.code}`,"err");return;}

    // Auto-check main shop stock for each requested item by SKU
    const reqItems=(()=>{try{return JSON.parse(data.items||"[]");}catch{return[];}})();
    const mainReplyItems=reqItems.map(item=>{
      const skuLow=(item.sku||"").toLowerCase().trim();
      const found=skuLow?parts.find(p=>
        !p.branch_id&&+(p.stock||0)>0&&
        ((p.sku||"").toLowerCase()===skuLow||(p.oe_number||"").toLowerCase()===skuLow)
      ):null;
      return {
        description:item.description, sku:item.sku, qty:item.qty,
        price:found?+(found.price||0):0,
        available:!!found,
        notes:found?`In main stock (${found.stock} available)`:"Not found in main stock",
        part_id:found?String(found.id):null,
        part_name:found?found.name:item.description,
        source:"stock",
      };
    });
    const anyFound=mainReplyItems.some(r=>r.available);
    if(anyFound){
      await api.patch("ws_shop_requests","id",data.id,{
        status:"main_replied",
        main_reply_items:JSON.stringify(mainReplyItems),
        main_reply_notes:"Auto-detected from main stock",
        main_replied_at:new Date().toISOString(),
      }).catch(()=>{});
      showToast("📦 Main stock has these parts — spare shop notified automatically");
    } else {
      showToast("📬 Parts request sent to spare shop");
    }
    await refreshTables("ws_shop_requests");
  };
  const replyWsShopRequest=async(id,replyItems,replyNotes)=>{
    const res=await api.patch("ws_shop_requests","id",id,{reply_items:JSON.stringify(replyItems),reply_notes:replyNotes||null,status:"replied",replied_at:new Date().toISOString()});
    if(res?.code){showToast(`Error: ${res.message||res.code}`,"err");return;}
    await refreshTables("ws_shop_requests");
    showToast("✅ Reply sent to workshop");
  };
  const escalateWsShopRequest=async(id,escalateNotes)=>{
    const res=await api.patch("ws_shop_requests","id",id,{status:"escalated",escalate_notes:escalateNotes||null,escalated_at:new Date().toISOString()});
    if(res?.code){showToast(`Error: ${res.message||res.code}`,"err");return;}
    setWsShopRequests(prev=>prev.map(r=>r.id===id?{...r,status:"escalated",escalate_notes:escalateNotes||null}:r));
    showToast("⬆️ Escalated to main stock");
  };
  const mainReplyWsShopRequest=async(id,mainReplyItems,mainReplyNotes)=>{
    const res=await api.patch("ws_shop_requests","id",id,{status:"main_replied",main_reply_items:JSON.stringify(mainReplyItems),main_reply_notes:mainReplyNotes||null,main_replied_at:new Date().toISOString()});
    if(res?.code){showToast(`Error: ${res.message||res.code}`,"err");return;}
    setWsShopRequests(prev=>prev.map(r=>r.id===id?{...r,status:"main_replied",main_reply_items:JSON.stringify(mainReplyItems),main_reply_notes:mainReplyNotes||null}:r));
    showToast("✅ Main stock reply sent");
  };
  const deleteWsShopRequest=async(id)=>{
    const res=await api.delete("ws_shop_requests","id",id);
    if(res?.code){showToast(`Error: ${res.message||res.code}`,"err");return;}
    setWsShopRequests(prev=>prev.filter(r=>r.id!==id));
    showToast("🗑️ Request deleted");
  };
  const deleteBranchStockRequest=async(id)=>{
    const res=await api.delete("branch_stock_requests","id",id);
    if(res?.code){showToast(`Error: ${res.message||res.code}`,"err");return;}
    setBranchStockRequests(prev=>prev.filter(r=>r.id!==id));
    showToast("🗑️ Transfer request deleted");
  };
  const openPartEditor=async(p)=>{
    if(!p)return;
    const ok=await acquireLock("part",p.id);
    if(!ok)return;
    const fresh=await api.get("parts",`id=eq.${p.id}&select=*`);
    openM("editPart",Array.isArray(fresh)&&fresh[0]?fresh[0]:p);
  };

  // Grouped nav for sidebar
  const navGroups=[
    {
      id:"grp_dashboard", icon:"📊", label:t.grpDashboard, roles:["admin"],
      children:[
        {id:"dashboard",icon:"📊",label:t.dashboard,roles:["admin"]},
        {id:"systemMap",icon:"🗺️",label:"System Map",roles:["admin"]},
        {id:"loginlogs",icon:"🌍",label:t.loginLogs,roles:["admin"]},
        {id:"wsgrowth",icon:"🤝",label:"Workshop Growth",roles:["admin"]},
        {id:"adclicks",icon:"📢",label:"Ad Clicks",roles:["admin"]},
        {id:"adcontracts",icon:"📑",label:"Ad Contracts",roles:["admin"]},
      ]
    },
    {
      id:"grp_inventory", icon:"📦", label:t.grpInventory, roles:["admin","manager","shipper","stockman"],
      children:[
        {id:"inventory",icon:"📦",label:t.inventory,roles:["admin","manager","shipper","stockman"],badge:lowStock.length},
        {id:"stocktake",icon:"🔢",label:t.stockTake,roles:["admin","manager","shipper","stockman"]},
        {id:"stockmove",icon:"🔀",label:t.stockMove,roles:["admin","manager","shipper","stockman"]},
        {id:"partPhotos",icon:"📸",label:t.partPhotos||"Part Photos",roles:["admin","manager","stockman"]},
        {id:"logs",icon:"📝",label:t.logs,roles:["admin","manager","branch_admin"]},
        {id:"requestsKanban",icon:"🗂️",label:"Requests",roles:["admin","manager","branch_admin","branch_manager"],
          badge:pendingPartRequests+pendingVehicleRequests+pendingTransferRequests+pendingWsShopRequests},
        {id:"partRequests",icon:"📬",label:"Part Requests",roles:["admin"],badge:pendingPartRequests},
        {id:"vehicleRequests",icon:"🚗",label:"Vehicle Requests",roles:["admin"],badge:pendingVehicleRequests},
        {id:"transferRequests",icon:"🔄",label:"Transfer Requests",roles:["admin","branch_admin","branch_manager"],badge:pendingTransferRequests},
        {id:"wsShopRequests",icon:"🏪",label:"Workshop Requests",roles:["admin","manager"],badge:pendingWsShopRequests},
      ]
    },
    {
      id:"grp_scrapyard", icon:"🚗", label:t.grpScrapyard||"Scrapyard", roles:["scrapyard","scrapyard_admin"],
      children:[
        {id:"sy_dashboard",icon:"📊", label:t.syDashboard||"Dashboard", roles:["scrapyard","scrapyard_admin"]},
        {id:"sy_vehicles", icon:"🚗", label:t.syVehicles||"Vehicles",   roles:["scrapyard","scrapyard_admin"]},
        {id:"sy_parts",    icon:"📦", label:t.syParts||"Parts",         roles:["scrapyard","scrapyard_admin"], badge:scrapLowStock.length},
        {id:"sy_settings", icon:"⚙️", label:t.sySettings||"Settings",   roles:["scrapyard","scrapyard_admin"]},
      ]
    },
    {
      id:"grp_sy_sales", icon:"🛒", label:t.grpSySales||"Sales", roles:["scrapyard","scrapyard_admin"],
      badge: syOrders.filter(o=>o.status==="Processing"||o.status==="Quoted").length||0,
      children:[
        {id:"sy_orders",    icon:"📋", label:t.syOrders||"Orders",     roles:["scrapyard","scrapyard_admin"], badge:syOrders.filter(o=>o.status==="Processing"||o.status==="Quoted").length||0},
        {id:"sy_picking",   icon:"🔍", label:t.syPicking||"Picking",   roles:["scrapyard","scrapyard_admin"]},
        {id:"sy_invoices",  icon:"🧾", label:t.syInvoices||"Invoices", roles:["scrapyard","scrapyard_admin"]},
        {id:"sy_customers", icon:"👥", label:t.syCustomers||"Customers",roles:["scrapyard","scrapyard_admin"]},
        {id:"sy_returns",   icon:"↩️", label:t.syReturns||"Returns",   roles:["scrapyard","scrapyard_admin"]},
        {id:"sy_gate",      icon:"🛡️", label:t.syGate||"Gate Check",   roles:["scrapyard","scrapyard_admin"]},
      ]
    },
    {
      id:"grp_all_scraps", icon:"🚗", label:t.grpAllScraps||"Scrapyards", roles:["admin","manager"],
      children:[
        {id:"all_scrapyards", icon:"🚗",label:t.syAllVehicles||"All Vehicles",roles:["admin","manager"]},
        {id:"all_scrap_parts",icon:"📦",label:t.syAllParts||"All Parts",      roles:["admin","manager"]},
      ]
    },
    {
      id:"grp_purchase", icon:"🏭", label:t.grpPurchase, roles:["admin"],
      badge: pendingInq,
      children:[
        {id:"suppliers",icon:"🏭",label:t.suppliers,roles:["admin"]},
        {id:"supplierPricing",icon:"💰",label:"Supplier Pricing",roles:["admin"],badge:(allSupplierParts.filter(p=>!p.price).length+supplierCostUpdates.length)||0},
        {id:"buyerdesk",icon:"🧑‍💼",label:"Buyer Desk",roles:["admin"],badge:posReqPending||0},
        {id:"rfq",icon:"📋",label:t.rfqSession,roles:["admin"],badge:overdueAutoRfq||0},
        {id:"inquiries",icon:"📩",label:t.inquiries,roles:["admin"],badge:pendingInq},
        {id:"purchaseInvoices",icon:"🧾",label:t.purchaseInvoices,roles:["admin"]},
        {id:"supplierReturns",icon:"↩️",label:t.supplierReturns,roles:["admin"]},
      ]
    },
    // Admin/manager: single flat Workshop group (compact)
    ...(role!=="workshop"?[{
      id:"grp_workshop", icon:"🔧", label:t.grpWorkshop||"Workshop", roles:["admin","manager"],
      children:[
        {id:"workshop",    icon:"🔧",label:t.wsJobs,                      roles:["admin","manager"]},
        {id:"wscustomers", icon:"👥",label:t.wsCustomers,                 roles:["admin","manager"]},
        {id:"wsbookings",  icon:"🗓️",label:t.wsBookings||"Bookings",       roles:["admin","manager"], badge:pendingWsBookings},
        {id:"wsreminders", icon:"🔔",label:t.wsReminders||"Service Reminders", roles:["admin","manager"]},
        {id:"wsquotations",icon:"📝",label:t.wsQuotations,                roles:["admin","manager"]},
        {id:"wsinvoices",  icon:"🧾",label:t.wsInvoices,                  roles:["admin","manager"]},
        {id:"wspayments",  icon:"💳",label:t.wsPayments,                  roles:["admin","manager"]},
        {id:"wssuppliers", icon:"🏪",label:t.wsSuppliers,                 roles:["admin","manager"]},
        {id:"wssuporders", icon:"📋",label:t.wsPurchaseOrders,            roles:["admin","manager"]},
        {id:"wssupinv",    icon:"🧾",label:t.wsSupInvoices,roles:["admin","manager"]},
        {id:"wsstock",     icon:"📦",label:t.wsStock,                     roles:["admin","manager"]},
        {id:"wstransfer",  icon:"🔄",label:t.wsTransfer,                  roles:["admin","manager"]},
        {id:"wsservices",  icon:"🔧",label:t.wsServices,                  roles:["admin","manager"]},
        {id:"wsmechpay",   icon:"💼",label:"Mechanic Pay",                 roles:["admin","manager"]},
        {id:"wscarforsale",icon:"🏷️",label:"For Sale Cars",                roles:["admin","manager"]},
        {id:"wscarsold",   icon:"🏁",label:"Sold Cars",                    roles:["admin","manager"]},
        {id:"wscarcancelled",icon:"❌",label:"Cancelled Sales",            roles:["admin","manager"]},
        {id:"wsdocs",      icon:"📎",label:t.wsDocs||"Documents",          roles:["admin","manager"]},
        {id:"wslicencerenewal",icon:"🪪",label:t.wsLicenceRenewal||"Licence Renewals", roles:["admin","manager"]},
        {id:"wsstatement", icon:"📄",label:t.wsStatement,                 roles:["admin"]},
        {id:"wsreport",    icon:"📊",label:t.wsReport,                    roles:["admin"]},
        {id:"wssubscriptions",icon:"💳",label:t.wsSubscriptions,          roles:["admin"]},
      ]
    }]:[]),
    // Workshop role: 4 organised sub-groups (this IS their whole app)
    ...(role==="workshop"?[
      {
        id:"grp_ws_jobs", icon:"🔧", label:t.grpWorkshop||"Workshop — Jobs", roles:["workshop"], badge:pendingWsBookings,
        children:[
          {id:"wsdash",      icon:"🏠",label:tk("edTitle"),   roles:["workshop"], wsRoles:["manager","estimator","controller",...(wsMechHome?["mechanic"]:[])]},
          {id:"workshop",    icon:"🔧",label:t.wsJobs,       roles:["workshop"]},
          {id:"wstimer",     icon:"⏱️",label:t.wsWorkTimer||"Work Timer", roles:["workshop"], wsRoles:["main","manager","estimator","controller"]},
          {id:"wscustomers", icon:"👥",label:t.wsCustomers,  roles:["workshop"], wsRoles:["main","manager","estimator"]},
          {id:"wsbookings",  icon:"🗓️",label:t.wsBookings||"Bookings", roles:["workshop"], badge:pendingWsBookings},
          {id:"wsreminders", icon:"🔔",label:t.wsReminders||"Service Reminders", roles:["workshop"], wsRoles:["main","manager","estimator"]},
          {id:"wsquotations",icon:"📝",label:t.wsQuotations, roles:["workshop"], wsRoles:["main","manager","estimator"]},
          {id:"wsinvoices",  icon:"🧾",label:t.wsInvoices,   roles:["workshop"], wsRoles:["main","manager","estimator"]},
          {id:"wspayments",  icon:"💳",label:t.wsPayments,   roles:["workshop"], wsRoles:["main","manager","estimator"]},
          {id:"wsspareshop", icon:"🏪",label:t.wsSpareShop||"Spare Shop", roles:["workshop"]},
        ]
      },
      {
        id:"grp_ws_procurement", icon:"🏪", label:t.wsProcurement, roles:["workshop"],
        children:[
          {id:"wssuppliers", icon:"🏪",label:t.wsSuppliers,                  roles:["workshop"], wsRoles:["main","manager","estimator"]},
          {id:"wssuporders", icon:"📋",label:t.wsPurchaseOrders,             roles:["workshop"], wsRoles:["main","manager","estimator"]},
          {id:"wssupinv",    icon:"🧾",label:t.wsSupInvoices, roles:["workshop"], wsRoles:["main","manager","estimator"]},
        ]
      },
      {
        id:"grp_ws_stock", icon:"📦", label:t.wsStockGroup, roles:["workshop"],
        children:[
          {id:"wsstock",    icon:"📦",label:t.wsStock,    roles:["workshop"], wsRoles:["main","manager","estimator"]},
          {id:"wstransfer", icon:"🔄",label:t.wsTransfer, roles:["workshop"], wsRoles:["main","manager","estimator"]},
          {id:"wsservices", icon:"🔧",label:t.wsServices, roles:["workshop"], wsRoles:["main","manager","estimator"]},
        ]
      },
      {
        id:"grp_ws_admin", icon:"📊", label:t.wsAdmin, roles:["workshop"],
        children:[
          {id:"wsmechpay",   icon:"💼",label:"Mechanic Pay",         roles:["workshop"], wsRoles:["main","manager"]},
          {id:"wscarforsale",icon:"🏷️",label:"For Sale Cars",        roles:["workshop"], wsRoles:["main","manager"]},
          {id:"wscarsold",   icon:"🏁",label:"Sold Cars",            roles:["workshop"], wsRoles:["main","manager"]},
          {id:"wscarcancelled",icon:"❌",label:"Cancelled Sales",    roles:["workshop"], wsRoles:["main","manager"]},
          {id:"wsdocs",      icon:"📎",label:t.wsDocs||"Documents", roles:["workshop"], wsRoles:["main","manager","estimator"]},
          {id:"wsmatch",     icon:"🔎",label:"Scrapyard Match",       roles:["workshop"], wsRoles:["main","manager"]},
          {id:"wslicencerenewal",icon:"🪪",label:t.wsLicenceRenewal||"Licence Renewals",roles:["workshop"], wsRoles:["main","manager"]},
          {id:"wsstatement", icon:"📄",label:t.wsStatement,    roles:["workshop"], wsRoles:["main"]},
          {id:"wsreport",    icon:"📊",label:t.wsReport,       roles:["workshop"], wsRoles:["main"]},
          {id:"wsprofile",   icon:"⚙️",label:t.wsSettings,     roles:["workshop"], wsRoles:["main"]},
        ]
      },
    ]:[]),
    {
      id:"grp_supplier", icon:"🏭", label:ts("My Catalogue"), roles:["supplier"],
      children:[
        {id:"supplierParts",  icon:"📦",label:ts("My Parts"),   roles:["supplier"]},
        {id:"supplierStock",  icon:"📊",label:ts("My Stock"),   roles:["supplier"]},
        {id:"supplierPurchaseInvoices",icon:"📥",label:ts("Purchase Invoices"), roles:["supplier"],badge:supplierPurchaseInvoices.filter(i=>i.status!=="received").length||0},
        {id:"supplierStockTake",icon:"🔢",label:ts("My Stock Take"), roles:["supplier"]},
        {id:"supplierScanStock",icon:"📷",label:ts("Scan Stock Take"), roles:["supplier"]},
        {id:"supplierStockLogs",icon:"📜",label:ts("My Stock Records"), roles:["supplier"]},
        {id:"supplierOrders", icon:"📋",label:ts("My Orders"),  roles:["supplier"],badge:supplierBookings.filter(b=>b.status==="pending").length||0},
        {id:"supplierQueries",icon:"💬",label:ts("My Queries"), roles:["supplier"],badge:supplierQueries.filter(q=>q.status==="pending").length||0},
        {id:"supplierCustomers",icon:"🎁",label:ts("My Customers"), roles:["supplier"]},
        {id:"supplierTeam",icon:"👥",label:ts("My Team"), roles:["supplier"]},
      ]
    },
    {
      id:"grp_licence_agent", icon:"🪪", label:t.laNavGroupLabel||"Licence Renewals", roles:["licence_agent"],
      children:[
        {id:"licenceAgentQueue", icon:"🪪", label:t.laNavRenewalQueue||"Renewal Queue", roles:["licence_agent"]},
        {id:"licenceAgentOwnership", icon:"🔁", label:t.laNavChangeOwnership||"Change Ownership", roles:["licence_agent"]},
        {id:"licenceAgentAgents", icon:"🧑‍💼", label:t.laManageAgents||"Manage Agents", roles:["licence_agent"]},
      ]
    },
    {
      id:"grp_car_sales", icon:"🏷️", label:t.loginCarSales||"Car Sales", roles:["car_sales","carsales_admin"],
      children:[
        {id:"carSalesListings", icon:"🏷️", label:t.carSalesListingsNav||"Listings", roles:["car_sales","carsales_admin"]},
      ]
    },
    {
      id:"grp_rental", icon:"🔑", label:t.grpRental||"Rental", roles:["rental","rental_admin"],
      children:[
        {id:"rental_dashboard", icon:"📊", label:t.rentalDashboard||"Dashboard", roles:["rental","rental_admin"]},
        {id:"rental_vehicles",  icon:"🚗", label:t.rentalVehicles||"Vehicles",  roles:["rental","rental_admin"]},
        {id:"rental_bookings",  icon:"📋", label:t.rentalBookings||"Bookings",  roles:["rental","rental_admin"]},
        {id:"rental_customers", icon:"👥", label:t.rentalCustomers||"Customers",roles:["rental","rental_admin"]},
        {id:"rental_settings",  icon:"⚙️", label:t.rentalSettings||"Settings",  roles:["rental","rental_admin"]},
      ]
    },
    {
      id:"grp_sales", icon:"🛒", label:t.grpSales, roles:["admin","manager","shipper","customer"],
      badge: pendingCnt,
      children:[
        {id:"pos",icon:"🖥️",label:"POS",roles:["admin","manager"]},
        {id:"my_sales",icon:"📊",label:"My Statement",roles:["admin","manager"]},
        {id:"my_requests",icon:"📤",label:"My Requests",roles:["admin","manager"],badge:posReqReplied||0},
        {id:"shop",icon:"🛒",label:t.shop,roles:["admin","customer"]},
        {id:"picking",icon:"🔍",label:t.picking,roles:["admin","shipper"],badge:pendingCnt},
        {id:"orders",icon:"📋",label:t.orders,roles:["admin","shipper"]},
        {id:"myorders",icon:"📦",label:t.myOrders,roles:["customer"]},
        {id:"salesInvoices",icon:"🧾",label:t.salesInvoices,roles:["admin","manager"]},
        {id:"customerReturns",icon:"↩️",label:t.customerReturns,roles:["admin","manager"]},
        {id:"customers",icon:"👥",label:t.customers,roles:["admin"]},
        {id:"customerqueries",icon:"💬",label:t.customerQueries,roles:["admin"],badge:pendingCQ},
        {id:"myqueries",icon:"💬",label:t.myQueries,roles:["customer"]},
      ]
    },
    {
      id:"grp_reports", icon:"📊", label:t.grpReports, roles:["admin","manager"],
      children:[
        {id:"reports",icon:"📊",label:t.reports,roles:["admin","manager"]},
        {id:"agents",icon:"🏢",label:"AI Agent Office",roles:["admin","manager"]},
        {id:"payments",icon:"💳",label:t.payments,roles:["admin"]},
      ]
    },
    {
      id:"grp_system", icon:"⚙️", label:t.grpSystem, roles:["admin"],
      children:[
        {id:"vehicles",icon:"🚗",label:t.vehicleMgmt||"Vehicles",roles:["admin"]},
        {id:"branches",icon:"🏢",label:t.branchMgmt||"Branches",roles:["admin"],badge:branches.filter(b=>b.status==="pending").length||0},
        {id:"settings",icon:"⚙️",label:t.settings,roles:["admin"]},
        {id:"automation",icon:"🤖",label:"Automation",roles:["admin"]},
        {id:"partmatch",icon:"🔗",label:"Part Library Matching",roles:["admin"]},
        {id:"users",icon:"🔑",label:t.users,roles:["admin"]},
        {id:"marketplace",icon:"💰",label:"Scrapyard Match",roles:["admin"]},
        {id:"branchProfile",    icon:"🏢",label:"My Branch",        roles:["admin"],branchAdminOnly:true},
        {id:"branch_users",     icon:"👤",label:"Branch Users",     roles:["admin"],branchAdminOnly:true},
        {id:"vehicleRequests",  icon:"🚗",label:"Vehicle Requests", roles:["admin"],branchAdminOnly:true,badge:pendingVehicleRequests},
        {id:"workshopfeedback", icon:"💬",label:"App Feedback",     roles:["admin"],badge:pendingWsFeedback},
        {id:"mindmaps",         icon:"🧠",label:"Mind Map",         roles:["admin"]},
      ]
    },
  ].filter(g=>
    (g.roles.includes(role)||(isBranchUser&&g.roles.includes("admin")&&g.id!=="grp_workshop"&&g.id!=="grp_all_scraps"))
    && !(isSpareShop&&g.id==="grp_sy_sales")
  ).map(g=>({
    ...g,
    children:g.children.filter(c=>{
      if(isMobileDevice&&c.id==="systemMap") return false;
      if(isBranchUser){
        // branch users see admin tabs scoped to their role
        const BA_HIDE=new Set(["dashboard","loginlogs","wsgrowth","adclicks","adcontracts","branches","settings","automation","users","wssubscriptions","vehicles","systemMap","workshopfeedback"]);
        if(!c.roles.includes("admin")||BA_HIDE.has(c.id)) return false;
        // branchAdminOnly items only visible to branch_admin
        if(c.branchAdminOnly && role!=="branch_admin") return false;
        // branch_warehouse: inventory + orders + stocktake only
        if(role==="branch_warehouse") return ["inventory","stocktake","stockmove","orders"].includes(c.id);
        // branch_picker: orders only
        if(role==="branch_picker") return ["orders","picking"].includes(c.id);
        // branch_salesman: POS + My Statement
        if(role==="branch_salesman") return ["pos","my_sales","my_requests"].includes(c.id);
        // branch_manager + branch_admin: full access minus hidden
        return true;
      }
      if(c.branchAdminOnly) return false;
      return c.roles.includes(role)&&(!c.wsRoles||role!=="workshop"||c.wsRoles.includes(wsSubRole));
    })
  })).filter(g=>g.children.length>0);

  // Flat list for mobile nav — role-based
  const mobileNav=(()=>{
    if(role==="customer") return [
      {id:"shop",    icon:"🛒",label:t.shop},
      {id:"myorders",icon:"📦",label:t.myOrders},
      {id:"myqueries",icon:"💬",label:t.myQueries},
    ];
    if(role==="supplier") return [
      {id:"supplierParts",  icon:"📦",label:"My Parts"},
      {id:"supplierStock",  icon:"📊",label:"My Stock"},
      {id:"supplierOrders", icon:"📋",label:"My Orders"},
      {id:"supplierQueries",icon:"💬",label:"My Queries"},
      {id:"supplierCustomers",icon:"🎁",label:"My Customers"},
      {id:"supplierTeam",icon:"👥",label:"My Team"},
    ];
    if(role==="stockman") return [
      {id:"inventory",icon:"📦",label:t.inventory,badge:lowStock.length},
      {id:"stocktake",icon:"🔢",label:t.stockTake},
      {id:"stockmove",icon:"🔀",label:t.stockMove},
      {id:"partPhotos",icon:"📸",label:t.partPhotos||"Photos"},
    ];
    if(role==="licence_agent") return [
      {id:"licenceAgentQueue",icon:"🪪",label:t.laNavRenewalQueue||"Renewal Queue"},
      {id:"licenceAgentOwnership",icon:"🔁",label:t.laNavChangeOwnership||"Change Ownership"},
    ];
    if(role==="car_sales"||role==="carsales_admin") return [
      {id:"carSalesListings",icon:"🏷️",label:t.carSalesListingsNav||"Listings"},
    ];
    if(role==="scrapyard"||role==="scrapyard_admin") return [
      {id:"sy_dashboard",icon:"📊", label:t.syDashboard||"Dashboard"},
      {id:"sy_parts",    icon:"📦", label:t.syParts||"Parts", badge:scrapLowStock.length},
      ...(!isSpareShop?[
        {id:"sy_orders",  icon:"📋", label:t.syOrders||"Orders",   badge:syOrders.filter(o=>o.status==="Processing"||o.status==="Quoted").length||0},
        {id:"sy_invoices",icon:"🧾", label:t.syInvoices||"Invoices"},
        {id:"sy_gate",    icon:"🛡️", label:t.syGate||"Gate"},
      ]:[]),
    ];
    if(role==="rental"||role==="rental_admin") return [
      {id:"rental_dashboard",icon:"📊", label:t.rentalDashboard||"Dashboard"},
      {id:"rental_vehicles", icon:"🚗", label:t.rentalVehicles||"Vehicles"},
      {id:"rental_bookings", icon:"📋", label:t.rentalBookings||"Bookings", badge:rentalBookings.filter(b=>b.status==="Reserved"||b.status==="Active").length||0},
      {id:"rental_customers",icon:"👥", label:t.rentalCustomers||"Customers"},
      {id:"rental_settings", icon:"⚙️", label:t.rentalSettings||"Settings"},
    ];
    if(role==="shipper") return [
      {id:"orders",    icon:"📋",label:t.orders,badge:pendingCnt},
      {id:"picking",   icon:"🔍",label:t.picking},
      {id:"inventory", icon:"📦",label:t.inventory,badge:lowStock.length},
    ];
    if(role==="manager") return [
      {id:"pos",       icon:"🖥️",label:"POS"},
      {id:"my_sales",  icon:"📊",label:"My Sales"},
      {id:"inventory", icon:"📦",label:t.inventory},
      {id:"orders",    icon:"📋",label:t.orders,badge:pendingCnt},
      {id:"reports",   icon:"📊",label:t.reports},
    ];
    if(role==="workshop"&&wsRole==="mechanic") return [
      {id:"workshop",    icon:"🔧",label:"Jobs"},
    ];
    if(role==="workshop") return [
      {id:"workshop",    icon:"🔧",label:"Jobs"},
      {id:"wscustomers", icon:"👥",label:"WS Customers"},
      {id:"wsquotations",icon:"📝",label:"Quotations"},
      {id:"wsinvoices",  icon:"🧾",label:"Invoices"},
      {id:"wspayments",  icon:"💳",label:"Payments"},
    ];
    if(role==="branch_picker") return [
      {id:"orders",    icon:"📋",label:t.orders,badge:pendingCnt},
      {id:"picking",   icon:"🔍",label:t.picking},
    ];
    if(role==="branch_salesman") return [
      {id:"pos",      icon:"🖥️", label:"POS"},
      {id:"my_requests", icon:"📤", label:"Requests", badge:posReqReplied||0},
      {id:"my_sales", icon:"📊", label:"My Sales"},
    ];
    if(role==="branch_warehouse") return [
      {id:"inventory", icon:"📦",label:t.inventory,badge:lowStock.length},
      {id:"orders",    icon:"📋",label:t.orders,badge:pendingCnt},
      {id:"stocktake", icon:"🔢",label:t.stockTake},
    ];
    if(role==="branch_manager") return [
      {id:"inventory", icon:"📦",label:t.inventory,badge:lowStock.length},
      {id:"orders",    icon:"📋",label:t.orders,badge:pendingCnt},
      {id:"customers", icon:"👥",label:t.customers},
      {id:"buyerdesk", icon:"🧑‍💼",label:"Buyer Desk",badge:posReqPending||0},
      {id:"rfq",       icon:"📋",label:t.rfqSession||"RFQ",badge:overdueAutoRfq||0},
      {id:"suppliers", icon:"🏭",label:t.suppliers},
    ];
    if(role==="branch_admin") return [
      {id:"inventory",       icon:"📦",label:t.inventory,badge:lowStock.length},
      {id:"orders",          icon:"📋",label:t.orders,badge:pendingCnt},
      {id:"customers",       icon:"👥",label:t.customers},
      {id:"buyerdesk",       icon:"🧑‍💼",label:"Buyer Desk",badge:posReqPending||0},
      {id:"rfq",             icon:"📋",label:t.rfqSession||"RFQ",badge:overdueAutoRfq||0},
      {id:"suppliers",       icon:"🏭",label:t.suppliers},
      {id:"vehicleRequests", icon:"🚗",label:"Vehicle Requests",badge:pendingVehicleRequests},
      {id:"branch_users",    icon:"👤",label:"Users"},
    ];
    if(role==="demo") return [
      {id:"vehicles",  icon:"🚗",label:t.vehicleMgmt||"Vehicles"},
      {id:"suppliers", icon:"🏭",label:t.suppliers},
      {id:"inventory", icon:"📦",label:t.inventory},
      {id:"shop",      icon:"🛒",label:t.shop},
    ];
    // admin — show most used
    return [
      {id:"dashboard", icon:"📊",label:t.dashboard},
      {id:"inventory", icon:"📦",label:t.inventory,badge:lowStock.length},
      {id:"orders",    icon:"📋",label:t.orders,badge:pendingCnt},
      {id:"pos",       icon:"🖥️",label:"POS"},
      {id:"my_sales",  icon:"📊",label:"My Sales"},
    ];
  })();

  // Track which groups are expanded
  const [expandedGroups,setExpandedGroups]=useState(()=>{
    // Auto-expand the group containing current tab
    const initial={};
    navGroups.forEach(g=>{if(g.children.find(c=>c.id===initTab))initial[g.id]=true;});
    return initial;
  });
  const toggleGroup=(id)=>setExpandedGroups(p=>({...p,[id]:!p[id]}));

  // When tab changes, expand its group
  useEffect(()=>{
    navGroups.forEach(g=>{if(g.children.find(c=>c.id===tab))setExpandedGroups(p=>({...p,[g.id]:true}));});
  },[tab]);

  // Workshop onboarding tour — auto-run once per user on first login, replayable via the 🧭 sidebar button
  const [tourActive,setTourActive]=useState(false);
  useEffect(()=>{
    if(role!=="workshop"||!user?.id) return;
    try{
      if(!localStorage.getItem(tourSeenKey(user.id))){
        // Re-check the flag when the timer actually fires, not just when it was
        // scheduled — otherwise a user who manually opens the 🧭 tour and finishes
        // it within this window gets it reopened on them right after closing it,
        // since this pending timeout has no idea that already happened.
        const t=setTimeout(()=>{
          try{ if(!localStorage.getItem(tourSeenKey(user.id))) setTourActive(true); }catch{/* ignore */}
        },900);
        return ()=>clearTimeout(t);
      }
    }catch{/* localStorage unavailable — skip auto-tour, manual 🧭 button still works */}
  },[role,user?.id]);
  const closeTour=()=>{
    setTourActive(false);
    try{ if(user?.id) localStorage.setItem(tourSeenKey(user.id),"1"); }catch{/* best-effort only */}
  };

  // Demo: override nav to only inventory + shop
  if(isDemo){
    navGroups.length=0;
    navGroups.push(
      {id:"grp_demo",icon:"🛍️",label:"Demo",roles:["demo"],children:[
        {id:"vehicles",icon:"🚗",label:t.vehicleMgmt||"Vehicles",roles:["demo"]},
        {id:"suppliers",icon:"🏭",label:t.suppliers,roles:["demo"]},
        {id:"inventory",icon:"📦",label:t.inventory,roles:["demo"]},
        {id:"shop",icon:"🛒",label:t.shop,roles:["demo"]},
        {id:"pos",icon:"🖥️",label:"POS",roles:["demo"]},
        {id:"picking",icon:"🔍",label:t.picking,roles:["demo"]},
        {id:"stocktake",icon:"🔢",label:t.stockTake,roles:["demo"]},
        {id:"stockmove",icon:"🔀",label:t.stockMove,roles:["demo"]},
        {id:"orders",icon:"📋",label:t.orders,roles:["demo"]},
        {id:"salesInvoices",icon:"🧾",label:t.salesInvoices,roles:["demo"]},
        {id:"reports",icon:"📊",label:t.reports,roles:["demo"]},
      ]}
    );
  }

  const navItems=navGroups.flatMap(g=>g.children); // for compatibility

  if(loading) return (
    <div style={{background:"#0a0f1a",minHeight:"100vh",display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"'DM Sans',sans-serif"}}>
      <style>{CSS}{`
        @keyframes pulseGlow{0%,100%{opacity:.5;transform:scale(1)}50%{opacity:1;transform:scale(1.08)}}
        @keyframes wrenchDraw{0%{stroke-dashoffset:140}70%,100%{stroke-dashoffset:0}}
        @keyframes ldFill{from{width:0%}to{width:100%}}
        @keyframes fadeUp{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
      `}</style>
      <div style={{textAlign:"center",animation:"fadeUp .5s ease"}}>
        {/* VelGenius shield mark, wrench squiggle drawing in like a running trace */}
        <div style={{position:"relative",width:110,height:110,margin:"0 auto 28px",display:"flex",alignItems:"center",justifyContent:"center"}}>
          <div style={{position:"absolute",inset:14,borderRadius:"50%",background:"radial-gradient(circle,rgba(232,93,4,.25) 0%,transparent 70%)",animation:"pulseGlow 1.4s ease-in-out infinite"}}/>
          <svg width="96" height="96" viewBox="0 0 120 120" fill="none" style={{position:"relative"}}>
            <path d="M44,15 L60,34 L76,15 L107,33 L107,87 L60,114 L13,87 L13,33 Z" fill="#101725" stroke="#3a4152" strokeWidth="6" strokeLinejoin="round"/>
            <path d="M22,74 H36 L42,62 L49,86 L55,74 H58 L64,64 L74,52 H88 L96,62 L101,65 V74" fill="none" stroke="#e85d04" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round"
              strokeDasharray="140" style={{animation:"wrenchDraw 1.3s ease-in-out infinite"}}/>
            <circle cx="70" cy="77" r="6" fill="#101725" stroke="#e85d04" strokeWidth="5"/>
            <circle cx="93" cy="77" r="6" fill="#101725" stroke="#e85d04" strokeWidth="5"/>
          </svg>
        </div>
        {/* App name */}
        <div style={{fontFamily:"'Barlow Condensed',sans-serif",fontSize:28,fontWeight:500,color:"#f1f5f9",letterSpacing:".02em",marginBottom:4}}>
          <span style={{fontWeight:700,color:"#e85d04"}}>VEL</span>GENIUS
        </div>
        <div style={{fontSize:12,color:"#475569",marginBottom:24,letterSpacing:".06em",textTransform:"uppercase"}}>Loading your workspace</div>
        {/* Progress bar */}
        <div style={{width:220,margin:"0 auto 14px",background:"rgba(255,255,255,.06)",borderRadius:999,height:5,overflow:"hidden"}}>
          <div style={{height:"100%",background:"linear-gradient(90deg,var(--accent),#ff9a5c)",borderRadius:999,
            width:loadingItems.length?`${Math.min(100,Math.round(loadingItems.filter(x=>x.status!=="loading").length/Math.max(loadingItems.length,1)*100))}%`:"30%",
            transition:"width .4s ease",animation:loadingItems.length===0?"ldFill 2s ease-in-out infinite":undefined}}/>
        </div>
        {/* Item list */}
        <div style={{fontSize:11,color:"#334155",minHeight:16}}>
          {loadingItems.length>0
            ? loadingItems[loadingItems.length-1].status==="loading"
              ? `Loading ${loadingItems[loadingItems.length-1].label}…`
              : `✓ ${loadingItems[loadingItems.length-1].label}`
            : t.connecting}
        </div>
      </div>
    </div>
  );

  // Branch suspended: block non-admin users if their branch is suspended
  if(role!=="admin"&&currentBranch?.status==="suspended"){
    const activateUrl=`${window.location.origin}${window.location.pathname}?activate_branch=1`;
    return (
      <div style={{fontFamily:"'DM Sans',sans-serif",background:"var(--bg)",minHeight:"100vh",color:"var(--text)",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",padding:"40px 16px"}}>
        <style>{CSS}</style>
        <ShopLogo settings={settings} size="md"/>
        <div style={{marginTop:24,textAlign:"center",maxWidth:440}}>
          <div style={{fontSize:48,marginBottom:12}}>⏸</div>
          <div style={{fontSize:22,fontWeight:800,marginBottom:8}}>Branch Suspended</div>
          <div style={{fontSize:14,color:"var(--text3)",marginBottom:24,lineHeight:1.6}}>
            <strong>{currentBranch?.name}</strong> has been suspended.<br/>
            Please contact the administrator to settle your account.<br/>
            Once you receive your activation code, click below to reactivate.
          </div>
          <a href={activateUrl} style={{display:"block",background:"var(--accent)",color:"#fff",borderRadius:10,padding:"13px",fontSize:15,fontWeight:700,textDecoration:"none",textAlign:"center",marginBottom:12}}>
            🔑 Enter Activation Code
          </a>
          <button onClick={onLogout} style={{background:"none",border:"1px solid var(--border)",borderRadius:8,padding:"9px 20px",color:"var(--text3)",cursor:"pointer",fontSize:13,width:"100%"}}>
            Log Out
          </button>
        </div>
      </div>
    );
  }

  const PH=({title,subtitle,action})=>(
    <div className="page-header" style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:22}}>
      <div><h1 style={{fontSize:20,fontWeight:700,lineHeight:1.2}}>{title}</h1>{subtitle&&<p style={{color:"var(--text3)",fontSize:13,marginTop:3}}>{subtitle}</p>}</div>
      {action}
    </div>
  );

  const SC=({label,value,icon,color,onClick})=>(
    <div className="stat-card card card-hover" style={{"--gc":color+"20",cursor:onClick?"pointer":"default"}} onClick={onClick}>
      <div style={{display:"flex",justifyContent:"space-between"}}>
        <div><div style={{fontSize:11,color:"var(--text3)",fontWeight:700,textTransform:"uppercase",letterSpacing:".07em",marginBottom:8}}>{label}</div><div style={{fontSize:26,fontWeight:700,color,fontFamily:"Rajdhani,sans-serif",lineHeight:1}}>{value}</div></div>
        <div style={{fontSize:26,opacity:.8}}>{icon}</div>
      </div>
    </div>
  );

  return (
    <div style={{fontFamily:"'DM Sans',sans-serif",background:"var(--bg)",minHeight:"100vh",color:"var(--text)"}}>
      <style>{CSS}</style>

      {/* SIDEBAR */}
      <aside className="sidebar" style={{width:240,position:"fixed",height:"100vh",zIndex:50,display:"flex",flexDirection:"column"}}>
        {/* Brand + user */}
        <div style={{padding:"16px 14px 10px"}}>
          <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:12}}>
            {role==="workshop"?<RoleAvatar role={wsSubRole} size={48}/>:<div style={{width:36,height:36,borderRadius:10,background:"var(--accent)",display:"flex",alignItems:"center",justifyContent:"center",fontWeight:700,fontSize:13,color:"#fff",flexShrink:0,fontFamily:"'Rajdhani',sans-serif",letterSpacing:".05em"}}>
              {(user.name||user.username||"?").slice(0,2).toUpperCase()}
            </div>}
            <div style={{overflow:"hidden"}}>
              <div style={{fontSize:13,fontWeight:600,color:"var(--text)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",maxWidth:150}}>{user.name||user.username}</div>
              {role==="workshop"?<div style={{marginTop:3}}><RoleBadge role={wsSubRole}/></div>
              :<div style={{fontSize:10,color:"var(--text3)",textTransform:"uppercase",letterSpacing:".06em",marginTop:1}}>{t[role]||role}</div>}
            </div>
          </div>
          <div style={{maxWidth:"100%",overflow:"hidden",marginBottom:4}}>
            <ShopLogo settings={wsDisplaySettings} size="sm"/>
          </div>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,marginBottom:10}}>
            <span style={{fontSize:10,color:"var(--text3)",letterSpacing:".02em"}}>Powered by <span style={{color:"var(--accent)",fontWeight:700}}>VelGenius</span></span>
            <span style={{display:"inline-flex",alignItems:"center",gap:5}}>
              <span style={{width:6,height:6,borderRadius:"50%",background:"var(--green)",display:"inline-block",flexShrink:0}}/>
              <span style={{fontSize:10,color:"var(--text3)",letterSpacing:".03em"}}>{t.connected||"Connected"}</span>
            </span>
          </div>
          {langs.length>1&&<LangPicker langs={langs} lang={lang} setLang={setLang}/>}
        </div>
        {role!=="admin"&&sub?.label&&<div className={sub.daysLeft!=null&&sub.daysLeft<=7?"wsFlash":undefined} style={{margin:"0 12px 8px",background:"rgba(255,122,46,.15)",borderRadius:7,padding:"3px 9px",fontSize:11,color:"var(--accent)",fontWeight:600,textAlign:"center"}}>{sub.label}</div>}

        {branches.length>0&&(
          <div style={{margin:"0 12px 8px"}}>
            {role==="admin"?(
              <select value={currentBranch?.id||"__all__"} onChange={e=>{
                if(e.target.value==="__all__") setCurrentBranch(null);
                else setCurrentBranch(branches.find(b=>b.id===e.target.value)||null);
              }} style={{width:"100%",background:"var(--surface2)",border:"1px solid var(--border)",borderRadius:8,padding:"6px 8px",fontSize:12,color:"var(--text)",cursor:"pointer",fontFamily:"inherit"}}>
                {/* Options get an explicit dark color — the native dropdown popup always
                    renders on a light background regardless of the select's own (dark
                    sidebar) styling, so inheriting var(--text) here made the list unreadable. */}
                <option value="__all__" style={{color:"#1c1c1e",background:"#fff"}}>{t.branchAllBranches}</option>
                {branches.map(b=><option key={b.id} value={b.id} style={{color:"#1c1c1e",background:"#fff"}}>{b.name}</option>)}
              </select>
            ):(
              <div style={{background:"var(--surface2)",border:"1px solid var(--border)",borderRadius:8,padding:"6px 8px",fontSize:12,color:"var(--text3)",textAlign:"center"}}>
                {currentBranch?.name||"—"}
              </div>
            )}
          </div>
        )}
        <nav style={{padding:"0 7px",flex:1,overflowY:"auto",paddingBottom:6}}>
          {navGroups.map(g=>{
            const isExpanded=expandedGroups[g.id];
            const hasActiveChild=g.children.find(c=>c.id===tab);
            return (
              <div key={g.id} style={{marginBottom:2}}>
                {/* Group header */}
                <button className={`sb-grp${hasActiveChild?" has-active":""}`} aria-expanded={!!isExpanded} onClick={()=>toggleGroup(g.id)} style={{display:"flex",alignItems:"center",gap:8,width:"100%",padding:"9px 10px",border:"none",borderRadius:9,cursor:"pointer",fontSize:12.5,fontFamily:"inherit",fontWeight:600,textAlign:"left",transition:"background .18s,color .18s"}}>
                  <span style={{fontSize:14}}>{g.icon}</span>
                  <span style={{flex:1,letterSpacing:".02em"}}>{g.label}</span>
                  {g.badge>0&&!isExpanded&&<span style={{background:"var(--accent)",color:"#fff",borderRadius:99,minWidth:16,height:16,display:"flex",alignItems:"center",justifyContent:"center",fontSize:9,fontWeight:700,padding:"0 4px"}}>{g.badge}</span>}
                  <span style={{fontSize:10,color:"var(--text3)",transition:"transform .18s",transform:isExpanded?"rotate(90deg)":"rotate(0deg)"}}>▶</span>
                </button>
                {/* Sub items */}
                {isExpanded&&(
                  <div style={{marginLeft:8,marginTop:1,borderLeft:"2px solid var(--surface3)",paddingLeft:8}}>
                    {g.children.map(n=>(
                      <button key={n.id} data-tour-id={n.id} className={`sb-sub${tab===n.id?" on":""}`} aria-current={tab===n.id?"page":undefined} onClick={()=>setTab(n.id)} style={{display:"flex",alignItems:"center",gap:8,width:"100%",padding:"8px 10px",border:"none",borderRadius:7,cursor:"pointer",fontSize:12.5,fontFamily:"inherit",fontWeight:tab===n.id?600:400,marginBottom:1,textAlign:"left",transition:"background .18s,color .18s"}}>
                        <span style={{fontSize:13}}>{n.icon}</span>
                        <span style={{flex:1}}>{n.label}</span>
                        {n.badge>0&&<span style={{background:"var(--accent)",color:"#fff",borderRadius:99,minWidth:16,height:16,display:"flex",alignItems:"center",justifyContent:"center",fontSize:9,fontWeight:700,padding:"0 3px"}}>{n.badge}</span>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
        <div style={{padding:"9px 12px 14px",borderTop:"1px solid var(--border)",display:"flex",flexDirection:"column",gap:5}}>
          {(role==="admin"||role==="customer")&&(
            <button className="btn btn-primary btn-sm" style={{width:"100%",position:"relative"}} onClick={()=>openM("checkout")}>
              {t.cart} {cartCount>0&&<span style={{background:"rgba(255,255,255,.25)",borderRadius:99,padding:"1px 7px",fontSize:11}}>{cartCount}</span>}
            </button>
          )}
          <div style={{display:"flex",gap:6,justifyContent:"center"}}>
            {role==="workshop"&&(
              <button className="btn btn-ghost btn-sm" style={{flex:1,padding:"8px 0"}} onClick={()=>setTourActive(true)} title="Take a Tour" aria-label="Take a Tour"><svg className="sb-icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="m16.2 7.8-2.1 6.3-6.3 2.1 2.1-6.3z"/></svg></button>
            )}
            {(role==="workshop"||role==="admin")&&(
              <a className="btn btn-ghost btn-sm" href={helpUrl()} target="_blank" rel="noopener noreferrer" style={{flex:1,padding:"8px 0",textDecoration:"none"}} title="Help & tutorials — search and learn how to use VelGenius" aria-label="Help & tutorials"><svg className="sb-icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/></svg></a>
            )}
            <button className="btn btn-ghost btn-sm" style={{flex:1,padding:"8px 0"}} onClick={()=>openM("changePassword")} title={t.changePassword||"Change Password"} aria-label={t.changePassword||"Change Password"}><svg className="sb-icon" viewBox="0 0 24 24"><circle cx="7.5" cy="15.5" r="4.5"/><path d="M10.7 12.3 21 2M16 7l3 3M14 9l2 2"/></svg></button>
            <button className="btn btn-ghost btn-sm" style={{flex:1,padding:"8px 0"}} onClick={clearAppCache} title="Clear Cache — force a fresh reload if the app looks out of date" aria-label="Clear cache"><svg className="sb-icon" viewBox="0 0 24 24"><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M8 16H3v5"/></svg></button>
            <button className="btn btn-ghost btn-sm" style={{flex:1,padding:"8px 0",color:"rgba(248,113,113,.9)"}} onClick={onLogout} title={t.logout||"Sign Out"} aria-label={t.logout||"Sign Out"}><svg className="sb-icon" viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></svg></button>
          </div>
          <div style={{fontSize:10,color:"var(--text3)",textAlign:"center",marginTop:2,letterSpacing:".03em"}}>v{APP_VERSION} · {APP_UPDATE_DATE}</div>
        </div>
      </aside>

      {/* SLIDE-IN DRAWER (mobile full nav) */}
      <div className={`drawer-backdrop${drawerOpen?" open":""}`} onClick={()=>setDrawerOpen(false)}/>
      <div className={`drawer${drawerOpen?" open":""}`}>
        {/* Drawer header */}
        <div style={{padding:"16px 16px 10px",borderBottom:"1px solid var(--border)"}}>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:4}}>
            <ShopLogo settings={wsDisplaySettings} size="md"/>
            <button onClick={()=>setDrawerOpen(false)} style={{background:"none",border:"none",color:"var(--text3)",fontSize:20,cursor:"pointer",padding:4}}>✕</button>
          </div>
          <div style={{fontSize:9.5,color:"var(--text3)",letterSpacing:".02em",marginBottom:10}}>Powered by <span style={{color:"var(--accent)",fontWeight:700}}>VelGenius</span></div>
          <div style={{background:"var(--surface2)",borderRadius:9,padding:"8px 10px",marginBottom:8}}>
            <div style={{display:"flex",alignItems:"center",gap:8}}>
              <div style={{width:30,height:30,borderRadius:"50%",background:ROLES[role]?.bg,border:`1.5px solid ${ROLES[role]?.color}55`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:13,flexShrink:0}}>{ROLES[role]?.icon}</div>
              <div>
                <div style={{fontSize:13,fontWeight:600}}>{user.name||user.username}</div>
                <span className="badge" style={{background:ROLES[role]?.bg,color:ROLES[role]?.color,fontSize:10,padding:"1px 7px"}}>{t[role]||role}</span>
                {user.spare_shop_name&&<div style={{fontSize:11,color:"rgba(37,99,235,.8)",marginTop:2,display:"flex",alignItems:"center",gap:3}}>🏪 {user.spare_shop_name} 🔒</div>}
              </div>
            </div>
          </div>
          {langs.length>1&&<LangPicker langs={langs} lang={lang} setLang={setLang}/>}
          {role!=="admin"&&sub?.label&&<div className={sub.daysLeft!=null&&sub.daysLeft<=7?"wsFlash":undefined} style={{marginTop:8,background:"rgba(255,122,46,.15)",borderRadius:7,padding:"4px 10px",fontSize:12,color:"var(--accent)",fontWeight:600,textAlign:"center"}}>{sub.label}</div>}
        </div>
        {/* Drawer nav groups */}
        <nav style={{flex:1,padding:"8px 6px",overflowY:"auto"}}>
          {navGroups.map(g=>{
            const hasActive=g.children.find(c=>c.id===tab);
            return (
              <div key={g.id} style={{marginBottom:2}}>
                <div style={{fontSize:11,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:".07em",padding:"8px 10px 4px"}}>{g.icon} {g.label}</div>
                {g.children.map(n=>(
                  <button key={n.id} data-tour-id={n.id} onClick={()=>{setTab(n.id);setDrawerOpen(false);}}
                    style={{display:"flex",alignItems:"center",gap:9,width:"100%",padding:"10px 12px",background:tab===n.id?"var(--accent)":"none",border:"none",borderRadius:9,color:tab===n.id?"#fff":"var(--text2)",cursor:"pointer",fontSize:14,fontFamily:"inherit",fontWeight:tab===n.id?700:400,marginBottom:2,textAlign:"left",position:"relative"}}>
                    <span style={{fontSize:16}}>{n.icon}</span>
                    <span style={{flex:1}}>{n.label}</span>
                    {(n.badge||0)>0&&<span style={{background:"var(--accent)",color:"#fff",borderRadius:99,minWidth:18,height:18,display:"flex",alignItems:"center",justifyContent:"center",fontSize:10,fontWeight:700,padding:"0 5px"}}>{n.badge}</span>}
                  </button>
                ))}
              </div>
            );
          })}
        </nav>
        <div style={{padding:"10px 10px 16px",borderTop:"1px solid var(--border)",display:"flex",flexDirection:"column",gap:6}}>
          {(role==="admin"||role==="customer")&&(
            <button className="btn btn-primary btn-sm" style={{width:"100%"}} onClick={()=>{openM("checkout");setDrawerOpen(false);}}>
              🛒 {t.cart} {cartCount>0&&<span style={{background:"rgba(255,255,255,.25)",borderRadius:99,padding:"1px 7px",fontSize:11}}>{cartCount}</span>}
            </button>
          )}
          {role==="workshop"&&(
            <button className="btn btn-ghost btn-sm" style={{width:"100%",fontSize:12}} onClick={()=>{setTourActive(true);setDrawerOpen(false);}}>🧭 Take a Tour</button>
          )}
          {(role==="workshop"||role==="admin")&&(
            <a className="btn btn-ghost btn-sm" href={helpUrl()} target="_blank" rel="noopener noreferrer" style={{width:"100%",fontSize:12,textDecoration:"none"}}>❓ Help &amp; Tutorials</a>
          )}
          <button className="btn btn-ghost btn-sm" style={{width:"100%",fontSize:12}} onClick={()=>{openM("changePassword");setDrawerOpen(false);}}>🔑 Change Password</button>
          <button className="btn btn-ghost btn-sm" style={{width:"100%",fontSize:12}} onClick={clearAppCache} title="App looking out of date? Force a fresh reload">🧹 Clear Cache</button>
          <button className="btn btn-ghost btn-sm" style={{width:"100%",fontSize:12,color:"var(--red)"}} onClick={onLogout}>🚪 {t.logout}</button>
          <div style={{display:"flex",justifyContent:"center",marginTop:2,position:"relative"}}>
            <button onClick={()=>setVersionTip(v=>!v)} style={{background:"none",border:"none",color:"var(--text3)",fontSize:18,cursor:"pointer",padding:"2px 8px",lineHeight:1}} title="App version">ℹ️</button>
            {versionTip&&<div style={{position:"absolute",bottom:"calc(100% + 4px)",left:"50%",transform:"translateX(-50%)",background:"var(--surface2)",border:"1px solid var(--border)",borderRadius:8,padding:"5px 12px",fontSize:11,color:"var(--text2)",whiteSpace:"nowrap",zIndex:300,boxShadow:"0 2px 8px #0004"}}>v{APP_VERSION} · {APP_UPDATE_DATE}</div>}
          </div>
        </div>
      </div>

      {role==="workshop"&&(
        <WorkshopTour active={tourActive} onClose={closeTour} tab={tab} setTab={setTab} navGroups={navGroups}
          drawerOpen={drawerOpen} setDrawerOpen={setDrawerOpen}/>
      )}

      {/* WS MORE SHEET — workshop mobile app style bottom sheet */}
      {role==="workshop"&&(()=>{
        // Grouped sections for mobile more-sheet
        const moreSections=[
          {
            label:t.grpWorkshop||"Jobs",
            items:[
              {id:"wsspareshop",icon:"🏪",label:t.wsSpareShop||"Spare Shop"},
              ...(wsEstimator?[{id:"wscustomers",icon:"👥",label:t.wsCustomers||"Customers"}]:[]),
              ...(wsRole!=="mechanic"?[
                {id:"wstimer", icon:"⏱️", label:t.wsWorkTimer||"Work Timer"},
                {id:"wsreminders", icon:"🔔", label:t.wsReminders||"Service Reminders"},
                {id:"wspayments", icon:"💳", label:t.wsPayments||"Payments"},
              ]:[]),
            ]
          },
          ...(wsRole!=="mechanic"?[{
            label:t.wsProcurement,
            items:[
              {id:"wssuppliers",icon:"🏪", label:t.wsSuppliers||"Suppliers"},
              {id:"wssuporders",icon:"📋", label:t.wsPurchaseOrders||"Purchase Orders"},
              {id:"wssupinv",   icon:"🧾", label:t.wsSupInvoices},
            ]
          },{
            label:t.wsStockGroup,
            items:[
              {id:"wsstock",    icon:"📦", label:t.wsStock||"Stock"},
              {id:"wstransfer", icon:"🔄", label:t.wsTransfer||"Transfer"},
              {id:"wsservices", icon:"🔧", label:t.wsServices||"Services"},
            ]
          },{
            label:t.wsAdmin,
            items:[
              ...(wsEstimator?[{id:"wsdocs",icon:"📎",label:t.wsDocs||"Documents"}]:[]),
              ...(wsEstimator?[]:[
              {id:"wsmechpay",  icon:"💼", label:"Mechanic Pay"},
              {id:"wscarforsale",icon:"🏷️", label:"For Sale Cars"},
              {id:"wscarsold",  icon:"🏁", label:"Sold Cars"},
              {id:"wscarcancelled",icon:"❌", label:"Cancelled Sales"},
              ]),
              ...(role!=="manager"&&wsSubRole==="main"?[
              {id:"wsstatement",icon:"📄", label:t.wsStatement||"Statement"},
              {id:"wsreport",   icon:"📊", label:t.wsReport||"Report"},
              ]:[]),
              ...(wsRole==="main"?[{id:"wsprofile",icon:"⚙️",label:t.wsSettings||"Settings"}]:[]),
            ]
          }]:[]),
        ];
        const moreItems=moreSections.flatMap(s=>s.items);
        return (
          <>
            <div className={`drawer-backdrop${wsMoreOpen?" open":""}`} style={{zIndex:205}} onClick={()=>setWsMoreOpen(false)}/>
            <div className={`ws-more-sheet${wsMoreOpen?" open":""}`} style={{zIndex:206}}>
              <div className="ws-more-handle"><span/></div>
              {/* User info row */}
              <div style={{display:"flex",alignItems:"center",gap:10,padding:"6px 16px 12px",borderBottom:"1px solid var(--border)"}}>
                <RoleAvatar role={wsSubRole} size={44}/>
                <div style={{flex:1}}>
                  <div style={{fontSize:13,fontWeight:700,color:"var(--text)"}}>{user.name||user.username}</div>
                  <RoleBadge role={wsSubRole}/>
                  {user.spare_shop_name&&<div style={{fontSize:11,color:"rgba(37,99,235,.8)",marginTop:3,display:"flex",alignItems:"center",gap:4}}>🏪 {user.spare_shop_name} <span style={{fontSize:10}}>🔒</span></div>}
                </div>
                <div style={{display:"flex",gap:4,flexWrap:"wrap"}}>
                  {langs.map(l=>(
                    <button key={l.lang} className={`lang ${lang===l.lang?"on":""}`} onClick={()=>setLang(l.lang)} title={l.name}>
                      <Flag flag={l.flag} fallback={l.lang.toUpperCase()}/>
                    </button>
                  ))}
                </div>
              </div>
              {/* Grouped nav sections */}
              {moreSections.map(sec=>(
                <div key={sec.label}>
                  <div style={{fontSize:10,fontWeight:700,textTransform:"uppercase",letterSpacing:".08em",color:"var(--text3)",padding:"10px 14px 4px"}}>{sec.label}</div>
                  <div className="ws-more-grid" style={{paddingTop:0}}>
                    {sec.items.map(n=>(
                      <button key={n.id} className={`ws-more-item${tab===n.id?" on":""}`} onClick={()=>{setTab(n.id);setWsMoreOpen(false);}}>
                        <span style={{fontSize:24,lineHeight:1}}>{n.icon}</span>
                        <span>{n.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <div className="ws-more-sep"/>
              {/* Action buttons */}
              <div className="ws-more-actions">
                <button className="btn btn-ghost btn-sm" style={{flex:1,fontSize:12}} onClick={()=>{openM("changePassword");setWsMoreOpen(false);}}>🔑 {t.changePassword||"Password"}</button>
                <button className="btn btn-ghost btn-sm" style={{flex:1,fontSize:12}} onClick={clearAppCache} title="App looking out of date? Force a fresh reload">🧹 Cache</button>
                <button className="btn btn-ghost btn-sm" style={{flex:1,fontSize:12,color:"var(--red)"}} onClick={onLogout}>🚪 {t.logout||"Logout"}</button>
              </div>
            </div>
          </>
        );
      })()}

      {/* MOBILE NAV — role-based flat nav */}
      <nav className="mobile-nav">
        {role==="workshop" ? (
          <>
            {/* Workshop: app-style bottom tabs — no hamburger */}
            {wsRole==="mechanic" ? (
              <>
              {(wsController||wsMechHome)&&(
                <button className={`mob-nav-btn ${tab==="wsdash"?"on":""}`} onClick={()=>setTab("wsdash")} style={{position:"relative"}}>
                  <span className="mi">🏠</span>
                  <span style={{fontSize:9,marginTop:2}}>{tk("edTitle")}</span>
                </button>
              )}
              <button className={`mob-nav-btn ${tab==="workshop"?"on":""}`} onClick={()=>setTab("workshop")} style={{position:"relative"}}>
                <span className="mi">🔧</span>
                <span style={{fontSize:9,marginTop:2}}>Jobs</span>
              </button>
              {wsController&&(
                <button className={`mob-nav-btn ${tab==="wstimer"?"on":""}`} onClick={()=>setTab("wstimer")} style={{position:"relative"}}>
                  <span className="mi">⏱️</span>
                  <span style={{fontSize:9,marginTop:2}}>Work Timer</span>
                </button>
              )}
              </>
            ) : (
              [...(wsEstimator||wsSubRole==="manager"?[{id:"wsdash",icon:"🏠",label:tk("edTitle")}]:[]),{id:"workshop",icon:"🔧",label:"Jobs"},...(wsEstimator?[]:[{id:"wscustomers",icon:"👥",label:"Customers"}]),{id:"wsquotations",icon:"📝",label:"Quotes"},{id:"wsinvoices",icon:"🧾",label:"Invoices"}].map(n=>(
                <button key={n.id} className={`mob-nav-btn ${tab===n.id?"on":""}`} onClick={()=>setTab(n.id)} style={{position:"relative"}}>
                  <span className="mi">{n.icon}</span>
                  <span style={{fontSize:9,marginTop:2}}>{n.label}</span>
                </button>
              ))
            )}
            {/* More button — opens bottom sheet */}
            <button className={`mob-nav-btn ${wsMoreOpen?"on":""}`} onClick={()=>setWsMoreOpen(true)} style={{position:"relative"}}>
              <span className="mi" style={{fontWeight:700,letterSpacing:1}}>···</span>
              <span style={{fontSize:9,marginTop:2}}>More</span>
            </button>
          </>
        ) : (
          <>
            {/* Non-workshop: hamburger + flat tabs */}
            <button className="mob-nav-btn" onClick={()=>setDrawerOpen(true)} style={{position:"relative"}}>
              {pendingCQ+pendingInq+pendingCnt>0&&<span className="mob-badge">{pendingCQ+pendingInq+pendingCnt}</span>}
              <span className="mi">☰</span>
              <span style={{fontSize:9,marginTop:2}}>Menu</span>
            </button>
            {mobileNav.map(n=>(
              <button key={n.id}
                className={`mob-nav-btn ${tab===n.id?"on":""}`}
                onClick={()=>setTab(n.id)}
                style={{position:"relative"}}>
                {(n.badge||0)>0&&<span className="mob-badge">{n.badge}</span>}
                <span className="mi">{n.icon}</span>
                <span style={{fontSize:9,marginTop:2,lineHeight:1.2,textAlign:"center"}}>
                  {n.label.length>8?n.label.slice(0,7)+"…":n.label}
                </span>
              </button>
            ))}
            {(role==="admin"||role==="customer")&&(
              <button className="mob-nav-btn" onClick={()=>openM("checkout")} style={{position:"relative"}}>
                {cartCount>0&&<span className="mob-badge">{cartCount}</span>}
                <span className="mi">🛒</span>
                <span style={{fontSize:9,marginTop:2}}>Cart</span>
              </button>
            )}
          </>
        )}
      </nav>

      {/* MAIN CONTENT */}
      <main className="main-content" style={{marginLeft:240,padding:26,minHeight:"100vh"}}>
        {role==="workshop"&&<RoleBar role={wsSubRole} name={user.name||user.wsUsername||user.username}/>}

        {/* ── Platform brand strip — shown above every module so it's always clear which platform this is ──
             On tablet widths, the Workshop module instead shows its own compact version merged into one
             row with the ad banner (see .ws-compact-header in Workshop.jsx) — this one hides there via
             the velg-mainstrip--ws-tab CSS modifier so the two aren't both taking up vertical space. ── */}
        <div className={`velg-mainstrip${WS_TAB_IDS.includes(tab)?" velg-mainstrip--ws-tab":""}`}>
          <svg className="velg-mainstrip-icon" viewBox="0 0 120 120" fill="none">
            <path d="M44,15 L60,34 L76,15 L107,33 L107,87 L60,114 L13,87 L13,33 Z" fill="var(--surface2)" stroke="var(--text3)" strokeWidth="7"/>
            <path d="M22,74 H36 L42,62 L49,86 L55,74 H58 L64,64 L74,52 H88 L96,62 L101,65 V74" fill="none" stroke="#e85d04" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round"/>
            <circle cx="70" cy="77" r="7" fill="var(--surface2)" stroke="#e85d04" strokeWidth="6"/>
            <circle cx="93" cy="77" r="7" fill="var(--surface2)" stroke="#e85d04" strokeWidth="6"/>
          </svg>
          <div className="velg-mainstrip-text">
            <div className="velg-mainstrip-word"><span className="velg-vel">VEL</span>GENIUS</div>
            <div className="velg-mainstrip-tag">{t?.appTagline||"One platform for every vehicle need"}</div>
          </div>
          {/* Left-aligned (see .velg-mainstrip--ws-tab) with the module title right
              next to the logo instead of centered — customer feedback was that the
              centered brand strip + separate left-aligned "Workshop" page title below
              it read as two disconnected rows rather than one page header. */}
          {WS_TAB_IDS.includes(tab)&&(()=>{
            const d=role==="workshop"?(subStatus?.daysLeft??sub?.daysLeft??null):null;
            const exp=role==="workshop"?(subStatus?.expiresAt??sub?.expiresAt??null):null;
            const st=role==="workshop"?(subStatus?.status??sub?.status??null):null;
            const unpaidCnt=workshopInvoices.filter(i=>i.status!=="paid").length;
            const inProgCnt=openJobs(workshopJobs,workshopInvoices).length;
            // Was a hardcoded "Workshop" on every single sub-tab (Jobs, Customers,
            // Bookings, Invoices...) — reuse the same labels already shown for these
            // in the sidebar so the header actually reflects which page you're on.
            const WS_PAGE_TITLES={
              wsdash:tk("edTitle"), workshop:t.wsJobs||"Jobs", wstimer:t.wsWorkTimer||"Work Timer", wscustomers:t.wsCustomers||"Customers", wsbookings:t.wsBookings||"Bookings", wsreminders:t.wsReminders||"Service Reminders",
              wsquotations:t.wsQuotations||"Quotations", wsinvoices:t.wsInvoices||"Invoices", wspayments:t.wsPayments||"Payments",
              wsstock:t.wsStock||"WS Stock", wsservices:t.wsServices||"Services", wssuppliers:t.wsSuppliers||"Suppliers",
              wssuporders:t.wsPurchaseOrders||"Purchase Orders", wssupinv:t.wsSupInvoices||"Supplier Inv", wstransfer:t.wsTransfer||"Transfer",
              wsstatement:t.wsStatement||"Statement", wsreport:t.wsReport||"Report", wsspareshop:t.wsSpareShop||"Spare Shop",
              wsdocs:t.wsDocs||"Documents", wsmechpay:"Mechanic Pay", wscarforsale:"For Sale Cars", wscarsold:"Sold Cars", wscarcancelled:"Cancelled Sales", wslicencerenewal:t.wsLicenceRenewal||"Licence Renewals", wsmatch:"Scrapyard Match",
            };
            return(<>
              <div className="velg-mainstrip-divider"/>
              <div className="velg-mainstrip-pagetitle">🔧 {WS_PAGE_TITLES[tab]||"Workshop"}</div>
              {/* Book In Car — desktop-only home for it, moved up from the jobs
                  toolbar into this row's otherwise-empty space right next to the
                  page title; mobile keeps its own copy in the toolbar since the
                  pagetitle/wsinfo row hides there. */}
              {tab==="workshop"&&(
                <>
                  <button className="btn btn-primary hide-mobile" style={{fontSize:13,padding:"7px 14px",marginLeft:14,flexShrink:0}}
                    onClick={()=>setHeaderBookInTrigger(c=>c+1)}>📷 {t.bookInCar||"Book In Car"}</button>
                  {workshopProfile?.linked_branch_id&&(
                    <button className="btn btn-ghost hide-mobile" style={{fontSize:13,padding:"7px 14px",marginLeft:8,flexShrink:0,border:"1px solid rgba(96,165,250,.4)",color:"var(--blue)"}}
                      onClick={()=>setTab("wsspareshop")}>🔍 {t.searchSpare||"Search Spare"}</button>
                  )}
                  <span className="hide-mobile" style={{display:"contents"}}>
                    <WsShareButtons t={t} wsId={wsId} wsRole={wsRole} wsProfile={workshopProfile} onTokenSaved={tok=>setWorkshopProfile(p=>({...p,booking_token:tok}))} style={{marginLeft:8}}/>
                  </span>
                  <HelpIcon topic="book-in-car" style={{marginLeft:8}}/>
                  <button type="button" className="help-icon ws-fb-head" title="Send feedback" aria-label="Send feedback" onClick={()=>window.dispatchEvent(new Event("ws-open-feedback"))} style={{marginLeft:6,cursor:"pointer",fontSize:12,padding:0}}>💬</button>
                </>
              )}
              {/* Subscription + job-count summary — was its own separate row inside
                  Workshop.jsx directly below this header, reading as a second,
                  disconnected header. Filling this row's empty right side instead. */}
              <div className="velg-mainstrip-wsinfo">
                {exp&&d!==null&&<div>{st==="trial"?"Free Trial":"Subscription"} until {exp} · {d}d left</div>}
                <div>{workshopJobs.length} jobs · {inProgCnt} in progress · {unpaidCnt} unpaid invoices</div>
              </div>
            </>);
          })()}
        </div>

        {/* ── DASHBOARD ── */}
        {tab==="dashboard"&&role==="admin"&&(
          <div className="fu">
            <PH title={t.dashboard} subtitle={t.systemOverview}/>
            <div className="grid-4" style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:14,marginBottom:20}}>
              <SC label={t.parts} value={parts.length} icon="🔩" color="var(--blue)" onClick={()=>setTab("inventory")}/>
              <SC label={t.pendingOrders} value={pendingCnt} icon="⏳" color="var(--yellow)" onClick={()=>setTab("orders")}/>
              <SC label={t.revenue} value={`${fmtAmt(totalRev)}`} icon="💰" color="var(--green)"/>
              <SC label={t.lowStock} value={lowStock.length} icon="⚠️" color="var(--red)" onClick={()=>setTab("inventory")}/>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:16,marginBottom:16}}>
              <div className="card" style={{padding:20,gridColumn:"span 2"}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14}}><h3 style={{fontSize:13,fontWeight:700,color:"var(--text2)",textTransform:"uppercase",letterSpacing:".05em"}}>{t.recentOrders}</h3><button className="btn btn-ghost btn-xs" onClick={()=>setTab("orders")}>{t.viewAll} →</button></div>
                {orders.slice(0,5).map(o=>(
                  <div key={o.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"10px 0",borderBottom:"1px solid var(--border)"}}>
                    <div><div style={{fontSize:14,fontWeight:600}}>{o.customer_name}</div><div style={{fontSize:12,color:"var(--text3)",marginTop:1}}>{o.date}</div></div>
                    <div style={{textAlign:"right"}}><StatusBadge status={o.status}/><div style={{fontSize:13,fontWeight:700,color:"var(--accent)",fontFamily:"Rajdhani,sans-serif",marginTop:2}}>{fmtAmt(o.total)}</div></div>
                  </div>
                ))}
              </div>
              <div className="card" style={{padding:20}}>
                <div style={{display:"flex",justifyContent:"space-between",marginBottom:14}}><h3 style={{fontSize:13,fontWeight:700,color:"var(--red)",textTransform:"uppercase",letterSpacing:".05em"}}>{`⚠ ${t.lowStockAlert}`}</h3><button className="btn btn-ghost btn-xs" onClick={()=>setTab("inventory")}>{t.manage}</button></div>
                {lowStock.length===0?<p style={{color:"var(--green)",fontSize:13}}>✅ All stock OK</p>:lowStock.slice(0,7).map(p=>(
                  <div key={p.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"9px 0",borderBottom:"1px solid var(--border)"}}>
                    <div style={{fontSize:13,fontWeight:500}}>{p.name}</div>
                    <span className="badge" style={{background:"rgba(248,113,113,.12)",color:"var(--red)"}}>{p.stock}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="card" style={{padding:20}}>
              <h3 style={{fontSize:13,fontWeight:700,color:"var(--text2)",textTransform:"uppercase",letterSpacing:".05em",marginBottom:14}}>{t.orderStatus}</h3>
              <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:10}}>
                {["Processing","Ready to Ship","Completed","Cancelled"].map(s=>(
                  <div key={s} onClick={()=>{setTab("orders");setFilterOS(s);}} style={{background:"var(--surface2)",borderRadius:11,padding:14,textAlign:"center",border:`1px solid ${OC[s]||"#64748b"}33`,cursor:"pointer"}}>
                    <div style={{fontSize:24,fontWeight:700,color:OC[s],fontFamily:"Rajdhani,sans-serif"}}>{orders.filter(o=>o.status===s).length}</div>
                    <div style={{fontSize:12,color:"var(--text3)",marginTop:3}}>{tSt(s)}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ── INVENTORY ── */}
        {tab==="inventory"&&(
          <div className="fu">
            {/* Low stock alert banner */}
            {lowStock.length>0&&(
              <div onClick={()=>setFilterLow(f=>!f)} style={{
                background:filterLow?"rgba(248,113,113,.18)":"rgba(248,113,113,.08)",
                border:`1px solid ${filterLow?"rgba(248,113,113,.6)":"rgba(248,113,113,.25)"}`,
                borderRadius:10, padding:"10px 16px", marginBottom:14,
                display:"flex", alignItems:"center", gap:10, cursor:"pointer",
                transition:"all .15s"
              }}>
                <span style={{fontSize:18}}>⚠️</span>
                <div style={{flex:1,fontSize:13}}>
                  <span style={{fontWeight:700,color:"var(--red)"}}>
                    {lowStock.filter(p=>p.stock===0).length} out of stock
                  </span>
                  <span style={{color:"var(--text3)",marginLeft:8}}>
                    · {lowStock.filter(p=>p.stock>0).length} running low
                  </span>
                </div>
                <span style={{
                  fontSize:12, fontWeight:700, whiteSpace:"nowrap",
                  color:filterLow?"var(--red)":"var(--text3)",
                  background:filterLow?"rgba(248,113,113,.15)":"var(--surface2)",
                  padding:"3px 10px", borderRadius:99,
                  border:`1px solid ${filterLow?"rgba(248,113,113,.4)":"var(--border)"}`
                }}>
                  {filterLow?"✓ Showing low stock":"Show low stock only"}
                </span>
              </div>
            )}
            {(role==="admin"||role==="manager")&&pendingPartsReview>0&&(
              <div onClick={()=>setFilterPendingReview(f=>!f)} style={{
                background:filterPendingReview?"rgba(251,191,36,.18)":"rgba(251,191,36,.07)",
                border:`1px solid ${filterPendingReview?"rgba(251,191,36,.7)":"rgba(251,191,36,.3)"}`,
                borderRadius:10,padding:"10px 16px",marginBottom:14,
                display:"flex",alignItems:"center",gap:10,cursor:"pointer",transition:"all .15s"
              }}>
                <span style={{fontSize:18}}>🕵️</span>
                <div style={{flex:1,fontSize:13}}>
                  <span style={{fontWeight:700,color:"#fbbf24"}}>{pendingPartsReview} part{pendingPartsReview!==1?"s":""} pending review</span>
                  <span style={{color:"var(--text3)",marginLeft:8}}>Created by branch — need admin approval</span>
                </div>
                <span style={{fontSize:12,fontWeight:700,whiteSpace:"nowrap",
                  color:filterPendingReview?"#fbbf24":"var(--text3)",
                  background:filterPendingReview?"rgba(251,191,36,.15)":"var(--surface2)",
                  padding:"3px 10px",borderRadius:99,border:`1px solid ${filterPendingReview?"rgba(251,191,36,.5)":"var(--border)"}`}}>
                  {filterPendingReview?"✓ Showing pending":"Review"}
                </span>
              </div>
            )}
            {(role==="admin"||role==="manager"||role==="branch_admin")&&needsReviewCount>0&&(
              <div onClick={()=>setFilterNeedsReview(f=>!f)} style={{
                background:filterNeedsReview?"rgba(167,139,250,.18)":"rgba(167,139,250,.07)",
                border:`1px solid ${filterNeedsReview?"rgba(167,139,250,.7)":"rgba(167,139,250,.3)"}`,
                borderRadius:10,padding:"10px 16px",marginBottom:14,
                display:"flex",alignItems:"center",gap:10,cursor:"pointer",transition:"all .15s"
              }}>
                <span style={{fontSize:18}}>🔍</span>
                <div style={{flex:1,fontSize:13}}>
                  <span style={{fontWeight:700,color:"var(--purple)"}}>{needsReviewCount} part{needsReviewCount!==1?"s":""} flagged for review</span>
                  <span style={{color:"var(--text3)",marginLeft:8}}>Marked "Needs Review" in Edit Part — double-check before trusting the data</span>
                </div>
                <span style={{fontSize:12,fontWeight:700,whiteSpace:"nowrap",
                  color:filterNeedsReview?"var(--purple)":"var(--text3)",
                  background:filterNeedsReview?"rgba(167,139,250,.15)":"var(--surface2)",
                  padding:"3px 10px",borderRadius:99,border:`1px solid ${filterNeedsReview?"rgba(167,139,250,.5)":"var(--border)"}`}}>
                  {filterNeedsReview?"✓ Showing flagged":"Review"}
                </span>
                {(role==="admin"||role==="manager")&&(
                  <button disabled={clearingReview}
                    onClick={async(e)=>{
                      e.stopPropagation();
                      if(!window.confirm(`Clear "Needs Review" on all ${needsReviewCount} part${needsReviewCount!==1?"s":""}? This cannot be undone in bulk.`))return;
                      setClearingReview(true);
                      const res=await api.patch("parts","needs_review",true,{needs_review:false}).catch(e=>({message:e.message}));
                      setClearingReview(false);
                      if(res?.code||res?.message){showToast(`DB error: ${res.message||res.code}`,"err");console.error("clear needs_review failed",res);return;}
                      setParts(prev=>prev.map(p=>p.needs_review?{...p,needs_review:false}:p));
                      setFilterNeedsReview(false);
                      showToast(`Cleared "Needs Review" on ${needsReviewCount} part${needsReviewCount!==1?"s":""}`);
                    }}
                    style={{fontSize:12,fontWeight:700,whiteSpace:"nowrap",cursor:clearingReview?"wait":"pointer",
                      color:"var(--purple)",background:"var(--surface)",
                      padding:"3px 10px",borderRadius:99,border:"1px solid rgba(167,139,250,.5)"}}>
                    {clearingReview?"Clearing…":"✓ Clear All"}
                  </button>
                )}
              </div>
            )}
            <PH title={t.inventory} subtitle={`${parts.length} parts · ${lowStock.length} low`}
              action={<div style={{display:"flex",gap:8,alignItems:"center"}}>
                <button className="btn btn-ghost btn-sm" disabled={invRefreshing} onClick={async()=>{setInvRefreshing(true);try{api.cacheClearAll();await refreshTables("parts","branch_stock","part_fitments","part_suppliers","vehicles","orders","customers","suppliers","inquiries","supplier_invoices","customer_invoices","supplier_returns","customer_returns","payments","rfq_sessions","rfq_items","rfq_quotes","stock_moves","stock_takes","inventory_logs","customer_queries","workshop_jobs","workshop_job_items","workshop_invoices","workshop_quotes","workshop_customers","workshop_vehicles","workshop_stock","workshop_services","workshop_suppliers","ws_supplier_requests","ws_supplier_quotes","ws_supplier_invoices","ws_supplier_invoice_items","ws_supplier_payments","ws_supplier_returns","ws_purchase_orders","ws_po_items");}finally{setInvRefreshing(false);}}} title="Reload all data">
                  <span style={invRefreshing?{display:"inline-block",animation:"spin 1s linear infinite"}:{}}>{invRefreshing?"⟳":"↻"}</span> {invRefreshing?"Refreshing…":"Refresh"}
                </button>
                {(role==="admin"||role==="branch_admin")&&<button className="btn btn-primary" onClick={()=>openM("editPart")}>+ {t.addPart}</button>}
                {(()=>{
                  const isAdm=role==="admin"||role==="branch_admin";
                  const showSupCode=(isBranchUser&&currentBranch?.show_supplier_sku)||isAdm;
                  const showCross=role==="admin"&&branches.length>1;
                  if(!isAdm&&!showSupCode&&!showCross)return null;
                  const run=(fn)=>()=>{setInvToolsOpen(false);fn();};
                  const items=[
                    showCross&&{ic:"🏢",label:t.branchCrossBtn,on:showCrossBranch,fn:()=>setShowCrossBranch(v=>!v)},
                    showSupCode&&{ic:showSupplierCodes?"🔓":"🔒",label:"Supplier Code",on:showSupplierCodes,fn:()=>setShowSupplierCodes(v=>!v)},
                    isAdm&&{sep:true},
                    isAdm&&{ic:"⬆",label:"Import catalogue",fn:()=>openM("importCatalogue")},
                    isAdm&&{ic:"🖼",label:"Bulk images",fn:()=>openM("bulkImages")},
                    isAdm&&{ic:"📷",label:"Scan part",fn:()=>openM("ocrScanPart")},
                    isAdm&&{ic:"📋",label:"Shelf label",fn:()=>openM("printShelfLabel")},
                    isAdm&&{ic:bulkPriceMode?"✕":"☑",label:bulkPriceMode?"Exit bulk price":"Bulk update prices",on:bulkPriceMode,fn:()=>{if(bulkPriceMode)setBulkPriceSelected(new Set());setBulkPriceMode(v=>!v);}},
                  ].filter(Boolean);
                  return (
                    <div style={{position:"relative"}}>
                      <button className="btn btn-ghost btn-sm" onClick={()=>setInvToolsOpen(v=>!v)} aria-haspopup="menu" aria-expanded={invToolsOpen} title="More inventory tools">⋯ Tools ▾</button>
                      {invToolsOpen&&<>
                        <div onClick={()=>setInvToolsOpen(false)} style={{position:"fixed",inset:0,zIndex:90}}/>
                        <div role="menu" style={{position:"absolute",right:0,top:"calc(100% + 6px)",zIndex:91,minWidth:210,background:"var(--surface)",border:"1px solid var(--border)",borderRadius:14,boxShadow:"var(--shadow-lg)",padding:6}}>
                          {items.map((it,i)=>it.sep
                            ?<div key={i} style={{height:1,background:"var(--border)",margin:"6px 4px"}}/>
                            :<button key={i} role="menuitem" onClick={run(it.fn)}
                              style={{display:"flex",alignItems:"center",gap:10,width:"100%",padding:"9px 10px",border:"none",borderRadius:8,cursor:"pointer",fontSize:13,fontWeight:it.on?700:500,fontFamily:"DM Sans,sans-serif",textAlign:"left",background:it.on?"var(--surface2)":"transparent",color:it.on?"var(--accent)":"var(--text)"}}
                              onMouseEnter={e=>e.currentTarget.style.background="var(--surface2)"}
                              onMouseLeave={e=>e.currentTarget.style.background=it.on?"var(--surface2)":"transparent"}>
                              <span style={{width:18,textAlign:"center"}}>{it.ic}</span><span style={{flex:1}}>{it.label}</span>{it.on&&<span style={{fontSize:11}}>ON</span>}
                            </button>)}
                        </div>
                      </>}
                    </div>
                  );
                })()}
              </div>}/>
            {bulkPriceMode&&(()=>{
              const eligible=fp.filter(p=>+p.cost_price>0);
              const bulkMarginOptions=resolveMarginOptions({category:filterCat!=="__all__"?filterCat:undefined});
              return (
                <div className="card" style={{padding:"10px 14px",marginBottom:14,display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
                  <div style={{fontSize:13,fontWeight:700}}>{bulkPriceSelected.size} selected</div>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={()=>setBulkPriceSelected(new Set(eligible.map(p=>p.id)))}>Select All ({eligible.length} with cost set, from current search/filters)</button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={()=>setBulkPriceSelected(new Set())} disabled={!bulkPriceSelected.size}>Clear</button>
                  <div style={{flex:1,minWidth:8}}/>
                  <span style={{fontSize:12,color:"var(--text3)"}}>Apply markup to selected:</span>
                  {bulkMarginOptions.map(m=>(
                    <button key={m} type="button" className="btn btn-primary btn-sm" disabled={!bulkPriceSelected.size||bulkPriceApplying}
                      onClick={async()=>{
                        setBulkPriceApplying(true);
                        await bulkUpdateInventoryPrices([...bulkPriceSelected],m);
                        setBulkPriceApplying(false);
                        setBulkPriceSelected(new Set());
                      }}>
                      {bulkPriceApplying?"Applying…":`${m}%`}
                    </button>
                  ))}
                </div>
              );
            })()}
            {showCrossBranch&&branches.length>1&&(
              <div style={{background:"var(--surface2)",border:"1px solid var(--border)",borderRadius:12,padding:16,marginBottom:16}}>
                <div style={{fontWeight:700,fontSize:14,marginBottom:10}}>🏢 {t.branchCrossTitle}</div>
                <input className="inp" placeholder={t.branchCrossPlaceholder} value={crossBranchSearch} onChange={e=>setCrossBranchSearch(e.target.value)} style={{marginBottom:12}}/>
                {crossBranchSearch.trim()&&(()=>{
                  const q=crossBranchSearch.trim().toLowerCase();
                  const hits=parts.filter(p=>(p.name||"").toLowerCase().includes(q)||(p.sku||"").toLowerCase().includes(q));
                  if(!hits.length) return <div style={{color:"var(--text3)",fontSize:13,textAlign:"center",padding:"12px 0"}}>{t.branchCrossNoResults}</div>;
                  const byBranch={};
                  hits.forEach(p=>{
                    const bid=p.branch_id||"__none__";
                    if(!byBranch[bid]) byBranch[bid]=[];
                    byBranch[bid].push(p);
                  });
                  return Object.entries(byBranch).map(([bid,bParts])=>{
                    const br=branches.find(b=>b.id===bid);
                    return (
                      <div key={bid} style={{marginBottom:12}}>
                        <div style={{fontWeight:600,fontSize:12,color:"var(--text3)",marginBottom:6,paddingBottom:4,borderBottom:"1px solid var(--border)"}}>
                          {br?`${br.is_main?"🏠 ":"🏢 "}${br.name}`:t.branchUnassigned}
                        </div>
                        {bParts.map(p=>(
                          <div key={p.id} style={{display:"flex",alignItems:"center",gap:12,padding:"5px 0",borderBottom:"1px solid var(--surface3)",fontSize:13}}>
                            <span style={{fontWeight:600,minWidth:100,color:"var(--accent)"}}>{p.sku}</span>
                            <span style={{flex:1,color:"var(--text)"}}>{p.name}</span>
                            <span style={{minWidth:60,textAlign:"right",color:p.stock===0?"var(--red)":p.stock<=p.min_stock?"var(--yellow)":"var(--green)",fontWeight:600}}>{p.stock} in stock</span>
                            <span style={{minWidth:80,textAlign:"right",color:"var(--text2)"}}>{C()}{(p.price||0).toFixed(2)}</span>
                          </div>
                        ))}
                      </div>
                    );
                  });
                })()}
              </div>
            )}
            {partsLoading&&<div style={{display:"flex",alignItems:"center",gap:10,background:"rgba(251,191,36,.08)",border:"1px solid rgba(251,191,36,.3)",borderRadius:8,padding:"8px 14px",marginBottom:12,fontSize:12,color:"var(--yellow)"}}>
              <span style={{animation:"spin 1s linear infinite",display:"inline-block",fontSize:14}}>⟳</span>
              <span>Loading full inventory… showing first {parts.length} parts. Search is limited until complete.</span>
            </div>}
            {(quantumStockValue>0||hiaceStockValue>0||othersStockValue>0)&&(
              <div style={{display:"flex",gap:8,marginBottom:10,flexWrap:"wrap"}}>
                {[["quantum","Quantum",quantumStockValue,"var(--accent)"],["hiace","Hiace",hiaceStockValue,"var(--blue)"],["others","Others",othersStockValue,"var(--text)"]].filter(x=>x[2]>0).map(([k,lbl,val,col])=>(
                  <button key={k} onClick={()=>setInvReport(k)} title={`${lbl} stock value — click for report`}
                    style={{display:"flex",alignItems:"baseline",gap:8,background:"var(--surface2)",border:"1px solid var(--border)",borderRadius:8,padding:"5px 12px",cursor:"pointer",fontFamily:"DM Sans,sans-serif"}}>
                    <span style={{fontSize:10,fontWeight:700,textTransform:"uppercase",letterSpacing:".05em",color:"var(--text3)"}}>{lbl}</span>
                    <span style={{fontWeight:700,fontFamily:"Rajdhani,sans-serif",fontSize:16,color:col}}>{fmtAmt(val)}</span>
                  </button>
                ))}
              </div>
            )}
            <VehicleSearchBar
              vehicles={vehicles}
              partFitments={partFitments}
              parts={parts}
              onVehicleChange={(partIds)=>{setInvVehicleFilterIds(partIds||null);setInvPage(0);}}
              onAddPart={(ids)=>{
                const v=vehicles.find(x=>ids.includes(x.id));
                openM("editPart",{_initialF:{sku:(v?.code||"")+(v?.code?"-":"")},_tab:"fitment",_fitSearch:(v?.make||"")+" "+(v?.model||"")});
              }}
              t={t} user={user} currentBranch={currentBranch} compact/>
            <div className="inv-filterbar" style={{display:"flex",gap:8,marginBottom:12,flexWrap:"wrap",alignItems:"center"}}>
              <div className="inv-search" style={{position:"relative",flex:"1 1 220px",maxWidth:420}}>
                <input className="inp" type="text"
                  placeholder={partsLoading?"Loading inventory — search available shortly…":"Search SKU, name, make, OE... (multi-word OK)"}
                  value={searchPart} onChange={e=>{ if(!partsLoading) setSearchPart(e.target.value); }}
                  disabled={partsLoading}
                  style={{paddingRight:searchPart?34:14,opacity:partsLoading?0.5:1,cursor:partsLoading?"not-allowed":"text"}}/>
                {searchPart&&(
                  <button onClick={()=>setSearchPart("")}
                    style={{position:"absolute",right:10,top:"50%",transform:"translateY(-50%)",
                      background:"none",border:"none",cursor:"pointer",color:"var(--text3)",fontSize:16,lineHeight:1,padding:2}}
                    title="Clear search">✕</button>
                )}
                {searchPart&&searchPart!==searchDebounced&&(
                  <div style={{position:"absolute",right:34,top:"50%",transform:"translateY(-50%)",
                    width:8,height:8,borderRadius:"50%",background:"var(--accent)",animation:"spin .6s linear infinite"}}/>
                )}
              </div>
              {/* Google Lens + Paste */}
              <button className="btn btn-ghost btn-sm" title="Google Lens: identify a part from a photo" aria-label="Google Lens"
                style={{display:"flex",alignItems:"center",gap:5,border:"1px solid rgba(66,133,244,.4)",color:"#4285F4",whiteSpace:"nowrap",flexShrink:0}}
                onClick={()=>{
                  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
                  if(isMobile){
                    // Try to open Google Lens app directly
                    // Android: googlelens:// or intent URL
                    // iOS: google://lens or https://lens.google.com (app handles it)
                    const isAndroid = /Android/i.test(navigator.userAgent);
                    const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
                    if(isAndroid){
                      // Try app intent first, fallback to web
                      window.location.href = "intent://lens.google.com/search?ep=11#Intent;scheme=https;package=com.google.android.googlequicksearchbox;end";
                    } else if(isIOS){
                      // iOS — Google app handles lens:// or fallback to web
                      window.location.href = "googlelens://";
                      setTimeout(()=>{ window.open("https://lens.google.com","_blank"); }, 1500);
                    }
                  } else {
                    window.open("https://lens.google.com","_blank");
                  }
                }}>
                <svg width="15" height="15" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#4285F4"/><circle cx="12" cy="12" r="5" fill="white"/><circle cx="12" cy="12" r="2.5" fill="#4285F4"/></svg>
              </button>
              <button className="btn btn-ghost btn-sm" style={{flexShrink:0,whiteSpace:"nowrap"}} title="Paste number from clipboard into search" aria-label="Paste into search"
                onClick={async()=>{
                  try{
                    const txt=await navigator.clipboard.readText();
                    if(txt&&txt.trim()){ setSearchPart(txt.trim()); }
                    else{ alert("Clipboard empty — copy a number from Google Lens first"); }
                  }catch{ alert("Please paste manually into the search box"); }
                }}>
                📋
              </button>
              <select className="inp" value={filterCat} onChange={e=>setFilterCat(e.target.value)} style={{width:160}}>
                <option value="__all__">All Categories</option>
                {getCategories().map(c=><option key={c} value={c}>{c}</option>)}
              </select>
              <select className="inp" value={filterFits} onChange={e=>setFilterFits(e.target.value)} style={{width:150,
                borderColor:filterFits!=="__all__"?"var(--accent)":undefined,
                color:filterFits==="none"?"var(--red)":filterFits==="has"?"var(--blue)":undefined}}>
                <option value="__all__">🚗 All Fits</option>
                <option value="none">❌ No fitment</option>
                <option value="has">✅ Has fitment</option>
              </select>
              {(role==="admin"&&branches.length>1)&&(
                <select className="inp" value={filterBranch} onChange={e=>{setFilterBranch(e.target.value);setBranchMatchedOnly("matched");}} style={{minWidth:200,maxWidth:260,
                  borderColor:filterBranch!=="__all__"?"var(--blue)":undefined,
                  color:filterBranch!=="__all__"?"var(--blue)":undefined}}>
                  <option value="__all__">🏢 All Branches</option>
                  <option value="main">🏠 Main Branch</option>
                  {branches.filter(b=>!b.is_main).map(b=>{
                    const cnt=branchStock.filter(bs=>String(bs.branch_id)===String(b.id)).length;
                    return <option key={b.id} value={b.id}>🏢 {b.name}{cnt>0?` (${cnt})`:" (0)"}</option>;
                  })}
                </select>
              )}
              {(role==="admin"&&filterBranch!=="__all__"&&filterBranch!=="main")&&(
                <button className="btn btn-sm" onClick={()=>setBranchMatchedOnly(v=>v==="matched"?"all":"matched")} style={{whiteSpace:"nowrap",background:branchMatchedOnly==="matched"?"rgba(59,130,246,.15)":"rgba(52,211,153,.12)",color:branchMatchedOnly==="matched"?"var(--blue)":"var(--green)",border:branchMatchedOnly==="matched"?"1.5px solid var(--blue)":"1.5px solid rgba(52,211,153,.4)",fontWeight:700}}>
                  {branchMatchedOnly==="matched"?"✓ Matched only":"📋 All catalog"}
                </button>
              )}
              {(role==="branch_admin"||role==="branch_manager")&&(
                <select className="inp" value={filterBranch} onChange={e=>{setFilterBranch(e.target.value);setBranchMatchedOnly("matched");}} style={{width:170,
                  borderColor:filterBranch!=="__all__"?"var(--blue)":undefined,
                  color:filterBranch!=="__all__"?"var(--blue)":undefined}}>
                  <option value="__all__">📦 All</option>
                  <option value="main">🏠 Main Branch</option>
                  <option value={String(branchId)}>🏢 {currentBranch?.name||"My Branch"}</option>
                </select>
              )}
              {(role==="branch_admin"&&filterBranch===String(branchId))&&(
                <button className="btn btn-sm" onClick={()=>setBranchMatchedOnly(v=>v==="matched"?"own":v==="own"?"all":"matched")}
                  style={{whiteSpace:"nowrap",fontWeight:700,
                    background:branchMatchedOnly==="matched"?"rgba(59,130,246,.15)":branchMatchedOnly==="own"?"rgba(255,122,46,.15)":"rgba(52,211,153,.12)",
                    color:branchMatchedOnly==="matched"?"var(--blue)":branchMatchedOnly==="own"?"var(--accent)":"var(--green)",
                    border:branchMatchedOnly==="matched"?"1.5px solid var(--blue)":branchMatchedOnly==="own"?"1.5px solid var(--accent)":"1.5px solid rgba(52,211,153,.4)"}}>
                  {branchMatchedOnly==="matched"?"✓ My Stock":branchMatchedOnly==="own"?"🏢 Own Parts":"📋 All catalog"}
                </button>
              )}
              {(()=>{
                const opts=[
                  {ic:"🚐",label:"Quantum",on:filterQuantum,fn:()=>setFilterQuantum(v=>!v)},
                  {ic:"🚐",label:"Hiace",on:filterHiace,fn:()=>setFilterHiace(v=>!v)},
                  {ic:"✅",label:"In stock",on:filterInStock,fn:()=>setFilterInStock(v=>!v)},
                  {ic:"📷",label:"No photo",on:filterNoPhoto,fn:()=>setFilterNoPhoto(v=>!v)},
                  {ic:"🔍",label:"Needs review",on:filterNeedsReview,fn:()=>setFilterNeedsReview(v=>!v)},
                  {ic:"↑",label:"Sort by SKU",on:invSort==="sku",fn:()=>{setInvSort(s=>s==="sku"?"default":"sku");setInvPage(0);}},
                ];
                const n=opts.filter(o=>o.on).length;
                return (
                  <div style={{position:"relative"}}>
                    <button className="btn btn-sm" onClick={()=>setInvFiltersOpen(v=>!v)} aria-haspopup="menu" aria-expanded={invFiltersOpen} title="Quick filters and sorting"
                      style={{whiteSpace:"nowrap",background:n?"rgba(255,122,46,.12)":"var(--surface2)",color:n?"var(--accent)":"var(--text2)",border:n?"1.5px solid var(--accent)":"1px solid var(--border)",fontWeight:n?700:500}}>
                      ⚑ Filters{n?` (${n})`:""} ▾
                    </button>
                    {invFiltersOpen&&<>
                      <div onClick={()=>setInvFiltersOpen(false)} style={{position:"fixed",inset:0,zIndex:90}}/>
                      <div role="menu" style={{position:"absolute",left:0,top:"calc(100% + 6px)",zIndex:91,minWidth:200,background:"var(--surface)",border:"1px solid var(--border)",borderRadius:14,boxShadow:"var(--shadow-lg)",padding:6}}>
                        {opts.map(o=>(
                          <button key={o.label} role="menuitemcheckbox" aria-checked={o.on} onClick={o.fn}
                            style={{display:"flex",alignItems:"center",gap:10,width:"100%",padding:"9px 10px",border:"none",borderRadius:8,cursor:"pointer",fontSize:13,fontWeight:o.on?700:500,fontFamily:"DM Sans,sans-serif",textAlign:"left",background:o.on?"var(--surface2)":"transparent",color:o.on?"var(--accent)":"var(--text)"}}>
                            <span style={{width:18,textAlign:"center"}}>{o.ic}</span><span style={{flex:1}}>{o.label}</span>{o.on&&<span>✓</span>}
                          </button>
                        ))}
                      </div>
                    </>}
                  </div>
                );
              })()}
              <select className="inp" value={filterSupplier} onChange={e=>setFilterSupplier(e.target.value)}
                style={{minWidth:130,maxWidth:200,borderColor:filterSupplier!=="__all__"?"var(--purple)":undefined,color:filterSupplier!=="__all__"?"var(--purple)":undefined}}>
                <option value="__all__">🏭 All Suppliers</option>
                {suppliers.sort((a,b)=>a.name.localeCompare(b.name)).map(s=><option key={s.id} value={String(s.id)}>{s.name}</option>)}
              </select>
              {/* Table zoom — scales row image + text size together via CSS `zoom`,
                  so it actually reflows the table (unlike a transform: scale). */}
              <div style={{display:"flex",alignItems:"center",gap:2,background:"var(--surface2)",border:"1px solid var(--border)",borderRadius:8,padding:2}}>
                <button className="btn btn-ghost btn-sm" style={{padding:"5px 9px"}} disabled={invZoom<=0.7}
                  onClick={()=>setInvZoomPersist(Math.max(0.7,+(invZoom-0.1).toFixed(2)))} title="Zoom out (smaller images/text)">
                  −
                </button>
                <span style={{fontSize:11,color:"var(--text3)",minWidth:36,textAlign:"center",fontWeight:600,cursor:invZoom!==1?"pointer":"default"}}
                  onClick={()=>invZoom!==1&&setInvZoomPersist(1)} title={invZoom!==1?"Reset to 100%":undefined}>
                  {Math.round(invZoom*100)}%
                </span>
                <button className="btn btn-ghost btn-sm" style={{padding:"5px 9px"}} disabled={invZoom>=1.6}
                  onClick={()=>setInvZoomPersist(Math.min(1.6,+(invZoom+0.1).toFixed(2)))} title="Zoom in (bigger images/text)">
                  ＋
                </button>
              </div>
              {(searchPart||filterCat!=="__all__"||filterLow||filterFits!=="__all__"||filterBranch!=="__all__"||filterQuantum||filterHiace||filterInStock||filterNoPhoto||filterNeedsReview||filterSupplier!=="__all__")&&(
                <button className="btn btn-ghost btn-sm" onClick={()=>{setSearchPart("");setFilterCat("__all__");setFilterLow(false);setFilterPendingReview(false);setFilterFits("__all__");setFilterBranch("__all__");setFilterQuantum(false);setFilterHiace(false);setFilterInStock(false);setFilterNoPhoto(false);setFilterNeedsReview(false);setFilterSupplier("__all__");setBranchMatchedOnly("matched");}} style={{color:"var(--accent)",whiteSpace:"nowrap",border:"1px solid rgba(255,122,46,.3)"}}>✕ Clear all</button>
              )}
            </div>
            {/* ── Top pagination bar (between search and table) ── */}
            {fp.length>PAGE_SIZE&&(
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10,flexWrap:"wrap",gap:8}}>
                <div style={{fontSize:13,color:"var(--text3)"}}>
                  Showing <strong style={{color:"var(--text)"}}>{invPage*PAGE_SIZE+1}–{Math.min((invPage+1)*PAGE_SIZE,fp.length)}</strong> of <strong style={{color:"var(--text)"}}>{fp.length}</strong> parts
                </div>
                <div style={{display:"flex",gap:6,alignItems:"center"}}>
                  <button className="btn btn-ghost btn-sm" disabled={invPage===0} onClick={()=>setInvPage(p=>p-1)}>← Prev</button>
                  <span style={{fontSize:12,color:"var(--text2)",fontWeight:600,minWidth:70,textAlign:"center"}}>Page {invPage+1} / {Math.ceil(fp.length/PAGE_SIZE)}</span>
                  <button className="btn btn-ghost btn-sm" disabled={(invPage+1)*PAGE_SIZE>=fp.length} onClick={()=>setInvPage(p=>p+1)}>Next →</button>
                </div>
              </div>
            )}
            {filterFits==="none"&&(
              <div style={{fontSize:12,color:"var(--red)",marginBottom:10,background:"rgba(248,113,113,.08)",borderRadius:8,padding:"6px 10px"}}>
                ❌ {fp.length} part{fp.length!==1?"s":""} with no vehicle fitment — open each and add fits in the <strong>Fits</strong> tab
              </div>
            )}
            {searchDebounced&&<div style={{fontSize:12,color:"var(--text3)",marginBottom:10}}>
              🔍 {fp.length} result{fp.length!==1?"s":""} for <span style={{color:"var(--accent)",fontWeight:600}}>"{searchDebounced}"</span>
              {fp.length===0&&<span style={{color:"var(--red)",marginLeft:8}}>— try fewer words</span>}
            </div>}
            {/* ── MOBILE INVENTORY CARDS ── */}
            {/* invZoom is a desktop table-density control (see comment above the
                🔍 buttons) — a leftover zoom<1 from desktop otherwise shrinks
                these cards and leaves the rest of the phone screen blank. */}
            <div className="mob-cards">
              {invSortedFp.slice(invPage*PAGE_SIZE,(invPage+1)*PAGE_SIZE).map(p=>{
                const img=toImgUrl(p.image_url);
                const ps=getPartSupps(p.id);
                return (
                  <div key={p.id} id={`part-row-${p.id}`} className="card" style={{padding:14,position:"relative",
                    background:bulkPriceSelected.has(p.id)?"rgba(255,122,46,.06)":undefined,
                    borderLeft:`3px solid ${(role==="branch_admin"&&!p._bsSet)?"var(--border)":p.stock===0?"var(--red)":p.stock<=p.min_stock?"var(--yellow)":"var(--border)"}`}}>
                    {bulkPriceMode&&(
                      <input type="checkbox" checked={bulkPriceSelected.has(p.id)} disabled={!(+p.cost_price>0)}
                        onChange={()=>setBulkPriceSelected(prev=>{const n=new Set(prev); n.has(p.id)?n.delete(p.id):n.add(p.id); return n;})}
                        style={{position:"absolute",top:10,right:10,width:20,height:20,cursor:+p.cost_price>0?"pointer":"not-allowed"}}/>
                    )}
                    <div style={{display:"flex",gap:10,alignItems:"flex-start"}}>
                      {/* Photo */}
                      {img
                        ? <img src={img} alt={p.name} loading="lazy" onClick={()=>setLightbox({urls:partPhotoUrls(p),name:p.name})}
                            style={{width:56,height:56,objectFit:"contain",borderRadius:8,background:"var(--surface2)",border:"1px solid var(--border)",flexShrink:0,cursor:"zoom-in"}}/>
                        : <div style={{width:56,height:56,borderRadius:8,background:"var(--surface2)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:22,flexShrink:0}}>🔩</div>}
                      {/* Info */}
                      <div style={{flex:1,minWidth:0}}>
                        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:6}}>
                          <div style={{fontWeight:600,fontSize:14,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",flex:1}}>{p.name}</div>
                          <span style={{fontWeight:800,fontSize:18,fontFamily:"Rajdhani,sans-serif",flexShrink:0,
                            color:(role==="branch_admin"&&!p._bsSet)?"var(--text3)":p.stock===0?"var(--red)":p.stock<=p.min_stock?"var(--yellow)":"var(--green)"}}>
                            {(role==="branch_admin"&&!p._bsSet)?"—":p.stock}
                          </span>
                        </div>
                        {p.chinese_desc&&<div style={{fontSize:12,color:"var(--text3)",marginTop:1}}>{p.chinese_desc}</div>}
                        <div style={{display:"flex",gap:6,flexWrap:"wrap",marginTop:5,alignItems:"center"}}>
                          <code style={{fontFamily:"DM Mono,monospace",fontSize:11,color:"var(--text3)"}}>{p.sku}</code>
                          <span style={{fontFamily:"DM Mono,monospace",fontSize:10,color:"var(--text3)",opacity:.55}}>#{p.id}</span>
                          {p.bin_location&&<span style={{fontFamily:"DM Mono,monospace",fontSize:11,color:"var(--blue)",background:"rgba(96,165,250,.1)",padding:"1px 7px",borderRadius:5}}>📦 {p.bin_location}</span>}
                          {p.category&&<span className="badge" style={{background:"var(--surface3)",color:"var(--text2)",fontSize:10}}>{p.category}</span>}
                          {p.review_status==="pending"&&<span className="badge" style={{background:"rgba(251,191,36,.18)",color:"#fbbf24",fontSize:10,border:"1px solid rgba(251,191,36,.4)"}}>⏳ Pending Review</span>}
                          {p.needs_review&&<span className="badge" style={{background:"rgba(167,139,250,.18)",color:"var(--purple)",fontSize:10,border:"1px solid rgba(167,139,250,.4)"}}>🔍 Needs Review</span>}
                          {p.is_quantum&&<span className="badge" style={{background:"rgba(255,122,46,.12)",color:"var(--accent)",fontSize:10}}>🚐 Quantum</span>}
                          {p.is_hiace&&<span className="badge" style={{background:"rgba(59,130,246,.12)",color:"var(--blue)",fontSize:10}}>🚐 Hiace</span>}
                        </div>
                        {showSupplierCodes&&(()=>{const ps=getPartSupps(p.id);return ps.length>0?(
                          <div style={{marginTop:6,display:"flex",flexDirection:"column",gap:4}}>
                            {ps.map(s=>{
                              const url=s.supplier?.search_url&&s.supplier_part_no?s.supplier.search_url.replace(/\{sku\}/gi,encodeURIComponent(s.supplier_part_no)):null;
                              return (
                                <div key={s.id} style={{display:"flex",alignItems:"center",gap:6,background:"rgba(167,139,250,.08)",border:"1px solid rgba(167,139,250,.2)",borderRadius:6,padding:"3px 8px"}}>
                                  <span style={{fontSize:11,color:"var(--text3)",flexShrink:0}}>{s.supplier?.name||"Supplier"}</span>
                                  <span style={{fontFamily:"DM Mono,monospace",fontSize:11,color:"var(--purple)",fontWeight:600}}>{s.supplier_part_no||"—"}</span>
                                  {url&&<a href={url} target="_blank" rel="noopener noreferrer" style={{fontSize:11,color:"var(--blue)",textDecoration:"none",marginLeft:"auto"}}>🔗</a>}
                                </div>
                              );
                            })}
                          </div>
                        ):null;})()}
                        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginTop:8}}>
                          <span style={{fontWeight:700,color:"var(--accent)",fontFamily:"Rajdhani,sans-serif",fontSize:16}}>{fmtAmt(p.price)}</span>
                          <div style={{display:"flex",gap:5,alignItems:"center"}}>
                            {(()=>{const cnt=fitmentCountByPart[String(p.id)]||0;return cnt>0?<span className="badge" style={{background:"rgba(96,165,250,.12)",color:"var(--blue)"}}>{cnt} 🚗</span>:null;})()}
                            {(role==="branch_admin"&&!p._bsSet)
                              ? <span className="badge" style={{background:"var(--surface3)",color:"var(--text3)"}}>Not set</span>
                              : p.stock===0
                                ? <span className="badge" style={{background:"rgba(248,113,113,.12)",color:"var(--red)"}}>Out</span>
                                : p.stock<=p.min_stock
                                  ? <span className="badge" style={{background:"rgba(251,191,36,.12)",color:"var(--yellow)"}}>Low</span>
                                  : <span className="badge" style={{background:"rgba(52,211,153,.12)",color:"var(--green)"}}>In Stock</span>}
                          </div>
                        </div>
                      </div>
                    </div>
                    {/* Action buttons — edit only allowed on parts the user owns */}
                    {(role==="admin"||role==="branch_admin")&&(
                      <div style={{display:"flex",gap:6,marginTop:10,flexWrap:"wrap",borderTop:"1px solid var(--border)",paddingTop:10}}>
                        {canEditPart(p)?(
                          <>
                            <button className="btn btn-ghost btn-xs" onClick={()=>openM("adjust",p)}>± Adj</button>
                            <button className="btn btn-ghost btn-xs" onClick={async()=>{const ok=await acquireLock("part",p.id);if(!ok)return;const fresh=await api.get("parts",`id=eq.${p.id}&select=*`);openM("editPart",Array.isArray(fresh)&&fresh[0]?fresh[0]:p);}}>✏️ Edit</button>
                            <button className="btn btn-ghost btn-xs" onClick={()=>openM("stockMove",p)}>🔀 Move</button>
                            <button className="btn btn-ghost btn-xs" onClick={()=>openM("partSupplier",p)}>🏭 Supp</button>
                            <button className="btn btn-ghost btn-xs" onClick={()=>{setLogSearch(p.sku||"");setTab("logs");}}>📝 Logs</button>
                            <button className="btn btn-ghost btn-xs" onClick={()=>openM("printPartLabel",p)}>🏷️ Label</button>
                            {p.review_status==="pending"&&<button className="btn btn-xs" style={{background:"rgba(52,211,153,.15)",color:"#34d399",border:"1px solid rgba(52,211,153,.4)"}} onClick={()=>approvePart(p.id)}>✅ Approve</button>}
                            <button className="btn btn-danger btn-xs" onClick={()=>deletePart(p.id)}>🗑</button>
                          </>
                        ):(
                          <>
                            <button className="btn btn-ghost btn-xs" onClick={()=>openM("branchStock",{part:p,existing:branchStockMap[String(p.id)]||null})}>
                              {branchStockMap[String(p.id)]?"✏️ Edit Stock":"📦 Set Stock"}
                            </button>
                            <button className="btn btn-ghost btn-xs" onClick={()=>openM("printPartLabel",p)}>🏷️ Label</button>
                            {(!p.image_url&&!p.image_data)&&(settings.whatsapp?(
                              <a href={waLink(settings.whatsapp,`Hi, please add a photo for this part:\n*${p.name}*\nSKU: ${p.sku}${p.make||p.model?`\n${[p.make,p.model].filter(Boolean).join(" ")}`:""}`)} target="_blank" rel="noopener noreferrer" style={{textDecoration:"none"}}>
                                <button className="btn btn-xs" title="Request photo from main branch" style={{background:"rgba(236,72,153,.1)",color:"rgba(236,72,153,1)",border:"1px solid rgba(236,72,153,.3)"}}>📷 Request Photo</button>
                              </a>
                            ):(
                              <button className="btn btn-xs" title="No WhatsApp configured in Settings" style={{background:"rgba(236,72,153,.1)",color:"rgba(236,72,153,1)",border:"1px solid rgba(236,72,153,.3)",opacity:.5,cursor:"default"}}>📷 Request Photo</button>
                            ))}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              {fp.length===0&&<div className="card" style={{textAlign:"center",padding:36,color:"var(--text3)"}}>No parts found</div>}
            </div>

            {/* ── DESKTOP INVENTORY TABLE ── */}
            <div className="card desk-table" style={{overflow:"hidden"}}>
              <div style={{zoom:invZoom}}>
              <TopHScroll targetId="inv-tbl-wrap" dep={fp.length+"|"+invPage+"|"+invZoom}/>
              <div className="tbl-wrap" id="inv-tbl-wrap">
                <table className="tbl">
                  <thead><tr>
                    {bulkPriceMode&&<th style={{width:32}}/>}
                    {["",t.sku,`${t.name} / ${t.chineseDesc}`].map(h=><th key={h}>{h}</th>)}
                    <th style={{textAlign:"center",whiteSpace:"nowrap"}}>🚗</th>
                    {[t.bin||t.binLocation||"Bin",t.make,t.model,t.yearRange,t.oeNumber,t.category,t.price,t.cost||t.costPrice||"Cost",t.stock||"St"].map(h=><th key={h}>{h}</th>)}
                    <th style={{textAlign:"center",whiteSpace:"nowrap"}} title="Toyota Quantum">🚐Q</th>
                    <th style={{textAlign:"center",whiteSpace:"nowrap"}} title="Toyota Hiace">🚐H</th>
                    {(role==="admin"||role==="branch_admin")&&<th style={{position:"sticky",right:0,background:"var(--surface2)",zIndex:2,boxShadow:"-2px 0 8px rgba(0,0,0,.3)"}}>{t.actions||"Actions"}</th>}
                  </tr></thead>
                  <tbody>
                    {invSortedFp.slice(invPage*PAGE_SIZE,(invPage+1)*PAGE_SIZE).map(p=>{
                      const img=toImgUrl(p.image_url);
                      const ps=getPartSupps(p.id);
                      return (
                        <tr key={p.id} id={`part-row-${p.id}`} style={bulkPriceSelected.has(p.id)?{background:"rgba(255,122,46,.06)"}:undefined}>
                          {bulkPriceMode&&(
                            <td style={{width:32,padding:"10px 4px",textAlign:"center"}}>
                              <input type="checkbox" checked={bulkPriceSelected.has(p.id)} disabled={!(+p.cost_price>0)}
                                onChange={()=>setBulkPriceSelected(prev=>{const n=new Set(prev); n.has(p.id)?n.delete(p.id):n.add(p.id); return n;})}
                                style={{width:16,height:16,cursor:+p.cost_price>0?"pointer":"not-allowed"}}/>
                            </td>
                          )}
                          <td style={{width:79,padding:"10px 8px"}}>
                            {(()=>{
                              const photoCount=partPhotoUrls(p).length;
                              return (
                                <div style={{position:"relative",width:63,height:63,flexShrink:0}}>
                                  {img
                                    ? <img className="part-img" src={img} alt={p.name} loading="lazy"
                                        onClick={()=>setLightbox({urls:partPhotoUrls(p),name:p.name})}
                                        onError={e=>{e.target.style.display="none";e.target.nextSibling&&(e.target.nextSibling.style.display="flex");}}/>
                                    : <div className="part-emoji">{p.image||"🔩"}</div>}
                                  {photoCount>1&&(
                                    <span title={`${photoCount} photos`}
                                      style={{position:"absolute",top:-6,right:-6,minWidth:18,height:18,padding:"0 4px",borderRadius:9,background:"var(--red)",color:"#fff",fontSize:10,fontWeight:800,display:"flex",alignItems:"center",justifyContent:"center",border:"1.5px solid var(--surface)",pointerEvents:"none"}}>
                                      {photoCount}
                                    </span>
                                  )}
                                </div>
                              );
                            })()}
                          </td>
                          <td style={{whiteSpace:"nowrap"}}>
                            <code style={{fontFamily:"DM Mono,monospace",fontSize:12,color:"var(--text3)",whiteSpace:"nowrap"}}>{p.sku}</code>
                            <div style={{fontFamily:"DM Mono,monospace",fontSize:10,color:"var(--text3)",opacity:.55,marginTop:1}}>#{p.id}</div>
                          </td>
                          <td>
                            <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:8}}>
                              <div style={{flex:1,minWidth:0}}>
                                <div style={{fontWeight:600}}>
                                  {p.name}
                                  {p.chinese_desc&&<span style={{color:"var(--text2)",fontWeight:400}}> / {p.chinese_desc}</span>}
                                </div>
                                {!showSupplierCodes&&ps.length>0&&<div style={{fontSize:11,color:"var(--text3)",marginTop:1}}>🏭 {ps.length} supplier{ps.length>1?"s":""}</div>}
                                {showSupplierCodes&&ps.map(s=>{
                                  const url=s.supplier?.search_url&&s.supplier_part_no?s.supplier.search_url.replace(/\{sku\}/gi,encodeURIComponent(s.supplier_part_no)):null;
                                  return (
                                    <div key={s.id} style={{display:"flex",alignItems:"center",gap:5,marginTop:2}}>
                                      <span style={{fontSize:10,color:"var(--text3)"}}>{s.supplier?.name||"?"}</span>
                                      <span style={{fontFamily:"DM Mono,monospace",fontSize:11,color:"var(--purple)",fontWeight:600}}>{s.supplier_part_no||"—"}</span>
                                      {url&&<a href={url} target="_blank" rel="noopener noreferrer" style={{fontSize:11,color:"var(--blue)",textDecoration:"none"}}>🔗</a>}
                                    </div>
                                  );
                                })}
                              </div>
                              {/* Stock qty badge — always visible */}
                              {(()=>{const bsE=filterBranchStockMap?filterBranchStockMap[String(p.id)]:null;const dStock=bsE!=null?bsE.stock:p.stock;const notSet=(role==="branch_admin"&&!p._bsSet);return(
                              <div style={{flexShrink:0,textAlign:"right"}}>
                                <span style={{
                                  fontWeight:800, fontFamily:"Rajdhani,sans-serif", fontSize:17,
                                  color:notSet?"var(--text3)":dStock===0?"var(--red)":dStock<=(bsE?.min_stock??p.min_stock)?"var(--yellow)":"var(--green)"
                                }}>{notSet?"—":dStock}</span>
                                {!notSet&&dStock<=(bsE?.min_stock??p.min_stock)&&dStock>0&&<div style={{fontSize:9,color:"var(--yellow)",fontWeight:700,textTransform:"uppercase",letterSpacing:".05em",lineHeight:1}}>LOW</div>}
                                {!notSet&&dStock===0&&<div style={{fontSize:9,color:"var(--red)",fontWeight:700,textTransform:"uppercase",letterSpacing:".05em",lineHeight:1}}>OUT</div>}
                              </div>
                              );})()}
                            </div>
                          </td>
                          <td style={{textAlign:"center"}}>
                            {(()=>{const cnt=fitmentCountByPart[String(p.id)]||0;return cnt>0?<span className="badge" style={{background:"rgba(96,165,250,.12)",color:"var(--blue)"}}>{cnt} 🚗</span>:<span style={{color:"var(--text3)",fontSize:11}}>—</span>;})()}
                          </td>
                          <td>
                            {p.bin_location
                              ? <span className="badge" style={{background:"rgba(96,165,250,.12)",color:"var(--blue)",fontFamily:"DM Mono,monospace",fontSize:11,maxWidth:56,overflow:"hidden",textOverflow:"ellipsis",display:"inline-block",whiteSpace:"nowrap"}} title={p.bin_location}>{p.bin_location}</span>
                              : <span style={{color:"var(--text3)",fontSize:12}}>—</span>}
                          </td>
                          <td style={{color:"var(--text2)",fontSize:13}}>{p.make||"—"}</td>
                          <td style={{color:"var(--text2)",fontSize:13,maxWidth:180}}>
                            {p.model
                              ? (()=>{const fits=p.model.split(";").map(s=>s.trim()).filter(Boolean);const more=fits.length-1;return(
                                <span style={{display:"inline-block",maxWidth:"100%",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",verticalAlign:"bottom"}}
                                  title={p.model}>{fits[0]}{more>0?` +${more} more`:""}</span>
                              );})()
                              : "—"}
                          </td>
                          <td style={{color:"var(--text2)",fontSize:13}}>{p.year_range||"—"}</td>
                          <td>
                            {p.oe_number
                              ? (()=>{const codes=p.oe_number.split(",").map(s=>s.trim()).filter(Boolean);const more=codes.length-1;return(
                                <a href={`https://www.google.com/search?q=${encodeURIComponent(p.oe_number)}`}
                                  target="_blank" rel="noopener noreferrer"
                                  style={{fontFamily:"DM Mono,monospace",fontSize:12,color:"var(--blue)",textDecoration:"none",
                                    display:"inline-block",maxWidth:130,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",verticalAlign:"bottom"}}
                                  title={`${p.oe_number} — click to search Google`}>
                                  {codes[0]}{more>0?` +${more}`:""} 🔍
                                </a>
                              );})()
                              : <span style={{color:"var(--text3)"}}>—</span>}
                          </td>
                          <td><span className="badge" style={{background:"var(--surface3)",color:"var(--text2)"}}>{p.category}</span></td>
                          <td style={{fontWeight:700,fontFamily:"Rajdhani,sans-serif",fontSize:15,color:"var(--accent)"}}>{fmtAmt(p.price)}</td>
                          <td style={{fontFamily:"Rajdhani,sans-serif",fontSize:13,color:"var(--text3)"}}>{p.cost_price>0?fmtAmt(p.cost_price):"—"}</td>
                          <td style={{textAlign:"center",fontSize:16}} title={(role==="branch_admin"&&!p._bsSet)?"Not configured":p.stock===0?"Out of Stock":p.stock<=p.min_stock?"Low Stock":"In Stock"}>
                            {(role==="branch_admin"&&!p._bsSet)?"⚪":p.stock===0?"🔴":p.stock<=p.min_stock?"🟡":"🟢"}
                          </td>
                          <td style={{textAlign:"center",fontSize:16}} title={p.is_quantum?"Toyota Quantum part":""}>
                            {p.is_quantum?<span title="Toyota Quantum">🚐</span>:<span style={{color:"var(--text3)",fontSize:11}}>—</span>}
                          </td>
                          <td style={{textAlign:"center",fontSize:16}} title={p.is_hiace?"Toyota Hiace part":""}>
                            {p.is_hiace?<span title="Toyota Hiace" style={{filter:"hue-rotate(200deg)"}}>🚐</span>:<span style={{color:"var(--text3)",fontSize:11}}>—</span>}
                          </td>
                          {(role==="admin"||role==="branch_admin")&&(()=>{
                            if(!canEditPart(p)) return (
                              <td style={{position:"sticky",right:0,background:"var(--surface)",zIndex:1,boxShadow:"-2px 0 8px rgba(0,0,0,.2)",padding:"0 8px",whiteSpace:"nowrap"}}>
                                <div style={{display:"flex",gap:5,alignItems:"center"}}>
                                  <button className="btn btn-ghost btn-xs" onClick={()=>openM("branchStock",{part:p,existing:branchStockMap[String(p.id)]||null})}>
                                    {branchStockMap[String(p.id)]?"✏️ Edit Stock":"📦 Set Stock"}
                                  </button>
                                  <button className="btn btn-ghost btn-xs" title="Print label" onClick={()=>openM("printPartLabel",p)}>🏷️</button>
                                  {(!p.image_url&&!p.image_data)&&(settings.whatsapp?(
                                    <a href={waLink(settings.whatsapp,`Hi, please add a photo for this part:\n*${p.name}*\nSKU: ${p.sku}${p.make||p.model?`\n${[p.make,p.model].filter(Boolean).join(" ")}`:""}`)} target="_blank" rel="noopener noreferrer" style={{textDecoration:"none"}}>
                                      <button className="btn btn-xs" title="Request photo from main branch" style={{background:"rgba(236,72,153,.1)",color:"rgba(236,72,153,1)",border:"1px solid rgba(236,72,153,.3)"}}>📷</button>
                                    </a>
                                  ):(
                                    <button className="btn btn-xs" title="No WhatsApp configured in Settings" style={{background:"rgba(236,72,153,.1)",color:"rgba(236,72,153,1)",border:"1px solid rgba(236,72,153,.3)",opacity:.5,cursor:"default"}}>📷</button>
                                  ))}
                                </div>
                              </td>
                            );
                            const lock=isLocked("part",p.id);
                            return (
                              <td style={{position:"sticky",right:0,background:"var(--surface)",zIndex:1,boxShadow:"-2px 0 8px rgba(0,0,0,.2)",padding:"0 8px"}}>
                                {filterBranchStockMap&&(
                                  <button className="btn btn-ghost btn-xs" style={{marginRight:4,whiteSpace:"nowrap",borderColor:filterBranchStockMap[String(p.id)]?"var(--blue)":"var(--border)",color:filterBranchStockMap[String(p.id)]?"var(--blue)":"var(--text3)"}}
                                    onClick={()=>openM("branchStock",{part:p,existing:filterBranchStockMap[String(p.id)]||null,overrideBranchId:filterBranch})}>
                                    {filterBranchStockMap[String(p.id)]?"✏️ Branch Stock":"📦 Set Branch"}
                                  </button>
                                )}
                                {lock?(
                                  <div style={{display:"flex",alignItems:"center",gap:4,padding:"4px 8px",background:"rgba(248,113,113,.1)",borderRadius:8,border:"1px solid rgba(248,113,113,.2)"}}>
                                    <span style={{fontSize:14}}>🔒</span>
                                    <div style={{fontSize:11,color:"var(--red)",lineHeight:1.3}}>
                                      <div style={{fontWeight:600}}>Locked</div>
                                      <div style={{color:"var(--text3)"}}>{lock.locked_by_name||lock.locked_by}</div>
                                    </div>
                                  </div>
                                ):(
                                  <PartActionsMenu
                                    onAdjust={()=>openM("adjust",p)}
                                    onEdit={async()=>{ const ok=await acquireLock("part",p.id); if(!ok)return; const fresh=await api.get("parts",`id=eq.${p.id}&select=*`); openM("editPart",Array.isArray(fresh)&&fresh[0]?fresh[0]:p); }}
                                    onMove={()=>openM("stockMove",p)}
                                    onSupplier={()=>openM("partSupplier",p)}
                                    onRfq={()=>openM("inquiry",p)}
                                    onLogs={()=>{setLogSearch(p.sku||"");setTab("logs");}}
                                    onPrintLabel={()=>openM("printPartLabel",p)}
                                    onDelete={()=>deletePart(p.id)}
                                    onApprove={p.review_status==="pending"?()=>approvePart(p.id):null}
                                    t={t}
                                  />
                                )}
                              </td>
                            );
                          })()}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {fp.length===0&&<div style={{textAlign:"center",padding:36,color:"var(--text3)"}}>No parts found</div>}
              </div>
              </div>
            </div>
            {/* Pagination */}
            {fp.length>PAGE_SIZE&&(
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginTop:14,flexWrap:"wrap",gap:10}}>
                <div style={{fontSize:13,color:"var(--text3)"}}>
                  Showing {invPage*PAGE_SIZE+1}–{Math.min((invPage+1)*PAGE_SIZE,fp.length)} of <strong style={{color:"var(--text)"}}>{fp.length}</strong> parts
                </div>
                <div style={{display:"flex",gap:8,alignItems:"center"}}>
                  <button className="btn btn-ghost btn-sm" disabled={invPage===0} onClick={()=>setInvPage(p=>p-1)}>← Prev</button>
                  <span style={{fontSize:13,color:"var(--text2)",fontWeight:600,minWidth:80,textAlign:"center"}}>
                    Page {invPage+1} / {Math.ceil(fp.length/PAGE_SIZE)}
                  </span>
                  <button className="btn btn-ghost btn-sm" disabled={(invPage+1)*PAGE_SIZE>=fp.length} onClick={()=>setInvPage(p=>p+1)}>Next →</button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── SCRAPYARD AD BANNER ── */}
        {tab.startsWith("sy_")&&<AdBanner ads={liveAds} page="scrapyard" userCtx={{id:String(user.id),name:user.username||user.name||"",role:user.role}}/>}

        {/* ── SCRAPYARD DASHBOARD ── */}
        {tab==="sy_dashboard"&&(role==="scrapyard"||role==="scrapyard_admin")&&(
          <SyDashboardPage
            scrapVehicles={scrapVehicles}
            scrapParts={scrapParts}
            syOrders={syOrders}
            syInvoices={syInvoices}
            syCustomers={syCustomers}
            syReturns={syReturns}
            settings={wsDisplaySettings}
            onNavigate={setTab}
          />
        )}

        {/* ── SCRAPYARD VEHICLES ── */}
        {tab==="sy_vehicles"&&(
          <ScrapyardVehiclesPage
            scrapId={scrapId}
            vehicles={scrapVehicles}
            parts={scrapParts}
            onRefresh={refreshScrapyardData}
          />
        )}

        {/* ── SCRAPYARD PARTS ── */}
        {tab==="sy_parts"&&(
          <ScrapyardPartsPage
            scrapId={scrapId}
            vehicles={scrapVehicles}
            parts={scrapParts}
            onRefresh={refreshScrapyardData}
          />
        )}

        {/* ── SCRAPYARD SETTINGS ── */}
        {tab==="sy_settings"&&(role==="scrapyard"||role==="scrapyard_admin")&&(
          <ScrapyardProfilePage profile={workshopProfile} onSave={saveScrapProfile}/>
        )}

        {/* ── SCRAPYARD ORDERS ── */}
        {tab==="sy_orders"&&(role==="scrapyard"||role==="scrapyard_admin")&&(
          <SyOrdersPage scrapId={scrapId} syOrders={syOrders} syCustomers={syCustomers} scrapParts={scrapParts} scrapVehicles={scrapVehicles} syInvoices={syInvoices} onRefresh={refreshScrapyardData} showToast={showToast} settings={wsDisplaySettings}/>
        )}

        {/* ── SCRAPYARD PICKING ── */}
        {tab==="sy_picking"&&(role==="scrapyard"||role==="scrapyard_admin")&&(
          <SyPickingPage scrapId={scrapId} syOrders={syOrders} scrapParts={scrapParts} onRefresh={refreshScrapyardData} showToast={showToast}/>
        )}

        {/* ── SCRAPYARD INVOICES ── */}
        {tab==="sy_invoices"&&(role==="scrapyard"||role==="scrapyard_admin")&&(
          <SyInvoicesPage scrapId={scrapId} syInvoices={syInvoices} syOrders={syOrders} onRefresh={refreshScrapyardData} showToast={showToast} settings={wsDisplaySettings}/>
        )}

        {/* ── SCRAPYARD CUSTOMERS ── */}
        {tab==="sy_customers"&&(role==="scrapyard"||role==="scrapyard_admin")&&(
          <SyCustomersPage scrapId={scrapId} syCustomers={syCustomers} onRefresh={refreshScrapyardData} showToast={showToast}/>
        )}

        {/* ── SCRAPYARD RETURNS ── */}
        {tab==="sy_returns"&&(role==="scrapyard"||role==="scrapyard_admin")&&(
          <SyReturnsPage scrapId={scrapId} syReturns={syReturns} syInvoices={syInvoices} syOrders={syOrders} onRefresh={refreshScrapyardData} showToast={showToast}/>
        )}

        {/* ── SCRAPYARD GATE CHECK ── */}
        {tab==="sy_gate"&&(role==="scrapyard"||role==="scrapyard_admin")&&(
          <SyGatePage scrapId={scrapId} syInvoices={syInvoices} syOrders={syOrders} onRefresh={refreshScrapyardData} showToast={showToast} settings={wsDisplaySettings}/>
        )}

        {/* ── RENTAL DASHBOARD ── */}
        {tab==="rental_dashboard"&&(role==="rental"||role==="rental_admin")&&(
          <RentalDashboardPage
            vehicles={rentalVehicles}
            bookings={rentalBookings}
            customers={rentalCustomers}
            settings={wsDisplaySettings}
            onNavigate={setTab}
          />
        )}

        {/* ── RENTAL VEHICLES ── */}
        {tab==="rental_vehicles"&&(role==="rental"||role==="rental_admin")&&(
          <RentalVehiclesPage rentalId={rentalId} vehicles={rentalVehicles} onRefresh={refreshRentalData} showToast={showToast} settings={wsDisplaySettings}/>
        )}

        {/* ── RENTAL BOOKINGS ── */}
        {tab==="rental_bookings"&&(role==="rental"||role==="rental_admin")&&(
          <RentalBookingsPage rentalId={rentalId} bookings={rentalBookings} vehicles={rentalVehicles} customers={rentalCustomers} onRefresh={refreshRentalData} showToast={showToast} settings={wsDisplaySettings}/>
        )}

        {/* ── RENTAL CUSTOMERS ── */}
        {tab==="rental_customers"&&(role==="rental"||role==="rental_admin")&&(
          <RentalCustomersPage rentalId={rentalId} customers={rentalCustomers} onRefresh={refreshRentalData} showToast={showToast}/>
        )}

        {/* ── RENTAL SETTINGS ── */}
        {tab==="rental_settings"&&(role==="rental"||role==="rental_admin")&&(
          <RentalProfilePage profile={rentalProfile} onSave={saveRentalProfile}/>
        )}

        {/* ── ALL SCRAPYARDS (admin/manager) ── */}
        {tab==="all_scrapyards"&&(
          <ScrapyardAdminPage
            vehicles={allScrapVehicles}
            parts={allScrapParts}
            profiles={allScrapProfiles}
            users={users}
            onRefresh={async()=>{
              const [v,p,pr]=await Promise.all([
                api.get("scrapyard_vehicles","select=*&order=created_at.desc").catch(()=>[]),
                api.get("scrapyard_parts","select=*&order=created_at.desc").catch(()=>[]),
                api.get("scrapyard_profiles","select=*&order=id.asc").catch(()=>[]),
              ]);
              setAllScrapVehicles(Array.isArray(v)?v:[]);
              setAllScrapParts(Array.isArray(p)?p:[]);
              setAllScrapProfiles(Array.isArray(pr)?pr:[]);
            }}
          />
        )}

        {/* ── ALL SCRAPYARD PARTS (admin/manager) ── */}
        {tab==="all_scrap_parts"&&(
          <ScrapyardPartsAdminPage
            vehicles={allScrapVehicles}
            parts={allScrapParts}
            profiles={allScrapProfiles}
            users={users}
            onRefresh={async()=>{
              const [v,p,pr]=await Promise.all([
                api.get("scrapyard_vehicles","select=*&order=created_at.desc").catch(()=>[]),
                api.get("scrapyard_parts","select=*&order=created_at.desc").catch(()=>[]),
                api.get("scrapyard_profiles","select=*&order=id.asc").catch(()=>[]),
              ]);
              setAllScrapVehicles(Array.isArray(v)?v:[]);
              setAllScrapParts(Array.isArray(p)?p:[]);
              setAllScrapProfiles(Array.isArray(pr)?pr:[]);
            }}
          />
        )}

        {/* ── RFQ ── */}
        {tab==="rfq"&&(
          <RfqPage
            parts={isBranchUser?displayParts:parts} suppliers={suppliers}
            rfqSessions={rfqSessions} rfqItems={rfqItems} rfqQuotes={rfqQuotes}
            onCreate={createRfqSession} onAddSuppliers={addRfqSuppliers} onReplySales={replyRfqToSales} onUpdateStatus={updateRfqStatus}
            onSelectQuote={selectRfqQuote} onUnselectQuote={unselectRfqQuote}
            onUnselectAll={unselectAllRfq} onRefresh={loadAll}
            onCreatePO={createPOFromRfq} onResendStale={checkStaleRfqs} onDeleteSession={deleteRfqSession}
            onEditPart={(p)=>{if(p)openM("editPart",p);}}
            initialSessionId={rfqJumpSessionId} onConsumeInitialSession={()=>setRfqJumpSessionId(null)}
            t={t} user={user} settings={settings}/>
        )}

        {/* ── STOCK TAKE ── */}
        {tab==="stocktake"&&(
          <StockTakePage parts={parts} stockTakes={stockTakes}
            onStart={startStockTake} onComplete={completeStockTake} onReopen={reopenStockTake}
            onSaveCount={saveCountedQty} t={t} user={user}
            categories={getCategories()}
            onAdjustItem={async(item,newQty,reloadItems)=>{
              const part=parts.find(p=>String(p.id)===String(item.part_id));
              if(part){
                await api.patch("parts","id",part.id,{stock:newQty});
                await logInv(part,part.stock,newQty,"ST Adjust",`ST item ${item.id}`);
                await api.patch("stock_take_items","id",item.id,{system_qty:newQty});
                // Only reload items in stock take — don't loadAll to avoid page reset
                if(reloadItems) await reloadItems();
                showToast(`✅ ${item.part_name} → ${newQty}`);
              }
            }}/>
        )}

        {/* ── PART PHOTOS ── */}
        {tab==="partPhotos"&&(
          <PartPhotoCapturePage parts={parts} partFitments={partFitments} vehicles={vehicles} settings={{...settings,...(currentBranch||{})}} onSavePhotos={savePartPhotos} onSaveField={savePartField} onRefresh={()=>refreshTables("parts")} t={t}/>
        )}

        {/* ── STOCK MOVE ── */}
        {tab==="stockmove"&&(
          <div className="fu">
            <PH title={`🔀 ${t.stockMove}`} subtitle={`${stockMoves.length} ${t.smMoves}`}
              action={<button className="btn btn-primary" onClick={()=>openM("stockMove",null)}>+ {t.smNewMove}</button>}/>
            <div className="card" style={{overflow:"hidden"}}>
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead><tr>{[t.date,t.rptPart,t.sku,t.fromBin,t.toBin,t.qty,t.by,t.reason].map(h=><th key={h}>{h}</th>)}</tr></thead>
                  <tbody>
                    {stockMoves.map(m=>(
                      <tr key={m.id}>
                        <td style={{fontSize:12,color:"var(--text3)",whiteSpace:"nowrap"}}>{new Date(m.moved_at).toLocaleString()}</td>
                        <td style={{fontWeight:600}}>{m.part_name}</td>
                        <td style={{fontFamily:"DM Mono,monospace",fontSize:12,color:"var(--text3)"}}>{m.part_sku}</td>
                        <td><span className="badge" style={{background:"rgba(248,113,113,.12)",color:"var(--red)",fontFamily:"DM Mono,monospace"}}>{m.from_bin||"—"}</span></td>
                        <td><span className="badge" style={{background:"rgba(52,211,153,.12)",color:"var(--green)",fontFamily:"DM Mono,monospace"}}>→ {m.to_bin}</span></td>
                        <td style={{textAlign:"center",fontWeight:700}}>{m.qty}</td>
                        <td style={{color:"var(--text2)",fontSize:13}}>{m.moved_by}</td>
                        <td style={{color:"var(--text3)",fontSize:12}}>{m.reason||"—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {stockMoves.length===0&&<div style={{textAlign:"center",padding:36,color:"var(--text3)"}}>{t.smNoMoves}</div>}
              </div>
            </div>
          </div>
        )}

        {/* ── POS ── */}
        {tab==="pos"&&(
          <PosPage
            parts={isBranchUser?displayParts:parts}
            customers={customers}
            vehicles={vehicles}
            partFitments={partFitments}
            branchId={_bId}
            suppliers={suppliers}
            partSuppliers={partSuppliers}
            settings={settings}
            onSave={savePosInvoice}
            onAddCustomer={addPosCustomer}
            onAskBuyer={savePosSupplierRequest}
            onRefresh={()=>refreshTables("parts","customers","vehicles","part_fitments","part_suppliers")}
            onRequestNewPart={()=>openM("partRequest")} t={t}/>
        )}

        {/* ── BUYER DESK (requests from sales) ── */}
        {tab==="buyerdesk"&&(
          <BuyerDeskPage
            sessions={rfqSessions} items={rfqItems} quotes={rfqQuotes}
            parts={isBranchUser?displayParts:parts} suppliers={suppliers} partSuppliers={partSuppliers} inquiries={inquiries} settings={settings}
            lowStockParts={lowStock} wsRequests={wsShopRequests}
            overdueAuto={overdueAutoRfq} role={role} user={user}
            onReply={replyRfqToSales} onCreateRfq={createRfqSession} onEditPart={openPartEditor}
            wsHandlers={{onReply:replyWsShopRequest,onEscalate:escalateWsShopRequest,onMainReply:mainReplyWsShopRequest,onDelete:deleteWsShopRequest,onSendInquiry:sendInquiry,onManualQuote:saveManualQuote,onAcceptQuote:acceptInquiry,onCancelOrder:cancelOrder,onEditPart:openPartEditor}}
            onRefresh={()=>refreshTables("rfq_sessions","rfq_items","rfq_quotes","ws_shop_requests","parts")}
            onOpenRfq={(sid)=>{setRfqJumpSessionId(sid||null);setTab("rfq");}}/>
        )}

        {/* ── MY REQUESTS (POS "Ask Supplier" requests + buyer replies) ── */}
        {tab==="my_requests"&&(
          <MyRequestsPage
            sessions={rfqSessions.filter(s=>_isPosReq(s)&&s.created_by===_myReqName)}
            items={rfqItems}
            onResend={resendPosRequest}
            onRefresh={()=>refreshTables("rfq_sessions","rfq_items")}
            onUseInPos={()=>setTab("pos")}/>
        )}

        {/* ── MY SALES STATEMENT (branch_salesman) ── */}
        {tab==="my_sales"&&["branch_salesman","admin","manager","branch_admin","branch_manager"].includes(role)&&(
          <SalesmanStatementPage
            customerInvoices={customerInvoices}
            customerReturns={customerReturns}
            user={user}
            settings={settings}/>
        )}

        {/* ── SHOP ── */}
        {tab==="shop"&&(
          <div className="fu">
            {/* 📢 Top ad banner */}
            <AdBanner ads={liveAds} page="shop" userCtx={{id:String(user.id),name:user.username||user.phone||"",role:user.role}}/>

            {/* ⚠ Disclaimer banner */}
            <div style={{background:"rgba(251,191,36,.08)",border:"1px solid rgba(251,191,36,.25)",
              borderRadius:10,padding:"10px 14px",marginBottom:12,
              display:"flex",gap:10,alignItems:"flex-start"}}>
              <span style={{fontSize:16,flexShrink:0}}>⚠️</span>
              <div style={{fontSize:12,color:"var(--text2)",lineHeight:1.5}}>
                <strong>Please note:</strong> Part descriptions, images and stock levels shown may not be fully accurate.
                Contact us to confirm availability before ordering.
                Prices are subject to change without notice.
              </div>
            </div>

            <div style={{
              position:"sticky", top:-26, zIndex:40,
              background:"var(--bg)",
              paddingTop:10, paddingBottom:12,
              marginBottom:6,
              marginLeft:-26, marginRight:-26, paddingLeft:26, paddingRight:26,
              borderBottom:"1px solid var(--border)",
            }}>
              {partsLoading&&<div style={{width:"100%",display:"flex",alignItems:"center",gap:8,background:"rgba(251,191,36,.1)",border:"1px solid rgba(251,191,36,.35)",borderRadius:7,padding:"6px 12px",marginBottom:6,fontSize:12,color:"var(--yellow)"}}>
                <span style={{animation:"spin 1s linear infinite",display:"inline-block"}}>⟳</span>
                <span>Loading full catalogue… {parts.length} parts so far. Search available shortly.</span>
              </div>}
              <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                <div style={{position:"relative",flex:"1 1 180px",maxWidth:280}}>
                  <input className="inp" type="text"
                    placeholder={partsLoading?"Loading…":"Search parts..."}
                    value={searchPart}
                    onChange={e=>{ if(!partsLoading) setSearchPart(e.target.value); }}
                    disabled={partsLoading}
                    style={{paddingRight:36,opacity:partsLoading?0.5:1,cursor:partsLoading?"not-allowed":"text"}}/>
                  {searchPart&&!partsLoading&&<button onClick={()=>setSearchPart("")} style={{position:"absolute",right:10,top:"50%",transform:"translateY(-50%)",background:"none",border:"none",cursor:"pointer",color:"var(--text3)",fontSize:16,lineHeight:1,padding:2}}>✕</button>}
                </div>
                <select className="inp" value={filterCat} onChange={e=>setFilterCat(e.target.value)} style={{width:140}}>
                  <option value="__all__">All Categories</option>
                  {getCategories().map(c=><option key={c} value={c}>{c}</option>)}
                </select>
                {(searchPart||filterCat!=="__all__")&&(
                  <button className="btn btn-ghost btn-sm" onClick={()=>{setSearchPart("");setFilterCat("__all__");}} style={{color:"var(--accent)",border:"1px solid rgba(255,122,46,.3)"}}>✕ Clear</button>
                )}
                <button className="btn btn-ghost btn-sm" onClick={()=>{ api.cacheClearAll(); loadAll(); }} title="Refresh stock & prices" style={{flexShrink:0}}>↺ Refresh</button>
                <button className="btn btn-ghost btn-sm" onClick={()=>{setShopSort(s=>s==="sku"?"default":"sku");setShopPage(0);}} style={{flexShrink:0,borderColor:shopSort==="sku"?"var(--accent)":"var(--border)",color:shopSort==="sku"?"var(--accent)":undefined}} title="Sort by SKU">
                  Sort by SKU{shopSort==="sku"?" ↑":""}
                </button>
                {isDemo
                  ? <span style={{marginLeft:"auto",flexShrink:0,fontSize:12,color:"var(--text3)",padding:"6px 12px",border:"1px solid var(--border)",borderRadius:8}}>🔒 Demo — orders disabled</span>
                  : <button className="btn btn-primary" style={{marginLeft:"auto",flexShrink:0}}
                      onClick={()=>openM("checkout")}>
                      🛒 {cartCount>0?`(${cartCount}) `:""}Checkout{cartTotal>0?` · ${fmtAmt(cartDiscountedTotal)}`:""}
                    </button>
                }
              </div>
            </div>
            {shopReturnTo&&(role==="admin"||role==="demo")&&(
              <button className="btn btn-ghost btn-sm" style={{marginBottom:10,color:"var(--blue)",borderColor:"var(--blue)"}}
                onClick={()=>{setVehiclesJumpMake(shopReturnTo.make);setVehiclesJumpModel(shopReturnTo.model||null);setVehiclesJumpSearch(shopReturnTo.search||"");setShopReturnTo(null);setTab("vehicles");}}>
                ← Back to Vehicle Management · {shopReturnTo.make}{shopReturnTo.search?` · "${shopReturnTo.search}"`:""}
              </button>
            )}
            {/* 🚗 Vehicle Search Bar */}
            <VehicleSearchBar
              key={shopVehicleFilter.make+"|"+shopVehicleFilter.model}
              vehicles={vehicles}
              partFitments={partFitments}
              parts={parts}
              initialMake={shopVehicleFilter.make}
              initialModel={shopVehicleFilter.model}
              onFilter={(ids)=>{setVehicleFilterIds(ids);setShopPage(0);if(ids)setSearchPart("");}}
              onSelection={setShopFilterSel}
              onAddPart={(role==="admin"||role==="manager"||role==="demo")?((vehIds)=>{
                const v=vehicles.find(v=>vehIds.includes(v.id));
                setNewPartInitialF({price:0,cost_price:0,sku:(v?.code||"")+(v?.code?"-":""),category:"Body"});
                setPendingVehicleIds(vehIds);
                openM("editPart",null);
              }):undefined}
              t={t} user={user} currentBranch={currentBranch}/>

            {searchDebounced&&<div style={{fontSize:12,color:"var(--text3)",marginBottom:12}}>
              🔍 {fp.length} result{fp.length!==1?"s":""} for <span style={{color:"var(--accent)",fontWeight:600}}>"{searchDebounced}"</span>
            </div>}
            {vehicleFilterIds&&<div style={{fontSize:12,color:"var(--blue)",marginBottom:12,fontWeight:600}}>
              🚗 {fp.filter(p=>vehicleFilterIds.has(String(p.id))).length} parts match your vehicle
            </div>}
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(200px,1fr))",gap:14}}>
              {(()=>{
                const gridAds=ads.filter(a=>a.active&&(a.page==="shop"||a.page==="all")&&a.position==="grid");
                const shopFpFiltered=fp.filter(p=>!vehicleFilterIds||vehicleFilterIds.has(String(p.id)));
                const shopFpSorted=shopSort==="sku"?[...shopFpFiltered].sort((a,b)=>(a.sku||"").localeCompare(b.sku||"")):shopFpFiltered;
                const visibleParts=shopFpSorted.slice(shopPage*PAGE_SIZE,(shopPage+1)*PAGE_SIZE);
                const items=[];
                visibleParts.forEach((p,i)=>{
                  items.push({type:"part",data:p});
                  if(gridAds.length&&(i+1)%8===0) items.push({type:"ad",data:gridAds[Math.floor((i+1)/8-1)%gridAds.length]});
                });
                return items;
              })().map((item,i)=>{
                if(item.type==="ad") return <AdGridCard key={"ad-"+i} ad={item.data}/>;
                const p=item.data;
                const inCart=cart.find(i=>i.id===p.id);
                const img=toImgUrl(p.image_url);
                return (
                  <div key={p.id} className="card card-hover" style={{padding:16,borderColor:inCart?"var(--accent)":"var(--border)",boxShadow:inCart?"var(--glow)":"none",display:"flex",flexDirection:"column"}}>
                    {/* Image — admin: click to edit; others: click to zoom */}
                    {img
                      ? <div style={{position:"relative",marginBottom:12,flexShrink:0}}>
                          <img src={img} alt={p.name}
                            style={{width:"100%",height:120,objectFit:"contain",background:"#fff",borderRadius:9,cursor:role==="admin"?"pointer":"zoom-in",display:"block"}}
                            onClick={()=>role==="admin"?openM("editPart",p):setLightbox({urls:partPhotoUrls(p),name:p.name})}
                            onError={e=>e.target.parentNode.style.display="none"}/>
                          {role==="admin"&&<div style={{position:"absolute",top:6,right:6,background:"rgba(0,0,0,.55)",color:"#fff",fontSize:11,borderRadius:5,padding:"2px 7px",pointerEvents:"none"}}>✏️ Edit</div>}
                        </div>
                      : <div style={{width:"100%",height:90,background:"var(--surface2)",borderRadius:9,display:"flex",alignItems:"center",justifyContent:"center",fontSize:38,marginBottom:12,flexShrink:0,cursor:role==="admin"?"pointer":"default"}}
                          onClick={()=>role==="admin"&&openM("editPart",p)}>{p.image||"🔩"}</div>}
                    {/* Content — flex:1 pushes button to bottom */}
                    <div style={{flex:1}}>
                      {role==="admin"&&vehicleFilterIds&&selLinkedPartIds?.has(String(p.id))&&(()=>{
                        const armed=unlinkArm===p.id;
                        const label=shopFilterSel.vehicles.length===1?(shopFilterSel.vehicles[0].code||shopFilterSel.vehicles[0].model):`${shopFilterSel.vehicles.length} vehicles`;
                        return(
                          <button className="btn btn-xs" style={{marginBottom:6,fontWeight:700,background:armed?"var(--red)":"rgba(239,68,68,.1)",color:armed?"#fff":"var(--red)",border:"1px solid var(--red)"}}
                            title="Remove this part's link to the selected vehicle only — the part itself stays in inventory"
                            onClick={()=>{ if(armed){ unlinkPartFromSelection(p); } else { setUnlinkArm(p.id); setTimeout(()=>setUnlinkArm(a=>a===p.id?null:a),3000); } }}>
                            {armed?"✓ Click again to unlink":`✂ Doesn't fit ${label}`}
                          </button>
                        );
                      })()}
                      <div style={{fontSize:11,color:"var(--text3)",marginBottom:2}}>{p.sku} · {p.brand}</div>
                      <div style={{fontSize:14,fontWeight:700,marginBottom:2,lineHeight:1.3}}>{p.name}</div>
                      {p.chinese_desc&&<div style={{fontSize:12,color:"var(--text2)",marginBottom:2}}>{p.chinese_desc}</div>}
                      {(p.make||p.model)&&<div style={{fontSize:11,color:"var(--text3)",marginBottom:2}}>🚗 {[p.make,p.model,p.year_range].filter(Boolean).join(" · ")}</div>}
                      <PartTags p={p} style={{marginBottom:4}}/>
                      {p.oe_number&&(()=>{const codes=p.oe_number.split(",").map(s=>s.trim()).filter(Boolean);const more=codes.length-1;return(
                        <div style={{fontSize:11,color:"var(--text3)",marginBottom:4,fontFamily:"DM Mono,monospace",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}
                          title={p.oe_number}>OE: {codes[0]}{more>0?` +${more}`:""}</div>
                      );})()}
                    </div>
                    {/* Price + button always at bottom */}
                    <div style={{marginTop:8}}>
                      {(+p.price<=0||p.stock<=0)?(
                        scopedSupplier&&p.stock<=0 ? (
                          <a href={waLink(scopedSupplier.phone,`Hi, checking price & availability for:\n*${p.name}*\nSKU: ${p.sku}`)} target="_blank" rel="noopener noreferrer"
                            style={{display:"inline-flex",alignItems:"center",gap:5,marginBottom:4,textDecoration:"none",background:"rgba(37,211,102,.12)",color:"#25D366",fontSize:12,fontWeight:700,padding:"4px 9px",borderRadius:99}}>
                            📱 Query via WhatsApp
                          </a>
                        ) : (
                          <div style={{marginBottom:4,cursor:"pointer"}} onClick={()=>openM("customerQuery",p)}>
                            <span className="badge" style={{background:"rgba(251,191,36,.12)",color:"var(--yellow)",fontSize:12,fontWeight:700}}>🔍 Ask for Price &amp; Availability</span>
                          </div>
                        )
                      ):customerDiscountPct>0?(
                        <div style={{marginBottom:4}}>
                          <div style={{display:"flex",alignItems:"baseline",gap:7}}>
                            <span style={{fontSize:20,fontWeight:700,color:"var(--accent)",fontFamily:"Rajdhani,sans-serif"}}>{fmtAmt(discountPrice(p.price))}</span>
                            <span style={{fontSize:11,fontWeight:700,color:"#fff",background:"var(--green)",padding:"1px 6px",borderRadius:99}}>-{customerDiscountPct}%</span>
                          </div>
                          <div style={{fontSize:11,color:"var(--text3)",textDecoration:"line-through"}}>{fmtAmt(p.price)}</div>
                        </div>
                      ):(
                        <div style={{fontSize:20,fontWeight:700,color:"var(--accent)",fontFamily:"Rajdhani,sans-serif",marginBottom:4}}>{fmtAmt(p.price)}</div>
                      )}
                      <div style={{fontSize:12,color:p.stock>0?"var(--green)":"var(--red)",marginBottom:10}}>{p.stock>0?`${p.stock} in stock`:t.outOfStock}</div>
                      {isDemo
                        ? <button className="btn btn-ghost" style={{width:"100%",fontSize:12,color:"var(--text3)"}} disabled>🔒 Demo</button>
                        : inCart
                          ? <div style={{display:"flex",alignItems:"center",gap:7}}><button className="btn btn-ghost btn-xs" style={{padding:"6px 12px"}} onClick={()=>qtyCart(p.id,inCart.qty-1)}>−</button><span style={{flex:1,textAlign:"center",fontWeight:700,fontSize:16}}>{inCart.qty}</span><button className="btn btn-ghost btn-xs" style={{padding:"6px 12px"}} onClick={()=>qtyCart(p.id,inCart.qty+1)}>+</button><button className="btn btn-danger btn-xs" onClick={()=>removeFromCart(p.id)}>✕</button></div>
                          : <button className="btn btn-primary" style={{width:"100%"}} disabled={p.stock===0||+p.price<=0} onClick={()=>addToCart(p)}>{t.addToCart}</button>}
                      {!(scopedSupplier&&p.stock<=0)&&(
                        <button className="btn btn-ghost btn-sm" style={{width:"100%",marginTop:6,fontSize:12,borderColor:"var(--blue)",color:"var(--blue)"}} onClick={()=>openM("customerQuery",p)}>
                          🔍 {t.queryPriceQty}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            {/* Shop pagination — use vehicle-filtered count when a vehicle is selected */}
            {(()=>{
              const shopFp=vehicleFilterIds?fp.filter(p=>vehicleFilterIds.has(String(p.id))):fp;
              if(shopFp.length===0) return null;
              return shopFp.length>PAGE_SIZE?(
                <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginTop:14,flexWrap:"wrap",gap:10}}>
                  <div style={{fontSize:13,color:"var(--text3)"}}>
                    Showing {shopPage*PAGE_SIZE+1}–{Math.min((shopPage+1)*PAGE_SIZE,shopFp.length)} of <strong style={{color:"var(--text)"}}>{shopFp.length}</strong> parts
                  </div>
                  <div style={{display:"flex",gap:8,alignItems:"center"}}>
                    <button className="btn btn-ghost btn-sm" disabled={shopPage===0} onClick={()=>setShopPage(p=>p-1)}>← Prev</button>
                    <span style={{fontSize:13,color:"var(--text2)",fontWeight:600,minWidth:80,textAlign:"center"}}>
                      Page {shopPage+1} / {Math.ceil(shopFp.length/PAGE_SIZE)}
                    </span>
                    <button className="btn btn-ghost btn-sm" disabled={(shopPage+1)*PAGE_SIZE>=shopFp.length} onClick={()=>setShopPage(p=>p+1)}>Next →</button>
                  </div>
                </div>
              ):null;
            })()}
          </div>
        )}

        {/* ── ORDERS ── */}
        {/* ── PICKING ── */}
        {tab==="picking"&&(
          <PickingPage
            orders={orders.filter(o=>o.status==="Processing")}
            parts={parts}
            onComplete={async(orderId)=>{
              await updateOrderStatus(orderId,"Ready to Ship");
              showToast("✅ Order picked — Ready to Ship!");
            }}
            onDelete={role==="admin"?deletePickingOrder:null}
            onRefresh={loadAll}
            t={t} lang={lang}/>
        )}

        {tab==="orders"&&(
          <div className="fu">
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:18,flexWrap:"wrap",gap:10}}>
              <div>
                <h1 style={{fontSize:20,fontWeight:700,lineHeight:1.2}}>{t.orders}</h1>
                <p style={{color:"var(--text3)",fontSize:13,marginTop:3}}>
                  {role==="shipper"
                    ? `${orders.filter(o=>o.status==="Processing"||o.status==="Ready to Ship").length} active · ${orders.length} total`
                    : `${orders.length} orders`}
                </p>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={()=>loadAll()} title="Refresh">
                🔄 Refresh
              </button>
            </div>
            <div style={{display:"flex",gap:10,marginBottom:16,alignItems:"center",flexWrap:"wrap"}}>
              <div className="tabs" style={{flex:"1 1 auto",maxWidth:"100%"}}>
                {OS.map(([val,label])=>{
                  const cnt = val==="__all__"?orders.length
                    :val==="__active__"?orders.filter(o=>o.status==="Processing"||o.status==="Ready to Ship").length
                    :orders.filter(o=>o.status===val).length;
                  return <button key={val} className={`tab ${filterOS===val?"on":""}`}
                    onClick={()=>setFilterOS(val)}>{label} <span style={{opacity:.6,fontSize:11}}>{cnt}</span></button>;
                })}
              </div>
              {/* Date filter for Completed */}
              {filterOS==="Completed"&&(
                <div style={{display:"flex",alignItems:"center",gap:6,flexShrink:0}}>
                  <span style={{fontSize:12,color:"var(--text3)"}}>Last</span>
                  {[1,7,30,0].map(d=>(
                    <button key={d} className={`btn btn-xs ${completedDays===d?"btn-primary":"btn-ghost"}`}
                      onClick={()=>setCompletedDays(d)}
                      style={{padding:"4px 10px",fontSize:12}}>
                      {d===0?"All":d===1?"Today":d+"d"}
                    </button>
                  ))}
                  <span style={{fontSize:12,color:"var(--text3)",marginLeft:2}}>
                    ({fo.length})
                  </span>
                </div>
              )}
            </div>
            <OrdersTable orders={fo} canEdit={role==="admin"||role==="manager"} canInvoice={role==="admin"||role==="manager"} onStatusChange={updateOrderStatus}
              onCreateInvoice={(o)=>openM("customerInvoice",{order:o,isNew:true})}
              onSendQuote={(o)=>{updateOrderStatus(o.id,"Quoted");}}
              onRecordPayment={(o)=>{
                const inv=customerInvoices.find(i=>i.order_id===o.id);
                if(inv) openM("addPayment",{prefill:{type:"receipt",reference_id:inv.id,party_name:inv.customer_name,amount:inv.total,payment_date:today()}});
                else{showToast("Create an invoice for this order first","err");}
              }}/>
          </div>
        )}

        {/* ── MY ORDERS ── */}
        {tab==="myorders"&&role==="customer"&&(
          <div className="fu">
            <PH title={t.myOrders} subtitle={`${myO.length} orders`}/>
            {myO.length===0?<div className="card" style={{padding:44,textAlign:"center",color:"var(--text3)"}}>No orders yet — go shop!</div>:<OrdersTable orders={myO} canEdit={false} onStatusChange={updateOrderStatus} onCreateInvoice={()=>{}}/>}
          </div>
        )}

        {/* ── SUPPLIER PORTAL: MY PARTS ── */}
        {tab==="supplierParts"&&role==="supplier"&&(
          <SupplierPartsPage parts={supplierParts} existingParts={supplierExistingParts} supplierCode={user.supplier_code||user.supplier_name||"SUP"}
            supplierName={user.supplier_name||""} supplierContactPerson={supplierProfile.contact_person} supplierPhone={supplierProfile.phone}
            supplierFullName={supplierProfile.full_name} supplierAddress={supplierProfile.address} supplierTypes={supplierProfile.supplier_types}
            onSave={saveSupplierPart} onDelete={deleteSupplierPart} onRefresh={reloadSupplierParts}
            onUpdateCostPrice={updateSupplierCostPrice} onUpdateCatalogPart={updateCatalogPartDetails} onCatalogPhotosAutosaved={logCatalogPhotosAutosaved} partChanges={supplierPartChanges} onUpdateBusinessInfo={updateSupplierBusinessInfo}
            vehicles={vehicles} partFitments={partFitments} onAddFitment={saveFitment} onAddSelfFitment={saveSupplierSelfFitment} onDeleteFitment={deleteFitment}
            marginOptions={supplierMarginOptions} onUpdateMarginOptions={updateSupplierMarginOptions}
            onBulkUpdateSuggestedPrices={bulkUpdateSupplierSuggestedPrices}/>
        )}

        {/* ── SUPPLIER PORTAL: MY ORDERS ── */}
        {tab==="supplierOrders"&&role==="supplier"&&(
          <SupplierOrdersPage orders={supplierOrders} bookings={supplierBookings} bookingItems={supplierBookingItems}
            existingParts={supplierExistingParts} ownParts={supplierParts} customers={supplierCustomers}
            vehicles={vehicles} partFitments={partFitments}
            supplierName={user.supplier_name||""} supplierContactPerson={supplierProfile.contact_person} supplierPhone={supplierProfile.phone}
            supplierFullName={supplierProfile.full_name} supplierAddress={supplierProfile.address}
            onConfirmItem={confirmSupplierOrderItem} onConvertToInvoice={convertSupplierBookingToInvoice}
            onDeleteBooking={deleteSupplierBooking}
            onCreateManualBooking={createManualSupplierBooking} onRefresh={reloadSupplierParts}/>
        )}

        {/* ── SUPPLIER PORTAL: MY STOCK ── */}
        {tab==="supplierStock"&&role==="supplier"&&(
          <SupplierStockPage existingParts={supplierExistingParts} ownParts={supplierParts} supplierCode={user.supplier_code||user.supplier_name||""}
            onSaveField={saveSupplierStockField} onZeroMainStock={zeroOutSupplierMainStock} onRefresh={reloadSupplierParts}/>
        )}

        {/* ── SUPPLIER PORTAL: PURCHASE INVOICES ── */}
        {tab==="supplierPurchaseInvoices"&&role==="supplier"&&(
          <SupplierPurchaseInvoicesPage existingParts={supplierExistingParts} ownParts={supplierParts} supplierCode={user.supplier_code||user.supplier_name||""}
            purchaseInvoices={supplierPurchaseInvoices} purchaseInvoiceItems={supplierPurchaseInvoiceItems} marginOptions={supplierMarginOptions}
            onSavePurchaseInvoice={saveSupplierPurchaseInvoice} onQuickAddPart={quickAddSupplierPart} onUpdatePart={saveSupplierPart} onUpdateCatalogPart={updateCatalogPartDetails}
            onApplyPurchaseInvoiceStock={applySupplierPurchaseInvoiceStock} onRefresh={reloadSupplierParts}/>
        )}

        {/* ── SUPPLIER PORTAL: MY STOCK TAKE ── */}
        {tab==="supplierStockTake"&&role==="supplier"&&(
          <SupplierStockTakePage stockTakes={supplierStockTakes} items={supplierStockTakeItems}
            onStart={startSupplierStockTake} onOpen={loadSupplierStockTakeItems}
            onSaveCount={saveSupplierCountedQty} onComplete={completeSupplierStockTake} onDelete={deleteSupplierStockTake} onRefresh={reloadSupplierParts}/>
        )}

        {/* ── SUPPLIER PORTAL: SCAN STOCK TAKE ── */}
        {tab==="supplierScanStock"&&role==="supplier"&&(
          <SupplierScanStockPage stockTakes={supplierStockTakes} items={supplierStockTakeItems} supplierCode={user.supplier_code||user.supplier_name||""}
            onStart={startSupplierStockTake} onOpen={loadSupplierStockTakeItems}
            onScanCount={scanCountSupplierStockTakeItem} onManualSet={manualSetSupplierStockTakeItem}
            onComplete={completeSupplierStockTake} onDelete={deleteSupplierStockTake} onRefresh={reloadSupplierParts}/>
        )}

        {/* ── SUPPLIER PORTAL: MY STOCK RECORDS ── */}
        {tab==="supplierStockLogs"&&role==="supplier"&&(
          <SupplierStockLogPage logs={supplierStockLogs} partChanges={supplierPartChanges} existingParts={supplierExistingParts} ownParts={supplierParts} supplierCode={user.supplier_code||user.supplier_name||""} onRefresh={reloadSupplierParts}/>
        )}

        {/* ── SUPPLIER PORTAL: MY QUERIES ── */}
        {tab==="supplierQueries"&&role==="supplier"&&(
          <SupplierQueriesPage queries={supplierQueries} existingParts={supplierExistingParts} selfParts={supplierParts} onReply={replySupplierQuery} onRefresh={reloadSupplierParts}/>
        )}

        {tab==="supplierTeam"&&role==="supplier"&&(
          <SupplierTeamPage team={supplierTeam} currentUser={user} onAdd={addSupplierTeamUser} onResetPassword={resetSupplierTeamPassword} onRemove={removeSupplierTeamUser} onRefresh={reloadSupplierParts}/>
        )}

        {tab==="supplierCustomers"&&role==="supplier"&&(
          <SupplierCustomersPage customers={supplierCustomers} defaultDiscountPct={supplierDiscountPct}
            maxDiscountPct={supplierMaxDiscountPct} shopWideCap={+settings.max_customer_discount_pct||0}
            onUpdateDiscount={updateCustomerDiscount} onUpdateDefaultDiscount={updateSupplierDiscountPct}
            onUpdateMaxDiscount={updateSupplierMaxDiscountPct} onRefresh={reloadSupplierParts}/>
        )}

        {/* ── LICENCE RENEWAL AGENT ── */}
        {tab==="licenceAgentQueue"&&role==="licence_agent"&&(
          <LicenceAgentPage renewals={licenceAgentQueue} workshopInfo={licenceAgentWsNames} onUpdate={updateLicenceAgentRenewal} onSave={saveLicenceAgentRenewal} onDelete={deleteLicenceAgentRenewal} onRefresh={reloadLicenceAgentQueue}
            officeAgents={settings.licence_processing_agents||[]} t={t}/>
        )}
        {tab==="licenceAgentOwnership"&&role==="licence_agent"&&(
          <LicenceAgentPage mode="change_ownership" renewals={licenceAgentQueue} workshopInfo={licenceAgentWsNames} onUpdate={updateLicenceAgentRenewal} onSave={saveLicenceAgentRenewal} onDelete={deleteLicenceAgentRenewal} onRefresh={reloadLicenceAgentQueue}
            officeAgents={settings.licence_processing_agents||[]} t={t}/>
        )}
        {tab==="licenceAgentAgents"&&role==="licence_agent"&&(
          <ManageOfficeAgentsModal agents={settings.licence_processing_agents||[]}
            onSave={agents=>saveSettings({licence_processing_agents:agents})}
            onClose={()=>setTab("licenceAgentQueue")} t={t}/>
        )}

        {/* ── CAR SALES ── */}
        {tab==="carSalesListings"&&(role==="car_sales"||role==="carsales_admin")&&(
          <CarSalesPage listings={carSalesListings} onSave={saveCarSalesListing} onUpdate={updateCarSalesListing} onDelete={deleteCarSalesListing} onRefresh={reloadCarSalesListings} t={t}/>
        )}

        {/* ── PURCHASE INVOICES ── */}
        {tab==="purchaseInvoices"&&(
          <div className="fu">
            <PH title={`🧾 ${t.purchaseInvoices}`} subtitle={`${supplierInvoices.length} invoices`}
              action={<button className="btn btn-primary" onClick={()=>openM("supplierInvoice",{isNew:true})}>+ New Invoice</button>}/>
            <div className="card" style={{overflow:"hidden"}}>
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead><tr>{[t.invoiceNo,"Supplier",t.invoiceDate,t.dueDate,t.total,t.status,"Actions"].map(h=><th key={h}>{h}</th>)}</tr></thead>
                  <tbody>
                    {supplierInvoices.map(inv=>(
                      <tr key={inv.id}>
                        <td><code style={{fontFamily:"DM Mono,monospace",fontSize:12}}>{inv.id}</code></td>
                        <td style={{fontWeight:600}}>{inv.supplier_name}</td>
                        <td style={{color:"var(--text3)"}}>{inv.invoice_date}</td>
                        <td style={{color:"var(--text3)"}}>{inv.due_date||"—"}</td>
                        <td style={{fontWeight:700,color:"var(--accent)",fontFamily:"Rajdhani,sans-serif",fontSize:15}}>{fmtAmt(inv.total)}</td>
                        <td><StatusBadge status={inv.status}/></td>
                        <td>
                          <div style={{display:"flex",gap:5,flexWrap:"wrap"}}>
                            <button className="btn btn-ghost btn-xs" onClick={()=>openM("viewSupplierInvoice",inv)}>👁 View</button>
                            <button className="btn btn-ghost btn-xs" onClick={()=>openM("supplierInvoice",inv)}>✏️ Edit</button>
                            <button className="btn btn-info btn-xs" onClick={()=>openM("pdfInvoice",{...inv,type:"supplier"})}>🖨 PDF</button>
                            {!inv.stocked_in
                              ? <button className="btn btn-warning btn-xs" disabled={stockingInId===inv.id}
                                  onClick={async()=>{setStockingInId(inv.id);await stockInInvoice(inv);setStockingInId(null);}}>
                                  {stockingInId===inv.id?"Stocking…":"📦 Stock In"}
                                </button>
                              : <span className="badge" style={{background:"rgba(52,211,153,.12)",color:"var(--green)",fontSize:11}}>✅ Stocked</span>
                            }
                            {inv.status!=="paid"
                              ? <button className="btn btn-success btn-xs" onClick={()=>openM("addPayment",{prefill:{type:"payment",reference_id:inv.id,party_name:inv.supplier_name,amount:inv.total,payment_date:today()}})}>💳 Record Payment</button>
                              : <span className="badge" style={{background:"rgba(52,211,153,.12)",color:"var(--green)",fontSize:11}}>✅ Paid</span>
                            }
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {supplierInvoices.length===0&&<div style={{textAlign:"center",padding:36,color:"var(--text3)"}}>No purchase invoices</div>}
              </div>
            </div>
          </div>
        )}






        {/* ── SUPPLIER RETURNS ── */}
        {tab==="supplierReturns"&&(
          <div className="fu">
            <PH title={`↩️ ${t.supplierReturns}`} subtitle={`${supplierReturns.length} ${t.srReturns}`}
              action={<button className="btn btn-primary" onClick={()=>openM("supplierReturn",{isNew:true})}>+ {t.srNewReturn}</button>}/>
            <div className="card" style={{overflow:"hidden"}}>
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead><tr>{[t.srReturnNo,t.supplier,t.date,t.srOrigInvoice,t.total,t.status,t.reason].map(h=><th key={h}>{h}</th>)}</tr></thead>
                  <tbody>
                    {supplierReturns.map(r=>(
                      <tr key={r.id}>
                        <td><code style={{fontFamily:"DM Mono,monospace",fontSize:12}}>{r.id}</code></td>
                        <td style={{fontWeight:600}}>{r.supplier_name}</td>
                        <td style={{color:"var(--text3)"}}>{r.return_date}</td>
                        <td style={{color:"var(--text3)",fontSize:12}}>{r.original_invoice_id||"—"}</td>
                        <td style={{fontWeight:700,color:"var(--accent)",fontFamily:"Rajdhani,sans-serif",fontSize:15}}>{fmtAmt(r.total)}</td>
                        <td><StatusBadge status={r.status}/></td>
                        <td style={{color:"var(--text2)",fontSize:13}}>{r.reason||"—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {supplierReturns.length===0&&<div style={{textAlign:"center",padding:36,color:"var(--text3)"}}>{t.srNoSupRet}</div>}
              </div>
            </div>
          </div>
        )}

        {/* ── SALES INVOICES ── */}
        {tab==="salesInvoices"&&(
          <div className="fu">
            <PH title={`🧾 ${t.salesInvoices}`} subtitle={`${customerInvoices.length} invoices`}
              action={<button className="btn btn-primary" onClick={()=>openM("customerInvoice",{isNew:true})}>+ New Invoice</button>}/>
            {/* Confirmed workshop BSR alert — prompts clerk to mark parts ready */}
            {(()=>{
              const wsConfirmed=branchStockRequests.filter(r=>r.status==="confirmed"&&r.workshop_id);
              if(!wsConfirmed.length)return null;
              const Cs=curSym(settings?.currency||"ZAR R");
              return (
                <div style={{marginBottom:16,padding:"14px 18px",background:"rgba(52,211,153,.08)",border:"1.5px solid rgba(52,211,153,.35)",borderRadius:12}}>
                  <div style={{fontWeight:700,fontSize:14,color:"var(--green)",marginBottom:10}}>
                    ✅ {wsConfirmed.length} workshop order{wsConfirmed.length>1?"s":""} confirmed — prepare parts for collection
                  </div>
                  {wsConfirmed.map(r=>{
                    const items=Array.isArray(r.items)?r.items:[];
                    const replyItems=Array.isArray(r.reply_items)?r.reply_items:[];
                    const total=replyItems.reduce((s,i)=>s+(+i.price||0)*(i.qty||1),0);
                    const waMsg=`Hi ${r.workshop_name||"there"}, your parts are ready for collection at ${currentBranch?.name||"the branch"}. Please come collect at your earliest convenience. Thank you!`;
                    return (
                      <div key={r.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"10px 14px",background:"var(--surface)",borderRadius:8,marginBottom:8,gap:12,flexWrap:"wrap",border:"1px solid var(--border)"}}>
                        <div>
                          <div style={{fontWeight:700,fontSize:13}}>{r.workshop_name||"Workshop"}</div>
                          <div style={{fontSize:12,color:"var(--text3)",marginTop:2}}>{items.map(i=>i.name).join(", ")}</div>
                          {total>0&&<div style={{fontSize:12,color:"var(--accent)",fontWeight:600,marginTop:2}}>{Cs}{total.toFixed(2)}</div>}
                        </div>
                        <div style={{display:"flex",gap:8,flexWrap:"wrap",flexShrink:0}}>
                          {r.workshop_phone&&<a href={waLink(r.workshop_phone,waMsg)} target="_blank" rel="noreferrer" className="btn btn-sm" style={{background:"#25D366",color:"#fff",textDecoration:"none"}}>💬 WhatsApp</a>}
                          <button className="btn btn-success btn-sm" onClick={async()=>{
                            await api.patch("branch_stock_requests","id",r.id,{status:"dispatched",dispatched_at:new Date().toISOString()});
                            await refreshTables("branch_stock_requests");
                            showToast("✅ Marked ready for collection");
                          }}>🚚 Mark Ready</button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
            <div className="card" style={{overflow:"hidden"}}>
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead><tr>{[t.invoiceNo,"Customer",t.invoiceDate,t.total,t.status,"Actions"].map(h=><th key={h}>{h}</th>)}</tr></thead>
                  <tbody>
                    {customerInvoices.map(inv=>(
                      <tr key={inv.id}>
                        <td><code style={{fontFamily:"DM Mono,monospace",fontSize:12}}>{inv.id}</code></td>
                        <td><div style={{fontWeight:600}}>{inv.customer_name}</div><div style={{fontSize:12,color:"var(--text3)"}}>{inv.customer_phone}</div></td>
                        <td style={{color:"var(--text3)"}}>{inv.invoice_date}</td>
                        <td style={{fontWeight:700,color:"var(--accent)",fontFamily:"Rajdhani,sans-serif",fontSize:15}}>{fmtAmt(inv.total)}</td>
                        <td><StatusBadge status={inv.status}/></td>
                        <td>
                          <div style={{display:"flex",gap:5}}>
                            <button className="btn btn-ghost btn-xs" onClick={()=>openM("viewCustomerInvoice",inv)}>View</button>
                            <button className="btn btn-info btn-xs" onClick={()=>openM("pdfInvoice",{...inv,type:"customer"})}>🖨 PDF</button>
                            {inv.status!=="paid"
                              ? <button className="btn btn-success btn-xs" onClick={()=>openM("addPayment",{prefill:{type:"receipt",reference_id:inv.id,party_name:inv.customer_name,amount:inv.total,payment_date:today()}})}>💳 Record Payment</button>
                              : <span className="badge" style={{background:"rgba(52,211,153,.12)",color:"var(--green)",fontSize:11}}>✅ Paid</span>
                            }
                            <button className="btn btn-danger btn-xs" onClick={()=>openM("customerReturn",{invoice:inv,isNew:true})}>↩ Return</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {customerInvoices.length===0&&<div style={{textAlign:"center",padding:36,color:"var(--text3)"}}>No sales invoices</div>}
              </div>
            </div>
          </div>
        )}

        {/* ── CUSTOMER RETURNS ── */}
        {tab==="customerReturns"&&(
          <div className="fu">
            <PH title={`↩️ ${t.customerReturns}`} subtitle={`${customerReturns.length} ${t.srReturns}`}
              action={<button className="btn btn-primary" onClick={()=>openM("customerReturn",{isNew:true})}>+ {t.srNewReturn}</button>}/>
            <div className="card" style={{overflow:"hidden"}}>
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead><tr>{[t.srReturnNo,t.customer,t.date,t.invoice,t.total,t.status,t.reason].map(h=><th key={h}>{h}</th>)}</tr></thead>
                  <tbody>
                    {customerReturns.map(r=>(
                      <tr key={r.id}>
                        <td><code style={{fontFamily:"DM Mono,monospace",fontSize:12}}>{r.id}</code></td>
                        <td><div style={{fontWeight:600}}>{r.customer_name}</div><div style={{fontSize:12,color:"var(--text3)"}}>{r.customer_phone}</div></td>
                        <td style={{color:"var(--text3)"}}>{r.return_date}</td>
                        <td style={{fontSize:12,color:"var(--text3)"}}>{r.invoice_id||"—"}</td>
                        <td style={{fontWeight:700,color:"var(--accent)",fontFamily:"Rajdhani,sans-serif",fontSize:15}}>{fmtAmt(r.total)}</td>
                        <td><StatusBadge status={r.status}/></td>
                        <td style={{color:"var(--text2)",fontSize:13}}>{r.reason||"—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {customerReturns.length===0&&<div style={{textAlign:"center",padding:36,color:"var(--text3)"}}>{t.srNoCusRet}</div>}
              </div>
            </div>
          </div>
        )}

        {/* ── SUPPLIERS ── */}
        {tab==="suppliers"&&(role==="admin"||isBranchUser||role==="demo")&&(()=>{
          const TYPES = ["new","used","dealer","factory"];
          const filteredSuppliers = suppliers.filter(s=>{
            if(supplierSearch.trim()){
              const h=[s.name,s.country,s.contact_person,s.email,s.phone,s.account_number].map(v=>(v||"").toLowerCase()).join(" ");
              if(!supplierSearch.trim().toLowerCase().split(/\s+/).every(w=>h.includes(w))) return false;
            }
            if(supplierOriginFilter!=="all" && (s.supplier_origin||"")!==supplierOriginFilter) return false;
            if(supplierTypeFilter.length>0){
              const st=s.supplier_types||[];
              if(!supplierTypeFilter.every(t=>st.includes(t))) return false;
            }
            if(supplierCatalogueFilter&&!s.is_catalogue_supplier) return false;
            return true;
          });
          const toggleTypeF=(t)=>setSupplierTypeFilter(p=>p.includes(t)?p.filter(x=>x!==t):[...p,t]);
          return (
          <div className="fu">
            <PH title={`🏭 ${t.suppliers}`} subtitle={`${filteredSuppliers.length} of ${suppliers.length} suppliers`}
              action={<div style={{display:"flex",gap:8}}>
                <button className="btn btn-ghost" onClick={()=>openM("importSuppliers")}>📥 Import CSV</button>
                <button className="btn btn-primary" onClick={()=>openM("editSupplier")}>+ {t.addSupplier}</button>
              </div>}/>

            {/* ── Search + filters ── */}
            <div style={{display:"flex",flexWrap:"wrap",gap:10,marginBottom:16,alignItems:"center"}}>
              <div style={{position:"relative",flex:"1 1 220px",minWidth:180}}>
                <input className="form-control" placeholder="🔍 Search suppliers…" value={supplierSearch}
                  onChange={e=>setSupplierSearch(e.target.value)}
                  style={{width:"100%",fontSize:14,padding:"8px 32px 8px 12px",boxSizing:"border-box",color:"var(--text)",background:"var(--bg)"}}/>
                {supplierSearch&&<button onClick={()=>setSupplierSearch("")} style={{position:"absolute",right:8,top:"50%",transform:"translateY(-50%)",background:"none",border:"none",cursor:"pointer",fontSize:15,color:"var(--text3)"}}>✕</button>}
              </div>
              <label style={{display:"flex",alignItems:"center",gap:5,cursor:"pointer",fontSize:13,fontWeight:supplierCatalogueFilter?700:400,color:supplierCatalogueFilter?"var(--green)":"var(--text2)"}}>
                <input type="checkbox" checked={supplierCatalogueFilter} onChange={()=>setSupplierCatalogueFilter(v=>!v)} style={{accentColor:"var(--green)"}}/>
                🎁 Catalogue
              </label>
              {/* Origin pills */}
              {[["all","All"],["local","🏠 Local"],["international","✈ International"]].map(([v,label])=>(
                <button key={v} onClick={()=>setSupplierOriginFilter(v)}
                  className={supplierOriginFilter===v?"btn btn-primary btn-sm":"btn btn-ghost btn-sm"}>
                  {label}
                </button>
              ))}
              {/* Type checkboxes */}
              <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                {TYPES.map(type=>(
                  <label key={type} style={{display:"flex",alignItems:"center",gap:5,cursor:"pointer",fontSize:13,fontWeight:supplierTypeFilter.includes(type)?700:400,color:supplierTypeFilter.includes(type)?"var(--accent)":"var(--text2)"}}>
                    <input type="checkbox" checked={supplierTypeFilter.includes(type)} onChange={()=>toggleTypeF(type)} style={{accentColor:"var(--accent)"}}/>
                    {type.charAt(0).toUpperCase()+type.slice(1)}
                  </label>
                ))}
              </div>
            </div>

            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(280px,1fr))",gap:14}}>
              {filteredSuppliers.map(s=>{
                const linked=partSuppliers.filter(ps=>ps.supplier_id===s.id);
                const isGlobal=!s.branch_id;
                const isOwn=s.branch_id===user.branch_id;
                const canEdit=role==="admin"||isOwn;
                return (
                  <div key={s.id} className="card card-hover" style={{padding:20}}>
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:12}}>
                      <div>
                        <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:2}}>
                          <div style={{fontSize:15,fontWeight:700}}>{s.name}</div>
                          {isGlobal
                            ?<span style={{fontSize:10,fontWeight:700,background:"rgba(99,102,241,.12)",color:"#818cf8",borderRadius:4,padding:"1px 6px"}}>GLOBAL</span>
                            :<span style={{fontSize:10,fontWeight:700,background:"rgba(52,211,153,.12)",color:"var(--green)",borderRadius:4,padding:"1px 6px"}}>MY BRANCH</span>
                          }
                          {s.is_catalogue_supplier&&<span title="Has a customer-facing catalogue" style={{fontSize:10,fontWeight:700,background:"rgba(52,211,153,.12)",color:"var(--green)",borderRadius:4,padding:"1px 6px"}}>🎁 CATALOGUE</span>}
                        </div>
                        {s.full_name&&<div style={{fontSize:12,color:"var(--text3)"}}>{s.full_name}</div>}
                        <div style={{fontSize:12,color:"var(--text3)"}}>📍 {s.address?`${s.address} · `:""}{s.country||"—"}</div>
                        <div style={{display:"flex",gap:4,flexWrap:"wrap",marginTop:5}}>
                          {s.supplier_origin&&<span style={{fontSize:10,fontWeight:700,borderRadius:4,padding:"1px 6px",background:s.supplier_origin==="local"?"rgba(52,211,153,.15)":"rgba(251,191,36,.15)",color:s.supplier_origin==="local"?"var(--green)":"#b45309"}}>{s.supplier_origin==="local"?"🏠 Local":"✈ International"}</span>}
                          {(s.supplier_types||[]).map(tp=><span key={tp} style={{fontSize:10,fontWeight:700,borderRadius:4,padding:"1px 6px",background:"rgba(99,102,241,.1)",color:"#818cf8",textTransform:"capitalize"}}>{tp}</span>)}
                        </div>
                      </div>
                      <span className="badge" style={{background:"rgba(96,165,250,.12)",color:"var(--blue)",cursor:psLoading?"wait":"pointer"}} onClick={async()=>{await loadPartSuppliers();openM("supplierParts",s);}}>{psLoading?"…":linked.length} parts</span>
                    </div>
                    {s.account_number&&<div style={{fontSize:12,fontWeight:700,color:"var(--accent)",background:"rgba(96,165,250,.08)",borderRadius:6,padding:"4px 9px",marginBottom:8,fontFamily:"DM Mono,monospace"}}>Acct: {s.account_number}</div>}
                    {s.contact_person&&<div style={{fontSize:13,color:"var(--text2)",marginBottom:2}}>👤 {s.contact_person}</div>}
                    {s.email&&<div style={{fontSize:13,color:"var(--text2)",marginBottom:2}}>✉ {s.email}</div>}
                    {s.phone&&<div style={{fontSize:13,color:"var(--text2)",marginBottom:12}}>📞 {s.phone}</div>}
                    <div style={{display:"flex",gap:7,marginTop:6}}>
                      <button className="btn btn-ghost btn-sm" style={{flex:1}} disabled={!canEdit} title={!canEdit?"Global supplier — cannot edit":undefined} onClick={()=>canEdit&&openM("editSupplier",s)}>{t.edit}</button>
                      <button className="btn btn-ghost btn-sm" onClick={()=>openM("supplierCatalogue",s)} title="View / import supplier catalogue">📋</button>
                      <button className="btn btn-danger btn-sm" disabled={!canEdit||psLoading||linked.length>0} title={!canEdit?"Global supplier — cannot delete":psLoading?"Loading parts…":linked.length>0?"Remove all linked parts first":undefined} onClick={()=>deleteSupplier(s.id)}>{t.delete}</button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          );
        })()}

        {/* ── SUPPLIER PRICING (admin) ── */}
        {tab==="supplierPricing"&&role==="admin"&&(
          <SupplierPricingPage allParts={allSupplierParts} suppliers={suppliers} onSetPrice={setSupplierPartPrice}
            costUpdates={supplierCostUpdates} onDismissCostUpdate={dismissSupplierCostUpdate}
            onRefresh={reloadAllSupplierParts}
            onBulkApproveCostUpdates={bulkApproveSupplierCostUpdates}
            onGoToPart={(link)=>{
              const p=parts.find(pt=>String(pt.id)===String(link.part_id));
              if(!p) return;
              const {newCost,newSellPrice}=resolveCostUpdateNewPrice(link,p);
              setTab("inventory");
              // _dismissCostUpdateLinkId: savePart clears this review flag automatically
              // once the edit that was prompted by it is actually saved. _origPrice keeps
              // the real stored price so savePart's "did the price actually change" check
              // (which drives the supplier-facing price-updated badge) still compares
              // against the true old value instead of this pre-filled suggestion.
              openM("editPart",{...p,cost_price:newCost,price:newSellPrice,_tab:"stock",_dismissCostUpdateLinkId:link.id,_origPrice:p.price,_origCostPrice:p.cost_price});
            }}/>
        )}

        {/* ── INQUIRIES ── */}
        {tab==="inquiries"&&(role==="admin"||role==="branch_admin")&&(()=>{
          const inqReplied=inquiries.filter(i=>i.status==="replied").length;
          const inqOrdered=inquiries.filter(i=>i.status==="ordered").length;
          const filteredInq=inqFilter==="all"?inquiries:inquiries.filter(i=>i.status===inqFilter);
          return (
          <div className="fu">
            <PH title={`📩 ${t.inquiries}`} subtitle={`${inquiries.length} total`}/>
            {/* Pipeline summary */}
            <div style={{display:"flex",gap:10,marginBottom:16,flexWrap:"wrap"}}>
              {[
                {label:"Pending",val:pendingInq,color:"var(--yellow)",icon:"⏳",key:"pending"},
                {label:"Replied",val:inqReplied,color:"var(--blue)",icon:"💬",key:"replied"},
                {label:"Ordered",val:inqOrdered,color:"var(--green)",icon:"✅",key:"ordered"},
                {label:"All",val:inquiries.length,color:"var(--text2)",icon:"📋",key:"all"},
              ].map(s=>(
                <div key={s.key} onClick={()=>setInqFilter(s.key)} style={{cursor:"pointer",background:inqFilter===s.key?"var(--surface3)":"var(--surface2)",borderRadius:10,padding:"10px 18px",border:`1px solid ${inqFilter===s.key?"var(--accent)":"var(--border)"}`,display:"flex",alignItems:"center",gap:8,minWidth:100}}>
                  <span style={{fontSize:18}}>{s.icon}</span>
                  <div><div style={{fontWeight:800,fontSize:18,fontFamily:"Rajdhani,sans-serif",color:s.color}}>{s.val}</div><div style={{fontSize:11,color:"var(--text3)"}}>{s.label}</div></div>
                </div>
              ))}
            </div>
            <div className="card" style={{overflow:"hidden"}}>
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead><tr>{["Part","Supplier","Qty",t.status,"Reply Price","Stock","Supp Part#","Date","Actions"].map(h=><th key={h}>{h}</th>)}</tr></thead>
                  <tbody>
                    {filteredInq.map(inq=>{
                      const replyUrl=`${window.location.origin}${window.location.pathname}?rfq=${inq.rfq_token}`;
                      const waMsg=`${inq.message||`RFQ for ${inq.part_name} (${inq.part_sku||""}) - Qty: ${inq.qty_requested}`}\n\n📎 Submit quote here (no login needed):\n${replyUrl}`;
                      return (
                      <tr key={inq.id} style={{opacity:inq.status==="closed"?0.5:1}}>
                        <td><div style={{fontWeight:600}}>{inq.part_name}</div><div style={{fontSize:11,color:"var(--text3)",fontFamily:"DM Mono,monospace"}}>{inq.part_sku||""}</div></td>
                        <td>
                          <div style={{fontWeight:600,fontSize:13}}>{inq.supplier_name}</div>
                          <div style={{display:"flex",gap:4,marginTop:2,flexWrap:"wrap"}}>
                            {inq.supplier_phone&&<a href={waLink(inq.supplier_phone,waMsg)} target="_blank" rel="noopener noreferrer"><span style={{fontSize:10,color:"#25D366",background:"rgba(37,211,102,.1)",borderRadius:4,padding:"1px 5px"}}>📲 WA</span></a>}
                            {inq.supplier_email&&<a href={`mailto:${inq.supplier_email}?subject=RFQ - ${inq.part_name}&body=${encodeURIComponent(waMsg)}`}><span style={{fontSize:10,color:"var(--blue)",background:"rgba(96,165,250,.1)",borderRadius:4,padding:"1px 5px"}}>✉ Email</span></a>}
                          </div>
                        </td>
                        <td style={{textAlign:"center",fontWeight:700}}>{inq.qty_requested}</td>
                        <td><StatusBadge status={inq.status}/></td>
                        <td style={{fontWeight:700,color:inq.reply_price?"var(--green)":"var(--text3)",fontFamily:"Rajdhani,sans-serif",fontSize:15}}>{inq.reply_price?fmtAmt(inq.reply_price):"—"}</td>
                        <td style={{color:inq.reply_stock?"var(--text)":"var(--text3)"}}>{inq.reply_stock??("—")}</td>
                        <td style={{fontFamily:"DM Mono,monospace",fontSize:12,color:inq.supplier_part_no?"var(--green)":"var(--text3)"}}>{inq.supplier_part_no||"—"}</td>
                        <td style={{color:"var(--text3)",fontSize:12,whiteSpace:"nowrap"}}>{inq.created_at?.slice(0,10)}</td>
                        <td>
                          <div style={{display:"flex",gap:4,flexWrap:"wrap"}}>
                            <button className="btn btn-ghost btn-xs" onClick={()=>openM("inquiryDetail",inq)}>View</button>
                            {inq.status==="pending"&&<><button className="btn btn-ghost btn-xs" style={{color:"var(--blue)"}} onClick={()=>{navigator.clipboard.writeText(replyUrl);showToast("Link copied!");}}>🔗 Copy</button><a href={replyUrl} target="_blank" rel="noopener noreferrer" style={{textDecoration:"none"}}><button className="btn btn-ghost btn-xs" style={{color:"var(--blue)"}}>↗ Open</button></a></>}
                            {inq.status==="replied"&&<button className="btn btn-success btn-xs" onClick={()=>acceptInquiry(inq)}>✅ Accept</button>}
                            {inq.status!=="closed"&&inq.status!=="ordered"&&<button className="btn btn-danger btn-xs" onClick={()=>updateInquiry(inq.id,{status:"closed"})}>✕</button>}
                          </div>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
                {filteredInq.length===0&&<div style={{textAlign:"center",padding:36,color:"var(--text3)"}}>No {inqFilter==="all"?"":""+inqFilter+" "}inquiries</div>}
              </div>
            </div>
          </div>
          );
        })()}

        {/* ── CUSTOMERS ── */}
        {tab==="customers"&&(role==="admin"||role==="branch_admin")&&(
          <div className="fu">
            <PH title={t.customers} subtitle={`${customers.length} customers`}
              action={<button className="btn btn-primary" onClick={()=>openM("editCustomer")}>+ Add</button>}/>
            <div style={{marginBottom:16}}><input className="inp" type="text" placeholder="Search name, phone..." value={searchCust} onChange={e=>setSearchCust(e.target.value)} style={{maxWidth:300}}/></div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(280px,1fr))",gap:14}}>
              {fc.map(c=>(
                <div key={c.id} className="card card-hover" style={{padding:20}}>
                  <div style={{display:"flex",alignItems:"center",gap:11,marginBottom:12}}>
                    <div style={{width:42,height:42,borderRadius:"50%",background:"var(--accent)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:19,fontWeight:700,flexShrink:0,boxShadow:"0 4px 12px rgba(255,122,46,.3)"}}>{c.name?.[0]}</div>
                    <div><div style={{fontSize:14,fontWeight:700}}>{c.name}</div><div style={{fontSize:12,color:"var(--text3)"}}>{c.phone}</div></div>
                  </div>
                  {c.email&&<div style={{fontSize:13,color:"var(--text2)",marginBottom:3}}>✉ {c.email}</div>}
                  {c.address&&<div style={{fontSize:13,color:"var(--text2)",marginBottom:12}}>📍 {c.address}</div>}
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,borderTop:"1px solid var(--border)",paddingTop:12,marginBottom:12}}>
                    <div style={{textAlign:"center"}}><div style={{fontSize:20,fontWeight:700,color:"var(--blue)",fontFamily:"Rajdhani,sans-serif"}}>{c.orders}</div><div style={{fontSize:11,color:"var(--text3)"}}>{t.orders_count}</div></div>
                    <div style={{textAlign:"center"}}><div style={{fontSize:16,fontWeight:700,color:"var(--accent)",fontFamily:"Rajdhani,sans-serif"}}>{fmtAmt(c.total_spent)}</div><div style={{fontSize:11,color:"var(--text3)"}}>{t.totalSpent}</div></div>
                  </div>
                  <div style={{display:"flex",gap:7}}>
                    <button className="btn btn-ghost btn-sm" style={{flex:1}} onClick={()=>openM("custHistory",c)}>📋 History</button>
                    <button className="btn btn-ghost btn-sm" onClick={()=>openM("editCustomer",c)}>{t.edit}</button>
                    <button className="btn btn-danger btn-sm" onClick={()=>deleteCustomer(c.id)}>{t.delete}</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── STOCK LOGS ── */}
        {tab==="logs"&&(role==="admin"||role==="manager"||role==="branch_admin")&&(()=>{
          const logQ=logSearch.trim().toLowerCase();
          // When a branch is selected (admin context) or user is branch_admin, filter logs to that branch
          const branchLogs=branchId?logs.filter(l=>l.branch_id&&String(l.branch_id)===String(branchId)):logs;
          const filteredLogs=logQ
            ? branchLogs.filter(l=>(l.part_sku||"").toLowerCase().includes(logQ)||(l.part_name||"").toLowerCase().includes(logQ))
            : branchLogs;
          return (
          <div className="fu">
            <PH title={`📝 ${t.logs}`} subtitle={`${filteredLogs.length}${logQ?` of ${branchLogs.length}`:""} ${t.records}${branchId?` · ${currentBranch?.name||"Branch"}`:" · All branches"}`}/>
            <div style={{display:"flex",gap:8,marginBottom:14,alignItems:"center"}}>
              <div style={{position:"relative",flex:"1 1 220px",maxWidth:320}}>
                <input className="inp" type="text"
                  placeholder="Search SKU or part name…"
                  value={logSearch} onChange={e=>setLogSearch(e.target.value)}
                  style={{paddingRight:logSearch?34:14}}/>
                {logSearch&&(
                  <button onClick={()=>setLogSearch("")}
                    style={{position:"absolute",right:10,top:"50%",transform:"translateY(-50%)",
                      background:"none",border:"none",cursor:"pointer",color:"var(--text3)",fontSize:16,lineHeight:1,padding:2}}
                    title="Clear">✕</button>
                )}
              </div>
              {logQ&&<span style={{fontSize:12,color:"var(--text3)"}}>
                🔍 <span style={{color:"var(--accent)",fontWeight:600}}>{logQ}</span> · {filteredLogs.length} result{filteredLogs.length!==1?"s":""}
              </span>}
            </div>
            <div className="card" style={{overflow:"hidden"}}>
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead><tr>{[t.time,t.rptPart,t.action,t.before,t.after,t.change,t.by,t.reason].map(h=><th key={h}>{h}</th>)}</tr></thead>
                  <tbody>
                    {filteredLogs.map(l=>{const d=l.qty_after-l.qty_before;return(
                      <tr key={l.id} style={{cursor:"pointer"}}
                        onDoubleClick={()=>{setSearchPart(l.part_sku||l.part_name||"");setTab("inventory");}}>
                        <td style={{fontSize:12,color:"var(--text3)",whiteSpace:"nowrap"}}>{fmtDT(l.created_at)}</td>
                        <td><div style={{fontWeight:600}}>{l.part_name}</div><div style={{fontSize:11,fontFamily:"DM Mono,monospace",color:"var(--text3)"}}>{l.part_sku}</div></td>
                        <td><span className="badge" style={{background:"var(--surface3)",color:"var(--text2)",fontSize:11}}>{l.action}</span></td>
                        <td style={{textAlign:"center",color:"var(--text3)"}}>{l.qty_before}</td>
                        <td style={{textAlign:"center",fontWeight:700}}>{l.qty_after}</td>
                        <td style={{textAlign:"center"}}><span style={{fontWeight:700,color:d>0?"var(--green)":d<0?"var(--red)":"var(--text3)"}}>{d>0?`+${d}`:d}</span></td>
                        <td style={{color:"var(--text2)",fontSize:13}}>{l.changed_by}</td>
                        <td style={{color:"var(--text3)",fontSize:12}}>{l.reason||"—"}</td>
                      </tr>
                    );})}
                  </tbody>
                </table>
                {filteredLogs.length===0&&<div style={{textAlign:"center",padding:36,color:"var(--text3)"}}>{logQ?"No matching records":"No records"}</div>}
              </div>
            </div>
          </div>
          );
        })()}

        {/* ── USERS ── */}
        {tab==="users"&&role==="admin"&&(
          <div className="fu">
            {/* Trial Registrations */}
            <div className="card" style={{marginBottom:18,overflow:"hidden"}}>
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"12px 16px",borderBottom:"1px solid var(--border)"}}>
                <div>
                  <div style={{fontWeight:700,fontSize:15}}>🎁 Trial Registrations</div>
                  <div style={{fontSize:12,color:"var(--text3)",marginTop:2}}>Spare shops &amp; scrapyards that signed up via the supplier reply page</div>
                </div>
                <button className="btn btn-ghost btn-sm" disabled={trialRegsLoading}
                  onClick={async()=>{
                    setTrialRegsLoading(true);
                    const rows=await api.get("registrations","select=*&order=created_at.desc").catch(()=>[]);
                    setTrialRegs(Array.isArray(rows)?rows:[]);
                    setTrialRegsLoading(false);
                  }}>
                  <span style={{display:"inline-block",animation:trialRegsLoading?"spin 0.8s linear infinite":"none"}}>🔄</span> {trialRegs.length>0?`${trialRegs.length} loaded`:"Load"}
                </button>
              </div>
              {trialRegs.length>0&&(
                <div className="tbl-wrap">
                  <table className="tbl">
                    <thead><tr>{["Business","Type","Contact","Phone","City","Registered",""].map(h=><th key={h}>{h}</th>)}</tr></thead>
                    <tbody>
                      {trialRegs.map(r=>(
                        <tr key={r.id} style={{opacity:r.status==="handled"?0.45:1}}>
                          <td><div style={{fontWeight:600}}>{r.business_name||"—"}</div></td>
                          <td><span className="badge" style={{background:"var(--surface3)",color:"var(--text2)",fontSize:11}}>{r.business_type==="scrapyard"?"♻️ Scrapyard":"🏪 Spare Shop"}</span></td>
                          <td style={{fontSize:13}}>{r.contact_name||"—"}</td>
                          <td style={{fontSize:13,fontFamily:"DM Mono,monospace"}}>{r.phone||"—"}</td>
                          <td style={{fontSize:12,color:"var(--text3)"}}>{r.city||"—"}</td>
                          <td style={{fontSize:11,color:"var(--text3)"}}>{fmtD(r.created_at)}</td>
                          <td>
                            <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                              {r.status!=="handled"&&(
                                <button className="btn btn-primary btn-sm"
                                  onClick={()=>openM("editUser",{name:r.business_name||r.contact_name||"",phone:r.phone||"",email:r.email||"",role:r.business_type==="scrapyard"?"scrapyard_admin":"branch_admin",username:(r.business_name||r.contact_name||"").toLowerCase().replace(/[^a-z0-9]/g,"").slice(0,20),password:"",_regId:r.id})}>
                                  👤 Create Account
                                </button>
                              )}
                              {r.status==="handled"
                                ?<span style={{fontSize:11,color:"var(--green)",fontWeight:600}}>✅ Done</span>
                                :<button className="btn btn-ghost btn-sm" style={{fontSize:11}}
                                    onClick={async()=>{
                                      await api.patch("registrations","id",r.id,{status:"handled"});
                                      setTrialRegs(p=>p.map(x=>x.id===r.id?{...x,status:"handled"}:x));
                                    }}>Mark Done</button>
                              }
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {trialRegs.length===0&&!trialRegsLoading&&(
                <div style={{padding:"20px 16px",color:"var(--text3)",fontSize:13,textAlign:"center"}}>Click Load to fetch registrations</div>
              )}
            </div>

            {(()=>{
              const lastLoginByUsername={};
              wsGrowthLoginLogs.forEach(l=>{ if(l.username&&l.created_at) lastLoginByUsername[l.username]=l.created_at; }); // asc order — last write wins = most recent
              const jobCountByWorkshopId={};
              workshopJobs.forEach(j=>{ if(j.workshop_id) jobCountByWorkshopId[j.workshop_id]=(jobCountByWorkshopId[j.workshop_id]||0)+1; });
              const nextMonthDefault=(()=>{const base=new Date();base.setMonth(base.getMonth()+1);return base.toISOString().slice(0,10);})();
              const subCtl=(u,sub2)=>{const isPicking=activePicker?.userId===u.id;return(<>
                          <span className="badge" style={{background:sub2.color+"22",color:sub2.color,marginBottom:5}}>{sub2.label}</span>
                          {sub2.expiresAt&&<div style={{fontSize:11,color:"var(--text3)",marginBottom:4}}>Expires: {sub2.expiresAt}</div>}
                          {isPicking?(
                            <div style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap",marginTop:6}}>
                              <span style={{fontSize:11,color:"var(--text3)"}}>Expiry:</span>
                              <input type="date" className="inp" value={activePicker.date}
                                onChange={e=>setActivePicker(p=>({...p,date:e.target.value}))}
                                style={{padding:"3px 7px",fontSize:12,width:140}}/>
                              <button className="btn btn-primary btn-xs" onClick={async()=>{const p={subscription_status:"active",subscription_expires_at:activePicker.date};setActivePicker(null);setUsers(prev=>prev.map(uu=>uu.id===u.id?{...uu,...p}:uu));const r=await api.patch("users","id",u.id,p);if(r?.code||r?.message){showToast(`DB error: ${r.message||r.code}`,"err");console.error("patch users failed",r);}else showToast("Updated");}}>✅ Confirm</button>
                              <button className="btn btn-ghost btn-xs" onClick={()=>setActivePicker(null)}>✕</button>
                            </div>
                          ):(
                            <div style={{display:"flex",gap:4,marginTop:5,flexWrap:"wrap"}}>
                              <button className="btn btn-ghost btn-xs" style={{color:sub2.status==="active"?sub2.color:"var(--text3)",borderColor:sub2.status==="active"?sub2.color:"var(--border)",padding:"2px 8px",fontSize:11}}
                                onClick={()=>setActivePicker({userId:u.id,date:nextMonthDefault})}>active</button>
                              {["trial","expired","blocked"].map(s=>(
                                <button key={s} className="btn btn-ghost btn-xs" style={{color:u.subscription_status===s?sub2.color:"var(--text3)",borderColor:u.subscription_status===s?sub2.color:"var(--border)",padding:"2px 8px",fontSize:11}} onClick={async()=>{setUsers(prev=>prev.map(uu=>uu.id===u.id?{...uu,subscription_status:s}:uu));const r=await api.patch("users","id",u.id,{subscription_status:s});if(r?.code||r?.message){showToast(`DB error: ${r.message||r.code}`,"err");console.error("patch users failed",r);}else showToast("Updated");}}>{s}</button>
                              ))}
                            </div>
                          )}
                                      </>);};
              return(
            <>
            <PH title={t.users} subtitle={`${filteredUsers.length} of ${users.length} users`}
              action={<div style={{display:"flex",gap:8}}><button className="btn btn-ghost" onClick={()=>openM("editUser",{role:"workshop",username:"",password:"",name:"",phone:"",email:""})}>🔧 Add Workshop</button><button className="btn btn-primary" onClick={()=>openM("editUser")}>+ Add User</button></div>}/>
            <div style={{marginBottom:16}}><input className="inp" type="text" placeholder="Search name, username, phone, email, role..." value={searchUser} onChange={e=>setSearchUser(e.target.value)} style={{maxWidth:320}}/></div>
            <div className="mob-cards">
              {filteredUsers.map(u=>{const sub2=getSubInfo(u);return(
                <div key={u.id} className="card" style={{padding:14}}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:8}}>
                    <div style={{minWidth:0}}>
                      <div style={{fontWeight:700,fontSize:15}}>{u.name||u.username}</div>
                      <div style={{fontSize:11,fontFamily:"DM Mono,monospace",color:"var(--text3)"}}>{u.username}</div>
                    </div>
                    <span className="badge" style={{background:ROLES[u.role]?.bg||"var(--surface3)",color:ROLES[u.role]?.color||"var(--text2)",flexShrink:0}}>{ROLES[u.role]?.icon} {t[u.role]||u.role}</span>
                  </div>
                  <div style={{marginTop:10}}>{subCtl(u,sub2)}</div>
                  <div style={{display:"flex",flexDirection:"column",gap:3,marginTop:8,fontSize:12,color:"var(--text2)"}}>
                    {u.phone&&<span>📞 {u.phone}</span>}
                    {u.email&&<span style={{wordBreak:"break-all"}}>✉️ {u.email}</span>}
                    <span style={{color:"var(--text3)"}}>Last login: {lastLoginByUsername[u.username]?fmtDT(lastLoginByUsername[u.username]):"Never"}{u.role==="workshop"?` · Job cards: ${jobCountByWorkshopId[u.id]||0}`:""}</span>
                  </div>
                  <div style={{display:"flex",gap:8,marginTop:10}}>
                    <button className="btn btn-ghost btn-sm" style={{flex:1}} onClick={()=>openM("editUser",u)}>{t.edit}</button>
                    <button className="btn btn-danger btn-sm" style={{flex:1}} onClick={()=>deleteUser(u.id)} disabled={u.id===user.id}>{t.delete}</button>
                  </div>
                </div>
              );})}
            </div>
            <div className="card desk-table" style={{overflow:"hidden"}}>
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead><tr>{["User",t.role,"Subscription","Last Login","Job Cards",t.phone,t.email,"Actions"].map(h=><th key={h}>{h}</th>)}</tr></thead>
                  <tbody>
                    {filteredUsers.map(u=>{const sub2=getSubInfo(u);
                    return(
                      <tr key={u.id}>
                        <td><div style={{fontWeight:600}}>{u.name||u.username}</div><div style={{fontSize:11,fontFamily:"DM Mono,monospace",color:"var(--text3)"}}>{u.username}</div></td>
                        <td><span className="badge" style={{background:ROLES[u.role]?.bg||"var(--surface3)",color:ROLES[u.role]?.color||"var(--text2)"}}>{ROLES[u.role]?.icon} {t[u.role]||u.role}</span></td>
                        <td>{subCtl(u,sub2)}</td>
                        <td style={{fontSize:12,color:"var(--text3)",whiteSpace:"nowrap"}}>{lastLoginByUsername[u.username]?fmtDT(lastLoginByUsername[u.username]):"Never"}</td>
                        <td style={{fontSize:13,color:"var(--text2)"}}>{u.role==="workshop"?(jobCountByWorkshopId[u.id]||0):"—"}</td>
                        <td style={{color:"var(--text2)",fontSize:13}}>{u.phone||"—"}</td>
                        <td style={{color:"var(--text2)",fontSize:13}}>{u.email||"—"}</td>
                        <td><div style={{display:"flex",gap:6}}><button className="btn btn-ghost btn-sm" onClick={()=>openM("editUser",u)}>{t.edit}</button><button className="btn btn-danger btn-sm" onClick={()=>deleteUser(u.id)} disabled={u.id===user.id}>{t.delete}</button></div></td>
                      </tr>
                    );})}
                  </tbody>
                </table>
              </div>
            </div>
            </>
              );
            })()}
          </div>
        )}

        {/* ── SYSTEM MAP ── */}
        {tab==="systemMap"&&(role==="admin"||role==="branch_admin")&&(
          <SystemMapPage onNavigate={setTab} role={role}/>
        )}

        {/* ── AI AGENT OFFICE ── */}
        {tab==="agents"&&(role==="admin"||role==="manager")&&(
          <AgentOfficePage showToast={showToast}/>
        )}

        {/* ── LOGIN LOGS ── */}
        {tab==="loginlogs"&&role==="admin"&&(
          <div className="fu">
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:4}}>
              <PH title={`🌍 ${t.loginLogs}`} subtitle={`${loginLogs.filter(l=>l.user_role!=="admin"&&l.user_role!=="demo").length} ${t.llEvents}`}/>
              <button className="btn btn-ghost" disabled={loginLogsLoading} onClick={()=>setConfirmRefreshLogs(true)} style={{marginTop:4}}>
                <span style={{display:"inline-block",animation:loginLogsLoading?"spin 0.8s linear infinite":"none",fontSize:15,lineHeight:1}}>🔄</span> Refresh
              </button>
            </div>
            {confirmRefreshLogs&&(
              <div style={{background:"rgba(251,191,36,.1)",border:"1px solid rgba(251,191,36,.4)",borderRadius:10,padding:"12px 16px",marginBottom:12,display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}>
                <span style={{fontSize:13,color:"var(--text1)"}}>⚠️ This will reload all login records from the database. Continue?</span>
                <div style={{display:"flex",gap:8}}>
                  <button className="btn btn-ghost" style={{fontSize:12,padding:"5px 14px"}} onClick={()=>setConfirmRefreshLogs(false)}>Cancel</button>
                  <button className="btn" style={{fontSize:12,padding:"5px 14px",background:"var(--accent)"}} onClick={()=>{setConfirmRefreshLogs(false);refreshLoginLogs();}}>Yes, Refresh</button>
                </div>
              </div>
            )}
            <div style={{display:"flex",gap:7,flexWrap:"wrap",marginBottom:16,alignItems:"center"}}>
              {Object.entries(loginLogs.filter(l=>l.user_role!=="admin"&&l.user_role!=="demo").reduce((a,l)=>{const c=stripFlag(l.country)||"?";a[c]=(a[c]||0)+1;return a;},{})).sort((a,b)=>b[1]-a[1]).slice(0,6).map(([c,n])=>(
                <span key={c} className="badge" onClick={()=>{setLlCountryFilter(v=>v===c?null:c);document.getElementById("ll-table")?.scrollIntoView({behavior:"smooth",block:"start"});}}
                  style={{background:llCountryFilter===c?"var(--accent)":"var(--surface2)",color:llCountryFilter===c?"#fff":"var(--text2)",padding:"5px 13px",fontSize:13,cursor:"pointer"}}>{c} · {n}</span>
              ))}
              {llCountryFilter&&<button className="btn btn-ghost btn-sm" style={{fontSize:12,padding:"4px 10px"}} onClick={()=>setLlCountryFilter(null)}>✕ Clear filter</button>}
            </div>
            {(()=>{
              /* ── World Map (2-level: country → province drill-down) ── */
              const MW=1000,MH=480;
              const mX=lon=>((lon+180)/360*MW);
              const mY=lat=>((90-lat)/180*MH);
              const poly=pts=>pts.map(([la,lo])=>`${mX(lo).toFixed(1)},${mY(la).toFixed(1)}`).join(" ");
              const PROV_LL={"Gauteng":[-26.0,28.0],"Western Cape":[-33.9,18.4],"KwaZulu-Natal":[-29.8,31.0],"Eastern Cape":[-32.8,27.0],"Free State":[-29.0,26.0],"Limpopo":[-23.9,29.5],"Mpumalanga":[-25.5,30.5],"North West":[-25.8,25.5],"Northern Cape":[-28.7,24.8],"Harare":[-17.8,31.0],"Bulawayo":[-20.1,28.6],"Lusaka":[-15.4,28.3]};
              const CTY_LL={"South Africa":[-29.0,25.0],"Zimbabwe":[-20.0,30.0],"Zambia":[-15.0,28.0],"Mozambique":[-18.0,35.0],"Botswana":[-22.0,24.0],"Namibia":[-22.0,17.0],"Lesotho":[-29.5,28.2],"Eswatini":[-26.5,31.5],"Tanzania":[-6.0,35.0],"Kenya":[1.0,38.0],"Uganda":[1.0,32.0],"Nigeria":[9.0,8.0],"Ghana":[8.0,-1.0],"Ethiopia":[9.0,40.0],"Egypt":[26.0,30.0],"Morocco":[32.0,-6.0],"Angola":[-12.5,18.5],"United Kingdom":[51.5,-0.1],"Ireland":[53.3,-8.0],"United States":[38.0,-97.0],"Canada":[56.0,-96.0],"Australia":[-25.0,133.0],"New Zealand":[-41.0,174.0],"Germany":[51.0,10.0],"France":[46.0,2.0],"Netherlands":[52.0,5.0],"China":[35.0,105.0],"India":[20.0,77.0],"Japan":[36.0,138.0],"Thailand":[15.0,101.0],"Brazil":[-10.0,-55.0],"Argentina":[-34.0,-64.0]};
              const BBOX={"South Africa":[-35,-22,15,34],"Zimbabwe":[-23,-15,25,34],"Zambia":[-19,-8,21,34],"Mozambique":[-27,-10,32,41],"Botswana":[-27,-17,19,30],"Namibia":[-29,-17,10,26],"Tanzania":[-12,-1,29,41],"Kenya":[-5,5,33,42],"Nigeria":[4,14,2,15],"Ghana":[5,11,-4,2],"Egypt":[22,32,24,37],"Angola":[-18,-4,11,24],"United Kingdom":[49,59,-9,3],"United States":[24,50,-126,-65],"Australia":[-44,-10,112,155],"Germany":[47,55,5,16],"France":[42,52,-6,9],"China":[18,54,72,136],"India":[6,37,67,98],"Thailand":[5,21,97,106],"Brazil":[-35,6,-74,-33],"Argentina":[-56,-21,-74,-52]};
              const LAND=[
                [[-80,-59.6],[-81,-60.2],[-80.9,-64.5],[-80.3,-66.3],[-80.4,-61.9],[-79.6,-60.6],[-80,-59.6]],
                [[-79.5,-159.2],[-79.6,-161.1],[-79.3,-162.4],[-78.6,-163.7],[-78.2,-163.1],[-78.4,-161.2],[-79,-159.5],[-79.5,-159.2]],
                [[-78,-45.2],[-78.5,-43.9],[-79.1,-43.5],[-80,-43.3],[-80.6,-46.5],[-81,-50.5],[-81,-52.9],[-80.6,-54.2],[-80.2,-54],[-79.9,-51.9],[-79.6,-51],[-78,-48.7],[-77.8,-46.7],[-78,-45.2]],
                [[-73.5,-121.2],[-73.7,-119.9],[-73.5,-118.7],[-73.8,-119.3],[-74.1,-120.2],[-74,-121.6],[-73.7,-122.6],[-73.3,-122.4],[-73.5,-121.2]],
                [[-73.5,-125.6],[-73.9,-124],[-73.8,-124.6],[-73.7,-125.9],[-73.5,-127.3],[-73.2,-126.6],[-73.5,-125.6]],
                [[-71.9,-99],[-72.1,-97.9],[-72,-96.8],[-72.5,-96.2],[-72.4,-97],[-72.5,-98.2],[-72.4,-99.4],[-72.5,-100.8],[-72.3,-101.8],[-71.9,-102.3],[-71.7,-101.7],[-71.9,-100.4],[-71.9,-99]],
                [[-71,-68.5],[-71.4,-68.3],[-72.2,-68.8],[-72.5,-71.1],[-72.5,-72.4],[-72.1,-71.9],[-72.4,-74.2],[-72.1,-75],[-71.7,-75],[-71.3,-73.9],[-71.2,-72.1],[-70.3,-71.7],[-69.5,-71.7],[-69,-71.2],[-68.9,-70.3],[-69.3,-69.7],[-70.5,-68.7],[-71,-68.5]],
                [[-64.2,-58.6],[-64.8,-62],[-66.2,-62.1],[-68,-65.7],[-70.7,-61.8],[-73.7,-60.8],[-76.6,-70.6],[-76.7,-77.2],[-77.9,-73.7],[-78.4,-77.9],[-79.2,-78],[-80.3,-75.4],[-81.7,-63.3],[-83.2,-58.2],[-81.7,-49.8],[-82.1,-42.8],[-80.3,-28.5],[-79.3,-29.7],[-79.5,-35.6],[-78.3,-35.8],[-75.1,-17.5],[-74.5,-15.7],[-73.9,-16.5],[-73.1,-15.4],[-71.3,-10.3],[-71.7,-7.4],[-70.9,-6.9],[-71.6,-0.2],[-69.9,7.7],[-70.8,10.8],[-69.9,17],[-70.5,27.1],[-69.7,32],[-68.5,33.9],[-69.8,38.6],[-65.8,54.5],[-68,61.4],[-67.4,64.1],[-67.9,68.9],[-69.7,69.6],[-70.3,67.8],[-70.7,69.1],[-71.9,67.9],[-72.3,69.9],[-69.9,73.9],[-69.5,77.6],[-67.2,82.8],[-67.2,86.8],[-66.2,88],[-67.2,89.7],[-67.4,95.8],[-67.2,99.7],[-65.6,102.8],[-67,107.2],[-65.9,113.6],[-67.3,119.8],[-66.2,134.8],[-65.3,135.1],[-67,137.5],[-66.9,145.5],[-68.4,148.8],[-68.6,154.3],[-70.6,161.6],[-71.7,171.2],[-73.7,169.3],[-74.4,166.1],[-76.2,163.6],[-78.2,164.7],[-78.8,167],[-79.2,161.8],[-80.9,159.8],[-83.8,169.4],[-84.7,180],[-90,180],[-90,-180],[-84.7,-180],[-84.1,-179.1],[-83.9,-170],[-85.4,-158.1],[-85,-143.1],[-83.7,-153.6],[-82,-152.9],[-81.1,-156.8],[-81.3,-150.6],[-80.3,-146.4],[-79.1,-155.3],[-78,-158.1],[-76.9,-158.4],[-77.4,-151.3],[-76.5,-146.1],[-75.4,-146.2],[-74.3,-135.2],[-74.5,-119.7],[-73.7,-113.9],[-74.7,-112.3],[-75.2,-107.6],[-74.9,-100.1],[-74.1,-102.5],[-72.6,-103.7],[-73.6,-97.7],[-73.3,-90.1],[-72.6,-89.2],[-73.9,-81.5],[-73.1,-80.3],[-73.9,-74.9],[-72.5,-67.4],[-69.7,-68.5],[-66.9,-67.3],[-64.6,-63],[-63.4,-58.6],[-63.5,-57.2],[-63.9,-57.6],[-64.2,-58.6]],
                [[-53.8,-67.7],[-54.4,-66.4],[-54.7,-65],[-55.2,-65.5],[-55.2,-66.4],[-54.9,-67],[-55.3,-67.3],[-55.6,-68.1],[-55.5,-69.2],[-55.2,-70],[-55.1,-71],[-54.5,-72.3],[-54,-73.3],[-52.8,-74.7],[-53,-73.8],[-53.7,-72.4],[-54.1,-71.1],[-53.6,-70.6],[-52.9,-70.3],[-52.5,-69.3],[-52.6,-68.6],[-53.1,-68.2],[-53.8,-67.7]],
                [[-51.1,-58.5],[-51.5,-57.7],[-51.9,-58],[-52.2,-59.4],[-51.8,-59.8],[-52.3,-60.7],[-51.8,-61.2],[-51.2,-60],[-51.5,-59.1],[-51.1,-58.5]],
                [[-49.7,70.3],[-49.8,68.7],[-49.2,68.7],[-48.8,68.9],[-48.6,68.9],[-48.9,69.6],[-49.1,70.5],[-49.3,70.6],[-49.7,70.3]],
                [[-40.8,145.4],[-41.1,146.4],[-40.8,147.7],[-40.9,148.3],[-42.1,148.4],[-42.4,148],[-43.2,147.9],[-42.9,147.6],[-43.6,146.9],[-43.5,146],[-42.7,145.4],[-42,145.3],[-41.2,144.7],[-40.7,144.7],[-40.8,145.4]],
                [[-40.9,173],[-41.3,173.2],[-40.9,174],[-41.3,174.2],[-41.8,174.2],[-43.4,172.7],[-43.9,173.1],[-43.9,172.3],[-44.2,171.5],[-45.9,170.6],[-46.6,169.3],[-46.6,168.4],[-46.3,167.8],[-46.2,166.7],[-45.9,166.5],[-45.1,167],[-44.1,168.3],[-43.6,169.7],[-43,170.5],[-41.5,171.9],[-41,172.1],[-40.5,172.8],[-40.9,173]],
                [[-36.2,174.6],[-37.2,175.3],[-36.5,175.4],[-36.8,175.8],[-37.6,176],[-38,177.4],[-37.6,178],[-37.7,178.5],[-39.2,178],[-39.1,177.2],[-39.4,176.9],[-40.1,176.9],[-41.3,176],[-41.7,175.2],[-41.4,175.1],[-41.3,174.7],[-40.5,175.2],[-39.9,174.9],[-39.5,173.8],[-39.1,173.9],[-38.8,174.6],[-37.4,174.7],[-36.5,174.3],[-36.1,173.8],[-34.5,172.6],[-34.5,173],[-35,173.6],[-35.3,174.3],[-36.2,174.6]],
                [[-22.2,167.1],[-22.4,166.7],[-21.7,165.5],[-21.1,164.8],[-20.1,164],[-20.1,164.5],[-21.7,166.6],[-22.2,167.1]],
                [[-17.3,178.4],[-17.6,178.7],[-18.2,178.6],[-18.3,177.9],[-18.2,177.4],[-17.7,177.3],[-17.4,177.7],[-17.5,178.1],[-17.3,178.4]],
                [[-16.8,179.4],[-17,178.7],[-16.6,178.6],[-16.4,179.1],[-16.4,179.4],[-16.1,180],[-16.6,180],[-16.8,179.4]],
                [[-16.5,-179.9],[-16.6,-180],[-16.1,-180],[-16,-179.8],[-16.5,-179.9]],
                [[-16.5,167.8],[-16.6,167.5],[-16.2,167.2],[-15.9,167.2],[-16.5,167.8]],
                [[-14.9,167.1],[-15.7,167.3],[-15.6,167],[-15.7,166.8],[-15.4,166.6],[-14.6,166.6],[-14.9,167.1]],
                [[-13.6,50.1],[-15.7,50.4],[-16,50.2],[-15.4,49.9],[-15.7,49.7],[-16.9,49.8],[-17.1,49.5],[-24.9,47.1],[-25.6,45.4],[-25,44],[-22.1,43.3],[-21.3,43.4],[-21.2,43.9],[-20.1,44.4],[-19.4,44.5],[-18.3,44],[-16.2,44.4],[-15.8,46.3],[-14.6,47.7],[-13.7,47.9],[-13.8,48.3],[-12,49.2],[-12.9,49.8],[-13.6,50.1]],
                [[-13.8,143.6],[-14.5,143.9],[-14.2,144.6],[-15,145.4],[-19,146.4],[-20.4,148.8],[-22.3,149.7],[-22.4,150.7],[-23.5,150.9],[-25.3,152.9],[-28.1,153.6],[-30.9,153.1],[-35.7,150.3],[-37.4,150],[-39,146.3],[-38.4,144.9],[-37.9,145],[-38.8,143.6],[-38,140.6],[-36.1,139.6],[-35.6,138.1],[-34.4,138.2],[-35.3,136.8],[-33.6,137.9],[-32.9,137.8],[-34.9,136],[-34.5,135.2],[-32.6,134.3],[-31.5,131.3],[-32.2,126.1],[-33,124.2],[-33.9,123.7],[-34,119.9],[-35.1,118],[-34.2,115],[-33.6,115],[-33.3,115.7],[-31.6,115.7],[-26.1,113.3],[-26.5,113.8],[-25.6,113.4],[-26.3,114.2],[-24.4,113.4],[-21.8,114.1],[-22.5,114.2],[-20.7,116.7],[-19.7,120.9],[-16.4,123],[-17.3,123.4],[-17.1,123.9],[-16.1,123.8],[-16.3,124.3],[-14.2,125.7],[-13.8,127.1],[-14.9,128.4],[-15,129.6],[-14.4,129.4],[-12.5,130.6],[-12.1,132.6],[-11.6,132.6],[-11.3,131.8],[-11.1,132.4],[-12.2,135.3],[-11.9,136.5],[-12.4,137],[-13.3,136],[-15,135.5],[-17.7,140.2],[-16.4,141.3],[-12.4,141.7],[-10.7,142.5],[-13.4,143.6],[-13.8,143.6]],
                [[-10.5,162.1],[-10.8,162.4],[-10.8,161.7],[-10.2,161.3],[-10.4,161.9],[-10.5,162.1]],
                [[-10.2,120.7],[-10.3,120.3],[-9.6,119],[-9.4,119.9],[-9.7,120.4],[-10,120.8],[-10.2,120.7]],
                [[-9.9,160.9],[-9.9,160.5],[-9.8,159.8],[-9.6,159.6],[-9.2,159.7],[-9.4,160.4],[-9.6,160.7],[-9.9,160.9]],
                [[-9.6,161.7],[-9.8,161.5],[-8.9,160.8],[-8.3,160.6],[-8.3,160.9],[-9.1,161.3],[-9.6,161.7]],
                [[-10.1,124.4],[-10.4,123.6],[-10.2,123.5],[-9.3,124],[-8.9,125],[-8.7,125.1],[-8.4,125.9],[-8.4,127.3],[-8.7,127],[-9.4,125.1],[-10.1,124.4]],
                [[-8.1,117.9],[-8.4,118.3],[-8.3,118.9],[-8.7,119.1],[-8.9,118],[-9,117.3],[-9,116.7],[-8.5,117.1],[-8.4,117.6],[-8.1,117.9]],
                [[-8.1,122.9],[-8.6,122.8],[-8.9,121.3],[-8.8,119.9],[-8.4,119.9],[-8.2,120.7],[-8.5,121.3],[-8.5,122],[-8.1,122.9]],
                [[-8.3,159.9],[-8.5,159.9],[-8.1,159.1],[-7.8,158.6],[-7.4,158.2],[-7.3,158.4],[-7.6,158.8],[-8,159.6],[-8.3,159.9]],
                [[-7.3,157.5],[-7.4,157.3],[-7.2,156.9],[-6.8,156.5],[-6.6,156.5],[-7,157.1],[-7.3,157.5]],
                [[-6.8,108.6],[-6.9,110.5],[-6.5,110.8],[-6.9,112.6],[-7.6,113],[-7.8,114.5],[-8.4,115.7],[-8.8,114.6],[-8.3,113.5],[-8.3,111.5],[-7.6,108.7],[-7.8,108.3],[-7.4,106.5],[-6.9,106.3],[-6.9,105.4],[-5.9,106.1],[-6,107.3],[-6.4,108.5],[-6.8,108.6]],
                [[-6.2,134.7],[-6.9,134.2],[-6.1,134.1],[-5.8,134.3],[-5.4,134.5],[-5.7,134.7],[-6.2,134.7]],
                [[-6.8,155.9],[-6.9,155.6],[-6.5,155.2],[-5.9,154.7],[-5.1,154.5],[-5,154.7],[-5.3,154.8],[-5.6,155.1],[-6.2,155.5],[-6.5,156],[-6.8,155.9]],
                [[-5.5,152],[-5.6,151.5],[-6.1,150.8],[-6.3,150.2],[-6.3,149.7],[-5.7,148.3],[-5.4,148.4],[-5.6,149.3],[-5.5,149.8],[-5,150],[-5.5,150.2],[-5.5,150.8],[-5.1,151.1],[-4.8,151.6],[-4.2,151.5],[-4.1,152.1],[-4.3,152.3],[-4.9,152.3],[-5.5,152]],
                [[-3.5,127.2],[-3.8,126.9],[-3.6,126.2],[-3.2,126],[-3.1,127],[-3.5,127.2]],
                [[-3.1,130.5],[-3.9,130.8],[-3.4,130],[-3.4,129.2],[-3.4,128.6],[-3.4,127.9],[-2.8,128.1],[-2.8,129.4],[-3.1,130.5]],
                [[-4.5,153.1],[-4.8,152.8],[-3.8,152.4],[-3,151.4],[-2.7,150.7],[-2.5,150.9],[-2.8,151.5],[-3.2,152.2],[-4,153],[-4.5,153.1]],
                [[-1.2,134.1],[-2.8,134.4],[-3.4,135.5],[-2.3,136.3],[-1.7,137.4],[-1.7,138.3],[-3.9,144.6],[-4.9,145.8],[-5.5,146],[-6.1,147.6],[-6.6,147.9],[-6.7,147],[-7.4,147.2],[-8,148.1],[-9.1,148.7],[-9.1,149.3],[-9.5,149.3],[-9.7,150],[-9.9,149.7],[-10.3,150.8],[-10.6,150.7],[-10.7,150],[-10.4,149.8],[-10.1,147.9],[-8.1,146],[-7.6,144.7],[-8.2,143.3],[-9,143.4],[-9.3,142.6],[-9.1,141],[-8.3,140.1],[-8.1,139.1],[-8.4,138.9],[-8.4,137.6],[-7.6,138],[-7.3,138.7],[-5.4,137.9],[-4.5,136],[-4.5,135.2],[-3.5,133.7],[-4.1,133],[-3.3,132.8],[-2.8,132],[-2.5,133.8],[-2.2,133.7],[-2.2,132.2],[-1.6,131.8],[-1.4,130.9],[-0.9,130.5],[-0.4,132.4],[-0.8,134],[-1.2,134.1]],
                [[1.4,125.2],[0.4,124.4],[0.2,123.7],[0.4,122.7],[0.4,121.1],[0.2,120.2],[-0.5,120],[-1.4,120.9],[-1,121.5],[-0.6,123.3],[-1.1,123.3],[-0.9,122.8],[-1.5,122.4],[-1.9,121.5],[-3.2,122.5],[-3.5,122.3],[-4.7,123.2],[-5.3,123.2],[-5.6,122.6],[-5.3,122.2],[-4.5,122.7],[-4.9,121.7],[-4.6,121.5],[-4.2,121.6],[-3.6,120.9],[-2.6,121],[-2.9,120.3],[-5.5,120.4],[-5.7,119.8],[-5.4,119.4],[-4.5,119.7],[-3.5,119.5],[-3.5,119.1],[-2.8,118.8],[-2.1,119.2],[-1.4,119.3],[0.6,120],[1.3,120.9],[1,121.7],[0.9,124.1],[1.6,125.1],[1.4,125.2]],
                [[1.1,128.7],[0.3,128.6],[0.4,128.1],[-0.3,128],[-0.8,128.4],[-0.9,128.1],[-0.3,127.7],[1,127.4],[1.8,127.6],[2.2,127.9],[1.6,128],[1.5,128.6],[1.1,128.7]],
                [[-5.9,105.8],[-5.9,104.7],[-4.2,102.6],[0.2,99.3],[1.8,98.6],[5,95.4],[5.5,95.3],[5.2,97.5],[2.1,100.6],[2.1,101.7],[1.4,102.5],[0.1,103.8],[-0.7,103.4],[-1.1,104.4],[-2.3,104.9],[-2.4,105.6],[-3.1,106.1],[-4.3,105.9],[-5.9,105.8]],
                [[1.8,117.9],[0.9,119],[0.8,117.8],[-0.8,117.5],[-1.5,116.6],[-4,116.1],[-3.7,116],[-4.1,114.9],[-3.5,114.5],[-3.1,113.3],[-3.5,112.1],[-3,111.7],[-2.9,110.2],[-1.6,110.1],[-0.5,109.1],[1.3,109.1],[2,109.7],[1.7,110.4],[1.9,111.2],[2.7,111.4],[3.1,113],[6.9,116.7],[6.9,117.1],[6,117.7],[5.4,119.2],[5,119.1],[5,118.4],[4.5,118.6],[4.1,117.9],[3.2,117.3],[2.3,118],[1.8,117.9]],
                [[8.4,126.4],[7.2,126.5],[6.3,126.2],[7.3,125.8],[6.8,125.4],[6,125.7],[5.6,125.4],[6.2,124.2],[6.9,123.9],[7.4,124.2],[7.8,123.6],[7.4,123.3],[7.5,122.8],[6.9,122.1],[7.2,121.9],[8,122.3],[8.7,123.5],[8.2,123.8],[8.5,124.6],[9,124.8],[9,125.5],[9.8,125.4],[9.3,126.2],[8.8,126.3],[8.4,126.4]],
                [[6.2,81.2],[6,80.3],[6.8,79.9],[8.2,79.7],[9.8,80.1],[9.3,80.8],[8.6,81.3],[7.5,81.8],[6.5,81.6],[6.2,81.2]],
                [[10.1,-60.9],[10,-61.8],[10.1,-61.9],[10.4,-61.7],[10.8,-61.7],[10.9,-61.1],[10.9,-60.9],[10.1,-60.9]],
                [[10.3,124],[10,123.6],[9.3,123.3],[9,123],[9.7,122.4],[10,122.6],[10.3,122.8],[10.9,122.9],[10.9,123.5],[10.3,123.3],[11.2,124.1],[10.3,124]],
                [[9.3,118.5],[8.4,117.2],[10.4,119],[11.4,119.5],[10.6,119.7],[10,119],[9.3,118.5]],
                [[11.9,121.9],[11.6,122.5],[11.6,123.1],[11.2,123.1],[10.7,122.6],[10.4,122],[10.9,122],[11.4,122],[11.9,121.9]],
                [[12.2,125.5],[11,125.8],[11.3,125],[11,125],[10.4,125.3],[10.1,124.8],[10.8,124.8],[10.9,124.5],[11.5,124.3],[11.4,124.9],[11.8,124.9],[12.6,124.3],[12.5,125.2],[12.2,125.5]],
                [[13.1,121.5],[12.2,121.3],[12.7,120.8],[13.5,120.3],[13.4,121.2],[13.1,121.5]],
                [[18.5,121.3],[18.2,121.9],[18.5,122.2],[17.8,122.2],[17.1,122.5],[16.3,122.3],[15.9,121.7],[15.1,121.5],[14.3,121.7],[14.2,122.3],[14.3,122.7],[13.8,124],[13.2,123.9],[13,124.2],[12.5,124.1],[13,123.3],[13.6,122.9],[13.2,122.7],[13.8,122],[13.6,121.1],[13.9,120.6],[14.3,120.7],[14.5,121],[14.8,120.7],[14.4,120.6],[15,120.1],[15.4,119.9],[16.4,119.9],[16,120.3],[17.6,120.4],[18.5,120.7],[18.5,121.3]],
                [[18.2,-65.6],[18,-65.8],[18,-66.6],[17.9,-67.2],[18.4,-67.2],[18.5,-67.1],[18.5,-66.3],[18.4,-65.8],[18.2,-65.6]],
                [[17.9,-76.9],[17.7,-77.2],[17.9,-77.8],[18.2,-78.3],[18.5,-78.2],[18.5,-77.8],[18.5,-77.6],[18.4,-76.9],[18.2,-76.4],[17.9,-76.2],[17.9,-76.9]],
                [[19.9,-72.6],[19.7,-71.7],[19.9,-71.6],[19.9,-70.8],[19.6,-70],[19.3,-69.8],[19.3,-69.2],[19,-69.3],[19,-68.8],[18.6,-68.3],[18.2,-68.7],[18.4,-69.2],[18.4,-70],[18.2,-70.1],[18.2,-70.5],[18.4,-70.7],[18.3,-71],[17.6,-71.4],[17.8,-71.7],[18,-71.7],[18.2,-72.4],[18.2,-73.5],[18,-73.9],[18.3,-74.5],[18.7,-74.4],[18.4,-72.7],[18.7,-72.3],[19.1,-72.8],[19.5,-72.8],[19.6,-73.4],[19.9,-73.2],[19.9,-72.6]],
                [[18.7,110.3],[18.2,109.5],[18.5,108.7],[19.4,108.6],[19.8,109.1],[20.1,110.2],[20.1,110.8],[19.7,111],[19.3,110.6],[18.7,110.3]],
                [[19.1,-155.5],[18.9,-155.7],[19.1,-155.9],[19.3,-155.9],[19.7,-156.1],[19.8,-156],[20,-155.9],[20.2,-155.9],[20.3,-155.9],[20.2,-155.8],[20.1,-155.4],[20,-155.2],[19.9,-155.1],[19.5,-154.8],[19.2,-155.2],[19.1,-155.5]],
                [[20.6,-156.1],[20.6,-156.4],[20.8,-156.6],[20.9,-156.7],[21,-156.6],[20.9,-156.3],[20.8,-156],[20.6,-156.1]],
                [[21.2,-156.8],[21.1,-156.8],[21.1,-157.3],[21.2,-157.3],[21.2,-156.8]],
                [[21.3,-157.7],[21.3,-157.8],[21.3,-158.1],[21.5,-158.3],[21.6,-158.3],[21.7,-158],[21.7,-157.9],[21.3,-157.7]],
                [[22,-159.3],[21.9,-159.5],[22.1,-159.8],[22.1,-159.7],[22.2,-159.6],[22.2,-159.4],[22,-159.3]],
                [[22.8,-79.7],[22.4,-79.3],[22.5,-78.3],[21.2,-76.5],[21,-75.6],[20.7,-75.7],[20.7,-74.9],[20.3,-74.2],[20.1,-74.3],[19.9,-75],[20,-76.3],[19.9,-77.8],[20.4,-77.1],[20.7,-77.5],[20.7,-78.1],[21,-78.5],[21.6,-78.7],[21.8,-80.2],[22,-80.5],[22.2,-81.8],[22.4,-82.2],[22.6,-81.8],[22.7,-82.8],[22.2,-83.5],[22.2,-83.9],[21.9,-84.1],[21.9,-85],[22.2,-84.4],[22.6,-84.2],[23,-83.3],[23.2,-82.3],[23.1,-80.6],[22.8,-79.7]],
                [[23.8,-77.5],[23.7,-77.8],[24.3,-78],[24.6,-78.4],[25.2,-78.2],[25.2,-77.9],[24.3,-77.5],[23.8,-77.5]],
                [[22.8,121.2],[22,120.7],[22.8,120.2],[23.6,120.1],[24.5,120.7],[25.3,121.5],[25,122],[24.4,121.8],[22.8,121.2]],
                [[26.6,-77.8],[26.4,-78.9],[26.8,-79],[26.9,-78.5],[26.8,-77.8],[26.6,-77.8]],
                [[26.6,-77],[25.9,-77.2],[26,-77.4],[26.5,-77.3],[26.9,-77.8],[27,-77.8],[26.6,-77]],
                [[34.1,134.6],[33.8,134.8],[33.2,134.2],[33.5,133.8],[33.3,133.3],[32.7,133],[33,132.4],[33.5,132.4],[34.1,132.9],[33.9,133.5],[34.4,133.9],[34.1,134.6]],
                [[35.7,34.6],[35.2,33.9],[35.1,34],[35,34],[34.6,33],[34.7,32.5],[35.1,32.3],[35.1,32.7],[35.1,32.8],[35.4,32.9],[35.4,33.7],[35.7,34.6]],
                [[35.7,23.7],[35.4,24.2],[35.4,25],[35.4,25.8],[35.2,25.7],[35.3,26.3],[35,26.2],[34.9,24.7],[35.1,24.7],[35.3,23.5],[35.7,23.7]],
                [[38.2,15.5],[37.4,15.2],[37.1,15.3],[36.6,15.1],[37,14.3],[37.1,13.8],[37.6,12.4],[38.1,12.6],[38,13.7],[38.1,14.8],[38.2,15.5]],
                [[41.2,9.2],[40.5,9.8],[39.2,9.7],[39.2,9.2],[38.9,8.8],[39.2,8.4],[40.4,8.4],[41,8.2],[40.9,8.7],[41.2,9.2]],
                [[37.1,141],[36.3,140.6],[35.8,140.8],[35.1,140.3],[34.6,137.2],[33.5,135.8],[33.8,135.1],[34.6,135.1],[34.4,133.3],[33.9,132.2],[33.9,131],[33.1,132],[31.5,131.3],[31,130.7],[31.4,130.2],[32.3,130.4],[32.6,129.8],[33.3,129.4],[33.6,130.4],[35.4,132.6],[35.7,134.6],[35.5,135.7],[37.3,136.7],[36.8,137.4],[38.2,139.4],[39.4,140.1],[40.6,139.9],[41.2,140.3],[41.4,141.4],[39.2,141.9],[38.2,141],[37.1,141]],
                [[42.2,9.6],[41.4,9.2],[41.6,8.8],[42.3,8.5],[42.6,8.7],[43,9.4],[42.2,9.6]],
                [[44.2,143.9],[44,144.6],[44.4,145.3],[43.3,145.5],[43,144.1],[42,143.2],[42.7,141.6],[41.6,141.1],[41.6,140],[42.6,139.8],[43.3,140.3],[43.4,141.4],[45.6,142],[44.5,143.1],[44.2,143.9]],
                [[46.6,-63.7],[46.4,-62.9],[46.4,-62],[46,-62.5],[46,-62.9],[46.4,-64.1],[46.7,-64.4],[47,-64],[46.6,-63.7]],
                [[49.1,-61.8],[49.1,-62.3],[49.4,-63.6],[49.9,-64.5],[50,-64.2],[49.7,-62.9],[49.3,-61.8],[49.1,-61.8]],
                [[48.5,-123.5],[48.4,-124],[48.8,-125.7],[49.2,-126],[49.5,-126.9],[49.8,-127],[50,-128.1],[50.5,-128.4],[50.8,-128.4],[50.3,-125.8],[49.5,-124.9],[49.1,-123.9],[48.5,-123.5]],
                [[50.7,-56.1],[49.8,-56.8],[50.2,-56.1],[49.9,-55.5],[49.6,-55.8],[49.3,-54.9],[49.6,-54.5],[49.2,-53.5],[48.5,-53.8],[48.7,-53.1],[48.2,-53],[47.5,-52.6],[46.7,-53.1],[46.6,-53.5],[46.8,-54.2],[47.6,-54],[47.8,-54.2],[46.9,-55.4],[46.9,-56],[47.4,-55.3],[47.6,-56.3],[47.6,-59.3],[47.9,-59.4],[48.3,-58.8],[48.5,-59.2],[49.1,-58.4],[50.7,-57.4],[51.3,-56.7],[51.6,-55.9],[51.6,-55.4],[51.3,-55.6],[50.7,-56.1]],
                [[54,-132.7],[54.1,-131.7],[53,-132],[52.2,-131.2],[52.2,-131.6],[52.6,-132.2],[53.1,-132.5],[53.4,-133.1],[53.9,-133.2],[54.2,-133.2],[54,-132.7]],
                [[50.7,143.6],[49,144.7],[49.3,143.2],[47.9,142.6],[46.8,143.5],[46.1,143.5],[46.7,142.7],[46,142.1],[46.8,141.9],[48.9,141.9],[51,142.2],[51.9,141.6],[53.3,141.7],[53.8,142.6],[54.2,142.2],[54.4,142.7],[52.7,143.3],[51.8,143.2],[50.7,143.6]],
                [[52.3,-6.8],[51.7,-8.6],[51.8,-10],[52.9,-9.2],[53.9,-9.7],[55.1,-7.6],[55.2,-6.7],[54.6,-5.7],[53.9,-6.2],[53.2,-6],[52.3,-6.8]],
                [[55.6,12.7],[54.8,12.1],[55.4,11],[55.8,10.9],[56.1,12.4],[55.6,12.7]],
                [[57.1,-153],[56.7,-154],[57,-154.5],[57.5,-154.7],[57.8,-153.8],[58,-153.2],[57.9,-152.6],[57.6,-152.1],[57.1,-153]],
                [[58.6,-3],[57.6,-4.1],[57.7,-2],[56.9,-2.2],[56,-3.1],[55.9,-2.1],[54.6,-1.1],[54.5,-0.4],[52.9,0.5],[52.7,1.7],[52.1,1.6],[51.8,1.1],[51.3,1.4],[50.8,0.6],[50.5,-2.5],[50.7,-3],[50.2,-3.6],[50.3,-4.5],[50,-5.2],[50.2,-5.8],[51.2,-4.3],[51.4,-3.4],[51.6,-5],[52,-5.3],[52.3,-4.2],[52.8,-4.8],[53.5,-4.6],[53.4,-3.1],[54,-2.9],[54.6,-3.6],[54.8,-4.8],[55.1,-5.1],[55.5,-4.7],[55.8,-5],[55.3,-5.6],[56.3,-5.6],[56.8,-6.1],[57.8,-5.8],[58.6,-5],[58.6,-4.2],[58.6,-3]],
                [[59.9,-165.6],[59.8,-166.2],[59.9,-166.8],[60.2,-167.5],[60.4,-166.5],[60.3,-165.7],[59.9,-165.6]],
                [[62.2,-79.3],[61.6,-79.7],[61.7,-80.1],[62,-80.4],[62.1,-80.3],[62.4,-79.9],[62.4,-79.5],[62.2,-79.3]],
                [[62.7,-81.9],[62.2,-83.1],[62.2,-83.8],[62.5,-84],[62.9,-83.3],[62.9,-81.9],[62.7,-81.9]],
                [[63.8,-171.7],[63.6,-171.1],[63.7,-170.5],[63.4,-169.7],[63.3,-168.7],[63.2,-168.8],[63,-169.5],[63.2,-170.3],[63.4,-170.7],[63.3,-171.6],[63.4,-171.8],[63.8,-171.7]],
                [[65.7,-85.2],[65.2,-85],[65.4,-84.5],[65.1,-83.9],[64.5,-81.6],[64,-81.6],[64.1,-80.8],[63.7,-80.1],[63.4,-81],[63.7,-82.5],[64.1,-83.1],[63.1,-85.5],[63.6,-85.9],[63.5,-87.2],[64,-86.4],[65.7,-85.9],[65.7,-85.2]],
                [[66.5,-14.5],[65.8,-14.7],[65.1,-13.6],[64.4,-14.9],[63.5,-18.7],[64,-22.8],[64.4,-21.8],[64.9,-24],[65.1,-22.2],[65.4,-22.2],[65.6,-24.3],[66.3,-23.7],[66.4,-22.1],[65.7,-20.6],[66.3,-19.1],[66,-17.8],[66.5,-16.2],[66.5,-14.5]],
                [[67.1,-75.9],[67.1,-77],[67.6,-77.2],[68.1,-76.8],[68.3,-75.9],[68,-75.1],[67.6,-75.1],[67.4,-75.2],[67.1,-75.9]],
                [[66.6,-175],[66.3,-174.3],[67.1,-174.6],[66.9,-171.9],[66,-169.9],[65.5,-170.9],[65.4,-172.5],[64.5,-172.6],[64.3,-173],[64.3,-173.9],[64.9,-176],[65.4,-176.2],[65.4,-178.4],[65.7,-178.9],[66.1,-178.7],[65.9,-179.9],[65.4,-179.4],[65,-180],[69,-180],[67.2,-174.9],[66.6,-175]],
                [[69.1,-95.6],[68.8,-96.3],[69.1,-97.6],[69,-98.4],[69.4,-99.8],[70.1,-98.2],[69.9,-97.2],[69.5,-96.3],[69.1,-95.6]],
                [[70.8,180],[70.8,178.9],[71.1,178.7],[71.5,180],[70.8,180]],
                [[70.9,-178.7],[70.8,-180],[71.5,-180],[71.6,-179.9],[71.6,-179],[71.3,-177.6],[71.1,-177.7],[70.9,-178.7]],
                [[69.5,-90.5],[68.5,-90.6],[69.3,-89.2],[67.2,-87.4],[68.8,-85.6],[69.9,-85.5],[69.7,-82.6],[69.2,-81.3],[68.1,-82],[67.6,-81.3],[66.4,-83.3],[66.6,-85.8],[64.8,-87.3],[62,-93.2],[58.9,-94.7],[58.8,-93.2],[57.1,-92.3],[55.1,-82.3],[53.3,-82.1],[51.2,-79.9],[52.6,-78.6],[54.7,-79.8],[56.5,-76.5],[58.8,-78.5],[59.9,-77.3],[62.3,-78.1],[62.4,-73.8],[61.1,-69.6],[59,-69.3],[58.2,-67.6],[60.3,-64.6],[57,-61.4],[56.3,-61.8],[54.6,-57.3],[53.3,-55.8],[52.1,-55.7],[50.2,-60],[50.2,-66.4],[46.8,-71.1],[49.2,-65.1],[48.7,-64.2],[48.1,-65.1],[46.2,-64.5],[45.9,-61.5],[47,-60.5],[45.9,-59.8],[43.5,-65.4],[44.5,-66.2],[45.3,-64.4],[43.7,-70.1],[42.3,-70.8],[41.6,-70],[40.8,-74],[38.9,-74.9],[39.5,-75.5],[38.4,-75.1],[37.2,-75.9],[39.2,-76.3],[38.1,-76.3],[38.2,-77],[35.6,-75.7],[31.4,-81.3],[25.2,-80.4],[25.2,-81.2],[30.1,-84.1],[30.3,-89.2],[29.3,-89.2],[29.1,-90.2],[29.8,-93.2],[28.3,-96.6],[27.4,-97.4],[22.4,-97.9],[19.3,-96.3],[18.1,-94.4],[18.9,-91.4],[21.3,-89.6],[21.3,-86.8],[15.9,-88.9],[16,-85],[15,-83.1],[11.4,-83.9],[9,-82.2],[9.6,-79],[8.6,-76.8],[11.1,-74.9],[12.4,-71.8],[12.1,-71.1],[11.4,-71.9],[9.1,-71.7],[9.9,-71],[11,-71.4],[12.2,-69.9],[10.6,-68.2],[10.1,-64.9],[10.7,-61.9],[9.9,-62.4],[9.4,-60.8],[6.8,-58.5],[5.8,-54],[4.2,-51.3],[1.7,-50],[-0.1,-50.4],[-0.2,-48.6],[-1.2,-48.6],[-0.6,-47.8],[-1.6,-44.9],[-2.7,-44.6],[-2.9,-40],[-5.1,-35.6],[-7.3,-34.7],[-9,-35.1],[-13.8,-39],[-17.9,-39.3],[-21.9,-40.9],[-23,-42],[-24.9,-47.6],[-28.7,-48.9],[-34.4,-53.8],[-34.9,-56.2],[-33.9,-58.4],[-36.9,-56.8],[-38.2,-57.7],[-38.8,-62.3],[-40.7,-62.1],[-41.1,-65.1],[-42.1,-65],[-42.6,-63.5],[-46.3,-67.6],[-47.2,-65.6],[-48.1,-66],[-50.7,-69.1],[-52.3,-68.2],[-52.9,-70.8],[-53.9,-71.4],[-52.3,-74.9],[-48.7,-75.6],[-46.9,-74.1],[-46.6,-75.6],[-44.1,-74.4],[-44.5,-73.2],[-42.4,-72.7],[-42.1,-73.4],[-43.4,-73.7],[-43.2,-74.3],[-39.3,-73.2],[-37.2,-73.6],[-32.4,-71.4],[-19.8,-70.2],[-18.3,-70.4],[-14.6,-76],[-8.4,-79],[-6.1,-81.2],[-4.7,-81.4],[-2.7,-79.8],[-2.2,-81],[-1.1,-80.9],[3.8,-77.1],[8.3,-78.2],[8.9,-79.6],[7.2,-80.9],[9.9,-85.7],[11.1,-85.7],[13.3,-87.5],[14.1,-91.7],[16.2,-94.7],[15.7,-96.6],[18.3,-103.5],[19.9,-105.5],[22.8,-106],[28.5,-111.8],[31.2,-113.1],[31.8,-114.8],[30.2,-114.7],[23.2,-109.4],[22.8,-110],[24.7,-112.2],[26,-112.3],[27.7,-115.1],[28.6,-114.2],[33,-117.3],[34.6,-120.6],[40.3,-124.4],[45.5,-123.9],[48.2,-124.7],[48,-123.1],[47.1,-122.6],[49,-122.8],[50.8,-127.4],[52.3,-127.9],[58.1,-134.1],[60.9,-147.1],[59.2,-151.7],[61.3,-150.6],[59.4,-154],[58.9,-153.3],[58.1,-154.2],[56,-158.4],[54.4,-164.8],[57,-158.7],[58.9,-157],[58.7,-162],[59.6,-161.9],[59.8,-163.8],[61.5,-166.1],[63.1,-164.6],[63.8,-160.8],[64.4,-161.5],[64.8,-160.8],[64.4,-165],[65.7,-168.1],[66.6,-164.5],[66.1,-161.7],[68.4,-166.8],[71.4,-156.6],[68.9,-136.5],[70.5,-128.1],[69.5,-125.8],[70.2,-124.4],[69.4,-124.3],[69.8,-121.5],[68.4,-113.9],[67.9,-115.3],[67.4,-108.9],[67.9,-107.8],[68.3,-108.8],[68.7,-108.2],[68.8,-106.2],[67.6,-101.5],[67.8,-98.4],[68.6,-97.7],[68.2,-96.1],[67.3,-96.1],[69.1,-94.2],[70.1,-96.5],[71.2,-96.4],[71.9,-95.2],[70.2,-91.5],[69.7,-92.4],[69.5,-90.5]],
                [[73.1,-114.2],[72.7,-114.7],[73,-112.4],[72.5,-111.1],[73,-109.9],[72.6,-109],[71.7,-108.2],[72.1,-107.7],[73.1,-108.4],[73.1,-106.5],[72.7,-105.4],[71,-104.5],[70,-101],[69.6,-101.1],[69.5,-102.7],[69.1,-102.1],[68.8,-102.4],[69.2,-106],[68.5,-113.3],[69,-113.9],[69.2,-116.1],[70,-117.3],[70.4,-112.4],[70.5,-117.9],[70.9,-118.4],[71.3,-116.1],[71.6,-119.4],[72.7,-117.9],[73.3,-115.2],[73.1,-114.2]],
                [[73.4,-104.5],[72.8,-105.4],[73.5,-106.9],[73.6,-106.6],[73.6,-105.3],[73.4,-104.5]],
                [[73.1,-76.3],[72.8,-76.3],[72.9,-77.3],[72.9,-78.4],[72.7,-79.5],[72.8,-79.8],[73.3,-80.9],[73.7,-80.8],[73.8,-80.4],[73.7,-78.1],[73.1,-76.3]],
                [[73.2,-86.6],[72.5,-85.8],[73.3,-84.9],[73.8,-82.3],[72.7,-80.6],[72.1,-80.7],[72.7,-77.8],[71.8,-74.2],[71.3,-74.1],[71.6,-72.2],[70.9,-71.2],[70.1,-67.9],[69.2,-67],[68.7,-68.8],[67.8,-64.9],[66.9,-63.4],[66.9,-61.9],[66.2,-62.2],[65,-63.9],[66.4,-66.7],[66.3,-68],[65.7,-68.1],[64.4,-65.3],[63.4,-64.7],[62.7,-65],[63.7,-68.8],[62.3,-66.3],[61.9,-66.2],[62.9,-71],[63.4,-72.2],[63.7,-71.9],[64.7,-74.8],[64.4,-74.8],[64.2,-77.7],[64.6,-78.6],[65.3,-77.9],[65.5,-74],[65.8,-74.3],[67.3,-72.7],[67.7,-72.9],[68.6,-74.8],[68.9,-76.9],[69.1,-76.2],[69.8,-77.3],[69.8,-78.2],[70.2,-79],[69.7,-81.3],[70,-84.9],[70.4,-88.7],[70.8,-89.5],[71.2,-88.5],[71.2,-89.9],[72.2,-90.2],[73.1,-89.4],[73.5,-88.4],[73.8,-85.8],[73.2,-86.6]],
                [[73.8,-100.4],[73.6,-99.2],[73.8,-97.4],[73.5,-97.1],[73,-98.1],[72.6,-96.5],[71.7,-96.7],[71.3,-98.4],[71.4,-99.3],[72.5,-102.5],[72.8,-102.5],[72.7,-100.4],[73.4,-101.5],[73.8,-100.4]],
                [[73.2,143.6],[73.2,142.1],[73.3,140],[73.4,139.9],[73.8,140.8],[73.9,142.1],[73.5,143.5],[73.2,143.6]],
                [[72.8,-93.2],[72,-94.3],[72.1,-95.4],[72.9,-96],[73.4,-96],[73.9,-95.5],[74.1,-94.5],[74.1,-92.4],[73.9,-90.5],[73,-92],[72.8,-93.2]],
                [[71.4,-120.5],[70.9,-123.1],[71.3,-123.6],[71.9,-125.9],[73.7,-123.9],[74.3,-124.9],[74.4,-121.5],[74.2,-120.1],[74.2,-117.6],[73.5,-115.5],[72.5,-119.2],[71.8,-120.5],[71.4,-120.5]],
                [[75.1,150.7],[74.7,149.6],[74.8,148],[75.2,146.1],[75.5,146.4],[75.3,148.2],[75.1,150.7]],
                [[75,-93.6],[74.6,-94.2],[74.7,-95.6],[74.9,-96.8],[75.4,-96.3],[75.6,-94.9],[75.3,-94],[75,-93.6]],
                [[75.6,145.1],[74.8,144.3],[74.8,140.6],[74.6,139],[75.3,137],[75.9,137.5],[76.1,138.8],[76.1,141.5],[75.6,145.1]],
                [[76.7,-98.5],[76.3,-97.7],[75.7,-97.7],[75,-98.2],[74.9,-99.8],[75.1,-100.9],[75.6,-100.9],[75.6,-102.5],[76.3,-102.6],[76.3,-101.5],[76.6,-100],[76.6,-98.6],[76.7,-98.5]],
                [[76.2,-108.2],[75.8,-107.8],[76,-106.9],[76,-105.9],[75.5,-105.7],[75,-106.3],[74.9,-109.7],[74.4,-112.2],[74.4,-113.7],[74.7,-113.9],[75.2,-111.8],[75,-116.3],[75.2,-117.7],[76.2,-116.3],[76.5,-115.4],[76.1,-112.6],[75.5,-110.8],[75.5,-109.1],[76.4,-110.5],[76.8,-109.6],[76.7,-108.5],[76.2,-108.2]],
                [[70.7,57.5],[70.8,53.7],[71.2,53.4],[71.5,51.6],[72,51.5],[72.2,52.5],[72.8,52.4],[73.6,54.4],[73.7,53.5],[74.6,55.9],[75.1,55.6],[76.3,61.2],[76.9,68.2],[76.5,68.9],[75.3,61.6],[74.3,58.5],[72.4,55.4],[71.5,55.6],[70.7,57.5]],
                [[77.1,-94.7],[76.8,-93.6],[76.8,-91.6],[76.4,-90.7],[76.1,-91],[75.6,-89.2],[75.5,-86.4],[75.8,-82.8],[75.7,-81.1],[75.3,-80.1],[74.9,-79.8],[74.4,-81.9],[74.6,-83.2],[74.4,-88.2],[74.8,-92.4],[75.4,-92.8],[75.9,-92.9],[76.3,-93.9],[76.4,-96],[76.8,-97.1],[77.2,-96.7],[77.1,-94.7]],
                [[77.6,-116.2],[76.9,-116.3],[76.5,-117.1],[76.5,-118],[75.9,-121.5],[76.1,-122.9],[76.9,-121.2],[77.5,-119.1],[77.5,-117.6],[77.6,-116.2]],
                [[77,107],[75.8,114.1],[74.2,109.4],[73.1,119],[73.6,127],[70.8,131.3],[71.8,132.3],[71.5,139.9],[72.4,139.1],[72.8,140.5],[72.2,149.5],[70.8,153],[70.9,159],[69.4,160.9],[69.6,167.8],[68.7,169.6],[69,170.8],[69.7,170],[70.1,170.5],[69.9,175.7],[69,180],[65,180],[64.6,177.4],[63,179.4],[62.3,179.2],[61.7,173.7],[59.9,170.3],[60.6,168.9],[59.9,163.5],[58.2,162],[57.6,163.2],[56.2,163.1],[56.1,162.1],[54.9,162.1],[53,158.5],[51,156.8],[55.4,155.4],[56.8,155.9],[61.1,163.7],[62.6,164.5],[60.5,160.1],[61.8,159.3],[61.4,156.7],[59.8,154.2],[59.1,155],[58.8,151.3],[59.5,151.3],[59.7,149.8],[59,142.2],[54.7,135.1],[53.8,138.2],[54.2,139.9],[52.2,141.4],[48.4,140.1],[45.1,136.9],[42.8,133.5],[43.3,132.3],[42.6,130.9],[39.8,127.5],[36.8,129.5],[35.1,129.1],[34.4,126.5],[36.7,126.1],[36.9,126.9],[38.1,124.7],[39.6,125.3],[38.9,121.1],[40.4,122.2],[40.9,121.6],[39.2,118],[38.7,117.5],[37.4,118.9],[37.5,122.4],[34.9,119.2],[31.7,121.9],[28.2,121.7],[24.5,118.7],[22.8,115.9],[21.4,110.8],[20.3,110.4],[21.4,109.9],[21.6,108.1],[19.8,105.9],[18,106.4],[15.3,108.9],[11.7,109.2],[8.6,105.2],[9.9,105.1],[13.4,100.1],[9.2,99.2],[4.9,103.4],[1.3,104.2],[2.8,101.4],[6.5,100.1],[8.4,98.5],[7.8,98.3],[11.4,98.8],[16.9,97.2],[15.7,95.4],[16,94.2],[19.7,93.7],[22.8,91.4],[22.8,90.5],[21.8,90.3],[21.5,87],[20.7,87],[16.6,82.2],[15.9,80.3],[10.4,79.9],[8,77.5],[16,73.5],[21.4,72.6],[20.9,70.5],[25.4,66.4],[25.7,57.4],[27,57],[26.8,53.5],[27.9,51.5],[30.1,50.1],[30,48],[24.8,50.8],[26,51],[25.8,51.6],[24,51.8],[24.1,54],[26.4,56.4],[24.2,56.8],[22.3,59.8],[20.2,57.8],[18.9,57.7],[17.2,55.3],[14,48.7],[12.6,43.5],[17.5,42.3],[21.3,39.1],[23.7,38.5],[28.1,34.6],[29.4,35],[27.6,33.9],[29.9,32.4],[23.1,35.5],[22,36.9],[18.6,37.5],[15.9,39.3],[12.7,43.1],[11.7,42.7],[10.4,44.6],[12,51.1],[10.6,51],[5.3,48.6],[-2.6,40.3],[-4.7,39.2],[-5.9,38.7],[-10.8,40.5],[-14.7,40.8],[-16.7,39.5],[-19.8,34.8],[-24.1,35.5],[-25.7,32.6],[-28.8,32.2],[-32.8,28.2],[-33.9,25.8],[-34.8,20.1],[-34.1,18.4],[-31.7,18.2],[-27.1,15.2],[-22.1,14.3],[-18.1,11.8],[-15.8,11.8],[-10.7,13.7],[-5,11.9],[-1.1,8.8],[3.1,9.8],[4.8,8.5],[4.3,5.9],[6.3,4.3],[4.7,-2],[4.8,-9],[7.3,-12.4],[12.4,-16.7],[14.7,-17.6],[18.1,-16.1],[21.9,-17],[26.3,-14.4],[29.9,-9.6],[32.6,-9.3],[34.1,-6.9],[35.8,-5.9],[35.2,-2.2],[36.6,1.5],[37.4,9.5],[36.9,11.1],[33.8,10.3],[30.3,19.1],[31,20.1],[32.2,20.1],[32.8,21.5],[30.9,28.9],[31.6,31],[31,33.8],[34.6,36],[36.7,36.2],[36.1,29.7],[36.7,27.6],[39.5,26.2],[41.2,29.2],[42,33.5],[40.9,38.3],[41,40.4],[42,41.7],[45.2,36.7],[47.3,39.1],[46.3,35],[45.1,36.3],[44.4,33.9],[45.3,32.5],[45.9,33.6],[46.6,30.7],[42.6,27.7],[41.1,28.8],[40.2,26.4],[40.9,25.4],[40.7,23.7],[40.1,24.4],[40.3,22.6],[37.7,24],[37.9,23.1],[36.4,23.2],[36.4,22.5],[40.3,19.4],[41.9,19.4],[45.7,13.1],[45.4,12.3],[44.1,12.6],[40.2,18.5],[40.4,16.9],[39.8,16.4],[38.9,17.1],[38,16.1],[40,15.4],[44.4,8.9],[43.1,6.5],[43.1,3.1],[41.9,3],[41,0.8],[39.3,-0.3],[38.7,0.1],[36.7,-2.1],[35.9,-5.4],[36.9,-6.5],[36.9,-8.9],[43,-9.4],[44,-1.4],[46,-1.2],[48.7,-4.6],[48.6,-1.6],[49.8,-1.9],[49.3,-1],[50.1,1.3],[53.1,4.7],[53.5,8.1],[54,8.8],[55.5,8.1],[57.1,8.5],[57.7,10.6],[56.5,10.9],[55.5,9.7],[54,10.9],[54.5,12.5],[53.8,14.1],[54.9,17.6],[54.4,19.7],[55.2,21.3],[57.4,21.6],[57,24.1],[58.4,24.4],[59.2,23.3],[60,29.1],[59.8,22.9],[60.7,21.3],[63.2,21.5],[65.1,25.4],[66,23.9],[65.7,22.2],[64.4,21.4],[62.7,17.8],[61.3,17.1],[60.1,18.8],[58.7,16.8],[56.1,15.9],[55.4,12.9],[59.5,10.4],[58.3,8.4],[58.6,5.7],[62,5],[64.5,10.5],[68.6,16.4],[71,24.5],[71.2,28.2],[70.5,31.3],[70.2,30],[69.6,31.1],[69.1,36.5],[67.5,41.1],[66.8,41.1],[66,38.4],[66.6,33.2],[65.9,34.8],[64.4,34.9],[63.8,37],[64.8,36.5],[65.1,37.2],[64.5,39.6],[64.8,40.4],[65.5,39.8],[66.5,42.1],[66.1,43.9],[66.8,44.5],[68.6,43.5],[68.3,46.3],[67.7,46.8],[67.6,45.6],[66.7,46.3],[68.9,53.7],[68.8,54.5],[68.2,53.5],[68.9,58.8],[68.3,59.9],[68.9,61.1],[69.5,60],[69.9,60.6],[68.1,68.5],[68.6,69.2],[69.5,66.9],[71,66.7],[72.8,69.2],[72.8,72.6],[71.4,71.8],[70.4,72.8],[69,72.6],[68.4,73.7],[66.3,71.3],[66.2,72.4],[67.8,75.1],[69,74.9],[69.6,73.6],[70.6,74.4],[71.4,73.1],[72.1,74.9],[72.8,74.7],[72.3,75.7],[71.3,75.3],[72.3,77.6],[71.8,81.5],[73.6,80.5],[73.9,86.8],[74.5,86],[75.1,87.2],[77.4,106.1],[77.1,104.7],[77,107]],
                [[77.5,-93.8],[77.5,-94.3],[77.6,-96.2],[77.8,-96.4],[77.8,-94.4],[77.6,-93.7],[77.5,-93.8]],
                [[77.7,-110.2],[77.4,-112.1],[77.7,-113.5],[78.1,-112.7],[78.2,-111.3],[78,-109.9],[77.7,-110.2]],
                [[77.9,24.7],[77.4,22.5],[77.7,20.7],[77.9,21.4],[78.3,20.8],[78.5,22.9],[78.1,23.3],[77.9,24.7]],
                [[78.6,-109.7],[78.4,-110.9],[78.4,-112.5],[78.6,-112.5],[78.8,-111.5],[78.8,-111],[78.6,-109.7]],
                [[78.1,-95.8],[77.9,-97.3],[78.1,-98.1],[78.5,-98.6],[78.9,-98.6],[78.8,-97.3],[78.8,-96.8],[78.4,-95.6],[78.1,-95.8]],
                [[78.3,-100.1],[77.9,-99.7],[78.3,-102.9],[78.4,-105.2],[78.7,-104.2],[78.9,-105.4],[79.3,-105.5],[79.2,-103.5],[78.8,-100.8],[78.3,-100.1]],
                [[78.3,105.1],[77.9,99.4],[79.2,101.3],[79.3,102.8],[78.7,105.4],[78.3,105.1]],
                [[79.7,18.3],[79,21.5],[78.6,19],[77.8,18.5],[77.6,17.6],[76.8,17.1],[76.8,15.9],[77.4,13.8],[77.7,14.7],[78,13.2],[78.9,11.2],[79.7,10.4],[80,13.2],[79.7,13.7],[79.7,15.1],[80,15.5],[80.1,17],[79.7,18.3]],
                [[80.4,25.4],[80.1,27.4],[79.5,25.9],[79.4,23],[79.6,20.1],[79.8,19.9],[79.9,18.5],[80.3,17.4],[80.6,20.5],[80.4,21.9],[80.7,22.9],[80.4,25.4]],
                [[80.5,51.1],[80.3,48.9],[80,47.6],[80.2,46.5],[80.6,47.1],[80.6,44.8],[80.8,48.3],[80.5,48.5],[80.8,49.1],[80.9,50],[80.7,51.5],[80.5,51.1]],
                [[78.9,99.9],[78.8,97.8],[79,95],[79.4,93.3],[80.1,92.5],[80.3,91.2],[81,93.8],[81.3,95.9],[79.8,100.2],[78.9,99.9]],
                [[79.7,-87],[79.3,-85.8],[79,-87.2],[78.3,-89],[78.3,-92.9],[78.8,-94],[79.1,-93.9],[79.4,-93.1],[79.4,-95],[79.7,-96.1],[80.2,-96.7],[80.9,-95.3],[81,-94.3],[81.2,-94.7],[81.3,-92.4],[80.7,-91.1],[80.3,-87.8],[79.7,-87]],
                [[83.1,-68.5],[82.6,-61.8],[81.9,-64.3],[81.5,-67.7],[81.5,-65.5],[80.6,-69.5],[79.8,-71.2],[79.3,-76.9],[79.2,-75.5],[79,-76.2],[78.5,-75.4],[77.2,-79.8],[76.8,-77.9],[76.2,-80.6],[76.5,-83.2],[76.3,-86.1],[76.5,-89.5],[77,-89.6],[77.2,-87.8],[77.9,-88.3],[77.5,-85],[78.2,-86.3],[78.4,-88],[79.3,-85.1],[79.7,-86.5],[80.3,-86.9],[80.1,-83.4],[80.5,-81.8],[80.5,-87.6],[81.6,-91.4],[81.9,-91.6],[82.3,-87],[82.7,-85.5],[82.3,-83.2],[82.9,-82.4],[83,-81.1],[83.2,-70.7],[83.1,-68.5]],
                [[83.5,-27.1],[82.7,-20.8],[82.2,-31.9],[82.1,-22.9],[81.7,-22.1],[81.2,-23.2],[81.9,-15.8],[81.3,-12.2],[80.2,-20],[80.1,-17.7],[78.8,-19.7],[77.6,-19.7],[77,-18.5],[76.6,-21.7],[76.1,-19.8],[75.2,-19.6],[75.2,-20.7],[74.3,-19.4],[74.2,-21.6],[73.8,-20.4],[73.5,-20.8],[73.3,-23.6],[72.2,-22.3],[72.3,-24.8],[71.5,-22.1],[70.7,-21.8],[70.5,-23.5],[71.4,-25.5],[70.8,-25.2],[70.2,-26.4],[70.1,-22.3],[68.5,-27.7],[68.1,-31.8],[66.7,-34.2],[65.5,-39.8],[63.5,-41.2],[62.7,-42.8],[61.9,-42.4],[60.1,-43.4],[60.9,-48.3],[63.6,-51.6],[65.2,-52.3],[66.1,-53.7],[66.8,-53.3],[67.2,-54],[68.4,-53],[68.7,-51.5],[69.9,-50.9],[69.3,-53.5],[69.6,-54.7],[70.8,-54.4],[70.6,-51.4],[71.7,-55.8],[72.6,-54.7],[75.5,-58.6],[76.1,-61.3],[76.1,-68.5],[77,-71.4],[77.4,-66.8],[78,-73.3],[78.4,-73.2],[79.4,-65.7],[79.8,-65.3],[80.1,-68],[81.3,-62.2],[81.8,-62.7],[81.9,-53],[82.4,-50.4],[81.7,-44.5],[82.2,-46.9],[82.6,-46.8],[83.6,-35.1],[83.5,-27.1]],
              ];
              const SA_POLY=[[-28.6,16.3],[-28.1,16.8],[-28.4,17.2],[-28.8,17.4],[-29,18.5],[-29,19],[-28.5,19.9],[-24.8,19.9],[-24.9,20.2],[-25.9,20.8],[-26.5,20.7],[-26.8,20.9],[-26.7,21.6],[-26,22.6],[-25.5,22.8],[-25.3,23.3],[-25.4,23.7],[-25.7,24.2],[-25.7,25],[-25.5,25.7],[-24.7,25.9],[-24.6,26.5],[-24.2,26.8],[-23.6,27.1],[-22.8,28],[-22.1,29.4],[-22.1,29.8],[-22.3,30.3],[-22.2,30.7],[-22.3,31.2],[-24.4,31.9],[-25.8,31.8],[-25.7,31],[-26.4,30.7],[-26.7,30.7],[-27.3,31.3],[-27.2,31.9],[-26.7,32.1],[-26.7,32.8],[-28.3,32.5],[-28.8,32.2],[-29.4,31.3],[-31.1,30.1],[-32.8,28.2],[-33.2,27.5],[-33.6,26.4],[-33.7,25.9],[-33.9,25.8],[-33.8,25.2],[-34,24.7],[-33.8,23.6],[-33.9,22.6],[-34.3,21.5],[-34.4,20.7],[-34.8,20.1],[-34.8,19.6],[-34.5,19.2],[-34.4,18.9],[-34,18.4],[-34.1,18.4],[-33.9,18.2],[-33.3,18.3],[-32.6,17.9],[-32.4,18.2],[-31.7,18.2],[-29.9,17.1],[-28.6,16.3]];
              const currentMonth=new Date().toISOString().slice(0,7);
              // Account creation date per user from users table (created_at = when account was registered)
              const firstLogin={};
              users.forEach(u=>{if(u.username&&u.created_at)firstLogin[u.username]=u.created_at;});
              // Build country-level data. CTY_LL/PROV_LL/BBOX above are curated positions kept for
              // markets we already know; any country not in those tables gets its pin computed as
              // the centroid of its users' actual stored lat/lon — so a brand-new country "just
              // works" on first login, with no code changes needed.
              const seenU=new Set();
              const seenUC=new Set();
              const ctData={};
              loginLogs.filter(l=>l.user_role!=="admin"&&l.user_role!=="demo").forEach(l=>{
                seenU.add(l.username);
                const cn=stripFlag(l.country)||"Unknown";
                const ucKey=`${l.username}|${cn}`;
                if(seenUC.has(ucKey))return;
                seenUC.add(ucKey);
                if(!ctData[cn])ctData[cn]={count:0,users:[],provinces:{},newCount:0,oldCount:0,latSum:0,lonSum:0,llCount:0,latMin:null,latMax:null,lonMin:null,lonMax:null};
                const d=ctData[cn];
                d.count++;
                d.users.push(l.username);
                const provName=l.province||CITY_PROVINCE[l.city]||"";
                if(provName){
                  if(!d.provinces[provName])d.provinces[provName]={count:0,latSum:0,lonSum:0,llCount:0};
                  d.provinces[provName].count++;
                }
                if(l.lat!=null&&l.lon!=null){
                  const la=+l.lat,lo=+l.lon;
                  d.latSum+=la;d.lonSum+=lo;d.llCount++;
                  d.latMin=d.latMin===null?la:Math.min(d.latMin,la);
                  d.latMax=d.latMax===null?la:Math.max(d.latMax,la);
                  d.lonMin=d.lonMin===null?lo:Math.min(d.lonMin,lo);
                  d.lonMax=d.lonMax===null?lo:Math.max(d.lonMax,lo);
                  if(provName){const pd=d.provinces[provName];pd.latSum+=la;pd.lonSum+=lo;pd.llCount++;}
                }
                const fd=firstLogin[l.username]||"";
                if(fd.startsWith(currentMonth))d.newCount++; else d.oldCount++;
              });
              Object.entries(ctData).forEach(([cn,d])=>{
                d.ll=CTY_LL[cn]||(d.llCount>0?[d.latSum/d.llCount,d.lonSum/d.llCount]:null);
                d.bbox=BBOX[cn]||(d.llCount>0?[d.latMin,d.latMax,d.lonMin,d.lonMax]:null);
              });
              const ctPins=Object.entries(ctData).filter(([,d])=>d.ll).map(([cn,d])=>({country:cn,...d}));
              const maxCt=ctPins.reduce((m,p)=>Math.max(m,p.count),1);
              const sc=selectedMapCountry;
              const scd=sc?ctData[sc]:null;
              const getVB=cn=>{
                const b=ctData[cn]?.bbox;
                if(b&&b[0]!=null){const padT=4,padB=14,padL=12,padR=5,x=mX(b[2]-padL),y=mY(b[1]+padT),w=mX(b[3]+padR)-x,h=mY(b[0]-padB)-y;return`${x.toFixed(1)} ${y.toFixed(1)} ${Math.max(w,60).toFixed(1)} ${Math.max(h,40).toFixed(1)}`;}
                const ll=ctData[cn]?.ll;if(!ll)return`0 0 ${MW} ${MH}`;
                const vbW=MW/4,vbH=MH/4;return`${(mX(ll[1])-vbW/2).toFixed(1)} ${(mY(ll[0])-vbH/2).toFixed(1)} ${vbW} ${vbH}`;
              };
              const dtCfg={"Android":{icon:"🤖",color:"#4ade80"},"Apple iOS":{icon:"🍎",color:"#a78bfa"},"Desktop":{icon:"🖥",color:"#60a5fa"},"Other Mobile":{icon:"📱",color:"#ff9a5c"}};
              const SVG_DEFS=(
                <defs>
                  <radialGradient id="oceanGrad" cx="50%" cy="50%" r="70%"><stop offset="0%" stopColor="#0f2744"/><stop offset="100%" stopColor="#060e1a"/></radialGradient>
                  <filter id="pinGlow" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="4" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
                  <filter id="saGlow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
                </defs>
              );
              const MapBase=({viewBox:vb,children,sw=1})=>(
                <svg viewBox={vb||`0 0 ${MW} ${MH}`} style={{width:"100%",height:"auto",display:"block"}}>
                  {SVG_DEFS}
                  <rect width={MW} height={MH} fill="url(#oceanGrad)"/>
                  {[-60,-30,0,30,60].map(lat=>(<line key={`g${lat}`} x1={0} y1={mY(lat).toFixed(1)} x2={MW} y2={mY(lat).toFixed(1)} stroke="#1a3050" strokeWidth={lat===0?1:0.4} strokeDasharray={lat===0?"":"4,8"}/>))}
                  {[-120,-60,0,60,120].map(lon=>(<line key={`g${lon}`} x1={mX(lon).toFixed(1)} y1={0} x2={mX(lon).toFixed(1)} y2={MH} stroke="#1a3050" strokeWidth={0.4} strokeDasharray="4,8"/>))}
                  {LAND.map((pts,i)=>(<polygon key={i} points={poly(pts)} fill="#1e4535" stroke="#2d6648" strokeWidth={0.7*sw} strokeLinejoin="round"/>))}
                  <polygon points={poly(SA_POLY)} fill="#1a6640" stroke="#4ade80" strokeWidth={1*sw} filter={sw<1?undefined:"url(#saGlow)"} strokeLinejoin="round"/>
                  {children}
                </svg>
              );
              return(
                <div className="card" style={{overflow:"hidden",marginBottom:16,padding:0}}>
                  {/* ── Header ── */}
                  <div style={{padding:"12px 18px 8px",display:"flex",justifyContent:"space-between",alignItems:"center",background:"#080f1a",borderBottom:"1px solid #0f1e2e"}}>
                    <div style={{display:"flex",alignItems:"center",gap:10}}>
                      {sc&&<button className="btn btn-ghost" style={{fontSize:12,padding:"4px 10px"}} onClick={()=>{setSelectedMapCountry(null);setSelectedMapProvince(null);setSelectedMapCity(null);}}>← World</button>}
                      {sc&&selectedMapProvince&&<button className="btn btn-ghost" style={{fontSize:12,padding:"4px 10px"}} onClick={()=>{setSelectedMapProvince(null);setSelectedMapCity(null);}}>← {sc}</button>}
                      {sc&&selectedMapProvince&&selectedMapCity&&<button className="btn btn-ghost" style={{fontSize:12,padding:"4px 10px"}} onClick={()=>setSelectedMapCity(null)}>← {selectedMapProvince}</button>}
                      <span style={{fontWeight:700,fontSize:14,color:"#e2e8f0"}}>{selectedMapCity?`🏙 ${selectedMapCity}`:selectedMapProvince?`📍 ${selectedMapProvince}`:sc?`🗺 ${sc}`:"🌍 Global User Map"}</span>
                    </div>
                    <span style={{fontSize:12,color:"#64748b"}}>{seenU.size} user{seenU.size!==1?"s":""} · {Object.keys(ctData).length} countr{Object.keys(ctData).length!==1?"ies":"y"}</span>
                  </div>

                  {!sc?(
                    /* ══ LEVEL 1: World Map ══ */
                    <>
                      <MapBase>
                        {ctPins.map((p,i)=>{
                          const r=Math.max(11,9+Math.sqrt(p.count/maxCt)*16);
                          const cx=+mX(p.ll[1]).toFixed(1), cy=+mY(p.ll[0]).toFixed(1);
                          const lbl=p.country; const lblW=lbl.length*5.2+14;
                          return(
                            <g key={i} transform={`translate(${cx},${cy})`} onClick={()=>setSelectedMapCountry(p.country)} style={{cursor:"pointer"}}>
                              <title>Click to explore {p.country}</title>
                              <circle r={r+10} fill="rgba(251,191,36,0.05)"/>
                              <circle r={r+4} fill="rgba(251,191,36,0.13)"/>
                              <circle r={r} fill="#d97706" stroke="#fef08a" strokeWidth={1.5} filter="url(#pinGlow)"/>
                              <text textAnchor="middle" dominantBaseline="central" fill="white" fontSize={p.count>9?r*0.72:r*0.85} fontWeight="700" fontFamily="DM Mono,monospace">{p.count}</text>
                              <rect x={-lblW/2} y={r+4} width={lblW} height={14} rx={4} fill="rgba(8,15,26,0.9)" stroke="rgba(251,191,36,0.25)" strokeWidth={0.7}/>
                              <text y={r+13} textAnchor="middle" fill="#fbbf24" fontSize={8.5} fontWeight="600">{lbl}</text>
                            </g>
                          );
                        })}
                        {ctPins.length===0&&<text x={MW/2} y={MH/2} textAnchor="middle" fill="#334155" fontSize={13}>No location data found</text>}
                      </MapBase>
                      <div style={{padding:"10px 18px 12px",display:"flex",gap:10,flexWrap:"wrap",borderTop:"1px solid #0f1e2e",background:"#080f1a"}}>
                        {ctPins.sort((a,b)=>b.count-a.count).map((p,i)=>(
                          <span key={i} onClick={()=>setSelectedMapCountry(p.country)} style={{fontSize:12,color:"#94a3b8",display:"flex",alignItems:"center",gap:5,cursor:"pointer",padding:"3px 10px",borderRadius:6,background:"#0f1e2e",border:"1px solid #1a3050"}}>
                            <span style={{background:"#d97706",color:"white",borderRadius:"50%",width:17,height:17,display:"inline-flex",alignItems:"center",justifyContent:"center",fontSize:9,fontWeight:700}}>{p.count}</span>
                            {p.country}
                          </span>
                        ))}
                      </div>
                    </>
                  ):(selectedMapProvince?(()=>{
                    /* ══ LEVEL 3: Province / City Detail ══ */
                    const provLogs=loginLogs.filter(l=>l.user_role!=="admin"&&l.user_role!=="demo"&&(l.province||CITY_PROVINCE[l.city])===selectedMapProvince);
                    const cityMap=provLogs.reduce((a,l)=>{const c=l.city||"Unknown";if(!a[c])a[c]={count:0,users:[]};if(!a[c].users.includes(l.username)){a[c].count++;a[c].users.push(l.username);}return a;},{});
                    const cities=Object.entries(cityMap).sort((a,b)=>b[1].count-a[1].count);
                    const maxC=cities[0]?.[1].count||1;
                    // City pins: centroid of each city's logged lat/lon (cities with no coordinates stay in the list only).
                    const cityAcc={};
                    provLogs.forEach(l=>{ if(l.lat==null||l.lon==null)return; const c=l.city||"Unknown"; const a=cityAcc[c]||(cityAcc[c]={la:0,lo:0,n:0}); a.la+=+l.lat; a.lo+=+l.lon; a.n++; });
                    // Fallback positions for well-known cities whose log rows carry no lat/lon (e.g. IP lookup returned none).
                    const CITY_LL={"Cape Town":[-33.92,18.42],"Johannesburg":[-26.20,28.05],"Pretoria":[-25.75,28.19],"Durban":[-29.86,31.02],"Gqeberha":[-33.96,25.60],"Port Elizabeth":[-33.96,25.60],"Bloemfontein":[-29.12,26.21],"Polokwane":[-23.90,29.45],"East London":[-33.02,27.91],"Kimberley":[-28.74,24.77],"Nelspruit":[-25.47,30.97],"Mbombela":[-25.47,30.97],"Stellenbosch":[-33.93,18.86],"Paarl":[-33.73,18.97],"George":[-33.96,22.46],"Harare":[-17.83,31.05],"Bulawayo":[-20.15,28.58],"Lusaka":[-15.39,28.32]};
                    const cityPins=cities.map(([city,d])=>{const a=cityAcc[city]; const f=CITY_LL[city]; return a?{city,count:d.count,x:mX(a.lo/a.n),y:mY(a.la/a.n)}:(f?{city,count:d.count,x:mX(f[1]),y:mY(f[0])}:null);}).filter(Boolean);
                    const provCenter=PROV_LL[selectedMapProvince];
                    // (pinGroups is filled in below once pinR is known)
                    let pinGroups=[];
                    const provZoomNow=provMapZoom.prov===selectedMapProvince?provMapZoom.z:1;
                    const pinPts=cityPins.length?cityPins:(provCenter?[{x:mX(provCenter[1]),y:mY(provCenter[0])}]:[]);
                    let provVB=`0 0 ${MW} ${MH}`, pinR=1, provSw=1, vbX=0, vbW=MW;
                    if(pinPts.length){
                      const xs=pinPts.map(p=>p.x),ys=pinPts.map(p=>p.y);
                      const cx=(Math.min(...xs)+Math.max(...xs))/2, cy=(Math.min(...ys)+Math.max(...ys))/2;
                      const zoom=provMapZoom.prov===selectedMapProvince?provMapZoom.z:1;
                      const w0=Math.max((Math.max(...xs)-Math.min(...xs))*1.7,16);
                      const w=Math.max(w0/zoom,1.5), h=w*0.62;
                      // Zooming in drifts the view from the middle of all cities toward the busiest one, so the cluster stays on screen.
                      const top=[...cityPins].sort((a,b)=>b.count-a.count)[0]||pinPts[0];
                      const t=Math.min(1,(zoom-1)/1.5);
                      const fx=cx+(top.x-cx)*t, fy=cy+(top.y-cy)*t;
                      provVB=`${(fx-w/2).toFixed(2)} ${(fy-h/2).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}`; vbX=fx-w/2; vbW=w;
                      pinR=Math.max(0.04,w*0.011); provSw=Math.min(1,w/90);
                    }
                    // Merge pins that would overlap at this zoom into one grouped pin (centroid, summed count).
                    [...cityPins].sort((a,b)=>b.count-a.count).forEach(p=>{
                      const g=pinGroups.find(g=>Math.hypot(g.x-p.x,g.y-p.y)<pinR*3.2);
                      if(g){ g.x=(g.x*g.cities.length+p.x)/(g.cities.length+1); g.y=(g.y*g.cities.length+p.y)/(g.cities.length+1); g.cities.push(p); g.count+=p.count; }
                      else pinGroups.push({x:p.x,y:p.y,count:p.count,cities:[p]});
                    });
                    if(selectedMapCity){
                      const cityUsers=Object.values(provLogs.filter(l=>l.city===selectedMapCity||(selectedMapCity==="Unknown"&&!l.city)).reduce((a,l)=>{if(!a[l.username]||l.created_at>a[l.username].created_at)a[l.username]=l;return a;},{})).sort((a,b)=>(b.created_at||"").localeCompare(a.created_at||""));
                      return(
                        <div style={{background:"#080f1a",overflowY:"auto",maxHeight:420}}>
                          {cityUsers.map((l,i)=>{
                            const dt=l.device_type||(l.device&&/Android/i.test(l.device)?"Android":/iPhone|iPad/i.test(l.device||"")?"Apple iOS":"Desktop");
                            const dc=dtCfg[dt]||{icon:"❓",color:"#94a3b8"};
                            const isNew=(firstLogin[l.username]||"").startsWith(currentMonth);
                            return(
                              <div key={i} style={{display:"flex",alignItems:"center",gap:10,padding:"10px 16px",borderBottom:"1px solid #0a1525"}}>
                                <div style={{width:34,height:34,borderRadius:"50%",background:isNew?"rgba(74,222,128,.2)":"rgba(96,165,250,.15)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:14,fontWeight:700,color:isNew?"#4ade80":"#60a5fa",flexShrink:0}}>{(l.username||"?")[0].toUpperCase()}</div>
                                <div style={{flex:1,minWidth:0}}>
                                  <div style={{fontSize:13,fontWeight:600,color:"#e2e8f0",display:"flex",alignItems:"center",gap:6}}>
                                    {l.username}
                                    <span style={{fontSize:9,padding:"1px 5px",borderRadius:3,background:isNew?"rgba(74,222,128,.15)":"rgba(96,165,250,.1)",color:isNew?"#4ade80":"#60a5fa"}}>{isNew?"NEW":"returning"}</span>
                                  </div>
                                  <div style={{fontSize:11,color:"#475569",marginTop:2}}>{fmtD(l.created_at)} · {l.ip_address||"—"}</div>
                                </div>
                                <div style={{fontSize:14,color:dc.color,flexShrink:0}}>{dc.icon}</div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    }
                    return(
                      <div style={{background:"#080f1a"}}>
                        <div style={window.innerWidth<640?{display:"flex",flexDirection:"column"}:{display:"grid",gridTemplateColumns:"1fr 1fr",gap:0}}>
                        {/* Left: zoomed map with one pin per city */}
                        <div style={{position:"relative"}}>
                        <div style={{position:"absolute",top:10,right:10,zIndex:2,display:"flex",flexDirection:"column",gap:4}}>
                          {[["+",()=>Math.min(12,provZoomNow*1.6),"Zoom in"],["−",()=>Math.max(1,provZoomNow/1.6),"Zoom out"],["⟲",()=>1,"Reset zoom"]].map(([lb,next,tt])=>(
                            <button key={lb} title={tt} onClick={()=>setProvMapZoom({prov:selectedMapProvince,z:next()})}
                              style={{width:30,height:30,borderRadius:6,border:"1px solid #1e3a5f",background:"rgba(8,15,26,.85)",color:"#e2e8f0",fontSize:16,fontWeight:700,cursor:"pointer",lineHeight:1}}>{lb}</button>
                          ))}
                        </div>
                        <MapBase viewBox={provVB} sw={provSw}>
                          {pinGroups.map((g,i,all)=>{
                            if(g.cities.length===1){
                              const c=g.cities[0];
                              const clash=all.some(o=>{
                                if(o.cities.length<2||o.cities.length>4)return false;
                                const sd=(o.x-vbX)<vbW/2?1:-1, n=o.cities.length;
                                const x0=sd===1?o.x+pinR*4.7:o.x-pinR*4.7-pinR*14, x1=x0+pinR*14;
                                const y0=o.y-(n-1)/2*pinR*1.9-pinR, y1=o.y+(n-1)/2*pinR*1.9+pinR;
                                const lx0=c.x-pinR*5, lx1=c.x+pinR*5, ly0=c.y+pinR*1.8, ly1=c.y+pinR*3.2;
                                return lx0<x1&&lx1>x0&&ly0<y1&&ly1>y0;
                              });
                              return(
                                <g key={i} transform={`translate(${c.x.toFixed(2)},${c.y.toFixed(2)})`} onClick={()=>setSelectedMapCity(c.city)} style={{cursor:"pointer"}}>
                                  <circle r={pinR} fill="#d97706" stroke="#fef08a" strokeWidth={pinR*0.2}/>
                                  <text textAnchor="middle" dominantBaseline="central" fill="white" fontSize={pinR*1.05} fontWeight="700" fontFamily="DM Mono,monospace">{c.count}</text>
                                  <text y={clash?-pinR*1.9:pinR*2.5} textAnchor="middle" fill="#fbbf24" fontSize={pinR*1.15} fontWeight="600" stroke="#080f1a" strokeWidth={pinR*0.3} paintOrder="stroke">{c.city}</text>
                                </g>
                              );
                            }
                            // Crowded cluster: every city keeps its own true-position dot, and the names fan out to the
                            // side with room (away from the map edge), each tied to its dot by a thin leader line.
                            const side=(g.x-vbX)<vbW/2?1:-1, n=g.cities.length;
                            const ordered=[...g.cities].sort((a,b)=>a.y-b.y);
                            if(n>4){
                              // Big cluster (e.g. Gauteng): split the names into a left and a right column, evenly spaced,
                              // each column ordered top-to-bottom to match its dots so the leader lines barely cross.
                              const byX=[...g.cities].sort((a,b)=>a.x-b.x);
                              const half=Math.ceil(n/2);
                              const cols=[{items:byX.slice(0,half),dir:-1},{items:byX.slice(half),dir:1}];
                              const minX=byX[0].x, maxX=byX[n-1].x;
                              const step=pinR*2.1;
                              return(
                                <g key={i}>
                                  {cols.map(col=>{
                                    const items=[...col.items].sort((a,b)=>a.y-b.y);
                                    const colX=col.dir===-1?minX-pinR*5:maxX+pinR*5;
                                    return items.map((c,j)=>{
                                      const ly=g.y+(j-(items.length-1)/2)*step;
                                      return(
                                        <g key={c.city} onClick={()=>setSelectedMapCity(c.city)} style={{cursor:"pointer"}}>
                                          <line x1={c.x} y1={c.y} x2={colX-col.dir*pinR*0.3} y2={ly} stroke="#fbbf24" strokeWidth={pinR*0.1} opacity={0.55}/>
                                          <circle cx={c.x} cy={c.y} r={pinR*0.45} fill="#d97706" stroke="#fef08a" strokeWidth={pinR*0.12}/>
                                          <text x={colX} y={ly} dominantBaseline="central" textAnchor={col.dir===-1?"end":"start"} fill="#fbbf24" fontSize={pinR*1.05} fontWeight="600" stroke="#080f1a" strokeWidth={pinR*0.28} paintOrder="stroke">{c.city} · {c.count}</text>
                                        </g>
                                      );
                                    });
                                  })}
                                </g>
                              );
                            }
                            return(
                              <g key={i}>
                                {ordered.map((c,j)=>{
                                  const lx=g.x+side*pinR*5, ly=g.y+(j-(n-1)/2)*pinR*1.9;
                                  return(
                                    <g key={c.city} onClick={()=>setSelectedMapCity(c.city)} style={{cursor:"pointer"}}>
                                      <line x1={c.x} y1={c.y} x2={lx-side*pinR*0.3} y2={ly} stroke="#fbbf24" strokeWidth={pinR*0.12} opacity={0.7}/>
                                      <circle cx={c.x} cy={c.y} r={pinR*0.5} fill="#d97706" stroke="#fef08a" strokeWidth={pinR*0.14}/>
                                      <text x={lx} y={ly} dominantBaseline="central" textAnchor={side===1?"start":"end"} fill="#fbbf24" fontSize={pinR*1.15} fontWeight="600" stroke="#080f1a" strokeWidth={pinR*0.3} paintOrder="stroke">{c.city} · {c.count}</text>
                                    </g>
                                  );
                                })}
                              </g>
                            );
                          })}
                          {cityPins.length===0&&provCenter&&(
                            <g transform={`translate(${mX(provCenter[1]).toFixed(1)},${mY(provCenter[0]).toFixed(1)})`}>
                              <circle r={pinR} fill="#d97706" stroke="#fef08a" strokeWidth={pinR*0.2}/>
                            </g>
                          )}
                        </MapBase>
                        </div>
                        {/* Right: city cards */}
                        <div style={{borderLeft:window.innerWidth<640?"none":"1px solid #0f1e2e",borderTop:window.innerWidth<640?"1px solid #0f1e2e":"none"}}>
                        <div style={{padding:"12px 16px",display:"flex",flexWrap:"wrap",gap:8}}>
                          {cities.map(([city,d])=>(
                            <div key={city} onClick={()=>setSelectedMapCity(city)} style={{flex:"1 1 140px",background:"#0a1525",border:"1px solid #0f1e2e",borderRadius:8,padding:"10px 14px",cursor:"pointer"}}>
                              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:6}}>
                                <span style={{fontSize:13,fontWeight:600,color:"#e2e8f0"}}>{city}</span>
                                <span style={{fontSize:14,fontWeight:800,color:"#fbbf24"}}>{d.count}</span>
                              </div>
                              <div style={{background:"#0f1e2e",borderRadius:4,height:4}}>
                                <div style={{width:`${Math.round(d.count/maxC*100)}%`,height:"100%",background:"#d97706",borderRadius:4}}/>
                              </div>
                              <div style={{fontSize:10,color:"#475569",marginTop:5}}>Tap to see users →</div>
                            </div>
                          ))}
                        </div>
                        </div>
                        </div>
                      </div>
                    );
                  })():(
                    /* ══ LEVEL 2: Country Detail ══ */
                    <div style={{background:"#080f1a"}}>
                      <div style={window.innerWidth<640?{display:"flex",flexDirection:"column"}:{display:"grid",gridTemplateColumns:"1fr 1fr",gap:0}}>
                        {/* Left: zoomed map with province pins */}
                        <MapBase viewBox={getVB(sc)}>
                          {scd&&Object.entries(scd.provinces).map(([prov,pd],i)=>{
                            const ll=PROV_LL[prov]||(pd.llCount>0?[pd.latSum/pd.llCount,pd.lonSum/pd.llCount]:null);
                            if(!ll)return null;
                            const r=2.4; // 30% of the old size — full-size pins swallowed the zoomed country map
                            const cx=+mX(ll[1]).toFixed(1),cy=+mY(ll[0]).toFixed(1);
                            return(
                              <g key={i} transform={`translate(${cx},${cy})`} onClick={()=>{setSelectedMapProvince(prov);setSelectedMapCity(null);}} style={{cursor:"pointer"}}>
                                <circle r={r+0.3} fill="rgba(251,191,36,0.08)"/>
                                <circle r={r} fill="#d97706" stroke="#fef08a" strokeWidth={0.4} filter="url(#pinGlow)"/>
                                <text textAnchor="middle" dominantBaseline="central" fill="white" fontSize={r*0.85} fontWeight="700" fontFamily="DM Mono,monospace">{pd.count}</text>
                                <text y={r+1.6} textAnchor="middle" fill="#fbbf24" fontSize={1.4} fontWeight="600">{prov}</text>
                              </g>
                            );
                          })}
                          {scd&&Object.keys(scd.provinces).length===0&&scd.ll&&(
                            <g transform={`translate(${mX(scd.ll[1]).toFixed(1)},${mY(scd.ll[0]).toFixed(1)})`}>
                              <circle r={14} fill="rgba(251,191,36,0.15)"/>
                              <circle r={9} fill="#d97706" stroke="#fef08a" strokeWidth={1.5}/>
                              <text textAnchor="middle" dominantBaseline="central" fill="white" fontSize={9} fontWeight="700">{scd?.count||0}</text>
                            </g>
                          )}
                        </MapBase>
                        {/* Right: stats + user list */}
                        <div style={{display:"flex",flexDirection:"column",borderLeft:window.innerWidth<640?"none":"1px solid #0f1e2e",borderTop:window.innerWidth<640?"1px solid #0f1e2e":"none"}}>
                          {/* New vs Old stat cards */}
                          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",borderBottom:"1px solid #0f1e2e"}}>
                            <div style={{padding:"14px 16px",borderRight:"1px solid #0f1e2e",textAlign:"center"}}>
                              <div style={{fontSize:28,fontWeight:800,color:"#4ade80"}}>{scd?.newCount||0}</div>
                              <div style={{fontSize:11,color:"#64748b",marginTop:2}}>New this month</div>
                              <div style={{fontSize:10,color:"#1e4535",marginTop:1}}>{currentMonth}</div>
                            </div>
                            <div style={{padding:"14px 16px",textAlign:"center"}}>
                              <div style={{fontSize:28,fontWeight:800,color:"#60a5fa"}}>{scd?.oldCount||0}</div>
                              <div style={{fontSize:11,color:"#64748b",marginTop:2}}>Existing users</div>
                              <div style={{fontSize:10,color:"#1e3050",marginTop:1}}>before {currentMonth}</div>
                            </div>
                          </div>
                          {/* Province breakdown */}
                          {scd&&Object.keys(scd.provinces).length>0&&(
                            <div style={{padding:"10px 14px",borderBottom:"1px solid #0f1e2e"}}>
                              <div style={{fontSize:11,fontWeight:600,color:"#64748b",marginBottom:8,textTransform:"uppercase",letterSpacing:"0.05em"}}>Province Breakdown</div>
                              {Object.entries(scd.provinces).sort((a,b)=>b[1].count-a[1].count).map(([prov,pd])=>(
                                <div key={prov} onClick={()=>{setSelectedMapProvince(prov);setSelectedMapCity(null);}} style={{display:"grid",gridTemplateColumns:"1fr 32px",alignItems:"center",gap:8,marginBottom:6,cursor:"pointer"}}>
                                  <div>
                                    <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}>
                                      <span style={{fontSize:11,color:"#94a3b8"}}>{prov}</span>
                                      <span style={{fontSize:11,fontWeight:700,color:"#fbbf24"}}>{pd.count}</span>
                                    </div>
                                    <div style={{background:"#0f1e2e",borderRadius:4,height:5,overflow:"hidden"}}>
                                      <div style={{width:`${Math.round(pd.count/scd.count*100)}%`,height:"100%",background:"#d97706",borderRadius:4}}/>
                                    </div>
                                  </div>
                                  <span style={{fontSize:10,color:"#64748b",textAlign:"right"}}>{Math.round(pd.count/scd.count*100)}%</span>
                                </div>
                              ))}
                            </div>
                          )}
                          {/* User list */}
                          <div style={{overflowY:"auto",flex:1,maxHeight:window.innerWidth<640?400:200}}>
                            {Object.values(loginLogs.filter(l=>scd?.users.includes(l.username)).reduce((a,l)=>{if(!a[l.username]||l.created_at>a[l.username].created_at)a[l.username]=l;return a;},{}))
                              .sort((a,b)=>(b.created_at||"").localeCompare(a.created_at||""))
                              .map((l,i)=>{
                                const dt=l.device_type||(l.device&&/Android/i.test(l.device)?"Android":/iPhone|iPad/i.test(l.device||"")?"Apple iOS":"Desktop");
                                const dc=dtCfg[dt]||{icon:"❓",color:"#94a3b8"};
                                const isNew=(firstLogin[l.username]||"").startsWith(currentMonth);
                                return(
                                  <div key={i} style={{display:"flex",alignItems:"center",gap:8,padding:"6px 14px",borderBottom:"1px solid #0a1525"}}>
                                    <div style={{width:28,height:28,borderRadius:"50%",background:isNew?"rgba(74,222,128,.2)":"rgba(96,165,250,.15)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,fontWeight:700,color:isNew?"#4ade80":"#60a5fa",flexShrink:0}}>{(l.username||"?")[0].toUpperCase()}</div>
                                    <div style={{flex:1,minWidth:0}}>
                                      <div style={{fontSize:12,fontWeight:600,color:"#e2e8f0",display:"flex",alignItems:"center",gap:5}}>
                                        {l.username}
                                        <span style={{fontSize:9,padding:"1px 5px",borderRadius:3,background:isNew?"rgba(74,222,128,.15)":"rgba(96,165,250,.1)",color:isNew?"#4ade80":"#60a5fa"}}>{isNew?"NEW":"returning"}</span>
                                      </div>
                                      <div style={{fontSize:10,color:"#475569",marginTop:1}}>{l.province||CITY_PROVINCE[l.city]||l.city||"—"} · {fmtD(l.created_at)}</div>
                                    </div>
                                    <div style={{fontSize:10,color:dc.color,flexShrink:0}}>{dc.icon}</div>
                                  </div>
                                );
                              })
                            }
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}
            {(()=>{
              const cfg=[
                {key:"Android",   icon:"🤖", color:"#4ade80", bg:"rgba(74,222,128,.12)"},
                {key:"Apple iOS", icon:"🍎", color:"#a78bfa", bg:"rgba(167,139,250,.12)"},
                {key:"Desktop",   icon:"🖥",  color:"#60a5fa", bg:"rgba(96,165,250,.12)"},
                {key:"Other Mobile",icon:"📱",color:"#ff9a5c", bg:"rgba(255,154,92,.12)"},
              ];
              const filteredLogs=loginLogs.filter(l=>l.user_role!=="admin"&&l.user_role!=="demo");
              const counts=filteredLogs.reduce((a,l)=>{
                const raw=l.device_type||(()=>{const d=l.device||"";return /Android/i.test(d)?"Android":/iPhone|iPad/i.test(d)?"Apple iOS":/Mobile/i.test(d)?"Other Mobile":"Desktop";})();
                a[raw]=(a[raw]||0)+1;return a;
              },{});
              const total=filteredLogs.length||1;
              const rows=cfg.filter(c=>counts[c.key]);
              if(!rows.length)return null;
              return(
                <div className="card" style={{padding:"16px 20px",marginBottom:16}}>
                  <div style={{fontWeight:600,fontSize:13,marginBottom:12,color:"var(--text2)"}}>Device Popularity</div>
                  <div style={{display:"flex",flexDirection:"column",gap:10}}>
                    {rows.sort((a,b)=>(counts[b.key]||0)-(counts[a.key]||0)).map(c=>{
                      const n=counts[c.key]||0;
                      const pct=Math.round(n/total*100);
                      return(
                        <div key={c.key} style={{display:"grid",gridTemplateColumns:"120px 1fr 60px 40px",alignItems:"center",gap:10}}>
                          <span style={{fontSize:13,fontWeight:500}}>{c.icon} {c.key}</span>
                          <div style={{background:"var(--surface2)",borderRadius:6,height:10,overflow:"hidden"}}>
                            <div style={{width:`${pct}%`,height:"100%",background:c.color,borderRadius:6,transition:"width .4s"}}/>
                          </div>
                          <span style={{fontSize:12,color:"var(--text3)",textAlign:"right"}}>{pct}%</span>
                          <span className="badge" style={{background:c.bg,color:c.color,fontSize:11,textAlign:"center"}}>{n}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
            <div className="card" id="ll-table" style={{overflow:"hidden"}}>
              {llCountryFilter&&<div style={{padding:"10px 16px",fontSize:13,color:"var(--text2)",borderBottom:"1px solid var(--border)"}}>Filtered to <strong>{llCountryFilter}</strong> — {loginLogs.filter(l=>l.user_role!=="admin"&&l.user_role!=="demo"&&(stripFlag(l.country)||"?")===llCountryFilter).length} event{loginLogs.filter(l=>l.user_role!=="admin"&&l.user_role!=="demo"&&(stripFlag(l.country)||"?")===llCountryFilter).length!==1?"s":""}</div>}
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead><tr>{[t.time,t.user,t.role,t.country,"Province",t.city,"IP","Device","Weather",t.status,""].map(h=><th key={h}>{h}</th>)}</tr></thead>
                  <tbody>
                    {loginLogs.filter(l=>l.user_role!=="admin"&&l.user_role!=="demo").filter(l=>!llCountryFilter||(stripFlag(l.country)||"?")===llCountryFilter).map(l=>(
                      <tr key={l.id}>
                        <td style={{fontSize:12,color:"var(--text3)",whiteSpace:"nowrap"}}>{fmtDT(l.created_at)}</td>
                        <td style={{fontWeight:600}}>{l.username}</td>
                        <td>{l.user_role&&<span className="badge" style={{background:ROLES[l.user_role]?.bg||"var(--surface3)",color:ROLES[l.user_role]?.color||"var(--text2)",fontSize:11}}>{ROLES[l.user_role]?.icon} {l.user_role}</span>}</td>
                        <td style={{fontSize:13}}>{stripFlag(l.country)||"—"}</td>
                        <td style={{fontSize:13,color:"var(--text2)"}}>{l.province||CITY_PROVINCE[l.city]||"—"}</td>
                        <td style={{fontSize:13,color:"var(--text3)"}}>{l.city||"—"}</td>
                        <td style={{fontSize:12,fontFamily:"DM Mono,monospace",color:"var(--text3)"}}>{l.ip_address||"—"}</td>
                        <td style={{whiteSpace:"nowrap"}}>{(()=>{
                          const d=l.device||"";
                          const dtCfg={
                            "Android":     {icon:"🤖",bg:"rgba(74,222,128,.12)",  color:"#4ade80"},
                            "Apple iOS":   {icon:"🍎",bg:"rgba(167,139,250,.12)", color:"#a78bfa"},
                            "Desktop":     {icon:"🖥", bg:"rgba(96,165,250,.12)",  color:"#60a5fa"},
                            "Other Mobile":{icon:"📱",bg:"rgba(255,154,92,.12)",  color:"#ff9a5c"},
                          };
                          const dt=l.device_type||(()=>{return /Android/i.test(d)?"Android":/iPhone|iPad/i.test(d)?"Apple iOS":/Mobile/i.test(d)?"Other Mobile":d?"Desktop":null;})();
                          if(!dt&&!d)return "—";
                          let display=d;
                          if(d.startsWith("Mozilla")){
                            const os=/Windows/.test(d)?"Windows":/Android/.test(d)?"Android":/iPhone/.test(d)?"iPhone":/iPad/.test(d)?"iPad":/Mac/.test(d)?"macOS":/Linux/.test(d)?"Linux":"Unknown";
                            const br=/Edg\//.test(d)?"Edge":/Chrome\//.test(d)?"Chrome":/Firefox\//.test(d)?"Firefox":/Safari\//.test(d)?"Safari":/OPR\/|Opera\//.test(d)?"Opera":"Browser";
                            const bv=(d.match(/(?:Chrome|Firefox|Edg|OPR)\/(\d+)/)||[])[1]||"";
                            display=`${br}${bv?" "+bv:""} · ${os}`;
                          } else { display=d.replace(" (mobile)",""); }
                          const c=dtCfg[dt]||{icon:"❓",bg:"var(--surface2)",color:"var(--text3)"};
                          return(<><span className="badge" style={{background:c.bg,color:c.color,fontSize:11,marginRight:5}}>{c.icon} {dt||"Other"}</span><span style={{fontSize:11,color:"var(--text3)"}}>{display}</span></>);
                        })()}</td>
                        <td style={{fontSize:13,whiteSpace:"nowrap"}}>{l.weather||"—"}</td>
                        <td><span className="badge" style={{background:l.status==="success"?"rgba(52,211,153,.12)":"rgba(248,113,113,.12)",color:l.status==="success"?"var(--green)":"var(--red)"}}>{l.status}</span></td>
                        <td>
                          <button className="btn btn-ghost btn-sm" title="Delete this log entry" style={{color:"var(--red)",padding:"3px 8px"}}
                            onClick={async()=>{
                              if(!window.confirm(`Delete this login log entry?\n\n${l.username} · ${fmtDT(l.created_at)}`))return;
                              await api.delete("login_logs","id",l.id);
                              setLoginLogs(prev=>prev.filter(x=>x.id!==l.id));
                            }}>🗑</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ── WORKSHOP GROWTH ── */}
        {tab==="marketplace"&&role==="admin"&&<MarketplaceAdminPage user={user} showToast={showToast}/>}
        {tab==="wsgrowth"&&role==="admin"&&(()=>{
          const profiles=wsGrowthProfiles;
          const idToUsername={};
          users.forEach(u=>{ if(u.role==="workshop") idToUsername[u.id]=u.username; });
          const idToName={};
          profiles.forEach(p=>{ idToName[p.id]=p.name; });

          // Monday-start ISO week bucket key
          const weekKey=(dateStr)=>{
            if(!dateStr) return null;
            const d=new Date(dateStr.slice(0,10)+"T00:00:00");
            if(isNaN(d)) return null;
            const day=(d.getDay()+6)%7; // 0=Mon
            d.setDate(d.getDate()-day);
            return d.toISOString().slice(0,10);
          };

          const regByWeek={};
          profiles.forEach(p=>{
            const wk=weekKey(p.trial_start);
            if(!wk) return;
            if(!regByWeek[wk]) regByWeek[wk]={organic:0,referral:0};
            regByWeek[wk][p.referral_source==="referral"?"referral":"organic"]++;
          });

          const wsLoginLogs=wsGrowthLoginLogs.filter(l=>l.user_role==="workshop");
          const firstSeenWeek={};
          const loginByWeek={};
          wsLoginLogs.forEach(l=>{
            const wk=weekKey(l.created_at);
            if(!wk||!l.username) return;
            if(!loginByWeek[wk]) loginByWeek[wk]={new:0,returning:0};
            if(!firstSeenWeek[l.username]){ firstSeenWeek[l.username]=wk; loginByWeek[wk].new++; }
            else loginByWeek[wk].returning++;
          });

          const allWeeks=Array.from(new Set([...Object.keys(regByWeek),...Object.keys(loginByWeek)])).sort();
          const weeks=allWeeks.slice(-12); // last 12 weeks

          const now=Date.now(), THIRTY=30*24*60*60*1000, cutoff=now-THIRTY;
          const eligible=profiles.filter(p=>p.trial_start&&(now-new Date(p.trial_start).getTime())>=THIRTY);
          const activeUsernames=new Set();
          wsLoginLogs.forEach(l=>{ if(l.username&&l.created_at&&new Date(l.created_at).getTime()>=cutoff) activeUsernames.add(l.username); });
          const activeCount=eligible.filter(p=>{ const un=idToUsername[p.id]; return un&&activeUsernames.has(un); }).length;
          const activePct=eligible.length?Math.round(activeCount/eligible.length*100):null;

          const referrals=profiles.filter(p=>p.referral_source==="referral").sort((a,b)=>(b.trial_start||"").localeCompare(a.trial_start||""));
          const invoiceQrCount=profiles.filter(p=>p.referral_source==="invoice_qr").length;
          const rewardsGiven=referrals.filter(p=>wsRewardMap[p.id]).length;

          // Referrer earns REF_REFERRER_REWARD_DAYS free days once the invited workshop is active (paid).
          // Flag is set first so a double-click can't grant twice; reverted if extending the expiry fails.
          const grantReferralReward=async(p)=>{
            const rid=p.referred_by_user_id;
            if(!rid||wsRewardMap[p.id]) return;
            setWsRewardMap(m=>({...m,[p.id]:true}));
            const fail=(msg)=>{ setWsRewardMap(m=>{const n={...m};delete n[p.id];return n;}); showToast(msg,"err"); };
            const f1=await api.patch("workshop_profiles","id",p.id,{referral_rewarded:true});
            if(f1?.code||f1?.message) return fail("Run the referral_rewarded SQL first — "+(f1.message||f1.code));
            const cur=await api.get("workshop_profiles",`id=eq.${rid}&select=id,subscription_status,subscription_expires_at`).catch(()=>[]);
            const rp=Array.isArray(cur)&&cur[0];
            if(!rp){ await api.patch("workshop_profiles","id",p.id,{referral_rewarded:false}); return fail("Referrer workshop not found"); }
            const now=new Date(); now.setHours(0,0,0,0);
            const exp=rp.subscription_expires_at?new Date(rp.subscription_expires_at):null;
            const base=exp&&exp>now?exp:now;
            const nd=new Date(base.getTime()+REF_REFERRER_REWARD_DAYS*24*60*60*1000);
            const patch={subscription_expires_at:nd.toISOString().slice(0,10),...(rp.subscription_status==="expired"?{subscription_status:"trial"}:{})};
            const f2=await api.patch("workshop_profiles","id",rid,patch);
            if(f2?.code||f2?.message){ await api.patch("workshop_profiles","id",p.id,{referral_rewarded:false}); return fail("Reward failed: "+(f2.message||f2.code)); }
            showToast(`🎁 ${idToName[rid]||"Referrer"} +${REF_REFERRER_REWARD_DAYS} days → ${patch.subscription_expires_at}`);
          };

          const maxReg=Math.max(1,...weeks.map(w=>(regByWeek[w]?.organic||0)+(regByWeek[w]?.referral||0)));
          const maxLogin=Math.max(1,...weeks.map(w=>(loginByWeek[w]?.new||0)+(loginByWeek[w]?.returning||0)));
          const CW=800,CH=160,padL=30,padB=20;
          const lx=(i)=>weeks.length>1?padL+(i/(weeks.length-1))*(CW-padL-10):CW/2;
          const ly=(v)=>CH-padB-(v/maxLogin)*(CH-padB-10);
          const newPts=weeks.map((w,i)=>`${lx(i).toFixed(1)},${ly(loginByWeek[w]?.new||0).toFixed(1)}`).join(" ");
          const retPts=weeks.map((w,i)=>`${lx(i).toFixed(1)},${ly(loginByWeek[w]?.returning||0).toFixed(1)}`).join(" ");
          const wkLabel=(w)=>{ const d=new Date(w+"T00:00:00"); return `${d.getMonth()+1}/${d.getDate()}`; };

          return(
            <div className="fu">
              <PH title="🤝 Workshop Growth" subtitle={`${profiles.length} workshop${profiles.length!==1?"s":""} registered`}/>

              <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:14,marginBottom:20}}>
                <SC label="Total Workshops" value={profiles.length} icon="🔧" color="var(--accent)"/>
                <SC label="Via Referral" value={referrals.length} icon="🤝" color="var(--blue)"/>
                <SC label="Via Invoice QR" value={invoiceQrCount} icon="🧾" color="var(--yellow)"/>
                <SC label="Rewards Given" value={rewardsGiven} icon="🎁" color="var(--purple)"/>
                <SC label="Active 30d After Signup" value={activePct===null?"—":`${activePct}%`} icon="📈" color="var(--green)"/>
              </div>

              {profiles.length===0?(
                <div className="card" style={{padding:24,textAlign:"center",color:"var(--text3)",fontSize:13}}>
                  No workshop registrations yet — or `referral_source`/`referred_by_user_id` columns haven't been added to <code>workshop_profiles</code> yet (see SQL below).
                </div>
              ):(<>
                <div className="card" style={{padding:"14px 16px",marginBottom:16}}>
                  <div style={{fontWeight:700,fontSize:13,marginBottom:12}}>📊 New Registrations per Week (last 12 weeks)</div>
                  <div style={{display:"flex",alignItems:"flex-end",gap:6,height:140}}>
                    {weeks.length===0?<div style={{color:"var(--text3)",fontSize:12}}>No data yet</div>:weeks.map(w=>{
                      const o=regByWeek[w]?.organic||0, r=regByWeek[w]?.referral||0;
                      return(
                        <div key={w} style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",gap:4}}>
                          <div style={{width:"100%",display:"flex",flexDirection:"column-reverse",height:110}}>
                            <div style={{width:"100%",height:`${(o/maxReg)*100}%`,background:"var(--surface3)",borderRadius:o?"3px 3px 0 0":0}} title={`${o} organic`}/>
                            <div style={{width:"100%",height:`${(r/maxReg)*100}%`,background:"var(--blue)",borderRadius:"3px 3px 0 0"}} title={`${r} referral`}/>
                          </div>
                          <span style={{fontSize:10,color:"var(--text3)"}}>{wkLabel(w)}</span>
                        </div>
                      );
                    })}
                  </div>
                  <div style={{display:"flex",gap:14,marginTop:10,fontSize:11,color:"var(--text3)"}}>
                    <span><span style={{display:"inline-block",width:9,height:9,background:"var(--blue)",borderRadius:2,marginRight:5}}/>Referral</span>
                    <span><span style={{display:"inline-block",width:9,height:9,background:"var(--surface3)",borderRadius:2,marginRight:5}}/>Organic</span>
                  </div>
                </div>

                <div className="card" style={{padding:"14px 16px",marginBottom:16}}>
                  <div style={{fontWeight:700,fontSize:13,marginBottom:12}}>📈 New vs Returning Logins per Week</div>
                  {weeks.length<2?(
                    <div style={{color:"var(--text3)",fontSize:12}}>Not enough weeks of login data yet</div>
                  ):(
                    <svg viewBox={`0 0 ${CW} ${CH}`} style={{width:"100%",height:"auto",display:"block"}}>
                      {[0,0.5,1].map(f=>(<line key={f} x1={padL} y1={ly(maxLogin*f)} x2={CW-10} y2={ly(maxLogin*f)} stroke="var(--border)" strokeWidth={0.5}/>))}
                      <polyline points={retPts} fill="none" stroke="var(--surface3)" strokeWidth={2}/>
                      <polyline points={newPts} fill="none" stroke="var(--blue)" strokeWidth={2}/>
                      {weeks.map((w,i)=>(<text key={w} x={lx(i)} y={CH-4} fontSize={9} fill="var(--text3)" textAnchor="middle">{wkLabel(w)}</text>))}
                    </svg>
                  )}
                  <div style={{display:"flex",gap:14,marginTop:10,fontSize:11,color:"var(--text3)"}}>
                    <span><span style={{display:"inline-block",width:9,height:9,background:"var(--blue)",borderRadius:2,marginRight:5}}/>New</span>
                    <span><span style={{display:"inline-block",width:9,height:9,background:"var(--surface3)",borderRadius:2,marginRight:5}}/>Returning</span>
                  </div>
                </div>

                <div className="card" style={{overflow:"hidden"}}>
                  <div style={{padding:"12px 16px",fontWeight:700,fontSize:13,borderBottom:"1px solid var(--border)"}}>🤝 Referral Attributions ({referrals.length})</div>
                  {referrals.length===0?(
                    <div style={{padding:24,textAlign:"center",color:"var(--text3)",fontSize:13}}>No referral-attributed signups yet</div>
                  ):(
                    <div className="tbl-wrap">
                      <table className="tbl">
                        <thead><tr><th>Workshop</th><th>Referred By</th><th>Signed Up</th><th>Status</th><th>Reward</th></tr></thead>
                        <tbody>
                          {referrals.map(p=>(
                            <tr key={p.id}>
                              <td style={{fontWeight:600}}>{p.name||p.id}</td>
                              <td>{idToName[p.referred_by_user_id]||p.referred_by_user_id||"—"}</td>
                              <td style={{fontSize:13,color:"var(--text3)"}}>{p.trial_start||"—"}</td>
                              <td style={{fontSize:12}}>{p.subscription_status||"—"}</td>
                              <td>{wsRewardMap[p.id]?<span style={{fontSize:12,color:"var(--green)",fontWeight:700}}>✅ Granted</span>
                                :(p.subscription_status==="active"&&p.referred_by_user_id&&p.referred_by_user_id!=="9")
                                  ?<button className="btn btn-primary btn-xs" onClick={()=>grantReferralReward(p)}>🎁 Grant +{REF_REFERRER_REWARD_DAYS}d</button>
                                  :<span style={{fontSize:12,color:"var(--text3)"}}>{p.referred_by_user_id==="9"?"— (default)":"Waiting for active"}</span>}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>)}
            </div>
          );
        })()}

        {/* ── AD CLICKS ── */}
        {tab==="adclicks"&&role==="admin"&&(()=>{
          const PAGE_LABELS={"shop":"🛍️ Shop","workshop":"🔧 Workshop","spareshop":"🏪 Spare Shop","scrapyard":"🚗 Scrapyard"};
          const byPage=adClicks.reduce((a,c)=>{const p=c.page||"?";a[p]=(a[p]||0)+1;return a;},{});
          const byAd=adClicks.reduce((a,c)=>{const k=c.ad_title||"?";a[k]=(a[k]||0)+1;return a;},{});
          const topAd=Object.entries(byAd).sort((a,b)=>b[1]-a[1])[0];
          const byCountry=adClicks.reduce((a,c)=>{const k=stripFlag(c.country)||"?";a[k]=(a[k]||0)+1;return a;},{});
          const topCountry=Object.entries(byCountry).sort((a,b)=>b[1]-a[1])[0];
          return (
            <div className="fu">
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:18}}>
                <PH title="📢 Ad Clicks" subtitle={`${adClicks.length} total clicks recorded`}/>
                <button className="btn btn-ghost" disabled={adClicksLoading} onClick={refreshAdClicks} style={{marginTop:4}}>
                  <span style={{display:"inline-block",animation:adClicksLoading?"spin 0.8s linear infinite":"none",fontSize:15,lineHeight:1}}>🔄</span> Refresh
                </button>
              </div>
              <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:14,marginBottom:20}}>
                <SC label="Total Clicks" value={adClicks.length} icon="👆" color="var(--accent)"/>
                <SC label="Top Ad" value={topAd?topAd[0]:"—"} icon="📣" color="var(--blue)"/>
                <SC label="Top Country" value={topCountry?topCountry[0]:"—"} icon="🌍" color="var(--green)"/>
                <SC label="Pages" value={Object.keys(byPage).length} icon="📄" color="var(--yellow)"/>
              </div>
              <div style={{display:"flex",gap:7,flexWrap:"wrap",marginBottom:16}}>
                {Object.entries(byPage).sort((a,b)=>b[1]-a[1]).map(([p,n])=>(
                  <span key={p} className="badge" style={{background:"var(--surface2)",color:"var(--text2)",padding:"5px 13px",fontSize:13}}>{PAGE_LABELS[p]||p} · {n}</span>
                ))}
              </div>
              <div className="card" style={{overflow:"hidden"}}>
                <div className="tbl-wrap">
                  <table className="tbl">
                    <thead><tr>{["Time","Ad","Page","User","Role","City","Country","Weather"].map(h=><th key={h}>{h}</th>)}</tr></thead>
                    <tbody>
                      {adClicks.length===0
                        ? <tr><td colSpan={8} style={{textAlign:"center",color:"var(--text3)",padding:32}}>No clicks recorded yet</td></tr>
                        : adClicks.map((c,i)=>(
                          <tr key={c.id||i}>
                            <td style={{fontSize:12,color:"var(--text3)",whiteSpace:"nowrap"}}>{new Date(c.clicked_at).toLocaleString()}</td>
                            <td style={{fontWeight:600,fontSize:13}}>{c.ad_title||"—"}</td>
                            <td><span style={{padding:"2px 8px",borderRadius:5,fontSize:11,fontWeight:700,background:"var(--surface2)",border:"1px solid var(--border)"}}>{PAGE_LABELS[c.page]||c.page||"—"}</span></td>
                            <td style={{fontSize:13}}>{c.user_name||"—"}</td>
                            <td>{c.user_role&&<span className="badge" style={{background:ROLES[c.user_role]?.bg||"var(--surface3)",color:ROLES[c.user_role]?.color||"var(--text2)",fontSize:11}}>{ROLES[c.user_role]?.icon} {c.user_role}</span>}</td>
                            <td style={{fontSize:13,color:"var(--text3)"}}>{c.city||"—"}</td>
                            <td style={{fontSize:13}}>{stripFlag(c.country)||"—"}</td>
                            <td style={{fontSize:13}}>{c.weather||"—"}</td>
                          </tr>
                        ))
                      }
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          );
        })()}

        {/* ── AD CONTRACTS ── */}
        {tab==="adcontracts"&&role==="admin"&&(
          <AdContractsPage
            ads={ads}
            adContracts={adContracts}
            onSaveContract={async(c)=>{
              const {id:cId,...cData}=c;
              const r=cId?await api.patch("ad_contracts","id",cId,cData):await api.insert("ad_contracts",cData);
              if(r?.code){showToast("Error: "+(r.message||r.code),"err");return;}
              api.get("ad_contracts","select=*&order=created_at.desc").catch(()=>[]).then(res=>{if(Array.isArray(res))setAdContracts(res);});
              showToast("Contract saved");
            }}
            onDeleteContract={async(id)=>{
              const linked=ads.filter(a=>String(a.contract_id)===String(id));
              if(linked.length){showToast(`Unlink ${linked.length} ad(s) before deleting this contract`,"err");return;}
              await api.delete("ad_contracts","id",id);
              setAdContracts(prev=>prev.filter(c=>c.id!==id));
              showToast("Contract deleted");
            }}
          />
        )}

        {/* ── SETTINGS ── */}
        {/* ── VEHICLES ── */}
        {/* ── WORKSHOP (all sub-tabs) ── */}
        {tab==="wsprofile"&&role==="workshop"&&(
          <WorkshopProfilePage profile={workshopProfile} onSave={saveWorkshopProfile} wsRole={wsRole} wsId={wsId} branches={branches} user={user} subActive={wsSubActive} settings={settings}/>
        )}
        {tab==="wssubscriptions"&&role==="admin"&&(
          <WsSubscriptionsPage settings={settings}/>
        )}

        {WS_TAB_IDS.includes(tab)&&(role==="admin"||role==="manager"||role==="workshop")&&(
          <WorkshopPage
            key={tab}
            initialTab={tab==="workshop"?"jobs":tab==="wsdash"?"wsdash":tab==="wstimer"?"wstimer":tab==="wscustomers"?"customers":tab==="wsbookings"?"wsbookings":tab==="wsreminders"?"wsreminders":tab==="wsquotations"?"quotations":tab==="wsinvoices"?"invoices":tab==="wspayments"?"payments":tab==="wsstock"?"wsstock":tab==="wsservices"?"wsservices":tab==="wssuppliers"?"wssuppliers":tab==="wssuporders"?"wssuporders":tab==="wssupinv"?"wssupinv":tab==="wstransfer"?"wstransfer":tab==="wsstatement"?"statement":tab==="wsspareshop"?"spareshop":tab==="wsdocs"?"wsdocs":tab==="wsmechpay"?"wsmechpay":tab==="wslicencerenewal"?"wslicencerenewal":tab==="wsmatch"?"wsmatch":tab==="wscarforsale"||tab==="wscarsold"||tab==="wscarcancelled"?tab:"report"}
            initialJobFilter={tab==="workshop"?workshopJobFilter:null}
            onConsumeInitialJobFilter={()=>setWorkshopJobFilter(null)}
            headerBookInTrigger={headerBookInTrigger}
            onGoToScrapMatch={wsEstimator?undefined:(jobId)=>{setScrapMatchJobId(jobId);setTab("wsmatch");}} scrapMatchJobId={scrapMatchJobId} onScrapMatchConsumed={()=>setScrapMatchJobId(null)}
            onOpenJobFromMatch={(jobId)=>{setJobToOpen(jobId);setTab("workshop");}} initialOpenJobId={jobToOpen} onOpenJobConsumed={()=>setJobToOpen(null)}
            onFitmentsRemoved={(rows)=>setPartFitments(prev=>{const gone=new Set(rows.map(r=>`${r.part_id}|${r.vehicle_id}`));return prev.filter(f=>!gone.has(`${f.part_id}|${f.vehicle_id}`));})}
            onReturnToVehicle={role==="admin"?(make,model,searchKw)=>{setVehiclesJumpMake(make);setVehiclesJumpModel(model||null);setVehiclesJumpSearch(searchKw||"");setTab("vehicles");}:null}
            ads={liveAds}
            userCtx={{id:String(user.id),name:user.username||user.name||"",role:user.role}}
            jobs={workshopJobs}
            jobsLoading={bgLoading>0}
            jobItems={workshopJobItems}
            invoices={workshopInvoices}
            quotes={workshopQuotes}
            parts={parts}
            partFitments={partFitments}
            vehicles={vehicles}
            onRefreshVehicles={()=>refreshTables("vehicles")}
            customers={customers}
            wsCustomers={workshopCustomers}
            wsVehicles={workshopVehicles}
            settings={wsDisplaySettings}
            onSaveJob={saveWorkshopJob}
            onDeleteJob={deleteWorkshopJob}
            onMoveJob={moveWorkshopJob}
            onSaveItem={saveJobItem}
            onDeleteItem={deleteJobItem}
            onSaveInvoice={saveWorkshopInvoice}
            onUpdateInvoice={updateWorkshopInvoice}
            onDeleteInvoice={deleteWorkshopInvoice}
            onSaveQuote={saveWorkshopQuote}
            onDeleteQuote={deleteWorkshopQuote}
            onConvertQuoteToInvoice={convertQuoteToInvoice}
            onSendQuoteForApproval={sendQuoteForApproval}
            suppliers={suppliers}
            wsSuppliers={workshopSuppliers}
            wsSupplierRequests={wsSupplierRequests}
            wsSupplierQuotes={wsSupplierQuotes}
            wsSupplierInvoices={wsSupplierInvoices}
            wsSupplierInvItems={wsSupplierInvItems}
            wsSupplierPayments={wsSupplierPayments}
            wsSupplierReturns={wsSupplierReturns}
            onSaveWsSupplier={saveWsSupplier}
            onDeleteWsSupplier={deleteWsSupplier}
            onImportWsSuppliers={importWsSuppliers}
            onApplySupplierPrice={applySupplierPriceToItem}
            onSaveWsSupplierRequest={saveWsSupplierRequest}
            onDeleteWsSupplierRequest={deleteWsSupplierRequest}
            onSaveWsSupplierQuote={saveWsSupplierQuote}
            onSaveWsSupplierInvoice={saveWsSupplierInvoice}
            onDeleteWsSupplierInvoice={deleteWsSupplierInvoice}
            onSaveWsSupplierPayment={saveWsSupplierPayment}
            onDeleteWsSupplierPayment={deleteWsSupplierPayment}
            onSaveWsSupplierReturn={saveWsSupplierReturn}
            wsStock={workshopStock}
            wsServices={workshopServices}
            onSaveWsCustomer={saveWorkshopCustomer}
            onDeleteWsCustomer={deleteWorkshopCustomer}
            onSaveWsVehicle={saveWorkshopVehicle}
            onPatchWsVehicle={patchWsVehicleLocal}
            onSubmitBuyoutOffer={wsEstimator?undefined:submitWorkshopBuyoutOffer}
            onConfirmBuyoutOffer={confirmWorkshopBuyoutOffer}
            onDeleteWsVehicle={deleteWorkshopVehicle}
            onSaveWsStock={saveWsStockItem}
            onDeleteWsStock={deleteWsStockItem}
            onAdjustWsStock={adjustWsStock}
            onSaveWsService={saveWsService}
            onDeleteWsService={deleteWsService}
            onSaveWsTransfer={saveWsTransfer}
            wsDocs={workshopDocuments}
            onSaveWsDoc={saveWsDocument}
            onDeleteWsDoc={deleteWsDocument}
            wsRole={wsRole}
            wsController={wsController}
            wsEstimator={wsEstimator}
            onMoveStage={moveJobStage} onDeclineJob={declineJob}
            loginName={user.wsUsername||user.username||""}
            wsMe={{name:user.name||user.wsUsername||user.username||"Staff",role:wsSubRole,key:(user.wsUsername?`sub:${user.wsUsername}`:`${role==="admin"?"admin":"main"}:${user.username||user.id}`).toLowerCase()}}
            wsId={wsId}
            role={role}
            actingAsWsId={adminActingAsWsId}
            onSwitchActingAsWorkshop={switchActingAsWorkshop}
            onDeleteWorkshopAccount={deleteWorkshopAccount}
            wsProfiles={allWsProfiles}
            users={users}
            wsFriends={workshopFriends}
            onAddWsFriend={addWorkshopFriend}
            onRemoveWsFriend={removeWorkshopFriend}
            wsSqReplies={wsSqReplies}
            wsPurchaseOrders={wsPurchaseOrders}
            wsPoItems={wsPoItems}
            onGenerateWsQuoteLink={generateWsSupplierQuoteLink}
            onSaveWsPurchaseOrder={saveWsPurchaseOrder}
            onDeleteWsPurchaseOrder={deleteWsPurchaseOrder}
            onReceiveWsPurchaseOrder={receiveWsPurchaseOrder}
            wsLicenceRenewals={wsEstimator?[]:wsLicenceRenewals}
            onSaveWsLicenceRenewal={wsEstimator?undefined:saveWsLicenceRenewal}
            onUpdateWsLicenceRenewal={updateWsLicenceRenewal}
            wsBookings={wsBookings}
            onPatchWsBooking={patchWsBooking}
            onSaveWsBooking={createWsBooking}
            onDeleteWsBooking={deleteWsBooking}
            onRefreshBookings={refreshWsBookings}
            onRefresh={refreshWorkshopData}
            onRefreshJobsBoard={refreshJobsBoard}
            onRefreshDash={refreshEstimatorDash}
            onSubmitFeedback={submitWorkshopFeedback}
            wsProfile={workshopProfile}
            onSaveWsProfile={saveWorkshopProfile}
            subActive={wsSubActive}
            wsShopRequests={wsShopRequests}
            onSaveWsShopRequest={saveWsShopRequest}
            branches={branches}
            onPlaceShopOrder={async({localItems,mainItems,requestItems,notes,linkedBranchId,jobId,jobLabel,jobCustomer})=>{
              let localOid=null,bsrId=null;
              try{
                if(localItems?.length){
                  localOid=makeId("ORD");
                  const todayStr=new Date().toISOString().slice(0,10);
                  const total=localItems.reduce((s,i)=>s+i.price*i.qty,0);
                  await api.upsert("orders",{id:localOid,customer_name:workshopProfile.name||"Workshop Order",customer_phone:workshopProfile.phone||"",customer_email:workshopProfile.email||"",date:todayStr,status:"Processing",items:localItems.map(i=>({partId:i.id,qty:i.qty,name:i.name,price:i.price})),total,branch_id:linkedBranchId,workshop_source_id:wsId||null});
                }
                // Head-office-only parts and out-of-stock parts both go to the workshop's
                // own linked branch — that's who actually deals with this workshop, not
                // whichever branch happens to be flagged "main". Combined into one request
                // so a single checkout doesn't create two separate cards for the branch.
                const stockItems=[...(mainItems||[]),...(requestItems||[])];
                if(stockItems.length){
                  bsrId=makeId("BSR");
                  const bsrPayload={id:bsrId,requesting_branch_id:linkedBranchId,supplying_branch_id:linkedBranchId,workshop_id:wsId||null,workshop_name:workshopProfile.name||"",workshop_phone:workshopProfile.phone||workshopProfile.whatsapp||"",workshop_email:workshopProfile.email||"",items:stockItems.map(i=>({partId:i.id,qty:i.qty,name:i.name,sku:i.sku||""})),status:"pending",confirm_token:makeToken(),notes:notes||null,job_id:jobId||null,job_label:jobLabel||"",job_customer:jobCustomer||""};
                  const bsrRes=await api.upsert("branch_stock_requests",bsrPayload);
                  if(bsrRes?.code||bsrRes?.message) throw new Error(`DB error ${bsrRes.code||""}: ${bsrRes.message||JSON.stringify(bsrRes)}`);
                }
                await refreshTables("orders","branch_stock_requests");
                const parts=[localOid&&"✅ Order placed",bsrId&&"📦 Branch stock request sent"].filter(Boolean);
                showToast(parts.join(" · ")||"Nothing to process");
              }catch(err){
                showToast(`❌ Error: ${err?.message||"save failed"}`, "err");
                console.error("onPlaceShopOrder error",err);
              }
              return {localOid,bsrId};
            }}
            wsLocked={role==="workshop"&&!!subStatus?.expired}
            wsDaysLeft={role==="workshop"?(subStatus?.daysLeft??sub?.daysLeft??null):null}
            wsExpiresAt={role==="workshop"?(subStatus?.expiresAt??sub?.expiresAt??null):null}
            wsSubStatus={role==="workshop"?(subStatus?.status??sub?.status??null):null}
            onGoToSpareShopTab={()=>setTab("wsspareshop")}
            onGoToReport={()=>setTab("wsreport")}
            onGoToJobs={()=>setTab("workshop")}
            onGoBackFromReport={prevTabRef.current&&prevTabRef.current!=="wsreport"?()=>setTab(prevTabRef.current):null}
            onEditPart={async(p)=>{const ok=await acquireLock("part",p.id);if(!ok)return;const fresh=await api.get("parts",`id=eq.${p.id}&select=*`);openM("editPart",Array.isArray(fresh)&&fresh[0]?fresh[0]:p);}}
            onDeletePart={async(p)=>{await deletePart(p.id);}}
            onAddPart={(init)=>openM("editPart",{_initialF:{},...(init||{})})}
            t={t} lang={lang}/>
        )}

        {tab==="vehicles"&&(role==="admin"||role==="demo")&&(
          <VehiclesPage vehicles={vehicles} partFitments={partFitments} parts={parts} workshopJobs={workshopJobs} onSave={saveVehicle} onDelete={deleteVehicle}
            onViewInShop={(make,model,searchKw)=>{setShopVehicleFilter({make,model});setShopReturnTo({make,model,search:searchKw||""});setTab("shop");}}
            onViewJobs={(label,jobIds,make,model,searchKw)=>{setWorkshopJobFilter({label,jobIds,returnMake:make,returnModel:model,returnSearch:searchKw});setTab("workshop");}}
            onAddPart={(v)=>openM("editPart",{_initialF:{sku:(v.code||"")+(v.code?"-":"")},_tab:"fitment",_fitSearch:(v.make||"")+" "+(v.model||"")})}
            onLinkPart={saveFitment} onLinkPartsBulk={saveFitmentsBulk}
            onRefreshVehicles={()=>refreshTables("vehicles")}
            onShiftCodes={shiftVehicleCodes}
            jumpMake={vehiclesJumpMake} jumpModel={vehiclesJumpModel} jumpSearch={vehiclesJumpSearch} t={t}/>
        )}

        {tab==="vehicleRequests"&&(role==="admin"||role==="branch_admin")&&(
          <VehicleRequestsPage vehicleRequests={vehicleRequests} vehicles={vehicles} branches={branches} parts={parts} user={user} role={role}
            currentBranch={currentBranch}
            onApprove={saveVehicle}
            onLinkFitment={saveFitment}
            onGoToVehicles={(make,model)=>{setVehiclesJumpMake(make);setVehiclesJumpModel(model||null);setTab("vehicles");}}
            onGoToPart={(sku)=>{
              const target=parts.find(p=>p.sku?.trim().toLowerCase()===sku.trim().toLowerCase());
              // Stay on this tab — the Part editor renders as a global overlay on top
              // regardless of tab, so this request stays put underneath when it closes.
              if(target){ openM("editPart",{...target,_tab:"fitment"}); }
              else showToast(`Part SKU "${sku}" not found`,"err");
            }}
            onRefresh={()=>refreshTables("vehicle_requests")} t={t}/>
        )}

        {tab==="branches"&&role==="admin"&&(
          <BranchesPage branches={branches} onRefresh={loadAll} t={t}/>
        )}

        {tab==="branch_users"&&role==="branch_admin"&&(
          <BranchUsersPage branchId={user.branch_id} branchName={currentBranch?.name} user={user} t={t}/>
        )}

        {tab==="branchProfile"&&role==="branch_admin"&&(
          <BranchProfilePage branch={currentBranch} user={user} onSave={async(data)=>{
            await api.patch("branches","id",user.branch_id,data);
            await loadAll();
            showToast("✅ Branch profile saved");
          }} t={t}/>
        )}

        {tab==="partRequests"&&(role==="admin"||role==="branch_admin")&&(
          <PartRequestsPage partRequests={partRequests} branches={branches} parts={parts} user={user} role={role} currentBranch={currentBranch} suppliers={suppliers} partSuppliers={partSuppliers} inquiries={inquiries} onSendInquiry={sendInquiry} onManualQuote={saveManualQuote} onAcceptQuote={acceptInquiry} onCancelOrder={cancelOrder} onEditPart={openPartEditor} onRefresh={()=>refreshTables("part_requests")} t={t}/>
        )}

        {tab==="transferRequests"&&(role==="admin"||role==="branch_admin")&&(
          <BranchTransferRequestsPage branchStockRequests={branchStockRequests} branches={branches} role={role} user={user} currentBranch={currentBranch} settings={settings} branchStock={branchStock} parts={parts} suppliers={suppliers} partSuppliers={partSuppliers} inquiries={inquiries} supplierInvoices={supplierInvoices} onSendInquiry={sendInquiry} onManualQuote={saveManualQuote} onAcceptQuote={acceptInquiry} onCancelOrder={cancelOrder} onEditPart={openPartEditor} t={t} onRefresh={()=>refreshTables("branch_stock_requests","rfq_quotes","rfq_items")} onDelete={deleteBranchStockRequest} rfqQuotes={rfqQuotes} rfqItems={rfqItems} onCreateRfqSession={createRfqSession} onGoToRfqSession={(sid)=>{setRfqJumpSessionId(sid);setTab("rfq");}}/>
        )}

        {tab==="wsShopRequests"&&["admin","manager","branch_admin","branch_manager"].includes(role)&&(
          <WorkshopRequestsPage wsShopRequests={wsShopRequests} parts={parts} settings={settings} suppliers={suppliers} partSuppliers={partSuppliers} inquiries={inquiries} onSendInquiry={sendInquiry} onManualQuote={saveManualQuote} onAcceptQuote={acceptInquiry} onCancelOrder={cancelOrder} onEditPart={openPartEditor} t={t} onReply={replyWsShopRequest} onEscalate={escalateWsShopRequest} onMainReply={mainReplyWsShopRequest} onDelete={deleteWsShopRequest} onRefresh={()=>refreshTables("ws_shop_requests")} userRole={role} userBranchId={user?.branch_id||null}/>
        )}

        {tab==="requestsKanban"&&role==="admin"&&supplierCostUpdates.length>0&&(
          <div style={{display:"flex",alignItems:"center",gap:12,padding:"12px 16px",marginBottom:14,
            background:"rgba(96,165,250,.08)",border:"1px solid rgba(96,165,250,.3)",borderRadius:10,cursor:"pointer"}}
            onClick={()=>setTab("supplierPricing")}>
            <span style={{fontSize:20}}>🔔</span>
            <div style={{flex:1}}>
              <div style={{fontWeight:700,fontSize:13}}>{supplierCostUpdates.length} supplier cost price update{supplierCostUpdates.length!==1?"s":""} waiting on review</div>
              <div style={{fontSize:12,color:"var(--text3)",marginTop:1}}>A supplier changed their cost on a part already in your inventory — check if the selling price still makes sense.</div>
            </div>
            <button className="btn btn-primary btn-sm">Review →</button>
          </div>
        )}

        {tab==="requestsKanban"&&["admin","manager","branch_admin","branch_manager"].includes(role)&&(
          <RequestsKanbanPage
            wsShopRequests={wsShopRequests} branchStockRequests={branchStockRequests}
            vehicleRequests={vehicleRequests} partRequests={partRequests}
            branches={branches} parts={parts} vehicles={vehicles} suppliers={suppliers} partSuppliers={partSuppliers} inquiries={inquiries} supplierInvoices={supplierInvoices}
            settings={settings} branchStock={branchStock} user={user} role={role} currentBranch={currentBranch} t={t}
            onReply={replyWsShopRequest} onEscalate={escalateWsShopRequest} onMainReply={mainReplyWsShopRequest}
            onDeleteWsShop={deleteWsShopRequest} onDeleteTransfer={deleteBranchStockRequest}
            onApproveVehicle={saveVehicle} onLinkFitment={saveFitment} onSendInquiry={sendInquiry} onManualQuote={saveManualQuote} onAcceptQuote={acceptInquiry} onCancelOrder={cancelOrder} onEditPart={openPartEditor}
            onGoToVehicles={(make,model)=>{setVehiclesJumpMake(make);setVehiclesJumpModel(model||null);setTab("vehicles");}}
            onGoToPart={(sku)=>{
              const target=parts.find(p=>p.sku?.trim().toLowerCase()===sku.trim().toLowerCase());
              // Stay on this tab (not setTab("inventory")) — the Part editor renders as a global
              // overlay on top regardless of tab, so keeping the tab means the Vehicle Request
              // detail underneath survives and is still there when the editor is closed.
              if(target){ openM("editPart",{...target,_tab:"fitment"}); }
              else showToast(`Part SKU "${sku}" not found`,"err");
            }}
            rfqQuotes={rfqQuotes} rfqItems={rfqItems} onCreateRfqSession={createRfqSession}
            onGoToRfqSession={(sid)=>{setRfqJumpSessionId(sid);setTab("rfq");}}
            onRefresh={()=>refreshTables("ws_shop_requests","branch_stock_requests","vehicle_requests","part_requests","rfq_quotes","rfq_items")}/>
        )}

        {tab==="partmatch"&&role==="admin"&&(
          <PartMatchingPage
            enabled={settings.part_match_enabled!=null?!!settings.part_match_enabled:(()=>{ try{ return localStorage.getItem("ap_part_match")==="1"; }catch{ return false; } })()}
            onToggle={async on=>{
              // Saved to settings when the column exists; browser fallback so the switch works before the SQL is run
              try{ localStorage.setItem("ap_part_match",on?"1":"0"); }catch{}
              setSettings(s=>({...s,part_match_enabled:on}));
              await saveSettings({part_match_enabled:on});
            }}
            parts={parts} setParts={setParts} wsSuppliers={workshopSuppliers} branchId={currentBranch?.id||null} showToast={showToast}/>
        )}

        {tab==="automation"&&role==="admin"&&<AutomationSettingsPage user={user} showToast={showToast}/>}

        {tab==="settings"&&role==="admin"&&(
          <SettingsPage settings={settings} onSave={saveSettings} t={t}
            ads={ads}
            adContracts={adContracts}
            onSaveAd={async(ad)=>{
              const {id:adId,...adData}=ad;
              // New ad with no radius: leave the geo columns out so saving works before the SQL for them has been run
              if(!adId&&(adData.radius_km==null||adData.radius_km==="")){ delete adData.lat; delete adData.lon; delete adData.radius_km; }
              const res=adId?await api.patch("ads","id",adId,adData):await api.insert("ads",{...adData,clicks:0});
              if(res?.code){showToast("Error saving ad: "+(res.message||res.code),"err");return;}
              await api.get("ads","select=*&order=created_at.desc").catch(()=>[]).then(r=>{if(Array.isArray(r))setAds(r);});
              showToast("Ad saved");
            }}
            onDeleteAd={async(id)=>{
              await api.delete("ads","id",id);
              setAds(prev=>prev.filter(a=>a.id!==id));
              showToast("Ad deleted");
            }}/>
        )}

        {/* ── REPORTS ── */}
        {tab==="reports"&&(role==="admin"||role==="branch_admin"||role==="manager"||role==="branch_manager"||role==="demo")&&(
          <ReportsPage orders={orders} parts={parts} customers={customers}
            supplierInvoices={supplierInvoices} payments={payments}
            customerInvoices={customerInvoices} customerReturns={customerReturns}
            settings={settings} t={t} lang={lang} role={role}/>
        )}

        {/* ── PAYMENTS ── */}
        {tab==="payments"&&(role==="admin"||role==="branch_admin")&&(
          <div className="fu">
            <PH title={`💳 ${t.payments}`} subtitle={`${payments.length} records`}
              action={<button className="btn btn-primary" onClick={()=>openM("addPayment")}>+ {t.addPayment}</button>}/>

            {/* Reconcile summary */}
            {(()=>{
              const totalInvoiced=customerInvoices.reduce((s,i)=>s+(i.total||0),0);
              const totalPaid=payments.filter(p=>p.type==="receipt").reduce((s,p)=>s+(p.amount||0),0);
              const outstanding=totalInvoiced-totalPaid;
              return (
                <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:14,marginBottom:20}}>
                  {[
                    {label:"Total Invoiced",value:fmtAmt(totalInvoiced),color:"var(--blue)",icon:"🧾"},
                    {label:"Total Received",value:fmtAmt(totalPaid),color:"var(--green)",icon:"✅"},
                    {label:t.outstanding,value:fmtAmt(outstanding),color:outstanding>0?"var(--red)":"var(--green)",icon:"⚠️"},
                  ].map(s=>(
                    <div key={s.label} className="stat-card card" style={{"--gc":s.color+"20"}}>
                      <div style={{display:"flex",justifyContent:"space-between"}}>
                        <div><div style={{fontSize:11,color:"var(--text3)",fontWeight:700,textTransform:"uppercase",letterSpacing:".07em",marginBottom:8}}>{s.label}</div>
                        <div style={{fontSize:22,fontWeight:700,color:s.color,fontFamily:"Rajdhani,sans-serif"}}>{s.value}</div></div>
                        <div style={{fontSize:24}}>{s.icon}</div>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}

            <div className="card" style={{overflow:"hidden"}}>
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead><tr>{["Date","Type","Reference","Customer/Supplier",t.paymentMethod,"Amount","Notes","Actions"].map(h=><th key={h}>{h}</th>)}</tr></thead>
                  <tbody>
                    {payments.map(p=>(
                      <tr key={p.id}>
                        <td style={{color:"var(--text3)",whiteSpace:"nowrap"}}>{p.payment_date}</td>
                        <td><span className="badge" style={{background:p.type==="receipt"?"rgba(52,211,153,.15)":"rgba(248,113,113,.15)",color:p.type==="receipt"?"var(--green)":"var(--red)"}}>{p.type==="receipt"?"📥 Receipt":"📤 Payment"}</span></td>
                        <td style={{fontFamily:"DM Mono,monospace",fontSize:12,color:"var(--text3)"}}>{p.reference_id||"—"}</td>
                        <td style={{fontWeight:500}}>{p.party_name||"—"}</td>
                        <td><span className="badge" style={{background:"var(--surface2)",color:"var(--text2)"}}>{p.method==="cash"?`💵 ${t.cash}`:p.method==="bank"?`🏦 ${t.bankTransfer}`:`💳 ${t.card}`}</span></td>
                        <td style={{fontWeight:700,fontFamily:"Rajdhani,sans-serif",fontSize:15,color:p.type==="receipt"?"var(--green)":"var(--red)"}}>{p.type==="receipt"?"+":"-"}{fmtAmt(p.amount)}</td>
                        <td style={{fontSize:13,color:"var(--text3)"}}>{p.notes||"—"}</td>
                        <td><button className="btn btn-danger btn-xs" onClick={()=>deletePayment(p.id)}>🗑</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {payments.length===0&&<div style={{textAlign:"center",padding:36,color:"var(--text3)"}}>No payment records yet</div>}
              </div>
            </div>
          </div>
        )}

        {/* ── CUSTOMER QUERIES (admin) ── */}
        {tab==="customerqueries"&&(
          <div className="fu">
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:18,flexWrap:"wrap",gap:10}}>
              <div>
                <h1 style={{fontSize:20,fontWeight:700}}>{t.customerQueries}</h1>
                <p style={{color:"var(--text3)",fontSize:13,marginTop:3}}>{pendingCQ} pending · {customerQueries.length} total</p>
              </div>
            </div>
            {customerQueries.length===0
              ? <div style={{textAlign:"center",padding:60,color:"var(--text3)"}}>{t.noQueries}</div>
              : (
                <div style={{display:"flex",flexDirection:"column",gap:12}}>
                  {customerQueries.map(q=>{
                    const statusColor=q.status==="pending"?"var(--yellow)":q.status==="replied"?"var(--blue)":q.status==="deposit_requested"?"var(--accent)":q.status==="deposit_paid"?"var(--green)":"var(--text3)";
                    const statusLabel=q.status==="pending"?"⏳ Pending":q.status==="replied"?"✅ Replied":q.status==="deposit_requested"?"💰 Deposit Requested":q.status==="deposit_paid"?"✅ Deposit Paid":"—";
                    return (
                      <div key={q.id} className="card" style={{padding:16,borderLeft:`3px solid ${statusColor}`}}>
                        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",flexWrap:"wrap",gap:10}}>
                          <div style={{flex:1}}>
                            <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:4}}>
                              <span style={{fontWeight:700,fontSize:15}}>{q.part_name}</span>
                              {q.part_sku&&<span style={{fontSize:11,color:"var(--text3)",fontFamily:"DM Mono,monospace"}}>{q.part_sku}</span>}
                              <span style={{fontSize:11,fontWeight:600,color:statusColor,background:statusColor+"18",padding:"2px 8px",borderRadius:99}}>{statusLabel}</span>
                            </div>
                            <div style={{display:"flex",gap:16,flexWrap:"wrap",fontSize:13,color:"var(--text2)",marginBottom:4}}>
                              <span>👤 {q.customer_name}</span>
                              <span>📞 {q.customer_phone}</span>
                              {q.customer_email&&<span>✉ {q.customer_email}</span>}
                              <span>🔢 Qty: <strong>{q.qty_requested}</strong></span>
                            </div>
                            {q.notes&&<div style={{fontSize:12,color:"var(--text3)",fontStyle:"italic",marginBottom:4}}>"{q.notes}"</div>}
                            <div style={{fontSize:11,color:"var(--text3)"}}>{q.created_at?.slice(0,16)?.replace("T"," ")}</div>
                            {(q.confirmed_price||q.confirmed_qty||q.reply_notes)&&(
                              <div style={{marginTop:8,background:"var(--surface2)",borderRadius:8,padding:"8px 12px",fontSize:13}}>
                                <div style={{fontWeight:600,marginBottom:4,color:"var(--blue)"}}>📩 Reply:</div>
                                {q.confirmed_price&&<div>Price: <strong style={{color:"var(--accent)"}}>{fmtAmt(q.confirmed_price)}</strong> / unit</div>}
                                {q.confirmed_qty&&<div>Available: <strong>{q.confirmed_qty}</strong> units</div>}
                                {q.reply_notes&&<div style={{color:"var(--text2)",marginTop:4}}>{q.reply_notes}</div>}
                              </div>
                            )}
                            {q.deposit_amount&&(
                              <div style={{marginTop:8,background:"rgba(255,122,46,.08)",borderRadius:8,padding:"8px 12px",fontSize:13,border:"1px solid var(--accent)"}}>
                                <div style={{fontWeight:600,marginBottom:4,color:"var(--accent)"}}>💰 Deposit Required: <strong>{fmtAmt(q.deposit_amount)}</strong></div>
                                {q.deposit_note&&<div style={{color:"var(--text2)",fontSize:12}}>{q.deposit_note}</div>}
                              </div>
                            )}
                          </div>
                          <div style={{display:"flex",flexDirection:"column",gap:6,flexShrink:0}}>
                            <button className="btn btn-primary btn-sm" onClick={()=>openM("queryReply",q)}>
                              {q.status==="pending"?"📝 Reply":"✏️ Edit Reply"}
                            </button>
                            {q.status==="deposit_requested"&&(
                              <button className="btn btn-ghost btn-sm" style={{color:"var(--green)",borderColor:"var(--green)"}} onClick={()=>markDepositPaid(q.id)}>
                                ✅ {t.depositPaid}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            }
          </div>
        )}

        {/* ── APP FEEDBACK (admin) — sent from the floating button inside Workshop mode ── */}
        {tab==="workshopfeedback"&&(()=>{
          const TYPE_ICON={bug:"🐛",idea:"💡",other:"💬"};
          const STATUS_COLOR={new:"var(--yellow)",read:"var(--blue)",resolved:"var(--green)"};
          const STATUS_LABEL={new:"🆕 New",read:"👀 Read",resolved:"✅ Resolved"};
          return (
            <div className="fu">
              <div style={{marginBottom:18}}>
                <h1 style={{fontSize:20,fontWeight:700}}>App Feedback</h1>
                <p style={{color:"var(--text3)",fontSize:13,marginTop:3}}>{pendingWsFeedback} new · {workshopFeedback.length} total</p>
              </div>
              {workshopFeedback.length===0
                ? <div style={{textAlign:"center",padding:60,color:"var(--text3)"}}>No feedback yet</div>
                : (
                  <div style={{display:"flex",flexDirection:"column",gap:12}}>
                    {workshopFeedback.map(f=>{
                      const statusColor=STATUS_COLOR[f.status]||"var(--text3)";
                      return (
                        <div key={f.id} className="card" style={{padding:16,borderLeft:`3px solid ${statusColor}`}}>
                          <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",flexWrap:"wrap",gap:10}}>
                            <div style={{flex:1,minWidth:220}}>
                              <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:4,flexWrap:"wrap"}}>
                                <span style={{fontWeight:700,fontSize:15}}>{TYPE_ICON[f.type]||"💬"} {f.workshop_name||"Unknown workshop"}</span>
                                <span style={{fontSize:11,fontWeight:600,color:statusColor,background:statusColor+"18",padding:"2px 8px",borderRadius:99}}>{STATUS_LABEL[f.status]||f.status}</span>
                              </div>
                              <div style={{display:"flex",gap:16,flexWrap:"wrap",fontSize:13,color:"var(--text2)",marginBottom:6}}>
                                <span>📍 {f.page||"—"}</span>
                                <span>👤 {f.user_name||"—"}{f.user_role?` (${f.user_role})`:""}</span>
                              </div>
                              <div style={{fontSize:14,color:"var(--text)",marginBottom:6,whiteSpace:"pre-wrap"}}>{f.message}</div>
                              <div style={{fontSize:11,color:"var(--text3)"}}>{f.created_at?.slice(0,16)?.replace("T"," ")}</div>
                              {f.admin_reply&&(
                                <div style={{marginTop:8,background:"var(--surface2)",borderRadius:8,padding:"8px 12px",fontSize:13}}>
                                  <div style={{fontWeight:600,marginBottom:4,color:"var(--blue)"}}>📩 Your note:</div>
                                  <div style={{color:"var(--text2)"}}>{f.admin_reply}</div>
                                </div>
                              )}
                            </div>
                            <div style={{display:"flex",flexDirection:"column",gap:6,flexShrink:0}}>
                              {f.status!=="resolved"&&(
                                <button className="btn btn-ghost btn-sm" style={{color:"var(--green)",borderColor:"var(--green)"}}
                                  onClick={()=>markWsFeedbackStatus(f.id,"resolved")}>✅ Mark Resolved</button>
                              )}
                              {f.status==="new"&&(
                                <button className="btn btn-ghost btn-sm" onClick={()=>markWsFeedbackStatus(f.id,"read")}>👀 Mark Read</button>
                              )}
                              <button className="btn btn-ghost btn-sm" onClick={()=>{
                                const note=prompt("Internal note (only you see this):",f.admin_reply||"");
                                if(note!==null) replyToWsFeedback(f.id,note);
                              }}>📝 {f.admin_reply?"Edit Note":"Add Note"}</button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              }
            </div>
          );
        })()}

        {/* ── MIND MAP (admin) ── */}
        {tab==="mindmaps"&&role==="admin"&&(
          <MindMapPage showToast={showToast}/>
        )}

        {/* ── MY QUERIES (customer) ── */}
        {tab==="myqueries"&&(()=>{
          const myQ=customerQueries.filter(q=>q.customer_phone===user.phone||q.customer_name===user.name||q.customer_email===user.email);
          return (
            <div className="fu">
              <div style={{marginBottom:18}}>
                <h1 style={{fontSize:20,fontWeight:700}}>{t.myQueries}</h1>
                <p style={{color:"var(--text3)",fontSize:13,marginTop:3}}>{myQ.length} {lang==="zh"?"筆詢問":"queries"}</p>
              </div>
              {myQ.length===0
                ? <div style={{textAlign:"center",padding:60,color:"var(--text3)"}}>{t.noQueries}<br/><span style={{fontSize:13,marginTop:8,display:"block"}}>Use the 🔍 button in the shop to ask about price and availability.</span></div>
                : (
                  <div style={{display:"flex",flexDirection:"column",gap:12}}>
                    {myQ.map(q=>{
                      const statusColor=q.status==="pending"?"var(--yellow)":q.status==="replied"?"var(--blue)":q.status==="deposit_requested"?"var(--accent)":q.status==="deposit_paid"?"var(--green)":"var(--text3)";
                      const statusLabel=q.status==="pending"?(lang==="zh"?"⏳ 等待回覆":"⏳ Awaiting Reply"):q.status==="replied"?(lang==="zh"?"✅ 已回覆":"✅ Replied"):q.status==="deposit_requested"?(lang==="zh"?"💰 需付訂金":"💰 Deposit Required"):q.status==="deposit_paid"?(lang==="zh"?"✅ 訂金已付":"✅ Deposit Paid"):"—";
                      return (
                        <div key={q.id} className="card" style={{padding:16,borderLeft:`3px solid ${statusColor}`}}>
                          <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:6}}>
                            <span style={{fontWeight:700,fontSize:15}}>{q.part_name}</span>
                            {q.part_sku&&<span style={{fontSize:11,color:"var(--text3)",fontFamily:"DM Mono,monospace"}}>{q.part_sku}</span>}
                            <span style={{fontSize:11,fontWeight:600,color:statusColor,background:statusColor+"18",padding:"2px 8px",borderRadius:99}}>{statusLabel}</span>
                          </div>
                          <div style={{fontSize:13,color:"var(--text2)",marginBottom:4}}>
                            Qty requested: <strong>{q.qty_requested}</strong> · {q.created_at?.slice(0,10)}
                          </div>
                          {q.notes&&<div style={{fontSize:12,color:"var(--text3)",fontStyle:"italic",marginBottom:8}}>"{q.notes}"</div>}
                          {(q.confirmed_price||q.confirmed_qty||q.reply_notes)&&(
                            <div style={{background:"var(--surface2)",borderRadius:8,padding:"10px 14px",fontSize:13,marginTop:8}}>
                              <div style={{fontWeight:600,marginBottom:6,color:"var(--blue)"}}>📩 {lang==="zh"?"商家回覆":"Shop Reply"}</div>
                              {q.confirmed_price&&<div style={{marginBottom:4}}>{lang==="zh"?"確認單價":"Confirmed Price"}: <strong style={{color:"var(--accent)",fontSize:16}}>{fmtAmt(q.confirmed_price)}</strong></div>}
                              {q.confirmed_qty&&<div style={{marginBottom:4}}>{lang==="zh"?"可供數量":"Available Qty"}: <strong>{q.confirmed_qty}</strong></div>}
                              {q.reply_notes&&<div style={{color:"var(--text2)",marginTop:6,lineHeight:1.5}}>{q.reply_notes}</div>}
                            </div>
                          )}
                          {q.deposit_amount&&(
                            <div style={{marginTop:8,background:"rgba(255,122,46,.1)",borderRadius:8,padding:"12px 14px",border:"1px solid var(--accent)"}}>
                              <div style={{fontWeight:700,color:"var(--accent)",marginBottom:4}}>💰 {lang==="zh"?"訂金要求":"Deposit Required"}: {fmtAmt(q.deposit_amount)}</div>
                              {q.deposit_note&&<div style={{fontSize:13,color:"var(--text2)",lineHeight:1.6}}>{q.deposit_note}</div>}
                              {q.status==="deposit_paid"&&<div style={{marginTop:6,color:"var(--green)",fontWeight:600}}>✅ {lang==="zh"?"訂金已收到":"Deposit received — order confirmed!"}</div>}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )
              }
            </div>
          );
        })()}

      </main>

      {/* ════ MODALS ════ */}
      {(()=>{
        const ep=mData("editPart");
        const sortedBySku=[...parts].sort((a,b)=>(a.sku||"").localeCompare(b.sku||""));
        const idx=ep?.id?sortedBySku.findIndex(p=>p.id===ep.id):-1;
        const prevPart=idx>0?sortedBySku[idx-1]:null;
        const nextPart=idx>=0&&idx<sortedBySku.length-1?sortedBySku[idx+1]:null;
        // Edit Part can be opened from inside other modals (Send RFQ, invoice line
        // items, etc). All modals share the same overlay z-index, so DOM order
        // decides who's on top — pin this one above the rest so it's never hidden
        // behind whichever modal launched it.
        return isOpen("editPart")&&<div style={{position:"fixed",inset:0,zIndex:250}}><PartModal
          part={ep?._initialF ? null : ep}
          initialTab={ep?._tab}
          initialFitSearch={ep?._fitSearch||""}
          prevPart={prevPart}
          nextPart={nextPart}
          vehicles={vehicles} partFitments={partFitments}
          onRefreshVehicles={()=>refreshTables("vehicles")}
          onSaveVehicle={saveVehicle}
          onSaveFitment={saveFitment} onDeleteFitment={deleteFitment} onSave={savePart}
          onLogVehicleMiss={logVehicleFitmentMiss}
          onDelete={ep&&canEditPart(ep)?async(p)=>{ if(p.id)releaseLock("part",p.id); await deletePart(p.id); closeM("editPart"); }:null}
          onCreateOpposite={createOpposite}
          onGoVehicles={()=>{
            const mk=(ep?.make||"").toUpperCase();
            window.open(`${window.location.origin}${window.location.pathname}?vehiclesMake=${encodeURIComponent(mk)}`,"_blank","noopener,noreferrer");
          }}
          onGoSupplier={async(p)=>{closeM("editPart");await reloadPartSuppliers();openM("partSupplier",p);}}
          onGoToPart={(sku)=>{
            const target=parts.find(p=>p.sku?.trim().toLowerCase()===sku.trim().toLowerCase());
            if(target){
              const cur=mData("editPart");
              if(cur?.id)releaseLock("part",cur.id);
              closeM("editPart");
              // extract vehicle code from CURRENT part's SKU (e.g. "VW18D" from "VW18D-261AM")
              const fitSearch=(cur?.sku?.split(/[-\s]/)[0]||"").toUpperCase();
              setTimeout(()=>openM("editPart",{...target,_tab:"fitment",_fitSearch:fitSearch}),0);
            }else showToast(`Part SKU "${sku}" not found`,"err");
          }}
          onGoToMainPart={(targetPart)=>{
            const cur=mData("editPart");
            if(cur?.id)releaseLock("part",cur.id);
            closeM("editPart");
            setTimeout(()=>{
              setTab("inventory");
              setFilterBranch("__all__");
              setSearchPart(targetPart.sku||"");
            },0);
          }}
          inquiries={inquiries} rfqQuotes={rfqQuotes} rfqItems={rfqItems} rfqSessions={rfqSessions}
          branches={branches} currentBranch={currentBranch} allParts={parts}
          branchSkuPrefix={currentBranch?.sku_prefix||""}
          partSuppliers={getPartSupps(ep?.id)} suppliers={suppliers} allPartSuppliers={partSuppliers}
          initialF={ep?._initialF||newPartInitialF}
          onSavePartSupplier={savePartSupplier} onDeletePartSupplier={deletePartSupplier} onUpdatePartSupplier={updatePartSupplier} onLoadSuppliers={loadPartSuppliers}
          onAddSupplier={()=>openM("editSupplier")}
          onEditSupplier={(s)=>openM("editSupplier",s)}
          onRequestNewPart={role==="branch_admin"?()=>{const cur=mData("editPart");if(cur?.id)releaseLock("part",cur.id);closeM("editPart");openM("partRequest");}:null}
          onAddNewPart={(role==="admin"||role==="demo")?({copyFits,copyVehicleInfo}={})=>{
            const cur=mData("editPart");
            if(cur?.id) releaseLock("part",cur.id);
            if(copyVehicleInfo&&(cur?.make||cur?.model||cur?.year_range))
              setNewPartInitialF({make:cur?.make||"",model:cur?.model||"",year_range:cur?.year_range||""});
            else setNewPartInitialF(null);
            if(copyFits&&cur?.id) setPendingFitsCopy(cur.id); else setPendingFitsCopy(null);
            closeM("editPart");
            setTimeout(()=>openM("editPart",null),50);
          }:null}
          onGoBack={returnToCatalogue?()=>{const {sup,catalogueState}=returnToCatalogue;setReturnToCatalogue(null);setPendingCatalogueLink(null);setNewPartInitialF(null);closeM("editPart");openM("supplierCatalogue",{...sup,_page:catalogueState?.page,_search:catalogueState?.search});}:null}
          onClose={()=>{const cur=mData("editPart");if(cur?.id)releaseLock("part",cur.id);if(returnToCatalogue){const {sup,catalogueState}=returnToCatalogue;setReturnToCatalogue(null);setPendingCatalogueLink(null);setNewPartInitialF(null);closeM("editPart");openM("supplierCatalogue",{...sup,_page:catalogueState?.page,_search:catalogueState?.search});}else{setReturnToCatalogue(null);closeM("editPart");}}}
          t={t}/></div>;
      })()}
      {isOpen("adjust")&&<AdjustModal part={mData("adjust")} onApply={applyAdjust} onClose={()=>closeM("adjust")} t={t}/>}
      {isOpen("partRequest")&&<PartRequestModal currentBranch={currentBranch} user={user} onClose={()=>closeM("partRequest")} onSave={async()=>{await refreshTables("part_requests");closeM("partRequest");showToast("Part request submitted ✅");}} t={t}/>}
      {isOpen("branchStock")&&<BranchStockModal part={mData("branchStock")?.part} existing={mData("branchStock")?.existing} branchId={branchId} overrideBranchId={mData("branchStock")?.overrideBranchId} onClose={()=>closeM("branchStock")} onSave={async()=>{api.cacheInvalidate("branch_stock");await refreshTables("branch_stock");closeM("branchStock");showToast("Stock updated ✅");}} suppliers={suppliers} t={t}/>}
      {/* Can be opened from inside the Part modal (zIndex:250) via "+ Supplier" —
          pin above that so it doesn't render hidden behind it. */}
      {isOpen("editSupplier")&&<div style={{position:"fixed",inset:0,zIndex:260}}><SupplierModal supplier={mData("editSupplier")} onSave={saveSupplier} onClose={()=>closeM("editSupplier")} t={t}
        portalUsers={users.filter(u=>u.role==="supplier"&&String(u.supplier_id)===String(mData("editSupplier")?.id))}
        onCreatePortalLogin={createSupplierPortalLogin}
        onDeletePortalUser={deleteSupplierPortalUser}
        onCreateSetupLink={createSupplierSetupLink}
        shopName={settings?.shop_name||""}
        onResetPortalPassword={resetSupplierPortalPassword}/></div>}
      {isOpen("importSuppliers")&&<SupplierImportModal onImport={async()=>{await refreshTables("suppliers");}} onClose={()=>closeM("importSuppliers")}/>}
      {isOpen("supplierParts")&&<SupplierPartsModal supplier={mData("supplierParts")} partSuppliers={partSuppliers.filter(ps=>ps.supplier_id===mData("supplierParts")?.id)} parts={parts} onDeleteMany={deletePartSupplierMany} onClose={()=>closeM("supplierParts")}/>}
      {isOpen("supplierCatalogue")&&<SupplierCatalogueModal parts={parts} supplier={mData("supplierCatalogue")}
        onGoToPart={(part,catalogueState)=>{const sup=mData("supplierCatalogue");setReturnToCatalogue({sup,catalogueState});closeM("supplierCatalogue");setTab("inventory");openM("editPart",part);}}
        onAddToInventory={(item,sup,catalogueState)=>{
          setPendingCatalogueLink({supplier_id:sup?.id,supplier_part_no:item.supplier_part_no});
          // Prefer the dedicated make/model/year columns (set via the Make/Model/Year
          // column mapping on import) — reliable, no guessing. Fall back to parsing the
          // free-text Application field (old "MAKE: model" catalogue-note format) only
          // for catalogue rows imported before those columns existed.
          let _make=item.make||"", _model=item.model||"", _secondLine="";
          if(!_make&&!_model){
            const _appLines=(item.application||"").split(/\n/).map(l=>l.trim()).filter(Boolean);
            const _firstLine=_appLines[0]||"";
            _secondLine=_appLines[1]||"";
            const _colon=_firstLine.indexOf(":");
            _make=_colon>-1?_firstLine.slice(0,_colon).trim():"";
            _model=_colon>-1?_firstLine.slice(_colon+1).trim():"";
          }
          const _name=[item.description,_secondLine].filter(Boolean).join(" - ");
          setNewPartInitialF({name:_name,oe_number:(item.oem_number||"").replace(/[\s,;]+/g," ").trim(),image_url:item.image_url||"",make:_make,model:_model,year_range:item.year_range||""});
          setReturnToCatalogue({sup,catalogueState});
          closeM("supplierCatalogue");
          setTab("inventory");
          openM("editPart",null);
        }}
        onClose={()=>closeM("supplierCatalogue")}/>}
      {isOpen("partSupplier")&&<PartSupplierModal part={mData("partSupplier")} partSuppliers={getPartSupps(mData("partSupplier")?.id)} suppliers={suppliers} vehicles={vehicles} partFitments={partFitments} onSave={savePartSupplier} onDelete={deletePartSupplier} onUpdate={updatePartSupplier} onClose={()=>closeM("partSupplier")} onEditPart={(p,tab)=>{closeM("partSupplier");openM("editPart",{...p,_tab:tab||"info"});}} onMergePart={mergePart} branches={branches} allParts={parts} onGoToMainPart={(targetPart)=>{closeM("partSupplier");setTimeout(()=>{setTab("inventory");setFilterBranch("__all__");setSearchPart(targetPart.sku||"");},0);}} onAddSupplier={()=>openM("editSupplier")} onEditSupplier={(s)=>openM("editSupplier",s)} t={t}/>}
      {isOpen("inquiry")&&<InquiryModal part={mData("inquiry")} suppliers={suppliers} partSuppliers={getPartSupps(mData("inquiry")?.id)} inquiries={inquiries} onSend={sendInquiry} onManualQuote={saveManualQuote} onAcceptQuote={acceptInquiry} onCancelOrder={cancelOrder} onClose={()=>closeM("inquiry")} t={t} isAdmin={role==="admin"} onEditPart={openPartEditor}/>}
      {isOpen("inquiryDetail")&&<InquiryDetailModal inquiry={mData("inquiryDetail")} onUpdate={updateInquiry} onAccept={async(inq)=>{closeM("inquiryDetail");await acceptInquiry(inq);}} onClose={()=>closeM("inquiryDetail")} settings={settings} t={t}/>}
      {isOpen("editCustomer")&&<CustomerModal customer={mData("editCustomer")} onSave={saveCustomer} onClose={()=>closeM("editCustomer")} t={t} suppliers={suppliers}/>}
      {isOpen("editUser")&&<UserModal user={mData("editUser")} onSave={saveUser} onClose={()=>closeM("editUser")} t={t}/>}
      {isOpen("custHistory")&&<CustHistoryModal customer={mData("custHistory")} orders={orders.filter(o=>o.customer_phone===mData("custHistory")?.phone)} onClose={()=>closeM("custHistory")}/>}
      {isOpen("supplierInvoice")&&<SupplierInvoiceModal data={mData("supplierInvoice")} suppliers={suppliers} parts={parts} onSave={saveSupplierInvoice} onDelete={deleteSupplierInvoice} onStockIn={stockInInvoice} onEditPart={openPartEditor} onClose={()=>closeM("supplierInvoice")} t={t} settings={invoiceSettings} role={role} branchId={branchId} branchStock={branchStock}/>}
      {isOpen("viewSupplierInvoice")&&<ViewSupplierInvoiceModal inv={mData("viewSupplierInvoice")} onClose={()=>closeM("viewSupplierInvoice")} settings={invoiceSettings}/>}
      {isOpen("printPartLabel")&&<PrintPartLabelModal part={mData("printPartLabel")} settings={{...settings,...(currentBranch||{})}} onClose={()=>closeM("printPartLabel")}/>}
      {isOpen("printShelfLabel")&&<PrintShelfLabelModal settings={{...settings,...(currentBranch||{})}} onClose={()=>closeM("printShelfLabel")}/>}
      {isOpen("importCatalogue")&&<CatalogueImportModal suppliers={suppliers} parts={parts} vehicles={vehicles} onClose={()=>closeM("importCatalogue")} onImportDone={({newParts,newLinks,newFits})=>{if(newParts.length){setParts(prev=>[...prev,...newParts]);db.parts.bulkPut(newParts).catch(()=>{});}if(newLinks.length)setPartSuppliers(prev=>[...prev,...newLinks]);if(newFits.length)setPartFitments(prev=>[...prev,...newFits]);}}/>}
      {isOpen("bulkImages")&&<BulkImageImportModal parts={parts} partSuppliers={partSuppliers} onClose={()=>closeM("bulkImages")} onImageUpdated={(id,url)=>setParts(prev=>prev.map(p=>p.id===id?{...p,image_url:url}:p))}/>}
      {isOpen("ocrScanPart")&&<PartOcrScanModal parts={parts} onClose={()=>closeM("ocrScanPart")} onGoToPart={(part)=>{closeM("ocrScanPart");setTimeout(()=>openM("editPart",{...part,_tab:"info"}),0);}}/>}
      {isOpen("supplierReturn")&&<SupplierReturnModal data={mData("supplierReturn")} suppliers={suppliers} parts={parts} supplierInvoices={supplierInvoices} onSave={saveSupplierReturn} onClose={()=>closeM("supplierReturn")} t={t} settings={settings}/>}
      {isOpen("customerInvoice")&&<CustomerInvoiceModal data={mData("customerInvoice")} customers={customers} parts={parts} orders={orders} onSave={saveCustomerInvoice} onClose={()=>closeM("customerInvoice")} t={t} settings={invoiceSettings}/>}
      {isOpen("viewCustomerInvoice")&&<ViewCustomerInvoiceModal inv={mData("viewCustomerInvoice")} onClose={()=>closeM("viewCustomerInvoice")} settings={invoiceSettings}/>}

      {/* Workshop order ready popup — shown after invoice save when confirmed BSRs exist */}
      {wsReadyPopup&&wsReadyPopup.length>0&&(()=>{
        const Cs=curSym(settings?.currency||"ZAR R");
        return (
          <div className="overlay" onClick={()=>setWsReadyPopup(null)}>
            <div className="modal" style={{maxWidth:520}} onClick={e=>e.stopPropagation()}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:16}}>
                <div>
                  <div style={{fontWeight:800,fontSize:17}}>⚠️ Workshop Orders Need Preparation</div>
                  <div style={{fontSize:13,color:"var(--text2)",marginTop:3}}>The following workshop orders are confirmed. Prepare the parts and notify the workshop.</div>
                </div>
                <button style={{background:"none",border:"none",cursor:"pointer",fontSize:20,color:"var(--text3)"}} onClick={()=>setWsReadyPopup(null)}>✕</button>
              </div>
              {wsReadyPopup.map(r=>{
                const items=Array.isArray(r.items)?r.items:[];
                const replyItems=Array.isArray(r.reply_items)?r.reply_items:[];
                const total=replyItems.reduce((s,i)=>s+(+i.price||0)*(i.qty||1),0);
                const waMsg=`Hi ${r.workshop_name||"there"}, your parts are ready for collection at ${currentBranch?.name||"the branch"}. Please come collect at your earliest convenience. Thank you!`;
                return (
                  <div key={r.id} style={{padding:"12px 14px",background:"var(--surface2)",borderRadius:10,marginBottom:10,border:"1px solid var(--border)"}}>
                    <div style={{fontWeight:700,fontSize:14,marginBottom:4}}>{r.workshop_name||"Workshop"}</div>
                    <div style={{fontSize:12,color:"var(--text3)",marginBottom:total>0?2:8}}>{items.map(i=>`${i.name} ×${i.qty}`).join(" · ")}</div>
                    {total>0&&<div style={{fontSize:13,color:"var(--accent)",fontWeight:700,marginBottom:8}}>{Cs}{total.toFixed(2)}</div>}
                    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                      {r.workshop_phone&&<a href={waLink(r.workshop_phone,waMsg)} target="_blank" rel="noreferrer" className="btn btn-sm" style={{background:"#25D366",color:"#fff",textDecoration:"none"}}>💬 WhatsApp Workshop</a>}
                      <button className="btn btn-success btn-sm" onClick={async()=>{
                        await api.patch("branch_stock_requests","id",r.id,{status:"dispatched",dispatched_at:new Date().toISOString()});
                        await refreshTables("branch_stock_requests");
                        setWsReadyPopup(prev=>prev.filter(x=>x.id!==r.id));
                        showToast("✅ Marked ready — workshop will be notified");
                      }}>🚚 Mark Ready for Collection</button>
                    </div>
                  </div>
                );
              })}
              <button className="btn btn-ghost" style={{width:"100%",marginTop:8}} onClick={()=>setWsReadyPopup(null)}>Close</button>
            </div>
          </div>
        );
      })()}
      {isOpen("customerReturn")&&<CustomerReturnModal data={mData("customerReturn")} customers={customers} parts={parts} customerInvoices={customerInvoices} onSave={saveCustomerReturn} onClose={()=>closeM("customerReturn")} t={t} settings={settings}/>}
      {isOpen("checkout")&&<CheckoutModal cart={cart} customers={customers} cartTotal={cartTotal} customerDiscountPct={customerDiscountPct} cartDiscountedTotal={cartDiscountedTotal} cartSaved={cartSaved} role={role} currentUser={user} onPlace={placeOrder} onClose={()=>closeM("checkout")} onRemove={removeFromCart} onQty={qtyCart} t={t} lang={lang}/>}
      {isOpen("customerQuery")&&<CustomerQueryModal part={mData("customerQuery")} currentUser={user} onSubmit={submitCustomerQuery} onClose={()=>closeM("customerQuery")} t={t}/>}
      {isOpen("queryReply")&&<CustomerQueryReplyModal query={mData("queryReply")}
        part={(()=>{const q=mData("queryReply");if(!q)return null;
          if(q.part_id) return parts.find(pt=>String(pt.id)===String(q.part_id))||null;
          if(q.supplier_part_id) return allSupplierParts.find(sp=>String(sp.id)===String(q.supplier_part_id))||null;
          return null;})()}
        onReply={replyToQuery} onClose={()=>closeM("queryReply")} t={t} settings={settings}
        onGoInventory={()=>{
          const q=mData("queryReply"); closeM("queryReply"); setTab("inventory");
          if(q?.part_id){const p=parts.find(pt=>pt.id===q.part_id||pt.id===+q.part_id); if(p) openM("editPart",p);}
        }}
        onGoRFQ={()=>{
          const q=mData("queryReply");
          const p=parts.find(pt=>pt.id===q?.part_id||pt.id===+q?.part_id);
          closeM("queryReply");
          if(p) openM("inquiry",p); else setTab("inquiries");
        }}
      />}

      {/* ORDER CONFIRM */}
      {isOpen("orderConfirm")&&(()=>{
        const d=mData("orderConfirm")||{};const {order,phone,email}=d;
        if(!order)return null;
        const items=Array.isArray(order?.items)?order.items.map((i,idx)=>`${idx+1}. ${i.name}${i.sku?` (Part #: ${i.sku})`:""} x${i.qty}  ${fmtAmt(i.price*i.qty)}`).join("\n"):"";
        const shopMsg=`Hello! I'd like to confirm my order 🛠️\n\nOrder ID: ${order?.id}\nDate: ${order?.date}\n\nItems:\n${items}\n\nTotal: ${fmtAmt(order?.total)}\n\nMy contact:\nName: ${order?.customer_name}\nPhone: ${order?.customer_phone}\n\nPlease confirm receipt, thank you!`;
        // Customer accounts scoped to one supplier's catalogue notify that supplier
        // directly (their own WhatsApp/email on file) instead of the shop's own —
        // they placed the order through that supplier's own catalogue link.
        const scopedSupplier=(role==="customer"&&user.supplier_scope_id)?suppliers.find(s=>String(s.id)===String(user.supplier_scope_id)):null;
        const notifyName=scopedSupplier?scopedSupplier.name:"Shop";
        const notifyWa=scopedSupplier?scopedSupplier.phone:settings.whatsapp;
        const notifyEmail=scopedSupplier?scopedSupplier.email:settings.email;
        return (
          <div className="overlay" onClick={()=>closeM("orderConfirm")}>
            <div className="modal" onClick={e=>e.stopPropagation()} style={{maxWidth:420,position:"relative"}}>
              <button className="btn btn-ghost btn-sm" onClick={()=>closeM("orderConfirm")} style={{position:"absolute",top:14,right:14}}>✕</button>
              <div style={{textAlign:"center",marginBottom:18}}><div style={{fontSize:42,marginBottom:10}}>🎉</div><h2 style={{fontSize:19,fontWeight:700}}>Order Placed!</h2><p style={{color:"var(--text3)",fontSize:13,marginTop:5}}>{order?.id}</p></div>
              <div style={{background:"var(--surface2)",borderRadius:11,padding:13,marginBottom:18,fontSize:13,color:"var(--text2)",whiteSpace:"pre-line",lineHeight:1.7,maxHeight:150,overflowY:"auto"}}>{shopMsg}</div>
              <p style={{fontSize:13,color:"var(--text3)",marginBottom:12,textAlign:"center",fontWeight:600}}>📬 Notify {notifyName} about your order:</p>
              <div style={{display:"flex",flexDirection:"column",gap:9}}>
                {notifyWa&&<a href={waLink(notifyWa,shopMsg)} target="_blank" rel="noopener noreferrer" style={{textDecoration:"none"}}><button className="btn btn-primary" style={{width:"100%",background:"#25D366",padding:13,fontSize:15}}>📲 Send to {notifyName} via WhatsApp</button></a>}
                {notifyEmail&&<a href={mailLink(notifyEmail,`New Order - ${order?.id}`,shopMsg)} style={{textDecoration:"none"}}><button className="btn btn-ghost" style={{width:"100%",padding:13}}>✉ Send to {notifyName} via Email</button></a>}
                {!notifyWa&&!notifyEmail&&<p style={{fontSize:13,color:"var(--text3)",textAlign:"center"}}>⚙️ {scopedSupplier?"No WhatsApp/Email on file for this supplier":"Set WhatsApp/Email in Settings to enable notifications"}</p>}
                <button className="btn btn-ghost" style={{fontSize:13}} onClick={()=>closeM("orderConfirm")}>Skip for now</button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* QUERY PRICE & QTY CONFIRM — same pattern as ORDER CONFIRM above: offer to
          push the just-submitted query straight to the scoped supplier's WhatsApp/
          email so it doesn't just sit unnoticed in customer_queries. */}
      {isOpen("queryConfirm")&&(()=>{
        const d=mData("queryConfirm")||{};const {message,notifyWa,notifyEmail,notifyName}=d;
        if(!message)return null;
        return (
          <div className="overlay" onClick={()=>closeM("queryConfirm")}>
            <div className="modal" onClick={e=>e.stopPropagation()} style={{maxWidth:420}}>
              <div style={{textAlign:"center",marginBottom:18}}><div style={{fontSize:42,marginBottom:10}}>🔍</div><h2 style={{fontSize:19,fontWeight:700}}>Query Submitted!</h2></div>
              <div style={{background:"var(--surface2)",borderRadius:11,padding:13,marginBottom:18,fontSize:13,color:"var(--text2)",whiteSpace:"pre-line",lineHeight:1.7,maxHeight:150,overflowY:"auto"}}>{message}</div>
              <p style={{fontSize:13,color:"var(--text3)",marginBottom:12,textAlign:"center",fontWeight:600}}>📬 Notify {notifyName} about your query:</p>
              <div style={{display:"flex",flexDirection:"column",gap:9}}>
                {notifyWa&&<a href={waLink(notifyWa,message)} target="_blank" rel="noopener noreferrer" style={{textDecoration:"none"}}><button className="btn btn-primary" style={{width:"100%",background:"#25D366",padding:13,fontSize:15}}>📲 Send to {notifyName} via WhatsApp</button></a>}
                {notifyEmail&&<a href={mailLink(notifyEmail,"New Price & Qty Query",message)} style={{textDecoration:"none"}}><button className="btn btn-ghost" style={{width:"100%",padding:13}}>✉ Send to {notifyName} via Email</button></a>}
                <button className="btn btn-ghost" style={{fontSize:13}} onClick={()=>closeM("queryConfirm")}>Skip for now</button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* RFQ SEND — steps through the selected suppliers one at a time so each
          one actually gets a WhatsApp/email send action instead of only the
          last supplier in a multi-select batch being shown. */}
      {isOpen("rfqSend")&&(()=>{
        const d=mData("rfqSend")||{};
        const queue=d.queue||[];
        const index=d.index||0;
        const cur=queue[index]||{};
        const {part_name,part_sku,supplier_name,supplier_email,supplier_phone,qty_requested,token,message}=cur;
        const replyUrl=`${window.location.origin}${window.location.pathname}?rfq=${token}`;
        const waMsg=`${message||`RFQ for ${part_name} (${part_sku}) - Qty: ${qty_requested}`}\n\n📎 Submit quote here (no login needed):\n${replyUrl}`;
        const isLast=index>=queue.length-1;
        const advance=()=>{ if(isLast) closeM("rfqSend"); else openM("rfqSend",{queue,index:index+1}); };
        return (
          <div className="overlay" onClick={()=>closeM("rfqSend")}>
            <div className="modal" onClick={e=>e.stopPropagation()} style={{maxWidth:440}}>
              <MHead title={`📩 Send RFQ to ${supplier_name}`}
                sub={queue.length>1?`Supplier ${index+1} of ${queue.length}`:undefined}
                onClose={()=>closeM("rfqSend")}/>
              <div style={{background:"var(--surface2)",borderRadius:10,padding:13,marginBottom:15,border:"1px solid var(--border)"}}>
                <FL label="Supplier Reply Link (no login needed)"/>
                <div style={{fontSize:12,fontFamily:"DM Mono,monospace",color:"var(--accent)",wordBreak:"break-all",lineHeight:1.6}}>{replyUrl}</div>
                <div style={{display:"flex",gap:6,marginTop:7}}>
                  <button className="btn btn-ghost btn-xs" onClick={()=>{navigator.clipboard.writeText(replyUrl);showToast("Link copied!");}}>📋 Copy Link</button>
                  <a href={replyUrl} target="_blank" rel="noopener noreferrer" style={{textDecoration:"none"}}><button className="btn btn-ghost btn-xs" style={{color:"var(--blue)"}}>↗ Open</button></a>
                </div>
              </div>
              <div style={{display:"flex",flexDirection:"column",gap:9}}>
                {supplier_phone?<a href={waLink(supplier_phone,waMsg)} target="_blank" rel="noopener noreferrer" style={{textDecoration:"none"}}><button className="btn btn-primary" style={{width:"100%",background:"#25D366",padding:13,fontSize:15}}>📲 Send via WhatsApp</button></a>:<p style={{fontSize:12,color:"var(--text3)",textAlign:"center"}}>💡 Add supplier phone to enable WhatsApp</p>}
                {supplier_email?<a href={mailLink(supplier_email,`RFQ - ${part_name} (${part_sku})`,waMsg)} style={{textDecoration:"none"}}><button className="btn btn-ghost" style={{width:"100%",padding:13}}>✉ Send via Email</button></a>:<p style={{fontSize:12,color:"var(--text3)",textAlign:"center"}}>💡 Add supplier email to enable Email</p>}
                <button className="btn btn-primary" style={{fontSize:14}} onClick={advance}>
                  {isLast?"✅ Finish":`Next Supplier (${index+2}/${queue.length}) →`}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* PO CONFIRM — after accepting a quote and creating the Purchase Invoice,
          let the user notify the supplier (WhatsApp/email) or just log that they
          phoned them, instead of being yanked straight to the invoices tab. */}
      {isOpen("poConfirm")&&(()=>{
        const d=mData("poConfirm")||{};
        const {invoiceId,supplierName,supplierPhone,supplierEmail,partName,partSku,supplierPartNo,qty,price}=d;
        const poMsg=`Hi ${supplierName||"there"}, confirming our order:\n\n`
          +`${partName}${partSku?` (Our SKU: ${partSku})`:""}\n`
          +`${supplierPartNo?`Supplier code: ${supplierPartNo}\n`:""}`
          +`PRICE @ ${fmtAmt(price)}\nQTY NEED X ${qty}\n\n`
          +`PO Ref: ${invoiceId}\n\nThank you!`;
        const saveRemark=async()=>{
          await api.patch("supplier_invoices","id",invoiceId,{notes:poConfirmRemark});
          await refreshTables("supplier_invoices");
          showToast("Remark saved");
        };
        return (
          <div className="overlay" onClick={()=>{closeM("poConfirm");setPoConfirmRemark("");}}>
            <div className="modal" onClick={e=>e.stopPropagation()} style={{maxWidth:440}}>
              <MHead title="✅ Purchase Order Created" sub={invoiceId} onClose={()=>{closeM("poConfirm");setPoConfirmRemark("");}}/>
              <div style={{background:"var(--surface2)",borderRadius:10,padding:13,marginBottom:15,border:"1px solid var(--border)",fontSize:13}}>
                <strong>{partName}</strong>{partSku&&<span style={{color:"var(--text3)"}}> (Our SKU: {partSku})</span>}
                {supplierPartNo&&<div style={{marginTop:4,fontFamily:"DM Mono,monospace",color:"var(--green)",fontWeight:700}}>Supplier code: {supplierPartNo}</div>}
                <div style={{marginTop:4}}>PRICE @ {fmtAmt(price)} &nbsp;·&nbsp; QTY NEED X {qty}</div>
                <div style={{marginTop:3,color:"var(--text3)"}}>from <strong style={{color:"var(--text)"}}>{supplierName}</strong></div>
              </div>
              <div style={{display:"flex",flexDirection:"column",gap:9,marginBottom:15}}>
                <p style={{fontSize:12,color:"var(--text3)",margin:0,fontWeight:600}}>📬 Let the supplier know:</p>
                {supplierPhone?<a href={waLink(supplierPhone,poMsg)} target="_blank" rel="noopener noreferrer" style={{textDecoration:"none"}}><button className="btn btn-primary" style={{width:"100%",background:"#25D366",padding:12,fontSize:14}}>📲 Send via WhatsApp</button></a>:<p style={{fontSize:12,color:"var(--text3)",textAlign:"center"}}>💡 No phone on file</p>}
                {supplierEmail?<a href={mailLink(supplierEmail,`Order Confirmation - ${invoiceId}`,poMsg)} style={{textDecoration:"none"}}><button className="btn btn-ghost" style={{width:"100%",padding:12,fontSize:14}}>✉ Send via Email</button></a>:<p style={{fontSize:12,color:"var(--text3)",textAlign:"center"}}>💡 No email on file</p>}
              </div>
              <FD>
                <FL label="Or just note how it was placed — e.g. phoned the supplier"/>
                <textarea className="inp" value={poConfirmRemark} onChange={e=>setPoConfirmRemark(e.target.value)} placeholder="e.g. Phoned CATO 08:30, confirmed 7 day lead time" style={{minHeight:60}}/>
              </FD>
              <div style={{display:"flex",gap:8}}>
                <button className="btn btn-ghost" style={{flex:1}} onClick={()=>{closeM("poConfirm");setPoConfirmRemark("");}}>Done</button>
                <button className="btn btn-primary" style={{flex:1}} onClick={async()=>{await saveRemark();closeM("poConfirm");setPoConfirmRemark("");}}>💾 Save Remark</button>
              </div>
              <button className="btn btn-ghost btn-sm" style={{width:"100%",marginTop:8}} onClick={()=>{closeM("poConfirm");setPoConfirmRemark("");setTab("purchaseInvoices");}}>View Purchase Invoices →</button>
            </div>
          </div>
        );
      })()}

      {/* LIGHTBOX */}
      {lightbox&&<ImgLightbox url={lightbox.url} urls={lightbox.urls} onClose={()=>setLightbox(null)}/>}

      {/* INVENTORY STOCK VALUE REPORT */}
      {invReport&&(()=>{
        const isQ=invReport==="quantum";
        const isH=invReport==="hiace";
        const vatRate=invoiceSettings.tax_rate||0;
        const cur=C();
        const rows=[...displayParts]
          .filter(p=>{
            if(isQ) return p.is_quantum&&(p.stock??0)>0;
            if(isH) return p.is_hiace&&(p.stock??0)>0;
            return !p.is_quantum&&!p.is_hiace&&(p.stock??0)>0;
          })
          .sort((a,b)=>{
            const cc=(a.category||"").localeCompare(b.category||"");
            return cc!==0?cc:(a.sku||"").localeCompare(b.sku||"");
          });
        const totalQty=rows.reduce((s,p)=>s+(p.stock??0),0);
        const totalCost=rows.reduce((s,p)=>s+(p.stock??0)*(p.cost_price??0),0);
        const vatAmt=totalCost*vatRate/100;
        const grandTotal=totalCost+vatAmt;
        const title=isQ?"Quantum Parts Report":isH?"Hiace Parts Report":"Others Report";
        const shopName=settings.shop_name||"";
        const dateStr=new Date().toLocaleDateString();

        const openPrintWindow=(autoPrint)=>{
          const e=s=>String(s||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
          const rowsHtml=rows.map(p=>`
            <tr>
              <td>${e(p.category||"—")}</td>
              <td class="mono">${e(p.sku)}</td>
              <td>${e(p.name)}</td>
              <td class="num">${p.stock??0}</td>
              <td class="num">${p.cost_price>0?cur+(+(p.cost_price)).toFixed(2):"—"}</td>
              <td class="num">${cur+(+(p.price??0)).toFixed(2)}</td>
            </tr>`).join("");
          const html=`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${e(title)}</title>
          <style>
            *{box-sizing:border-box;margin:0;padding:0}
            body{font-family:Arial,sans-serif;font-size:12px;color:#111;padding:32px;max-width:900px;margin:0 auto}
            .header{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:24px;padding-bottom:16px;border-bottom:3px solid #111}
            .shop{font-size:22px;font-weight:900;color:#ff7a2e}
            .meta{font-size:11px;color:#666;margin-top:4px}
            .report-title{font-size:18px;font-weight:700;text-align:right}
            .report-date{font-size:11px;color:#666;text-align:right;margin-top:4px}
            table{width:100%;border-collapse:collapse;margin-top:8px}
            thead tr{background:#111;color:#fff}
            thead th{padding:9px 10px;text-align:left;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.06em}
            thead th.num{text-align:right}
            tbody tr:nth-child(even){background:#f9f9f9}
            tbody td{padding:8px 10px;border-bottom:1px solid #e5e5e5;font-size:12px}
            .mono{font-family:monospace;font-size:11px;color:#555}
            .num{text-align:right;font-family:monospace}
            tfoot td{padding:9px 10px;font-weight:700;background:#f3f4f6}
            tfoot tr.grand td{background:#111;color:#fff;font-size:14px}
            tfoot tr.vat td{background:#f9f9f9;color:#666;font-weight:400;font-size:11px}
            .print-btn{display:flex;gap:10px;margin-bottom:20px}
            .btn{padding:8px 20px;border:none;border-radius:6px;font-size:13px;font-weight:700;cursor:pointer}
            .btn-print{background:#1d4ed8;color:#fff}
            .btn-pdf{background:#dc2626;color:#fff}
            @media print{.print-btn{display:none!important}body{padding:16px}}
          </style></head><body>
          <div class="print-btn">
            <button class="btn btn-print" onclick="window.print()">🖨 Print</button>
            <button class="btn btn-pdf" onclick="window.print()">📄 Save as PDF</button>
          </div>
          <div class="header">
            <div><div class="shop">${e(shopName)}</div><div class="meta">Stock Value Report</div></div>
            <div><div class="report-title">${e(title)}</div><div class="report-date">Date: ${dateStr} · ${rows.length} parts</div></div>
          </div>
          <table>
            <thead><tr><th>Category</th><th>SKU</th><th>Part Name</th><th class="num">Qty</th><th class="num">Cost Price</th><th class="num">Price</th></tr></thead>
            <tbody>${rowsHtml}</tbody>
            <tfoot>
              <tr><td colspan="3" style="text-align:right">Subtotal (cost × qty)</td><td class="num">${totalQty}</td><td class="num">${cur+totalCost.toFixed(2)}</td><td></td></tr>
              ${vatRate>0?`<tr class="vat"><td colspan="4" style="text-align:right">VAT (${vatRate}%)</td><td class="num">${cur+vatAmt.toFixed(2)}</td><td></td></tr>`:""}
              <tr class="grand"><td colspan="4" style="text-align:right">Grand Total (incl. VAT)</td><td class="num">${cur+grandTotal.toFixed(2)}</td><td></td></tr>
            </tfoot>
          </table>
          </body></html>`;
          const w=window.open("","_blank","width=960,height=800");
          if(!w)return;
          w.document.write(html);
          w.document.close();
          if(autoPrint) setTimeout(()=>w.print(),400);
        };

        return (
          <div className="overlay" onClick={()=>setInvReport(null)}>
            <div className="modal" style={{maxWidth:780,maxHeight:"82vh",overflow:"hidden",display:"flex",flexDirection:"column",padding:0}} onClick={e=>e.stopPropagation()}>
              <div style={{padding:"16px 20px",borderBottom:"1px solid var(--border)",display:"flex",justifyContent:"space-between",alignItems:"center",flexShrink:0,flexWrap:"wrap",gap:8}}>
                <div style={{fontWeight:700,fontSize:16}}>{isQ?"🚐 Quantum Parts Report":isH?"🚐 Hiace Parts Report":"🔩 Others Report"}</div>
                <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
                  <span style={{fontSize:12,color:"var(--text3)"}}>{rows.length} parts</span>
                  <button className="btn btn-ghost btn-sm" onClick={()=>openPrintWindow(true)}>🖨 Print</button>
                  <button className="btn btn-info btn-sm" onClick={()=>openPrintWindow(false)}>📄 PDF</button>
                  <button className="btn btn-ghost btn-sm" onClick={()=>setInvReport(null)}>✕</button>
                </div>
              </div>
              <div style={{overflowY:"auto",flex:1}}>
                <table className="tbl" style={{fontSize:13}}>
                  <thead><tr>
                    {["Category","SKU","Part Name","Qty","Cost Price","Price"].map(h=>(
                      <th key={h} style={{whiteSpace:"nowrap"}}>{h}</th>
                    ))}
                  </tr></thead>
                  <tbody>
                    {rows.map(p=>(
                      <tr key={p.id}>
                        <td><span className="badge" style={{background:"var(--surface3)",color:"var(--text2)",fontSize:11}}>{p.category||"—"}</span></td>
                        <td><code style={{fontFamily:"DM Mono,monospace",fontSize:11,color:"var(--text3)"}}>{p.sku}</code></td>
                        <td style={{fontWeight:600,maxWidth:220,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.name}</td>
                        <td style={{textAlign:"right",fontFamily:"Rajdhani,sans-serif",fontWeight:700,fontSize:15,color:(p.stock??0)<=p.min_stock?"var(--yellow)":"var(--text)"}}>{p.stock??0}</td>
                        <td style={{textAlign:"right",fontFamily:"Rajdhani,sans-serif",fontSize:13,color:"var(--text2)"}}>{p.cost_price>0?fmtAmt(p.cost_price):"—"}</td>
                        <td style={{textAlign:"right",fontFamily:"Rajdhani,sans-serif",fontWeight:700,color:"var(--accent)"}}>{fmtAmt(p.price??0)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{borderTop:"2px solid var(--border)",background:"var(--surface2)"}}>
                      <td colSpan={3} style={{textAlign:"right",fontWeight:700,fontSize:13,padding:"10px 12px"}}>Subtotal (cost × qty)</td>
                      <td style={{textAlign:"right",fontFamily:"Rajdhani,sans-serif",fontWeight:700,fontSize:15,padding:"10px 8px"}}>{totalQty}</td>
                      <td style={{textAlign:"right",fontFamily:"Rajdhani,sans-serif",fontWeight:700,fontSize:15,padding:"10px 8px"}}>{fmtAmt(totalCost)}</td>
                      <td/>
                    </tr>
                    {vatRate>0&&(
                      <tr style={{background:"var(--surface2)"}}>
                        <td colSpan={4} style={{textAlign:"right",fontSize:12,color:"var(--text3)",padding:"6px 12px"}}>VAT ({vatRate}%)</td>
                        <td style={{textAlign:"right",fontFamily:"Rajdhani,sans-serif",fontSize:13,color:"var(--text3)",padding:"6px 8px"}}>{fmtAmt(vatAmt)}</td>
                        <td/>
                      </tr>
                    )}
                    <tr style={{background:"var(--surface2)"}}>
                      <td colSpan={4} style={{textAlign:"right",fontWeight:700,fontSize:14,padding:"10px 12px"}}>Grand Total (incl. VAT)</td>
                      <td style={{textAlign:"right",fontFamily:"Rajdhani,sans-serif",fontWeight:800,fontSize:18,color:"var(--accent)",padding:"10px 8px"}}>{fmtAmt(grandTotal)}</td>
                      <td/>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {/* STOCK MOVE MODAL */}
      {isOpen("stockMove")&&<StockMoveModal
        part={mData("stockMove")} parts={parts}
        onSave={saveStockMove} onClose={()=>closeM("stockMove")} t={t}/>}

      {/* ADD PAYMENT MODAL */}
      {isOpen("addPayment")&&<AddPaymentModal
        data={mData("addPayment")}
        customerInvoices={customerInvoices} supplierInvoices={supplierInvoices}
        onSave={savePayment} onClose={()=>closeM("addPayment")} t={t} settings={settings}/>}

      {/* PDF INVOICE VIEWER */}
      {isOpen("pdfInvoice")&&<PdfInvoiceModal
        inv={mData("pdfInvoice")} settings={invoiceSettings} onClose={()=>closeM("pdfInvoice")}/>}

      {isOpen("changePassword")&&<ChangePasswordModal user={user} onClose={()=>closeM("changePassword")} showToast={showToast}/>}

      {showLocationSetup&&<WsLocationSetupModal
        profile={workshopProfile}
        onSave={async(city,country)=>{
          const extra = {};
          try {
            const pb = localStorage.getItem("ap_pending_linked_branch");
            if (pb && !workshopProfile.linked_branch_id) { extra.linked_branch_id = pb; localStorage.removeItem("ap_pending_linked_branch"); }
          } catch {}
          await saveWorkshopProfile({...workshopProfile,city,country,...extra});
          setShowLocationSetup(false);
          showToast("✅ Location saved");
        }}
        onClose={()=>setShowLocationSetup(false)}/>}

      {toast&&<div className="toast" style={{borderColor:toast.type==="err"?"rgba(248,113,113,.3)":"var(--border2)",color:toast.type==="err"?"var(--red)":"var(--green)"}}>
        {toast.type==="err"?"⚠":"✓"} {toast.msg}
      </div>}

      {busyMsg&&<div style={{position:"fixed",inset:0,zIndex:999999,background:"rgba(0,0,0,0.55)",display:"flex",alignItems:"center",justifyContent:"center",backdropFilter:"blur(2px)"}}>
        <div style={{background:"var(--surface)",border:"1px solid var(--border)",borderRadius:16,padding:"28px 36px",display:"flex",flexDirection:"column",alignItems:"center",gap:16,maxWidth:340,textAlign:"center",boxShadow:"0 8px 40px rgba(0,0,0,.4)"}}>
          <div style={{width:44,height:44,border:"4px solid var(--border)",borderTop:"4px solid var(--accent)",borderRadius:"50%",animation:"spin 0.8s linear infinite"}}/>
          <div style={{fontWeight:700,fontSize:15,color:"var(--text1)"}}>{busyMsg}</div>
          <div style={{fontSize:12,color:"var(--text3)"}}>Please wait…</div>
        </div>
      </div>}

      {isDemo&&<div className="demo-banner" style={{position:"fixed",bottom:0,left:0,right:0,zIndex:90,background:"linear-gradient(90deg,#f59e0b,#ff7a2e)",color:"#fff",textAlign:"center",padding:"8px 16px",fontSize:13,fontWeight:600,letterSpacing:.3}}>
        🔒 Demo Mode — all data is read-only. Contact us to get your own account.
      </div>}
      {role==="workshop"&&subStatus&&!subStatus.expired&&subStatus.daysLeft<=7&&(
        <div style={{position:"fixed",bottom:0,left:0,right:0,zIndex:9998,background:"linear-gradient(90deg,#ff7a2e,#ef4444)",color:"#fff",textAlign:"center",padding:"8px 16px",fontSize:13,fontWeight:600,letterSpacing:.3}}>
          ⚠️ {subStatus.status==="trial"?"Free trial":"Subscription"} expires in <strong>{subStatus.daysLeft<=0?"today":subStatus.daysLeft===1?"1 day":`${subStatus.daysLeft} days`}</strong> ({subStatus.expiresAt}) — Contact admin to renew
        </div>
      )}
      {role!=="workshop"&&role!=="admin"&&(()=>{const si=getSubInfo(user);return si.status==="active"&&si.daysLeft!=null&&si.daysLeft<=7&&(
        <div style={{position:"fixed",bottom:0,left:0,right:0,zIndex:9998,background:"linear-gradient(90deg,#ff7a2e,#ef4444)",color:"#fff",textAlign:"center",padding:"8px 16px",fontSize:13,fontWeight:600,letterSpacing:.3}}>
          ⚠️ Subscription expires in <strong>{si.daysLeft<=0?"today":si.daysLeft===1?"1 day":`${si.daysLeft} days`}</strong> ({si.expiresAt}) — Contact admin to renew
        </div>
      );})()}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// WORKSHOP PROFILE / SETTINGS PAGE
// ═══════════════════════════════════════════════════════════════
